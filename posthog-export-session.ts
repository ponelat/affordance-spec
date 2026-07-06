#!/usr/bin/env -S deno run --allow-net --allow-env --allow-write

/**
 * Export PostHog session recording snapshots to a local JSON file.
 *
 * Env:
 *   POSTHOG_API_KEY     - personal API key (scope: session_recording:read)
 *   POSTHOG_PROJECT_ID  - numeric project id
 *   POSTHOG_HOST        - optional, defaults to https://us.posthog.com
 *
 * Usage:
 *   deno run --allow-net --allow-env --allow-write export-posthog-session.ts [session_id]
 *
 * Pass a session id as an argument, or omit it to be prompted. Leave blank to browse: optionally filter by a
 * user distinct id, or leave that blank too to list ALL recent recordings
 * in the project and pick one interactively. If a distinct_id filter returns
 * nothing, it falls back to the unfiltered list.
 */

const HOST = Deno.env.get("POSTHOG_HOST") ?? "https://us.posthog.com";
const API_KEY = Deno.env.get("POSTHOG_API_KEY");
const PROJECT_ID = Deno.env.get("POSTHOG_PROJECT_ID");

if (!API_KEY || !PROJECT_ID) {
  console.error(
    "Missing env. Required: POSTHOG_API_KEY, POSTHOG_PROJECT_ID (optional: POSTHOG_HOST)",
  );
  Deno.exit(1);
}

const headers = { Authorization: `Bearer ${API_KEY}` };
const apiBase = `${HOST}/api/environments/${PROJECT_ID}`;

// ---------- helpers ----------

async function apiGet(path: string, params?: Record<string, string>) {
  const url = new URL(`${apiBase}${path}`);
  for (const [k, v] of Object.entries(params ?? {})) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GET ${url.pathname} -> ${res.status}: ${body.slice(0, 500)}`);
  }
  return res;
}

function fmtDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "?";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m${s.toString().padStart(2, "0")}s` : `${s}s`;
}

// ---------- recording listing (by user) ----------

interface RecordingSummary {
  id: string;
  start_time?: string;
  end_time?: string;
  recording_duration?: number;
  distinct_id?: string;
  click_count?: number;
  start_url?: string;
  ongoing?: boolean;
}

async function listRecordings(opts?: {
  distinctId?: string;
  limit?: number;
}): Promise<RecordingSummary[]> {
  const params: Record<string, string> = {
    limit: String(opts?.limit ?? 20),
  };
  if (opts?.distinctId) params.distinct_id = opts.distinctId;
  const res = await apiGet("/session_recordings/", params);
  const data = await res.json();
  return (data.results ?? []) as RecordingSummary[];
}

async function pickRecording(recs: RecordingSummary[]): Promise<string | null> {
  if (recs.length === 0) return null;
  console.log("\nRecent recordings:");
  recs.forEach((r, i) => {
    const started = r.start_time ?? "?";
    const dur = fmtDuration(r.recording_duration);
    const live = r.ongoing ? " [ongoing]" : "";
    const who = r.distinct_id ? `  ${r.distinct_id}` : "";
    const url = r.start_url ? `  ${r.start_url}` : "";
    console.log(`  [${i + 1}] ${r.id}  ${started}  ${dur}${live}${who}${url}`);
  });
  const answer = prompt(`\nPick a recording [1-${recs.length}]:`);
  const idx = Number(answer) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= recs.length) {
    console.error("Invalid selection.");
    return null;
  }
  const chosen = recs[idx];
  if (chosen.ongoing) {
    console.warn(
      "Warning: recording is ongoing; snapshot sources may change. " +
        "Prefer recordings older than 24h for a stable export.",
    );
  }
  return chosen.id;
}

// ---------- snapshot export ----------

interface SnapshotSource {
  source: string;
  blob_key?: string;
  start_timestamp?: string;
  end_timestamp?: string;
}

async function fetchSources(sessionId: string): Promise<SnapshotSource[]> {
  const res = await apiGet(`/session_recordings/${sessionId}/snapshots`, {
    blob_v2: "true",
  });
  const data = await res.json();
  return (data.sources ?? []) as SnapshotSource[];
}

