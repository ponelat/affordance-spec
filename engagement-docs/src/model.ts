/**
 * The engagement schema, described.
 *
 * Human-facing companion data for the L2 doc site: field-level prose, enum
 * meanings, the affordance 2×2, and the canonicalization heuristic that the
 * runtime Zod schema cannot carry. Derived faithfully from `../../ENGAGEMENT-SPEC.md`.
 *
 * The *contract* lives in `../../src/engagement-schema.ts` — that is what the
 * live validator runs. This file only explains it.
 */

export interface FieldSpec {
  name: string;
  type: string;
  required: 'yes' | 'no' | 'derived';
  notes: string;
}

export interface EnumSpec {
  name: string;
  what: string;
  values: { value: string; meaning: string; fg: string; bg: string }[];
}

/** Soft pill palette, reusing the map's hues so the two sites feel like one. */
const C = {
  green: { fg: '#2a9568', bg: '#e3f6ee' },
  blue: { fg: '#3a64b0', bg: '#e9f0fe' },
  purple: { fg: '#6b54c0', bg: '#efeafe' },
  amber: { fg: '#9a6a1c', bg: '#fcf0df' },
  pink: { fg: '#b03a6e', bg: '#fde8f1' },
  teal: { fg: '#1f8a98', bg: '#e1f6f8' },
  grey: { fg: '#6b7280', bg: '#eef0f4' },
};

// ---------- the three artifacts ----------
export interface ArtifactSpec {
  name: string;
  file: string;
  lifecycle: string;
  owner: string;
  holds: string;
  accent: string;
}

export const ARTIFACTS: ArtifactSpec[] = [
  {
    name: 'Affordance map (L1)',
    file: 'affordance-map.json',
    lifecycle: 'generated — scanner overwrites',
    owner: 'scan.ts',
    holds: 'structural nodes/edges + durable ResourceIDs',
    accent: '#5b8def',
  },
  {
    name: 'Engagement recording',
    file: 'EngagementLog',
    lifecycle: 'captured, immutable',
    owner: 'capture client',
    holds: 'raw fingerprinted user-actions + derived events',
    accent: '#36a978',
  },
  {
    name: 'Affordance catalog',
    file: 'AffordanceCatalog',
    lifecycle: 'curated',
    owner: 'human / AI analyst',
    holds: 'declared affordances + named flows',
    accent: '#8b6fe0',
  },
];

// ---------- field tables ----------
export const LOG_DOC_FIELDS: FieldSpec[] = [
  { name: 'version', type: '1 (literal)', required: 'yes', notes: 'Bumped only on a breaking shape change.' },
  { name: 'capturedAt', type: 'ISO-8601 datetime', required: 'yes', notes: 'When the batch was written, UTC.' },
  { name: 'app', type: 'string', required: 'no', notes: 'The L1 source this engagement targets, e.g. example-app.' },
  { name: 'sessions', type: 'Session[]', required: 'yes', notes: 'One or more visits captured together.' },
];

export const SESSION_FIELDS: FieldSpec[] = [
  { name: 'id', type: 'string', required: 'yes', notes: 'Unique within the document.' },
  { name: 'source', type: 'SessionSource', required: 'yes', notes: 'recorded · authored · synthesized — sets how much to trust it.' },
  { name: 'startedAt', type: 'ISO-8601 datetime', required: 'yes', notes: 'Session start; action/event t are offsets from here.' },
  { name: 'user', type: '{ distinctId?, isQA? }', required: 'no', notes: 'Anonymous id à la PostHog distinct_id; isQA flags a QA run.' },
  { name: 'actions', type: 'UserAction[]', required: 'yes', notes: 'The primary stream — what the user did.' },
  { name: 'events', type: 'DerivedEvent[]', required: 'no', notes: 'The consequence stream. Defaults to [].' },
];

