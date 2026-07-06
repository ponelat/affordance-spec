# Affordance Map — L1 Specification

This document specifies the **data model** for the affordance map: what a node
is, what an edge is, and the rules that make a document well-formed.

It is one of **two specs** in this repo:

- **This document (L1)** — the *static* catalog of a codebase: the things that
  exist (pages, APIs, components, tables, buckets, services, infra) and the
  edges between them.
- **[`ENGAGEMENT-SPEC.md`](ENGAGEMENT-SPEC.md) (L2)** — users *flowing through*
  that structure: recorded sessions, declared affordances, and authored flows.

What the two share is deliberately narrow: the **ResourceID** space (§5) that
L2 keys on, the **route-template** convention (§5.2 — templates like
`page:/items/[id]`, never concrete URLs), and the envelope conventions
(literal `version`, ISO-8601 UTC timestamps, the same versioning policy). L2
never stores a ResourceID as a hard foreign key — it re-aligns to L1 on every
projection — so this document can regenerate freely without invalidating
engagement data.

For shipping the two specs' artifacts as one file there is a third, purely
mechanical document: the **spec bundle** ([`BUNDLE-SPEC.md`](BUNDLE-SPEC.md)),
a transport envelope wrapping any subset of `{ map, engagement, catalog }`.

It is the prose companion to [`src/schema.ts`](src/schema.ts), which is the
**executable** contract (Zod → TypeScript types → runtime validation → published
[JSON Schema](schema/affordance-map.schema.json)). Where this document and the
schema disagree, the schema wins; this spec explains intent and documents the
conventions the schema *cannot* express (id namespacing, legal type pairings per
edge kind, how auth and counts are derived).

- **Producer:** any conforming scanner or generator (e.g. a static scan of a
  repo) that emits a document matching this schema.
- **Consumer:** the reference renderer (`src/graph/*`, `src/ui/*`, `src/main.ts`).
- **Contract between them:** the validated document described here.

---

## 1. Document

A map is a single JSON object.

| field         | type                | required | notes                                                       |
| ------------- | ------------------- | -------- | ----------------------------------------------------------- |
| `version`     | `1`                 | yes      | Literal. Bumped only on a breaking shape change.            |
| `generatedAt` | ISO-8601 datetime   | yes      | When the scan ran. UTC, e.g. `2026-06-18T10:35:00.000Z`.    |
| `source`      | string              | no       | Repo-relative root the scan covered. Defaults to `.`.       |
| `nodes`       | `Node[]`            | yes      | See §2. Ids must be unique (see §5).                        |
| `edges`       | `Edge[]`            | yes      | See §3. Endpoints must reference existing nodes (see §5).   |
| `summary`     | `Summary`           | yes      | Roll-up counts. See §6.                                     |

---

## 2. Nodes

Every node carries three base fields:

| field   | type   | required | notes                                                       |
| ------- | ------ | -------- | ----------------------------------------------------------- |
| `id`    | string | yes      | Stable, unique **ResourceID**, type-namespaced. See §5.     |
| `label` | string | yes      | Human-readable name shown in graph + sidebar.               |
| `file`  | string | no       | Repo-relative source path, when the node maps to a file.    |
| `type`  | enum   | yes      | Discriminator. One of the seven types below.                |
| `revision` | object | target | Provenance (`commit_sha` + `content_hash`). Not identity. See §5.4. |

`type` is a **discriminated union**: the value of `type` determines which extra
fields a node carries. There are seven types, in render/cluster order:

### 2.1 `page` — a routable page or view
| field    | type                                  | notes                                            |
| -------- | ------------------------------------- | ------------------------------------------------ |
| `route`  | string                                | Route path, e.g. `/items/[id]`.                  |
| `auth`   | `AuthLevel`                           | Inferred access level (§4).                      |
| `counts` | `{ apis?: int≥0 }`                    | Number of API routes the page calls. Defaults `{}`. |

### 2.2 `api` — a server/API route handler
| field    | type                                          | notes                                  |
| -------- | --------------------------------------------- | -------------------------------------- |
| `verbs`  | `HttpVerb[]`                                  | Exported HTTP methods (§4.2). Defaults `[]`. |
| `auth`   | `AuthLevel`                                   | Inferred access level (§4).            |
| `counts` | `{ tables?, buckets?, services?: int≥0 }`     | Downstream dependency counts. Defaults `{}`. |

### 2.3 `component` — shared UI component
| field    | type               | notes                                       |
| -------- | ------------------ | ------------------------------------------- |
| `counts` | `{ apis?: int≥0 }` | Number of API routes it calls. Defaults `{}`. |

### 2.4 Bare resource nodes — `table`, `bucket`, `service`
These carry **only** the base fields (`id`, `label`, `file?`). They are
endpoints/sinks in the graph, not sources.

- `table` — a database table.
- `bucket` — a storage bucket.
- `service` — an external integration used by a *few* routes (e.g. a payments
  or email API).

