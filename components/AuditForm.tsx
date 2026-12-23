"use client";
// components/AuditForm.tsx
// Minimal client component for the e2e flow: paste URL -> POST /api/audit
// -> on success POST /api/report -> redirect to /reports/[id].

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AuditForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const auditRes = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const auditBody = await auditRes.json();

      if (!auditRes.ok) {
        setError(auditBody.error?.message ?? "The audit failed.");
        setLoading(false);
        return;
      }

      const reportRes = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auditId: auditBody.auditId }),
      });
      const reportBody = await reportRes.json();

      if (!reportRes.ok) {
        setError(reportBody.error?.message ?? "Could not generate the report.");
        setLoading(false);
        return;
      }

      router.push(`/reports/${reportBody.reportId}`);
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <form className="home-form" onSubmit={handleSubmit}>
      <input
        type="url"
        required
        placeholder="https://example.com"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={loading}
      />
      <button type="submit" disabled={loading}>
        {loading ? "Auditing…" : "Run audit"}
      </button>
      {error && <div className="home-error">{error}</div>}
    </form>
  );
}
