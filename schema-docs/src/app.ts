/**
 * Renders the schema doc site. Framework-free DOM, matching the parent map's
 * vanilla-TS style. All content comes from `model.ts`; the live validator from
 * `validator.ts`; the two downloads are produced as Blobs from the bundled
 * JSON Schema and LLM-markdown artifacts.
 */
import schemaJson from '../../schema/affordance-map.schema.json?raw';
import llmMd from './content/llm-schema.md?raw';
import { TYPES, EDGES, ENUMS, ID_FORMS, DOC_FIELDS, WORKED_EXAMPLE, TYPE_META, type FieldSpec, type TypeSpec } from './model.js';
import { validate } from './validator.js';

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

// ---------- JSON syntax highlighter (escaped, span-wrapped) ----------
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
        h('td', { class: 'fn' }, f.name, h('span', { class: `req ${f.required}`, title: f.required === 'yes' ? 'required' : f.required === 'derived' ? 'derived/target' : 'optional' })),
        h('td', { class: 'ft' }, f.type),
        h('td', { class: 'fnote' }, f.notes),
      ),
    ),
  );
}

// ---------- sections ----------
function hero(): HTMLElement {
  const dlSchema = h(
    'button',
    { class: 'dl' },
    h('span', { class: 'ic', style: 'background:#efeafe;color:#8b6fe0' }, '{ }'),
    h('span', {}, h('div', { class: 't' }, 'JSON Schema'), h('div', { class: 's' }, 'Draft-07 · validate any tool')),
    h('span', { class: 'arrow' }, '↓'),
  );
  dlSchema.addEventListener('click', () => download('affordance-map.schema.json', schemaJson, 'application/json'));

  const dlMd = h(
    'button',
    { class: 'dl' },
    h('span', { class: 'ic', style: 'background:#e1f6f8;color:#34b3c2' }, '✦'),
    h('span', {}, h('div', { class: 't' }, 'Schema for AI'), h('div', { class: 's' }, 'Markdown · paste into an LLM')),
    h('span', { class: 'arrow' }, '↓'),
  );
  dlMd.addEventListener('click', () => download('affordance-map.schema.md', llmMd, 'text/markdown'));

  return h(
    'header',
    { class: 'hero' },
    h('div', { class: 'eyebrow' }, 'Affordance Map'),
    h('h1', {}, 'The schema'),
    h(
      'p',
      { class: 'lead' },
      'The contract between the scanner and the renderer: a set of typed nodes and the directed edges between them. One Zod definition drives the types, runtime validation, and the JSON Schema below — so nothing can silently drift.',
    ),
    h(
      'div',
      { class: 'meta' },
      h('span', { class: 'badge' }, h('span', { class: 'b-dot' }), 'version 1'),
      h('span', { class: 'badge' }, '7 node types'),
      h('span', { class: 'badge' }, '10 edge kinds'),
      h('span', { class: 'badge' }, 'referential integrity enforced'),
    ),
    h('div', { class: 'downloads' }, dlSchema, dlMd),
  );
}

function sectionHead(k: string, title: string, desc: string): HTMLElement {
  return h('div', { class: 'sec-head' }, h('div', { class: 'k' }, k), h('h2', {}, title), h('p', {}, desc));
}

function docSection(): HTMLElement {
  return h(
    'section',
    { id: 'document' },
    sectionHead('01 · Shape', 'The document', 'A map is one JSON object. These six fields wrap the nodes and edges.'),
    h('div', { class: 'card' }, h('div', { class: 'body' }, fieldsTable(DOC_FIELDS))),
  );
}