### 2.5 `infra` — near-universal cross-cutting dependency
| field       | type        | notes                                                  |
| ----------- | ----------- | ------------------------------------------------------ |
| `consumers` | `int≥0`     | How many nodes consume it (its universality). Optional. |

**Service vs. infra is a threshold, not a kind.** A dependency consumed by at
least `INFRA_MIN_CONSUMERS` nodes (default 30) is reclassified from `service`
into `infra` so genuinely-external integrations stay legible instead of
drowning in plumbing edges. The same underlying dependency (e.g. the database)
would be a `service` in a small repo and `infra` in a large one.

---

## 3. Edges

An edge is always **directed, source → target**:

| field  | type       | notes                          |
| ------ | ---------- | ------------------------------ |
| `from` | string     | Source node id.                |
| `to`   | string     | Target node id.                |
| `kind` | `EdgeKind` | Relationship type (table below). |

`kind` is one of nine values. **The Zod schema validates the `kind` string but
not the endpoint types** — this spec defines the legal `(from.type → to.type)`
pairing for each kind. A scanner MUST emit only these pairings; a stricter
validator MAY enforce them.

| `kind`         | from.type   | to.type   | reads as (detail panel) |
| -------------- | ----------- | --------- | ----------------------- |
| `page-api`     | `page`      | `api`     | calls                   |
| `comp-api`     | `component` | `api`     | calls                   |
| `api-table`    | `api`       | `table`   | reads/writes            |
| `api-bucket`   | `api`       | `bucket`  | stores in               |
| `api-service`  | `api`       | `service` | uses                    |
| `page-service` | `page`      | `service` | uses                    |
| `comp-service` | `component` | `service` | uses                    |
| `api-infra`    | `api`       | `infra`   | depends on              |
| `page-infra`   | `page`      | `infra`   | depends on              |
| `comp-infra`   | `component` | `infra`   | depends on              |

Notes:
- The "reads as" verb is presentational (`EDGE_VERB` in `theme.ts`); it carries
  no data meaning.
- There is intentionally **no** `table`/`bucket`-as-source edge: resource nodes
  are pure sinks.
- Parallel edges of different `kind` between the same pair are allowed (rare);
  duplicate edges of the *same* `kind` SHOULD be deduplicated by the scanner.

### Isolated nodes
A node with **no** incident edges (in or out) is *isolated* and is meaningful:
a static page, a presentational component, or a pure-logic route. It is a
derived property (not stored) and is rendered as a hollow dashed ring,
spotlightable via the sidebar's **⊘ Isolated** chip.

---

## 4. Enumerations

### 4.1 `AuthLevel`
Inferred, directional overlay — **not a security audit**. Derived from path
prefixes and auth-check patterns.

| value    | meaning      |
| -------- | ------------ |
| `public` | no auth gate |
| `auth`   | auth-gated   |
| `admin`  | admin only   |

### 4.2 `HttpVerb`
`GET` · `POST` · `PUT` · `PATCH` · `DELETE` · `HEAD` · `OPTIONS`.
Only present on `api` nodes; reflects the methods the route handler exports.

---

## 5. Identity (durable ResourceID)

The node `id` is a **ResourceID**: a stable logical identity that higher layers
(L2–L5 — engagement, errors, replay, QA flows) key on. It must survive
refactors. This section is the contract for how a ResourceID is resolved,
stamped with provenance, and kept survivable across moves.

> **Status.** A typical static-scan producer already realizes the
> *semantic-key* form of this contract via type-namespaced ids (§5.2). The
> `revision` field (§5.4), explicit annotations (§5.3 case 2), path-hash
> fallback (§5.3 case 3), and the rename map (§5.5) are the **target** model;
> they are specified here and not yet emitted by the scanner or carried in
> `schema.ts`. Adopt them before any higher layer depends on cross-build
> identity stability.

### 5.1 Core rule: identity is not version

Store identity and provenance in **separate fields**.

- **`id` (ResourceID)** — stable logical identity. What L2–L5 key on. MUST NOT
  change across refactors.
- **`revision`** — provenance (git sha + content hash). Node data, not
  identity. Changes every build.

The git sha is the most *accurate* record of a build but the least *stable*
identity — it changes on every commit even when the node didn't. So it rides
along as an attribute (§5.4), **never** as the id itself.

### 5.2 ResourceID resolution

Resolved per node at L1 (map) build time. **First match wins.**

**Case 1 — Semantic key (types with an external contract name).** Use the
external contract name, not the source-file location; stable by construction.
This is what the current type-namespaced ids encode:

| Node type      | ResourceID source                                   | Realized id form                  |
| -------------- | --------------------------------------------------- | --------------------------------- |
| `table`        | `schema.table_name`                                 | `table:users`                     |
| `api`          | route **template** — `METHOD /users/:id` (never the concrete URL) | `/api/profile`, `/api/items/[id]` |
| `bucket`       | bucket name                                          | `bucket:uploads`                  |
| `service`      | service identifier                                   | `svc:Email`                       |
| `infra`        | dependency identifier                                | `infra:Database`                  |

