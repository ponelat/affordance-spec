#!/usr/bin/env -S deno run --allow-read --allow-write

/**
 * Convert a PostHog session export (from `posthog-export-session.ts`) into the
 * two spec artifacts of this repo:
 *
 *   1. An L1 affordance map (AFFORDANCE-MAP-SPEC.md) — the structure the
 *      session *touched*: pages, API routes, external services, tables.
 *      Observed-only, so it is a subset of what a static scan would find.
 *   2. An L2 engagement recording (ENGAGEMENT-SPEC.md) — one `recorded`
 *      session: UserActions (views, navigations, clicks, changes, scrolls)
 *      and DerivedEvents (api/service calls, page loads), correlated by
 *      timestamp proximity.
 *
 * Both artifacts are validated against the executable schemas in `src/` and
 * written as a single spec bundle (`src/bundle-schema.ts`) for one-file import.
 *
 * Usage:
 *   deno run --allow-read --allow-write posthog-to-specs.ts posthog-session-<id>.json
 *
 * Input format: `{ session_id, sources, snapshots: [[window_id, rrwebEvent], ...] }`.
 * PostHog compresses full-snapshot and mutation payloads with gzip (the
 * `cv: "2024-10"` marker); this script decompresses them to maintain a DOM
 * mirror so click targets can be resolved to spec §4 fingerprints.
 */

import { parseAffordanceMap } from './src/schema.ts';
import type { Edge, Node as L1Node } from './src/schema.ts';
import { parseEngagementLog } from './src/engagement-schema.ts';
import { parseSpecBundle } from './src/bundle-schema.ts';
import type {
  DerivedEvent,
  Fingerprint,
  FingerprintElement,
  UserAction,
} from './src/engagement-schema.ts';

// ---------- rrweb constants ----------

const EventType = { FullSnapshot: 2, IncrementalSnapshot: 3, Meta: 4, Custom: 5, Plugin: 6 } as const;
const IncrementalSource = { Mutation: 0, MouseInteraction: 2, Scroll: 3, Input: 5 } as const;
const MouseInteraction = { Click: 2 } as const;
const NodeType = { Element: 2, Text: 3 } as const;

// ---------- gzip helpers (PostHog `cv: 2024-10` compression) ----------

function isGzipString(v: unknown): v is string {
  return typeof v === 'string' && v.charCodeAt(0) === 0x1f && v.charCodeAt(1) === 0x8b;
}

async function gunzipJson(s: string): Promise<unknown> {
  const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

/** Decompress `data` itself, or any gzipped field inside it, in place. */
async function decompressEventData(data: unknown): Promise<unknown> {
  if (isGzipString(data)) return await gunzipJson(data);
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (isGzipString(obj[key])) obj[key] = await gunzipJson(obj[key] as string);
    }
  }
  return data;
}

// ---------- DOM mirror ----------

interface SNode {
  id: number;
  type: number;
  tagName?: string;
  attributes?: Record<string, unknown>;
  childNodes?: SNode[];
  textContent?: string;
  parent?: SNode;
}

class Mirror {
  private map = new Map<number, SNode>();

  reset(root: SNode) {
    this.map.clear();
    this.register(root, undefined);
  }

  register(node: SNode, parent: SNode | undefined) {
    node.parent = parent;
    this.map.set(node.id, node);
    for (const child of node.childNodes ?? []) this.register(child, node);
  }

  applyMutation(data: {
    adds?: { parentId: number; nextId: number | null; node: SNode }[];
    removes?: { parentId: number; id: number }[];
    texts?: { id: number; value: string | null }[];
    attributes?: { id: number; attributes: Record<string, unknown> }[];
  }) {
    for (const { id } of data.removes ?? []) {
      const node = this.map.get(id);
      if (!node) continue;
      if (node.parent?.childNodes) {
        node.parent.childNodes = node.parent.childNodes.filter((c) => c.id !== id);
      }
      const drop = (n: SNode) => {
        this.map.delete(n.id);
        for (const c of n.childNodes ?? []) drop(c);
      };
      drop(node);
    }
    for (const add of data.adds ?? []) {
      const parent = this.map.get(add.parentId);
      this.register(add.node, parent);
      if (parent) {
        parent.childNodes ??= [];
        const at = add.nextId != null ? parent.childNodes.findIndex((c) => c.id === add.nextId) : -1;
        if (at >= 0) parent.childNodes.splice(at, 0, add.node);
        else parent.childNodes.push(add.node);
      }
    }
    for (const { id, value } of data.texts ?? []) {
      const node = this.map.get(id);
      if (node) node.textContent = value ?? '';
    }
    for (const { id, attributes } of data.attributes ?? []) {
      const node = this.map.get(id);
      if (!node) continue;
      node.attributes ??= {};
      for (const [k, v] of Object.entries(attributes)) {
        if (v == null) delete node.attributes[k];
        else node.attributes[k] = v;
      }
    }
  }

