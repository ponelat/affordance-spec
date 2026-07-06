/**
 * Renders the engagement (L2) schema doc site. Framework-free DOM, matching the
 * parent map's vanilla-TS style and reusing the schema-docs stylesheet so the
 * two reference sites feel like one. All content comes from `model.ts`; the live
 * validator from `validator.ts`; downloads are Blobs of the bundled artifacts.
 */
import logSchemaJson from '../../schema/engagement-log.schema.json?raw';
import catalogSchemaJson from '../../schema/engagement-catalog.schema.json?raw';
import llmMd from './content/llm-schema.md?raw';
import {
  ARTIFACTS,
  LOG_DOC_FIELDS,
  SESSION_FIELDS,
  USER_ACTION_FIELDS,
  FINGERPRINT_FIELDS,
  DERIVED_EVENT_FIELDS,
  AFFORDANCE_FIELDS,
  OUTCOME_FIELDS,
  CATALOG_DOC_FIELDS,
  FLOW_FIELDS,
  ENUMS,
  GRID,
  CANON,
  STRIP,
  PROJECTION,
  LOG_EXAMPLE,
  CATALOG_EXAMPLE,
  type FieldSpec,
  type EnumSpec,
} from './model.js';
import { validate, type DocKind } from './validator.js';

// ---------- tiny DOM helper ----------
type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

// ---------- JSON syntax highlighter ----------
function highlightJson(value: unknown): string {
  const json = JSON.stringify(value, null, 2);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc(json).replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    (m) => {
      let cls = 'tok-num';
      if (/^"/.test(m)) cls = /:$/.test(m) ? 'tok-key' : 'tok-str';
      else if (/true|false|null/.test(m)) cls = 'tok-bool';
      return `<span class="${cls}">${m}</span>`;
    },
  );
}

function codeBlock(value: unknown): HTMLElement {
  const raw = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const pre = h('pre', { html: typeof value === 'string' ? raw : highlightJson(value) });
  const btn = h('button', { class: 'copy' }, 'Copy');
  btn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(raw);
    btn.textContent = 'Copied';
    btn.classList.add('done');
    setTimeout(() => {
      btn.textContent = 'Copy';
      btn.classList.remove('done');
    }, 1100);
  });
  return h('div', { class: 'code' }, pre, btn);
}

function download(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function fieldsTable(fields: FieldSpec[]): HTMLElement {
  return h(
    'table',
    { class: 'fields' },
    ...fields.map((f) =>
      h(
        'tr',
        {},
        h(
          'td',
          { class: 'fn' },
          f.name,
          h('span', { class: `req ${f.required}`, title: f.required === 'yes' ? 'required' : f.required === 'derived' ? 'derived' : 'optional' }),
        ),
        h('td', { class: 'ft' }, f.type),
        h('td', { class: 'fnote' }, f.notes),
      ),
    ),
  );
}

function fieldCard(title: string, subtitle: string, fields: FieldSpec[], accent: string): HTMLElement {
  return h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'top' },
      h('span', { class: 'swatch', style: `background:${accent}` }),
      h('div', {}, h('h3', {}, title), h('p', { class: 'what' }, subtitle)),
    ),
    h('div', { class: 'body' }, fieldsTable(fields)),
  );
}

// ---------- sections ----------
function hero(): HTMLElement {
  const dl = (icBg: string, icFg: string, ic: string, t: string, s: string, fn: () => void) => {
    const b = h(
      'button',
      { class: 'dl' },
      h('span', { class: 'ic', style: `background:${icBg};color:${icFg}` }, ic),
      h('span', {}, h('div', { class: 't' }, t), h('div', { class: 's' }, s)),
      h('span', { class: 'arrow' }, '↓'),
    );
    b.addEventListener('click', fn);
    return b;
  };

  return h(
    'header',
    { class: 'hero' },
    h('div', { class: 'eyebrow' }, 'Engagement Map · L2'),
    h('h1', {}, 'The engagement schema'),
    h(
      'p',
      { class: 'lead' },
      'The contract for what a user does on the app and what the app does back — captured as immutable recordings, curated into an affordance catalog, and projected onto the affordance map so you can “zoom out” and see where a user came from, where they can go, and what they actually did.',
    ),
    h(
      'div',
      { class: 'meta' },
      h('span', { class: 'badge' }, h('span', { class: 'b-dot' }), 'version 1'),
      h('span', { class: 'badge' }, '2 documents'),
      h('span', { class: 'badge' }, 'keys on the L1 ResourceID'),
      h('span', { class: 'badge' }, 'causedBy integrity enforced'),
    ),
    h(
      'div',
      { class: 'downloads' },
      dl('#e3f6ee', '#2a9568', '{ }', 'Recording schema', 'JSON Schema · EngagementLog', () =>
        download('engagement-log.schema.json', logSchemaJson, 'application/json'),
      ),
      dl('#efeafe', '#8b6fe0', '{ }', 'Catalog schema', 'JSON Schema · AffordanceCatalog', () =>
        download('engagement-catalog.schema.json', catalogSchemaJson, 'application/json'),
      ),
      dl('#e1f6f8', '#34b3c2', '✦', 'Schema for AI', 'Markdown · paste into an LLM', () =>
        download('engagement-map.schema.md', llmMd, 'text/markdown'),
      ),
    ),
  );
}

