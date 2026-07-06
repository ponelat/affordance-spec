/**
 * Canonical schema for the engagement map — the L2 layer over the affordance
 * map (see `ENGAGEMENT-SPEC.md` and `AFFORDANCE-MAP-SPEC.md` §5).
 *
 * Zod is the single source of truth. From it we derive:
 *   - static TypeScript types (`EngagementLog`, `Session`, `Affordance`, …)
 *   - runtime validation (`parseEngagementLog`, `parseAffordanceCatalog`)
 *   - JSON Schema artifacts (see `scripts/emit-schema.ts`)
 *
 * Two documents are specified here, with distinct lifecycles:
 *   - EngagementLog    — captured & immutable: raw user-actions + derived events.
 *   - AffordanceCatalog — curated: declared affordances + named flows.
 *
 * Both key on the affordance map's durable ResourceID, but *loosely*:
 * alignment is a re-runnable projection, never a stored foreign key, so the L1
 * map can regenerate without invalidating a recording.
 */
import { z } from 'zod';

/** A reference into the L1 affordance-map id space, e.g. `page:/dashboard`, `/api/items`. */
const ResourceID = z.string().min(1);
const Id = z.string().min(1);
/** Milliseconds — a non-negative integer offset or duration. */
const ms = z.number().int().nonnegative();

/** Where a session came from — the spine that sets how much to trust it. */
export const SessionSource = z.enum(['recorded', 'authored', 'synthesized']);
export type SessionSource = z.infer<typeof SessionSource>;

/** The primary stream: what the user did, anchored at a UI surface. */
export const UserActionType = z.enum(['click', 'type', 'scroll', 'submit', 'change', 'navigate', 'view']);
export type UserActionType = z.infer<typeof UserActionType>;

/** The consequence stream: what the app did in response, on a downstream resource. */
export const DerivedEventType = z.enum([
  'api-call',
  'page-load',
  'db-insert',
  'db-read',
  'bucket-write',
  'service-call',
  'error',
]);
export type DerivedEventType = z.infer<typeof DerivedEventType>;

/** Where an affordance leads — the resource category of an outcome. */
export const OutcomeKind = z.enum(['api', 'page', 'table', 'bucket', 'service', 'infra']);
export type OutcomeKind = z.infer<typeof OutcomeKind>;

/** Authored/promoted vs projected from recordings. */
export const Provenance = z.enum(['declared', 'discovered']);
export type Provenance = z.infer<typeof Provenance>;

/** `high` when matched on a stable handle; `low` when structural only. */
export const Confidence = z.enum(['high', 'low']);
export type Confidence = z.infer<typeof Confidence>;

/** One element in a captured fingerprint — the target or one of its ancestors. */
export const FingerprintElement = z.object({
  tag: z.string().min(1),
  id: z.string().optional(),
  classes: z.array(z.string()).optional(),
  /** Arbitrary attributes, incl. the stable `data-*` handles alignment prefers. */
  attrs: z.record(z.string()).optional(),
  text: z.string().optional(),
  href: z.string().optional(),
  name: z.string().optional(),
  position: z.object({ nthChild: ms, nthOfType: ms }).partial().optional(),
});
export type FingerprintElement = z.infer<typeof FingerprintElement>;

/**
 * PostHog-style structural identity of a user-action: the target element plus
 * up to three ancestors. Capture is architecture-agnostic — this is what
 * alignment and clustering key on (see spec §4), never a ResourceID directly.
 */
export const Fingerprint = FingerprintElement.extend({
  ancestors: z.array(FingerprintElement).max(3).optional(),
});
export type Fingerprint = z.infer<typeof Fingerprint>;

/** The primary stream — what the user did. */
export const UserAction = z.object({
  /** Unique within the session; the target of `DerivedEvent.causedBy`. */
  id: Id,
  /** Milliseconds since `session.startedAt`. */
  t: ms,
  type: UserActionType,
  fingerprint: Fingerprint,
  /** Raw runtime context; feeds parent resolution. The aligned node is NOT stored. */
  context: z.object({ url: z.string(), pathname: z.string(), referrer: z.string() }).partial().optional(),
  /** Time-on-page lives here, on the view/navigate action that brackets a visit. */
  dwellMs: ms.optional(),
});
export type UserAction = z.infer<typeof UserAction>;

/** The consequence stream — what the app did in response. */
export const DerivedEvent = z.object({
  /** Milliseconds since `session.startedAt`. */
  t: ms,
  type: DerivedEventType,
  /** Raw handle on the resource; aligned to a ResourceID later. */
  target: z.object({ url: z.string(), method: z.string(), table: z.string(), name: z.string() }).partial(),
  /** The `UserAction.id` that triggered it. Optional — orphan events are first-class. */
  causedBy: Id.optional(),
  durationMs: ms.optional(),
  /** e.g. HTTP status; `>= 400` plus `type: error` mark failures. */
  status: z.number().int().optional(),
});
export type DerivedEvent = z.infer<typeof DerivedEvent>;

