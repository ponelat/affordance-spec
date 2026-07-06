# Engagement Map — L2 Specification

This document specifies the **data model for user engagement**: what a user does
on the app, what the app does in response, and how both project onto the
affordance map so you can *"zoom out"* of a page and see — on the graph —
**where a user came from, where they can go, and what they actually did.**

It is the second of **two specs** in this repo — the **L2** layer named in
[`AFFORDANCE-MAP-SPEC.md` §5](AFFORDANCE-MAP-SPEC.md): the affordance map (L1)
exists to give every resource a durable **ResourceID**, and engagement is the
first higher layer that *keys on it*. L1 describes the **possible** (the static
structure); L2 describes the **actual** (observed behaviour) and the
**intended** (authored flows). The gap between them is the product. Everything
the two specs share — the ResourceID space, the route-template convention, the
envelope conventions — is inherited from L1; §8 specifies how loosely L2 holds
that dependency.

> **Status.** This is the prose design contract. The executable companion
> `src/engagement-schema.ts` (Zod → types → runtime validation → JSON Schema,
> mirroring `src/schema.ts`) is **forthcoming**; where the two eventually
> disagree, the schema wins. Sections marked _(future)_ are named here but not
> specified in depth — they are deliberately out of the first build.

- **Producers:** a capture client (PostHog-style autocapture) for `recorded`
  sessions; a human/AI analyst for the affordance catalog and authored flows.
- **Consumer:** the visual "zoom-out" tool — overlays engagement on the L1 graph.
- **Contract between them:** the validated artifacts described here.

---

## 1. Three artifacts, three lifecycles

Engagement is **not** one file. It is three, deliberately separated so a
machine-generated artifact never clobbers a hand-curated one, and an immutable
record never rots:

| Artifact | Lifecycle | Owner | Holds |
| -------- | --------- | ----- | ----- |
| `affordance-map.json` (L1) | **generated** — producer overwrites | L1 scanner/generator | structural nodes/edges + ResourceIDs |
| Engagement **recordings** | **captured, immutable** | capture client | raw fingerprinted user-actions + derived events |
| Affordance **catalog** | **curated** | human / AI analyst | *declared* affordances + named flows |

A fourth thing — **discovered affordances** — is **not a file**. It is a
**derived view** computed by projecting the recordings (§5). It is recomputed,
never hand-edited. The catalog holds only what someone has *declared or
promoted*.

The recordings reference the L1 ResourceID space, but **loosely** — a recording
keys on a captured *fingerprint*, and alignment to a ResourceID is a *re-runnable
projection* (§5), not a stored foreign key. So L1 can regenerate, node ids can
drift, and old recordings still re-align without becoming "invalid."

> **Transport note.** For moving artifacts around as one file, a **spec
> bundle** ([`BUNDLE-SPEC.md`](BUNDLE-SPEC.md), `src/bundle-schema.ts`,
> `kind: "spec-bundle"`) may wrap any subset of `{ map, engagement, catalog }`.
> It is pure transport — the lifecycles above are unchanged — but it is also
> where cross-artifact integrity is checked: a bundled catalog must reference
> nodes its bundled map has (§8); recordings stay exempt.

---

## 2. Recording

A recording is a single JSON document: a batch of one or more sessions captured
together. The envelope mirrors the L1 document.

| field        | type              | required | notes |
| ------------ | ----------------- | -------- | ----- |
| `version`    | `1`               | yes      | Literal. Bumped only on breaking shape change. |
| `capturedAt` | ISO-8601 datetime | yes      | When the batch was written. UTC. |
| `app`        | string            | no       | The L1 `source` this engagement targets, e.g. `example-app`. Informational. |
| `sessions`   | `Session[]`       | yes      | See §2.1. |

### 2.1 Session

A session is one continuous visit. The **`source` discriminator** is the spine
of the whole spec — it says where the session came from and therefore how much
to trust it:

| field       | type                                       | required | notes |
| ----------- | ------------------------------------------ | -------- | ----- |
| `id`        | string                                     | yes      | Unique within the document. |
| `source`    | `'recorded' \| 'authored' \| 'synthesized'`| yes      | `recorded` = real capture; `authored` = human-written; `synthesized` = machine-generated (§7, future). |
| `startedAt` | ISO-8601 datetime                          | yes      | |
| `user`      | `{ distinctId?: string, isQA?: boolean }`  | no       | Anonymous id à la PostHog `distinct_id`; `isQA` flags a QA run. |
| `actions`   | `UserAction[]`                             | yes      | Primary stream (§2.2). |
| `events`    | `DerivedEvent[]`                           | yes      | Consequence stream (§2.3). Defaults `[]`. |

