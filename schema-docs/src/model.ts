/**
 * The schema, described.
 *
 * This is the human-facing companion data for the doc site: field-level prose,
 * id forms, and "how to create" guidance that the runtime Zod schema cannot
 * carry. It is derived faithfully from `../../AFFORDANCE-MAP-SPEC.md` and stays visually
 * aligned with the map by reusing the parent project's palette (`theme.ts`).
 *
 * The *contract* still lives in `../../src/schema.ts` — that is what the live
 * validator runs. This file only explains it.
 */
import { TYPE_META, AUTH_META, VERB_COLOR, ORDER } from '../../src/theme.js';
import type { NodeType } from '../../src/schema.js';

export { TYPE_META, AUTH_META, VERB_COLOR, ORDER };

export interface FieldSpec {
  name: string;
  type: string;
  required: 'yes' | 'no' | 'derived';
  notes: string;
}

export interface TypeSpec {
  type: NodeType;
  /** Singular human name, e.g. "Page". */
  singular: string;
  /** One-line "what it is". */
  what: string;
  /** Base + type-specific fields. */
  fields: FieldSpec[];
  /** Realized id form, e.g. `page:<route>`. */
  idForm: string;
  /** How an author or scanner is meant to produce one. */
  howToCreate: string;
  /** A minimal, valid example node. */
  example: Record<string, unknown>;
  /** True for pure-sink resource nodes (table/bucket/service). */
  sink?: boolean;
}

const BASE_FIELDS: FieldSpec[] = [
  { name: 'id', type: 'string', required: 'yes', notes: 'Stable, unique, type-namespaced ResourceID. Survives refactors.' },
  { name: 'label', type: 'string', required: 'yes', notes: 'Human-readable name shown in the graph and sidebar.' },
  { name: 'file', type: 'string', required: 'no', notes: 'Repo-relative source path, when the node maps to a file.' },
  { name: 'type', type: 'enum', required: 'yes', notes: 'Discriminator — selects which extra fields apply.' },
];

