import { TILE, WALL_ROWS } from '../constants';
import type { FurnitureDef, Seat } from './Layout';
import type { Character } from './Character';

export type PerspectiveMode = 'topdown' | 'isometric';
export const PERSPECTIVE_MODES: readonly PerspectiveMode[] = ['topdown', 'isometric'];
export const PERSPECTIVE_LABEL: Record<PerspectiveMode, string> = {
  topdown: 'Top-Down (2D)',
  isometric: 'Isometric (3D)',
};

/**
 * 2:1 pixel-art isometric tile geometry in world pixels (`ART = 2` means
 * 12 x 6 art pixels per tile half-axis, so every tile edge walks cleanly on a
 * 2px-across / 1px-down pixel staircase).
 */
export const ISO_HW = 24;
export const ISO_HH = 12;
export const ISO_ORIGIN_X = 1040;
export const ISO_ORIGIN_Y = 160;
export const ISO_WORLD_W = 2440;
export const ISO_WORLD_H = 1440;

/** Logical-world (x, y) -> isometric canvas (x, y). */
export function toIso(wx: number, wy: number): { x: number; y: number } {
  const tx = wx / TILE;
  const ty = wy / TILE;
  return {
    x: ISO_ORIGIN_X + (tx - ty) * ISO_HW,
    y: ISO_ORIGIN_Y + (tx + ty) * ISO_HH,
  };
}

/**
 * Wall-mounted fixtures above the floor seam (`wy < WALL_ROWS * TILE`) project
 * straight upward from the North-East wall seam (`ty = WALL_ROWS`) instead of
 * drifting diagonally behind the wall.
 */
export function toIsoWall(wx: number, wy: number): { x: number; y: number } {
  const seamY = WALL_ROWS * TILE;
  if (wy >= seamY) return toIso(wx, wy);
  const base = toIso(wx, seamY);
  return { x: base.x, y: base.y - (seamY - wy) * 1.9 };
}

/** Isometric canvas (ix, iy) -> logical-world (x, y) on the floor plane. */
export function fromIso(ix: number, iy: number): { x: number; y: number } {
  const dx = (ix - ISO_ORIGIN_X) / ISO_HW;
  const dy = (iy - ISO_ORIGIN_Y) / ISO_HH;
  return {
    x: ((dx + dy) / 2) * TILE,
    y: ((dy - dx) / 2) * TILE,
  };
}

export interface IsoFootprint {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  zTie: number;
}

export function furnitureFootprint(f: FurnitureDef): IsoFootprint {
  const cx = f.x / TILE;
  const by = f.y / TILE;
  switch (f.type) {
    case 'desk':
      return { x0: cx - 1.9, x1: cx + 1.9, y0: by - 1.18, y1: by - 0.1, zTie: 0 };
    case 'deskLamp':
      return { x0: cx - 0.24, x1: cx + 0.24, y0: by - 0.42, y1: by - 0.04, zTie: 4 };
    case 'chairUp':
      return { x0: cx - 0.65, x1: cx + 0.65, y0: by - 0.45, y1: by + 0.3, zTie: 2 };
    case 'chairDown':
      return { x0: cx - 0.62, x1: cx + 0.62, y0: by - 0.92, y1: by - 0.12, zTie: -2 };
    case 'sofa3Down':
      return { x0: cx - 2.85, x1: cx + 2.85, y0: by - 1.45, y1: by - 0.02, zTie: 0 };
    case 'sofa2Up':
      return { x0: cx - 1.85, x1: cx + 1.85, y0: by - 1.45, y1: by - 0.02, zTie: 2 };
    case 'coffeeTable':
      return { x0: cx - 1.88, x1: cx + 1.88, y0: by - 1.85, y1: by - 0.04, zTie: 0 };
    case 'diningTable':
      return { x0: cx - 2.2, x1: cx + 2.2, y0: by - 1.82, y1: by, zTie: 0 };
    case 'meetingTable':
      return { x0: cx - 4.2, x1: cx + 4.2, y0: by - 4.02, y1: by - 0.02, zTie: 0 };
    case 'bookshelf':
      return { x0: cx - 1.92, x1: cx + 1.92, y0: by - 1.05, y1: by - 0.02, zTie: 0 };
    case 'whiteboard':
      return { x0: cx - 1.85, x1: cx + 1.85, y0: by - 0.45, y1: by - 0.02, zTie: 0 };
    case 'storageTable':
      return { x0: cx - 2.7, x1: cx + 2.7, y0: by - 1.45, y1: by - 0.02, zTie: 0 };
    case 'cabinet':
    case 'fridge':
    case 'dispenser':
    case 'serverRack':
    case 'crac':
    case 'ups':
    case 'plant':
      return { x0: cx - 0.92, x1: cx + 0.92, y0: by - 1.0, y1: by - 0.02, zTie: 0 };
    case 'switchBox':
      return { x0: cx - 0.92, x1: cx + 0.92, y0: by - 0.65, y1: by - 0.15, zTie: 1 };
    case 'floorLamp':
      return { x0: cx - 0.42, x1: cx + 0.42, y0: by - 0.8, y1: by - 0.08, zTie: 0 };
    case 'wallSconce':
      return { x0: cx - 0.3, x1: cx + 0.3, y0: by - 0.3, y1: by + 0.1, zTie: 4 };
    case 'partitionH':
      return { x0: cx - 0.48, x1: cx + 0.48, y0: by - 0.06, y1: by + 0.06, zTie: 0 };
    case 'partitionHHalf':
      return { x0: cx - 0.24, x1: cx + 0.24, y0: by - 0.06, y1: by + 0.06, zTie: 0 };
    case 'doorH':
      return { x0: cx - 1.48, x1: cx + 1.48, y0: by - 0.06, y1: by + 0.06, zTie: 0 };
    case 'partitionCorner':
      return { x0: cx - 0.08, x1: cx + 0.08, y0: by - 0.2, y1: by + 0.08, zTie: 3 };
    case 'partitionV':
      if (Math.floor(cx) === 14 && Math.round(by) === 31) {
        return { x0: cx - 0.08, x1: cx + 0.08, y0: by - 0.24, y1: by - 0.02, zTie: 0 };
      }
      return { x0: cx - 0.08, x1: cx + 0.08, y0: by - 0.98, y1: by - 0.02, zTie: 0 };
    case 'doorV':
      return { x0: cx - 0.08, x1: cx + 0.08, y0: by - 2.98, y1: by - 0.02, zTie: 0 };
  }
}

