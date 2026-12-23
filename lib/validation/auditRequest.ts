// lib/validation/auditRequest.ts
// Request-body validation for POST /api/audit. Separate module so both the
// route handler and tests can import the same schema.

import { z } from "zod";

export const auditRequestSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, "url is required.")
    .max(2048, "url is too long.")
    .url("url must be a valid absolute URL.")
    .refine((value) => value.startsWith("http://") || value.startsWith("https://"), {
      message: "url must use http or https.",
    }),
  userAgentPreset: z.enum(["desktop", "mobile", "googlebot", "googlebotSmartphone"]).optional(),
});

export type AuditRequestBody = z.infer<typeof auditRequestSchema>;
