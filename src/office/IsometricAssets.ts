import { Texture } from 'pixi.js';
import { ART, COLS, DENSITY, RACK_COLS, RACK_ROWS, ROWS, TILE, WALL_ROWS } from '../constants';
import type {
  ConcretePlantStyle,
  FloorStyle,
  FurnitureType,
  LampType,
  RackLed,
} from './AssetGenerator';
import { MONITOR_WORK_FRAMES } from './AssetGenerator';
import { ISO_HH, ISO_HW, ISO_ORIGIN_X, ISO_ORIGIN_Y, ISO_WORLD_H, ISO_WORLD_W, toIso } from './Isometric';

const OL = '#1d1722';
const TEXEL = 1 / DENSITY;
const A_HW = ISO_HW / ART; // 12 art px
const A_HH = ISO_HH / ART; // 6 art px
const A_OX = ISO_ORIGIN_X / ART; // 520 art px
const A_OY = ISO_ORIGIN_Y / ART; // 80 art px
const WALL_H = 84; // vertical exterior wall height in art px
const GLASS_H = 46; // interior glass partition height in art px
const DESK_TOP_H = 14.5; // workstation surface height in art px (realistic seated ergonomic height)

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

export interface IsoSprite {
  tex: Texture;
  ax: number;
  ay: number;
}

export interface IsoAssets {
  background: Texture;
  furn: Record<FurnitureType, IsoSprite>;
  partitionV25: IsoSprite;
  partitionCornerBridge: IsoSprite;
  plantVariants: Record<ConcretePlantStyle, IsoSprite>;
  lampOn: Record<LampType, IsoSprite>;
  lampOff: Record<LampType, IsoSprite>;
  monitorOn: IsoSprite;
  monitorWorking: IsoSprite[];
  monitorWaiting: IsoSprite;
  monitorOff: IsoSprite;
}

const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function make(w: number, h: number, draw: (c: Ctx) => void): Texture {
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * DENSITY);
  cv.height = Math.round(h * DENSITY);
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.scale(DENSITY, DENSITY);
  draw(c);
  return Texture.from(cv);
}

function makeIsoSprite(
  w: number,
  h: number,
  ox: number,
  oy: number,
  draw: (c: Ctx, ox: number, oy: number) => void,
): IsoSprite {
  return {
    tex: make(w, h, (c) => draw(c, ox, oy)),
    ax: ox / w,
    ay: oy / h,
  };
}

function tileArt(tx: number, ty: number): Pt {
  return [A_OX + (tx - ty) * A_HW, A_OY + (tx + ty) * A_HH];
}

function isoOff(dx: number, dy: number, dz = 0): Pt {
  return [(dx - dy) * A_HW, (dx + dy) * A_HH - dz];
}

function poly(c: Ctx, col: string, pts: Pt[]) {
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
  c.fill();
}

function strokePoly(c: Ctx, col: string, pts: Pt[], lw = TEXEL) {
  c.strokeStyle = col;
  c.lineWidth = lw;
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
  c.stroke();
}

function line(c: Ctx, col: string, a: Pt, b: Pt, lw = TEXEL) {
  c.strokeStyle = col;
  c.lineWidth = lw;
  c.beginPath();
  c.moveTo(a[0], a[1]);
  c.lineTo(b[0], b[1]);
  c.stroke();
}

/**
 * Draw an isometric 3D box whose North (top-back) floor corner is at `(nx, ny)`,
 * spanning `w` tiles along +tx (Down-Right), `d` tiles along +ty (Down-Left),
 * and `h` art pixels vertically upward.
 */
function isoBox(
  c: Ctx,
  nx: number,
  ny: number,
  w: number,
  d: number,
  h: number,
  topCol: string,
  leftCol: string,
  rightCol: string,
  outline = true,
) {
  const [ex, ey] = isoOff(w, 0, 0);
  const [sx, sy] = isoOff(w, d, 0);
  const [wx, wy] = isoOff(0, d, 0);

  const bN: Pt = [nx, ny];
  const bE: Pt = [nx + ex, ny + ey];
  const bS: Pt = [nx + sx, ny + sy];
  const bW: Pt = [nx + wx, ny + wy];

  const tN: Pt = [bN[0], bN[1] - h];
  const tE: Pt = [bE[0], bE[1] - h];
  const tS: Pt = [bS[0], bS[1] - h];
  const tW: Pt = [bW[0], bW[1] - h];

  // Left-front face (+ty), Right-front face (+tx), Top face (+z)
  poly(c, leftCol, [tW, tS, bS, bW]);
  poly(c, rightCol, [tS, tE, bE, bS]);
  poly(c, topCol, [tN, tE, tS, tW]);

  // Crisp top highlight bevel
  line(c, 'rgba(255,246,222,0.20)', tW, tN, TEXEL);
  line(c, 'rgba(255,246,222,0.16)', tN, tE, TEXEL);
  line(c, 'rgba(16,10,26,0.22)', tS, bS, TEXEL);

  if (outline) {
    strokePoly(c, OL, [tN, tE, bE, bS, bW, tW], TEXEL);
    line(c, OL, tW, tS, TEXEL);
    line(c, OL, tS, tE, TEXEL);
  }
}

/** Draw an isometric box centered around an anchor `(ox, oy)` representing `(tx0 + w/2, ty0 + d)`. */
function isoBoxAnchored(
  c: Ctx,
  ox: number,
  oy: number,
  w: number,
  d: number,
  h: number,
  topCol: string,
  leftCol: string,
  rightCol: string,
  outline = true,
  dxOff = 0,
  dyOff = 0,
  dzOff = 0,
) {
  const [rx, ry] = isoOff(-w / 2 + dxOff, -d + dyOff, dzOff);
  isoBox(c, ox + rx, oy + ry, w, d, h, topCol, leftCol, rightCol, outline);
}

function isoShadow(c: Ctx, ox: number, oy: number, w: number, d: number, alpha = 0.24) {
  const [rx, ry] = isoOff(-w / 2, -d, -0.5);
  const nx = ox + rx;
  const ny = oy + ry;
  const [ex, ey] = isoOff(w + 0.14, 0, 0);
  const [sx, sy] = isoOff(w + 0.14, d + 0.14, 0);
  const [wx, wy] = isoOff(0, d + 0.14, 0);
  poly(c, `rgba(10,6,16,${alpha})`, [
    [nx, ny],
    [nx + ex, ny + ey],
    [nx + sx, ny + sy],
    [nx + wx, ny + wy],
  ]);
}

