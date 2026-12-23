"use client";
// components/ConnectionForms.tsx
// Client-side bits of the Settings page: the SE Ranking API-key form and
// the disconnect buttons (GSC connect itself is a plain <a> link to
// /api/gsc/connect, a real navigation, not a fetch call).

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SeRankingConnectForm() {
  const router = useRouter();
  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/seranking/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error?.message ?? "Could not connect SE Ranking.");
        setLoading(false);
        return;
      }
      setApiKey("");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="home-form" onSubmit={handleSubmit}>
      <input
        type="password"
        required
        placeholder="SE Ranking API key"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        disabled={loading}
      />
      <button type="submit" disabled={loading}>
        {loading ? "Connecting…" : "Connect"}
      </button>
      {error && <div className="home-error">{error}</div>}
    </form>
  );
}

export function DisconnectButton({ action, connectionId }: { action: string; connectionId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      await fetch(action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId }),
      });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button type="button" onClick={handleClick} disabled={loading} style={{ background: "transparent", border: "1px solid var(--border)", color: "var(--text)" }}>
      {loading ? "Disconnecting…" : "Disconnect"}
    </button>
  );
}
