// lib/integrations/seranking/syncPositions.ts
// Syncs the last 7 days of keyword positions for one project into
// seranking_keyword_positions. Same rolling-window idea as the GSC totals
// sync, for the same reason: rank-tracking data for the last day or two is
// often still settling.

import { db } from "../../db/client";
import { serankingKeywordPositions } from "../../db/schema";
import { getKeywordPositions } from "./client";

const WINDOW_DAYS = 7;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function syncProjectPositions(projectId: string, serankingSiteId: string, apiKey: string): Promise<number> {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (WINDOW_DAYS - 1));

  const positions = await getKeywordPositions(apiKey, serankingSiteId, isoDate(start), isoDate(end));

  for (const p of positions) {
    await db
      .insert(serankingKeywordPositions)
      .values({
        projectId,
        date: p.date,
        keyword: p.keyword,
        searchEngine: p.searchEngine,
        device: p.device,
        position: p.position,
        url: p.url,
        searchVolume: p.searchVolume,
      })
      .onConflictDoUpdate({
        target: [
          serankingKeywordPositions.projectId,
          serankingKeywordPositions.date,
          serankingKeywordPositions.keyword,
          serankingKeywordPositions.searchEngine,
          serankingKeywordPositions.device,
        ],
        set: { position: p.position, url: p.url, searchVolume: p.searchVolume },
      });
  }

  return positions.length;
}
