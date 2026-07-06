/**
 * Canonical schema for an affordance map.
 *
 * Zod is the single source of truth. From it we derive:
 *   - static TypeScript types (`AffordanceMap`, `Node`, `Edge`, …)
 *   - runtime validation (`parseAffordanceMap`)
 *   - a JSON Schema artifact (see `scripts/emit-schema.ts`)
 *
 * A producer emits data that conforms to this schema; a consumer reads it.
 * Keeping one definition means the producer's output, any consumer, and the
 * published schema can never silently drift apart.
 */
import { z } from 'zod';

/** A resource category. Drives node typing, colour, and graph clustering. */
export const NodeType = z.enum([
  'page', // a routable page or view
  'api', // an API/server route handler
  'component', // a shared UI component
  'table', // a database table
  'bucket', // a storage bucket
  'service', // an external integration used by a few routes (e.g. a payments or email API)
  'infra', // a cross-cutting dependency used near-universally (e.g. the database or analytics)
]);
export type NodeType = z.infer<typeof NodeType>;

/** Access level inferred for a page or route. Heuristic, not a security audit. */
export const AuthLevel = z.enum(['public', 'auth', 'admin']);
export type AuthLevel = z.infer<typeof AuthLevel>;

/** HTTP verbs a route handler exports. */
export const HttpVerb = z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
export type HttpVerb = z.infer<typeof HttpVerb>;

/** The kind of relationship an edge represents (always source → target). */
export const EdgeKind = z.enum([
  'page-api', // a page calls an API route
  'comp-api', // a component calls an API route
  'api-table', // a route reads/writes a DB table
  'api-bucket', // a route reads/writes a storage bucket
  'api-service', // a route uses an external service
  'page-service', // a page uses an external service
  'comp-service', // a component uses an external service
  'api-infra', // a route depends on infrastructure
  'page-infra', // a page depends on infrastructure
  'comp-infra', // a component depends on infrastructure
]);
export type EdgeKind = z.infer<typeof EdgeKind>;

const Id = z.string().min(1);
const nonNegInt = z.number().int().nonnegative();

/** Fields shared by every node, regardless of type. */
const NodeBase = z.object({
  /** Stable unique id, namespaced by type, e.g. `page:/dashboard`, `table:users`. */
  id: Id,
  /** Human-readable label shown in the graph and sidebar. */
  label: z.string().min(1),
  /** Repo-relative source path, when the node maps to a file. */
  file: z.string().optional(),
});

export const PageNode = NodeBase.extend({
  type: z.literal('page'),
  /** Route path, e.g. `/items/[id]`. */
  route: z.string(),
  auth: AuthLevel,
  counts: z.object({ apis: nonNegInt }).partial().default({}),
});

export const ApiNode = NodeBase.extend({
  type: z.literal('api'),
  /** HTTP verbs this route exports. */
  verbs: z.array(HttpVerb).default([]),
  auth: AuthLevel,
  counts: z
    .object({ tables: nonNegInt, buckets: nonNegInt, services: nonNegInt })
    .partial()
    .default({}),
});

export const ComponentNode = NodeBase.extend({
  type: z.literal('component'),
  counts: z.object({ apis: nonNegInt }).partial().default({}),
});

export const TableNode = NodeBase.extend({ type: z.literal('table') });
export const BucketNode = NodeBase.extend({ type: z.literal('bucket') });
export const ServiceNode = NodeBase.extend({ type: z.literal('service') });
export const InfraNode = NodeBase.extend({
  type: z.literal('infra'),
  /** How many nodes consume this dependency (its universality). */
  consumers: nonNegInt.optional(),
});

export const Node = z.discriminatedUnion('type', [
  PageNode,
  ApiNode,
  ComponentNode,
  TableNode,
  BucketNode,
  ServiceNode,
  InfraNode,
]);
export type Node = z.infer<typeof Node>;
export type PageNode = z.infer<typeof PageNode>;
export type ApiNode = z.infer<typeof ApiNode>;
export type ComponentNode = z.infer<typeof ComponentNode>;

export const Edge = z.object({
  /** Source node id. */
  from: Id,
  /** Target node id. */
  to: Id,
  kind: EdgeKind,
});
export type Edge = z.infer<typeof Edge>;

/** Roll-up counts, surfaced in the header and footer. */
export const Summary = z.object({
  pages: nonNegInt,
  apis: nonNegInt,
  components: nonNegInt,
  buckets: nonNegInt,
  tables: nonNegInt,
  services: nonNegInt,
  infra: nonNegInt,
  edges: nonNegInt,
});
export type Summary = z.infer<typeof Summary>;

export const AffordanceMap = z
  .object({
    /** Schema version, bumped on breaking shape changes. */
    version: z.literal(1).default(1),
    /** ISO timestamp of when the map was produced. */
    generatedAt: z.string().datetime(),
    /** Repo-relative root the map covers (informational). */
    source: z.string().default('.'),
    nodes: z.array(Node),
    edges: z.array(Edge),
    summary: Summary,
  })
  .superRefine((map, ctx) => {
    // Referential integrity: every edge endpoint must be a known node.
    const ids = new Set(map.nodes.map((n) => n.id));
    map.edges.forEach((e, i) => {
      if (!ids.has(e.from))
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['edges', i, 'from'], message: `unknown node "${e.from}"` });
      if (!ids.has(e.to))
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['edges', i, 'to'], message: `unknown node "${e.to}"` });
    });
  });
export type AffordanceMap = z.infer<typeof AffordanceMap>;

/** Parse and validate unknown data into a typed `AffordanceMap` (throws on error). */
export function parseAffordanceMap(data: unknown): AffordanceMap {
  return AffordanceMap.parse(data);
}