  get(id: number) {
    return this.map.get(id);
  }
}

// ---------- fingerprints (ENGAGEMENT-SPEC §4.1) ----------

const STABLE_ATTRS = [
  'data-resource-id',
  'data-testid',
  'data-ph-capture-attribute',
  'role',
  'type',
  'aria-label',
  'placeholder',
];

function directText(node: SNode): string | undefined {
  const parts = (node.childNodes ?? [])
    .filter((c) => c.type === NodeType.Text)
    .map((c) => (c.textContent ?? '').trim())
    .filter(Boolean);
  const text = parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return text || undefined;
}

function toFingerprintElement(node: SNode): FingerprintElement {
  const attrs = node.attributes ?? {};
  const el: FingerprintElement = { tag: (node.tagName ?? 'unknown').toLowerCase() };
  if (typeof attrs.id === 'string' && attrs.id) el.id = attrs.id;
  const classes = typeof attrs.class === 'string' ? attrs.class.split(/\s+/).filter(Boolean) : [];
  if (classes.length) el.classes = classes.slice(0, 10);
  const stable: Record<string, string> = {};
  for (const key of Object.keys(attrs)) {
    if (STABLE_ATTRS.includes(key) || key.startsWith('data-')) {
      const v = attrs[key];
      if (typeof v === 'string') stable[key] = v;
    }
  }
  if (Object.keys(stable).length) el.attrs = stable;
  if (typeof attrs.href === 'string') el.href = attrs.href;
  if (typeof attrs.name === 'string') el.name = attrs.name;
  const text = directText(node);
  if (text) el.text = text;
  return el;
}

function buildFingerprint(mirror: Mirror, nodeId: number): Fingerprint | null {
  let node = mirror.get(nodeId);
  if (!node) return null;
  if (node.type !== NodeType.Element) node = node.parent;
  if (!node || node.type !== NodeType.Element) return null;
  const fingerprint: Fingerprint = toFingerprintElement(node);
  const ancestors: FingerprintElement[] = [];
  let cursor = node.parent;
  while (cursor && ancestors.length < 3) {
    if (cursor.type === NodeType.Element && cursor.tagName?.toLowerCase() !== 'html') {
      ancestors.push(toFingerprintElement(cursor));
    }
    cursor = cursor.parent;
  }
  if (ancestors.length) fingerprint.ancestors = ancestors;
  return fingerprint;
}

// ---------- route templates (AFFORDANCE-MAP-SPEC §5.2) ----------

/** `/answers/what-...-ab16b0…48` → `/answers/[slug]`, `/case/42` → `/case/[id]`. */
function routeTemplate(pathname: string): string {
  const segments = pathname.split('/').map((seg) => {
    if (!seg) return seg;
    if (/^[0-9]+$/.test(seg)) return '[id]';
    if (/^[0-9a-f-]{8,}$/i.test(seg) && /[0-9]/.test(seg)) return '[id]';
    if (/-[0-9a-f]{16,}$/i.test(seg)) return '[slug]';
    return seg;
  });
  return segments.join('/') || '/';
}

// ---------- request classification ----------

const TELEMETRY = /posthog\.com|_vercel\/insights|sentry|googletagmanager|google-analytics/;

interface RawRequest {
  name: string;
  entryType: string;
  initiatorType?: string;
  method?: string;
  timestamp?: number;
  timeOrigin?: number;
  startTime?: number;
  duration?: number;
  responseStatus?: number;
}

// ---------- main ----------

