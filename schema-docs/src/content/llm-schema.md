# Affordance Map — Schema (LLM reference)

A self-contained description of the `affordance-map` data contract, written for
an LLM that needs to **produce** or **validate** a map document. The executable
source of truth is `src/schema.ts` (Zod); this file is a faithful flattening of
it plus the conventions the schema cannot express. Where they disagree, the Zod
schema wins.

A map is one JSON object: a set of typed **nodes** and directed **edges** between
them, plus roll-up counts. It is produced by a heuristic static scan of a repo
and consumed by a force-directed renderer.

## Document

```
{
  version: 1,                  // literal. bump only on breaking shape change
  generatedAt: string,         // ISO-8601 datetime, UTC, required
  source?: string,             // repo-relative root scanned; default "."
  nodes: Node[],               // required; ids must be unique
  edges: Edge[],               // required; endpoints must reference existing nodes
  summary: Summary             // required; roll-up counts
}
```

## Node (discriminated union on `type`)

Every node has base fields: `id` (string, unique), `label` (string), `file?`
(string), and `type`. `type` selects the extra fields:

| type        | extra fields                                            | id form                | edges? |
| ----------- | ------------------------------------------------------- | ---------------------- | ------ |
| `page`      | `route: string`, `auth: AuthLevel`, `counts:{apis?}`    | `page:<route>`         | source |
| `api`       | `verbs: HttpVerb[]`, `auth`, `counts:{tables?,buckets?,services?}` | `/api/<path>` (template is the id) | source + sink |
| `component` | `counts:{apis?}`                                         | `comp:<name>`          | source |
| `table`     | — (base only)                                           | `table:<name>`         | sink only |
| `bucket`    | — (base only)                                           | `bucket:<name>`        | sink only |
| `service`   | — (base only)                                           | `svc:<name>`           | sink only |
| `infra`     | `consumers?: int≥0`                                      | `infra:<name>`         | sink only |

- All `counts` default to `{}`; `verbs` defaults to `[]`. All count values are
  integers ≥ 0.
- `service` vs `infra` is a **threshold, not a kind**: a dependency consumed by
  ≥ `INFRA_MIN_CONSUMERS` (default 30) nodes is emitted as `infra` so the few
  genuinely-external services stay legible.
- A node with no incident edges is **isolated** (derived, not stored) — a static
  page, a presentational component, or a pure-logic route.

## Edge (always directed, source → target)

```
{ from: string, to: string, kind: EdgeKind }
```

`kind` is validated as a string by Zod; the legal endpoint *types* are a
convention a scanner MUST follow:

| kind           | from.type   | to.type   | reads as     |
| -------------- | ----------- | --------- | ------------ |
| `page-api`     | page        | api       | calls        |
| `comp-api`     | component   | api       | calls        |
| `api-table`    | api         | table     | reads/writes |
| `api-bucket`   | api         | bucket    | stores in    |
| `api-service`  | api         | service   | uses         |
| `page-service` | page        | service   | uses         |
| `comp-service` | component   | service   | uses         |
| `api-infra`    | api         | infra     | depends on   |
| `page-infra`   | page        | infra     | depends on   |
| `comp-infra`   | component   | infra     | depends on   |

- No edge ever originates at a `table`/`bucket`/`service`/`infra` node — they are
  pure sinks.
- Duplicate edges of the same `kind` between the same pair SHOULD be deduplicated.

## Enumerations

- `AuthLevel` = `public` | `auth` | `admin` — inferred access overlay,
  heuristic, **not** a security audit.
- `HttpVerb` = `GET` | `POST` | `PUT` | `PATCH` | `DELETE` | `HEAD` | `OPTIONS` —
  only on `api` nodes.

## Summary

All eight fields are required, integer ≥ 0:
`pages`, `apis`, `components`, `tables`, `buckets`, `services`, `infra`, `edges`.
Per-type counts SHOULD equal the number of nodes of that type; `edges` SHOULD
equal `edges.length`. A mismatch is a producer bug (not currently enforced).

## Identity (ResourceID)

The node `id` is a durable logical identity that higher layers key on; it MUST
survive refactors. Resolve it, first match wins:

1. **Semantic key** (`table`, `api`, `bucket`, `service`, `infra`): the external
   contract name — table name, route **template** (`/api/items/[id]`, never
   `/api/items/123`), bucket/service/dependency name. Stable by construction.
2. **Explicit annotation** (`page`, `component`): an author-assigned
   `@resource-id` in the source. (Today a producer typically derives these from
   route/export name; annotations are the move-survivable target.)
3. **Path-hash fallback**: `hash(normalized_path + export_name)` — survives
   content edits, breaks on move (needs a rename-map alias).

Ids are always type-namespaced (`page:`, `comp:`, `table:`, `bucket:`, `svc:`,
`infra:`; `api` uses the route path itself). Identity (`id`) and provenance
(`revision`: git sha + content hash) are stored in **separate** fields — never
use the git sha as the id.

## Integrity invariants (enforced by `parseAffordanceMap`)

1. Every node `id` is unique.
2. Every `edge.from` / `edge.to` matches an existing node `id` — a dangling
   endpoint is a hard error.

Conventions a stricter validator SHOULD also enforce: edge endpoint types match
`kind`; api/table ids are templates not instances; no removed ResourceID without
an alias.

## Worked example (valid)

```json
{
  "version": 1,
  "generatedAt": "2026-01-01T00:00:00.000Z",
  "source": "example-app",
  "nodes": [
    { "id": "page:/dashboard", "type": "page", "label": "/dashboard", "route": "/dashboard", "auth": "auth", "file": "src/app/dashboard/page.tsx", "counts": { "apis": 1 } },
    { "id": "/api/items", "type": "api", "label": "items", "verbs": ["GET", "POST"], "auth": "auth", "file": "src/app/api/items/route.ts", "counts": { "tables": 1, "buckets": 0, "services": 0 } },
    { "id": "table:items", "type": "table", "label": "items" },
    { "id": "infra:Database", "type": "infra", "label": "Database", "consumers": 7 }
  ],
  "edges": [
    { "from": "page:/dashboard", "to": "/api/items", "kind": "page-api" },
    { "from": "/api/items", "to": "table:items", "kind": "api-table" },
    { "from": "/api/items", "to": "infra:Database", "kind": "api-infra" }
  ],
  "summary": { "pages": 1, "apis": 1, "components": 0, "tables": 1, "buckets": 0, "services": 0, "infra": 1, "edges": 3 }
}
```