function sectionHead(k: string, title: string, desc: string): HTMLElement {
  return h('div', { class: 'sec-head' }, h('div', { class: 'k' }, k), h('h2', {}, title), h('p', {}, desc));
}

function layersSection(): HTMLElement {
  const rows = ARTIFACTS.map((a) =>
    h(
      'tr',
      {},
      h('td', {}, h('span', { class: 'pair' }, h('span', { class: 'pdot', style: `background:${a.accent}` }), a.name)),
      h('td', {}, h('span', { class: 'kind' }, a.file)),
      h('td', {}, h('span', { class: 'verb', style: 'font-style:normal' }, a.lifecycle)),
      h('td', {}, a.holds),
    ),
  );
  const table = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'artifact'), h('th', {}, 'shape'), h('th', {}, 'lifecycle'), h('th', {}, 'holds'))),
      h('tbody', {}, ...rows),
    ),
  );
  return h(
    'section',
    { id: 'layers' },
    sectionHead(
      '01 · Layers',
      'Three artifacts, three lifecycles',
      'Engagement is not one file. A generated map, immutable recordings, and a curated catalog are kept apart so a machine never clobbers a hand-edited artifact and an immutable record never rots. Discovered affordances are a fourth thing — a derived view over recordings, not a file.',
    ),
    table,
    h(
      'div',
      { class: 'note' },
      h('span', { class: 'ni' }, '◆'),
      h('span', {
        html: 'Recordings key on the L1 <b>ResourceID</b> but <b>loosely</b> — alignment is a re-runnable projection, never a stored foreign key. So L1 can regenerate, ids can drift, and old recordings still re-align without becoming invalid.',
      }),
    ),
  );
}

function recordingSection(): HTMLElement {
  return h(
    'section',
    { id: 'recording' },
    sectionHead(
      '02 · Recording',
      'The EngagementLog',
      'A captured recording is a batch of sessions. Each session carries two flat, parallel streams — primary user-actions and the derived events they cause — joined by id, never nested. The source discriminator says how much to trust it.',
    ),
    h('div', { class: 'two' }, fieldCard('Document', 'EngagementLog — the batch envelope.', LOG_DOC_FIELDS, '#36a978'), fieldCard('Session', 'One continuous visit.', SESSION_FIELDS, '#36a978')),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'Worked example'),
    codeBlock(LOG_EXAMPLE),
  );
}

function actionsSection(): HTMLElement {
  return h(
    'section',
    { id: 'actions' },
    sectionHead(
      '03 · User actions',
      'The primary stream',
      'What the user did, anchored at a UI surface (a page or component). Capture is architecture-agnostic: it records a PostHog-style fingerprint, not a ResourceID — the aligned parent is derived later, so a recording survives an L1 regeneration.',
    ),
    h(
      'div',
      { class: 'two' },
      fieldCard('UserAction', 'One thing the user did.', USER_ACTION_FIELDS, '#5b8def'),
      fieldCard('Fingerprint', 'Structural element identity — what alignment keys on.', FINGERPRINT_FIELDS, '#5b8def'),
    ),
    enumBlock(ENUMS[1]),
  );
}