The two streams are **flat and parallel**, joined by id (§2.4) — not nested.
This is faithful to how telemetry actually arrives (a frontend click and a
backend log line are captured independently and correlated after).

### 2.2 `UserAction` — the primary stream

What the user *did*. The starting point of every causal chain. Anchored at a UI
surface (a `page` or `component`).

| field         | type     | required | notes |
| ------------- | -------- | -------- | ----- |
| `id`          | string   | yes      | Unique within the session; the target of `causedBy` (§2.4). |
| `t`           | int ≥ 0  | yes      | Milliseconds since `session.startedAt`. |
| `type`        | enum     | yes      | `click` · `type` · `scroll` · `submit` · `change` · `navigate` · `view`. |
| `fingerprint` | object   | yes      | PostHog-style element identity (§4). The thing alignment keys on. |
| `context`     | object   | no       | Raw runtime context: `{ url, pathname, referrer? }`. Feeds parent resolution (§5). |
| `dwellMs`     | int ≥ 0  | no       | Time spent — **"time on page"** lives here, on the `view`/`navigate` action that brackets the visit. |

The aligned **parent ResourceID is *not* stored** on the action — it is derived
(§5.1), so a recording survives L1 regeneration.

### 2.3 `DerivedEvent` — the consequence stream

What the app did *in response*. Lands on a downstream resource (`api`, `table`,
`bucket`, `service`, `infra`) and corresponds to an L1 **edge** traversal.

| field        | type    | required | notes |
| ------------ | ------- | -------- | ----- |
| `t`          | int ≥ 0 | yes      | Milliseconds since `session.startedAt`. |
| `type`       | enum    | yes      | `api-call` · `page-load` · `db-insert` · `db-read` · `bucket-write` · `service-call` · `error`. |
| `target`     | object  | yes      | Raw handle on the resource: `{ url?, method?, table?, name? }`. Aligned to a ResourceID later (§5.1). |
| `causedBy`   | string  | no       | The `UserAction.id` that triggered it. **Optional** — orphan events (background polling, async webhooks, a page-load with no single click) are first-class, not errors. |
| `durationMs` | int ≥ 0 | no       | |
| `status`     | int     | no       | e.g. HTTP status; `>= 400` plus `type: error` mark failures, renderable on the graph. |

### 2.4 Correlation

The causal link is **`DerivedEvent.causedBy → UserAction.id`** — a soft join,
not nesting. Establishing it well in `recorded` sessions is the genuinely hard
part (telemetry tools punt on it); the recommended mechanism is a **trace id
propagated from the click through `fetch` into the server log**, falling back to
session + timestamp proximity. A missing `causedBy` is allowed and meaningful.

---

## 3. Affordances

An **affordance** is *a possible user-action available at a node* — "on this
page, a button that calls `/api/items`." It is the **joint** between L1 structure and
L2 behaviour:

> L1 declares the node → an affordance hangs off it → a `UserAction` fingerprint
> matches the affordance → the overlay lights it up. An affordance that no
> `UserAction` ever matches is **unused**.

### 3.1 Shape

| field        | type                          | required | notes |
| ------------ | ----------------------------- | -------- | ----- |
| `id`         | string                        | yes      | Content hash (§4.3) — shared by a discovery and its later promotion. |
| `parentNode` | ResourceID                    | yes      | The `page`/`component` it lives on. The **minimum** an analyst must supply. |
| `trigger`    | `UserAction['type']`          | yes      | What exercises it. |
| `label`      | string                        | no       | Human/AI name. Present on declared, absent on raw discovered. |
| `outcomes`   | `Outcome[]`                   | no       | Where it leads: `{ kind: 'api'\|'page'\|'table'\|…, node: ResourceID, frequency? }`. |
| `provenance` | `'declared' \| 'discovered'`  | yes      | Authored/promoted vs projected from recordings. |
| `support`    | int ≥ 0                       | discovered | How many sessions exercised it. Drives UI filtering (§5.4). |
| `confidence` | `'high' \| 'low'`             | discovered | `high` if matched on a stable handle, `low` if structural only (§4.2). |

A **declared** affordance may be **purely declarative** — `parentNode` + a
described outcome, with *no* matching fingerprint yet. That is the assertion
*"there should be a button here that calls `/api/items`"*: a coverage target and a
synthesis seed.

### 3.2 The 2×2 — the analytical payoff

Crossing **declared?** with **observed/used?** is the entire point of the layer:

