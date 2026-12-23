import { AuditForm } from "@/components/AuditForm";

export default function HomePage() {
  return (
    <div className="page">
      <h1>ScopeSEO</h1>
      <p className="sub">Paste a URL to get a scored, shareable on-page SEO audit.</p>
      <AuditForm />
    </div>
  );
}
