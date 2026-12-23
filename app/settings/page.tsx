// app/settings/page.tsx
// Minimal Settings page: Connections > Google Search Console + SE Ranking.
// Both tables are visitorId-scoped, same anonymous-cookie model as the
// rest of this slice (see the README note on re-keying to owner_id later).

import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gscConnections, gscProperties, serankingConnections, serankingProjects } from "@/lib/db/schema";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor/visitorId";
import { SeRankingConnectForm, DisconnectButton } from "@/components/ConnectionForms";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ gsc?: string; code?: string }>;
}) {
  const { gsc, code } = await searchParams;
  const cookieStore = await cookies();
  const visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;

  const gscRows = visitorId
    ? await db.select().from(gscConnections).where(eq(gscConnections.visitorId, visitorId))
    : [];
  const serankingRows = visitorId
    ? await db.select().from(serankingConnections).where(eq(serankingConnections.visitorId, visitorId))
    : [];

  const gscPropertiesByConnection = new Map<string, { siteUrl: string; kind: string }[]>();
  for (const connection of gscRows) {
    const props = await db
      .select({ siteUrl: gscProperties.siteUrl, kind: gscProperties.kind })
      .from(gscProperties)
      .where(eq(gscProperties.connectionId, connection.id));
    gscPropertiesByConnection.set(connection.id, props);
  }

  const serankingProjectsByConnection = new Map<string, { domain: string }[]>();
  for (const connection of serankingRows) {
    const projects = await db
      .select({ domain: serankingProjects.domain })
      .from(serankingProjects)
      .where(eq(serankingProjects.connectionId, connection.id));
    serankingProjectsByConnection.set(connection.id, projects);
  }

  return (
    <div className="page">
      <h1>Settings</h1>

      <section className="section" style={{ marginTop: 20 }}>
        <div className="section-head">
          <h2>Google Search Console</h2>
        </div>
        <div className="finding">
          {gsc === "connected" && <p style={{ color: "var(--ok)" }}>Connected successfully.</p>}
          {gsc === "error" && <p style={{ color: "var(--critical)" }}>Connection failed ({code ?? "unknown_error"}).</p>}

          {gscRows.length === 0 ? (
            <>
              <p className="finding-body">
                Reads clicks, impressions, CTR and average position for your audited pages, plus index status
                (read-only webmasters scope).
              </p>
              <a className="home-form" href="/api/gsc/connect" style={{ display: "inline-block", textDecoration: "none" }}>
                <button type="button">Connect Search Console</button>
              </a>
            </>
          ) : (
            gscRows.map((connection) => (
              <div key={connection.id} style={{ marginBottom: 16 }}>
                <div className="badge-row" style={{ marginBottom: 8 }}>
                  <span className={`badge badge-${connection.status === "connected" ? "ok" : connection.status === "needs_reauth" ? "warning" : "critical"}`}>
                    {connection.status}
                  </span>
                  <span className="finding-body">{connection.googleAccountEmail}</span>
                </div>
                {connection.status === "needs_reauth" && (
                  <p style={{ color: "var(--warning)" }}>
                    This connection needs to be reconnected. <a href="/api/gsc/connect">Reconnect</a>
                  </p>
                )}
                <p className="finding-body">
                  Properties: {(gscPropertiesByConnection.get(connection.id) ?? []).map((p) => p.siteUrl).join(", ") || "none"}
                </p>
                {connection.lastRefreshAt && (
                  <p className="finding-body">Last token refresh: {new Date(connection.lastRefreshAt).toLocaleString("en-US")}</p>
                )}
                <DisconnectButton action="/api/gsc/disconnect" connectionId={connection.id} />
              </div>
            ))
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>SE Ranking</h2>
        </div>
        <div className="finding">
          {serankingRows.length === 0 ? (
            <>
              <p className="finding-body">
                Imports keyword rank-tracking data (position history by keyword, search engine and device) for your
                SE Ranking projects.
              </p>
              <SeRankingConnectForm />
            </>
          ) : (
            serankingRows.map((connection) => (
              <div key={connection.id} style={{ marginBottom: 16 }}>
                <div className="badge-row" style={{ marginBottom: 8 }}>
                  <span className={`badge badge-${connection.status === "connected" ? "ok" : "critical"}`}>{connection.status}</span>
                </div>
                <p className="finding-body">
                  Projects: {(serankingProjectsByConnection.get(connection.id) ?? []).map((p) => p.domain).join(", ") || "none"}
                </p>
                {connection.lastSyncAt && (
                  <p className="finding-body">Last synced: {new Date(connection.lastSyncAt).toLocaleString("en-US")}</p>
                )}
                <DisconnectButton action="/api/seranking/disconnect" connectionId={connection.id} />
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
