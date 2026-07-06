/**
 * Left sidebar: brand header, search box, per-type filter chips, and a grouped,
 * searchable list of every node. Emits intents to the host via callbacks.
 */
import { clear, el, esc } from '../dom.js';
import type { GraphModel, SimNode } from '../model.js';
import type { AffordanceMap, NodeType } from '../schema.js';
import { ORDER, TYPE_META } from '../theme.js';

export interface SidebarCallbacks {
  onSelect(id: string): void;
  onHover(id: string | null): void;
  onToggleType(type: NodeType, hidden: boolean): void;
  /** Toggle the "spotlight isolated (edgeless) nodes" mode. */
  onToggleIsolated(active: boolean): void;
}

export class Sidebar {
  readonly root: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly hidden = new Set<NodeType>();
  private selectedId: string | null = null;
  private isolatedOnly = false;

  constructor(
    private readonly model: GraphModel,
    map: AffordanceMap,
    private readonly cb: SidebarCallbacks,
  ) {
    this.input = el('input', { id: 'q', placeholder: 'Search pages, routes, tables…', autocomplete: 'off' });
    this.listEl = el('div', { class: 'list' });

    this.input.addEventListener('input', () => this.renderList());

    this.root = el('aside', {}, [
      el('div', { class: 'brand' }, [
        el('h1', {
          text: map.source && map.source !== '.' ? `${map.source} · affordance map` : 'affordance map',
        }),
        el('p', {
          text: `${map.summary.pages} pages · ${map.summary.apis} API routes · ${map.summary.tables} tables`,
        }),
      ]),
      el('div', { class: 'search' }, [this.input]),
      this.buildFilters(),
      this.listEl,
      el('div', {
        class: 'foot',
        html: `Snapshot ${esc(map.generatedAt.slice(0, 10))} · ${map.summary.edges} relationships`,
      }),
    ]);

    this.renderList();
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.renderList();
  }

  private buildFilters(): HTMLElement {
    const wrap = el('div', { class: 'filters' });
    for (const t of ORDER) {
      const chip = el('div', { class: 'chip' }, [
        el('span', { class: 'dot', style: `background:${TYPE_META[t].color}` }),
        el('b', { text: String(this.model.countByType(t)) }),
        el('span', { text: ` ${TYPE_META[t].label}` }),
      ]);
      chip.addEventListener('click', () => {
        const nowHidden = !this.hidden.has(t);
        if (nowHidden) this.hidden.add(t);
        else this.hidden.delete(t);
        chip.classList.toggle('off', nowHidden);
        this.cb.onToggleType(t, nowHidden);
        this.renderList();
      });
      wrap.appendChild(chip);
    }

    const isoCount = this.model.isolatedNodes().length;
    if (isoCount > 0) {
      const iso = el('div', { class: 'chip iso-chip', title: 'Spotlight nodes with no connections' }, [
        el('span', { class: 'iso-glyph', text: '⊘' }),
        el('b', { text: String(isoCount) }),
        el('span', { text: ' Isolated' }),
      ]);
      iso.addEventListener('click', () => {
        this.isolatedOnly = !this.isolatedOnly;
        iso.classList.toggle('on', this.isolatedOnly);
        this.cb.onToggleIsolated(this.isolatedOnly);
        this.renderList();
      });
      wrap.appendChild(iso);
    }
    return wrap;
  }

  private renderList(): void {
    const q = this.input.value.trim().toLowerCase();
    clear(this.listEl);

    let rendered = 0;
    for (const t of ORDER) {
      if (this.hidden.has(t)) continue;
      const items = this.model.nodes
        .filter((n) => n.type === t && this.matches(n, q))
        .sort((a, b) => b.degree - a.degree || a.ref.label.localeCompare(b.ref.label));
      if (items.length === 0) continue;

      this.listEl.appendChild(el('div', { class: 'grp-h', text: `${TYPE_META[t].label} · ${items.length}` }));
      for (const n of items) {
        this.listEl.appendChild(this.row(n));
        rendered++;
      }
    }
    if (rendered === 0) this.listEl.appendChild(el('div', { class: 'grp-h', text: 'no matches' }));
  }

  private matches(n: SimNode, q: string): boolean {
    if (this.isolatedOnly && !n.isolated) return false;
    if (!q) return true;
    return n.ref.label.toLowerCase().includes(q) || (n.ref.file ?? '').toLowerCase().includes(q);
  }

  private row(n: SimNode): HTMLElement {
    const verbs = n.ref.type === 'api' && n.ref.verbs.length ? n.ref.verbs.join(' ') : '';
    const row = el('div', { class: `item${this.selectedId === n.id ? ' active' : ''}` }, [
      el('span', { class: 'dot', style: `background:${TYPE_META[n.type].color}` }),
      el('span', { class: 'nm', text: n.ref.label }),
      ...(n.isolated ? [el('span', { class: 'iso-glyph', title: 'No connections', text: '⊘' })] : []),
      ...(verbs ? [el('span', { class: 'vb mono', text: verbs })] : []),
    ]);
    row.addEventListener('mouseenter', () => this.cb.onHover(n.id));
    row.addEventListener('mouseleave', () => this.cb.onHover(null));
    row.addEventListener('click', () => this.cb.onSelect(n.id));
    return row;
  }
}