function ellipse(c: Ctx, col: string, cx: number, cy: number, rx: number, ry: number) {
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

/**
 * Draw a centered isometric ceramic cup (optional saucer, dark liquid + crema, curved handle)
 * anchored cleanly at table-local `(dx, dy, z)` in tile / art-px units.
 */
function isoCoffeeCup(
  c: Ctx,
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  z: number,
  opts?: {
    withSaucer?: boolean;
    cupCol?: string;
    shadeCol?: string;
    liquidCol?: string;
    scale?: number;
  },
) {
  const [px, py] = isoOff(dx, dy, z);
  const sx = ox + px;
  const sy = oy + py;
  const s = opts?.scale ?? 1;
  const withSaucer = opts?.withSaucer ?? false;
  const cupCol = opts?.cupCol ?? '#f2ece0';
  const shadeCol = opts?.shadeCol ?? '#bfb6a5';
  const liquidCol = opts?.liquidCol ?? '#3b1e10';

  if (withSaucer) {
    ellipse(c, 'rgba(30,16,8,0.28)', sx + 0.2 * s, sy + 0.4 * s, 3.9 * s, 2.2 * s);
    ellipse(c, OL, sx, sy, 3.8 * s, 2.1 * s);
    ellipse(c, '#dde3ec', sx, sy - 0.1 * s, 3.4 * s, 1.8 * s);
    ellipse(c, '#b7c0ce', sx, sy + 0.05 * s, 2.3 * s, 1.15 * s);
  } else {
    ellipse(c, 'rgba(30,16,8,0.26)', sx + 0.2 * s, sy + 0.35 * s, 2.3 * s, 1.25 * s);
  }

  const cupY = withSaucer ? sy - 0.35 * s : sy - 0.2 * s;
  const rx = 1.95 * s;
  const ry = 1.05 * s;
  const h = 2.6 * s;

  // Mug handle on right (+x)
  c.strokeStyle = OL;
  c.lineWidth = 1.1 * s;
  c.beginPath();
  c.arc(sx + rx + 0.2 * s, cupY - h * 0.48, 0.9 * s, -Math.PI * 0.45, Math.PI * 0.45);
  c.stroke();
  c.strokeStyle = shadeCol;
  c.lineWidth = 0.55 * s;
  c.beginPath();
  c.arc(sx + rx + 0.2 * s, cupY - h * 0.48, 0.9 * s, -Math.PI * 0.4, Math.PI * 0.4);
  c.stroke();

  // Cylindrical mug body + base outline
  ellipse(c, OL, sx, cupY, rx + TEXEL, ry + TEXEL);
  ellipse(c, shadeCol, sx, cupY, rx, ry);
  c.fillStyle = OL;
  c.fillRect(sx - rx - TEXEL, cupY - h, (rx + TEXEL) * 2, h);
  c.fillStyle = cupCol;
  c.fillRect(sx - rx, cupY - h, rx * 1.15, h);
  c.fillStyle = shadeCol;
  c.fillRect(sx + rx * 0.15, cupY - h, rx * 0.85, h);

  // Cup rim + centered coffee/tea surface
  ellipse(c, OL, sx, cupY - h, rx + TEXEL, ry + TEXEL);
  ellipse(c, '#faf6ee', sx, cupY - h, rx, ry);
  ellipse(c, liquidCol, sx, cupY - h + 0.05 * s, rx * 0.72, ry * 0.68);
  ellipse(c, '#7d4a2a', sx - 0.35 * s, cupY - h - 0.1 * s, rx * 0.25, ry * 0.22);
}

function isoRug(
  c: Ctx,
  tx: number,
  ty: number,
  tw: number,
  th: number,
  main: string,
  accent: string,
) {
  const pN = tileArt(tx, ty);
  const pE = tileArt(tx + tw, ty);
  const pS = tileArt(tx + tw, ty + th);
  const pW = tileArt(tx, ty + th);

  // Subtle woven shadow under front edges
  poly(c, 'rgba(10,6,16,0.22)', [
    pW,
    pS,
    pE,
    [pE[0], pE[1] + 1],
    [pS[0], pS[1] + 1.5],
    [pW[0], pW[1] + 1],
  ]);

  poly(c, accent, [pN, pE, pS, pW]);
  strokePoly(c, OL, [pN, pE, pS, pW], TEXEL);

  const m = 0.22;
  const iN = tileArt(tx + m, ty + m);
  const iE = tileArt(tx + tw - m, ty + m);
  const iS = tileArt(tx + tw - m, ty + th - m);
  const iW = tileArt(tx + m, ty + th - m);
  poly(c, main, [iN, iE, iS, iW]);
  line(c, 'rgba(255,246,222,0.15)', iW, iN, TEXEL);
  line(c, 'rgba(255,246,222,0.15)', iN, iE, TEXEL);

  // Inner diamond weave pattern
  for (let x = tx + 0.6; x < tx + tw - 0.8; x += 1.0) {
    for (let y = ty + 0.6; y < ty + th - 0.8; y += 1.0) {
      if ((Math.floor(x * 2) + Math.floor(y * 2)) % 2 === 0) {
        const dN = tileArt(x, y);
        const dE = tileArt(x + 0.4, y);
        const dS = tileArt(x + 0.4, y + 0.4);
        const dW = tileArt(x, y + 0.4);
        poly(c, accent, [dN, dE, dS, dW]);
      }
    }
  }
}

function isoWindow(
  c: Ctx,
  tx0: number,
  tx1: number,
  night: boolean,
  rnd: () => number,
) {
  const bL = tileArt(tx0, WALL_ROWS);
  const bR = tileArt(tx1, WALL_ROWS);
  const sillY = 20;
  const topY = 70;
  const wL: Pt = [bL[0], bL[1] - topY];
  const wR: Pt = [bR[0], bR[1] - topY];
  const sL: Pt = [bL[0], bL[1] - sillY];
  const sR: Pt = [bR[0], bR[1] - sillY];

  // Outer dark aluminum frame
  poly(c, '#4b5064', [
    [wL[0] - 2, wL[1] - 2],
    [wR[0] + 2, wR[1]],
    [sR[0] + 2, sR[1] + 2],
    [sL[0] - 2, sL[1]],
  ]);
  strokePoly(
    c,
    OL,
    [
      [wL[0] - 2, wL[1] - 2],
      [wR[0] + 2, wR[1]],
      [sR[0] + 2, sR[1] + 2],
      [sL[0] - 2, sL[1]],
    ],
    TEXEL,
  );

  // Recessed 3D jamb & sill
  c.save();
  c.beginPath();
  c.moveTo(wL[0], wL[1]);
  c.lineTo(wR[0], wR[1]);
  c.lineTo(sR[0], sR[1]);
  c.lineTo(sL[0], sL[1]);
  c.closePath();
  c.clip();

  const sky = night
    ? ['#10142f', '#161b40', '#1d2350', '#262d63', '#303874', '#3a4385']
    : ['#5aa9e0', '#6db5e6', '#82c1ea', '#9acdee', '#b3d9f1', '#cbe5f4'];
  const bandH = (topY - sillY) / sky.length;
  sky.forEach((col, i) => {
    const yOff0 = topY - i * bandH;
    const yOff1 = topY - (i + 1) * bandH - 0.5;
    poly(c, col, [
      [bL[0], bL[1] - yOff0],
      [bR[0], bR[1] - yOff0],
      [bR[0], bR[1] - yOff1],
      [bL[0], bL[1] - yOff1],
    ]);
  });

  if (night) {
    for (let i = 0; i < 20; i++) {
      const t = rnd();
      const px = bL[0] + (bR[0] - bL[0]) * t;
      const py = bL[1] + (bR[1] - bL[1]) * t - (sillY + 18 + rnd() * 20);
      c.fillStyle = i % 5 === 0 ? '#fff6d6' : '#dfe6ff';
      c.fillRect(px, py, 1, 1);
    }
    if (tx0 > 18 && tx0 < 30) {
      const mx = (bL[0] + bR[0]) * 0.5 + 16;
      const my = (bL[1] + bR[1]) * 0.5 - 46;
      c.fillStyle = '#fff2b8';
      c.fillRect(mx, my, 4, 4);
      c.fillStyle = sky[1];
      c.fillRect(mx + 1.5, my, 3, 3);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const t = 0.15 + rnd() * 0.65;
      const cx = bL[0] + (bR[0] - bL[0]) * t;
      const cy = bL[1] + (bR[1] - bL[1]) * t - (38 + rnd() * 10);
      c.fillStyle = 'rgba(255,255,255,0.86)';
      c.fillRect(cx, cy, 12, 2);
      c.fillRect(cx + 3, cy - 1.5, 6, 1.5);
    }
  }

  // Sheared skyline silhouettes along the window slope
  let t = 0;
  while (t < 1) {
    const dt = Math.min(0.04 + rnd() * 0.08, 1 - t);
    const bh = 8 + rnd() * 20;
    const x0 = bL[0] + (bR[0] - bL[0]) * t;
    const y0 = bL[1] + (bR[1] - bL[1]) * t;
    const x1 = bL[0] + (bR[0] - bL[0]) * (t + dt);
    const y1 = bL[1] + (bR[1] - bL[1]) * (t + dt);
    const col = night
      ? ['#141830', '#1a1f3d', '#202647'][Math.floor(rnd() * 3)]
      : ['#6f8aa6', '#7d97b0', '#8aa3ba'][Math.floor(rnd() * 3)];
    poly(c, col, [
      [x0, y0 - sillY - bh],
      [x1, y1 - sillY - bh],
      [x1, y1 - sillY],
      [x0, y0 - sillY],
    ]);
    t += dt;
  }

  // Diagonal glass sheen + vertical mullions
  for (let i = 1; i < 4; i++) {
    const f = i / 4;
    const mx = bL[0] + (bR[0] - bL[0]) * f;
    const my = bL[1] + (bR[1] - bL[1]) * f;
    line(c, '#565c72', [mx, my - topY], [mx, my - sillY], 1.5);
    line(c, 'rgba(255,255,255,0.11)', [mx + 8, my - topY + 2], [mx + 22, my - sillY - 2], 2);
  }
  c.restore();

  // 3D protruding bottom sill lip
  poly(c, '#7a8098', [
    [sL[0] - 2, sL[1]],
    [sR[0] + 2, sR[1]],
    [sR[0] + 2, sR[1] + 2.5],
    [sL[0] - 2, sL[1] + 2.5],
  ]);
  line(c, 'rgba(255,246,222,0.22)', [sL[0] - 2, sL[1]], [sR[0] + 2, sR[1]], TEXEL);
}

export function makeIsoBackground(night: boolean, floor: FloorStyle = 'oak'): Texture {
  const W = ISO_WORLD_W / ART;
  const H = ISO_WORLD_H / ART;
  return make(W, H, (c) => {
    const rnd = rng(7);
    c.fillStyle = '#14121c';
    c.fillRect(0, 0, W, H);

    // 1. Subtle floating diorama ground shadow
    const fN = tileArt(0, WALL_ROWS);
    const fE = tileArt(COLS, WALL_ROWS);
    const fS = tileArt(COLS, ROWS);
    const fW = tileArt(0, ROWS);
    poly(c, '#0b0912', [
      [fW[0] - 4, fW[1] + 14],
      [fS[0], fS[1] + 18],
      [fE[0] + 4, fE[1] + 14],
      [fE[0], fE[1] + 6],
      [fS[0], fS[1] + 8],
      [fW[0], fW[1] + 6],
    ]);

    // 2. 3D cutaway architectural floor slab (12 art px thick)
    const SLAB_D = 12;
    poly(c, '#232633', [fW, fS, [fS[0], fS[1] + SLAB_D], [fW[0], fW[1] + SLAB_D]]);
    poly(c, '#303445', [fS, fE, [fE[0], fE[1] + SLAB_D], [fS[0], fS[1] + SLAB_D]]);
    line(c, '#494f66', fW, fS, 1);
    line(c, '#5d6580', fS, fE, 1);
    strokePoly(
      c,
      OL,
      [fW, fS, fE, [fE[0], fE[1] + SLAB_D], [fS[0], fS[1] + SLAB_D], [fW[0], fW[1] + SLAB_D]],
      TEXEL,
    );

    // 3. Isometric floor tiles (ty = WALL_ROWS..ROWS-1, tx = 0..COLS-1)
    const oakPals = ['#b07a4a', '#a56f42', '#bb8556', '#b8845a', '#9c683c'];
    const walnutPals = ['#734c31', '#68432a', '#7c5337', '#6d482e', '#5f3c25'];
    const parquetPals = ['#b68052', '#a67042', '#c28c5c', '#9d683b'];
    const slateA = ['#4a5162', '#454c5c', '#4f5668'];
    const slateB = ['#3f4554', '#3b414f', '#444b5b'];
    const gridA = ['#cdd3dc', '#cbd1da', '#d0d6df'];
    const gridB = ['#c7cdd7', '#cad0d9', '#c4cad4'];

    for (let ty = WALL_ROWS; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        const pN = tileArt(tx, ty);
        const pE = tileArt(tx + 1, ty);
        const pS = tileArt(tx + 1, ty + 1);
        const pW = tileArt(tx, ty + 1);

        if (floor === 'herringbone') {
          const horiz = (tx + ty) % 2 === 0;
          const c1 = parquetPals[(tx * 3 + ty) % parquetPals.length];
          const c2 = parquetPals[(tx + ty * 3 + 1) % parquetPals.length];
          if (horiz) {
            const mL = tileArt(tx, ty + 0.5);
            const mR = tileArt(tx + 1, ty + 0.5);
            poly(c, c1, [pN, pE, mR, mL]);
            poly(c, c2, [mL, mR, pS, pW]);
            line(c, '#8c5d36', mL, mR, TEXEL);
          } else {
            const mT = tileArt(tx + 0.5, ty);
            const mB = tileArt(tx + 0.5, ty + 1);
            poly(c, c1, [pN, mT, mB, pW]);
            poly(c, c2, [mT, pE, pS, mB]);
            line(c, '#8c5d36', mT, mB, TEXEL);
          }
          line(c, 'rgba(140,93,54,0.55)', pW, pS, TEXEL);
          line(c, 'rgba(140,93,54,0.55)', pS, pE, TEXEL);
        } else if (floor === 'slate') {
          const pal = (tx + ty) % 2 === 0 ? slateA : slateB;
          const col = pal[Math.floor(rnd() * pal.length)];
          poly(c, col, [pN, pE, pS, pW]);
          line(c, 'rgba(255,246,222,0.07)', pW, pN, TEXEL);
          line(c, 'rgba(255,246,222,0.06)', pN, pE, TEXEL);
          line(c, '#2d323e', pW, pS, TEXEL);
          line(c, '#2d323e', pS, pE, TEXEL);
        } else if (floor === 'grid') {
          const pal = (tx + ty) % 2 === 0 ? gridA : gridB;
          const col = pal[Math.floor(rnd() * pal.length)];
          poly(c, col, [pN, pE, pS, pW]);
          line(c, 'rgba(236,240,246,0.26)', pW, pN, TEXEL);
          line(c, 'rgba(236,240,246,0.22)', pN, pE, TEXEL);
          line(c, 'rgba(162,170,184,0.55)', pW, pS, TEXEL);
          line(c, 'rgba(162,170,184,0.55)', pS, pE, TEXEL);
        } else {
          const pal = floor === 'walnut' ? walnutPals : oakPals;
          const seam = floor === 'walnut' ? '#4d2f1b' : '#8c5d36';
          const hi = floor === 'walnut' ? '#8c5f3f' : '#c9945f';
          const col = pal[Math.floor(rnd() * pal.length)];
          poly(c, col, [pN, pE, pS, pW]);
          line(c, hi, pN, pE, TEXEL);
          line(c, seam, pW, pS, TEXEL);
          line(c, seam, pS, pE, TEXEL);
          if ((tx + ty * 2) % 3 === 0) {
            const [cx0, cy0] = tileArt(tx + 0.3, ty + 0.5);
            const [cx1, cy1] = tileArt(tx + 0.7, ty + 0.5);
            line(c, seam, [cx0, cy0], [cx1, cy1], TEXEL);
          }
        }
      }
    }

    // 4. Isometric Rugs
    isoRug(c, 1.0, 7.2, 12.9, 6.95, '#3f7f8c', '#2b5560');
    isoRug(c, 20, 10, 10, 8, '#6a5a78', '#473c55');
    isoRug(c, 4, 21.5, 6, 6.5, '#7a8a5a', '#4e5a38');

    // 5. Isometric NOC raised access floor (snapped cleanly to row 30.75 & col 14.5 partitions)
    const nocN = tileArt(0, 30.75);
    const nocE = tileArt(14.5, 30.75);
    const nocS = tileArt(14.5, ROWS);
    const nocW = tileArt(0, ROWS);
    c.save();
    c.beginPath();
    c.moveTo(nocN[0], nocN[1]);
    c.lineTo(nocE[0], nocE[1]);
    c.lineTo(nocS[0], nocS[1]);
    c.lineTo(nocW[0], nocW[1]);
    c.closePath();
    c.clip();
    for (let ty = 30; ty < ROWS; ty++) {
      for (let tx = 0; tx <= 14; tx++) {
        const pN = tileArt(tx, ty);
        const pE = tileArt(tx + 1, ty);
        const pS = tileArt(tx + 1, ty + 1);
        const pW = tileArt(tx, ty + 1);
        poly(c, '#39404f', [pN, pE, pS, pW]);
        strokePoly(c, '#252a35', [pN, pE, pS, pW], TEXEL);
        line(c, 'rgba(255,246,222,0.06)', pW, pN, TEXEL);
        if ((tx + ty) % 2 === 0) {
          for (let u = 0.25; u <= 0.75; u += 0.25) {
            for (let v = 0.25; v <= 0.75; v += 0.25) {
              const [dx, dy] = tileArt(tx + u, ty + v);
              c.fillStyle = '#2b313e';
              c.fillRect(dx - 0.5, dy - 0.5, 1, 1);
            }
          }
        }
      }
    }
    c.restore();

    // 6. Floor ambient occlusion along North-East & North-West wall seams
    poly(c, 'rgba(10,6,16,0.24)', [
      fN,
      fE,
      tileArt(COLS, WALL_ROWS + 0.45),
      tileArt(0.45, WALL_ROWS + 0.45),
      tileArt(0.45, ROWS),
      fW,
    ]);

    // 7. 3D Isometric Back Walls (North-West left wall + North-East back wall)
    const wallBandsW = ['#363948', '#313442', '#2c2f3c', '#272a36'];
    const wallBandsE = ['#464a5b', '#404453', '#393d4c', '#323644'];
    const bandH = WALL_H / wallBandsW.length;
    wallBandsW.forEach((col, i) => {
      const yTop = WALL_H - i * bandH;
      const yBot = WALL_H - (i + 1) * bandH;
      poly(c, col, [
        [fW[0], fW[1] - yTop],
        [fN[0], fN[1] - yTop],
        [fN[0], fN[1] - yBot],
        [fW[0], fW[1] - yBot],
      ]);
    });
    wallBandsE.forEach((col, i) => {
      const yTop = WALL_H - i * bandH;
      const yBot = WALL_H - (i + 1) * bandH;
      poly(c, col, [
        [fN[0], fN[1] - yTop],
        [fE[0], fE[1] - yTop],
        [fE[0], fE[1] - yBot],
        [fN[0], fN[1] - yBot],
      ]);
    });

    // Architectural panel seams
    for (let ty = WALL_ROWS; ty <= ROWS; ty += 2) {
      const p = tileArt(0, ty);
      line(c, 'rgba(20,16,28,0.40)', [p[0], p[1] - WALL_H + 4], [p[0], p[1] - 4], TEXEL);
    }
    for (let tx = 0; tx <= COLS; tx += 2) {
      const p = tileArt(tx, WALL_ROWS);
      line(c, 'rgba(20,16,28,0.35)', [p[0], p[1] - WALL_H + 4], [p[0], p[1] - 4], TEXEL);
    }

    // Baseboards
    poly(c, '#20222d', [
      [fW[0], fW[1] - 5],
      [fN[0], fN[1] - 5],
      fN,
      fW,
    ]);
    poly(c, '#292c38', [
      [fN[0], fN[1] - 5],
      [fE[0], fE[1] - 5],
      fE,
      fN,
    ]);
    line(c, '#50566b', [fW[0], fW[1] - 5], [fN[0], fN[1] - 5], TEXEL);
    line(c, '#5f6680', [fN[0], fN[1] - 5], [fE[0], fE[1] - 5], TEXEL);

    // 3D top wall caps (4 art px thick architectural wall parapet)
    const capT = 5;
    poly(c, '#565c72', [
      [fW[0] - capT, fW[1] - WALL_H - 2],
      [fN[0], fN[1] - WALL_H - capT],
      [fE[0] + capT, fE[1] - WALL_H - 2],
      [fE[0], fE[1] - WALL_H],
      [fN[0], fN[1] - WALL_H],
      [fW[0], fW[1] - WALL_H],
    ]);
    strokePoly(
      c,
      OL,
      [
        [fW[0] - capT, fW[1] - WALL_H - 2],
        [fN[0], fN[1] - WALL_H - capT],
        [fE[0] + capT, fE[1] - WALL_H - 2],
        [fE[0], fE[1] - WALL_H],
        [fN[0], fN[1] - WALL_H],
        [fW[0], fW[1] - WALL_H],
      ],
      TEXEL,
    );
    // Corner vertical edge line
    line(c, '#21232e', [fN[0], fN[1] - WALL_H], fN, 1);

    // 8. 3 Isometric panoramic windows along North-East wall
    for (const [tx0, tx1] of [[2, 19], [21, 39], [41, 58]] as const) {
      isoWindow(c, tx0, tx1, night, rnd);
    }

    // 9. Isometric wall clock dial at tx = 20 on North-East wall (hands drawn at runtime)
    const clkBase = tileArt(20, WALL_ROWS);
    const clkX = clkBase[0];
    const clkY = clkBase[1] - 46;
    c.save();
    c.translate(clkX, clkY);
    c.transform(1, 0.5, 0, 1, 0, 0); // shear onto North-East wall slope
    c.fillStyle = OL;
    c.fillRect(-7, -7, 14, 14);
    c.fillStyle = '#f2ede0';
    c.fillRect(-5.5, -5.5, 11, 11);
    c.fillStyle = OL;
    c.fillRect(-0.5, -5, 1, 1.5);
    c.fillRect(-0.5, 3.5, 1, 1.5);
    c.fillRect(-5, -0.5, 1.5, 1);
    c.fillRect(3.5, -0.5, 1.5, 1);
    c.restore();

    // 10. Subtle window sill bounce on the floor
    const sillTint = night ? 'rgba(120,150,255,0.08)' : 'rgba(255,244,208,0.12)';
    for (const [tx0, tx1] of [[2, 19], [21, 39], [41, 58]] as const) {
      poly(c, sillTint, [
        tileArt(tx0 + 0.5, WALL_ROWS + 0.2),
        tileArt(tx1 - 0.5, WALL_ROWS + 0.2),
        tileArt(tx1 - 0.5, WALL_ROWS + 2.2),
        tileArt(tx0 + 0.5, WALL_ROWS + 2.2),
      ]);
    }
  });
}