export const TYPES: TypeSpec[] = [
  {
    type: 'page',
    singular: 'Page',
    what: 'A routable page or view — an entry point a user navigates to.',
    idForm: 'page:<route>',
    howToCreate:
      'Emit one per page/view. The id is the route, namespaced: page:/items/[id]. Use the route template, never a concrete URL. auth is inferred from path + auth-check patterns; counts.apis is the number of API routes the page fetches.',
    fields: [
      ...BASE_FIELDS,
      { name: 'route', type: 'string', required: 'yes', notes: 'Route path, e.g. /items/[id].' },
      { name: 'auth', type: 'AuthLevel', required: 'yes', notes: 'Inferred access level (heuristic, not a security audit).' },
      { name: 'counts.apis', type: 'int ≥ 0', required: 'no', notes: 'API routes this page calls. Defaults to {}.' },
    ],
    example: {
      id: 'page:/dashboard',
      type: 'page',
      label: '/dashboard',
      route: '/dashboard',
      auth: 'auth',
      file: 'src/app/dashboard/page.tsx',
      counts: { apis: 2 },
    },
  },
  {
    type: 'api',
    singular: 'API route',
    what: 'A server/API route handler that reads data and calls services.',
    idForm: '/api/<path>  (the route template is itself the id)',
    howToCreate:
      'Emit one per route handler. The id is the route template path itself — /api/items/[id], never /api/items/123 — so there is no per-value id explosion. verbs are the exported HTTP methods; counts roll up downstream tables / buckets / services.',
    fields: [
      ...BASE_FIELDS,
      { name: 'verbs', type: 'HttpVerb[]', required: 'no', notes: 'Exported HTTP methods. Defaults to [].' },
      { name: 'auth', type: 'AuthLevel', required: 'yes', notes: 'Inferred access level.' },
      { name: 'counts.tables', type: 'int ≥ 0', required: 'no', notes: 'DB tables touched. Part of counts, defaults {}.' },
      { name: 'counts.buckets', type: 'int ≥ 0', required: 'no', notes: 'Storage buckets touched.' },
      { name: 'counts.services', type: 'int ≥ 0', required: 'no', notes: 'External services used.' },
    ],
    example: {
      id: '/api/items',
      type: 'api',
      label: 'items',
      verbs: ['GET', 'POST'],
      auth: 'auth',
      file: 'src/app/api/items/route.ts',
      counts: { tables: 1, buckets: 0, services: 0 },
    },
  },
  {
    type: 'component',
    singular: 'Component',
    what: 'A shared UI component that itself calls an API.',
    idForm: 'comp:<name>',
    howToCreate:
      'Emit for components that call APIs (a presentational component with no edges becomes an isolated node). Today the id derives from the export name (comp:CheckoutForm); the target model is an author-assigned @resource-id annotation so it survives moves.',
    fields: [
      ...BASE_FIELDS,
      { name: 'counts.apis', type: 'int ≥ 0', required: 'no', notes: 'API routes it calls. Defaults to {}.' },
    ],
    example: { id: 'comp:CheckoutForm', type: 'component', label: 'CheckoutForm', file: 'src/components/CheckoutForm.tsx', counts: { apis: 1 } },
  },
  {
    type: 'table',
    singular: 'DB table',
    what: 'A database table. A pure sink — never a source of edges.',
    idForm: 'table:<name>',
    sink: true,
    howToCreate:
      'Emit one per table referenced by a route. The id is the table name (table:users) — a semantic key, stable by construction. Carries only the base fields.',
    fields: BASE_FIELDS,
    example: { id: 'table:items', type: 'table', label: 'items' },
  },
  {
    type: 'bucket',
    singular: 'Storage bucket',
    what: 'A storage bucket. A pure sink.',
    idForm: 'bucket:<name>',
    sink: true,
    howToCreate: 'Emit one per storage bucket referenced by a route. The id is the bucket name (bucket:uploads). Base fields only.',
    fields: BASE_FIELDS,
    example: { id: 'bucket:uploads', type: 'bucket', label: 'uploads' },
  },
  {
    type: 'service',
    singular: 'External service',
    what: 'An external integration used by a few routes (e.g. a payments or email API).',
    idForm: 'svc:<name>',
    sink: true,
    howToCreate:
      'Emit when an external-service SDK import is detected. The id is the service identifier (svc:Email). If it ends up consumed by ≥ 30 nodes it is reclassified as infra instead.',
    fields: BASE_FIELDS,
    example: { id: 'svc:Email', type: 'service', label: 'Email' },
  },
  {
    type: 'infra',
    singular: 'Infrastructure',
    what: 'A near-universal cross-cutting dependency (e.g. the database or analytics).',
    idForm: 'infra:<name>',
    howToCreate:
      'Not a separate kind — a service crosses into infra once at least INFRA_MIN_CONSUMERS nodes (default 30) consume it, so genuinely-external integrations stay legible instead of drowning in plumbing edges. consumers records that universality.',
    fields: [
      ...BASE_FIELDS,
      { name: 'consumers', type: 'int ≥ 0', required: 'no', notes: 'How many nodes consume it (its universality).' },
    ],
    example: { id: 'infra:Database', type: 'infra', label: 'Database', consumers: 151 },
  },
];

export interface EdgeSpec {
  kind: string;
  from: NodeType;
  to: NodeType;
  verb: string;
  example: { from: string; to: string };
}

/** The legal (from.type → to.type) pairing per edge kind, from SPEC §3. */
export const EDGES: EdgeSpec[] = [
  { kind: 'page-api', from: 'page', to: 'api', verb: 'calls', example: { from: 'page:/dashboard', to: '/api/items' } },
  { kind: 'comp-api', from: 'component', to: 'api', verb: 'calls', example: { from: 'comp:ItemCard', to: '/api/items' } },
  { kind: 'api-table', from: 'api', to: 'table', verb: 'reads/writes', example: { from: '/api/items', to: 'table:items' } },
  { kind: 'api-bucket', from: 'api', to: 'bucket', verb: 'stores in', example: { from: '/api/upload', to: 'bucket:uploads' } },
  { kind: 'api-service', from: 'api', to: 'service', verb: 'uses', example: { from: '/api/notify', to: 'svc:Email' } },
  { kind: 'page-service', from: 'page', to: 'service', verb: 'uses', example: { from: 'page:/checkout', to: 'svc:Payments' } },
  { kind: 'comp-service', from: 'component', to: 'service', verb: 'uses', example: { from: 'comp:CheckoutForm', to: 'svc:Payments' } },
  { kind: 'api-infra', from: 'api', to: 'infra', verb: 'depends on', example: { from: '/api/items', to: 'infra:Database' } },
  { kind: 'page-infra', from: 'page', to: 'infra', verb: 'depends on', example: { from: 'page:/dashboard', to: 'infra:Analytics' } },
  { kind: 'comp-infra', from: 'component', to: 'infra', verb: 'depends on', example: { from: 'comp:ItemCard', to: 'infra:Database' } },
];

