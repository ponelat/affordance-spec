/** Pan/zoom transform applied to the SVG `<g>` viewport. */
import type { SimNode } from '../model.js';
import type { Size } from './simulation.js';

export class ViewTransform {
  tx = 0;
  ty = 0;
  scale = 1;

  constructor(private readonly group: SVGGElement) {}

  apply(): void {
    this.group.setAttribute('transform', `translate(${this.tx},${this.ty}) scale(${this.scale})`);
  }

  /** Zoom by factor `k` keeping the point (cx, cy) in screen space fixed. */
  zoomAt(cx: number, cy: number, k: number): void {
    const next = Math.min(3, Math.max(0.25, this.scale * k));
    this.tx = cx - (cx - this.tx) * (next / this.scale);
    this.ty = cy - (cy - this.ty) * (next / this.scale);
    this.scale = next;
    this.apply();
  }

  panBy(dx: number, dy: number): void {
    this.tx += dx;
    this.ty += dy;
    this.apply();
  }

  /** Center a node in the viewport at the current scale. */
  centerOn(node: SimNode, size: Size): void {
    this.tx = size.width / 2 - node.x * this.scale;
    this.ty = size.height / 2 - node.y * this.scale;
    this.apply();
  }

  /** Fit all nodes within the viewport with padding. */
  fit(nodes: SimNode[], size: Size): void {
    if (nodes.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x);
      maxY = Math.max(maxY, n.y);
    }
    const w = maxX - minX + 120;
    const h = maxY - minY + 120;
    this.scale = Math.min(size.width / w, size.height / h, 1.4);
    this.tx = (size.width - (minX + maxX) * this.scale) / 2;
    this.ty = (size.height - (minY + maxY) * this.scale) / 2;
    this.apply();
  }
}