export const USER_ACTION_FIELDS: FieldSpec[] = [
  { name: 'id', type: 'string', required: 'yes', notes: 'Unique within the session; the target of causedBy.' },
  { name: 't', type: 'int ≥ 0', required: 'yes', notes: 'Milliseconds since session.startedAt.' },
  { name: 'type', type: 'UserActionType', required: 'yes', notes: 'click · type · scroll · submit · change · navigate · view.' },
  { name: 'fingerprint', type: 'Fingerprint', required: 'yes', notes: 'PostHog-style element identity — what alignment keys on.' },
  { name: 'context', type: '{ url?, pathname?, referrer? }', required: 'no', notes: 'Raw runtime context; feeds parent resolution.' },
  { name: 'dwellMs', type: 'int ≥ 0', required: 'no', notes: '“Time on page” — lives on the view/navigate action.' },
];

export const FINGERPRINT_FIELDS: FieldSpec[] = [
  { name: 'tag', type: 'string', required: 'yes', notes: 'The target element tag.' },
  { name: 'id', type: 'string', required: 'no', notes: 'DOM id, when present (often volatile — stripped at P2).' },
  { name: 'classes', type: 'string[]', required: 'no', notes: 'Class list (generated hashes are stripped at P2).' },
  { name: 'attrs', type: 'record<string>', required: 'no', notes: 'Arbitrary attributes — incl. the stable data-* handles P1 prefers.' },
  { name: 'text', type: 'string', required: 'no', notes: 'Truncated text content.' },
  { name: 'href', type: 'string', required: 'no', notes: 'Link target, normalized to a route template at P2.' },
  { name: 'name', type: 'string', required: 'no', notes: 'Form field name.' },
  { name: 'ancestors', type: 'FingerprintElement[≤3]', required: 'no', notes: 'Up to three ancestors for structural disambiguation.' },
];

export const DERIVED_EVENT_FIELDS: FieldSpec[] = [
  { name: 't', type: 'int ≥ 0', required: 'yes', notes: 'Milliseconds since session.startedAt.' },
  { name: 'type', type: 'DerivedEventType', required: 'yes', notes: 'api-call · page-load · db-insert · db-read · bucket-write · service-call · error.' },
  { name: 'target', type: '{ url?, method?, table?, name? }', required: 'yes', notes: 'Raw handle on the resource; aligned to a ResourceID later.' },
  { name: 'causedBy', type: 'string', required: 'no', notes: 'The UserAction.id that triggered it. Optional — orphans are first-class.' },
  { name: 'durationMs', type: 'int ≥ 0', required: 'no', notes: 'How long the consequence took.' },
  { name: 'status', type: 'int', required: 'no', notes: 'e.g. HTTP status; ≥ 400 plus type:error mark failures.' },
];

export const AFFORDANCE_FIELDS: FieldSpec[] = [
  { name: 'id', type: 'string', required: 'yes', notes: 'Content hash — shared by a discovery and its later promotion.' },
  { name: 'parentNode', type: 'ResourceID', required: 'yes', notes: 'The page/component it lives on. The minimum an analyst supplies.' },
  { name: 'trigger', type: 'UserActionType', required: 'yes', notes: 'What exercises it.' },
  { name: 'label', type: 'string', required: 'no', notes: 'Human/AI name. Present on declared, absent on raw discovered.' },
  { name: 'outcomes', type: 'Outcome[]', required: 'no', notes: 'Where it leads. Defaults to [].' },
  { name: 'provenance', type: 'declared | discovered', required: 'yes', notes: 'Authored/promoted vs projected from recordings.' },
  { name: 'support', type: 'int ≥ 0', required: 'derived', notes: 'Discovered only: sessions that exercised it. Drives UI filtering.' },
  { name: 'confidence', type: 'high | low', required: 'derived', notes: 'Discovered only: high on a stable handle, low if structural only.' },
];

export const OUTCOME_FIELDS: FieldSpec[] = [
  { name: 'kind', type: 'OutcomeKind', required: 'yes', notes: 'api · page · table · bucket · service · infra.' },
  { name: 'node', type: 'ResourceID', required: 'yes', notes: 'The L1 node the outcome lands on.' },
  { name: 'frequency', type: '0–1', required: 'no', notes: 'Fraction of the affordance’s actions this outcome followed.' },
];