export interface EnumSpec {
  name: string;
  what: string;
  values: { value: string; meaning: string; fg?: string; bg?: string }[];
}

export const ENUMS: EnumSpec[] = [
  {
    name: 'AuthLevel',
    what: 'Inferred access overlay for a page or route — heuristic, not a security audit. Derived from path prefixes and auth-check patterns.',
    values: (Object.keys(AUTH_META) as (keyof typeof AUTH_META)[]).map((k) => ({
      value: k,
      meaning: AUTH_META[k].label,
      fg: AUTH_META[k].fg,
      bg: AUTH_META[k].bg,
    })),
  },
  {
    name: 'HttpVerb',
    what: 'The HTTP methods an api route handler exports. Present only on api nodes.',
    values: (Object.keys(VERB_COLOR) as string[]).map((v) => ({ value: v, meaning: 'route handler method', fg: '#fff', bg: VERB_COLOR[v] })),
  },
];

/** The §5 ResourceID forms — the identity contract, copy-ready. */
export const ID_FORMS: { type: string; source: string; example: string }[] = [
  { type: 'page', source: 'route template', example: 'page:/about' },
  { type: 'component', source: '@resource-id annotation (target) / export name (today)', example: 'comp:Navbar' },
  { type: 'api', source: 'route template path (is the id)', example: '/api/items/[id]' },
  { type: 'table', source: 'schema.table_name', example: 'table:users' },
  { type: 'bucket', source: 'bucket name', example: 'bucket:uploads' },
  { type: 'service', source: 'service identifier', example: 'svc:Email' },
  { type: 'infra', source: 'dependency identifier', example: 'infra:Database' },
];

/** The §1 top-level document fields. */
export const DOC_FIELDS: FieldSpec[] = [
  { name: 'version', type: '1 (literal)', required: 'yes', notes: 'Bumped only on a breaking shape change.' },
  { name: 'generatedAt', type: 'ISO-8601 datetime', required: 'yes', notes: 'When the map was produced, UTC.' },
  { name: 'source', type: 'string', required: 'no', notes: 'Repo-relative root the map covers. Defaults to ".".' },
  { name: 'nodes', type: 'Node[]', required: 'yes', notes: 'Ids must be unique.' },
  { name: 'edges', type: 'Edge[]', required: 'yes', notes: 'Every endpoint must reference an existing node.' },
  { name: 'summary', type: 'Summary', required: 'yes', notes: 'Roll-up counts, surfaced in header/footer.' },
];

/** The complete, valid worked example from SPEC §8 — seeds the live validator. */
export const WORKED_EXAMPLE = {
  version: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  source: 'example-app',
  nodes: [
    { id: 'page:/dashboard', type: 'page', label: '/dashboard', route: '/dashboard', auth: 'auth', file: 'src/app/dashboard/page.tsx', counts: { apis: 1 } },
    { id: '/api/items', type: 'api', label: 'items', verbs: ['GET', 'POST'], auth: 'auth', file: 'src/app/api/items/route.ts', counts: { tables: 1, buckets: 0, services: 0 } },
    { id: 'table:items', type: 'table', label: 'items' },
    { id: 'infra:Database', type: 'infra', label: 'Database', consumers: 7 },
  ],
  edges: [
    { from: 'page:/dashboard', to: '/api/items', kind: 'page-api' },
    { from: '/api/items', to: 'table:items', kind: 'api-table' },
    { from: '/api/items', to: 'infra:Database', kind: 'api-infra' },
  ],
  summary: { pages: 1, apis: 1, components: 0, tables: 1, buckets: 0, services: 0, infra: 1, edges: 3 },
};