function typeCard(t: TypeSpec): HTMLElement {
  const color = TYPE_META[t.type].color;
  return h(
    'div',
    { class: 'card', id: `type-${t.type}` },
    h(
      'div',
      { class: 'top' },
      h('span', { class: 'swatch', style: `background:${color}` }),
      h(
        'div',
        {},
        h(
          'h3',
          {},
          t.singular,
          h('code', { style: 'font-size:12px;color:var(--muted);font-weight:500' }, t.type),
          t.sink ? h('span', { class: 'tag sink' }, 'sink') : h('span', { class: 'tag source' }, 'source'),
        ),
        h('p', { class: 'what' }, t.what),
      ),
    ),
    h(
      'div',
      { class: 'body' },
      h('div', { class: 'flabel' }, 'Fields'),
      fieldsTable(t.fields),
      h('div', { class: 'flabel' }, 'Identity'),
      h('span', { class: 'idform' }, t.idForm),
      h('div', { class: 'flabel' }, 'How to create'),
      h('div', { class: 'howto', html: t.howToCreate.replace(/`([^`]+)`/g, '<b>$1</b>') }),
      h('div', { class: 'flabel' }, 'Example'),
      codeBlock(t.example),
    ),
  );
}

function nodesSection(): HTMLElement {
  const chips = h(
    'div',
    { class: 'chips' },
    ...TYPES.map((t) => {
      const c = h(
        'a',
        { class: 'chip', href: `#type-${t.type}` },
        h('span', { class: 'swatch', style: `background:${TYPE_META[t.type].color}` }),
        t.singular,
      );
      return c;
    }),
  );
  return h(
    'section',
    { id: 'nodes' },
    sectionHead(
      '02 · Nodes',
      'Seven node types',
      'type is a discriminated union — its value decides which extra fields a node carries. Each card shows the fields, the id form, how one is produced, and a valid example.',
    ),
    chips,
    h('div', { class: 'grid' }, ...TYPES.map(typeCard)),
  );
}

function edgesSection(): HTMLElement {
  const rows = EDGES.map((e) => {
    const fc = TYPE_META[e.from].color;
    const tc = TYPE_META[e.to].color;
    return h(
      'tr',
      {},
      h('td', {}, h('span', { class: 'kind' }, e.kind)),
      h(
        'td',
        {},
        h(
          'span',
          { class: 'pair' },
          h('span', { class: 'pdot', style: `background:${fc}` }),
          e.from,
          h('span', { class: 'arr' }, '→'),
          h('span', { class: 'pdot', style: `background:${tc}` }),
          e.to,
        ),
      ),
      h('td', {}, h('span', { class: 'verb' }, e.verb)),
      h('td', {}, h('span', { class: 'ex' }, `${e.example.from} → ${e.example.to}`)),
    );
  });
  const table = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'kind'), h('th', {}, 'source → target'), h('th', {}, 'reads as'), h('th', {}, 'example'))),
      h('tbody', {}, ...rows),
    ),
  );
  return h(
    'section',
    { id: 'edges' },
    sectionHead(
      '03 · Edges',
      'Ten directed edges',
      'Every edge is directed, source → target, with one of ten kinds. Zod validates the kind string; the legal endpoint types below are a convention the scanner must follow. Resource nodes (table / bucket / service / infra) are pure sinks — no edge ever starts at one.',
    ),
    table,
    h(
      'div',
      { class: 'note' },
      h('span', { class: 'ni' }, '⊘'),
      h('span', { html: 'A node with <b>no</b> incident edges is <b>isolated</b> — a static page, a presentational component, or a pure-logic route. It is derived, not stored, and is spotlightable in the map.' }),
    ),
  );
}

function enumsSection(): HTMLElement {
  const blocks = ENUMS.map((en) =>
    h(
      'div',
      { class: 'card' },
      h('div', { class: 'top' }, h('div', {}, h('h3', {}, en.name), h('p', { class: 'what' }, en.what))),
      h(
        'div',
        { class: 'body' },
        h(
          'div',
          { class: 'pillrow' },
          ...en.values.map((v) =>
            h(
              'span',
              { class: 'pill', style: `background:${v.bg};color:${v.fg};border-color:${v.bg}` },
              v.value,
              en.name === 'AuthLevel' ? h('span', { class: 'pmeaning' }, `· ${v.meaning}`) : null,
            ),
          ),
        ),
      ),
    ),
  );
  return h(
    'section',
    { id: 'enums' },
    sectionHead('04 · Enumerations', 'Closed value sets', 'Two enums constrain node fields. AuthLevel is a heuristic overlay — never treat it as a security audit.'),
    h('div', { class: 'two' }, ...blocks),
  );
}