async function main() {
  const inputPath = Deno.args[0];
  if (!inputPath) {
    console.error('Usage: posthog-to-specs.ts <posthog-session-*.json>');
    Deno.exit(1);
  }

  const doc = JSON.parse(await Deno.readTextFile(inputPath));
  const sessionId: string = doc.session_id;
  const events = (doc.snapshots as [string, { type: number; timestamp: number; data: unknown }][])
    .map((row) => row[1])
    .sort((a, b) => a.timestamp - b.timestamp);
  if (events.length === 0) {
    console.error('No snapshot events in input.');
    Deno.exit(1);
  }

  const startTs = events[0].timestamp;
  const startedAt = new Date(startTs).toISOString();
  const rel = (ts: number) => Math.max(0, Math.round(ts - startTs));

  const mirror = new Mirror();
  const actions: UserAction[] = [];
  const navs: { t: number; url: string; pathname: string }[] = [];
  const requests: RawRequest[] = [];
  let appOrigin: string | undefined;
  let actionSeq = 0;
  const nextActionId = () => `a${++actionSeq}`;

  let currentUrl: URL | undefined;
  const context = () =>
    currentUrl ? { url: currentUrl.href, pathname: currentUrl.pathname } : undefined;

  const pushNavigation = (ts: number, href: string) => {
    const url = new URL(href);
    appOrigin ??= url.origin;
    const last = navs.at(-1);
    // Meta events and $url_changed customs often report the same transition.
    if (last && last.url === url.href && rel(ts) - last.t < 1500) return;
    currentUrl = url;
    navs.push({ t: rel(ts), url: url.href, pathname: url.pathname });
    actions.push({
      id: nextActionId(),
      t: rel(ts),
      type: navs.length === 1 ? 'view' : 'navigate',
      fingerprint: { tag: 'document' },
      context: context(),
    });
  };

  let scrollBurst: { t: number; nodeId: number; lastTs: number } | null = null;
  const flushScroll = () => {
    if (!scrollBurst) return;
    actions.push({
      id: nextActionId(),
      t: scrollBurst.t,
      type: 'scroll',
      fingerprint: buildFingerprint(mirror, scrollBurst.nodeId) ?? { tag: 'document' },
      context: context(),
    });
    scrollBurst = null;
  };

  for (const event of events) {
    const data = (await decompressEventData(event.data)) as Record<string, unknown>;

    if (event.type === EventType.FullSnapshot) {
      mirror.reset((data as { node: SNode }).node);
    } else if (event.type === EventType.Meta) {
      pushNavigation(event.timestamp, (data as { href: string }).href);
    } else if (event.type === EventType.Custom) {
      const custom = data as { tag: string; payload?: { href?: string } };
      if (custom.tag === '$url_changed' && custom.payload?.href) {
        pushNavigation(event.timestamp, custom.payload.href);
      }
    } else if (event.type === EventType.Plugin) {
      const plugin = data as { plugin: string; payload?: { requests?: RawRequest[] } };
      if (plugin.plugin === 'rrweb/network@1') requests.push(...(plugin.payload?.requests ?? []));
    } else if (event.type === EventType.IncrementalSnapshot) {
      const inc = data as { source: number; type?: number; id?: number; text?: string };
      if (inc.source === IncrementalSource.Mutation) {
        // deno-lint-ignore no-explicit-any
        mirror.applyMutation(inc as any);
      } else if (inc.source === IncrementalSource.MouseInteraction && inc.type === MouseInteraction.Click) {
        flushScroll();
        actions.push({
          id: nextActionId(),
          t: rel(event.timestamp),
          type: 'click',
          fingerprint: buildFingerprint(mirror, inc.id!) ?? { tag: 'unknown' },
          context: context(),
        });
      } else if (inc.source === IncrementalSource.Input) {
        flushScroll();
        // Input values are not captured (privacy) — the fingerprint is the signal.
        actions.push({
          id: nextActionId(),
          t: rel(event.timestamp),
          type: 'change',
          fingerprint: buildFingerprint(mirror, inc.id!) ?? { tag: 'unknown' },
          context: context(),
        });
      } else if (inc.source === IncrementalSource.Scroll) {
        const ts = rel(event.timestamp);
        if (scrollBurst && ts - scrollBurst.lastTs <= 1000 && scrollBurst.nodeId === inc.id) {
          scrollBurst.lastTs = ts;
        } else {
          flushScroll();
          scrollBurst = { t: ts, nodeId: inc.id!, lastTs: ts };
        }
      }
    }
  }
  flushScroll();
  actions.sort((a, b) => a.t - b.t);

  // dwellMs: each view/navigate holds the page until the next navigation.
  const sessionEnd = rel(events.at(-1)!.timestamp);
  const navActions = actions.filter((a) => a.type === 'view' || a.type === 'navigate');
  navActions.forEach((a, i) => {
    a.dwellMs = (i + 1 < navActions.length ? navActions[i + 1].t : sessionEnd) - a.t;
  });

  // ---------- derived events ----------

  const dropped: Record<string, number> = {};
  const drop = (why: string) => (dropped[why] = (dropped[why] ?? 0) + 1);
  const derived: (DerivedEvent & { _page?: string })[] = [];
  const pageAt = (t: number) => {
    let active = navs[0];
    for (const nav of navs) if (nav.t <= t) active = nav;
    return active ? `page:${routeTemplate(active.pathname)}` : undefined;
  };
  const causeAt = (t: number) => {
    let best: UserAction | undefined;
    for (const a of actions) {
      if (a.t > t) break;
      if (t - a.t > 3000) continue;
      if (a.type === 'click' || a.type === 'change' || a.type === 'submit') best = a;
      else if ((a.type === 'navigate' || a.type === 'view') && !best) best = a;
    }
    return best?.id;
  };

  for (const req of requests) {
    if (!/^https?:\/\//.test(req.name ?? '')) {
      drop(`non-url:${req.entryType}`);
      continue;
    }
    const url = new URL(req.name);
    const ts = req.timestamp ?? (req.timeOrigin ?? startTs) + (req.startTime ?? 0);
    const t = rel(ts);
    const durationMs = req.duration != null ? Math.round(req.duration) : undefined;
    const status = req.responseStatus || undefined;
    const failed = status != null && status >= 400;

    if (TELEMETRY.test(req.name)) {
      drop('telemetry');
      continue;
    }
    if (req.entryType === 'navigation') {
      derived.push({ t, type: 'page-load', target: { url: url.origin + url.pathname }, durationMs, status, _page: pageAt(t) });
      continue;
    }
    if (req.initiatorType !== 'fetch' && req.initiatorType !== 'xmlhttprequest') {
      drop(`asset:${req.initiatorType ?? req.entryType}`);
      continue;
    }

    const external = appOrigin != null && url.origin !== appOrigin;
    if (external) {
      // Supabase REST is direct table access from the browser.
      const restTable = url.pathname.match(/^\/rest\/v1\/([^/?]+)/)?.[1];
      const type = failed ? 'error' : restTable ? 'db-read' : 'service-call';
      derived.push({
        t,
        type,
        target: {
          url: url.origin + url.pathname,
          name: url.hostname.split('.').at(-2) ?? url.hostname,
          ...(restTable ? { table: restTable } : {}),
        },
        causedBy: causeAt(t),
        durationMs,
        status,
        _page: pageAt(t),
      });
    } else if (url.pathname.startsWith('/api/')) {
      derived.push({
        t,
        type: failed ? 'error' : 'api-call',
        target: { url: routeTemplate(url.pathname), method: req.method },
        causedBy: causeAt(t),
        durationMs,
        status,
        _page: pageAt(t),
      });
    } else {
      drop('same-origin-prefetch'); // Next.js RSC/prefetch fetches to page paths
    }
  }
  derived.sort((a, b) => a.t - b.t);

  // ---------- L2 engagement log ----------

  const engagementLog = parseEngagementLog({
    version: 1,
    capturedAt: new Date().toISOString(),
    app: appOrigin ? new URL(appOrigin).hostname : undefined,
    sessions: [
      {
        id: sessionId,
        source: 'recorded',
        startedAt,
        actions,
        events: derived.map(({ _page: _, ...event }) => event),
      },
    ],
  });

  // ---------- L1 affordance map ----------

  const nodes = new Map<string, L1Node>();
  const edgeSet = new Map<string, Edge>();
  const addEdge = (from: string, to: string, kind: Edge['kind']) => {
    edgeSet.set(`${from}→${to}→${kind}`, { from, to, kind });
  };

  for (const nav of navs) {
    const route = routeTemplate(nav.pathname);
    const id = `page:${route}`;
    if (!nodes.has(id)) {
      // auth is unobservable from a recording; 'public' is the conservative floor.
      nodes.set(id, { id, type: 'page', label: route, route, auth: 'public', counts: {} });
    }
  }
  for (const event of derived) {
    const page = event._page;
    if (event.type === 'api-call' || (event.type === 'error' && event.target.url?.startsWith('/api/'))) {
      const id = event.target.url!;
      if (!nodes.has(id)) {
        nodes.set(id, { id, type: 'api', label: id.replace(/^\/api\//, ''), verbs: [], auth: 'public', counts: {} });
      }
      if (page && nodes.has(page)) addEdge(page, id, 'page-api');
    } else if (event.type === 'service-call' || event.type === 'db-read') {
      const svcName = event.target.name!;
      const svcId = `svc:${svcName}`;
      if (!nodes.has(svcId)) nodes.set(svcId, { id: svcId, type: 'service', label: svcName });
      if (page && nodes.has(page)) addEdge(page, svcId, 'page-service');
      if (event.target.table) {
        const tableId = `table:${event.target.table}`;
        // Isolated by design: no page→table edge kind exists (L1 spec §3);
        // the L2 db-read events align to these ids at projection time.
        if (!nodes.has(tableId)) {
          nodes.set(tableId, { id: tableId, type: 'table', label: event.target.table });
        }
      }
    }
  }

  const edges = [...edgeSet.values()];
  for (const node of nodes.values()) {
    if (node.type === 'page') {
      const apis = edges.filter((e) => e.from === node.id && e.kind === 'page-api').length;
      if (apis) node.counts = { apis };
    }
  }
  const nodeList = [...nodes.values()];
  const count = (type: L1Node['type']) => nodeList.filter((n) => n.type === type).length;
  const affordanceMap = parseAffordanceMap({
    version: 1,
    generatedAt: new Date().toISOString(),
    source: appOrigin ? new URL(appOrigin).hostname : '.',
    nodes: nodeList,
    edges,
    summary: {
      pages: count('page'),
      apis: count('api'),
      components: count('component'),
      tables: count('table'),
      buckets: count('bucket'),
      services: count('service'),
      infra: count('infra'),
      edges: edges.length,
    },
  });

  // ---------- write + report ----------

  const bundle = parseSpecBundle({
    version: 1,
    kind: 'spec-bundle',
    bundledAt: new Date().toISOString(),
    app: appOrigin ? new URL(appOrigin).hostname : undefined,
    map: affordanceMap,
    engagement: engagementLog,
  });

  const stem = inputPath.replace(/\.json$/, '');
  const bundlePath = `${stem}.bundle.json`;
  await Deno.writeTextFile(bundlePath, JSON.stringify(bundle, null, 2));

  console.log(`\nBundle ${bundlePath}`);
  console.log(`L1 map:`);
  console.log(
    `   ${affordanceMap.summary.pages} pages, ${affordanceMap.summary.apis} apis, ` +
      `${affordanceMap.summary.services} services, ${affordanceMap.summary.tables} tables, ` +
      `${affordanceMap.summary.edges} edges`,
  );
  console.log(`L2 engagement:`);
  console.log(`   ${actions.length} actions, ${derived.length} events (dropped: ${JSON.stringify(dropped)})`);

  console.log('\nUser flow:');
  const fmt = (t: number) => {
    const s = Math.floor(t / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  for (const a of actions) {
    if (a.type === 'scroll') continue;
    const caused = derived.filter((e) => e.causedBy === a.id && e.type !== 'page-load');
    const where = a.context?.pathname ?? '';
    const what =
      a.type === 'view' || a.type === 'navigate'
        ? `${a.type} ${where}${a.dwellMs ? ` (${fmt(a.dwellMs)} dwell)` : ''}`
        : `${a.type} <${a.fingerprint.tag}>${a.fingerprint.text ? ` "${a.fingerprint.text}"` : ''} on ${where}`;
    console.log(`  ${fmt(a.t)}  ${what}`);
    for (const e of caused) {
      const target = e.target.url ?? e.target.table ?? e.target.name;
      console.log(`          ↳ ${e.type} ${target}${e.status ? ` (${e.status})` : ''}`);
    }
  }
}

if (import.meta.main) {
  await main().catch((err) => {
    console.error(`\nError: ${err.message}`);
    Deno.exit(1);
  });
}
