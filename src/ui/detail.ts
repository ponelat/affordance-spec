/**
 * Right-hand detail panel. Shows the selected node's metadata (file, auth,
 * HTTP verbs) and its connections, grouped into outgoing ("Connects to") and
 * incoming ("Used by"). Connection rows are themselves clickable to navigate.
 */
import { el, esc } from '../dom.js';
import type { GraphModel, Link } from '../model.js';
import { AUTH_META, EDGE_VERB, TYPE_META, VERB_COLOR } from '../theme.js';
import type { Node } from '../schema.js';

export class DetailPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;

  constructor(
    private readonly model: GraphModel,
    private readonly onNavigate: (id: string) => void,
    private readonly onClose: () => void,
  ) {
    this.body = el('div');
    const close = el('button', { class: 'close', text: '×', 'aria-label': 'Close' });
    close.addEventListener('click', () => this.onClose());
    this.root = el('div', { class: 'detail' }, [close, this.body]);
  }

  open(id: string): void {
    const node = this.model.get(id);
    if (!node) return;
    this.root.classList.add('open');
    this.body.innerHTML = this.template(node.ref, this.model.linksOf(id));
    this.body.querySelectorAll<HTMLElement>('[data-go]').forEach((rowEl) => {
      rowEl.addEventListener('click', () => this.onNavigate(rowEl.dataset.go!));
    });
  }

  close(): void {
    this.root.classList.remove('open');
  }

  private template(node: Node, links: Link[]): string {
    const meta = TYPE_META[node.type];
    const typeLabel = meta.label.replace(/s$/, '');

    const badges: string[] = [];
    if ('auth' in node) {
      const a = AUTH_META[node.auth];
      badges.push(`<span class="badge" style="background:${a.bg};color:${a.fg}">${a.label}</span>`);
    }
    if (node.type === 'api') {
      for (const v of node.verbs) {
        badges.push(`<span class="badge mono" style="background:#f3f3f7;color:${VERB_COLOR[v] ?? '#444'}">${v}</span>`);
      }
    }

    const out = links.filter((l) => l.dir === 'out');
    const inc = links.filter((l) => l.dir === 'in');

    let html = `<div class="d-top">
      <div class="d-type" style="color:${meta.color}">${esc(typeLabel)}</div>
      <div class="d-title mono">${esc(node.label)}</div>
      ${node.file ? `<div class="d-file mono">${esc(node.file)}</div>` : ''}
      <div class="badges">${badges.join('')}</div>
    </div>`;

    if (out.length) html += this.section(`Connects to (${out.length})`, out, true);
    if (inc.length) html += this.section(`Used by (${inc.length})`, inc, false);
    if (!out.length && !inc.length)
      html += `<div class="d-sec"><p class="empty">No detected connections.</p></div>`;
    return html;
  }

  private section(title: string, links: Link[], showVerb: boolean): string {
    const rows = links
      .map((l) => {
        const verb = showVerb ? (EDGE_VERB[l.edge.ref.kind] ?? '') : '';
        return `<div class="rel" data-go="${esc(l.other.id)}">
          <span class="dot" style="background:${TYPE_META[l.other.type].color}"></span>
          <span class="nm">${esc(l.other.ref.label)}</span>
          <span class="rel-verb">${esc(verb)}</span>
        </div>`;
      })
      .join('');
    return `<div class="d-sec"><h4>${esc(title)}</h4>${rows}</div>`;
  }
}