function eventsSection(): HTMLElement {
  return h(
    'section',
    { id: 'events' },
    sectionHead(
      '04 · Derived events',
      'The consequence stream',
      'What the app did in response — on a downstream resource, corresponding to an L1 edge traversal. The causal link is a soft join: causedBy → UserAction.id. Establishing it well (a trace id propagated click → fetch → server log) is the genuinely hard part; a missing causedBy is allowed and meaningful.',
    ),
    fieldCard('DerivedEvent', 'One consequence of a user action.', DERIVED_EVENT_FIELDS, '#df9b3c'),
    enumBlock(ENUMS[2]),
    h(
      'div',
      { class: 'note' },
      h('span', { class: 'ni' }, '⊘'),
      h('span', {
        html: 'An <b>orphan</b> event — background polling, an async webhook, a page-load with no single click behind it — is first-class: it simply omits <b>causedBy</b>, never an error.',
      }),
    ),
  );
}

function affordanceSection(): HTMLElement {
  return h(
    'section',
    { id: 'affordances' },
    sectionHead(
      '05 · Affordances',
      'The joint between structure and behaviour',
      'An affordance is a possible user-action at a node — “a button here that calls /ask.” It is what a fingerprint matches and what a flow is built from. Crossing declared? with used? is the whole payoff: the two failure directions are dead UI and missing UI.',
    ),
    h('div', { class: 'two' }, fieldCard('Affordance', 'A possible action at a node.', AFFORDANCE_FIELDS, '#8b6fe0'), fieldCard('Outcome', 'Where an affordance leads.', OUTCOME_FIELDS, '#8b6fe0')),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'The declared × used grid'),
    gridBlock(),
    h('div', { class: 'two', style: 'margin-top:20px' }, enumCard(ENUMS[4]), enumCard(ENUMS[5])),
  );
}

function projectionSection(): HTMLElement {
  const canonRows = CANON.map((c) =>
    h(
      'tr',
      {},
      h('td', {}, h('span', { class: 'kind' }, c.tier)),
      h(
        'td',
        {},
        h('span', { class: 'pill', style: `background:${c.confidence === 'high' ? '#e3f6ee' : '#fcf0df'};color:${c.confidence === 'high' ? '#2a9568' : '#9a6a1c'};border-color:transparent` }, c.confidence),
      ),
      h('td', {}, c.rule),
    ),
  );
  const canonTable = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'tier (first match wins)'), h('th', {}, 'confidence'), h('th', {}, 'rule'))),
      h('tbody', {}, ...canonRows),
    ),
  );

  const stripList = h(
    'div',
    { class: 'idlist' },
    ...STRIP.map((s) =>
      h(
        'div',
        { class: 'idrow', style: 'grid-template-columns: 200px 1fr' },
        h('span', { class: 'it' }, s.what),
        h('span', { class: 'iex', style: 'cursor:default' }, s.why),
      ),
    ),
  );

  const projRows = PROJECTION.map((p, i) =>
    h(
      'div',
      { class: 'idrow', style: 'grid-template-columns: 28px 130px 1fr' },
      h('span', { class: 'it', style: 'justify-content:center' }, String(i + 1)),
      h('span', { class: 'it' }, p.step),
      h('span', { class: 'isrc' }, p.detail),
    ),
  );

  return h(
    'section',
    { id: 'projection' },
    sectionHead(
      '06 · Fingerprint & projection',
      'How discovered affordances are derived',
      'Discovered affordances are not stored — they are recomputed from the recordings. One canonicalization rule does double duty: clustering raw events and matching declared affordances. The content-hash id makes a discovery and its later promotion share identity.',
    ),
    h('div', { class: 'flabel' }, 'Canonical key'),
    canonTable,
    h('div', { class: 'flabel', style: 'margin-top:18px' }, 'Always stripped (volatile noise)'),
    stripList,
    h('div', { class: 'flabel', style: 'margin-top:18px' }, 'The projection'),
    h('div', { class: 'idlist' }, ...projRows),
    h(
      'div',
      { class: 'note' },
      h('span', { class: 'ni' }, '◆'),
      h('span', {
        html: 'The defaults are the simplest, most PostHog-like choice: <b>K = 1</b>, <b>T = 0</b> — surface every fingerprint and every outcome with its count, and let the <b>UI</b> filter, rather than hiding data behind a constant.',
      }),
    ),
  );
}