async function fetchSnapshotLines(
  sessionId: string,
  params: Record<string, string>,
): Promise<unknown[]> {
  const res = await apiGet(`/session_recordings/${sessionId}/snapshots`, params);
  const contentType = res.headers.get("content-type") ?? "";
  const text = await res.text();

  // Some sources return a JSON body, blob sources return NDJSON.
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed;
      if (Array.isArray(parsed?.snapshots)) return parsed.snapshots;
      return [parsed];
    } catch {
      // fall through to NDJSON handling
    }
  }

  const lines: unknown[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      lines.push(JSON.parse(trimmed));
    } catch {
      console.warn(`  ! skipped unparseable line (${trimmed.slice(0, 80)}...)`);
    }
  }
  return lines;
}

async function exportSession(sessionId: string) {
  console.log(`\nFetching sources for session ${sessionId} ...`);
  const sources = await fetchSources(sessionId);
  if (sources.length === 0) {
    console.error("No snapshot sources found. Is the session id correct / recorded?");
    Deno.exit(1);
  }
  console.log(`Found ${sources.length} source(s).`);

  // blob_v2 sources must be fetched as start/end key ranges (max 20 blobs
  // per request with a personal API key); other sources take a single
  // blob_key (blob_v2_lts) or no key at all (e.g. realtime).
  const blobV2Keys = sources
    .filter((s) => s.source === "blob_v2" && s.blob_key != null)
    .map((s) => Number(s.blob_key))
    .sort((a, b) => a - b);
  const otherSources = sources.filter((s) => s.source !== "blob_v2");

  const MAX_BLOBS_PER_REQUEST = 20;
  const requests: { label: string; params: Record<string, string> }[] = [];

  for (let i = 0; i < blobV2Keys.length; i += MAX_BLOBS_PER_REQUEST) {
    const chunk = blobV2Keys.slice(i, i + MAX_BLOBS_PER_REQUEST);
    const start = chunk[0];
    const end = chunk[chunk.length - 1];
    requests.push({
      label: `blob_v2/${start}-${end}`,
      params: {
        source: "blob_v2",
        start_blob_key: String(start),
        end_blob_key: String(end),
      },
    });
  }

  for (const src of otherSources) {
    const params: Record<string, string> = { source: src.source };
    if (src.blob_key != null) params.blob_key = String(src.blob_key);
    const label = src.blob_key != null ? `${src.source}/${src.blob_key}` : src.source;
    requests.push({ label, params });
  }

  const allRows: unknown[] = [];
  for (const [i, req] of requests.entries()) {
    console.log(`  [${i + 1}/${requests.length}] fetching ${req.label} ...`);
    const rows = await fetchSnapshotLines(sessionId, req.params);
    console.log(`      ${rows.length} row(s)`);
    allRows.push(...rows);
  }

  const outFile = `posthog-session-${sessionId}.json`;
  await Deno.writeTextFile(
    outFile,
    JSON.stringify({ session_id: sessionId, sources, snapshots: allRows }, null, 2),
  );
  console.log(`\nWrote ${allRows.length} snapshot rows to ${outFile}`);
  console.log(
    "Note: rows are PostHog's stored format, not vanilla rrweb. " +
      "Inspect the shape before feeding a player.",
  );
}

// ---------- main ----------

async function main() {
  const sessionInput = Deno.args[0]?.trim() ||
    prompt("Session id (blank to browse recordings):")?.trim();

  let sessionId = sessionInput || null;

  if (!sessionId) {
    const distinctId = prompt(
      "User distinct id to filter by (blank to list ALL recent recordings):",
    )?.trim();

    if (distinctId) {
      console.log(`\nListing recordings for "${distinctId}" ...`);
    } else {
      console.log("\nListing all recent recordings ...");
    }

    let recs = await listRecordings({ distinctId: distinctId || undefined });

    // If a distinct_id filter returned nothing, the param may be unsupported
    // on this PostHog version -- fall back to an unfiltered list so the user
    // can at least see what exists.
    if (recs.length === 0 && distinctId) {
      console.warn(
        `No recordings matched distinct_id "${distinctId}". ` +
          "The filter may be unsupported on this instance; listing all recent recordings instead.",
      );
      recs = await listRecordings();
    }

    if (recs.length === 0) {
      console.error(
        "No recordings found in this project at all. " +
          "Check that session replay is enabled, ingestion isn't ad-blocked, " +
          "and POSTHOG_PROJECT_ID matches the project your app's phc_ key belongs to.",
      );
      Deno.exit(1);
    }

    sessionId = await pickRecording(recs);
    if (!sessionId) {
      console.error("No recording selected.");
      Deno.exit(1);
    }
  }

  await exportSession(sessionId);
}

if (import.meta.main) {
  await main().catch((err) => {
    console.error(`\nError: ${err.message}`);
    Deno.exit(1);
  });
}