export const CATALOG_DOC_FIELDS: FieldSpec[] = [
  { name: 'version', type: '1 (literal)', required: 'yes', notes: 'Bumped only on a breaking shape change.' },
  { name: 'app', type: 'string', required: 'no', notes: 'The L1 source this catalog targets.' },
  { name: 'affordances', type: 'Affordance[]', required: 'no', notes: 'Declared only — discoveries stay a derived view. Defaults [].' },
  { name: 'flows', type: 'Flow[]', required: 'no', notes: 'Named ordered lists of affordance ids. Defaults [].' },
];

export const FLOW_FIELDS: FieldSpec[] = [
  { name: 'id', type: 'string', required: 'yes', notes: 'Unique within the catalog.' },
  { name: 'name', type: 'string', required: 'yes', notes: 'The journey’s human name.' },
  { name: 'steps', type: 'string[]', required: 'yes', notes: 'Ordered affordance ids. A step may be declared-but-unobserved (a coverage assertion).' },
  { name: 'notes', type: 'string', required: 'no', notes: 'Optional prose.' },
];

// ---------- enums ----------
export const ENUMS: EnumSpec[] = [
  {
    name: 'SessionSource',
    what: 'The spine of the spec — where a session came from, and therefore how strictly its references are validated against the current L1 map.',
    values: [
      { value: 'recorded', meaning: 'real capture (lenient — history)', ...C.green },
      { value: 'authored', meaning: 'human-written (strict)', ...C.blue },
      { value: 'synthesized', meaning: 'machine-generated (strict)', ...C.purple },
    ],
  },
  {
    name: 'UserActionType',
    what: 'The primary stream. What the user did, anchored at a page or component.',
    values: [
      { value: 'click', meaning: '', ...C.blue },
      { value: 'type', meaning: '', ...C.blue },
      { value: 'scroll', meaning: '', ...C.blue },
      { value: 'submit', meaning: '', ...C.blue },
      { value: 'change', meaning: '', ...C.blue },
      { value: 'navigate', meaning: '', ...C.blue },
      { value: 'view', meaning: 'carries dwellMs', ...C.teal },
    ],
  },
  {
    name: 'DerivedEventType',
    what: 'The consequence stream. What the app did in response, on a downstream resource — an L1 edge traversal.',
    values: [
      { value: 'api-call', meaning: '', ...C.amber },
      { value: 'page-load', meaning: '', ...C.amber },
      { value: 'db-insert', meaning: '', ...C.amber },
      { value: 'db-read', meaning: '', ...C.amber },
      { value: 'bucket-write', meaning: '', ...C.amber },
      { value: 'service-call', meaning: '', ...C.amber },
      { value: 'error', meaning: 'failure', ...C.pink },
    ],
  },
  {
    name: 'OutcomeKind',
    what: 'The resource category an affordance’s outcome lands on — mirrors the L1 sink node types.',
    values: [
      { value: 'api', meaning: '', ...C.purple },
      { value: 'page', meaning: '', ...C.blue },
      { value: 'table', meaning: '', ...C.green },
      { value: 'bucket', meaning: '', ...C.amber },
      { value: 'service', meaning: '', ...C.pink },
      { value: 'infra', meaning: '', ...C.grey },
    ],
  },
  {
    name: 'Provenance',
    what: 'How an affordance came to be. Only declared lives in the catalog; discovered is a derived view over recordings.',
    values: [
      { value: 'declared', meaning: 'authored / promoted', ...C.blue },
      { value: 'discovered', meaning: 'projected from recordings', ...C.amber },
    ],
  },
  {
    name: 'Confidence',
    what: 'For a discovered affordance, how trustworthy its identity is.',
    values: [
      { value: 'high', meaning: 'matched on a stable handle', ...C.green },
      { value: 'low', meaning: 'structural fingerprint only', ...C.amber },
    ],
  },
];

// ---------- the affordance 2×2 ----------
export interface GridCell {
  label: string;
  detail: string;
  tone: 'good' | 'bad' | 'neutral' | 'empty';
}
export const GRID: { rows: string[]; cols: string[]; cells: GridCell[][] } = {
  cols: ['used', 'unused'],
  rows: ['declared', 'discovered', 'declared, never observed'],
  cells: [
    [
      { label: 'healthy', detail: 'named and exercised', tone: 'good' },
      { label: 'dead UI', detail: 'exists, nobody uses it', tone: 'bad' },
    ],
    [
      { label: 'candidate', detail: 'seen but unnamed — promote it', tone: 'neutral' },
      { label: '—', detail: '', tone: 'empty' },
    ],
    [
      { label: '—', detail: '', tone: 'empty' },
      { label: 'missing UI', detail: 'asserted but absent', tone: 'bad' },
    ],
  ],
};