function flowsSection(): HTMLElement {
  return h(
    'section',
    { id: 'flows' },
    sectionHead(
      '07 · Flows & catalog',
      'Named journeys, curated',
      'A flow is a name over an ordered list of affordances — a designed or expected journey, the curated sibling of a raw session. Flows and declared affordances live together in the AffordanceCatalog, which references L1 ResourceIDs and survives map regeneration.',
    ),
    h('div', { class: 'two' }, fieldCard('AffordanceCatalog', 'The curated document.', CATALOG_DOC_FIELDS, '#8b6fe0'), fieldCard('Flow', 'A named ordered list of affordance ids.', FLOW_FIELDS, '#8b6fe0')),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'Worked example'),
    codeBlock(CATALOG_EXAMPLE),
    h(
      'div',
      { class: 'note' },
      h('span', { class: 'ni' }, '⊘'),
      h('span', {
        html: 'Overlaying a flow on the recordings yields a <b>funnel</b>: per step, how many sessions matched and the drop-off between steps. A step may name a <b>declared-but-unobserved</b> affordance — that is a coverage assertion.',
      }),
    ),
  );
}

// ---------- enum helpers ----------
function enumPills(en: EnumSpec): HTMLElement {
  return h(
    'div',
    { class: 'pillrow' },
    ...en.values.map((v) =>
      h(
        'span',
        { class: 'pill', style: `background:${v.bg};color:${v.fg};border-color:transparent` },
        v.value,
        v.meaning ? h('span', { class: 'pmeaning' }, `· ${v.meaning}`) : null,
      ),
    ),
  );
}
function enumCard(en: EnumSpec): HTMLElement {
  return h(
    'div',
    { class: 'card' },
    h('div', { class: 'top' }, h('div', {}, h('h3', {}, en.name), h('p', { class: 'what' }, en.what))),
    h('div', { class: 'body' }, enumPills(en)),
  );
}
function enumBlock(en: EnumSpec): HTMLElement {
  return h(
    'div',
    { style: 'margin-top:18px' },
    h('div', { class: 'flabel' }, en.name),
    h('p', { style: 'font-size:13.5px;color:#555a66;margin:0 0 10px' }, en.what),
    enumPills(en),
  );
}

// ---------- the 2×2 grid ----------
function gridBlock(): HTMLElement {
  const tone: Record<string, { bg: string; fg: string }> = {
    good: { bg: '#e3f6ee', fg: '#2a9568' },
    bad: { bg: '#fde8f1', fg: '#b03a6e' },
    neutral: { bg: '#e9f0fe', fg: '#3a64b0' },
    empty: { bg: '#fafaf8', fg: '#b6bac4' },
  };
  const head = h(
    'tr',
    {},
    h('th', {}, ''),
    ...GRID.cols.map((c) => h('th', { style: 'text-align:center' }, c)),
  );
  const body = GRID.rows.map((r, ri) =>
    h(
      'tr',
      {},
      h('td', { style: 'font-weight:600;font-size:12.5px;color:#3a3d48' }, r),
      ...GRID.cells[ri].map((cell) => {
        const t = tone[cell.tone];
        return h(
          'td',
          { style: 'text-align:center;padding:10px 12px' },
          h(
            'div',
            { style: `background:${t.bg};color:${t.fg};border-radius:9px;padding:9px 8px` },
            h('div', { style: 'font-weight:680;font-size:13px' }, cell.label),
            cell.detail ? h('div', { style: 'font-size:11.5px;opacity:.85;margin-top:1px' }, cell.detail) : null,
          ),
        );
      }),
    ),
  );
  return h(
    'div',
    { class: 'matrix' },
    h('table', { class: 'edges' }, h('thead', {}, head), h('tbody', {}, ...body)),
  );
}