function makeIsoLamp(kind: LampType, lit: boolean): IsoSprite {
  if (kind === 'floorLamp') {
    return makeIsoSprite(30, 68, 14, 60, (c, ox, oy) => {
      isoShadow(c, ox, oy, 0.85, 0.85, 0.25);
      // Heavy bronze base + tall slender brushed-brass stem + warm drum shade
      isoBoxAnchored(c, ox, oy, 0.72, 0.72, 3, '#5e5043', '#3a322d', '#4b4037');
      c.fillStyle = OL;
      c.fillRect(ox - 1.25, oy - 38, 2.5, 35);
      c.fillStyle = lit ? '#b89254' : '#656c82';
      c.fillRect(ox - 0.6, oy - 38, 1.2, 35);
      const top = lit ? '#fff6cc' : '#e6e0d4';
      const left = lit ? '#f2c464' : '#c6bfb0';
      const right = lit ? '#fcde88' : '#dad3c5';
      isoBoxAnchored(c, ox, oy, 0.9, 0.9, 11, top, left, right, true, 0, 0, 37);
    });
  }
  if (kind === 'deskLamp') {
    // Elevated onto the workstation surface (DESK_TOP_H = 14.5), compact corner task lamp
    return makeIsoSprite(24, 46, 12, 40, (c, ox, oy) => {
      isoBoxAnchored(c, ox, oy, 0.34, 0.34, 1.3, '#596178', '#363b4b', '#464d61', true, 0, 0, DESK_TOP_H);
      const baseTopY = oy - DESK_TOP_H - 1.5;
      c.fillStyle = OL;
      c.fillRect(ox - 0.3, baseTopY - 8.8, 1.5, 8.8);
      c.fillStyle = lit ? '#b89254' : '#858ca3';
      c.fillRect(ox + 0.1, baseTopY - 8.6, 0.7, 8.4);
      isoBoxAnchored(
        c,
        ox,
        oy,
        0.42,
        0.34,
        3.0,
        lit ? '#fff2b2' : '#7c849c',
        lit ? '#ebb852' : '#4a5064',
        lit ? '#fad475' : '#5e667e',
        true,
        -0.10,
        0.04,
        DESK_TOP_H + 8.3,
      );
    });
  }
  // wallSconce (sleek architectural sconce mounted flush along -ty wall)
  return makeIsoSprite(24, 34, 12, 26, (c, ox, oy) => {
    isoBoxAnchored(c, ox, oy, 0.42, 0.28, 7, '#5e667e', '#3a3f50', '#4b5268', true, 0, 0, 1);
    isoBoxAnchored(
      c,
      ox,
      oy,
      0.62,
      0.42,
      9,
      lit ? '#fff7cc' : '#e4e8f0',
      lit ? '#f4c264' : '#aeb5c4',
      lit ? '#ffe08e' : '#cbd1dc',
      true,
      0,
      0.08,
      7,
    );
  });
}

function drawIsoPot(
  c: Ctx,
  ox: number,
  oy: number,
  topR: number,
  botR: number,
  h: number,
  bodyCol: string,
  shadeCol: string,
  rimCol: string,
  lowDish = false,
) {
  const topY = oy - h;
  const ryTop = topR * 0.48;
  const ryBot = botR * 0.46;

  // Tapered pot body
  c.fillStyle = bodyCol;
  c.beginPath();
  c.moveTo(ox - topR, topY);
  c.lineTo(ox + topR, topY);
  c.lineTo(ox + botR, oy - ryBot * 0.2);
  c.ellipse(ox, oy - ryBot * 0.2, botR, ryBot, 0, 0, Math.PI);
  c.closePath();
  c.fill();

  // Right-side cylindrical shading
  c.fillStyle = shadeCol;
  c.beginPath();
  c.moveTo(ox + topR * 0.1, topY);
  c.lineTo(ox + topR, topY);
  c.lineTo(ox + botR, oy - ryBot * 0.2);
  c.ellipse(ox, oy - ryBot * 0.2, botR, ryBot, 0, 0, Math.PI * 0.48);
  c.lineTo(ox + topR * 0.1, topY);
  c.closePath();
  c.fill();

  // Pot outline
  c.strokeStyle = OL;
  c.lineWidth = TEXEL;
  c.beginPath();
  c.moveTo(ox - topR, topY);
  c.lineTo(ox + botR * -1, oy - ryBot * 0.2);
  c.ellipse(ox, oy - ryBot * 0.2, botR, ryBot, 0, Math.PI, 0, true);
  c.lineTo(ox + topR, topY);
  c.stroke();

  // Rim collar + dark rich soil ellipse
  c.fillStyle = rimCol;
  c.beginPath();
  c.ellipse(ox, topY, topR + (lowDish ? 0.5 : 0.9), ryTop + 0.5, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = OL;
  c.stroke();

  c.fillStyle = '#3b291e';
  c.beginPath();
  c.ellipse(ox, topY, Math.max(2, topR - 1.2), Math.max(1.2, ryTop - 0.7), 0, 0, Math.PI * 2);
  c.fill();
}

function drawIsoLeaf(
  c: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  fill: string,
  highlight: string,
  vein?: string,
) {
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, -ry);
  c.quadraticCurveTo(rx, -ry * 0.15, 0, ry);
  c.quadraticCurveTo(-rx, -ry * 0.15, 0, -ry);
  c.closePath();
  c.fill();
  c.strokeStyle = OL;
  c.lineWidth = TEXEL;
  c.stroke();

  // Sunlit half-blade + center rib
  c.fillStyle = highlight;
  c.beginPath();
  c.moveTo(0, -ry * 0.85);
  c.quadraticCurveTo(-rx * 0.65, -ry * 0.1, 0, ry * 0.75);
  c.closePath();
  c.fill();

  if (vein) {
    c.strokeStyle = vein;
    c.lineWidth = 0.55;
    c.beginPath();
    c.moveTo(0, ry * 0.75);
    c.lineTo(0, -ry * 0.7);
    c.stroke();
  }
  c.restore();
}

