# Spec Bundle — Transport Envelope

This document specifies the **spec bundle**: a single JSON file that carries
any subset of the artifacts defined by this repo's two specs, so an importer
deals with one file instead of three.

It is deliberately **not a third data model**. The two specs keep three
artifacts with three lifecycles
([`ENGAGEMENT-SPEC.md`](ENGAGEMENT-SPEC.md) §1 — generated map / captured
recordings / curated catalog) precisely so a machine-generated artifact never
clobbers a hand-curated one. The bundle changes none of that: it is **pure
transport**. Splitting a bundle back into its parts is lossless, and each part
validates against its own schema, unchanged.

It is the prose companion to [`src/bundle-schema.ts`](src/bundle-schema.ts)
(Zod → types → `parseSpecBundle` → published
[JSON Schema](schema/spec-bundle.schema.json)). Where the two disagree, the
schema wins.

- **Producer:** anything that has more than one artifact in hand — e.g. a
  session converter emitting a map + recording together, or an export step
  packaging a map with its curated catalog.
- **Consumer:** any importer/tooling that wants one file to sniff, split, and
  validate.

---

## 1. Document

A bundle is a single JSON object:

| field        | type                | required | notes |
| ------------ | ------------------- | -------- | ----- |
| `version`    | `1`                 | yes      | Literal. Bumped only on a breaking shape change (same policy as both specs). |
| `kind`       | `"spec-bundle"`     | yes      | Discriminator. Lets an importer sniff a bundle vs. a bare artifact before parsing. |
| `bundledAt`  | ISO-8601 datetime   | yes      | When the bundle was written. UTC. Transport metadata only — each part keeps its own `generatedAt` / `capturedAt`. |
| `app`        | string              | no       | The app all parts describe, e.g. `example-app`. Informational. |
| `map`        | `AffordanceMap`     | no       | L1 — the generated structural map ([`AFFORDANCE-MAP-SPEC.md`](AFFORDANCE-MAP-SPEC.md)). |
| `engagement` | `EngagementLog`     | no       | L2 — captured, immutable recordings ([`ENGAGEMENT-SPEC.md`](ENGAGEMENT-SPEC.md) §2). |
| `catalog`    | `AffordanceCatalog` | no       | L2 — the curated document: declared affordances + named flows ([`ENGAGEMENT-SPEC.md`](ENGAGEMENT-SPEC.md) §3.3, §6). |

All three parts are optional, but a bundle **MUST carry at least one** — an
empty envelope is a validation error.

---

## 2. Multiplicity — journeys and flows

A single bundle scales to many of both kinds of "user flow":

- **Recorded journeys** — `engagement.sessions` is an array. A bundle may hold
  any number of sessions, each with its own parallel `actions` / `events`
  streams. A producer with several recordings merges them into one
  `EngagementLog` rather than emitting several bundles.
- **Named flows** — `catalog.flows` is an array of
  `{ id, name, steps: affordanceId[], notes? }`. A bundle may carry a whole
  library of flows alongside the declared affordances their steps reference.

The two are different lifecycles (capture vs. authorship) and stay in their
respective parts. Overlaying flows on sessions — the funnel: who followed a
flow, where they dropped — is **computed at consumption time, never stored**
in the bundle.

---

## 3. Integrity

Per-part validation is exactly the part's own schema; the bundle adds only
what can *only* be checked when artifacts travel together:

1. **Non-empty** — at least one of `map` / `engagement` / `catalog` (§1).
2. **Catalog ⇄ map cross-check** — when both are present, every
   `affordance.parentNode` and every `outcome.node` in the catalog MUST be a
   node id the bundled map has. This realizes `ENGAGEMENT-SPEC.md` §8:
   curated entries reference the *current* L1, so a dangling reference is an
   **error**.
3. **Recordings stay exempt** — `engagement` sessions key on fingerprints and
   re-align to the map by projection (`ENGAGEMENT-SPEC.md` §5), so no
   recording ↔ map reference is enforced. Immutable history must not fail
   validation because the map regenerated.

---

## 4. One file for tooling

`npm run schema` emits per-artifact JSON Schemas plus a **combined schema**,
[`schema/affordance-spec.schema.json`](schema/affordance-spec.schema.json):
every document type as a named definition, with the bundle as root.

| target            | `$ref` |
| ----------------- | ------ |
| a bundle (root)   | `#/definitions/SpecBundle` |
| an L1 map         | `#/definitions/AffordanceMap` |
| a recording       | `#/definitions/EngagementLog` |
| a catalog         | `#/definitions/AffordanceCatalog` |

Tooling points at that one file and `$ref`s whichever document it is
consuming; the TypeScript equivalent is the package barrel
(`import { parseSpecBundle, parseAffordanceMap, … } from 'affordance-spec'`).

---

## 5. Versioning

`version` is the literal `1` and versions **the envelope only** (the five
top-level fields and the cross-checks above). Each part is versioned by its
own spec. Additive changes to the envelope do not bump it; any change that
invalidates a previously-valid bundle MUST bump it, update
`src/bundle-schema.ts`, and regenerate the JSON Schemas (`npm run schema`).

---

## 6. Worked example

```jsonc
{
  "version": 1,
  "kind": "spec-bundle",
  "bundledAt": "2026-07-05T12:00:00.000Z",
  "app": "example-app",
  "map": {
    "version": 1,
    "generatedAt": "2026-07-05T11:59:00.000Z",
    "source": "example-app",
    "nodes": [
      { "id": "page:/dashboard", "type": "page", "label": "/dashboard",
        "route": "/dashboard", "auth": "auth", "counts": { "apis": 1 } },
      { "id": "/api/items", "type": "api", "label": "items",
        "verbs": ["GET", "POST"], "auth": "auth", "counts": {} }
    ],
    "edges": [ { "from": "page:/dashboard", "to": "/api/items", "kind": "page-api" } ],
    "summary": { "pages": 1, "apis": 1, "components": 0, "tables": 0,
                 "buckets": 0, "services": 0, "infra": 0, "edges": 1 }
  },
  "engagement": {
    "version": 1,
    "capturedAt": "2026-07-05T11:58:00.000Z",
    "sessions": [
      { "id": "s_01", "source": "recorded", "startedAt": "2026-07-05T11:40:00.000Z",
        "actions": [
          { "id": "a1", "t": 0, "type": "view", "fingerprint": { "tag": "main" },
            "context": { "pathname": "/dashboard" }, "dwellMs": 8200 }
        ],
        "events": [
          { "t": 60, "type": "api-call", "target": { "url": "/api/items" }, "causedBy": "a1", "status": 200 }
        ] }
    ]
  },
  "catalog": {
    "version": 1,
    "affordances": [
      { "id": "h_item_create", "parentNode": "page:/dashboard", "trigger": "click",
        "label": "Add item button", "provenance": "declared",
        "outcomes": [ { "kind": "api", "node": "/api/items" } ] }
    ],
    "flows": [
      { "id": "f_create", "name": "Create an item", "steps": [ "h_item_create" ] }
    ]
  }
}
```

Here the catalog's `parentNode: "page:/dashboard"` and outcome
`node: "/api/items"` must exist in `map.nodes` — remove either node and the
bundle fails validation (§3.2).