// ---------- canonicalization heuristic ----------
export interface CanonStep {
  tier: string;
  confidence: string;
  rule: string;
}
export const CANON: CanonStep[] = [
  {
    tier: 'P1 — explicit handle',
    confidence: 'high',
    rule: 'First present of data-resource-id / data-testid / data-ph-capture-attribute / stable name / templated href. Identity = that handle. Stop.',
  },
  {
    tier: 'P2 — structural fallback',
    confidence: 'low',
    rule: 'Target + ≤3 ancestors each reduced to { tag, role|type }, plus normalized text (trim, lowercase, collapse; drop if numeric/dynamic/>40 chars), plus href as a route template.',
  },
];

export const STRIP: { what: string; why: string }[] = [
  { what: 'generated class hashes', why: '/^css-/, emotion/styled suffixes, /-[a-z0-9]{5,}$/' },
  { what: 'framework ids', why: '/^:r[0-9a-z]+:$/, uuids' },
  { what: 'exact nth-child indices', why: 'keep only “has siblings”, never the number' },
];

export const PROJECTION: { step: string; detail: string }[] = [
  { step: 'Canonicalize', detail: 'compute parentNode = routeTemplate(pathname) and affordanceId = stableHash(parentNode + trigger + canonicalKey).' },
  { step: 'Cluster', detail: 'group user-actions by affordanceId. support = distinct sessions. Default K = 1 — surface every fingerprint, filter in the UI.' },
  { step: 'Attribute outcomes', detail: 'collect events whose causedBy ∈ cluster; attach each with frequency. Default T = 0 — attach all, threshold in the UI.' },
  { step: 'Reconcile', detail: 'discovered by default; a catalog matcher on the same affordanceId makes it declared. This computes the 2×2.' },
];

// ---------- worked examples (seed the validators) ----------
export const LOG_EXAMPLE = {
  version: 1,
  capturedAt: '2026-06-25T14:00:00.000Z',
  app: 'example-app',
  sessions: [
    {
      id: 's_01',
      source: 'recorded',
      startedAt: '2026-06-25T13:58:12.000Z',
      user: { distinctId: 'anon_9f3', isQA: false },
      actions: [
        { id: 'a1', t: 0, type: 'view', dwellMs: 8200, fingerprint: { tag: 'main' }, context: { pathname: '/dashboard' } },
        {
          id: 'a2',
          t: 8200,
          type: 'click',
          fingerprint: { tag: 'button', attrs: { 'data-resource-id': 'item-create' }, text: 'Add item' },
          context: { pathname: '/dashboard' },
        },
      ],
      events: [
        { t: 8260, type: 'api-call', target: { url: '/api/items', method: 'POST' }, causedBy: 'a2', durationMs: 540, status: 200 },
        { t: 8820, type: 'db-insert', target: { table: 'items' }, causedBy: 'a2' },
      ],
    },
  ],
};

export const CATALOG_EXAMPLE = {
  version: 1,
  app: 'example-app',
  affordances: [
    { id: 'h_view_dashboard', parentNode: 'page:/dashboard', trigger: 'view', label: 'View dashboard', provenance: 'declared', outcomes: [] },
    {
      id: 'h_item_create',
      parentNode: 'page:/dashboard',
      trigger: 'click',
      label: 'Add item button',
      provenance: 'declared',
      outcomes: [{ kind: 'api', node: '/api/items' }],
    },
    { id: 'h_view_item', parentNode: 'page:/items/[id]', trigger: 'view', label: 'View item', provenance: 'declared', outcomes: [] },
  ],
  flows: [{ id: 'f_create', name: 'Create an item', steps: ['h_view_dashboard', 'h_item_create', 'h_view_item'] }],
};
