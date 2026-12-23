// app/api/report/[id]/pdf/route.ts
// Renders the already-built report page to PDF via a headless Chromium.
//
// Why navigate to the real page instead of re-rendering the React tree to a
// string here: the report page is the single source of truth for both the
// screen and the PDF, so there is no second template to keep in sync, and
// any future styling change to ReportDocument applies to the PDF for free.
//
// @sparticuz/chromium ships a Chromium build sized for serverless functions
// (Vercel/AWS Lambda). In local dev, point PUPPETEER_EXECUTABLE_PATH at a
// local Chrome/Chromium install instead — see the README note below.
//
// IMPORTANT / not verified in this sandbox: this route could not be run
// here (no network access to install puppeteer-core or @sparticuz/chromium,
// and no Chromium binary available). The approach — navigate with a
// forwarded auth cookie, call page.pdf() — is the standard pattern for
// Next.js on Vercel, but test it against a real deployment before shipping.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getOwnedReportById } from "@/lib/db/reports";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor/visitorId";

export const runtime = "nodejs";
export const maxDuration = 50; // stay under Vercel Hobby's 60s function cap

async function launchBrowser() {
  const chromium = (await import("@sparticuz/chromium")).default;
  const puppeteer = await import("puppeteer-core");

  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || (await chromium.executablePath());

  return puppeteer.launch({
    args: chromium.args,
    defaultViewport: { width: 1024, height: 1400 },
    executablePath,
    headless: true,
  });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  if (!visitorId) {
    return NextResponse.json({ error: { code: "not_found", message: "Report not found." } }, { status: 404 });
  }

  const row = await getOwnedReportById(id, visitorId);
  if (!row) {
    return NextResponse.json({ error: { code: "not_found", message: "Report not found." } }, { status: 404 });
  }

  const appUrl = process.env.APP_URL;
  if (!appUrl) {
    return NextResponse.json(
      { error: { code: "misconfigured", message: "APP_URL is not set; the PDF renderer needs an absolute URL to navigate to." } },
      { status: 500 }
    );
  }

  const cookieHeader = req.headers.get("cookie") ?? "";

  let browser: Awaited<ReturnType<typeof launchBrowser>> | null = null;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();

    // Forward the visitor cookie so the page's own auth check passes —
    // this route must never bypass getOwnedReportById's ownership check.
    const targetUrl = new URL(`/reports/${id}`, appUrl);
    await page.setExtraHTTPHeaders({ cookie: cookieHeader });
    await page.goto(targetUrl.toString(), { waitUntil: "networkidle0", timeout: 30_000 });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "16mm", bottom: "16mm", left: "12mm", right: "12mm" },
    });

    new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="scopeseo-report-${id}.pdf"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: { code: "pdf_generation_failed", message: err instanceof Error ? err.message : "Unknown error." } },
      { status: 500 }
    );
  } finally {
    if (browser) await browser.close();
  }
}