API and table ids MUST be **templates, not instances** — `/api/items/[id]`, not
`/api/items/123` — so there is no per-value id explosion.

**Case 2 — Explicit annotation (`page`, `component`).** These have no natural
external name, so the id is author-assigned and embedded in the code:

```ts
// @resource-id: cmp_checkout_button
export function CheckoutButton() { ... }
```

CI lint MUST fail if a tracked page or component lacks an annotation. *(A
producer typically derives these from route/export name — `page:/about`,
`comp:Navbar`; migrate to annotations to make them move-survivable.)*

**Case 3 — Path-hash fallback.**

```
ResourceID = hash(normalized_path + export_name)
```

Survives content edits. **Breaks on move/rename** — which requires a rename-map
entry (§5.5).

### 5.3 Type-namespaced id forms

Whatever the resolution case, the realized id is prefixed by category so
collisions across types are impossible and ids are self-describing:

- `page:<route>` — e.g. `page:/about`
- `comp:<name>` — e.g. `comp:Navbar`
- `table:<name>` — e.g. `table:users`
- `bucket:<name>` — e.g. `bucket:uploads`
- `svc:<name>` — e.g. `svc:Email`
- `infra:<name>` — e.g. `infra:Database`
- `api` nodes use the **route template path itself** as the id — e.g.
  `/api/profile` (no prefix; the path is already unique and namespaced by
  `/api/`).

### 5.4 `revision` field (provenance)

Stored on the node, separate from `id`. Two stamps:

- **`commit_sha`** — answers *when* the node was last built.
- **`content_hash`** — hash of the node's own AST slice. Answers *what changed*
  without a diff. Used at replay time to detect "did this node differ from
  today" without a full git diff.

### 5.5 Rename map (alias survival)

Makes path-derived ids survivable across moves.

- Committed file `resource-aliases.json`, shape `{ "old_id": "new_id" }`.
- On any move or rename, the author adds an alias entry.
- The `map-validate` harness MUST fail CI if a previously-seen ResourceID
  disappears with no alias.
- Effect: silent data-orphaning becomes a build error, resolved deliberately by
  the author at the point of change.

### 5.6 Integrity & test invariants

Enforced today by `parseAffordanceMap`:

1. **Unique ids.** Every node `id` is unique across the document.
2. **Referential integrity.** Every `edge.from` / `edge.to` MUST match an
   existing node `id`; a dangling endpoint is a hard validation error.

Specified by this document (validators MAY/SHOULD enforce):

3. **Endpoint typing** (§3): each edge's endpoint types MUST match its `kind`.
4. **ResourceID stability across content edits** — path-hash case is unchanged
   by an edit to the node's body.
5. **ResourceID stability across moves** — preserved by an annotation (§5.2
   case 2) or an alias (§5.5).
6. **No dangling ResourceIDs** in L1 output.
7. **Every removed ResourceID has an alias entry** (`map-validate`).
8. **API and table ids are templates, not instances** — no per-value id
   explosion.

---

## 6. Summary

A roll-up object surfaced in the header/footer. All fields are non-negative
integers and required:

`pages` · `apis` · `components` · `tables` · `buckets` · `services` · `infra` ·
`edges`

Per-type node counts SHOULD equal the number of nodes of that type, and `edges`
SHOULD equal `edges.length`. Validation does not currently enforce this
agreement; treat a mismatch as a scanner bug.

---

## 7. Versioning

`version` is the literal `1`. Additive, backward-compatible changes (new
optional fields, new enum members consumed defensively) do not bump it. Any
change that would make a previously-valid document invalid — removing a field,
narrowing a type, renaming an enum value — is breaking and MUST bump `version`,
update `src/schema.ts`, and regenerate the JSON Schema (`npm run schema`).

---

## 8. Worked example

```jsonc
{
  "version": 1,
  "generatedAt": "2026-01-01T00:00:00.000Z",
  "source": "example-app",
  "nodes": [
    { "id": "page:/dashboard", "type": "page", "label": "/dashboard", "route": "/dashboard",
      "auth": "auth", "file": "src/app/dashboard/page.tsx", "counts": { "apis": 1 } },
    { "id": "/api/items", "type": "api", "label": "items", "verbs": ["GET", "POST"],
      "auth": "auth", "file": "src/app/api/items/route.ts",
      "counts": { "tables": 1, "buckets": 0, "services": 0 } },
    { "id": "table:items", "type": "table", "label": "items" },
    { "id": "infra:Database", "type": "infra", "label": "Database", "consumers": 7 }
  ],
  "edges": [
    { "from": "page:/dashboard", "to": "/api/items",     "kind": "page-api" },
    { "from": "/api/items",      "to": "table:items",    "kind": "api-table" },
    { "from": "/api/items",      "to": "infra:Database", "kind": "api-infra" }
  ],
  "summary": { "pages": 1, "apis": 1, "components": 0, "tables": 1,
               "buckets": 0, "services": 0, "infra": 1, "edges": 3 }
}
```