function identitySection(): HTMLElement {
  const idlist = h(
    'div',
    { class: 'idlist' },
    ...ID_FORMS.map((f) => {
      const meta = TYPE_META[f.type as keyof typeof TYPE_META];
      const ex = h('span', { class: 'iex', title: 'click to copy' }, f.example);
      ex.addEventListener('click', () => navigator.clipboard.writeText(f.example));
      return h(
        'div',
        { class: 'idrow' },
        h('span', { class: 'it' }, meta ? h('span', { class: 'pdot', style: `width:9px;height:9px;border-radius:50%;background:${meta.color}` }) : null, f.type),
        h('span', { class: 'isrc' }, f.source),
        ex,
      );
    }),
  );
  return h(
    'section',
    { id: 'identity' },
    sectionHead(
      '05 · Identity',
      'The ResourceID',
      'A node id is a durable logical identity that higher layers key on — it must survive refactors. Resolve it first-match-wins: semantic key, then explicit annotation, then a path-hash fallback. Every id is type-namespaced.',
    ),
    idlist,
    h(
      'div',
      { class: 'note' },
      h('span', { class: 'ni' }, '◆'),
      h('span', { html: 'Identity and provenance are <b>separate fields</b>. The git sha is the most accurate record of a build but the least stable identity — it rides along as <b>revision</b>, never as the id itself. api and table ids are <b>templates</b> (<b>/api/case/[id]</b>), never instances.' }),
    ),
  );
}

function validatorSection(): HTMLElement {
  const ta = h('textarea', { spellcheck: 'false' }) as HTMLTextAreaElement;
  ta.value = JSON.stringify(WORKED_EXAMPLE, null, 2);

  const result = h('span', { class: 'vresult' });
  const issues = h('div', { class: 'issues' });

  const run = () => {
    issues.replaceChildren();
    const r = validate(ta.value);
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

  const validateBtn = h('button', { class: 'btn primary' }, 'Validate');
  validateBtn.addEventListener('click', run);
  const resetBtn = h('button', { class: 'btn ghost' }, 'Reset example');
  resetBtn.addEventListener('click', () => {
    ta.value = JSON.stringify(WORKED_EXAMPLE, null, 2);
    run();
  });
  const breakBtn = h('button', { class: 'btn ghost' }, 'Break it');
  breakBtn.addEventListener('click', () => {
    // Two deliberate faults: a bad enum on the page's auth, and an edge pointed
    // at a node that does not exist — the latter trips referential integrity.
    const broken = JSON.parse(JSON.stringify(WORKED_EXAMPLE));
    broken.nodes[0].auth = 'wizard';
    broken.edges[0].to = 'table:ghost';
    ta.value = JSON.stringify(broken, null, 2);
    run();
  });

  const panel = h(
    'div',
    { class: 'validator' },
    h(
      'div',
      { class: 'vhead' },
      h('div', {}, h('div', { class: 'vt' }, 'Live validator'), h('div', { class: 'vs' }, 'Runs the real Zod contract from src/schema.ts — shape and referential integrity')),
    ),
    ta,
    h('div', { class: 'vbar' }, validateBtn, resetBtn, breakBtn, result),
    issues,
  );

  // validate the seeded example on first paint
  setTimeout(run, 0);

  return h(
    'section',
    { id: 'validate' },
    sectionHead('06 · Try it', 'Validate a map', 'Edit the document and validate it against the exact schema the scanner and renderer share. “Break it” introduces a dangling edge and a bad enum so you can see the integrity checks fire.'),
    panel,
  );
}

function footer(): HTMLElement {
  return h(
    'footer',
    {},
    h('span', {}, 'Affordance Map · schema v1 — Zod is the single source of truth (src/schema.ts).'),
    h(
      'span',
      { class: 'legend' },
      h('span', { class: 'lg' }, h('span', { class: 'req yes' }), 'required'),
      h('span', { class: 'lg' }, h('span', { class: 'req no' }), 'optional'),
      h('span', { class: 'lg' }, h('span', { class: 'req derived' }), 'target / derived'),
    ),
  );
}

function topbar(): HTMLElement {
  const links: [string, string][] = [
    ['#document', 'Document'],
    ['#nodes', 'Nodes'],
    ['#edges', 'Edges'],
    ['#enums', 'Enums'],
    ['#identity', 'Identity'],
    ['#validate', 'Validate'],
  ];
  return h(
    'div',
    { class: 'topbar' },
    h('div', { class: 'brand' }, h('span', { class: 'dot' }), 'Affordance Map', h('span', { style: 'color:var(--muted);font-weight:500' }, '/ schema')),
    h('nav', {}, ...links.map(([href, label]) => h('a', { href }, label))),
  );
}

export function mount(root: HTMLElement): void {
  root.append(
    topbar(),
    h('div', { class: 'wrap' }, hero(), docSection(), nodesSection(), edgesSection(), enumsSection(), identitySection(), validatorSection()),
    footer(),
  );
}