function makeIsoPlant(kind: ConcretePlantStyle): IsoSprite {
  return makeIsoSprite(42, 66, 21, 56, (c, ox, oy) => {
    isoShadow(c, ox, oy, 1.0, 1.0, 0.24);
    const by = oy - 1.5;

    if (kind === 'cactus') {
      // Painted terracotta pot with cream chevron stripe
      drawIsoPot(c, ox, by, 6.2, 4.4, 9.0, '#c7683e', '#934625', '#dc7d52');
      c.fillStyle = '#e8decb';
      c.fillRect(ox - 4.8, by - 5.2, 9.6, 1.6);
      c.fillStyle = '#3b627a';
      c.fillRect(ox - 2.6, by - 4.9, 1.4, 1.0);
      c.fillRect(ox + 1.2, by - 4.9, 1.4, 1.0);

      // Rounded-ribbed desert saguaro trunk + curved upward elbows
      const drawArm = (ax: number, ay: number, dir: number, h: number) => {
        c.strokeStyle = OL;
        c.lineWidth = 4.6;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(ax, ay);
        c.lineTo(ax + dir * 4.5, ay - 0.5);
        c.lineTo(ax + dir * 4.5, ay - h);
        c.stroke();
        c.strokeStyle = '#358f68';
        c.lineWidth = 3.2;
        c.stroke();
        c.strokeStyle = '#6ad19e';
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(ax + dir * 4.0 - 0.5, ay - 1.2);
        c.lineTo(ax + dir * 4.0 - 0.5, ay - h + 0.5);
        c.stroke();
      };
      drawArm(ox - 1.5, by - 16.5, -1, 7.5);
      drawArm(ox + 1.5, by - 14.5, 1, 6.5);

      // Main cylindrical cactus trunk
      c.strokeStyle = OL;
      c.lineWidth = 6.8;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(ox, by - 9.0);
      c.lineTo(ox, by - 27.5);
      c.stroke();
      c.strokeStyle = '#2d7d5a';
      c.lineWidth = 5.4;
      c.stroke();
      c.strokeStyle = '#4eb382';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(ox - 0.9, by - 9.5);
      c.lineTo(ox - 0.9, by - 27.5);
      c.stroke();
      // Spine pips + golden flower crown
      c.fillStyle = '#dff7e8';
      for (const [sx, sy] of [[-1.6, -24], [1.4, -21], [-1.5, -16], [1.2, -13]]) {
        c.fillRect(ox + sx, by + sy, 0.9, 0.9);
      }
      c.fillStyle = '#f2be38';
      c.beginPath();
      c.arc(ox, by - 30.8, 2.1, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = OL;
      c.lineWidth = TEXEL;
      c.stroke();
      c.fillStyle = '#fff199';
      c.fillRect(ox - 0.7, by - 31.5, 1.2, 1.2);
      return;
    }

    if (kind === 'bonsai') {
      // Shallow glazed slate-blue bonsai tray + mossy mound
      drawIsoPot(c, ox, by, 8.2, 7.0, 5.2, '#3c5b78', '#273c52', '#5e85aa', true);
      c.fillStyle = '#4c8044';
      c.beginPath();
      c.ellipse(ox, by - 5.3, 5.6, 1.8, 0, 0, Math.PI * 2);
      c.fill();

      // Gnarled S-curved woody trunk & boughs
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = OL;
      c.lineWidth = 4.2;
      c.beginPath();
      c.moveTo(ox - 0.5, by - 5.2);
      c.quadraticCurveTo(ox + 3.2, by - 10.5, ox - 1.5, by - 15.5);
      c.quadraticCurveTo(ox - 3.6, by - 19.0, ox + 1.0, by - 23.0);
      c.stroke();
      c.strokeStyle = '#5c3c27';
      c.lineWidth = 2.8;
      c.stroke();

      c.strokeStyle = OL;
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(ox + 0.5, by - 13.5);
      c.lineTo(ox + 6.5, by - 16.5);
      c.moveTo(ox - 1.8, by - 18.0);
      c.lineTo(ox - 7.0, by - 19.5);
      c.stroke();
      c.strokeStyle = '#734c33';
      c.lineWidth = 1.4;
      c.stroke();

      // Layered organic cloud-foliage pads + blossoms
      const drawPad = (px: number, py: number, rx: number, ry: number) => {
        for (const [dx, dy, s, col] of [
          [-rx * 0.45, 0.5, 0.78, '#26693c'],
          [rx * 0.45, 0.5, 0.78, '#26693c'],
          [0, 0, 1.0, '#368d52'],
        ] as const) {
          c.fillStyle = col;
          c.beginPath();
          c.ellipse(px + dx, py + dy, rx * s, ry * s, 0, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = OL;
          c.lineWidth = TEXEL;
          c.stroke();
        }
        c.fillStyle = '#62bd76';
        c.beginPath();
        c.ellipse(px - rx * 0.15, py - ry * 0.25, rx * 0.72, ry * 0.55, 0, 0, Math.PI * 2);
        c.fill();
      };
      drawPad(ox - 7.5, by - 20.5, 5.2, 3.0);
      drawPad(ox + 7.2, by - 17.5, 5.0, 2.8);
      drawPad(ox + 0.8, by - 25.0, 6.4, 3.4);

      c.fillStyle = '#f5a8c4';
      for (const [bx, byOff] of [[-8.5, -21], [6.5, -18], [-1.0, -26], [3.0, -24.5]]) {
        c.fillRect(ox + bx, by + byOff, 1.4, 1.2);
      }
      return;
    }

    if (kind === 'palm') {
      // Woven seagrass/rattan basket planter
      drawIsoPot(c, ox, by, 6.2, 4.6, 9.5, '#ba8852', '#8a5f32', '#d4a670');
      c.strokeStyle = 'rgba(92,58,24,0.45)';
      c.lineWidth = 0.7;
      for (const wy of [-3.2, -5.8]) {
        c.beginPath();
        c.moveTo(ox - 4.8, by + wy);
        c.lineTo(ox + 4.8, by + wy);
        c.stroke();
      }
      // Slender arching palm stems + umbrella spray of tapered palm fronds
      c.strokeStyle = '#2d6e3e';
      c.lineWidth = 1.1;
      for (const [tx, ty] of [[-2.5, -16], [0, -18], [2.5, -15.5]]) {
        c.beginPath();
        c.moveTo(ox + tx * 0.3, by - 9.2);
        c.quadraticCurveTo(ox + tx * 0.7, by - 13, ox + tx, by + ty);
        c.stroke();
      }
      const fronds: [number, number, number, number, number, string, string][] = [
        [-7.5, -17.5, 2.5, 7.2, -1.05, '#2b733e', '#49a85d'],
        [7.5, -17.0, 2.5, 7.2, 1.05, '#2b733e', '#49a85d'],
        [-5.8, -22.5, 2.6, 7.8, -0.68, '#368d4b', '#62c473'],
        [5.8, -22.0, 2.6, 7.8, 0.68, '#368d4b', '#62c473'],
        [-2.6, -26.0, 2.5, 7.4, -0.32, '#43a458', '#78db86'],
        [2.6, -25.8, 2.5, 7.4, 0.32, '#43a458', '#78db86'],
        [0, -27.2, 2.4, 7.0, 0.0, '#4eb564', '#92ee9c'],
        [0, -19.5, 2.6, 6.2, 0.08, '#308044', '#56b569'],
      ];
      for (const [fx, fy, rx, ry, ang, fCol, hCol] of fronds) {
        drawIsoLeaf(c, ox + fx, by + fy, rx, ry, ang, fCol, hCol, '#9df5a5');
      }
      return;
    }

    if (kind === 'monstera') {
      // Walnut wood stand legs + matte ivory Nordic ceramic cylinder
      c.strokeStyle = OL;
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(ox - 4.2, by - 3.5);
      c.lineTo(ox - 5.0, by + 0.5);
      c.moveTo(ox + 4.2, by - 3.5);
      c.lineTo(ox + 5.0, by + 0.5);
      c.stroke();
      c.strokeStyle = '#6e472b';
      c.lineWidth = 1.0;
      c.stroke();

      drawIsoPot(c, ox, by - 2.0, 6.0, 5.4, 8.8, '#dcd6ca', '#b4ada0', '#f0ece3');

      // Arching petioles + large split-leaf Monstera blades
      c.strokeStyle = '#24663c';
      c.lineWidth = 1.2;
      for (const [px, py] of [[-5.5, -16], [5.5, -15.5], [-1.5, -24], [2.5, -22]]) {
        c.beginPath();
        c.moveTo(ox, by - 10.5);
        c.quadraticCurveTo(ox + px * 0.4, by - 14.5, ox + px, by + py);
        c.stroke();
      }
      const mLeaves: [number, number, number, number, number, string, string][] = [
        [-6.0, -16.8, 4.2, 5.6, -0.78, '#287544', '#429e5f'],
        [6.2, -16.5, 4.2, 5.6, 0.78, '#287544', '#429e5f'],
        [-2.0, -24.5, 4.6, 6.2, -0.25, '#338c52', '#52b871'],
        [3.4, -22.5, 4.3, 5.8, 0.42, '#3b9b5c', '#63c981'],
        [0.4, -17.5, 4.0, 5.2, 0.05, '#2e804b', '#4cb06b'],
      ];
      for (const [lx, ly, rx, ry, ang, fCol, hCol] of mLeaves) {
        drawIsoLeaf(c, ox + lx, by + ly, rx, ry, ang, fCol, hCol, '#9cf0b1');
      }
      // Characteristic monstera fenestration notches
      c.fillStyle = '#194529';
      c.fillRect(ox - 8.2, by - 17.5, 1.8, 0.9);
      c.fillRect(ox + 6.5, by - 17.2, 1.8, 0.9);
      c.fillRect(ox - 4.0, by - 25.0, 1.8, 0.9);
      c.fillRect(ox + 4.8, by - 23.0, 1.6, 0.9);
      return;
    }

    // Classic indoor Fiddle-Leaf / Ficus in warm terracotta pot
    drawIsoPot(c, ox, by, 6.4, 4.5, 9.2, '#b86848', '#87462d', '#d6815d');
    // Branching woody trunk + 3 stems
    c.strokeStyle = OL;
    c.lineWidth = 3.0;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(ox, by - 9.0);
    c.lineTo(ox, by - 18.0);
    c.moveTo(ox, by - 15.0);
    c.lineTo(ox - 4.5, by - 20.5);
    c.moveTo(ox, by - 16.0);
    c.lineTo(ox + 4.5, by - 20.0);
    c.stroke();
    c.strokeStyle = '#6b452d';
    c.lineWidth = 1.8;
    c.stroke();

    // Lush layered sculptural oval leaves (back-to-front)
    const fLeaves: [number, number, number, number, number, string, string][] = [
      [-5.8, -19.2, 3.8, 5.2, -0.85, '#27693a', '#3c8f4f'],
      [5.8, -19.0, 3.8, 5.2, 0.85, '#27693a', '#3c8f4f'],
      [-4.2, -24.5, 3.8, 5.4, -0.45, '#318046', '#4ba85e'],
      [4.2, -24.2, 3.8, 5.4, 0.45, '#318046', '#4ba85e'],
      [0, -27.5, 4.0, 5.8, 0.0, '#3e9954', '#63c474'],
      [-2.2, -19.5, 3.4, 4.8, -0.30, '#398f4e', '#57b869'],
      [2.2, -19.8, 3.4, 4.8, 0.30, '#398f4e', '#57b869'],
    ];
    for (const [lx, ly, rx, ry, ang, fCol, hCol] of fLeaves) {
      drawIsoLeaf(c, ox + lx, by + ly, rx, ry, ang, fCol, hCol, '#8de698');
    }
  });
}

function makeIsoMonitor(mode: 'off' | 'on' | 'moving' | 'waiting', frame = 0): IsoSprite {
  // Elevated onto the rear band of the workstation surface (DESK_TOP_H = 14.5)
  // Proportioned as a crisp 16:10 widescreen office monitor (~40% of desk width, upright screen)
  return makeIsoSprite(38, 70, 19, 60, (c, ox, oy) => {
    const zBase = DESK_TOP_H;
    // Sleek low-profile slate stand base + slim vertical neck + proportional 16:10 widescreen bezel
    isoBoxAnchored(c, ox, oy, 0.56, 0.30, 1.2, '#555b6e', '#2e323f', '#404556', true, 0, 0, zBase);
    c.fillStyle = OL;
    c.fillRect(ox - 1.1, oy - zBase - 5.4, 2.2, 4.8);
    c.fillStyle = '#484f63';
    c.fillRect(ox - 0.5, oy - zBase - 5.2, 1.0, 4.4);

    const w = 1.54;
    const d = 0.16;
    const h = 15.0;
    const [nx, ny] = isoOff(-w / 2, -0.16, zBase + 4.4);
    isoBox(c, ox + nx, oy + ny, w, d, h, '#3a3f4f', '#212531', '#2d3240', true);

    const inset = 0.09;
    const [ix0, iy0] = isoOff(inset, d + 0.01, 0);
    const [ix1, iy1] = isoOff(w - inset, d + 0.01, 0);
    const pTL: Pt = [ox + nx + ix0, oy + ny + iy0 - h + 1.2];
    const pTR: Pt = [ox + nx + ix1, oy + ny + iy1 - h + 1.2];
    const pBR: Pt = [ox + nx + ix1, oy + ny + iy1 - 1.8];
    const pBL: Pt = [ox + nx + ix0, oy + ny + iy0 - 1.8];

    const scr = (u: number, v: number): Pt => [
      pTL[0] + (pTR[0] - pTL[0]) * u,
      pTL[1] + (pTR[1] - pTL[1]) * u + (pBL[1] - pTL[1]) * v,
    ];

    const screenCol =
      mode === 'off' ? '#121620' : mode === 'waiting' ? '#6f7887' : '#0f172a';
    poly(c, screenCol, [pTL, pTR, pBR, pBL]);

    if (mode === 'off') {
      line(c, 'rgba(148,163,184,0.14)', scr(0.16, 0.24), scr(0.46, 0.10), 0.8);
    } else if (mode === 'waiting') {
      const mx = (pTL[0] + pTR[0]) * 0.5;
      const my = (pTL[1] + pBL[1]) * 0.5;
      c.fillStyle = '#e2e8f0';
      c.fillRect(mx - 2.0, my - 2.4, 1.5, 4.8);
      c.fillRect(mx + 0.5, my - 2.4, 1.5, 4.8);
    } else {
      // Realistic dark-mode IDE workspace: explorer sidebar, tab strip, subtle status bar, crisp code lines
      poly(c, '#162032', [scr(0, 0), scr(0.22, 0), scr(0.22, 0.90), scr(0, 0.90)]);
      poly(c, '#1e293b', [scr(0.22, 0), scr(1, 0), scr(1, 0.12), scr(0.22, 0.12)]);
      poly(c, '#334155', [scr(0.23, 0), scr(0.52, 0), scr(0.52, 0.12), scr(0.23, 0.12)]);
      poly(c, '#0369a1', [scr(0, 0.90), scr(1, 0.90), scr(1, 1), scr(0, 1)]);

      for (let sIdx = 0; sIdx < 4; sIdx++) {
        const sv = 0.20 + sIdx * 0.15;
        line(c, sIdx === 1 ? '#38bdf8' : '#64748b', scr(0.05, sv), scr(0.17, sv), 0.65);
      }

      const snippets: [number, number, string][] = [
        [0.27, 0.64, '#38bdf8'],
        [0.32, 0.86, '#4ade80'],
        [0.32, 0.72, '#e2e8f0'],
        [0.37, 0.88, '#fbbf24'],
        [0.32, 0.66, '#94a3b8'],
        [0.27, 0.54, '#c084fc'],
      ];
      for (let row = 0; row < 6; row++) {
        const spec = snippets[(row + (mode === 'moving' ? frame : 0)) % snippets.length];
        const v = 0.21 + row * 0.11;
        const endU = mode === 'moving' && row === 5 ? 0.42 + (frame % 3) * 0.14 : spec[1];
        line(c, spec[2], scr(spec[0], v), scr(Math.min(0.93, endU), v), 0.65);
        if (mode === 'moving' && row === 5 && frame % 2 === 0) {
          const cur = scr(Math.min(0.95, endU + 0.03), v);
          c.fillStyle = '#f8fafc';
          c.fillRect(cur[0], cur[1] - 0.5, 1.0, 1.0);
        }
      }
      const led = scr(0.90, 1.07);
      c.fillStyle = '#4ade80';
      c.fillRect(led[0], led[1], 1.0, 0.9);
    }
  });
}

function makeIsoPartitionV(tiles: number): IsoSprite {
  const w = Math.ceil(tiles * A_HW) + 12;
  const h = Math.ceil(tiles * A_HH + GLASS_H) + 12;
  const ox = 6;
  const oy = h - 6;
  return makeIsoSprite(w, h, ox, oy, (c, ax, ay) => {
    const [x0, y0] = isoOff(0, -tiles, 0);
    const [x1, y1] = isoOff(0, 0, 0);
    const pTR: Pt = [ax + x0, ay + y0 - GLASS_H];
    const pTL: Pt = [ax + x1, ay + y1 - GLASS_H];
    const pBL: Pt = [ax + x1, ay + y1];
    const pBR: Pt = [ax + x0, ay + y0];
    poly(c, 'rgba(10,8,20,0.18)', [pBL, pBR, [pBR[0] + 2, pBR[1] + 2], [pBL[0] + 2, pBL[1] + 2]]);
    poly(c, 'rgba(150,214,224,0.34)', [pTR, pTL, pBL, pBR]);
    line(c, 'rgba(226,252,255,0.42)', [pTR[0] - 1.5, pTR[1] + 10], [pTL[0] + 1.5, pTL[1] + 22], 1.2);
    line(c, 'rgba(52,55,70,0.92)', pBR, pBL, 1.8);
    line(c, 'rgba(122,132,151,0.92)', pTR, pTL, 2.2);
    line(c, 'rgba(52,55,70,0.92)', pTR, pBR, 1);
    line(c, 'rgba(52,55,70,0.92)', pTL, pBL, 1);
  });
}

function makeIsoPartitionCorner(withBackBridge: boolean): IsoSprite {
  const w = withBackBridge ? 22 : 12;
  const h = GLASS_H + 18;
  const ox = 6;
  const oy = h - 6;
  return makeIsoSprite(w, h, ox, oy, (c, ax, ay) => {
    if (withBackBridge) {
      const [x0, y0] = isoOff(0, -0.75, 0);
      const [x1, y1] = isoOff(0, 0, 0);
      const pTR: Pt = [ax + x0, ay + y0 - GLASS_H];
      const pTL: Pt = [ax + x1, ay + y1 - GLASS_H];
      const pBL: Pt = [ax + x1, ay + y1];
      const pBR: Pt = [ax + x0, ay + y0];
      poly(c, 'rgba(150,214,224,0.34)', [pTR, pTL, pBL, pBR]);
      line(c, 'rgba(52,55,70,0.92)', pBR, pBL, 1.8);
      line(c, 'rgba(122,132,151,0.92)', pTR, pTL, 2.2);
      line(c, 'rgba(52,55,70,0.92)', pTR, pBR, 1);
    }
    // Corner aluminum stanchion column
    c.fillStyle = '#343746';
    c.fillRect(ax - 1.8, ay - GLASS_H - 1, 3.6, GLASS_H + 1);
    c.fillStyle = '#7a8497';
    c.fillRect(ax - 1, ay - GLASS_H - 1, 1.6, GLASS_H + 1);
  });
}

function makeIsoFurniture(
  plant: IsoSprite,
  lamps: Record<LampType, IsoSprite>,
): Record<FurnitureType, IsoSprite> {
  const rnd = rng(21);
  return {
    desk: makeIsoSprite(70, 56, 28, 40, (c, ox, oy) => {
      isoShadow(c, ox, oy, 3.8, 1.08, 0.24);
      // Slim architectural left steel leg + recessed modesty panel + right 3-drawer oak pedestal
      isoBoxAnchored(c, ox, oy, 2.35, 0.14, 7.5, '#594230', '#3d2c1f', '#4b3727', true, -0.45, -0.96, 4.5);
      isoBoxAnchored(c, ox, oy, 0.22, 0.96, 12.0, '#4e5569', '#2f3442', '#3e4456', true, -1.72, -0.14, 0);
      isoBoxAnchored(c, ox, oy, 0.98, 0.96, 12.0, '#7a4f30', '#54341e', '#664026', true, 1.32, -0.14, 0);
      // Crisp drawer fronts + brushed steel pulls on pedestal
      const [rx, ry] = isoOff(1.32 - 0.49, -1.10, 0);
      const px = ox + rx;
      const py = oy + ry;
      for (const dz of [3.5, 7.5]) {
        const d0: Pt = [px + isoOff(0.12, 0.96, 0)[0], py + isoOff(0.12, 0.96, 0)[1] - dz];
        const d1: Pt = [px + isoOff(0.86, 0.96, 0)[0], py + isoOff(0.86, 0.96, 0)[1] - dz];
        line(c, '#3a2415', d0, d1, 1);
      }
      for (const hz of [1.9, 5.6, 9.6]) {
        const h0: Pt = [px + isoOff(0.36, 0.97, 0)[0], py + isoOff(0.36, 0.97, 0)[1] - hz];
        const h1: Pt = [px + isoOff(0.62, 0.97, 0)[0], py + isoOff(0.62, 0.97, 0)[1] - hz];
        line(c, '#b7becb', h0, h1, 1);
      }
      // Chamfered warm oak desktop (z = 12.0 .. DESK_TOP_H = 14.5) + dark desk mat + mechanical keyboard & mouse
      isoBoxAnchored(c, ox, oy, 3.8, 1.08, 2.5, '#ba8455', '#7a4f30', '#96633d', true, 0, -0.10, 12.0);
      isoBoxAnchored(c, ox, oy, 1.72, 0.52, 0.25, '#282d3a', '#1b1f29', '#222633', false, 0.02, -0.15, DESK_TOP_H);
      // 65% mechanical keyboard: slate aluminum chassis + light silver-ivory keycap deck + key-row detail
      isoBoxAnchored(c, ox, oy, 1.08, 0.36, 0.65, '#4c5368', '#252936', '#363b4d', true, -0.10, -0.21, DESK_TOP_H + 0.25);
      isoBoxAnchored(c, ox, oy, 0.94, 0.25, 0.20, '#e3e8f0', '#9ea6b8', '#c2cad9', false, -0.10, -0.22, DESK_TOP_H + 0.90);
      for (const rOff of [-0.30, -0.24]) {
        const [k0x, k0y] = isoOff(-0.52, rOff, DESK_TOP_H + 1.12);
        const [k1x, k1y] = isoOff(0.32, rOff, DESK_TOP_H + 1.12);
        line(c, '#4b5366', [ox + k0x, oy + k0y], [ox + k1x, oy + k1y], 0.7);
      }
      const [ex, ey] = isoOff(-0.50, -0.34, DESK_TOP_H + 1.12);
      c.fillStyle = '#38bdf8';
      c.fillRect(ox + ex - 0.5, oy + ey - 0.4, 1.3, 0.9);
      // Matching wireless mouse beside keyboard
      isoBoxAnchored(c, ox, oy, 0.24, 0.30, 0.55, '#c8d0de', '#555d70', '#8790a3', false, 0.62, -0.21, DESK_TOP_H + 0.25);
      // Ceramic mug on left corner
      isoBoxAnchored(c, ox, oy, 0.46, 0.42, 0.5, '#eae3d3', '#b5ad9e', '#cfc7b6', false, -1.25, -0.28, DESK_TOP_H);
    }),

    chairUp: makeIsoSprite(60, 74, 28, 56, (c, ox, oy) => {
      const [fx, fy] = isoOff(0, 0.08, 0);
      const bx = ox + fx;
      const by = oy + fy;
      isoShadow(c, bx, by, 1.24, 0.88, 0.22);
      // 5-star radial wheelbase with floor casters + chrome gas lift cylinder
      const hub: Pt = [bx, by - 2.4];
      for (const ang of [-2.4, -1.0, 0.2, 1.5, 2.8]) {
        const [lx, ly] = isoOff(Math.cos(ang) * 0.48, Math.sin(ang) * 0.44 - 0.18, 0);
        const tip: Pt = [bx + lx, by + ly];
        line(c, OL, hub, tip, 2.2);
        line(c, '#494f63', hub, tip, 1.2);
        c.fillStyle = '#1e212b';
        c.fillRect(tip[0] - 0.9, tip[1] - 0.6, 1.8, 1.4);
      }
      c.fillStyle = OL;
      c.fillRect(bx - 1.3, by - 8.6, 2.6, 6.4);
      c.fillStyle = '#626980';
      c.fillRect(bx - 0.65, by - 8.4, 1.2, 6.0);
      // Generous waterfall ergonomic seat cushion (z = 7.2..10.4)
      isoBoxAnchored(c, bx, by, 1.32, 0.78, 3.2, '#4f5782', '#333959', '#3f466b', true, 0.0, -0.02, 7.2);
      // Contoured T-armrests flanking seat
      isoBoxAnchored(c, bx, by, 0.14, 0.16, 3.6, '#383e5e', '#232638', '#2c3147', true, -0.70, -0.04, 9.8);
      isoBoxAnchored(c, bx, by, 0.18, 0.60, 1.5, '#434a70', '#25283a', '#323752', true, -0.70, -0.02, 13.4);
      isoBoxAnchored(c, bx, by, 0.14, 0.16, 3.6, '#383e5e', '#232638', '#2c3147', true, 0.70, -0.04, 9.8);
      isoBoxAnchored(c, bx, by, 0.18, 0.60, 1.5, '#434a70', '#25283a', '#323752', true, 0.70, -0.02, 13.4);
      // Sculpted ergonomic backrest shell (z = 7.8..21.4) + slim low collar rest (z = 21.4..23.0)
      // Occludes torso, shoulders, and neck 100% while leaving the full upper head cleanly visible above
      isoBoxAnchored(c, bx, by, 1.50, 0.20, 13.6, '#5c6596', '#3a4066', '#4a527d', true, 0.0, 0.16, 7.8);
      isoBoxAnchored(c, bx, by, 0.96, 0.16, 1.6, '#646ea3', '#404770', '#505987', true, 0.0, 0.16, 21.4);
      // Rear ergonomic spine frame & lumbar tension pad
      isoBoxAnchored(c, bx, by, 0.34, 0.10, 12.2, '#343954', '#222536', '#2a2e45', false, 0.0, 0.24, 8.2);
      isoBoxAnchored(c, bx, by, 0.88, 0.08, 4.4, '#49517a', '#2e3352', '#3a4066', false, 0.0, 0.24, 11.8);
    }),

    chairDown: makeIsoSprite(52, 66, 24, 50, (c, ox, oy) => {
      const [fx, fy] = isoOff(0, -0.18, 0);
      const bx = ox + fx;
      const by = oy + fy;
      isoShadow(c, bx, by, 1.22, 0.86, 0.22);
      const hub: Pt = [bx, by - 2.2];
      for (const ang of [-2.4, -1.0, 0.2, 1.5, 2.8]) {
        const [lx, ly] = isoOff(Math.cos(ang) * 0.46, Math.sin(ang) * 0.42 - 0.22, 0);
        const tip: Pt = [bx + lx, by + ly];
        line(c, OL, hub, tip, 2.0);
        line(c, '#494f63', hub, tip, 1.1);
        c.fillStyle = '#1e212b';
        c.fillRect(tip[0] - 0.8, tip[1] - 0.5, 1.6, 1.3);
      }
      c.fillStyle = OL;
      c.fillRect(bx - 1.2, by - 8.2, 2.4, 6.2);
      c.fillStyle = '#5c6378';
      c.fillRect(bx - 0.6, by - 8.0, 1.0, 5.8);
      // Contoured ergonomic backrest behind rear (-ty) + lumbar pad
      isoBoxAnchored(c, bx, by, 1.38, 0.18, 13.5, '#5c6596', '#3a4066', '#4a527d', true, 0.0, -0.56, 8.0);
      isoBoxAnchored(c, bx, by, 1.04, 0.10, 5.0, '#6871a6', '#434a73', '#525b8a', false, 0.0, -0.48, 11.8);
      // Contoured waterfall seat cushion in front (+ty) + T-armrests
      isoBoxAnchored(c, bx, by, 1.24, 0.78, 3.0, '#4f5782', '#333959', '#3f466b', true, 0.0, 0.04, 7.2);
      isoBoxAnchored(c, bx, by, 0.14, 0.16, 3.4, '#383e5e', '#232638', '#2c3147', true, -0.64, 0.02, 9.8);
      isoBoxAnchored(c, bx, by, 0.18, 0.60, 1.5, '#434a70', '#25283a', '#323752', true, -0.64, 0.02, 13.2);
      isoBoxAnchored(c, bx, by, 0.14, 0.16, 3.4, '#383e5e', '#232638', '#2c3147', true, 0.64, 0.02, 9.8);
      isoBoxAnchored(c, bx, by, 0.18, 0.60, 1.5, '#434a70', '#25283a', '#323752', true, 0.64, 0.02, 13.2);
    }),

    sofa3Down: makeIsoSprite(94, 70, 38, 52, (c, ox, oy) => {
      isoShadow(c, ox, oy, 5.7, 1.45, 0.25);
      // Turned walnut legs + upholstered plinth base (z=0..4.2)
      for (const [fx, fy] of [[-2.60, -1.20], [2.60, -1.20], [-2.60, -0.08], [2.60, -0.08]]) {
        isoBoxAnchored(c, ox, oy, 0.26, 0.26, 2.2, '#5c3b23', '#362112', '#4a2e1a', true, fx, fy, 0);
      }
      isoBoxAnchored(c, ox, oy, 5.7, 1.4, 2.2, '#25525a', '#1d4047', '#224a52', true, 0, 0, 2.0);
      // Clean back-to-front assembly (zero corner intersections):
      // 1) Full-width rear backrest (y = -1.40..-1.04)
      isoBoxAnchored(c, ox, oy, 5.7, 0.36, 16.8, '#3f8694', '#265660', '#316e7a', true, 0, -1.04, 4.2);
      // 2) Far-left armrest (y = -1.04..0, abuts backrest flush)
      isoBoxAnchored(c, ox, oy, 0.46, 1.04, 10.4, '#4899a8', '#2b5e68', '#387985', true, -2.62, 0, 4.2);
      // 3) 3 tailored seat cushions + plush back pillows inside (-2.39..+2.39)
      for (const cxOff of [-1.59, 0, 1.59]) {
        isoBoxAnchored(c, ox, oy, 1.56, 1.0, 4.4, '#4da3b3', '#2f6670', '#3d8290', true, cxOff, -0.02, 4.2);
        isoBoxAnchored(c, ox, oy, 1.54, 0.14, 10.6, '#4899a8', '#2b5e68', '#387985', true, cxOff, -0.9, 8.6);
      }
      // 4) Near-right armrest (y = -1.04..0, abuts backrest flush)
      isoBoxAnchored(c, ox, oy, 0.46, 1.04, 10.4, '#4899a8', '#2b5e68', '#387985', true, 2.62, 0, 4.2);
    }),

    sofa2Up: makeIsoSprite(70, 62, 26, 46, (c, ox, oy) => {
      isoShadow(c, ox, oy, 3.7, 1.45, 0.25);
      for (const [fx, fy] of [[-1.60, -1.20], [1.60, -1.20], [-1.60, -0.08], [1.60, -0.08]]) {
        isoBoxAnchored(c, ox, oy, 0.26, 0.26, 2.2, '#5c3b23', '#362112', '#4a2e1a', true, fx, fy, 0);
      }
      isoBoxAnchored(c, ox, oy, 3.7, 1.4, 2.2, '#663846', '#4a2632', '#58303d', true, 0, 0, 2.0);
      // Clean back-to-front assembly (zero corner intersections):
      // 1) Far-left armrest (y = -1.40..-0.36, abuts front backrest flush)
      isoBoxAnchored(c, ox, oy, 0.46, 1.04, 10.4, '#a66075', '#6b3b4a', '#854c5d', true, -1.62, -0.36, 4.2);
      // 2) 2 tailored seat cushions neatly fitting between -1.39 and +1.39
      for (const cxOff of [-0.69, 0.69]) {
        isoBoxAnchored(c, ox, oy, 1.36, 1.0, 4.4, '#b36e84', '#7a4455', '#96576b', true, cxOff, -0.36, 4.2);
      }
      // 3) Near-right armrest (y = -1.40..-0.36)
      isoBoxAnchored(c, ox, oy, 0.46, 1.04, 10.4, '#a66075', '#6b3b4a', '#854c5d', true, 1.62, -0.36, 4.2);
      // 4) Full-width front backrest (y = -0.36..0, drawn last for seamless silhouette)
      isoBoxAnchored(c, ox, oy, 3.7, 0.36, 16.8, '#96576b', '#663846', '#7d4658', true, 0, 0, 4.2);
    }),

    coffeeTable: makeIsoSprite(74, 52, 26, 38, (c, ox, oy) => {
      isoShadow(c, ox, oy, 3.75, 1.85, 0.22);
      for (const [dx, dy] of [
        [-1.52, -1.48],
        [1.52, -1.48],
        [-1.52, -0.14],
        [1.52, -0.14],
      ]) {
        isoBoxAnchored(c, ox, oy, 0.28, 0.28, 7.6, '#7a4f30', '#54341e', '#664026', true, dx, dy, 0);
      }
      isoBoxAnchored(c, ox, oy, 3.75, 1.82, 2.2, '#ba8455', '#7a4f30', '#96633d', true, 0, -0.02, 7.6);
      // Magazine on left + centered porcelain saucer & coffee mug on right
      isoBoxAnchored(c, ox, oy, 0.85, 0.62, 0.9, '#c95e4d', '#8c3c30', '#ad4c3e', false, -0.78, -0.62, 9.8);
      isoCoffeeCup(c, ox, oy, 0.78, -0.93, 9.8, { withSaucer: true });
    }),

    diningTable: makeIsoSprite(84, 72, 31, 56, (c, ox, oy) => {
      isoShadow(c, ox, oy, 4.4, 1.82, 0.24);
      for (const [dx, dy] of [
        [-1.84, -1.46],
        [1.84, -1.46],
        [-1.84, -0.14],
        [1.84, -0.14],
      ]) {
        isoBoxAnchored(c, ox, oy, 0.30, 0.30, 12.2, '#7a4f30', '#54341e', '#664026', true, dx, dy, 0);
      }
      isoBoxAnchored(c, ox, oy, 3.95, 1.46, 2.2, '#5c3b23', '#3e2718', '#4d311e', false, 0, -0.16, 10.4);
      isoBoxAnchored(c, ox, oy, 4.4, 1.82, 2.5, '#ba8455', '#7a4f30', '#96633d', true, 0, 0.0, 12.3);
      // Tableware: centered ceramic plates + paired ceramic cups
      isoBoxAnchored(c, ox, oy, 0.58, 0.48, 0.45, '#eae3d3', '#bdb5a6', '#d6cebf', false, -1.15, -0.67, 14.8);
      isoBoxAnchored(c, ox, oy, 0.58, 0.48, 0.45, '#eae3d3', '#bdb5a6', '#d6cebf', false, 1.15, -0.67, 14.8);
      isoCoffeeCup(c, ox, oy, -0.45, -0.76, 14.8, { cupCol: '#699cd6', shadeCol: '#4373ab', liquidCol: '#365b8a', scale: 0.85 });
      isoCoffeeCup(c, ox, oy, 0.45, -1.06, 14.8, { cupCol: '#e8bd66', shadeCol: '#bf933b', liquidCol: '#593318', scale: 0.85 });
    }),

    meetingTable: makeIsoSprite(164, 108, 58, 76, (c, ox, oy) => {
      isoShadow(c, ox, oy, 8.4, 4.00, 0.24);
      // Slim architectural conference table legs + central cable rail apron
      for (const [dx, dy] of [
        [-3.60, -3.40],
        [3.60, -3.40],
        [-3.60, -0.35],
        [3.60, -0.35],
      ]) {
        isoBoxAnchored(c, ox, oy, 0.38, 0.38, 12.2, '#7a4f30', '#54341e', '#664026', true, dx, dy, 0);
      }
      isoBoxAnchored(c, ox, oy, 7.7, 3.40, 2.2, '#5c3b23', '#3e2718', '#4d311e', false, 0, -0.26, 10.4);
      isoBoxAnchored(c, ox, oy, 8.4, 4.00, 2.6, '#ba8455', '#7a4f30', '#96633d', true, 0, -0.02, 12.3);
      // Central brushed-aluminum power/grommet tray + laptops, folio & mugs
      isoBoxAnchored(c, ox, oy, 3.4, 0.36, 0.3, '#586075', '#343947', '#464d61', false, 0, -1.80, 14.9);
      isoBoxAnchored(c, ox, oy, 0.90, 0.62, 0.6, '#484f63', '#272b38', '#363b4c', true, -2.0, -1.75, 14.9);
      isoBoxAnchored(c, ox, oy, 0.90, 0.14, 5.2, '#3a4052', '#4aa3d8', '#2d3240', true, -2.0, -2.01, 15.3);
      isoBoxAnchored(c, ox, oy, 0.90, 0.62, 0.6, '#484f63', '#272b38', '#363b4c', true, 2.0, -1.75, 14.9);
      isoBoxAnchored(c, ox, oy, 0.90, 0.14, 5.2, '#3a4052', '#4aa3d8', '#2d3240', true, 2.0, -2.01, 15.3);
      isoBoxAnchored(c, ox, oy, 0.96, 0.72, 0.4, '#e9edf2', '#b8bec9', '#cfd5e0', false, 0, -1.80, 15.1);
      isoCoffeeCup(c, ox, oy, -0.88, -1.34, 14.9, { scale: 0.85 });
      isoCoffeeCup(c, ox, oy, 0.88, -2.26, 14.9, { scale: 0.85 });
    }),

    bookshelf: makeIsoSprite(66, 96, 26, 80, (c, ox, oy) => {
      isoShadow(c, ox, oy, 3.85, 1.05, 0.28);
      isoBoxAnchored(c, ox, oy, 3.85, 1.0, 56, '#8a5a34', '#5c3b23', '#734a2b', true, 0, -0.02, 0);
      const bookCols = ['#c05a4a', '#4f86c6', '#d9a441', '#5aa469', '#8a6fc6', '#e8e0d0'];
      const [rx, ry] = isoOff(-3.85 / 2, -1.02, 0);
      const nx = ox + rx;
      const ny = oy + ry;
      for (let shelf = 0; shelf < 4; shelf++) {
        const z0 = 4 + shelf * 12.5;
        const z1 = z0 + 10;
        const p0: Pt = [nx + isoOff(0.2, 1.0, 0)[0], ny + isoOff(0.2, 1.0, 0)[1] - z1];
        const p1: Pt = [nx + isoOff(3.65, 1.0, 0)[0], ny + isoOff(3.65, 1.0, 0)[1] - z1];
        const p2: Pt = [nx + isoOff(3.65, 1.0, 0)[0], ny + isoOff(3.65, 1.0, 0)[1] - z0];
        const p3: Pt = [nx + isoOff(0.2, 1.0, 0)[0], ny + isoOff(0.2, 1.0, 0)[1] - z0];
        poly(c, '#2b1d14', [p0, p1, p2, p3]);
        for (let t = 0.04; t < 0.94; t += 0.11) {
          const bh = 6.5 + Math.floor(rnd() * 3);
          const bx0 = p3[0] + (p2[0] - p3[0]) * t;
          const by0 = p3[1] + (p2[1] - p3[1]) * t;
          const bx1 = p3[0] + (p2[0] - p3[0]) * (t + 0.08);
          const by1 = p3[1] + (p2[1] - p3[1]) * (t + 0.08);
          poly(c, bookCols[Math.floor(rnd() * bookCols.length)], [
            [bx0, by0 - bh],
            [bx1, by1 - bh],
            [bx1, by1],
            [bx0, by0],
          ]);
        }
      }
    }),

    cabinet: makeIsoSprite(42, 76, 15, 66, (c, ox, oy) => {
      isoShadow(c, ox, oy, 1.85, 1.0, 0.28);
      isoBoxAnchored(c, ox, oy, 1.85, 0.95, 44, '#8a91a6', '#5a6072', '#70778c', true, 0, -0.02, 0);
      const [rx, ry] = isoOff(-1.85 / 2, -0.97, 0);
      const nx = ox + rx;
      const ny = oy + ry;
      for (const z0 of [3, 16.5, 30]) {
        const p0: Pt = [nx + isoOff(0.2, 0.95, 0)[0], ny + isoOff(0.2, 0.95, 0)[1] - (z0 + 10.5)];
        const p1: Pt = [nx + isoOff(1.65, 0.95, 0)[0], ny + isoOff(1.65, 0.95, 0)[1] - (z0 + 10.5)];
        const p2: Pt = [nx + isoOff(1.65, 0.95, 0)[0], ny + isoOff(1.65, 0.95, 0)[1] - z0];
        const p3: Pt = [nx + isoOff(0.2, 0.95, 0)[0], ny + isoOff(0.2, 0.95, 0)[1] - z0];
        poly(c, '#747b90', [p0, p1, p2, p3]);
        strokePoly(c, '#464b5c', [p0, p1, p2, p3], TEXEL);
        const mx = (p0[0] + p1[0]) * 0.5;
        const my = (p0[1] + p2[1]) * 0.5;
        line(c, OL, [mx - 2, my - 1], [mx + 2, my + 1], 1);
      }
    }),

    fridge: makeIsoSprite(44, 86, 15, 76, (c, ox, oy) => {
      isoShadow(c, ox, oy, 1.85, 1.05, 0.28);
      isoBoxAnchored(c, ox, oy, 1.85, 1.0, 54, '#e2e8f0', '#b4bcc9', '#cbd2de', true, 0, -0.02, 0);
      const [rx, ry] = isoOff(-1.85 / 2, -1.02, 0);
      const nx = ox + rx;
      const ny = oy + ry;
      const s0: Pt = [nx + isoOff(0.05, 1.0, 0)[0], ny + isoOff(0.05, 1.0, 0)[1] - 35];
      const s1: Pt = [nx + isoOff(1.8, 1.0, 0)[0], ny + isoOff(1.8, 1.0, 0)[1] - 35];
      line(c, OL, s0, s1, 1.2);
      const h1: Pt = [nx + isoOff(1.45, 1.0, 0)[0], ny + isoOff(1.45, 1.0, 0)[1] - 48];
      line(c, '#6a7284', h1, [h1[0], h1[1] + 9], 1.4);
      const h2: Pt = [nx + isoOff(1.45, 1.0, 0)[0], ny + isoOff(1.45, 1.0, 0)[1] - 30];
      line(c, '#6a7284', h2, [h2[0], h2[1] + 13], 1.4);
      const mag: Pt = [nx + isoOff(0.55, 1.0, 0)[0], ny + isoOff(0.55, 1.0, 0)[1] - 44];
      c.fillStyle = '#d9534f';
      c.fillRect(mag[0] - 1, mag[1] - 1, 3, 3);
    }),

    dispenser: makeIsoSprite(36, 70, 12, 61, (c, ox, oy) => {
      isoShadow(c, ox, oy, 1.45, 0.95, 0.25);
      isoBoxAnchored(c, ox, oy, 1.25, 0.92, 28, '#edf1f7', '#b8c0ce', '#cfd6e2', true, 0, -0.02, 0);
      isoBoxAnchored(c, ox, oy, 0.92, 0.78, 14, '#bfe6fa', '#69b5e0', '#8cd2f5', true, 0, -0.02, 28);
      const [rx, ry] = isoOff(-1.25 / 2, -0.94, 0);
      const tx0 = ox + rx + isoOff(0.42, 0.92, 0)[0];
      const ty0 = oy + ry + isoOff(0.42, 0.92, 0)[1] - 19;
      c.fillStyle = '#3b82c4';
      c.fillRect(tx0, ty0, 2.2, 2.2);
      c.fillStyle = '#d9534f';
      c.fillRect(tx0 + 4.5, ty0 + 2.2, 2.2, 2.2);
    }),

    storageTable: makeIsoSprite(90, 84, 36, 64, (c, ox, oy) => {
      isoShadow(c, ox, oy, 5.4, 1.45, 0.24);
      isoBoxAnchored(c, ox, oy, 5.4, 1.4, 21, '#b68052', '#7a4f30', '#96633d', true, 0, -0.02, 0);
      isoBoxAnchored(c, ox, oy, 1.5, 0.95, 12, '#6c7387', '#424756', '#565c6e', true, -1.55, -0.1, 21);
      isoBoxAnchored(c, ox, oy, 0.95, 0.85, 10, '#343845', '#1d1f28', '#282c38', true, 1.45, -0.1, 21);
    }),

    serverRack: makeIsoSprite(44, 96, 15, 86, (c, ox, oy) => {
      isoShadow(c, ox, oy, 1.85, 1.05, 0.30);
      isoBoxAnchored(c, ox, oy, 1.85, 1.0, 62, '#3d4254', '#212430', '#2e3242', true, 0, -0.02, 0);
      const [rx, ry] = isoOff(-1.85 / 2, -1.02, 0);
      const nx = ox + rx;
      const ny = oy + ry;
      const facePt = (u: number, z: number): Pt => {
        const [fx, fy] = isoOff(u, 1.0, 0);
        return [nx + fx, ny + fy - z];
      };
      // Recessed front cabinet bay behind all 4 server units
      poly(c, '#12151f', [
        facePt(0.14, 58.5),
        facePt(1.71, 58.5),
        facePt(1.71, 3.5),
        facePt(0.14, 3.5),
      ]);
      for (let i = 0; i < 4; i++) {
        const z0 = 5 + i * 13.5;
        const z1 = z0 + 10.5;
        // Individual server chassis face inside the recessed bay
        poly(c, '#1b1f2c', [facePt(0.20, z1), facePt(1.65, z1), facePt(1.65, z0), facePt(0.20, z0)]);
        // Clean isometric bezel top highlight & chassis base bar (no subpixel diagonal stroke)
        poly(c, '#292e40', [facePt(0.20, z1), facePt(1.65, z1), facePt(1.65, z1 - 0.9), facePt(0.20, z1 - 0.9)]);
        // Left-side telemetry status bars (parallel to cabinet front, polygon-filled so edges stay crisp)
        poly(c, '#4aa3d8', [facePt(0.30, z0 + 7.4), facePt(0.66, z0 + 7.4), facePt(0.66, z0 + 6.3), facePt(0.30, z0 + 6.3)]);
        poly(c, '#3776a3', [facePt(0.30, z0 + 5.2), facePt(0.92, z0 + 5.2), facePt(0.92, z0 + 4.1), facePt(0.30, z0 + 4.1)]);
        // Perforated cooling slots along bottom lip of the unit
        for (let k = 0; k < 4; k++) {
          const u = 0.30 + k * 0.18;
          poly(c, '#0c0e15', [facePt(u, z0 + 2.6), facePt(u + 0.10, z0 + 2.6), facePt(u + 0.10, z0 + 1.4), facePt(u, z0 + 1.4)]);
        }
        // Right-side dedicated LED socket recess
        poly(c, '#0e1018', [facePt(1.24, z0 + 7.6), facePt(1.52, z0 + 7.6), facePt(1.52, z0 + 4.4), facePt(1.24, z0 + 4.4)]);
      }
    }),

    crac: makeIsoSprite(44, 86, 15, 76, (c, ox, oy) => {
      isoShadow(c, ox, oy, 1.85, 1.05, 0.28);
      isoBoxAnchored(c, ox, oy, 1.85, 1.0, 54, '#cfd5e0', '#8f96a5', '#b0b7c6', true, 0, -0.02, 0);
      const [rx, ry] = isoOff(-1.85 / 2, -1.02, 0);
      const nx = ox + rx;
      const ny = oy + ry;
      for (let i = 0; i < 9; i++) {
        const z = 20 + i * 3.2;
        const l0: Pt = [nx + isoOff(0.2, 1.0, 0)[0], ny + isoOff(0.2, 1.0, 0)[1] - z];
        const l1: Pt = [nx + isoOff(1.65, 1.0, 0)[0], ny + isoOff(1.65, 1.0, 0)[1] - z];
        line(c, '#5e6575', l0, l1, 1.1);
      }
      const d0: Pt = [nx + isoOff(0.25, 1.0, 0)[0], ny + isoOff(0.25, 1.0, 0)[1] - 14];
      const d1: Pt = [nx + isoOff(1.6, 1.0, 0)[0], ny + isoOff(1.6, 1.0, 0)[1] - 14];
      const d2: Pt = [nx + isoOff(1.6, 1.0, 0)[0], ny + isoOff(1.6, 1.0, 0)[1] - 4];
      const d3: Pt = [nx + isoOff(0.25, 1.0, 0)[0], ny + isoOff(0.25, 1.0, 0)[1] - 4];
      poly(c, '#3a3f4c', [d0, d1, d2, d3]);
      c.fillStyle = '#4aa3d8';
      c.fillRect(d0[0] + 2, d0[1] + 3, 5, 2.5);
      c.fillStyle = '#5aa469';
      c.fillRect(d0[0] + 9, d0[1] + 6, 2.5, 2.5);
    }),

    ups: makeIsoSprite(42, 60, 15, 50, (c, ox, oy) => {
      isoShadow(c, ox, oy, 1.85, 1.0, 0.28);
      isoBoxAnchored(c, ox, oy, 1.85, 0.95, 28, '#3d4254', '#212430', '#2e3242', true, 0, -0.02, 0);
      const [rx, ry] = isoOff(-1.85 / 2, -0.97, 0);
      const nx = ox + rx;
      const ny = oy + ry;
      const d0: Pt = [nx + isoOff(0.25, 0.95, 0)[0], ny + isoOff(0.25, 0.95, 0)[1] - 22];
      const d1: Pt = [nx + isoOff(1.6, 0.95, 0)[0], ny + isoOff(1.6, 0.95, 0)[1] - 22];
      const d2: Pt = [nx + isoOff(1.6, 0.95, 0)[0], ny + isoOff(1.6, 0.95, 0)[1] - 13];
      const d3: Pt = [nx + isoOff(0.25, 0.95, 0)[0], ny + isoOff(0.25, 0.95, 0)[1] - 13];
      poly(c, '#171923', [d0, d1, d2, d3]);
      c.fillStyle = '#d9a441';
      c.fillRect(d0[0] + 2, d0[1] + 3, 3.5, 2.2);
      c.fillStyle = '#4aa3d8';
      c.fillRect(d0[0] + 8, d0[1] + 5.5, 3.5, 2.2);
    }),

    switchBox: makeIsoSprite(36, 68, 15, 58, (c, ox, oy) => {
      // Mounted high on the NOC glass/transom line above the floor
      isoBoxAnchored(c, ox, oy, 1.75, 0.45, 12, '#43485c', '#2b2f3d', '#363b4c', true, 0, -0.25, 28);
      const [rx, ry] = isoOff(-1.75 / 2, -0.7, 28);
      const nx = ox + rx;
      const ny = oy + ry;
      for (let i = 0; i < 6; i++) {
        const px = nx + isoOff(0.22 + i * 0.24, 0.45, 0)[0];
        const py = ny + isoOff(0.22 + i * 0.24, 0.45, 0)[1];
        c.fillStyle = '#4aa3d8';
        c.fillRect(px, py - 8, 1.5, 1.5);
        c.fillStyle = '#5aa469';
        c.fillRect(px, py - 5, 1.5, 1.5);
      }
    }),

    whiteboard: makeIsoSprite(58, 84, 26, 68, (c, ox, oy) => {
      isoShadow(c, ox, oy, 3.7, 0.5, 0.22);
      isoBoxAnchored(c, ox, oy, 0.28, 0.28, 16, '#555a6b', '#363a47', '#444959', true, -1.45, -0.05, 0);
      isoBoxAnchored(c, ox, oy, 0.28, 0.28, 16, '#555a6b', '#363a47', '#444959', true, 1.45, -0.05, 0);
      isoBoxAnchored(c, ox, oy, 3.7, 0.3, 34, '#e9edf2', '#dfe4ec', '#c7ccd6', true, 0, -0.05, 16);
      const [rx, ry] = isoOff(-3.7 / 2, -0.35, 16);
      const nx = ox + rx;
      const ny = oy + ry;
      const drawStroke = (col: string, x0: number, x1: number, z: number) => {
        const p0: Pt = [nx + isoOff(x0, 0.3, 0)[0], ny + isoOff(x0, 0.3, 0)[1] - z];
        const p1: Pt = [nx + isoOff(x1, 0.3, 0)[0], ny + isoOff(x1, 0.3, 0)[1] - z];
        line(c, col, p0, p1, 1.3);
      };
      drawStroke('#d9534f', 0.3, 1.6, 27);
      drawStroke('#4f86c6', 0.3, 2.5, 22);
      drawStroke('#5aa469', 2.0, 3.3, 17);
      drawStroke('#d9a441', 0.5, 1.9, 11);
    }),

    plant,
    floorLamp: lamps.floorLamp,
    deskLamp: lamps.deskLamp,
    wallSconce: lamps.wallSconce,

    partitionH: makeIsoSprite(20, 64, 10, 54, (c, ox, oy) => {
      const [x0, y0] = isoOff(-0.5, 0, 0);
      const [x1, y1] = isoOff(0.5, 0, 0);
      const pBL: Pt = [ox + x0, oy + y0];
      const pBR: Pt = [ox + x1, oy + y1];
      const pTL: Pt = [ox + x0, oy + y0 - GLASS_H];
      const pTR: Pt = [ox + x1, oy + y1 - GLASS_H];
      poly(c, 'rgba(10,8,20,0.20)', [pBL, pBR, [pBR[0] - 2, pBR[1] + 2], [pBL[0] - 2, pBL[1] + 2]]);
      poly(c, 'rgba(150,214,224,0.34)', [pTL, pTR, pBR, pBL]);
      line(c, 'rgba(226,252,255,0.42)', [pTL[0] + 2.5, pTL[1] + 10], [pTR[0] - 2.5, pTR[1] + 22], 1.2);
      line(c, 'rgba(52,55,70,0.92)', pBL, pBR, 1.8);
      line(c, 'rgba(122,132,151,0.92)', pTL, pTR, 2.2);
      line(c, 'rgba(52,55,70,0.92)', pTL, pBL, 1);
      line(c, 'rgba(52,55,70,0.92)', pTR, pBR, 1);
    }),

    partitionHHalf: makeIsoSprite(16, 60, 8, 52, (c, ox, oy) => {
      const [x0, y0] = isoOff(-0.25, 0, 0);
      const [x1, y1] = isoOff(0.25, 0, 0);
      const pBL: Pt = [ox + x0, oy + y0];
      const pBR: Pt = [ox + x1, oy + y1];
      const pTL: Pt = [ox + x0, oy + y0 - GLASS_H];
      const pTR: Pt = [ox + x1, oy + y1 - GLASS_H];
      poly(c, 'rgba(150,214,224,0.34)', [pTL, pTR, pBR, pBL]);
      line(c, 'rgba(52,55,70,0.92)', pBL, pBR, 1.8);
      line(c, 'rgba(122,132,151,0.92)', pTL, pTR, 2.2);
    }),

    partitionV: makeIsoPartitionV(1),
    partitionCorner: makeIsoPartitionCorner(false),

    doorH: makeIsoSprite(46, 74, 23, 59, (c, ox, oy) => {
      const [x0, y0] = isoOff(-1.5, 0, 0);
      const [x1, y1] = isoOff(1.5, 0, 0);
      const pBL: Pt = [ox + x0, oy + y0];
      const pBR: Pt = [ox + x1, oy + y1];
      const pTL: Pt = [ox + x0, oy + y0 - GLASS_H];
      const pTR: Pt = [ox + x1, oy + y1 - GLASS_H];
      poly(c, 'rgba(150,214,224,0.22)', [pTL, pTR, pBR, pBL]);
      line(c, 'rgba(52,55,70,0.95)', pTL, pTR, 2.5);
      line(c, '#9ba6ba', pTL, pTR, 1);
      line(c, 'rgba(52,55,70,0.95)', pTL, pBL, 1.6);
      line(c, 'rgba(52,55,70,0.95)', pTR, pBR, 1.6);
      const [mx, my] = isoOff(0, 0, 0);
      line(c, '#565c72', [ox + mx, oy + my - GLASS_H], [ox + mx, oy + my], 1.1);
      line(c, '#cfd5e0', [ox + mx - 2.5, oy + my - 22], [ox + mx - 2.5, oy + my - 13], 1.2);
      line(c, '#cfd5e0', [ox + mx + 2.5, oy + my - 19], [ox + mx + 2.5, oy + my - 10], 1.2);
    }),

    doorV: makeIsoSprite(54, 78, 12, 70, (c, ox, oy) => {
      const [x0, y0] = isoOff(0, -3, 0);
      const [x1, y1] = isoOff(0, 0, 0);
      const pTR: Pt = [ox + x0, oy + y0 - GLASS_H];
      const pTL: Pt = [ox + x1, oy + y1 - GLASS_H];
      const pBL: Pt = [ox + x1, oy + y1];
      const pBR: Pt = [ox + x0, oy + y0];
      poly(c, 'rgba(150,214,224,0.22)', [pTR, pTL, pBL, pBR]);
      line(c, 'rgba(52,55,70,0.95)', pTR, pTL, 2.5);
      line(c, '#9ba6ba', pTR, pTL, 1);
      line(c, 'rgba(52,55,70,0.95)', pTR, pBR, 1.6);
      line(c, 'rgba(52,55,70,0.95)', pTL, pBL, 1.6);
      const [mx, my] = isoOff(0, -1.5, 0);
      line(c, '#565c72', [ox + mx, oy + my - GLASS_H], [ox + mx, oy + my], 1.1);
      line(c, '#cfd5e0', [ox + mx - 2.2, oy + my - 20], [ox + mx - 2.2, oy + my - 11], 1.2);
      line(c, '#cfd5e0', [ox + mx + 2.2, oy + my - 23], [ox + mx + 2.2, oy + my - 14], 1.2);
    }),
  };
}

export function makeIsoAssets(night: boolean, floor: FloorStyle): IsoAssets {
  const plantVariants: Record<ConcretePlantStyle, IsoSprite> = {
    classic: makeIsoPlant('classic'),
    monstera: makeIsoPlant('monstera'),
    palm: makeIsoPlant('palm'),
    bonsai: makeIsoPlant('bonsai'),
    cactus: makeIsoPlant('cactus'),
  };
  const lampOn: Record<LampType, IsoSprite> = {
    floorLamp: makeIsoLamp('floorLamp', true),
    deskLamp: makeIsoLamp('deskLamp', true),
    wallSconce: makeIsoLamp('wallSconce', true),
  };
  const lampOff: Record<LampType, IsoSprite> = {
    floorLamp: makeIsoLamp('floorLamp', false),
    deskLamp: makeIsoLamp('deskLamp', false),
    wallSconce: makeIsoLamp('wallSconce', false),
  };
  return {
    background: makeIsoBackground(night, floor),
    furn: makeIsoFurniture(plantVariants.classic, lampOff),
    partitionV25: makeIsoPartitionV(0.25),
    partitionCornerBridge: makeIsoPartitionCorner(true),
    plantVariants,
    lampOn,
    lampOff,
    monitorOff: makeIsoMonitor('off'),
    monitorOn: makeIsoMonitor('on'),
    monitorWorking: Array.from({ length: MONITOR_WORK_FRAMES }, (_, f) => makeIsoMonitor('moving', f)),
    monitorWaiting: makeIsoMonitor('waiting'),
  };
}

export function makeIsoRackLeds(): RackLed[] {
  const leds: RackLed[] = [];
  for (const ty of RACK_ROWS) {
    for (const tx of RACK_COLS) {
      const fx = (tx + 1) * TILE;
      const fy = (ty + 1) * TILE;
      const base = toIso(fx, fy);
      for (let u = 0; u < 4; u++) {
        const zWorld = (5 + u * 13.5 + 6.0) * ART;
        const off = isoOff(-1.85 / 2 + 1.38, -0.02, 0);
        leds.push({
          x: base.x + off[0] * ART,
          y: base.y + off[1] * ART - zWorld,
          phase: Math.random() * Math.PI * 2,
          rate: 0.9 + Math.random() * 0.2,
        });
      }
    }
  }
  return leds;
}