// ---------- validator ----------
function validatorSection(): HTMLElement {
  const EXAMPLES: Record<DocKind, unknown> = { log: LOG_EXAMPLE, catalog: CATALOG_EXAMPLE };
  let kind: DocKind = 'log';

  const ta = h('textarea', { spellcheck: 'false' }) as HTMLTextAreaElement;
  ta.value = JSON.stringify(EXAMPLES[kind], null, 2);

  const result = h('span', { class: 'vresult' });
  const issues = h('div', { class: 'issues' });

  const run = () => {
    issues.replaceChildren();
    const r = validate(ta.value, kind);
    if (r.ok) {
      result.className = 'vresult ok';
      result.replaceChildren(document.createTextNode('✓ valid against the schema'));
    } else {
      result.className = 'vresult bad';
      result.replaceChildren(document.createTextNode(`✕ ${r.issues.length} issue${r.issues.length === 1 ? '' : 's'}`));
      for (const iss of r.issues) {
        issues.append(h('div', { class: 'issue' }, h('span', { class: 'ipath' }, iss.path), h('span', { class: 'imsg' }, iss.message)));
      }
    }
  };

  const select = h(
    'select',
    {
      class: 'btn ghost',
      style: 'appearance:auto;padding:8px 12px',
      'aria-label': 'document kind',
    },
    h('option', { value: 'log' }, 'EngagementLog (recording)'),
    h('option', { value: 'catalog' }, 'AffordanceCatalog'),
  ) as HTMLSelectElement;
  select.addEventListener('change', () => {
    kind = select.value as DocKind;
    ta.value = JSON.stringify(EXAMPLES[kind], null, 2);
    run();
  });

  const validateBtn = h('button', { class: 'btn primary' }, 'Validate');
  validateBtn.addEventListener('click', run);
  const resetBtn = h('button', { class: 'btn ghost' }, 'Reset example');
  resetBtn.addEventListener('click', () => {
    ta.value = JSON.stringify(EXAMPLES[kind], null, 2);
    run();
  });
  const breakBtn = h('button', { class: 'btn ghost' }, 'Break it');
  breakBtn.addEventListener('click', () => {
    const broken = JSON.parse(JSON.stringify(EXAMPLES[kind]));
    if (kind === 'log') {
      // An event blaming an action that does not exist — trips the causedBy
      // referential-integrity check (the headline superRefine for a recording).
      broken.sessions[0].events[0].causedBy = 'a99';
    } else {
      // A discovered affordance in the catalog, and a flow step with no match.
      broken.affordances[0].provenance = 'discovered';
      broken.flows[0].steps[1] = 'h_ghost';
    }
    ta.value = JSON.stringify(broken, null, 2);
    run();
  });

  const panel = h(
    'div',
    { class: 'validator' },
    h(
      'div',
      { class: 'vhead' },
      h(
        'div',
        {},
        h('div', { class: 'vt' }, 'Live validator'),
        h('div', { class: 'vs' }, 'Runs the real Zod contract from src/engagement-schema.ts — shape and referential integrity'),
      ),
    ),
    ta,
    h('div', { class: 'vbar' }, select, validateBtn, resetBtn, breakBtn, result),
    issues,
  );

  setTimeout(run, 0);

  return h(
    'section',
    { id: 'validate' },
    sectionHead(
      '08 · Try it',
      'Validate a document',
      'Pick a document, edit it, and validate against the exact schema the capture client and the tool share. “Break it” introduces a bad enum and a dangling reference so you can watch the integrity checks fire.',
    ),
    panel,
  );
}

function footer(): HTMLElement {
  return h(
    'footer',
    {},
    h('span', {}, 'Engagement Map · L2 · schema v1 — Zod is the single source of truth (src/engagement-schema.ts).'),
    h(
      'span',
      { class: 'legend' },
      h('span', { class: 'lg' }, h('span', { class: 'req yes' }), 'required'),
      h('span', { class: 'lg' }, h('span', { class: 'req no' }), 'optional'),
      h('span', { class: 'lg' }, h('span', { class: 'req derived' }), 'derived'),
    ),
  );
}

function topbar(): HTMLElement {
  const links: [string, string][] = [
    ['#layers', 'Layers'],
    ['#recording', 'Recording'],
    ['#actions', 'Actions'],
    ['#events', 'Events'],
    ['#affordances', 'Affordances'],
    ['#projection', 'Projection'],
    ['#flows', 'Flows'],
    ['#validate', 'Validate'],
  ];
  return h(
    'div',
    { class: 'topbar' },
    h(
      'div',
      { class: 'brand' },
      h('span', { class: 'dot', style: 'background:#36a978' }),
      'Engagement Map',
      h('span', { style: 'color:var(--muted);font-weight:500' }, '/ L2 schema'),
    ),
    h('nav', {}, ...links.map(([href, label]) => h('a', { href }, label))),
  );
}

export function mount(root: HTMLElement): void {
  root.append(
    topbar(),
    h(
      'div',
      { class: 'wrap' },
      hero(),
      layersSection(),
      recordingSection(),
      actionsSection(),
      eventsSection(),
      affordanceSection(),
      projectionSection(),
      flowsSection(),
      validatorSection(),
    ),
    footer(),
  );
}