|                          | **used** (engagement matches it) | **unused** |
| ------------------------ | -------------------------------- | ---------- |
| **declared**             | healthy                          | **dead UI** — exists, nobody uses it |
| **discovered** (unnamed) | candidate to label / promote     | — |
| **declared, never observed** | —                            | **missing UI** — asserted but absent |

`dead UI` and `missing UI` are the two failure directions; both are signal.

### 3.3 The catalog

The catalog is the curated document: an array of **declared** affordances (§3.1
with `provenance: 'declared'`) plus **flows** (§6). It references L1 ResourceIDs
and survives L1 regeneration. It never contains `discovered` entries until one is
**promoted** (its content-hash id copied in and given a `label`).

---

## 4. Fingerprint & canonicalization _(normative)_

Capture is **architecture-agnostic** — it records a structural fingerprint, not
a ResourceID, exactly like PostHog autocapture. Alignment and clustering both
hinge on one canonicalization rule, specified here so the heuristic is explicit.

### 4.1 Captured fingerprint

For a user-action, capture the target element and up to **3 ancestors**, each as
`{ tag, id?, classes?, attrs?, text?, href?, name?, position? }`, plus the
event `type`. (This is the posthog-js `$elements` chain.) Input values are
**not** captured (privacy), matching autocapture defaults.

### 4.2 Canonical key — priority order

Reduce the raw fingerprint to a canonical identity, **first match wins**:

- **P1 — explicit handle** → `confidence: high`. First present of
  `data-resource-id` / `data-testid` / `data-ph-capture-attribute` / stable
  `name` / a templated `href`. Identity = that handle. *Stop.*
- **P2 — structural fallback** → `confidence: low`, flagged in the UI. The
  target + ≤3 ancestors each reduced to `{ tag, role|type }`, plus normalized
  text (trim, lowercase, collapse whitespace; **drop** if numeric, dynamic, or
  > 40 chars), plus `href` as a route template.

**Always strip** (volatile noise that would fragment identity):
- generated class hashes — `/^css-/`, emotion/styled suffixes, `/-[a-z0-9]{5,}$/`
- framework ids — `/^:r[0-9a-z]+:$/`, uuids
- exact `nth-child` indices — keep only "has siblings", never the number.

### 4.3 Identity

```
parentNode  = routeTemplate(context.pathname)      // /case/42 → page:/case/[id]
affordanceId = stableHash(parentNode + trigger + canonicalKey)
```

`parentNode` reuses L1's **route-template** convention (`AFFORDANCE-MAP-SPEC.md` §5.2) so L1 and
L2 share one id space. Because `affordanceId` is content-derived, a discovered
affordance and its later promotion **share identity** automatically — promotion
mints no new id and orphans nothing.

---

## 5. Projecting discovered affordances _(normative)_

Discovered affordances are a **derived view** over the recordings — recomputed,
never stored as authored data. The projection:

**Step 1 — Canonicalize.** For each `UserAction`, compute `parentNode` and
`affordanceId` (§4.3) and its `confidence`.

**Step 2 — Cluster.** Group user-actions by `affordanceId`. Each group is a
discovered affordance; `support` = number of distinct sessions in the group.
**Default `K = 1`** — every distinct fingerprint surfaces; the UI filters by
`support` rather than the spec hiding data behind a threshold (PostHog shows all
autocaptured events and lets you threshold in the view).

**Step 3 — Attribute outcomes.** Collect `DerivedEvent`s whose `causedBy` is in
the cluster; align each `target` to a ResourceID (§5.1). Attach each as an
`Outcome` with `frequency` = fraction of the cluster's actions it followed.
**Default `T = 0`** — attach all, surface the frequency; the UI thresholds.

**Step 4 — Reconcile provenance.** `provenance: 'discovered'` by default. If a
catalog entry resolves to the same `affordanceId`, it is `declared` and the
human label + outcomes augment the projection. This is how the §3.2 grid is
computed: declared ∩ discovered = healthy/used; declared ∖ discovered = missing;
discovered ∖ declared = unnamed candidate.

### 5.1 Aligning a raw target to a ResourceID

Best-effort, re-runnable, never stored:
- `context.pathname` → `page:` ResourceID via route-template match.
- `target.url` + `method` → `api` ResourceID (the `/api/...` template *is* the id).
- `target.table` → `table:<name>`; `target.name` → `bucket:`/`svc:`/`infra:`.

Unresolvable targets stay raw and are surfaced as *unaligned* — never dropped.

---

## 6. Flows

A **flow** is a *name over an ordered list of affordances* — a designed or
expected journey ("land → click Ask → see result"). It is the curated sibling of
a raw session: built from the same affordance vocabulary, authored (or
synthesized), and laid over recordings to see who followed it and where they
dropped.