/** One continuous visit — two flat, parallel streams joined by `causedBy`. */
export const Session = z.object({
  id: Id,
  source: SessionSource,
  startedAt: z.string().datetime(),
  user: z.object({ distinctId: z.string(), isQA: z.boolean() }).partial().optional(),
  actions: z.array(UserAction),
  events: z.array(DerivedEvent).default([]),
});
export type Session = z.infer<typeof Session>;

/** A captured recording: a batch of sessions written together. Immutable. */
export const EngagementLog = z
  .object({
    /** Schema version, bumped on breaking shape changes. */
    version: z.literal(1).default(1),
    /** ISO timestamp of when the batch was written. */
    capturedAt: z.string().datetime(),
    /** The L1 `source` this engagement targets, e.g. `example-app`. Informational. */
    app: z.string().optional(),
    sessions: z.array(Session),
  })
  .superRefine((log, ctx) => {
    log.sessions.forEach((s, si) => {
      // Action ids are unique within a session, and every causedBy must resolve.
      const actionIds = new Set<string>();
      s.actions.forEach((a, ai) => {
        if (actionIds.has(a.id))
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sessions', si, 'actions', ai, 'id'], message: `duplicate action id "${a.id}"` });
        actionIds.add(a.id);
      });
      s.events.forEach((e, ei) => {
        if (e.causedBy !== undefined && !actionIds.has(e.causedBy))
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sessions', si, 'events', ei, 'causedBy'], message: `unknown action "${e.causedBy}"` });
      });
    });
  });
export type EngagementLog = z.infer<typeof EngagementLog>;

/** Where an affordance leads. */
export const Outcome = z.object({
  kind: OutcomeKind,
  node: ResourceID,
  /** Fraction of the affordance's actions this outcome followed (0–1). */
  frequency: z.number().min(0).max(1).optional(),
});
export type Outcome = z.infer<typeof Outcome>;

/**
 * A possible user-action at a node — the joint between L1 structure and L2
 * behaviour. `discovered` instances are a *derived view* over recordings (not
 * stored); the catalog (below) holds only `declared` ones.
 */
export const Affordance = z.object({
  /** Content hash — shared by a discovery and its later promotion (spec §4.3). */
  id: Id,
  /** The page/component it lives on — the minimum an analyst must supply. */
  parentNode: ResourceID,
  trigger: UserActionType,
  /** Human/AI name. Present on declared, absent on raw discovered. */
  label: z.string().optional(),
  outcomes: z.array(Outcome).default([]),
  provenance: Provenance,
  /** Discovered only: how many sessions exercised it. Drives UI filtering. */
  support: ms.optional(),
  /** Discovered only: match confidence (spec §4.2). */
  confidence: Confidence.optional(),
});
export type Affordance = z.infer<typeof Affordance>;

/** A name over an ordered list of affordances — a designed/expected journey. */
export const Flow = z.object({
  id: Id,
  name: z.string().min(1),
  /** Ordered affordance ids. A step may name a declared-but-unobserved affordance. */
  steps: z.array(Id),
  notes: z.string().optional(),
});
export type Flow = z.infer<typeof Flow>;

/** The curated document: declared affordances + named flows. */
export const AffordanceCatalog = z
  .object({
    version: z.literal(1).default(1),
    app: z.string().optional(),
    affordances: z.array(Affordance).default([]),
    flows: z.array(Flow).default([]),
  })
  .superRefine((cat, ctx) => {
    const affIds = new Set(cat.affordances.map((a) => a.id));
    // The catalog holds only declared affordances; discoveries stay a derived view.
    cat.affordances.forEach((a, ai) => {
      if (a.provenance !== 'declared')
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['affordances', ai, 'provenance'], message: `catalog holds only declared affordances (got "${a.provenance}")` });
    });
    // Every flow step must reference a known affordance.
    cat.flows.forEach((f, fi) => {
      f.steps.forEach((s, si) => {
        if (!affIds.has(s))
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['flows', fi, 'steps', si], message: `unknown affordance "${s}"` });
      });
    });
  });
export type AffordanceCatalog = z.infer<typeof AffordanceCatalog>;

/** Parse and validate unknown data into a typed `EngagementLog` (throws on error). */
export function parseEngagementLog(data: unknown): EngagementLog {
  return EngagementLog.parse(data);
}

/** Parse and validate unknown data into a typed `AffordanceCatalog` (throws on error). */
export function parseAffordanceCatalog(data: unknown): AffordanceCatalog {
  return AffordanceCatalog.parse(data);
}
