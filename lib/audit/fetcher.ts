// lib/audit/fetcher.ts
// The only I/O-performing module in the engine. Everything downstream of
// FetchResult is pure and synchronous, which is what keeps the engine testable.
//
// Rules enforced here (per spec section 3 and section 5):
// - 20s timeout
// - 5MB body cap
// - max 3 redirects, chain recorded
// - follows gzip/brotli transparently (handled by undici/fetch + Accept-Encoding)
// - every failure mode is explicit, never a silent 0-score audit

import crypto from "node:crypto";
import type { AuditErrorCode, FetchResult, RedirectHop } from "./types";

const TIMEOUT_MS = 20_000;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export class AuditFetchError extends Error {
  code: AuditErrorCode;
  constructor(code: AuditErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "AuditFetchError";
  }
}

function isHtmlContentType(ct: string | null): boolean {
  if (!ct) return true; // some servers omit content-type; body sniffing is out of scope for v1
  const lower = ct.toLowerCase();
  return lower.includes("text/html") || lower.includes("application/xhtml+xml");
}

export async function fetchForAudit(requestedUrl: string, userAgent: string): Promise<FetchResult> {
  let parsed: URL;
  try {
    parsed = new URL(requestedUrl);
  } catch {
    throw new AuditFetchError("invalid_url", `"${requestedUrl}" is not a valid URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AuditFetchError("invalid_url", "Only http(s) URLs are supported.");
  }

  const redirectChain: RedirectHop[] = [];
  let currentUrl = parsed.toString();
  const start = Date.now();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Encoding": "gzip, br, deflate",
        },
      });
    } catch (err: any) {
      clearTimeout(timer);
      if (err?.name === "AbortError") {
        throw new AuditFetchError("timeout", `Request to ${currentUrl} timed out after ${TIMEOUT_MS}ms.`);
      }
      if (err?.cause?.code === "ENOTFOUND" || err?.cause?.code === "EAI_AGAIN") {
        throw new AuditFetchError("dns_failure", `Could not resolve host for ${currentUrl}.`);
      }
      throw new AuditFetchError(
        "network_error",
        `Network error fetching ${currentUrl}: ${err?.message ?? "unknown error"}.`
      );
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      redirectChain.push({ url: currentUrl, status: res.status });
      if (hop === MAX_REDIRECTS) {
        throw new AuditFetchError(
          "too_many_redirects",
          `More than ${MAX_REDIRECTS} redirects starting from ${requestedUrl}.`
        );
      }
      const location = res.headers.get("location")!;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (res.status >= 400) {
      throw new AuditFetchError("http_error", `Server responded ${res.status} for ${currentUrl}.`);
    }

    const contentType = res.headers.get("content-type");
    if (!isHtmlContentType(contentType)) {
      throw new AuditFetchError("non_html_content", `Response content-type was "${contentType}", not HTML.`);
    }

    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let exceeded = false;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_BODY_BYTES) {
            exceeded = true;
            try {
              await reader.cancel();
            } catch {
              /* ignore cancel errors */
            }
            break;
          }
          chunks.push(value);
        }
      }
    }

    if (exceeded) {
      throw new AuditFetchError("body_too_large", `Response body exceeded ${MAX_BODY_BYTES} bytes.`);
    }

    const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    const html = buffer.toString("utf-8");
    const responseTimeMs = Date.now() - start;
    const htmlHash = crypto.createHash("sha256").update(html).digest("hex");

    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });

    return {
      requestedUrl,
      finalUrl: currentUrl,
      httpStatus: res.status,
      redirectChain,
      responseTimeMs,
      htmlBytes: totalBytes,
      htmlHash,
      contentType,
      headers,
      html,
      truncated: false,
    };
  }

  throw new AuditFetchError("network_error", "Unexpected fetch loop exit.");
}