export function monitorFootprint(mx: number, my: number): IsoFootprint {
  const cx = mx / TILE;
  const by = my / TILE;
  return { x0: cx - 0.78, x1: cx + 0.78, y0: by - 0.34, y1: by + 0.08, zTie: 3 };
}

/** Isometric cushion centering offset (logical dy px) and vertical seat height (world px). */
export function isoSeatOffset(seat: Seat): { dy: number; lift: number } {
  const isSofa =
    seat.id.startsWith('LS') ||
    seat.id.startsWith('MS') ||
    seat.id.startsWith('LL') ||
    seat.id.startsWith('LR');
  if (!isSofa) {
    return seat.facing === 'up' ? { dy: 1, lift: 14 } : { dy: -8, lift: 16 };
  }
  if (seat.facing === 'up') {
    return { dy: -17, lift: 16 };
  }
  return { dy: -11, lift: 16 };
}

export function characterFootprint(ch: Character): IsoFootprint {
  const wy = ch.state === 'sit' && ch.seat ? ch.y + isoSeatOffset(ch.seat).dy : ch.y;
  const tx = ch.x / TILE;
  const ty = wy / TILE;
  if (ch.state === 'sit' && ch.seat && ch.seat.zOffset > 0) {
    // Down-facing 3-seat sofa: sitter sits in front of backrest.
    return { x0: tx - 0.28, x1: tx + 0.28, y0: ty - 0.05, y1: ty + 0.4, zTie: 3 };
  }
  if (ch.state === 'sit' && ch.seat && ch.seat.facing === 'down') {
    // Down-facing table chair: keep tight front footprint so sitter always draws behind table.
    return { x0: tx - 0.28, x1: tx + 0.28, y0: ty - 0.2, y1: ty + 0.12, zTie: 0 };
  }
  if (ch.state === 'sit' && ch.seat && ch.seat.facing === 'up') {
    return { x0: tx - 0.28, x1: tx + 0.28, y0: ty - 0.26, y1: ty + 0.08, zTie: -1 };
  }
  return { x0: tx - 0.28, x1: tx + 0.28, y0: ty - 0.2, y1: ty + 0.2, zTie: 0 };
}

/**
 * Deterministic topological painter's-algorithm sort for isometric AABB
 * footprints so wide multi-tile desks, tables, sofas and glass partitions
 * never Z-fight with walking or seated characters.
 */
export function sortIsoOrder<T>(items: T[], getFootprint: (item: T) => IsoFootprint): T[] {
  const n = items.length;
  if (n <= 1) return items.slice();

  const entries = items.map((item) => {
    const fp = getFootprint(item);
    const depth = (fp.x0 + fp.x1) * 0.5 + (fp.y0 + fp.y1) * 0.5;
    return { item, fp, depth };
  });
  entries.sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : a.fp.zTie - b.fp.zTie));

  const adj: number[][] = Array.from({ length: n }, () => []);
  const eps = 0.01;
  for (let i = 0; i < n; i++) {
    const a = entries[i].fp;
    for (let j = i + 1; j < n; j++) {
      const b = entries[j].fp;
      const aLeft = a.x1 <= b.x0 + eps;
      const bLeft = b.x1 <= a.x0 + eps;
      const aUp = a.y1 <= b.y0 + eps;
      const bUp = b.y1 <= a.y0 + eps;

      if (aLeft && bUp) continue;
      if (bLeft && aUp) continue;

      if (aLeft || aUp) {
        adj[i].push(j);
      } else if (bLeft || bUp) {
        adj[j].push(i);
      } else if (a.zTie !== b.zTie) {
        if (a.zTie < b.zTie) adj[i].push(j);
        else adj[j].push(i);
      }
    }
  }

  // DFS topological post-order reversed -> deterministic cycle-safe back-to-front list.
  const state = new Uint8Array(n); // 0 = unvisited, 1 = visiting, 2 = done
  const order: T[] = [];
  const visit = (u: number) => {
    state[u] = 1;
    const nexts = adj[u];
    for (let k = 0; k < nexts.length; k++) {
      const v = nexts[k];
      if (state[v] === 0) visit(v);
    }
    state[u] = 2;
    order.push(entries[u].item);
  };
  for (let i = n - 1; i >= 0; i--) {
    if (state[i] === 0) visit(i);
  }
  order.reverse();
  return order;
}