| field    | type           | required | notes |
| -------- | -------------- | -------- | ----- |
| `id`     | string         | yes      | |
| `name`   | string         | yes      | |
| `steps`  | `string[]`     | yes      | Ordered `affordanceId`s. A step may reference a *declared-but-unobserved* affordance — that is a coverage assertion. |
| `notes`  | string         | no       | |

Flows live in the catalog. Overlaying a flow on the recordings yields a
**funnel**: per step, how many sessions matched, and the drop-off between steps.

---

## 7. Consumption — what the tool renders

For a focused node, the "zoom-out" view composes three overlays on the L1 graph:

- **Came from** — the traversed trail (prior nodes in the session/aggregate).
- **Can go** — affordances on the node (declared ∪ discovered), with **unused**
  ones (§3.2) visually distinct.
- **Did** — the `UserAction`s and their `causedBy` events, animated.

Operations:
- **Scrub** — play the event stream over the graph on the recorded timeline,
  lighting nodes/edges in order. (This is "playback" — re-animation over the
  graph, *not* DOM replay.)
- **Compare across users** — aggregate many sessions into flow/heat over the
  graph (the funnel of §6, path frequencies on edges).
- **Synthesize** _(future)_ — add a hypothetical affordance ("what if this
  action existed?") and generate plausible `synthesized` sessions against it.

### 7.1 `rrweb` _(future, optional)_

True pixel-accurate DOM replay (rrweb) is an **optional heavy add-on**, not part
of capture. A session MAY carry an external `replayRef` pointing at an rrweb
recording; the spec only references it. The default playback is graph
re-animation (above), which needs no runtime DOM recording.

---

## 8. Identity & integrity

- L2 **keys on the L1 ResourceID** (`AFFORDANCE-MAP-SPEC.md` §5) but never stores it as a hard
  foreign key — alignment (§5.1) is a re-runnable projection, so L1 may
  regenerate without invalidating recordings.
- `affordanceId` is **content-derived** (§4.3): discovery and promotion share
  identity; nothing is orphaned on reprojection.
- **Strictness follows `source`** at validation time: `authored` /
  `synthesized` sessions and catalog entries reference the *current* L1 — an
  unknown `parentNode`/outcome ResourceID is an **error**. `recorded` sessions
  are immutable history — an unresolvable reference is a **warning**, surfaced as
  *unaligned*, never a hard failure.

---

## 9. Versioning

`version` is the literal `1`. Additive, backward-compatible changes (new optional
fields, new enum members consumed defensively) do not bump it. Any change that
invalidates a previously-valid document is breaking and MUST bump `version`,
update `src/engagement-schema.ts`, and regenerate the JSON Schema.

---

## 10. Worked example

```jsonc
// recording — a single recorded session
{
  "version": 1,
  "capturedAt": "2026-06-25T14:00:00.000Z",
  "app": "example-app",
  "sessions": [
    {
      "id": "s_01",
      "source": "recorded",
      "startedAt": "2026-06-25T13:58:12.000Z",
      "user": { "distinctId": "anon_9f3", "isQA": false },
      "actions": [
        { "id": "a1", "t": 0,     "type": "view",  "dwellMs": 8200,
          "fingerprint": { "tag": "main" }, "context": { "pathname": "/dashboard" } },
        { "id": "a2", "t": 8200,  "type": "click",
          "fingerprint": { "tag": "button", "attrs": { "data-resource-id": "item-create" }, "text": "Add item" },
          "context": { "pathname": "/dashboard" } }
      ],
      "events": [
        { "t": 8260, "type": "api-call",  "target": { "url": "/api/items", "method": "POST" },
          "causedBy": "a2", "durationMs": 540, "status": 200 },
        { "t": 8820, "type": "db-insert", "target": { "table": "items" }, "causedBy": "a2" }
      ]
    }
  ]
}
```

```jsonc
// catalog — one declared affordance (binds a fingerprint) + one flow
{
  "affordances": [
    { "id": "h_item_create", "parentNode": "page:/dashboard", "trigger": "click",
      "label": "Add item button", "provenance": "declared",
      "outcomes": [ { "kind": "api", "node": "/api/items" } ] }
  ],
  "flows": [
    { "id": "f_create", "name": "Create an item",
      "steps": [ "h_view_dashboard", "h_item_create", "h_view_item" ] }
  ]
}
```

```text
// discovered affordances — DERIVED from the recording above, not stored
h_item_create  parent=page:/dashboard  trigger=click  support=1  confidence=high
              outcomes: api /api/items (1.0), db-insert table:items (1.0)
              → resolves to the declared id ⇒ healthy + used
```
