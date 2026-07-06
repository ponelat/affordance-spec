/**
 * Canonical schema for a spec bundle — a single-file transport envelope for
 * the artifacts of both specs (see `AFFORDANCE-MAP-SPEC.md` and
 * `ENGAGEMENT-SPEC.md`).
 *
 * The two specs deliberately keep three artifacts with three lifecycles
 * (generated map / captured recordings / curated catalog) so they can never
 * clobber each other. A bundle does NOT merge those lifecycles — it is pure
 * transport: one JSON that an importer can sniff (`kind: 'spec-bundle'`),
 * split back into its parts, and validate part-by-part. Each part is optional;
 * a bundle must carry at least one.
 *
 * Being the only place the artifacts travel together, the bundle is also the
 * one place cross-artifact integrity CAN be checked: when both a map and a
 * catalog are present, every declared affordance must reference a node the map
 * actually has (ENGAGEMENT-SPEC §8 — catalog entries reference the *current*
 * L1, so a dangling reference is an error, not a warning). Recordings are
 * exempt: they are immutable history and re-align by projection.
 */
import { z } from 'zod';
import { AffordanceMap } from './schema.js';
import { EngagementLog, AffordanceCatalog } from './engagement-schema.js';

export const SpecBundle = z
  .object({
    /** Schema version, bumped on breaking shape changes. */
    version: z.literal(1).default(1),
    /** Discriminator so an importer can sniff a bundle vs a bare artifact. */
    kind: z.literal('spec-bundle'),
    /** ISO timestamp of when the bundle was written. */
    bundledAt: z.string().datetime(),
    /** The app both parts describe, e.g. `example-app`. Informational. */
    app: z.string().optional(),
    /** L1 — the generated structural map. */
    map: AffordanceMap.optional(),
    /** L2 — captured, immutable recordings. */
    engagement: EngagementLog.optional(),
    /** L2 — the curated catalog: declared affordances + flows. */
    catalog: AffordanceCatalog.optional(),
  })
  .superRefine((bundle, ctx) => {
    if (!bundle.map && !bundle.engagement && !bundle.catalog) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'empty bundle: at least one of map, engagement, catalog is required',
      });
    }
    // Cross-artifact integrity (ENGAGEMENT-SPEC §8): a catalog travelling with
    // a map must reference nodes that map actually has.
    if (bundle.map && bundle.catalog) {
      const ids = new Set(bundle.map.nodes.map((n) => n.id));
      bundle.catalog.affordances.forEach((a, ai) => {
        if (!ids.has(a.parentNode))
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['catalog', 'affordances', ai, 'parentNode'],
            message: `unknown map node "${a.parentNode}"`,
          });
        a.outcomes.forEach((o, oi) => {
          if (!ids.has(o.node))
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['catalog', 'affordances', ai, 'outcomes', oi, 'node'],
              message: `unknown map node "${o.node}"`,
            });
        });
      });
    }
  });
export type SpecBundle = z.infer<typeof SpecBundle>;

/** Parse and validate unknown data into a typed `SpecBundle` (throws on error). */
export function parseSpecBundle(data: unknown): SpecBundle {
  return SpecBundle.parse(data);
}
