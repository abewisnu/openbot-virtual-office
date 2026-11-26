/**
 * All pixel art is generated here programmatically (Canvas 2D -> Texture).
 * Image unit = "pixel art"; sprites are scaled 2x on screen with nearest filter.
 *
 * Every canvas is authored at `DENSITY` times the art-pixel grid and the 2D
 * context is scaled by the same factor, so all drawing code keeps using
 * art-pixel coordinates while the texture holds `DENSITY` texels per art pixel.
 * Sprites are then drawn at `ART / DENSITY` (props: `PROP / DENSITY`) screen px
 * per texel, which keeps the on-screen size identical and only raises the art
 * resolution. One texel (`TEXEL`) is half an art pixel, so outlines, bevels and
 * dither dots land on the 1 screen px grid at 1x zoom instead of the 2 px block
 * grid the old art was locked to.
 */
import { Texture } from 'pixi.js';
import { ART, COLS, DENSITY, RACK_BLINK_BASE, RACK_BLINK_MAX, RACK_BLINK_STEP, RACK_COLS, RACK_ROWS, ROWS, TILE } from '../constants';

export type FloorStyle = 'oak' | 'walnut' | 'herringbone' | 'slate' | 'grid';
export const FLOOR_STYLES: readonly FloorStyle[] = ['oak', 'walnut', 'herringbone', 'slate', 'grid'];
export const FLOOR_STYLE_LABEL: Record<FloorStyle, string> = {
  oak: 'Warm Oak',
  walnut: 'Dark Walnut',
  herringbone: 'Herringbone',
  slate: 'Slate Check',
  grid: 'Light Grid',
};

export type PlantStyle = 'classic' | 'monstera' | 'palm' | 'bonsai' | 'cactus' | 'mixed';
export type ConcretePlantStyle = Exclude<PlantStyle, 'mixed'>;
export const PLANT_STYLES: readonly PlantStyle[] = ['classic', 'monstera', 'palm', 'bonsai', 'cactus', 'mixed'];
export const PLANT_STYLE_LABEL: Record<PlantStyle, string> = {
  classic: 'Classic Bush',
  monstera: 'Monstera',
  palm: 'Areca Palm',
  bonsai: 'Zen Bonsai',
  cactus: 'Desert Cactus',
  mixed: 'Assorted Mix',
};

export type CharacterStyle = 'human' | 'executive' | 'casual' | 'classic';
export const CHARACTER_STYLES: readonly CharacterStyle[] = ['human', 'executive', 'casual', 'classic'];
export const CHARACTER_STYLE_LABEL: Record<CharacterStyle, string> = {
  human: 'Office Worker',
  executive: 'Executive Suit',
  casual: 'Smart Casual',
  classic: 'Classic Pixel',
};

const OL = '#1d1722';
// Semi-transparent glass partitions: pane tint keeps floor visible through the texture.
const GLASS_TINT = 'rgba(150,214,224,0.34)';
const GLASS_SHEEN = 'rgba(226,252,255,0.46)';
const GLASS_SPARK = 'rgba(255,255,255,0.62)';
const FRAME_DARK = 'rgba(52,55,70,0.92)';
const FRAME_EDGE = 'rgba(122,132,151,0.85)';
const FRAME_LIGHT = 'rgba(84,90,110,0.95)';
type Ctx = CanvasRenderingContext2D;
export type LampType = 'floorLamp' | 'deskLamp' | 'wallSconce';
export type FurnitureType =
  | 'desk' | 'chairUp' | 'chairDown' | 'sofa3Down' | 'sofa2Up' | 'coffeeTable' | 'plant' | 'whiteboard'
  | 'meetingTable' | 'diningTable' | 'bookshelf' | 'cabinet' | 'fridge' | 'dispenser' | 'storageTable'
  | 'serverRack' | 'crac' | 'ups' | 'switchBox'
  | LampType
  | 'partitionH' | 'partitionV' | 'partitionHHalf' | 'partitionCorner' | 'doorH' | 'doorV';
export type LookAccessory = 'none' | 'glasses' | 'headset';
export type LookHair = 'none' | 'flat' | 'spike' | 'side' | 'cap';
export type LookBottom = 'trousers' | 'skirt';
export interface Look {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  accessory?: LookAccessory;
  hairStyle?: LookHair;
  hairVariant?: number;
  outfit?: number;
  bottom?: LookBottom;
}
type D3 = 'up' | 'down' | 'left' | 'right';
export interface CharFrames {
  idle: Record<D3, Texture[]>;
  walk: Record<D3, Texture[]>;
  sit: { up: Texture[]; down: Texture[]; tableDown?: Texture[] };
  idleIso?: Record<D3, Texture[]>;
  walkIso?: Record<D3, Texture[]>;
  sitIso?: { up: Texture[]; down: Texture[]; tableDown?: Texture[] };
}
export interface Assets {
  background: Texture;
  furn: Record<FurnitureType, Texture>;
  plantVariants: Record<ConcretePlantStyle, Texture>;
  lampOn: Record<LampType, Texture>;
  lampOff: Record<LampType, Texture>;
  bubble: Texture;
  /** Workstation monitor screen, lit and still: a `ready` agent sits there. */
  monitorOn: Texture;
  /** Workstation monitor screens, animated: a `working` agent sits there. */
  monitorWorking: Texture[];
  /** Workstation monitor screen, grey with pause bars: a `blocked` agent waits there. */
  monitorWaiting: Texture;
  /** Workstation monitor screen, dark: no working/ready/blocked agent at that desk. */
  monitorOff: Texture;
  chars: CharFrames[];
}

const R = (c: Ctx, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
/** One texel in art-px units: half an art pixel = 1 screen px at `ART = 2`. */
const TEXEL = 1 / DENSITY;
const B = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => { R(c, OL, x, y, w, h); R(c, col, x + TEXEL, y + TEXEL, w - 2 * TEXEL, h - 2 * TEXEL); };
// ---------- 32-bit shading kit ----------
// Silhouettes and sprite sizes never change: the extra depth comes from bevel
// edges, ordered dithering and a baked contact shade, the way high-resolution
// pixel art ramps a palette instead of adding geometry.
const HI = 'rgba(255,246,222,0.18)';
const SH = 'rgba(16,10,26,0.22)';
const CONTACT = 'rgba(10,6,16,0.30)';
/** 1-texel checkerboard dither that blends one tone into another. */
const dither = (c: Ctx, col: string, x: number, y: number, w: number, h: number, step = DENSITY) => {
  c.fillStyle = col;
  const tw = Math.round(w * DENSITY), th = Math.round(h * DENSITY);
  for (let py = 0; py < th; py++)
    for (let px = py % step === 0 ? 0 : 1; px < tw; px += step) c.fillRect(x + px * TEXEL, y + py * TEXEL, TEXEL, TEXEL);
};
/** Outlined panel with a lit top-left edge and a shaded bottom-right edge. */
const P = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => {
  B(c, x, y, w, h, col);
  if (w < 4 || h < 4) return;
  const t = TEXEL, e = 2 * TEXEL;
  R(c, HI, x + t, y + t, w - 3 * t, t);
  R(c, HI, x + t, y + e, t, h - 5 * t);
  R(c, SH, x + e, y + h - 2 * t, w - 3 * t, t);
  R(c, SH, x + w - 2 * t, y + t, t, h - 3 * t);
};
/** Contact shade so a prop sits on the floor instead of floating above it. */
const cs = (c: Ctx, x: number, y: number, w: number) => {
  const t = TEXEL;
  R(c, CONTACT, x, y, w, t);
  R(c, 'rgba(10,6,16,0.16)', x + t, y + t, Math.max(t, w - 2 * t), t);
};
/**
 * Deterministic surface grain: short two-tone speckles so a large flat top
 * reads as material instead of a solid fill. One texel tall, so it never
 * changes a sprite size or a silhouette.
 */
const grain = (
  c: Ctx,
  rnd: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  dark: string,
  light: string,
  dots: number,
) => {
  for (let i = 0; i < dots; i++) {
    const gx = x + Math.floor(rnd() * Math.max(1, w - 2));
    const gy = y + Math.floor(rnd() * Math.max(1, h));
    R(c, rnd() < 0.5 ? dark : light, gx, gy, 1 + Math.floor(rnd() * 2), 1);
  }
};
/** Specular streak: a short bright run that sells a polished or lit surface. */
const sheen = (c: Ctx, x: number, y: number, w: number, alpha = 0.12) => {
  R(c, `rgba(255,246,222,${alpha})`, x, y, w, TEXEL);
};
const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function make(w: number, h: number, draw: (c: Ctx) => void): Texture {
  const cv = document.createElement('canvas');
  cv.width = w * DENSITY; cv.height = h * DENSITY;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.scale(DENSITY, DENSITY);
  draw(c);
  return Texture.from(cv);
}

// ---------- Background: wooden floor, walls, window + skyline, clock, rugs, light ----------
const F = { a: '#b07a4a', b: '#a56f42', c: '#bb8556', line: '#8c5d36' };
function windowPane(c: Ctx, x: number, y: number, w: number, h: number, night: boolean, rnd: () => number) {
  B(c, x, y, w, h, '#5a5f73');
  const gx = x + 3, gy = y + 3, gw = w - 6, gh = h - 6;
  const sky = night ? ['#10142f', '#161b40', '#1d2350', '#262d63', '#303874', '#3a4385']
    : ['#5aa9e0', '#6db5e6', '#82c1ea', '#9acdee', '#b3d9f1', '#cbe5f4'];
  const bandH = Math.ceil(gh / sky.length);
  sky.forEach((col, i) => {
    const by = gy + Math.floor((gh / sky.length) * i);
    R(c, col, gx, by, gw, bandH);
    if (i > 0) dither(c, col, gx, by - 1, gw, 1);
  });
  if (night) {
    for (let i = 0; i < 22; i++) R(c, i % 5 === 0 ? '#fff6d6' : '#dfe6ff', gx + Math.floor(rnd() * gw), gy + Math.floor(rnd() * gh * 0.5), 1, 1);
    if (x === 336) {
      // Pixel crescent moon in center window at night
      R(c, '#fff2b8', gx + 44, gy + 7, 5, 5);
      R(c, sky[1], gx + 46, gy + 7, 4, 4);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const cx = gx + Math.floor(rnd() * (gw - 24)), cy = gy + 4 + Math.floor(rnd() * 12);
      R(c, '#fff', cx, cy, 16, 3); R(c, '#fff', cx + 4, cy - 2, 8, 2);
      R(c, 'rgba(140,180,220,0.45)', cx + 1, cy + 2, 14, 1);
    }
  }
  let bx = gx;
  while (bx < gx + gw) {
    const bw = Math.min(6 + Math.floor(rnd() * 12), gx + gw - bx), bh = 10 + Math.floor(rnd() * 30);
    const col = night ? ['#141830', '#1a1f3d', '#202647'][Math.floor(rnd() * 3)] : ['#6f8aa6', '#7d97b0', '#8aa3ba'][Math.floor(rnd() * 3)];
    R(c, col, bx, gy + gh - bh, bw, bh);
    R(c, night ? 'rgba(255,246,222,0.06)' : 'rgba(255,255,255,0.16)', bx, gy + gh - bh, bw, TEXEL);
    for (let yy = gy + gh - bh + 2; yy < gy + gh - 2; yy += 4)
      for (let xx = bx + 1; xx < bx + bw - 1; xx += 3)
        if (rnd() < 0.35) R(c, night ? '#ffd76a' : '#bcd4ea', xx, yy, 1, 2);
    bx += bw;
  }
  // Stepped diagonal pixel glass sheen across panes
  for (let p = 0; p < 4; p++) {
    const px0 = gx + Math.round((gw * p) / 4) + 6;
    for (let sy = 0; sy < gh - 4; sy += 2) {
      const sx = px0 + Math.floor(sy * 0.45);
      if (sx + 4 < gx + Math.round((gw * (p + 1)) / 4)) {
        R(c, 'rgba(255,255,255,0.09)', sx, gy + 2 + sy, 3, 1);
        R(c, 'rgba(255,255,255,0.05)', sx + 8, gy + 2 + sy, 1, 1);
      }
    }
  }
  for (let i = 1; i < 4; i++) R(c, '#5a5f73', gx + Math.round((gw * i) / 4), gy, 2, gh);
  B(c, x - 2, y + h, w + 4, 3, '#6b6f85');
  R(c, 'rgba(255,246,222,0.18)', x - 1, y + h + TEXEL, w + 2, TEXEL);
}
function rug(c: Ctx, tx: number, ty: number, tw: number, th: number, main: string, accent: string) {
  const x = tx * 16, y = ty * 16, w = tw * 16, h = th * 16;
  // Subtle contact drop shadow and 1-texel woven edge fringe.
  R(c, 'rgba(10,6,16,0.22)', x + TEXEL, y + h, w, TEXEL);
  R(c, 'rgba(10,6,16,0.16)', x + w, y + TEXEL, TEXEL, h);
  for (let fy = y + 2; fy < y + h - 2; fy += 2) {
    R(c, accent, x - 1, fy, 1, TEXEL);
    R(c, accent, x + w, fy, 1, TEXEL);
  }
  B(c, x, y, w, h, accent);
  R(c, main, x + 3, y + 3, w - 6, h - 6);
  dither(c, accent, x + 3, y + 3, w - 6, 2);
  dither(c, accent, x + 3, y + h - 5, w - 6, 2);
  for (let i = 0; i < w - 12; i += 8) for (let j = 0; j < h - 12; j += 8) if (((i + j) / 8) % 2 === 0) R(c, accent, x + 6 + i, y + 6 + j, 4, 4);
  // Inner keyline reads as a woven border, not a flat rectangle.
  R(c, 'rgba(255,246,222,0.12)', x + 4, y + 4, w - 8, 1);
  R(c, 'rgba(16,10,26,0.20)', x + 4, y + h - 5, w - 8, 1);
}
export function makeBackground(night: boolean, floor: FloorStyle = 'oak'): Texture {
  const W = COLS * 16, H = ROWS * 16;
  return make(W, H, (c) => {
    const rnd = rng(7);
    R(c, '#14121c', 0, 0, W, H);
    if (floor === 'walnut') {
      const WALNUT = ['#734c31', '#68432a', '#7c5337', '#6d482e', '#5f3c25'];
      for (let ty = 5; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
        const x = tx * 16, y = ty * 16;
        const base = WALNUT[Math.floor(rnd() * WALNUT.length)];
        R(c, base, x, y, 16, 16);
        dither(c, 'rgba(42,24,14,0.42)', x, y + 13, 16, 3);
        R(c, '#4d2f1b', x, y + 15, 16, 1);
        R(c, '#8c5f3f', x + 1, y, 14, 1);
        for (let p = 0; p < 16; p++) if ((tx * 16 + p + ty * 19) % 48 === 0) R(c, '#4d2f1b', x + p, y, 1, 15);
        if (rnd() < 0.45) R(c, '#8a5d3d', x + Math.floor(rnd() * 13), y + 2 + Math.floor(rnd() * 11), 2, 1);
        if (rnd() < 0.35) R(c, '#52321e', x + Math.floor(rnd() * 13), y + 2 + Math.floor(rnd() * 11), 1, 2);
      }
    } else if (floor === 'herringbone') {
      const PARQUET = ['#b68052', '#a67042', '#c28c5c', '#9d683b'];
      for (let ty = 5; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
        const x = tx * 16, y = ty * 16;
        const horiz = (tx + ty) % 2 === 0;
        const c1 = PARQUET[(tx * 3 + ty) % PARQUET.length];
        const c2 = PARQUET[(tx + ty * 3 + 1) % PARQUET.length];
        if (horiz) {
          R(c, c1, x, y, 16, 8); R(c, c2, x, y + 8, 16, 8);
          R(c, '#cf9a68', x + 1, y + TEXEL, 14, TEXEL);
          R(c, '#cf9a68', x + 1, y + 8 + TEXEL, 14, TEXEL);
          R(c, '#8c5d36', x, y + 7.5, 16, TEXEL);
          R(c, '#8c5d36', x, y + 15.5, 16, TEXEL);
          R(c, '#8c5d36', x + 15.5, y, TEXEL, 16);
          dither(c, 'rgba(120,76,40,0.28)', x, y + 6, 16, 2);
          dither(c, 'rgba(120,76,40,0.28)', x, y + 14, 16, 2);
        } else {
          R(c, c1, x, y, 8, 16); R(c, c2, x + 8, y, 8, 16);
          R(c, '#cf9a68', x + TEXEL, y + 1, TEXEL, 14);
          R(c, '#cf9a68', x + 8 + TEXEL, y + 1, TEXEL, 14);
          R(c, '#8c5d36', x + 7.5, y, TEXEL, 16);
          R(c, '#8c5d36', x + 15.5, y, TEXEL, 16);
          R(c, '#8c5d36', x, y + 15.5, 16, TEXEL);
          dither(c, 'rgba(120,76,40,0.28)', x + 6, y, 2, 16);
          dither(c, 'rgba(120,76,40,0.28)', x + 14, y, 2, 16);
        }
        if (rnd() < 0.35) R(c, '#8c5d36', x + 2 + Math.floor(rnd() * 11), y + 2 + Math.floor(rnd() * 11), 2, 1);
      }
    } else if (floor === 'slate') {
      const SLATE_A = ['#4a5162', '#454c5c', '#4f5668'];
      const SLATE_B = ['#3f4554', '#3b414f', '#444b5b'];
      for (let ty = 5; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
        const x = tx * 16, y = ty * 16;
        const pal = (tx + ty) % 2 === 0 ? SLATE_A : SLATE_B;
        const base = pal[Math.floor(rnd() * pal.length)];
        R(c, base, x, y, 16, 16);
        R(c, '#2d323e', x, y + 15.5, 16, TEXEL);
        R(c, '#2d323e', x + 15.5, y, TEXEL, 16);
        R(c, 'rgba(255,246,222,0.08)', x + TEXEL, y + TEXEL, 14, TEXEL);
        R(c, 'rgba(255,246,222,0.05)', x + TEXEL, y + TEXEL, TEXEL, 14);
        dither(c, 'rgba(24,28,38,0.26)', x + 1, y + 13, 14, 2);
        if (rnd() < 0.45) R(c, 'rgba(255,255,255,0.05)', x + 2 + Math.floor(rnd() * 11), y + 2 + Math.floor(rnd() * 11), 1, 1);
        if (rnd() < 0.40) R(c, 'rgba(16,18,26,0.22)', x + 2 + Math.floor(rnd() * 11), y + 2 + Math.floor(rnd() * 11), 2, 1);
      }
    } else if (floor === 'grid') {
      const GRID_A = ['#cdd3dc', '#cbd1da', '#d0d6df'];
      const GRID_B = ['#c7cdd7', '#cad0d9', '#c4cad4'];
      for (let ty = 5; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
        const x = tx * 16, y = ty * 16;
        const pal = (tx + ty) % 2 === 0 ? GRID_A : GRID_B;
        const base = pal[Math.floor(rnd() * pal.length)];
        R(c, base, x, y, 16, 16);
        // Smooth, low-contrast grout lines & gentle matte top-left edge
        R(c, 'rgba(162,170,184,0.50)', x, y + 15.5, 16, TEXEL);
        R(c, 'rgba(162,170,184,0.50)', x + 15.5, y, TEXEL, 16);
        R(c, 'rgba(236,240,246,0.28)', x, y, 15.5, TEXEL);
        R(c, 'rgba(236,240,246,0.24)', x, y, TEXEL, 15.5);
        dither(c, 'rgba(155,163,178,0.12)', x + 1, y + 13, 14, 2);
        if (rnd() < 0.30) R(c, 'rgba(236,240,246,0.22)', x + 2 + Math.floor(rnd() * 11), y + 2 + Math.floor(rnd() * 11), 2, TEXEL);
        if (rnd() < 0.25) R(c, 'rgba(152,160,175,0.16)', x + 2 + Math.floor(rnd() * 11), y + 2 + Math.floor(rnd() * 11), 1, 1);
      }
    } else {
      const PLANKS = [F.a, F.b, F.c, '#b8845a', '#9c683c'];
      for (let ty = 5; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
        const x = tx * 16, y = ty * 16;
        const base = PLANKS[Math.floor(rnd() * PLANKS.length)];
        R(c, base, x, y, 16, 16);
        // Dither the tile bottom into the seam tone: plank ramp instead of a hard line.
        dither(c, 'rgba(140,93,54,0.42)', x, y + 13, 16, 3);
        R(c, F.line, x, y + 15, 16, 1);
        R(c, '#c9945f', x + 1, y, 14, 1);
        for (let p = 0; p < 16; p++) if ((tx * 16 + p + ty * 19) % 48 === 0) R(c, F.line, x + p, y, 1, 15);
        if (rnd() < 0.4) R(c, '#c9945f', x + Math.floor(rnd() * 13), y + 2 + Math.floor(rnd() * 11), 2, 1);
        if (rnd() < 0.3) R(c, '#8a5c34', x + Math.floor(rnd() * 13), y + 2 + Math.floor(rnd() * 11), 1, 2);
      }
    }
    // Wall base occlusion: the floor darkens where it meets the wall.
    dither(c, 'rgba(20,14,28,0.20)', 0, 84, W, 6);
    // walls
    const WALL_BANDS = ['#454857', '#40434f', '#3a3d4a', '#353845', '#303340', '#2b2d38'];
    WALL_BANDS.forEach((col, i) => R(c, col, 0, i * 12, W, 12));
    for (let x = 0; x < W; x += 32) R(c, '#343746', x, 0, 1, 72);
    for (let x = 16; x < W; x += 32) R(c, 'rgba(255,246,222,0.05)', x, 0, 1, 70);
    R(c, '#2b2d38', 0, 72, W, 8);
    R(c, '#565b6e', 0, 72, W, 1);
    R(c, 'rgba(255,246,222,0.10)', 0, 73, W, TEXEL);
    R(c, '#22242e', 0, 77, W, 2);
    R(c, OL, 0, 79, W, 1);
    for (const wx of [16, 336, 656]) windowPane(c, wx, 6, 288, 56, night, rnd);
    // wall clock (hands drawn at runtime)
    R(c, OL, 313, 24, 14, 12); R(c, OL, 314, 23, 12, 14); R(c, '#f2ede0', 315, 25, 10, 10); R(c, '#f2ede0', 314, 26, 12, 8);
    R(c, OL, 319, 25, 2, 1); R(c, OL, 319, 34, 2, 1); R(c, OL, 315, 29, 1, 2); R(c, OL, 324, 29, 1, 2);
    // rugs
    rug(c, 1.0, 7.2, 12.9, 6.95, '#3f7f8c', '#2b5560');
    rug(c, 20, 10, 10, 8, '#6a5a78', '#473c55');
    rug(c, 4, 21.5, 6, 6.5, '#7a8a5a', '#4e5a38');
    // NOC raised floor: 1-tile access panels, every other one perforated for
    // cold-aisle airflow, so the lower-left room reads as a server room.
    //
    // The carpet has to stop exactly on the inner face of each partition, so the
    // field is clipped instead of being counted in whole tiles: a panel is 16
    // art px (one tile) while the glass panes are 8 art px and sit centred on
    // the tile line, which leaves 4 art px of glass on the room side of it.
    // Measured in art px, with 16 art px per tile:
    //   right  = 14.5 * 16 - 4 = 228  (col-14 pane, 8 art px wide, centred)
    //   top    = 30 * 16 + 4   = 484  (row-30 pane, bottom edge 8 world px
    //                                  below the tile line = 4 art px)
    //   bottom = ROWS * 16     = 640  (last floor row: no gap at the edge)
    //   left   = 0                    (open map edge, the NOC has no pane there)
    const TILE_ART = TILE / ART;
    const nocX0 = 0;
    const nocX1 = 14.5 * TILE_ART - 4;
    const nocY0 = 30 * TILE_ART + 4;
    const nocY1 = ROWS * TILE_ART;
    c.save();
    c.beginPath();
    c.rect(nocX0, nocY0, nocX1 - nocX0, nocY1 - nocY0);
    c.clip();
    for (let ty = 30; ty <= ROWS - 1; ty++) {
      for (let tx = 0; tx <= 14; tx++) {
        const x = tx * 16, y = ty * 16;
        B(c, x, y, 16, 16, '#2e3340');
        R(c, '#39404f', x + 1, y + 1, 14, 14);
        R(c, '#252a35', x, y, 16, 1); R(c, '#252a35', x, y, 1, 16);
        R(c, 'rgba(255,246,222,0.05)', x + 1, y + 1, 14, 1);
        if ((tx + ty) % 2 === 0) {
          for (let py = 3; py < 14; py += 3) for (let px = 3; px < 14; px += 3) R(c, '#333a49', x + px, y + py, 1, 1);
          dither(c, 'rgba(20,26,38,0.28)', x + 2, y + 11, 12, 3);
        }
      }
    }
    c.restore();
    // Crisp pixel wall occlusion + dithered window sill bounce (god rays themselves
    // live on the Bayer-dithered Atmosphere layer so no smooth polygon cuts across planks).
    R(c, 'rgba(10,6,16,0.28)', 0, 80, W, 2);
    dither(c, 'rgba(10,6,16,0.16)', 0, 82, W, 3);
    const sillTint = night ? 'rgba(120,150,255,0.08)' : 'rgba(255,244,208,0.12)';
    for (const wx of [16, 336, 656]) dither(c, sillTint, wx + 8, 83, 272, 10);
  });
}

// ---------- Furniture ----------
function sofa(w: number, up: boolean, dark: string, light: string, hi: string): Texture {
  return make(w, 22, (c) => {
    const n = w > 40 ? 3 : 2;
    const armW = 5;
    const innerW = w - armW * 2;
    const step = innerW / n;
    const rnd = rng(w * 31 + (up ? 7 : 3));
    if (!up) {
      // 1. Full-width backrest shell & top bevel
      P(c, 0, 0, w, 9, dark);
      R(c, hi, 1.5, 1, w - 3, 1);
      // Tailored back pillows
      R(c, light, armW, 2, innerW, 6);
      dither(c, dark, armW, 6, innerW, 2);
      grain(c, rnd, armW + 1, 2, innerW - 2, 4, 'rgba(10,6,16,0.18)', hi, Math.round(w * 0.3));
      for (let i = 1; i < n; i++) R(c, dark, armW + Math.round(step * i), 2, 1, 6);
      // 2. Plush seat cushions inside arms
      P(c, armW - TEXEL, 8, innerW + 2 * TEXEL, 9, light);
      R(c, hi, armW + 0.5, 9, innerW - 1, TEXEL);
      dither(c, dark, armW, 14, innerW, 2);
      grain(c, rnd, armW + 1, 10, innerW - 2, 4, dark, hi, Math.round(w * 0.35));
      for (let i = 1; i < n; i++) R(c, dark, armW + Math.round(step * i), 9, 1, 7);
      // 3. Lower front plinth apron
      P(c, 0, 16, w, 4, dark);
      R(c, 'rgba(16,10,26,0.24)', 1, 18, w - 2, 1);
      // 4. Crisp side armrests framing both ends cleanly
      P(c, 0, 5, armW, 15, dark);
      P(c, w - armW, 5, armW, 15, dark);
      R(c, hi, 1, 6, armW - 2, 1);
      R(c, hi, w - armW + 1, 6, armW - 2, 1);
      R(c, 'rgba(16,10,26,0.18)', 1, 15, armW - 2, 4);
      R(c, 'rgba(16,10,26,0.18)', w - armW + 1, 15, armW - 2, 4);
      // 5. Walnut feet + contact shadow
      R(c, OL, 2, 19.5, 3, 2);
      R(c, '#5c3b23', 2.5, 20, 2, 1);
      R(c, OL, w - 5, 19.5, 3, 2);
      R(c, '#5c3b23', w - 4.5, 20, 2, 1);
      cs(c, 2, 21, w - 4);
    } else {
      // 1. Rear walnut feet + contact shadow
      R(c, OL, 2, 19.5, 3, 2);
      R(c, OL, w - 5, 19.5, 3, 2);
      cs(c, 1, 21, w - 2);
      // 2. Side armrests
      P(c, 0, 2, armW, 13, dark);
      P(c, w - armW, 2, armW, 13, dark);
      R(c, hi, 1, 3, armW - 2, 1);
      R(c, hi, w - armW + 1, 3, armW - 2, 1);
      // 3. Two plush seat cushions between armrests
      P(c, armW - TEXEL, 2, innerW + 2 * TEXEL, 10, light);
      R(c, hi, armW + 0.5, 3, innerW - 1, TEXEL);
      dither(c, dark, armW, 9, innerW, 2);
      grain(c, rnd, armW + 1, 4, innerW - 2, 5, dark, hi, Math.round(w * 0.3));
      for (let i = 1; i < n; i++) R(c, dark, armW + Math.round(step * i), 3, 1, 8);
      // 4. Full-width front backrest shell drawn last for seamless silhouette
      P(c, 0, 10, w, 10.5, dark);
      R(c, hi, 1.5, 11, w - 3, 1);
      R(c, 'rgba(16,10,26,0.20)', 2, 15.5, w - 4, TEXEL);
      dither(c, 'rgba(10,6,16,0.20)', 2, 17.5, w - 4, 2.5);
    }
  });
}
function makeLampTexture(kind: LampType, lit: boolean): Texture {
  if (kind === 'floorLamp') {
    return make(8, 24, (c) => {
      // Weighted dark-bronze circular base + contact shadow
      P(c, 1.5, 21, 5, 2, '#3a322d'); R(c, '#6b5744', 2, 21, 4, TEXEL);
      cs(c, 1.5, 23, 5);
      // Slender matte iron / brushed brass stem
      R(c, OL, 3.5, 8, 1, 13);
      R(c, lit ? '#b89254' : '#565c6e', 3.5, 8, TEXEL, 13);
      // Drum lampshade (glow stays crisp inside shade silhouette)
      const shade = lit ? '#f7cf7c' : '#d6cfc0';
      const inner = lit ? '#fff5c8' : '#e6e0d4';
      const rim = lit ? '#b57b38' : '#857e72';
      P(c, 1, 1, 6, 7, shade);
      R(c, rim, 1.5, 1, 5, 1);
      R(c, inner, 2, 2, 4, 4.5);
      R(c, lit ? '#ffdf8c' : '#c2bba8', 2, 6, 4, 1);
    });
  }
  if (kind === 'deskLamp') {
    return make(10, 12, (c) => {
      // Compact corner task lamp: weighted base + slim brass arm + angled studio hood
      P(c, 4.5, 9.5, 4.5, 1.5, '#3b4052'); R(c, '#6a738f', 5.2, 9.5, 3, TEXEL);
      R(c, OL, 6.8, 4.5, 1.2, 5.0); R(c, lit ? '#b89254' : '#858ca3', 7.1, 4.5, TEXEL, 5.0);
      R(c, OL, 3.5, 2.8, 4.2, 1.2); R(c, lit ? '#cc9e5a' : '#8e95ad', 4.0, 2.8, 3.4, TEXEL);
      P(c, 1.2, 2.2, 4.0, 3.2, lit ? '#595566' : '#50566b');
      R(c, '#8a94ad', 2.0, 2.6, 2.4, TEXEL);
      R(c, lit ? '#ffe68a' : '#c9c4b8', 1.7, 4.2, 3.0, 0.8);
    });
  }
  // wallSconce (12 x 16)
  return make(12, 16, (c) => {
    // Wall mounting bracket
    P(c, 4, 5, 4, 6, '#3a3f50'); R(c, '#6c748c', 4.5, 5.5, 3, TEXEL);
    // Frosted sconce diffuser (warm interior glow, no transparent outer rectangle)
    P(c, 3, 2, 6, 5, lit ? '#ffd984' : '#cbd1dc');
    R(c, lit ? '#fff5c4' : '#e4e8f0', 4, 3, 4, 3);
    R(c, '#495063', 3, 6.5, 6, 1);
  });
}

function makeFurniture(
  plant: Texture,
  lamps: Record<LampType, Texture>,
): Record<FurnitureType, Texture> {
  const rnd = rng(21);
  return {
    desk: make(32, 28, (c) => {
      P(c, 0, 10, 32, 9, '#a8744a'); R(c, '#c18c5e', 1, 11, 30, 1); dither(c, '#8f5f3a', 1, 16, 30, 3);
      grain(c, rnd, 2, 12, 28, 4, 'rgba(140,93,54,0.40)', 'rgba(255,246,222,0.10)', 22);
      sheen(c, 2, 11, 18, 0.14);
      // Desk mat + clearly scaled mechanical keyboard & mouse along the front workspace band
      R(c, '#252a36', 8.5, 14.5, 15, 4);
      R(c, '#394052', 9.5, 15, 10, 3);
      R(c, '#d8e0ec', 10, 15.5, 9, 0.5);
      R(c, '#aeb8c9', 10, 16.5, 9, 0.5);
      R(c, '#c4cddb', 11.5, 17, 6, 0.5);
      R(c, '#38bdf8', 10, 15.5, 1, 0.5);
      R(c, '#b4bdcc', 21, 15.5, 1.5, 2);
      R(c, '#525a6e', 21.5, 15.5, 0.5, 1);
      // Coffee mug
      R(c, '#e8e0d0', 3, 12, 3, 4); R(c, '#4b2e1e', 3.5, 13, 2, 1);
      P(c, 0, 18, 32, 7, '#6b4429'); R(c, '#8a5a34', 2, 20, 12, 3); R(c, OL, 7, 21, 2, 1);
      R(c, HI, 1, 19, 30, 1); cs(c, 1, 24, 30);
    }),
    chairUp: make(16, 16, (c) => {
      P(c, 2, 2, 12, 10, '#4b5178'); R(c, '#5c6596', 4, 2, 8, 2);
      P(c, 3, 11, 10, 2, '#3a3f5c'); R(c, OL, 6, 13, 4, 2); R(c, OL, 3, 15, 4, 1); R(c, OL, 9, 15, 4, 1);
      // 32-bit armrest pads & lumbar stitch
      R(c, '#25283a', 1, 6, 2, 5); R(c, '#636a96', 1, 6, 2, TEXEL);
      R(c, '#25283a', 13, 6, 2, 5); R(c, '#636a96', 13, 6, 2, TEXEL);
      R(c, 'rgba(255,246,222,0.16)', 4, 3, 8, 1); cs(c, 3, 14, 10);
    }),
    chairDown: make(16, 16, (c) => {
      P(c, 3, 0, 10, 4, '#3a3f5c'); P(c, 2, 3, 12, 8, '#4b5178'); R(c, OL, 6, 11, 4, 2); R(c, OL, 3, 13, 4, 1); R(c, OL, 9, 13, 4, 1);
      R(c, '#25283a', 1, 3, 2, 5); R(c, '#636a96', 1, 3, 2, TEXEL);
      R(c, '#25283a', 13, 3, 2, 5); R(c, '#636a96', 13, 3, 2, TEXEL);
      R(c, 'rgba(255,246,222,0.16)', 3, 4, 10, 1); cs(c, 3, 13, 10);
    }),
    sofa3Down: sofa(48, false, '#2f6670', '#3f8795', '#57a5b3'),
    sofa2Up: sofa(32, true, '#7a4455', '#9c5a6e', '#b87388'),
    coffeeTable: make(32, 16, (c) => {
      P(c, 1, 3, 30, 9, '#a8744a'); R(c, '#c18c5e', 2, 4, 28, 1);
      grain(c, rnd, 3, 5, 26, 3, 'rgba(140,93,54,0.36)', 'rgba(255,246,222,0.09)', 14);
      sheen(c, 3, 4, 14, 0.13);
      P(c, 3, 11, 3, 5, '#6b4429'); P(c, 26, 11, 3, 5, '#6b4429');
      // Magazine/book stack on left + centered porcelain saucer & coffee mug on right
      R(c, '#c05a4a', 6, 5, 7, 4); R(c, '#e8e0d0', 7, 6, 4, 1);
      R(c, 'rgba(10,6,16,0.22)', 19, 8.5, 6, 1.5);
      R(c, '#d7dde6', 19, 5.5, 6, 4); R(c, '#b1b9c7', 20, 6.5, 4, 2.5);
      R(c, '#1d1722', 20, 5, 4, 3.5);
      R(c, '#f2ece0', 20.5, 5.5, 3, 2.5);
      R(c, '#c8bfb0', 22, 6.5, 1.5, 1.5);
      R(c, '#1d1722', 24, 6, 1, 1.5); R(c, '#f2ece0', 24, 6.5, 0.5, 0.5);
      R(c, '#3b1e10', 21, 5.5, 2, 1);
      R(c, '#7d4a2a', 21, 5.5, 1, 0.5);
      cs(c, 2, 14, 28);
    }),
    plant,
    whiteboard: make(64, 52, (c) => {
      P(c, 0, 0, 64, 38, '#e9edf2'); R(c, '#c7ccd6', 0, 37, 64, 1);
      dither(c, 'rgba(160,170,190,0.20)', 1, 32, 62, 5);
      R(c, '#d9534f', 5, 6, 24, 1); R(c, '#4f86c6', 5, 10, 40, 1); R(c, '#4f86c6', 5, 13, 30, 1);
      R(c, '#d9a441', 12, 16, 10, 1); R(c, '#5aa469', 40, 15, 18, 10); R(c, '#e9edf2', 41, 16, 16, 8); R(c, '#2b2f3a', 5, 19, 20, 1);
      R(c, '#8c8f99', 8, 25, 16, 1); R(c, '#8c8f99', 34, 23, 20, 1); R(c, '#8c8f99', 8, 30, 22, 1);
      B(c, 8, 38, 3, 14, '#555a6b'); B(c, 53, 38, 3, 14, '#555a6b');
      cs(c, 6, 51, 52);
    }),
    // Pantry dining table: 4 seat settings on a 4-tile top, so its footprint
    // matches the 8-seat meeting table's per-seat scale without overhanging.
    diningTable: make(32, 20, (c) => {
      P(c, 0, 4, 32, 9, '#a8744a'); R(c, '#c18c5e', 1, 5, 30, 1); dither(c, '#8f5f3a', 1, 10, 30, 3);
      grain(c, rnd, 2, 6, 28, 3, 'rgba(140,93,54,0.38)', 'rgba(255,246,222,0.09)', 16);
      sheen(c, 2, 5, 16, 0.13);
      R(c, '#8a5a34', 2, 9, 28, 2);
      R(c, '#e8e0d0', 4, 6, 6, 3); R(c, '#e8e0d0', 22, 6, 6, 3);
      R(c, '#4f86c6', 11.5, 6.5, 3, 2.5); R(c, '#7eb4ec', 12, 6.5, 2, 1);
      R(c, '#d9a441', 17.5, 6.5, 3, 2.5); R(c, '#593318', 18, 6.5, 2, 1);
      P(c, 1, 13, 30, 3, '#6b4429'); P(c, 3, 16, 4, 2, '#6b4429'); P(c, 25, 16, 4, 2, '#6b4429');
      cs(c, 2, 17, 28);
    }),
    meetingTable: make(64, 36, (c) => {
      P(c, 0, 3, 64, 25, '#a8744a'); R(c, '#c18c5e', 2, 4, 60, 1); dither(c, '#8f5f3a', 1, 23, 62, 4);
      grain(c, rnd, 3, 5, 58, 5, 'rgba(140,93,54,0.36)', 'rgba(255,246,222,0.09)', 40);
      sheen(c, 4, 4, 30, 0.13);
      P(c, 2, 27, 60, 5, '#6b4429'); P(c, 4, 32, 4, 2, '#6b4429'); P(c, 56, 32, 4, 2, '#6b4429');
      P(c, 10, 8, 10, 6, '#2b2f3a'); R(c, '#4aa3d8', 11, 9, 8, 3); dither(c, '#6fc0e8', 11, 11, 8, 2);
      P(c, 44, 8, 10, 6, '#2b2f3a'); R(c, '#4aa3d8', 45, 9, 8, 3); dither(c, '#6fc0e8', 45, 11, 8, 2);
      R(c, '#e9edf2', 28, 12, 8, 6);
      R(c, '#1d1722', 22.5, 17, 4, 3.5); R(c, '#f2ece0', 23, 17.5, 3, 2.5); R(c, '#3b1e10', 23.5, 17.5, 2, 1); R(c, '#f2ece0', 26.5, 18.5, 0.5, 1);
      R(c, '#1d1722', 39.5, 17, 4, 3.5); R(c, '#f2ece0', 40, 17.5, 3, 2.5); R(c, '#3b1e10', 40.5, 17.5, 2, 1); R(c, '#f2ece0', 43.5, 18.5, 0.5, 1);
      cs(c, 2, 33, 60);
    }),
    bookshelf: make(32, 44, (c) => {
      P(c, 0, 0, 32, 44, '#6b4429');
      const cols = ['#c05a4a', '#4f86c6', '#d9a441', '#5aa469', '#8a6fc6', '#e8e0d0'];
      for (let i = 0; i < 3; i++) {
        R(c, '#2b1d14', 2, 2 + i * 14, 28, 12);
        dither(c, 'rgba(0,0,0,0.30)', 2, 9 + i * 14, 28, 5);
        for (let x = 3; x < 28;) { const bw = 2 + Math.floor(rnd() * 3), bh = 7 + Math.floor(rnd() * 4); R(c, cols[Math.floor(rnd() * cols.length)], x, 14 + i * 14 - bh, bw, bh); x += bw + 1; }
        R(c, '#8a5a34', 2, 13 + i * 14, 28, 2);
      }
      cs(c, 1, 43, 30);
    }),
    cabinet: make(16, 36, (c) => {
      P(c, 0, 0, 16, 36, '#6c7284'); P(c, 2, 2, 12, 14, '#8a91a6'); P(c, 2, 19, 12, 14, '#8a91a6');
      dither(c, '#5a6072', 3, 12, 10, 3); dither(c, '#5a6072', 3, 29, 10, 3);
      R(c, OL, 6, 15, 4, 1); R(c, OL, 6, 32, 4, 1);
      cs(c, 1, 35, 14);
    }),
    fridge: make(16, 38, (c) => {
      P(c, 0, 0, 16, 38, '#cfd6e0'); R(c, OL, 1, 14, 14, 1); R(c, '#777e8f', 12, 5, 2, 6); R(c, '#777e8f', 12, 18, 2, 8); R(c, '#d9534f', 4, 4, 3, 3);
      sheen(c, 2, 2, 2, 0.30); sheen(c, 2, 16, 2, 0.22);
      dither(c, 'rgba(150,164,186,0.35)', 2, 25, 12, 10); cs(c, 1, 37, 14);
    }),
    dispenser: make(16, 30, (c) => {
      P(c, 3, 0, 10, 12, '#7ec8f0'); R(c, '#bfe6fa', 4, 1, 3, 8); dither(c, '#a8dcf6', 6, 8, 6, 3);
      P(c, 2, 12, 12, 18, '#dfe5ee');
      R(c, '#3b82c4', 5, 18, 2, 2); R(c, '#d9534f', 9, 18, 2, 2); R(c, '#555a6b', 4, 25, 8, 2);
      cs(c, 3, 29, 10);
    }),
    storageTable: make(48, 22, (c) => {
      P(c, 5, 0, 13, 8, '#555a6b'); R(c, '#9ad6f5', 7, 2, 7, 4); dither(c, '#c9ecff', 7, 4, 7, 2);
      P(c, 30, 0, 8, 8, '#2b2f3a'); R(c, '#d9534f', 32, 2, 2, 2);
      P(c, 0, 4, 48, 8, '#a8744a'); P(c, 1, 12, 46, 10, '#6b4429');
      grain(c, rnd, 2, 5, 44, 3, 'rgba(140,93,54,0.36)', 'rgba(255,246,222,0.09)', 24);
      sheen(c, 2, 5, 20, 0.12);
      R(c, '#8a5a34', 3, 14, 20, 6); R(c, '#8a5a34', 25, 14, 20, 6);
      dither(c, '#4a2f1c', 3, 18, 20, 3); dither(c, '#4a2f1c', 25, 18, 20, 3);
      cs(c, 2, 21, 44);
    }),
    serverRack: make(16, 38, (c) => {
      P(c, 0, 0, 16, 38, '#2b2f3a');
      R(c, '#343746', 1, 1, 14, 36);
      dither(c, 'rgba(255,246,222,0.04)', 1, 1, 14, 8);
      for (let i = 0; i < 4; i++) {
        const y = 2 + i * 9;
        B(c, 2, y, 12, 8, '#1d1722');
        R(c, '#252838', 3, y + 1, 10, 6);
        R(c, '#4aa3d8', 3, y + 2, 3, 1);
        R(c, '#4aa3d8', 3, y + 4, 5, 1);
        R(c, '#555a6b', 3, y + 6, 8, 1);
        R(c, '#555a6b', 12, y + 2, 1, 1);
        // Perforated faceplate: one texel vents, so the unit reads as hardware.
        for (let v = 4; v < 11; v += 2) R(c, 'rgba(10,6,16,0.55)', v, y + 6, 1, TEXEL);
      }
      R(c, OL, 1, 1, 14, 1);
      R(c, OL, 1, 37, 14, 1);
      sheen(c, 2, 1, 12, 0.10);
      cs(c, 1, 37, 14);
    }),
    // Precision cooling unit (CRAC) for the NOC: louvered cabinet with a cyan
    // readout, 2 tiles wide x 4 tiles tall at the 2x prop scale.
    crac: make(16, 32, (c) => {
      P(c, 0, 0, 16, 32, '#b9bfcc');
      R(c, '#cfd5e0', 1, 1, 14, 1);
      sheen(c, 2, 1, 12, 0.22);
      P(c, 1, 3, 14, 20, '#8f96a5');
      for (let i = 0; i < 9; i++) R(c, '#6f7686', 2, 4 + i * 2, 12, 1);
      // Louver lip: a lit edging under each slat gives the grille depth.
      for (let i = 0; i < 9; i++) R(c, 'rgba(255,246,222,0.10)', 2, 5 + i * 2, 12, TEXEL);
      dither(c, 'rgba(70,78,94,0.30)', 2, 18, 12, 5);
      P(c, 1, 24, 14, 6, '#3a3f4c');
      R(c, '#4aa3d8', 3, 26, 4, 2); R(c, '#5aa469', 9, 26, 2, 2);
      R(c, 'rgba(140,214,255,0.18)', 3, 25, 4, 1);
      R(c, '#6b7280', 2, 21, 12, 1);
      R(c, OL, 1, 30, 14, 1);
      cs(c, 1, 31, 14);
    }),
    // UPS battery cabinet: dark chassis, amber charge LED, blue load LED.
    ups: make(16, 16, (c) => {
      P(c, 0, 0, 16, 16, '#2b2f3a');
      R(c, '#3a3f4c', 1, 1, 14, 1);
      B(c, 2, 4, 12, 5, '#1d1722');
      R(c, '#d9a441', 3, 5, 3, 2); R(c, '#4aa3d8', 7, 5, 3, 2);
      R(c, '#555a6b', 2, 10, 12, 1); R(c, '#555a6b', 2, 12, 8, 1);
      dither(c, 'rgba(0,0,0,0.25)', 2, 12, 12, 3);
      R(c, OL, 1, 14, 14, 1);
      cs(c, 1, 15, 14);
    }),
    // Wall-mounted patch panel / access switch: 2 tiles wide, 1 tile tall.
    switchBox: make(16, 8, (c) => {
      P(c, 0, 0, 16, 8, '#343746');
      R(c, '#3f4453', 1, 1, 14, 1);
      for (let i = 0; i < 6; i++) R(c, '#4aa3d8', 2 + i * 2, 3, 1, 1);
      for (let i = 0; i < 6; i++) R(c, '#5aa469', 2 + i * 2, 5, 1, 1);
      R(c, OL, 1, 7, 14, 1);
    }),
    floorLamp: lamps.floorLamp,
    deskLamp: lamps.deskLamp,
    wallSconce: lamps.wallSconce,
    partitionH: make(16, 18, (c) => {
      // Top aluminum transom cap (depth from elevated top-down viewpoint)
      R(c, FRAME_DARK, 0, 0, 16, 1);
      R(c, FRAME_EDGE, 0, 1, 16, 1);
      R(c, 'rgba(220,236,252,0.32)', 0, 1, 16, TEXEL);
      R(c, '#2e3344', 0, 2, 16, 1);
      // Upright tinted glass pane (12 art px vertical face)
      R(c, GLASS_TINT, 0, 3, 16, 12);
      R(c, 'rgba(196,242,255,0.14)', 0, 3, 16, 3);
      R(c, 'rgba(54,104,126,0.16)', 0, 12, 16, 3);
      // Diagonal pixel glass reflections
      for (let i = 0; i < 6; i++) {
        R(c, GLASS_SHEEN, 2 + i, 4 + i, 2, 1);
        R(c, 'rgba(255,255,255,0.22)', 10 + Math.floor(i / 2), 5 + i, 1, 1);
      }
      R(c, GLASS_SPARK, 6, 6, 1, 3);
      R(c, GLASS_SPARK, 12, 7, 1, 2);
      // Vertical bay mullions
      R(c, FRAME_DARK, 0, 3, TEXEL, 12);
      R(c, FRAME_EDGE, TEXEL, 3, TEXEL, 12);
      R(c, FRAME_DARK, 15.5, 3, TEXEL, 12);
      // Floor sill track + soft ground contact shadow
      R(c, FRAME_EDGE, 0, 15, 16, 1);
      R(c, 'rgba(232,248,255,0.24)', 0, 15, 16, TEXEL);
      R(c, FRAME_DARK, 0, 16, 16, 1);
      R(c, 'rgba(10,8,20,0.24)', 0, 17, 16, 1);
    }),
    partitionV: make(10, 16, (c) => {
      // Side glass partition: top rail ridge + slanted inner glass face + floor shadow
      R(c, FRAME_DARK, 0, 0, 1, 16);
      R(c, FRAME_LIGHT, 1, 0, 2, 16);
      R(c, 'rgba(220,236,252,0.34)', 1, 0, TEXEL, 16);
      R(c, '#2e3344', 3, 0, TEXEL, 16);
      // Translucent glass panel visible beside the rail
      R(c, GLASS_TINT, 3.5, 0, 5, 16);
      R(c, 'rgba(196,242,255,0.16)', 3.5, 0, 1.5, 16);
      R(c, GLASS_SHEEN, 4.5, 2, 1, 4);
      R(c, GLASS_SHEEN, 6, 9, 1, 4);
      R(c, GLASS_SPARK, 5, 4, 1, 2);
      R(c, GLASS_SPARK, 6.5, 10, 1, 2);
      // Horizontal mullion joints at tile seams
      R(c, FRAME_DARK, 3.5, 0, 5, TEXEL);
      R(c, FRAME_EDGE, 3.5, 15.5, 5, TEXEL);
      // Floor track + soft drop shadow on the right edge
      R(c, FRAME_DARK, 8.5, 0, TEXEL, 16);
      R(c, 'rgba(10,8,20,0.20)', 9, 0, 1, 16);
    }),
    partitionHHalf: make(8, 18, (c) => {
      R(c, FRAME_DARK, 0, 0, 8, 1);
      R(c, FRAME_EDGE, 0, 1, 8, 1);
      R(c, 'rgba(220,236,252,0.32)', 0, 1, 8, TEXEL);
      R(c, '#2e3344', 0, 2, 8, 1);
      R(c, GLASS_TINT, 0, 3, 8, 12);
      R(c, 'rgba(196,242,255,0.14)', 0, 3, 8, 3);
      R(c, 'rgba(54,104,126,0.16)', 0, 12, 8, 3);
      for (let i = 0; i < 4; i++) R(c, GLASS_SHEEN, 1 + i, 5 + i, 1.5, 1);
      R(c, GLASS_SPARK, 4, 6, 1, 3);
      R(c, FRAME_DARK, 0, 3, TEXEL, 12);
      R(c, FRAME_DARK, 7.5, 3, TEXEL, 12);
      R(c, FRAME_EDGE, 0, 15, 8, 1);
      R(c, 'rgba(232,248,255,0.24)', 0, 15, 8, TEXEL);
      R(c, FRAME_DARK, 0, 16, 8, 1);
      R(c, 'rgba(10,8,20,0.24)', 0, 17, 8, 1);
    }),
    partitionCorner: make(10, 18, (c) => {
      // Corner aluminum stanchion + top cap meeting horizontal and vertical glass
      R(c, FRAME_DARK, 0, 0, 10, 1);
      R(c, FRAME_EDGE, 0, 1, 10, 1);
      R(c, 'rgba(220,236,252,0.34)', 1, 1, 8, TEXEL);
      R(c, '#2e3344', 0, 2, 10, 1);
      R(c, FRAME_DARK, 0, 0, 1, 17);
      R(c, FRAME_LIGHT, 1, 1, 2, 15);
      R(c, GLASS_TINT, 3, 3, 6, 12);
      R(c, GLASS_SHEEN, 4, 5, 2, 3);
      R(c, GLASS_SPARK, 6, 7, 1, 2);
      R(c, FRAME_EDGE, 0, 15, 10, 1);
      R(c, FRAME_DARK, 0, 16, 10, 1);
      R(c, 'rgba(10,8,20,0.24)', 0, 17, 10, 1);
    }),
    doorH: make(48, 16, (c) => {
      R(c, '#343746', 0, 4, 48, 12);
      R(c, '#d7aa5d', 1, 5, 46, 10);
      R(c, '#355d67', 2, 6, 44, 8);
      R(c, 'rgba(230,255,255,0.38)', 4, 7, 14, 4);
      R(c, '#e8c67a', 36, 8, 3, 2);
      R(c, '#a98b54', 0, 4, 48, 1);
    }),
    doorV: make(16, 48, (c) => {
      R(c, '#343746', 4, 0, 12, 48);
      R(c, '#d7aa5d', 5, 1, 10, 46);
      R(c, '#355d67', 6, 2, 8, 44);
      R(c, 'rgba(230,255,255,0.38)', 7, 5, 3, 14);
      R(c, '#e8c67a', 6, 34, 3, 2);
      R(c, '#a98b54', 4, 0, 1, 48);
    }),
  };
}

// ---------- Characters ----------
const SKINS = ['#f1c6a0', '#d9a273', '#a8744a', '#f4d2b0', '#8c5a3a'];
const HAIRS = ['#2b1d14', '#4a2f1c', '#1a1a24', '#7a4a24', '#c9a24a', '#3a2a4a'];
const PANTS = ['#2b3350', '#3a3a44', '#4a3a2a', '#2c3d46'];
const TIES = ['#253048', '#5e2436', '#28453a', '#4a3248'];
export const makeLook = (
  shirt: string,
  i: number,
  accessory: LookAccessory = 'none',
  hairStyle: LookHair = 'flat',
): Look => ({
  skin: SKINS[i % SKINS.length],
  hair: HAIRS[(i * 2 + 1) % HAIRS.length],
  shirt,
  pants: PANTS[i % PANTS.length],
  accessory,
  hairStyle,
  hairVariant: (i * 3 + 1) % 8,
  outfit: i % 4,
  bottom: i % 3 === 1 ? 'skirt' : 'trousers',
});

/** Frames per animation: a four-beat stride and a four-beat breath. */
export const CHAR_IDLE_FRAMES = 4;
export const CHAR_WALK_FRAMES = 4;
export const CHAR_SIT_FRAMES = 4;
export const CHAR_H = 24;
/** Extra height (art px) below the seat anchor so downward-facing sitters show dangling legs and shoes. */
export const CHAR_SIT_DOWN_H = 27;
/** Canvas dimensions & hip-contact Y baseline (art px) for 3/4 isometric seated sprites. */
export const CHAR_ISO_SIT_W = 22;
export const CHAR_ISO_SIT_H = 27;
export const CHAR_ISO_SIT_SEAT_Y = 21;
/**
 * Torso lift per idle frame, in art px. The legs stay planted, so the chest and
 * head rise a pixel and settle back: a breath, not a hop.
 */
const IDLE_BOB = [0, -1, -1, 0];
/** Arm x position per walk beat when the agent faces sideways. */
const SIDE_ARM = [6, 3, 6, 9];
/** Shoulder swing per walk beat when the agent faces the camera or away. */
const FRONT_ARM = [0, 1, 0, -1];

function drawClassicChar(c: Ctx, L: Look, dir: D3, pose: number, sit: boolean, bob = 0, hideLegs = false) {
  const y0 = sit ? 4 : 0;
  // Every torso part rides the breath; the legs below never leave the floor.
  const ty = y0 + bob;
  const leg = (x: number) => {
    R(c, OL, x, 17, 4, 7);
    R(c, L.pants, x + 1, 17, 2, 5);
    R(c, 'rgba(255,246,222,0.08)', x + 1, 18, 1, 3);
    R(c, '#2a2230', x + 1, 22, 2, 1);
    R(c, 'rgba(255,246,222,0.18)', x + 1, 22, 1, TEXEL);
  };
  if (!sit) {
    const lift = (x: number, up: boolean) => {
      if (up) {
        R(c, OL, x, 17, 4, 6);
        R(c, L.pants, x + 1, 17, 2, 4);
        R(c, '#2a2230', x + 1, 21, 2, 1);
        R(c, 'rgba(255,246,222,0.18)', x + 1, 21, 1, TEXEL);
      } else leg(x);
    };
    // Sideways: the leg pair spreads on the contact beats and closes on the
    // pass beat, which is what sells the stride from profile.
    if (dir === 'left' || dir === 'right') {
      if (pose === 1) { leg(3); leg(9); } else if (pose === 2) { leg(6); leg(7); } else if (pose === 3) { leg(2); leg(10); } else { leg(5); leg(8); }
    } else { lift(4, pose === 1); lift(9, pose === 3); }
  }
  const th = sit ? (dir === 'down' ? 7 : 8) : 9;
  B(c, 3, 9 + ty, 10, th, L.shirt);
  // Shirt bevel: lit shoulder line, subtle collar V-notch when facing camera, plus a dithered hem.
  R(c, 'rgba(255,246,222,0.18)', 4, 10 + ty, 8, 1);
  if (dir === 'down') R(c, L.skin, 7, 10 + ty, 2, 1);
  dither(c, 'rgba(16,10,26,0.20)', 4, 12 + ty, 8, th - 3);
  if (sit) {
    if (dir === 'down') {
      R(c, OL, 3, 20, 10, 2);
      R(c, L.pants, 4, 20, 8, 1);
      if (!hideLegs) {
        const sitLeg = (x: number) => {
          R(c, OL, x, 21, 4, 6);
          R(c, L.pants, x + 1, 21, 2, 4);
          R(c, 'rgba(255,246,222,0.12)', x + 1, 21, 2, 1);
          R(c, '#2a2230', x + 1, 25, 2, 1);
          R(c, 'rgba(255,246,222,0.20)', x + 1, 25, 1, TEXEL);
        };
        sitLeg(4);
        sitLeg(9);
      }
    } else {
      // Seated facing up: keep hips strictly tucked behind chairUp cushion (y <= 19)
      R(c, OL, 5, 17, 6, 2);
      R(c, L.pants, 6, 17, 4, 1);
    }
  }
  // lengan
  if (dir === 'left' || dir === 'right') {
    // The right-facing arm is the left one mirrored around the 16 px sprite.
    const swing = SIDE_ARM[pose % SIDE_ARM.length];
    const ax = dir === 'right' ? 12 - swing : swing;
    B(c, ax, 10 + ty, 4, 7, L.shirt); R(c, 'rgba(255,246,222,0.14)', ax + 1, 11 + ty, 2, TEXEL); R(c, L.skin, ax + 1, 15 + ty, 2, 1);
  }
  else if (sit && dir === 'up') {
    // Forearms/hands reach forward onto the desk keyboard clear of head & chairUp backrest
    const tapL = [0, -1, 0, -0.5][pose % 4];
    const tapR = [-1, 0, -0.5, 0][pose % 4];
    R(c, OL, 1.5, 6.5 + tapL, 2.0, 3.0);
    R(c, L.shirt, 2.0, 7.5 + tapL, 1.0, 1.5);
    R(c, L.skin, 2.0, 7.0 + tapL, 1.0, 1.0);
    R(c, OL, 12.5, 6.5 + tapR, 2.0, 3.0);
    R(c, L.shirt, 13.0, 7.5 + tapR, 1.0, 1.5);
    R(c, L.skin, 13.0, 7.0 + tapR, 1.0, 1.0);
  }
  else if (sit && dir === 'down' && hideLegs) {
    B(c, 1, 10 + ty, 3, 5, L.shirt); B(c, 12, 10 + ty, 3, 5, L.shirt);
    R(c, 'rgba(255,246,222,0.14)', 2, 11 + ty, 1, TEXEL); R(c, 'rgba(255,246,222,0.14)', 13, 11 + ty, 1, TEXEL);
    R(c, L.skin, 2, 14 + ty, 1, 1); R(c, L.skin, 13, 14 + ty, 1, 1);
  }
  else {
    const sw = FRONT_ARM[pose % FRONT_ARM.length];
    B(c, 1, 10 + ty + sw, 3, 7, L.shirt); B(c, 12, 10 + ty - sw, 3, 7, L.shirt);
    R(c, 'rgba(255,246,222,0.14)', 2, 11 + ty + sw, 1, TEXEL); R(c, 'rgba(255,246,222,0.14)', 13, 11 + ty - sw, 1, TEXEL);
    R(c, L.skin, 2, 16 + ty + sw, 1, 1); R(c, L.skin, 13, 16 + ty - sw, 1, 1);
  }
  // kepala
  B(c, 3, ty, 10, 9, L.skin);
  R(c, 'rgba(255,246,222,0.14)', 4, 1 + ty, 8, 1);
  dither(c, 'rgba(120,70,40,0.16)', 4, 6 + ty, 8, 3);
  const style = L.hairStyle ?? 'flat';
  const hairCol = style === 'cap' ? '#2d689c' : L.hair;
  if (dir === 'down') {
    if (style !== 'none') {
      R(c, hairCol, 4, 1 + ty, 8, style === 'cap' ? 3 : 3);
      if (style === 'spike') {
        R(c, hairCol, 5, ty, 2, 1); R(c, hairCol, 9, ty, 2, 1);
      } else if (style === 'side') {
        R(c, hairCol, 4, 4 + ty, 2, 2); R(c, hairCol, 11, 4 + ty, 1, 1);
      } else if (style === 'cap') {
        R(c, '#1d456b', 3, 3 + ty, 10, 1);
      } else {
        R(c, hairCol, 4, 4 + ty, 1, 2); R(c, hairCol, 11, 4 + ty, 1, 2);
      }
      R(c, 'rgba(255,246,222,0.16)', 5, 1 + ty, 6, TEXEL);
    }
    R(c, OL, 5, 5 + ty, 1, 2); R(c, OL, 10, 5 + ty, 1, 2); R(c, '#b0605a', 7, 7 + ty, 2, 1);
  } else if (dir === 'up') {
    if (style !== 'none') {
      R(c, hairCol, 4, 1 + ty, 8, style === 'cap' ? 6 : 7);
      if (style === 'spike') { R(c, hairCol, 5, ty, 2, 1); R(c, hairCol, 9, ty, 2, 1); }
      R(c, 'rgba(255,246,222,0.14)', 5, 1 + ty, 6, TEXEL);
      R(c, 'rgba(16,10,26,0.20)', 4, 6 + ty, 8, 2);
    }
  } else if (dir === 'right') {
    if (style !== 'none') {
      R(c, hairCol, 4, 1 + ty, 8, 3);
      R(c, hairCol, 4, 3 + ty, 4, style === 'cap' ? 3 : 5);
      if (style === 'cap') R(c, '#1d456b', 8, 3 + ty, 5, 1);
      if (style === 'spike') R(c, hairCol, 6, ty, 3, 1);
      R(c, 'rgba(255,246,222,0.16)', 5, 1 + ty, 6, TEXEL);
    }
    R(c, OL, 10, 5 + ty, 1, 2);
  } else {
    if (style !== 'none') {
      R(c, hairCol, 4, 1 + ty, 8, 3);
      R(c, hairCol, 8, 3 + ty, 4, style === 'cap' ? 3 : 5);
      if (style === 'cap') R(c, '#1d456b', 3, 3 + ty, 5, 1);
      if (style === 'spike') R(c, hairCol, 7, ty, 3, 1);
      R(c, 'rgba(255,246,222,0.16)', 5, 1 + ty, 6, TEXEL);
    }
    R(c, OL, 5, 5 + ty, 1, 2);
  }
  // Avatar accessories echoed onto world sprites (glasses / headset)
  if (L.accessory === 'glasses') {
    if (dir === 'down') {
      R(c, '#1d1722', 4, 5 + ty, 3, TEXEL);
      R(c, '#1d1722', 9, 5 + ty, 3, TEXEL);
      R(c, '#1d1722', 7, 5.5 + ty, 2, TEXEL);
      R(c, 'rgba(154,214,245,0.65)', 5, 5.5 + ty, 1, TEXEL);
      R(c, 'rgba(154,214,245,0.65)', 10, 5.5 + ty, 1, TEXEL);
    } else if (dir === 'right') {
      R(c, '#1d1722', 9, 5 + ty, 3, TEXEL);
      R(c, 'rgba(154,214,245,0.65)', 10, 5.5 + ty, 1, TEXEL);
    } else if (dir === 'left') {
      R(c, '#1d1722', 4, 5 + ty, 3, TEXEL);
      R(c, 'rgba(154,214,245,0.65)', 5, 5.5 + ty, 1, TEXEL);
    }
  } else if (L.accessory === 'headset') {
    R(c, '#343746', 3, 1 + ty, 10, TEXEL);
    R(c, '#5fd068', 3, 4 + ty, 1, 3);
    R(c, '#5fd068', 12, 4 + ty, 1, 3);
    if (dir === 'down') R(c, '#4aa3d8', 3, 7 + ty, 3, TEXEL);
  }
}

type ChibiHairKind =
  | 'none'
  | 'cap'
  | 'curtainBob'
  | 'ponytail'
  | 'twinBuns'
  | 'wavyLong'
  | 'animeSpikes'
  | 'ahogeMessy'
  | 'curlyPuff'
  | 'tousledSpikes'
  | 'sideSwoop'
  | 'longLocks'
  | 'sleekPart'
  | 'asymBob';

function resolveChibiHair(L: Look): ChibiHairKind {
  const hs = L.hairStyle ?? 'flat';
  if (hs === 'none') return 'none';
  if (hs === 'cap') return 'cap';
  const v = (L.hairVariant ?? L.outfit ?? 0) & 3;
  if (hs === 'flat') return (['curtainBob', 'ponytail', 'twinBuns', 'wavyLong'] as const)[v];
  if (hs === 'spike') return (['animeSpikes', 'ahogeMessy', 'curlyPuff', 'tousledSpikes'] as const)[v];
  return (['sideSwoop', 'longLocks', 'sleekPart', 'asymBob'] as const)[v];
}

/**
 * Expressive 2-head Chibi renderer on the 16x24 (16x27 sit-down) art-px grid
 * with 0.5 art-px (`TEXEL`) precision. Distinct from Classic Pixel in:
 * - Big rounded chibi head (~50% height), big sparkling anime eyes & blush
 * - Petite compact torso + stubby legs + distinct Office / Suit / Casual wear
 * - 12+ varied chibi hair silhouettes (buns, ponytails, curls, spikes, locks, etc.)
 * - High-bounce 4-beat trot walk with foot kick, head sway, and hair lag
 */
function drawChibiChar(
  c: Ctx,
  L: Look,
  dir: D3,
  pose: number,
  sit: boolean,
  _bob: number,
  isIdle: boolean,
  charStyle: Exclude<CharacterStyle, 'classic'>,
  hideLegs = false,
) {
  const T = TEXEL;
  const side = dir === 'left' || dir === 'right';
  const flip = dir === 'left';
  const px = (x: number, w: number) => (flip ? 16 - x - w : x);
  const span = (col: string, x: number, y: number, w: number, h: number) => {
    R(c, OL, x - T, y - T, w + 2 * T, h + 2 * T);
    R(c, col, x, y, w, h);
  };

  // --- Motion & Bounce Physics ---
  const isWalk = !sit && !isIdle;
  const walkBob = isWalk ? ([0, -0.5, 0, -0.5][pose % 4]) : 0;
  const idleBob = isIdle ? ([0, -0.5, -0.5, 0][pose % 4]) : 0;
  const sitBob = sit && dir === 'up' && pose % 4 === 2 ? 0.5 : 0;
  const y0 = sit ? 3.5 : 0;
  const ty = y0 + (isWalk ? walkBob : isIdle ? idleBob : sitBob);
  const hairLag = isWalk
    ? ([0, 0.5, 0, 0.5][pose % 4])
    : isIdle && pose % 4 === 1
      ? 0.5
      : 0;
  const headSway = 0;
  const leanX = 0;
  const blink = isIdle && pose % 4 === 2;

  const outfit =
    charStyle === 'executive'
      ? 1
      : charStyle === 'casual'
        ? 3
        : (L.outfit ?? 0) % 4;
  const isSkirt = L.bottom === 'skirt' && (charStyle !== 'executive' || outfit !== 1 || (L.outfit ?? 0) % 2 === 1);
  const skirtCol = charStyle === 'executive' ? '#25293b' : L.pants;
  const legCol = charStyle === 'executive' ? '#25293b' : L.pants;
  const skinOrTights = charStyle === 'executive' ? '#2d293a' : L.skin;
  const shoeCol = charStyle === 'casual' ? '#3b4b66' : charStyle === 'executive' ? '#1b1622' : '#2a2030';
  const tieCol = TIES[(outfit + (L.hair.charCodeAt(1) || 0)) % TIES.length];
  const innerCol = '#f4f1ea';

  const drawShoe = (x: number, y: number, w: number) => {
    R(c, OL, x - T, y - T, w + 2 * T, 1.5 + 2 * T);
    R(c, shoeCol, x, y, w, 1.5);
    if (charStyle === 'casual') {
      // Chunky white sneaker sole + toe cap
      R(c, '#f0ede4', x, y + 1.0, w, T);
      R(c, 'rgba(255,255,255,0.45)', x + T, y, T, T);
    } else {
      R(c, 'rgba(255,246,222,0.28)', x + T, y, w - 1.0, T);
    }
  };

  // --- 1. Stubby Chibi Legs, Flared Skirts & Rounded Shoes ---
  if (!sit) {
    if (side) {
      // Smooth continuous 4-beat chibi walk cycle tightly anchored under the hips
      const drawSideLeg = (lx: number, footY: number, col: string, isDark: boolean) => {
        const lyTop = (isSkirt ? 18.5 : 16.5) + ty;
        const len = Math.max(1.5, footY - lyTop);
        R(c, OL, lx - T, lyTop, 2.0 + 2 * T, len + T);
        R(c, col, lx, lyTop, 2.0, len);
        if (isDark) R(c, 'rgba(12,8,18,0.26)', lx, lyTop, 2.0, len);
        drawShoe(lx, footY, 2.5);
      };
      const col = isSkirt ? skinOrTights : legCol;
      if (isWalk) {
        // Near leg: 8.0 (plant) -> 7.0 (pass support) -> 6.0 (back) -> 7.5 (pass lift)
        // Far leg:  6.0 (back)  -> 7.5 (pass lift)    -> 8.0 (plant) -> 7.0 (pass support)
        const p = pose % 4;
        if (p === 0) {
          drawSideLeg(px(6.0, 2.0), 22.0, col, true);
          drawSideLeg(px(8.0, 2.0), 22.0, col, false);
        } else if (p === 1) {
          drawSideLeg(px(7.5, 2.0), 21.0, col, true);
          drawSideLeg(px(7.0, 2.0), 22.0, col, false);
        } else if (p === 2) {
          drawSideLeg(px(8.0, 2.0), 22.0, col, true);
          drawSideLeg(px(6.0, 2.0), 22.0, col, false);
        } else {
          drawSideLeg(px(7.0, 2.0), 22.0, col, true);
          drawSideLeg(px(7.5, 2.0), 21.0, col, false);
        }
      } else {
        drawSideLeg(px(6.5, 2.0), 22.0, col, true);
        drawSideLeg(px(7.5, 2.0), 22.0, col, false);
      }
      if (isSkirt) {
        R(c, OL, px(4.5, 6.5), 16.0 + ty, 6.5, 3.5);
        R(c, skirtCol, px(5.0, 5.5), 16.5 + ty, 5.5, 2.5);
        R(c, 'rgba(16,10,26,0.22)', px(5.0, 5.5), 18.5 + ty, 5.5, T);
      }
    } else {
      // Front/back chibi legs
      const drawFrontLeg = (lx: number, footY: number, lifted: boolean, col: string) => {
        const lyTop = (isSkirt ? 18.5 : 16.5) + ty;
        const len = Math.max(1.5, footY - lyTop);
        R(c, OL, lx - T, lyTop, 2.5 + 2 * T, len + T);
        R(c, col, lx, lyTop, 2.5, len);
        R(c, 'rgba(255,246,222,0.12)', lx + T, lyTop, T, Math.max(T, len - 1));
        drawShoe(lx - T, footY, 3.0);
        if (lifted && dir === 'up') {
          R(c, '#d8d0c4', lx, footY + 0.5, 2.0, 1.0);
        }
      };
      const col = isSkirt ? skinOrTights : legCol;
      if (!isSkirt) {
        R(c, OL, 4.5, 16.5 + ty, 7.0, 2.0);
        R(c, legCol, 5.0, 17.0 + ty, 6.0, 1.0);
      }
      if (isWalk) {
        const p = pose % 4;
        if (p === 0) {
          drawFrontLeg(5.0, 22.0, false, col);
          drawFrontLeg(8.5, 21.0, true, col);
        } else if (p === 1) {
          drawFrontLeg(5.0, 21.5, false, col);
          drawFrontLeg(8.5, 21.5, false, col);
        } else if (p === 2) {
          drawFrontLeg(5.0, 21.0, true, col);
          drawFrontLeg(8.5, 22.0, false, col);
        } else {
          drawFrontLeg(5.0, 21.5, false, col);
          drawFrontLeg(8.5, 21.5, false, col);
        }
      } else {
        drawFrontLeg(5.0, 22.0, false, col);
        drawFrontLeg(8.5, 22.0, false, col);
      }
      if (isSkirt) {
        R(c, OL, 4.0, 16.0 + ty, 8.0, 3.5);
        R(c, skirtCol, 4.5, 16.5 + ty, 7.0, 2.5);
        R(c, 'rgba(16,10,26,0.22)', 4.5, 18.5 + ty, 7.0, T);
        R(c, 'rgba(255,246,222,0.12)', 5.5, 16.5 + ty, 1.0, 2.0);
        R(c, 'rgba(16,10,26,0.16)', 7.75, 17.0 + ty, T, 1.5);
      }
    }
  } else {
    // Seated hips / dangling legs (omit dangling legs behind dining/meeting tables)
    if (dir === 'down') {
      R(c, OL, 4.5, 19.5, 7.0, 2.5);
      R(c, isSkirt ? skirtCol : legCol, 5.0, 20.0, 6.0, 1.5);
      if (!hideLegs) {
        const sitCol = isSkirt ? skinOrTights : legCol;
        for (const lx of [5.0, 8.5]) {
          R(c, OL, lx - T, 21.5, 2.5 + 2 * T, 3.5);
          R(c, sitCol, lx, 21.5, 2.5, 3.0);
          drawShoe(lx - T, 24.5, 3.0);
        }
      }
    } else {
      // Seated facing up: keep hips strictly hidden behind chairUp cushion (no trouser overhang below y=18.5)
      R(c, OL, 5.5, 16.5, 5.0, 2.0);
      R(c, isSkirt ? skirtCol : legCol, 6.0, 17.0, 4.0, 1.0);
    }
  }

  // --- 2. Far Chibi Arm (profile walk only, smoothly counter-swinging) ---
  if (side && isWalk) {
    const p = pose % 4;
    if (p === 0 || p === 2) {
      const fax = px(p === 0 ? 9.0 : 5.0, 2.0);
      R(c, OL, fax - T, 12.5 + ty, 2.0 + 2 * T, 4.5);
      R(c, L.shirt, fax, 13.0 + ty, 2.0, 2.5);
      R(c, 'rgba(16,10,26,0.32)', fax, 13.0 + ty, 2.0, 2.5);
      R(c, L.skin, fax + T, 15.5 + ty, 1.5, 1.0);
    }
  }

  // --- 3. Petite Compact Chibi Torso (y = 12.0..17.5 + ty) ---
  const torsoCol = L.shirt;
  if (side) {
    const tx0 = 5.0 + leanX;
    R(c, OL, px(tx0, 6.0), 12.0 + ty, 6.0, 5.5);
    R(c, torsoCol, px(tx0 + 0.5, 5.0), 12.5 + ty, 5.0, 4.5);
    R(c, 'rgba(255,246,222,0.16)', px(tx0 + 4.0, 1.0), 13.0 + ty, 1.0, 3.5);
    R(c, 'rgba(16,10,26,0.20)', px(tx0 + 0.5, 1.5), 13.0 + ty, 1.5, 3.5);
    if (charStyle === 'executive') {
      R(c, innerCol, px(tx0 + 4.5, 1.0), 12.5 + ty, 1.0, 1.5);
      R(c, '#231c28', px(tx0 + 3.5, 1.0), 13.0 + ty, 1.0, 2.5);
    } else if (charStyle === 'casual') {
      // Cozy hoodie cowl on back of neck
      R(c, OL, px(tx0, 2.5), 11.5 + ty, 2.5, 2.0);
      R(c, torsoCol, px(tx0 + 0.5, 1.5), 12.0 + ty, 1.5, 1.0);
    } else {
      R(c, innerCol, px(tx0 + 4.0, 1.5), 12.5 + ty, 1.5, 1.0);
    }
  } else {
    // Rounded petite chibi shoulders & waist
    R(c, OL, 4.5, 12.0 + ty, 7.0, 1.5);
    R(c, OL, 4.0, 13.0 + ty, 8.0, 4.5);
    R(c, torsoCol, 5.0, 12.5 + ty, 6.0, 1.0);
    R(c, torsoCol, 4.5, 13.5 + ty, 7.0, 3.5);
    R(c, 'rgba(255,246,222,0.20)', 5.0, 12.5 + ty, 6.0, T);
    R(c, 'rgba(16,10,26,0.18)', 4.5, 16.0 + ty, 7.0, 1.0);

    if (dir === 'down') {
      if (charStyle === 'executive') {
        // Tailored Executive Suit: dark notched lapels, white V-shirt, silk tie + pin, pocket square
        R(c, innerCol, 6.5, 12.5 + ty, 3.0, 2.5);
        R(c, innerCol, 7.25, 15.0 + ty, 1.5, 1.0);
        R(c, tieCol, 7.5, 12.5 + ty, 1.0, 3.5);
        R(c, '#e8c67a', 7.5, 14.0 + ty, 1.0, T); // gold tie bar
        R(c, '#231c28', 5.5, 12.5 + ty, 1.5, 3.0); // left lapel
        R(c, '#231c28', 9.0, 12.5 + ty, 1.5, 3.0); // right lapel
        R(c, '#f4f1ea', 5.0, 14.0 + ty, 1.0, T); // pocket square
        R(c, '#e8c67a', 7.5, 16.0 + ty, 1.0, T); // gold jacket button
      } else if (charStyle === 'casual') {
        // Smart Casual: cozy hoodie / open cardigan with white tee + drawstrings
        R(c, innerCol, 6.5, 12.5 + ty, 3.0, 1.5);
        if (outfit % 2 === 0) {
          // Hoodie drawstrings + kangaroo pocket
          R(c, '#f4f1ea', 6.5, 13.5 + ty, T, 2.0);
          R(c, '#f4f1ea', 9.0, 13.5 + ty, T, 2.0);
          R(c, 'rgba(16,10,26,0.22)', 5.5, 15.0 + ty, 5.0, 1.5);
        } else {
          // Open cardigan over white crewneck tee
          R(c, innerCol, 7.0, 12.5 + ty, 2.0, 4.0);
          R(c, 'rgba(16,10,26,0.22)', 6.5, 13.0 + ty, T, 3.5);
          R(c, 'rgba(16,10,26,0.22)', 9.0, 13.0 + ty, T, 3.5);
        }
      } else {
        // Office Worker (`human`): crisp collar + tie / ribbon / sweater vest
        if (outfit === 0 || outfit === 2) {
          R(c, innerCol, 6.0, 12.5 + ty, 1.5, 1.0);
          R(c, innerCol, 8.5, 12.5 + ty, 1.5, 1.0);
          R(c, tieCol, 7.5, 12.5 + ty, 1.0, 3.5);
        } else {
          R(c, innerCol, 6.5, 12.5 + ty, 3.0, 1.5);
          R(c, '#c94c64', 7.0, 13.0 + ty, 2.0, 1.0); // neat collar bow/clip
        }
        if (!sit) {
          R(c, '#231c28', 4.5, 16.0 + ty, 7.0, T);
          R(c, '#d4b46a', 7.5, 16.0 + ty, 1.0, T);
        }
      }
    } else {
      // Back (`up` view)
      if (charStyle === 'casual') {
        R(c, 'rgba(16,10,26,0.24)', 5.5, 12.5 + ty, 5.0, 1.5); // hood resting at back
      } else if (charStyle === 'executive') {
        R(c, innerCol, 6.5, 12.5 + ty, 3.0, T);
        R(c, 'rgba(16,10,26,0.24)', 7.5, 15.0 + ty, 1.0, 2.0); // blazer vent
      } else {
        R(c, innerCol, 6.5, 12.5 + ty, 3.0, T);
      }
    }
  }

  // --- 4. Stubby Expressive Chibi Arms ---
  const drawFrontArm = (ax: number, ay: number, len: number, rolled: boolean) => {
    span(torsoCol, ax, ay, 2.0, len);
    R(c, 'rgba(255,246,222,0.16)', ax, ay, T, len - 1.5);
    if (rolled) {
      R(c, 'rgba(255,246,222,0.25)', ax, ay + len - 2.0, 2.0, T);
      R(c, L.skin, ax, ay + len - 1.5, 2.0, 1.5);
    } else {
      if (charStyle === 'executive') R(c, innerCol, ax, ay + len - 1.5, 2.0, T);
      R(c, L.skin, ax + T, ay + len - 1.0, 1.5, 1.0);
    }
  };

  const rolled = charStyle === 'casual';
  if (side) {
    // Near arm counter-swings smoothly relative to near leg: 6.0 <-> 7.0 <-> 8.0
    const nearSw = isWalk ? ([-1.0, 0, 1.0, 0][pose % 4]) : 0;
    const ax = px(7.0 + nearSw, 2.0);
    span(torsoCol, ax, 12.5 + ty, 2.0, 4.0);
    R(c, 'rgba(255,246,222,0.18)', ax + T, 13.0 + ty, 1.0, 1.5);
    if (rolled) {
      R(c, 'rgba(255,246,222,0.24)', ax, 14.5 + ty, 2.0, T);
      R(c, L.skin, ax, 15.0 + ty, 2.0, 1.5);
    } else {
      if (charStyle === 'executive') R(c, innerCol, ax, 15.0 + ty, 2.0, T);
      R(c, L.skin, ax, 15.5 + ty, 2.0, 1.0);
    }
  } else if (sit && dir === 'up') {
    // Keep upper arms inside chairUp backrest and extend typing hands onto the desk clear of the chibi head
    const tapL = [0, -0.8, -0.3, -0.6][pose % 4];
    const tapR = [-0.6, 0, -0.8, -0.3][pose % 4];
    R(c, OL, 1.5, 6.5 + tapL, 2.0, 2.5);
    R(c, torsoCol, 2.0, 7.5 + tapL, 1.0, 1.0);
    R(c, L.skin, 2.0, 7.0 + tapL, 1.0, 1.0);
    R(c, OL, 12.5, 6.5 + tapR, 2.0, 2.5);
    R(c, torsoCol, 13.0, 7.5 + tapR, 1.0, 1.0);
    R(c, L.skin, 13.0, 7.0 + tapR, 1.0, 1.0);
  } else if (sit && dir === 'down' && hideLegs) {
    drawFrontArm(2.5, 12.5 + ty, 3.0, rolled);
    drawFrontArm(11.5, 12.5 + ty, 3.0, rolled);
  } else if (isWalk) {
    const swL = [0.5, 0, -0.5, 0][pose % 4];
    const swR = [-0.5, 0, 0.5, 0][pose % 4];
    drawFrontArm(2.5, 12.5 + ty + swL, 4.0, rolled);
    drawFrontArm(11.5, 12.5 + ty + swR, 4.0, rolled);
  } else {
    drawFrontArm(2.5, 12.5 + ty, 4.0, rolled);
    drawFrontArm(11.5, 12.5 + ty, 4.0, rolled);
  }

  // --- 5. Big Rounded Chibi Head (50% height: y = 2.5..12.5 + ty, 11..12 px wide) ---
  const hx = headSway;
  if (side) {
    const cx = 3.0 + leanX;
    // Large rounded chibi profile head
    R(c, OL, px(cx + 1.5, 7.5), 2.0 + ty, 7.5, 1.5);
    R(c, OL, px(cx + 0.5, 9.5), 3.0 + ty, 9.5, 2.0);
    R(c, OL, px(cx, 10.5), 4.5 + ty, 10.5, 5.0);
    R(c, OL, px(cx + 10.0, 1.0), 7.5 + ty, 1.0, 1.5); // cute button nose
    R(c, OL, px(cx + 0.5, 9.5), 9.0 + ty, 9.5, 2.0);
    R(c, OL, px(cx + 1.5, 7.5), 10.5 + ty, 7.5, 1.5);
    // Skin fill
    R(c, L.skin, px(cx + 2.0, 6.5), 2.5 + ty, 6.5, 1.0);
    R(c, L.skin, px(cx + 1.0, 8.5), 3.5 + ty, 8.5, 1.5);
    R(c, L.skin, px(cx + 0.5, 9.5), 5.0 + ty, 9.5, 4.5);
    R(c, L.skin, px(cx + 9.5, 1.0), 8.0 + ty, 1.0, 0.5);
    R(c, L.skin, px(cx + 1.0, 8.5), 9.5 + ty, 8.5, 1.0);
    R(c, L.skin, px(cx + 2.0, 6.5), 10.5 + ty, 6.5, 1.0);
    // Cheek blush + cute ear crease
    R(c, 'rgba(235,105,115,0.45)', px(cx + 7.5, 1.5), 8.5 + ty, 1.5, 1.0);
    R(c, 'rgba(90,42,20,0.22)', px(cx + 4.0, 1.0), 7.5 + ty, 1.0, 1.5);
    // Big sparkling chibi eye in profile
    if (blink) {
      R(c, OL, px(cx + 8.0, 1.5), 7.5 + ty, 1.5, T);
    } else {
      R(c, OL, px(cx + 8.0, 1.5), 6.0 + ty, 1.5, 2.0);
      R(c, '#333b5c', px(cx + 8.0, 1.5), 7.5 + ty, 1.5, T);
      R(c, '#ffffff', px(cx + 8.5, T), 6.5 + ty, T, T);
    }
    R(c, 'rgba(165,70,70,0.65)', px(cx + 8.5, 1.0), 10.0 + ty, 1.0, T);
  } else {
    // Cute side ears
    R(c, OL, 1.5 + hx, 6.5 + ty, 1.5, 2.5);
    R(c, OL, 13.0 + hx, 6.5 + ty, 1.5, 2.5);
    R(c, L.skin, 2.0 + hx, 7.0 + ty, 1.0, 1.5);
    R(c, L.skin, 13.0 + hx, 7.0 + ty, 1.0, 1.5);
    // Big rounded chibi head silhouette (11 px skin, 12 px outlined)
    R(c, OL, 4.0 + hx, 2.0 + ty, 8.0, 1.5);
    R(c, OL, 3.0 + hx, 3.0 + ty, 10.0, 2.0);
    R(c, OL, 2.0 + hx, 4.5 + ty, 12.0, 5.0);
    R(c, OL, 2.5 + hx, 9.0 + ty, 11.0, 2.0);
    R(c, OL, 4.0 + hx, 10.5 + ty, 8.0, 1.5);
    // Skin fill
    R(c, L.skin, 4.5 + hx, 2.5 + ty, 7.0, 1.0);
    R(c, L.skin, 3.5 + hx, 3.5 + ty, 9.0, 1.5);
    R(c, L.skin, 2.5 + hx, 5.0 + ty, 11.0, 4.5);
    R(c, L.skin, 3.5 + hx, 9.5 + ty, 9.0, 1.0);
    R(c, L.skin, 4.5 + hx, 10.5 + ty, 7.0, 1.0);
    // Subtle crown highlight + lower cheek shadow
    R(c, 'rgba(255,246,222,0.18)', 5.5 + hx, 3.0 + ty, 5.0, 1.0);
    R(c, 'rgba(90,42,20,0.10)', 4.5 + hx, 10.5 + ty, 7.0, 1.0);

    if (dir === 'down') {
      // Big expressive Chibi Eyes (2x2 art px with iris tint & crisp white sparkle!)
      if (blink) {
        R(c, OL, 4.5 + hx, 7.5 + ty, 2.0, T);
        R(c, OL, 9.5 + hx, 7.5 + ty, 2.0, T);
      } else {
        // Upper lash arch
        R(c, OL, 4.0 + hx, 6.5 + ty, 2.5, T);
        R(c, OL, 9.5 + hx, 6.5 + ty, 2.5, T);
        // Iris body
        R(c, OL, 4.5 + hx, 6.5 + ty, 2.0, 2.0);
        R(c, OL, 9.5 + hx, 6.5 + ty, 2.0, 2.0);
        R(c, '#3a4670', 4.5 + hx, 8.0 + ty, 2.0, T);
        R(c, '#3a4670', 9.5 + hx, 8.0 + ty, 2.0, T);
        // Eye-shine sparkle
        R(c, '#ffffff', 4.5 + hx, 7.0 + ty, 1.0, 1.0);
        R(c, '#ffffff', 9.5 + hx, 7.0 + ty, 1.0, 1.0);
      }
      // Rosy chibi cheek blush
      R(c, 'rgba(235,105,115,0.45)', 3.5 + hx, 8.5 + ty, 1.5, 1.0);
      R(c, 'rgba(235,105,115,0.45)', 11.0 + hx, 8.5 + ty, 1.5, 1.0);
      // Cute petite smile
      R(c, '#b35c5c', 7.5 + hx, 10.0 + ty, 1.0, T);
    }
  }

  // --- 6. Rich Chibi Hair Variants (12+ distinct silhouettes with walk bounce!) ---
  const hairKind = resolveChibiHair(L);
  const hairCol = L.hair;
  const hairY = ty + hairLag;
  const hairBand = charStyle === 'executive' ? '#d4b46a' : '#e05d76';

  if (hairKind === 'none') {
    // Clean shaved/bald crown sheen
    if (!side) R(c, 'rgba(255,255,255,0.28)', 5.5 + hx, 3.0 + ty, 2.5, 1.0);
  } else if (hairKind === 'cap') {
    // Oversized chibi cap with bangs peeking out
    const capMain = '#2d689c';
    const capBrim = '#1b4166';
    if (side) {
      const cx = 3.0 + leanX;
      R(c, OL, px(cx + 1.0, 8.5), 1.5 + ty, 8.5, 3.5);
      R(c, capMain, px(cx + 1.5, 7.5), 2.0 + ty, 7.5, 2.5);
      R(c, '#f4f1ea', px(cx + 7.0, 1.5), 2.5 + ty, 1.5, 1.0);
      R(c, capBrim, px(cx + 8.0, 4.5), 4.0 + ty, 4.5, 1.0); // forward curved brim
      R(c, hairCol, px(cx + 1.0, 3.5), 4.5 + ty, 3.5, 2.0); // nape hair
      R(c, hairCol, px(cx + 7.5, 5.0), 4.5 + ty, 2.0, 1.0); // sideburn
    } else if (dir === 'down') {
      R(c, OL, 3.0 + hx, 1.5 + ty, 10.0, 3.5);
      R(c, capMain, 3.5 + hx, 2.0 + ty, 9.0, 2.5);
      R(c, '#f4f1ea', 7.0 + hx, 2.5 + ty, 2.0, 1.0);
      R(c, capBrim, 2.5 + hx, 4.0 + ty, 11.0, 1.0);
      // Peeking bangs under cap
      R(c, hairCol, 3.5 + hx, 5.0 + ty, 2.0, 1.0);
      R(c, hairCol, 10.5 + hx, 5.0 + ty, 2.0, 1.0);
    } else {
      R(c, OL, 3.0 + hx, 1.5 + ty, 10.0, 6.5);
      R(c, capMain, 3.5 + hx, 2.0 + ty, 9.0, 5.0);
      R(c, capBrim, 6.5 + hx, 6.5 + ty, 3.0, 1.0); // snapback strap
      R(c, hairCol, 4.0 + hx, 7.5 + ty, 8.0, 2.0);
    }
  } else {
    // Base plush chibi hair crown shared by styled cuts
    if (side) {
      const cx = 3.0 + leanX;
      R(c, OL, px(cx + 1.0, 8.5), 1.5 + ty, 8.5, 3.0);
      R(c, hairCol, px(cx + 1.5, 7.5), 2.0 + ty, 7.5, 2.5);
      R(c, hairCol, px(cx + 0.5, 4.5), 3.5 + ty, 4.5, 5.0); // back skull hair
      R(c, 'rgba(255,246,222,0.18)', px(cx + 2.5, 4.5), 2.5 + ty, 4.5, T);

      if (hairKind === 'ponytail') {
        // High bouncy ponytail trailing behind head!
        R(c, hairBand, px(cx - 0.5, 1.5), 4.0 + ty, 1.5, 1.5);
        R(c, OL, px(cx - 2.0, 2.5), 4.0 + hairY, 2.5, 5.5);
        R(c, hairCol, px(cx - 1.5, 2.0), 4.5 + hairY, 2.0, 4.5);
      } else if (hairKind === 'twinBuns') {
        R(c, OL, px(cx + 1.5, 3.0), 1.0 + hairY, 3.0, 2.0);
        R(c, hairCol, px(cx + 2.0, 2.0), 1.5 + hairY, 2.0, 1.5);
        R(c, hairBand, px(cx + 2.0, 2.0), 2.5 + hairY, 2.0, T);
      } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
        R(c, OL, px(cx, 3.5), 7.5 + hairY, 3.5, 6.0);
        R(c, hairCol, px(cx + 0.5, 3.0), 7.5 + hairY, 3.0, 5.5);
        R(c, hairCol, px(cx + 6.5, 4.0), 4.5 + ty, 1.5, 3.0); // cheek lock
      } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
        R(c, hairCol, px(cx + 2.0, 2.0), 1.0 + hairY, 2.0, 1.5);
        R(c, hairCol, px(cx + 5.5, 2.5), 1.0 + hairY, 2.5, 1.5);
        R(c, hairCol, px(cx + 8.5, 2.0), 3.0 + ty, 2.0, 2.5); // spiky bang
      } else if (hairKind === 'curlyPuff') {
        R(c, OL, px(cx - 0.5, 10.5), 1.0 + ty, 10.5, 4.0);
        R(c, hairCol, px(cx, 9.5), 1.5 + ty, 9.5, 3.5);
        R(c, hairCol, px(cx - 0.5, 4.5), 4.0 + ty, 4.5, 5.0);
        dither(c, 'rgba(255,246,222,0.16)', px(cx + 0.5, 8.0), 2.0 + ty, 8.0, 2.5);
      } else if (hairKind === 'ahogeMessy') {
        R(c, hairCol, px(cx + 4.5, 2.0), 1.0 + hairY, 2.0, 1.0); // lively ahoge!
        R(c, hairCol, px(cx + 7.5, 2.0), 4.0 + ty, 2.0, 1.5);
      } else if (hairKind === 'sideSwoop' || hairKind === 'sleekPart') {
        R(c, hairCol, px(cx + 6.5, 3.5), 3.5 + ty, 3.5, 2.0);
      } else {
        // curtainBob / asymBob
        R(c, hairCol, px(cx + 5.0, 2.0), 4.0 + ty, 2.0, 3.5);
        R(c, hairCol, px(cx + 7.5, 2.0), 4.0 + ty, 2.0, 1.5);
      }
    } else if (dir === 'down') {
      // Plush rounded crown + temples framing big chibi cheeks
      R(c, OL, 3.5 + hx, 1.5 + ty, 9.0, 1.5);
      R(c, OL, 2.5 + hx, 2.5 + ty, 11.0, 2.5);
      R(c, hairCol, 4.0 + hx, 2.0 + ty, 8.0, 1.5);
      R(c, hairCol, 3.0 + hx, 3.0 + ty, 10.0, 2.0);
      R(c, hairCol, 2.5 + hx, 4.5 + ty, 1.5, 3.0);
      R(c, hairCol, 12.0 + hx, 4.5 + ty, 1.5, 3.0);
      R(c, 'rgba(255,246,222,0.20)', 5.0 + hx, 2.5 + ty, 6.0, T);

      if (hairKind === 'curtainBob') {
        // Soft parted curtain bangs + rounded bob framing cheeks
        R(c, hairCol, 3.5 + hx, 4.5 + ty, 3.5, 1.5);
        R(c, hairCol, 9.0 + hx, 4.5 + ty, 3.5, 1.5);
        R(c, hairCol, 2.0 + hx, 6.5 + hairY, 1.5, 3.5);
        R(c, hairCol, 12.5 + hx, 6.5 + hairY, 1.5, 3.5);
      } else if (hairKind === 'ponytail') {
        // Neat hime bangs + high ponytail puff peeking behind crown!
        R(c, hairCol, 4.0 + hx, 4.5 + ty, 8.0, 1.5);
        R(c, OL, 6.0 + hx, 1.0 + hairY, 4.0, 1.5);
        R(c, hairCol, 6.5 + hx, 1.0 + hairY, 3.0, 1.0);
        R(c, hairBand, 7.0 + hx, 1.5 + hairY, 2.0, T);
      } else if (hairKind === 'twinBuns') {
        // Adorable twin buns / puffs on top corners!
        R(c, OL, 2.5 + hx, 1.0 + hairY, 3.0, 2.0);
        R(c, OL, 10.5 + hx, 1.0 + hairY, 3.0, 2.0);
        R(c, hairCol, 3.0 + hx, 1.0 + hairY, 2.0, 1.5);
        R(c, hairCol, 11.0 + hx, 1.0 + hairY, 2.0, 1.5);
        R(c, hairBand, 3.5 + hx, 2.0 + hairY, 1.5, T);
        R(c, hairBand, 11.0 + hx, 2.0 + hairY, 1.5, T);
        R(c, hairCol, 4.0 + hx, 4.5 + ty, 8.0, 1.5);
      } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
        // Cascading locks down past shoulders
        R(c, hairCol, 4.0 + hx, 4.5 + ty, 3.0, 1.5);
        R(c, hairCol, 9.0 + hx, 4.5 + ty, 3.0, 1.5);
        R(c, OL, 1.5 + hx, 7.0 + hairY, 2.0, 6.0);
        R(c, OL, 12.5 + hx, 7.0 + hairY, 2.0, 6.0);
        R(c, hairCol, 2.0 + hx, 7.5 + hairY, 1.5, 5.0);
        R(c, hairCol, 12.5 + hx, 7.5 + hairY, 1.5, 5.0);
      } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
        // Jagged layered anime spikes + jagged bangs
        R(c, hairCol, 3.5 + hx, 1.0 + hairY, 2.0, 1.5);
        R(c, hairCol, 7.0 + hx, 1.0 + hairY, 2.0, 1.0);
        R(c, hairCol, 10.5 + hx, 1.0 + hairY, 2.0, 1.5);
        R(c, hairCol, 4.0 + hx, 4.5 + ty, 2.0, 2.0);
        R(c, hairCol, 7.0 + hx, 4.5 + ty, 2.0, 1.5);
        R(c, hairCol, 10.0 + hx, 4.5 + ty, 2.0, 2.0);
      } else if (hairKind === 'ahogeMessy') {
        // Prominent curved ahoge antenna + tousled bangs
        R(c, OL, 6.5 + hx, 1.0 + hairY, 3.0, 1.0);
        R(c, hairCol, 7.0 + hx, 1.0 + hairY, 2.0, 1.0);
        R(c, hairCol, 3.5 + hx, 4.5 + ty, 9.0, 1.5);
        R(c, hairCol, 7.5 + hx, 5.5 + ty, 1.5, 1.0);
      } else if (hairKind === 'curlyPuff') {
        // Big fluffy textured afro/curly puff halo!
        R(c, OL, 2.0 + hx, 1.0 + ty, 12.0, 3.5);
        R(c, OL, 1.5 + hx, 3.0 + ty, 13.0, 4.0);
        R(c, hairCol, 2.5 + hx, 1.5 + ty, 11.0, 3.0);
        R(c, hairCol, 2.0 + hx, 3.5 + ty, 12.0, 3.0);
        dither(c, 'rgba(255,246,222,0.16)', 3.0 + hx, 2.0 + ty, 10.0, 2.5);
      } else if (hairKind === 'sideSwoop' || hairKind === 'asymBob') {
        // Sweeping diagonal bangs across forehead + asymmetric side lock
        R(c, hairCol, 3.5 + hx, 4.5 + ty, 6.5, 1.5);
        R(c, hairCol, 4.0 + hx, 5.5 + ty, 3.5, 1.0);
        if (hairKind === 'asymBob') R(c, hairCol, 2.0 + hx, 7.0 + hairY, 1.5, 3.5);
      } else {
        // sleekPart
        R(c, hairCol, 4.0 + hx, 4.5 + ty, 5.0, 1.0);
        R(c, hairCol, 10.0 + hx, 4.5 + ty, 2.5, 1.5);
      }
    } else {
      // Back (`up` view): lush full chibi hair silhouettes!
      R(c, OL, 3.5 + hx, 1.5 + ty, 9.0, 1.5);
      R(c, OL, 2.5 + hx, 2.5 + ty, 11.0, 7.5);
      R(c, hairCol, 4.0 + hx, 2.0 + ty, 8.0, 1.5);
      R(c, hairCol, 3.0 + hx, 3.0 + ty, 10.0, 6.5);
      R(c, hairCol, 4.0 + hx, 9.5 + ty, 8.0, 1.0);
      R(c, 'rgba(255,246,222,0.18)', 5.0 + hx, 2.5 + ty, 6.0, T);
      R(c, 'rgba(16,10,26,0.20)', 3.5 + hx, 8.5 + ty, 9.0, 1.5);

      if (hairKind === 'ponytail') {
        R(c, hairBand, 6.5 + hx, 4.5 + hairY, 3.0, 1.0);
        R(c, OL, 6.0 + hx, 5.5 + hairY, 4.0, 6.0);
        R(c, hairCol, 6.5 + hx, 5.5 + hairY, 3.0, 5.0);
      } else if (hairKind === 'twinBuns') {
        R(c, OL, 2.0 + hx, 1.0 + hairY, 3.5, 2.5);
        R(c, OL, 10.5 + hx, 1.0 + hairY, 3.5, 2.5);
        R(c, hairCol, 2.5 + hx, 1.0 + hairY, 2.5, 2.0);
        R(c, hairCol, 11.0 + hx, 1.0 + hairY, 2.5, 2.0);
        R(c, hairBand, 3.0 + hx, 2.5 + hairY, 1.5, T);
        R(c, hairBand, 11.5 + hx, 2.5 + hairY, 1.5, T);
      } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
        R(c, OL, 2.5 + hx, 9.5 + hairY, 11.0, 4.0);
        R(c, hairCol, 3.0 + hx, 9.5 + hairY, 10.0, 3.5);
        R(c, 'rgba(16,10,26,0.18)', 3.0 + hx, 12.0 + hairY, 10.0, 1.0);
      } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
        R(c, hairCol, 3.5 + hx, 1.0 + hairY, 2.0, 1.5);
        R(c, hairCol, 7.0 + hx, 1.0 + hairY, 2.0, 1.0);
        R(c, hairCol, 10.5 + hx, 1.0 + hairY, 2.0, 1.5);
      } else if (hairKind === 'ahogeMessy') {
        R(c, OL, 6.5 + hx, 1.0 + hairY, 3.0, 1.0);
        R(c, hairCol, 7.0 + hx, 1.0 + hairY, 2.0, 1.0);
      } else if (hairKind === 'curlyPuff') {
        R(c, OL, 1.5 + hx, 1.0 + ty, 13.0, 8.0);
        R(c, hairCol, 2.0 + hx, 1.5 + ty, 12.0, 7.0);
        dither(c, 'rgba(255,246,222,0.16)', 3.0 + hx, 2.0 + ty, 10.0, 5.0);
      }
    }
  }

  // --- 7. Accessories (Glasses / Headset) fitted to Chibi Head ---
  if (L.accessory === 'glasses') {
    if (dir === 'down') {
      R(c, OL, 4.0 + hx, 6.5 + ty, 3.0, T);
      R(c, OL, 9.0 + hx, 6.5 + ty, 3.0, T);
      R(c, OL, 7.0 + hx, 7.0 + ty, 2.0, T);
      R(c, OL, 4.0 + hx, 8.5 + ty, 3.0, T);
      R(c, OL, 9.0 + hx, 8.5 + ty, 3.0, T);
      R(c, 'rgba(154,214,245,0.28)', 4.5 + hx, 7.0 + ty, 2.0, 1.5);
      R(c, 'rgba(154,214,245,0.28)', 9.5 + hx, 7.0 + ty, 2.0, 1.5);
    } else if (side) {
      const cx = 3.0 + leanX;
      R(c, OL, px(cx + 7.5, 2.5), 6.0 + ty, 2.5, T);
      R(c, OL, px(cx + 7.5, 2.5), 8.0 + ty, 2.5, T);
      R(c, 'rgba(154,214,245,0.28)', px(cx + 8.0, 1.5), 6.5 + ty, 1.5, 1.5);
    }
  } else if (L.accessory === 'headset') {
    if (side) {
      const cx = 3.0 + leanX;
      R(c, '#343746', px(cx + 4.0, 2.5), 1.5 + ty, 2.5, T);
      R(c, '#5fd068', px(cx + 3.5, 2.0), 6.5 + ty, 2.0, 2.5);
      R(c, '#4aa3d8', px(cx + 5.5, 4.0), 9.5 + ty, 4.0, T);
    } else {
      R(c, '#343746', 3.5 + hx, 1.5 + ty, 9.0, T);
      R(c, '#5fd068', 1.5 + hx, 6.0 + ty, 1.5, 3.0);
      R(c, '#5fd068', 13.0 + hx, 6.0 + ty, 1.5, 3.0);
      if (dir === 'down') R(c, '#4aa3d8', 2.5 + hx, 9.5 + ty, 4.0, T);
    }
  }
}

function drawClassicSitIso(c: Ctx, L: Look, dir: 'up' | 'down' | 'tableDown', pose: number) {
  const seatY = CHAR_ISO_SIT_SEAT_Y; // 21: hip contact plane
  const p = pose % 4;
  const bob = dir === 'up' && p === 2 ? 0.5 : 0;
  const isTable = dir === 'tableDown';
  c.save();
  c.translate(2, 0);

  if (dir === 'down' || isTable) {
    // 3/4 front-left isometric sitting pose (facing down-left +ty, shoulders parallel to +tx 2:1 slope)
    if (!isTable) {
      // Sofa seat: thighs extend down-left -> vertical shins -> shoes resting cleanly on floor
      R(c, OL, 4.5, seatY - 1.5, 4.0, 2.5);
      R(c, L.pants, 5.0, seatY - 1.0, 3.0, 1.5);
      R(c, OL, 4.0, seatY, 2.5, 4.0);
      R(c, L.pants, 4.5, seatY + 0.5, 1.5, 3.0);
      R(c, 'rgba(16,10,26,0.18)', 4.5, seatY + 0.5, 1.5, 3.0);
      R(c, OL, 3.0, seatY + 3.0, 3.5, 2.0);
      R(c, '#2a2230', 3.5, seatY + 3.5, 2.5, 1.0);

      R(c, OL, 7.5, seatY - 0.5, 4.0, 2.5);
      R(c, L.pants, 8.0, seatY, 3.0, 1.5);
      R(c, OL, 7.0, seatY + 1.0, 3.0, 4.0);
      R(c, L.pants, 7.5, seatY + 1.0, 2.0, 3.0);
      R(c, 'rgba(255,246,222,0.12)', 7.5, seatY + 1.0, 1.0, 2.0);
      R(c, OL, 6.0, seatY + 4.0, 3.5, 2.0);
      R(c, '#2a2230', 6.5, seatY + 4.5, 2.5, 1.0);
      R(c, 'rgba(255,246,222,0.20)', 6.5, seatY + 4.5, 1.0, TEXEL);
    } else {
      // Table seat: keep lap compact so zero legs/feet ever extend around/onto table surface
      R(c, OL, 5.5, seatY - 2.0, 6.0, 2.0);
      R(c, L.pants, 6.0, seatY - 1.5, 5.0, 1.0);
    }

    // Compact ergonomic torso (y = 13.5..19.5)
    R(c, OL, 4.5, 13.5 + bob, 4.5, 5.5);
    R(c, OL, 8.0, 14.5 + bob, 4.5, 5.5);
    R(c, L.shirt, 5.0, 14.0 + bob, 3.5, 4.5);
    R(c, L.shirt, 8.0, 15.0 + bob, 4.0, 4.5);
    R(c, 'rgba(255,246,222,0.18)', 5.0, 14.0 + bob, 3.5, 1.0);
    R(c, 'rgba(255,246,222,0.18)', 8.5, 15.0 + bob, 3.5, 1.0);
    R(c, L.skin, 6.5, 14.5 + bob, 2.0, 1.0);
    R(c, 'rgba(16,10,26,0.22)', 10.5, 15.5 + bob, 1.5, 4.0);
    dither(c, 'rgba(16,10,26,0.18)', 5.5, 17.0 + bob, 5.5, 2.0);

    // Arms resting comfortably
    const armH = isTable ? 3.5 : 4.5;
    B(c, 3.0, 14.5 + bob, 2.5, armH, L.shirt);
    R(c, L.skin, 3.5, 14.5 + armH - 1.0 + bob, 1.5, 1.0);
    B(c, 11.0, 15.5 + bob, 2.5, armH, L.shirt);
    R(c, 'rgba(16,10,26,0.18)', 12.0, 16.0 + bob, 1.0, armH - 1.5);
    R(c, L.skin, 11.5, 15.5 + armH - 1.0 + bob, 1.5, 1.0);

    // 3/4 Front-Left Head (0.5-texel aligned)
    B(c, 3.5, 5.0 + bob, 9.5, 9.0, L.skin);
    R(c, 'rgba(255,246,222,0.14)', 4.5, 6.0 + bob, 7.0, 1.0);
    dither(c, 'rgba(120,70,40,0.16)', 4.5, 11.0 + bob, 7.5, 2.0);
    const style = L.hairStyle ?? 'flat';
    const hairCol = style === 'cap' ? '#2d689c' : L.hair;
    if (style !== 'none') {
      R(c, hairCol, 4.0, 5.5 + bob, 8.5, 2.5);
      R(c, hairCol, 10.5, 7.5 + bob, 2.0, 4.0);
      if (style === 'spike') {
        R(c, hairCol, 5.0, 4.5 + bob, 2.0, 1.0);
        R(c, hairCol, 8.5, 4.5 + bob, 2.0, 1.0);
      } else if (style === 'cap') {
        R(c, '#1d456b', 2.5, 7.5 + bob, 8.5, 1.0);
      }
      R(c, 'rgba(255,246,222,0.16)', 5.0, 5.5 + bob, 6.0, TEXEL);
    }
    R(c, OL, 5.0, 9.5 + bob, 1.0, 2.0);
    R(c, OL, 8.5, 10.0 + bob, 1.0, 2.0);
    R(c, '#b0605a', 6.5, 12.0 + bob, 1.5, 1.0);
    if (L.accessory === 'glasses') {
      R(c, '#1d1722', 4.0, 9.5 + bob, 2.5, TEXEL);
      R(c, '#1d1722', 8.0, 10.0 + bob, 2.5, TEXEL);
      R(c, '#1d1722', 6.5, 10.0 + bob, 1.5, TEXEL);
    } else if (L.accessory === 'headset') {
      R(c, '#343746', 4.0, 5.5 + bob, 8.0, TEXEL);
      R(c, '#5fd068', 12.0, 9.5 + bob, 1.5, 2.5);
      R(c, '#4aa3d8', 9.0, 12.5 + bob, 3.0, TEXEL);
    }
  } else {
    // 3/4 back-right isometric sitting pose (facing up-right -ty):
    // Hips & torso tucked strictly within x = 6.5..10.5, y = 15.5..19.5 so 100% occluded by chairUp!
    R(c, OL, 6.5, seatY - 3.0, 4.0, 2.0);
    R(c, L.pants, 7.0, seatY - 2.5, 3.0, 1.0);

    R(c, OL, 6.5, 15.5 + bob, 2.5, 3.5);
    R(c, OL, 8.5, 16.0 + bob, 2.0, 3.5);
    R(c, L.shirt, 7.0, 16.0 + bob, 2.0, 2.5);
    R(c, L.shirt, 8.5, 16.5 + bob, 1.5, 2.5);

    // Extended typing forearms & hands reaching forward from chair across the desk gap onto the keyboard
    const tapDownL = [0, 0.5, 0.2, 0.5][p];
    const tapDownR = [0.5, 0, 0.5, 0.2][p];
    // Far-left forearm + hand reaching left side of keyboard
    R(c, OL, 13.5, 13.6 + tapDownL, 3.2, 1.8);
    R(c, L.shirt, 13.5, 14.0 + tapDownL, 1.8, 1.0);
    R(c, L.skin, 15.2, 13.6 + tapDownL, 1.2, 1.0);
    // Near-right forearm + hand reaching right side of keyboard
    R(c, OL, 14.5, 14.5 + tapDownR, 3.5, 1.8);
    R(c, L.shirt, 14.5, 14.9 + tapDownR, 2.0, 1.0);
    R(c, L.skin, 16.5, 14.4 + tapDownR, 1.2, 1.0);

    // 3/4 Back-Right Head (sits cleanly above chairUp backrest rim)
    B(c, 4.5, 5.0 + bob, 9.0, 8.5, L.skin);
    const style = L.hairStyle ?? 'flat';
    const hairCol = style === 'cap' ? '#2d689c' : L.hair;
    if (style !== 'none') {
      R(c, hairCol, 5.0, 5.5 + bob, 7.5, style === 'cap' ? 5.5 : 6.5);
      if (style === 'spike') {
        R(c, hairCol, 5.5, 4.5 + bob, 2.0, 1.0);
        R(c, hairCol, 9.0, 4.5 + bob, 2.0, 1.0);
      } else if (style === 'cap') {
        R(c, '#1d456b', 11.5, 6.5 + bob, 3.5, 1.0);
      }
      R(c, 'rgba(255,246,222,0.14)', 5.5, 5.5 + bob, 5.5, TEXEL);
    }
  if (L.accessory === 'headset') {
      R(c, '#343746', 5.0, 5.5 + bob, 7.5, TEXEL);
      R(c, '#5fd068', 4.0, 9.0 + bob, 1.5, 2.5);
    }
  }
  c.restore();
}

function drawChibiSitIso(
  c: Ctx,
  L: Look,
  dir: 'up' | 'down' | 'tableDown',
  pose: number,
  charStyle: Exclude<CharacterStyle, 'classic'>,
) {
  const T = TEXEL;
  const seatY = CHAR_ISO_SIT_SEAT_Y; // 21: hip contact plane
  const p = pose % 4;
  const bob = dir === 'up' && p === 2 ? 0.5 : 0;
  const isTable = dir === 'tableDown';
  c.save();
  c.translate(2, 0);
  const span = (col: string, x: number, y: number, w: number, h: number) => {
    R(c, OL, x - T, y - T, w + 2 * T, h + 2 * T);
    R(c, col, x, y, w, h);
  };

  const outfit =
    charStyle === 'executive'
      ? 1
      : charStyle === 'casual'
        ? 3
        : (L.outfit ?? 0) % 4;
  const isSkirt = L.bottom === 'skirt' && (charStyle !== 'executive' || outfit !== 1 || (L.outfit ?? 0) % 2 === 1);
  const skirtCol = charStyle === 'executive' ? '#25293b' : L.pants;
  const legCol = charStyle === 'executive' ? '#25293b' : L.pants;
  const skinOrTights = charStyle === 'executive' ? '#2d293a' : L.skin;
  const shoeCol = charStyle === 'casual' ? '#3b4b66' : charStyle === 'executive' ? '#1b1622' : '#2a2030';
  const tieCol = TIES[(outfit + (L.hair.charCodeAt(1) || 0)) % TIES.length];
  const innerCol = '#f4f1ea';
  const rolled = charStyle === 'casual';
  const hairKind = resolveChibiHair(L);
  const hairCol = L.hair;
  const hairBand = charStyle === 'executive' ? '#d4b46a' : '#e05d76';

  const drawShoe = (x: number, y: number, w: number) => {
    R(c, OL, x - T, y - T, w + 2 * T, 1.5 + 2 * T);
    R(c, shoeCol, x, y, w, 1.5);
    if (charStyle === 'casual') {
      R(c, '#f0ede4', x, y + 1.0, w, T);
      R(c, 'rgba(255,255,255,0.45)', x + T, y, T, T);
    } else {
      R(c, 'rgba(255,246,222,0.28)', x + T, y, w - 1.0, T);
    }
  };

  if (dir === 'down' || isTable) {
    // === 3/4 FRONT-LEFT ISOMETRIC SEATED CHIBI ===
    const sitCol = isSkirt ? skinOrTights : legCol;

    if (!isTable) {
      // Sofa seat: far right leg (-tx) + near left leg (+tx) + shoes touching floor
      R(c, OL, 5.0, seatY - 1.5, 3.5, 2.0);
      R(c, legCol, 5.5, seatY - 1.0, 2.5, 1.0);
      R(c, OL, 4.5, seatY - 0.5, 3.0, 4.0);
      R(c, sitCol, 5.0, seatY, 2.0, 3.0);
      R(c, 'rgba(12,8,18,0.20)', 5.0, seatY, 2.0, 3.0);
      drawShoe(4.0, seatY + 3.0, 2.5);

      R(c, OL, 8.0, seatY - 0.5, 3.5, 2.0);
      R(c, legCol, 8.5, seatY, 2.5, 1.0);
      R(c, OL, 7.0, seatY + 1.0, 3.0, 4.0);
      R(c, sitCol, 7.5, seatY + 1.5, 2.0, 3.0);
      R(c, 'rgba(255,246,222,0.12)', 8.0, seatY + 1.5, T, 2.0);
      drawShoe(6.5, seatY + 4.0, 2.5);

      if (isSkirt) {
        R(c, OL, 5.0, seatY - 2.5, 4.0, 3.0);
        R(c, OL, 8.0, seatY - 1.5, 4.0, 3.0);
        R(c, skirtCol, 5.5, seatY - 2.0, 3.0, 2.0);
        R(c, skirtCol, 8.5, seatY - 1.0, 3.0, 2.0);
        R(c, 'rgba(16,10,26,0.22)', 5.5, seatY - 0.5, 3.0, T);
        R(c, 'rgba(16,10,26,0.22)', 8.5, seatY + 0.5, 3.0, T);
      }
    } else {
      // Table seat (`MT-*`, `DT-6/8`): compact seated lap, zero dangling shins/shoes!
      R(c, OL, 5.5, seatY - 2.0, 6.0, 2.0);
      R(c, isSkirt ? skirtCol : legCol, 6.0, seatY - 1.5, 5.0, 1.0);
    }

    // Far right arm (-tx)
    const armH = isTable ? 2.5 : 3.5;
    span(L.shirt, 4.0, 15.0 + bob, 2.0, armH);
    R(c, 'rgba(12,8,18,0.18)', 4.0, 15.0 + bob, 2.0, armH);
    R(c, L.skin, 3.5, 15.0 + armH - 0.5 + bob, 1.5, 1.0);

    // Compact 3/4 Front-Left Torso (y = 14.5..20.0)
    R(c, OL, 5.0, 14.5 + bob, 4.0, 5.0);
    R(c, OL, 8.0, 15.5 + bob, 4.5, 5.0);
    R(c, L.shirt, 5.5, 15.0 + bob, 3.0, 4.0);
    R(c, L.shirt, 8.0, 16.0 + bob, 4.0, 4.0);
    R(c, 'rgba(255,246,222,0.20)', 5.5, 15.0 + bob, 3.0, T);
    R(c, 'rgba(255,246,222,0.18)', 8.5, 16.0 + bob, 3.5, T);
    R(c, 'rgba(16,10,26,0.18)', 10.5, 16.0 + bob, 1.5, 3.5);
    R(c, 'rgba(16,10,26,0.18)', 5.5, 18.0 + bob, 3.0, 1.0);
    R(c, 'rgba(16,10,26,0.18)', 8.5, 19.0 + bob, 3.0, 1.0);

    if (charStyle === 'executive') {
      R(c, innerCol, 6.0, 15.5 + bob, 2.5, 2.0);
      R(c, tieCol, 7.0, 15.5 + bob, 1.0, 3.0);
      R(c, '#e8c67a', 7.0, 17.0 + bob, 1.0, T);
      R(c, '#231c28', 5.5, 15.0 + bob, 1.5, 3.0);
      R(c, '#231c28', 8.5, 16.0 + bob, 1.5, 3.0);
    } else if (charStyle === 'casual') {
      R(c, innerCol, 6.0, 15.5 + bob, 2.5, 1.5);
      R(c, '#f4f1ea', 6.0, 16.5 + bob, T, 2.0);
      R(c, '#f4f1ea', 8.0, 17.0 + bob, T, 2.0);
    } else {
      R(c, innerCol, 6.0, 15.5 + bob, 2.5, 1.5);
      R(c, tieCol, 7.0, 15.5 + bob, 1.0, 3.0);
    }

    // Near left arm (+tx)
    span(L.shirt, 11.0, 16.0 + bob, 2.0, armH);
    R(c, 'rgba(255,246,222,0.18)', 11.0, 16.0 + bob, T, Math.max(1.0, armH - 1.5));
    if (rolled) {
      R(c, 'rgba(255,246,222,0.24)', 11.0, 16.0 + armH - 1.5 + bob, 2.0, T);
      R(c, L.skin, 10.5, 16.0 + armH - 1.0 + bob, 2.0, 1.2);
    } else {
      if (charStyle === 'executive') R(c, innerCol, 11.0, 16.0 + armH - 1.0 + bob, 2.0, T);
      R(c, L.skin, 10.5, 16.0 + armH - 0.5 + bob, 2.0, 1.0);
    }

    // Rounded 3/4 Front-Left Chibi Head (y = 5.0..14.0)
    R(c, OL, 12.5, 10.0 + bob, 1.5, 2.5);
    R(c, L.skin, 12.5, 10.5 + bob, 1.0, 1.5);
    R(c, OL, 4.5, 5.0 + bob, 8.0, 1.5);
    R(c, OL, 3.5, 6.0 + bob, 10.0, 2.0);
    R(c, OL, 2.5, 7.5 + bob, 11.5, 5.0);
    R(c, OL, 3.5, 12.0 + bob, 10.0, 2.0);
    R(c, OL, 5.0, 13.5 + bob, 7.5, 1.5);
    R(c, L.skin, 5.0, 5.5 + bob, 7.0, 1.0);
    R(c, L.skin, 4.0, 6.5 + bob, 9.0, 1.5);
    R(c, L.skin, 3.0, 8.0 + bob, 10.5, 4.5);
    R(c, L.skin, 4.0, 12.5 + bob, 9.0, 1.0);
    R(c, L.skin, 5.5, 13.5 + bob, 6.5, 1.0);
    R(c, 'rgba(255,246,222,0.18)', 5.5, 6.0 + bob, 4.5, 1.0);

    R(c, OL, 4.0, 9.0 + bob, 2.0, T);
    R(c, OL, 8.0, 9.5 + bob, 2.5, T);
    R(c, OL, 4.5, 9.0 + bob, 1.5, 2.0);
    R(c, OL, 8.0, 9.5 + bob, 2.0, 2.0);
    R(c, '#3a4670', 4.5, 10.5 + bob, 1.5, T);
    R(c, '#3a4670', 8.0, 11.0 + bob, 2.0, T);
    R(c, '#ffffff', 4.5, 9.5 + bob, T, 1.0);
    R(c, '#ffffff', 8.0, 10.0 + bob, 1.0, 1.0);
    R(c, 'rgba(235,105,115,0.45)', 3.5, 11.5 + bob, 1.5, 1.0);
    R(c, 'rgba(235,105,115,0.45)', 10.0, 12.0 + bob, 1.5, 1.0);
    R(c, '#b35c5c', 6.0, 13.0 + bob, 1.0, T);

    // 3/4 Front-Left Chibi Hair
    if (hairKind === 'none') {
      R(c, 'rgba(255,255,255,0.28)', 6.0, 6.0 + bob, 2.5, 1.0);
    } else if (hairKind === 'cap') {
      R(c, OL, 3.5, 4.5 + bob, 10.0, 3.5);
      R(c, '#2d689c', 4.0, 5.0 + bob, 9.0, 2.5);
      R(c, '#f4f1ea', 6.0, 5.5 + bob, 2.0, 1.0);
      R(c, '#1b4166', 2.0, 7.0 + bob, 9.5, 1.0);
      R(c, '#1b4166', 1.5, 7.5 + bob, 4.0, 1.0);
      R(c, hairCol, 11.0, 7.5 + bob, 2.5, 2.5);
    } else {
      R(c, OL, 4.0, 4.5 + bob, 9.0, 1.5);
      R(c, OL, 3.0, 5.5 + bob, 11.0, 2.5);
      R(c, hairCol, 4.5, 5.0 + bob, 8.0, 1.5);
      R(c, hairCol, 3.5, 6.0 + bob, 10.0, 2.0);
      R(c, hairCol, 11.5, 7.5 + bob, 2.0, 4.5);
      R(c, 'rgba(255,246,222,0.20)', 5.0, 5.5 + bob, 5.5, T);
      if (hairKind === 'ponytail') {
        R(c, hairBand, 12.5, 6.5 + bob, 1.5, 1.5);
        R(c, OL, 13.5, 7.0 + bob, 2.5, 5.0);
        R(c, hairCol, 13.5, 7.5 + bob, 2.0, 4.0);
        R(c, hairCol, 4.0, 7.5 + bob, 6.5, 1.0);
      } else if (hairKind === 'twinBuns') {
        R(c, OL, 3.0, 3.5 + bob, 3.0, 2.0);
        R(c, OL, 11.0, 4.5 + bob, 3.0, 2.0);
        R(c, hairCol, 3.5, 3.5 + bob, 2.0, 1.5);
        R(c, hairCol, 11.5, 4.5 + bob, 2.0, 1.5);
        R(c, hairBand, 4.0, 4.5 + bob, 1.5, T);
        R(c, hairBand, 11.5, 5.5 + bob, 1.5, T);
        R(c, hairCol, 4.0, 7.5 + bob, 6.5, 1.0);
      } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
        R(c, OL, 12.0, 9.5 + bob, 2.5, 5.5);
        R(c, hairCol, 12.0, 9.5 + bob, 2.0, 5.0);
        R(c, hairCol, 2.5, 7.5 + bob, 1.5, 3.5);
        R(c, hairCol, 5.0, 7.5 + bob, 5.5, 1.0);
      } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
        R(c, hairCol, 4.0, 4.0 + bob, 2.0, 1.5);
        R(c, hairCol, 7.5, 4.0 + bob, 2.0, 1.0);
        R(c, hairCol, 11.0, 4.0 + bob, 2.0, 1.5);
        R(c, hairCol, 3.5, 7.5 + bob, 2.5, 1.0);
        R(c, hairCol, 7.0, 7.5 + bob, 2.5, 1.0);
      } else if (hairKind === 'curlyPuff') {
        R(c, OL, 2.5, 4.0 + bob, 12.0, 4.0);
        R(c, hairCol, 3.0, 4.5 + bob, 11.0, 3.5);
        dither(c, 'rgba(255,246,222,0.16)', 4.0, 5.0 + bob, 9.0, 2.5);
      } else if (hairKind === 'ahogeMessy') {
        R(c, OL, 7.0, 4.0 + bob, 3.0, 1.0);
        R(c, hairCol, 7.5, 4.0 + bob, 2.0, 1.0);
        R(c, hairCol, 3.5, 7.5 + bob, 7.5, 1.0);
      } else {
        R(c, hairCol, 3.5, 7.5 + bob, 7.0, 1.0);
      }
    }

    if (L.accessory === 'glasses') {
      R(c, OL, 4.0, 9.0 + bob, 2.5, T);
      R(c, OL, 7.5, 9.5 + bob, 3.0, T);
      R(c, OL, 6.5, 9.5 + bob, 1.0, T);
      R(c, OL, 4.0, 11.0 + bob, 2.5, T);
      R(c, OL, 7.5, 11.5 + bob, 3.0, T);
      R(c, 'rgba(154,214,245,0.28)', 4.5, 9.5 + bob, 1.5, 1.5);
      R(c, 'rgba(154,214,245,0.28)', 8.0, 10.0 + bob, 2.0, 1.5);
    } else if (L.accessory === 'headset') {
      R(c, '#343746', 4.0, 4.5 + bob, 8.5, T);
      R(c, '#5fd068', 12.0, 9.5 + bob, 2.0, 3.0);
      R(c, '#4aa3d8', 8.5, 12.5 + bob, 4.0, T);
    }
  } else {
    // === 3/4 BACK-RIGHT ISOMETRIC SEATED CHIBI ===
    // Torso tucked strictly inside chairUp backrest (x = 6.5..10.5, y = 15.5..19.5) so 100% occluded!
    R(c, OL, 6.5, seatY - 3.0, 4.0, 2.0);
    R(c, isSkirt ? skirtCol : legCol, 7.0, seatY - 2.5, 3.0, 1.0);

    R(c, OL, 6.5, 15.5 + bob, 2.5, 3.5);
    R(c, OL, 8.5, 16.0 + bob, 2.0, 3.5);
    R(c, L.shirt, 7.0, 16.0 + bob, 2.0, 2.5);
    R(c, L.shirt, 8.5, 16.5 + bob, 1.5, 2.5);

    // Extended typing forearms & hands reaching forward from chair across the desk gap onto the keyboard
    const tapDownL = [0, 0.5, 0.2, 0.5][p];
    const tapDownR = [0.5, 0, 0.5, 0.2][p];
    R(c, OL, 13.5, 13.6 + tapDownL, 3.2, 1.8);
    R(c, rolled ? L.skin : L.shirt, 13.5, 14.0 + tapDownL, 1.8, 1.0);
    R(c, L.skin, 15.2, 13.6 + tapDownL, 1.2, 1.0);
    R(c, OL, 14.5, 14.5 + tapDownR, 3.5, 1.8);
    R(c, rolled ? L.skin : L.shirt, 14.5, 14.9 + tapDownR, 2.0, 1.0);
    R(c, L.skin, 16.5, 14.4 + tapDownR, 1.2, 1.0);

    // Big Rounded 3/4 Back-Right Chibi Head (sits cleanly above chairUp backrest rim)
    R(c, OL, 3.5, 9.0 + bob, 1.5, 2.5);
    R(c, L.skin, 4.0, 9.5 + bob, 1.0, 1.5);
    R(c, OL, 5.0, 5.0 + bob, 7.5, 1.5);
    R(c, OL, 4.0, 6.0 + bob, 9.5, 2.0);
    R(c, OL, 3.5, 7.5 + bob, 11.0, 5.0);
    R(c, OL, 4.0, 12.0 + bob, 10.0, 2.0);
    R(c, OL, 5.0, 13.5 + bob, 7.5, 1.0);
    R(c, L.skin, 5.5, 5.5 + bob, 6.5, 1.0);
    R(c, L.skin, 4.5, 6.5 + bob, 8.5, 1.5);
    R(c, L.skin, 4.0, 8.0 + bob, 10.0, 4.5);
    R(c, L.skin, 4.5, 12.5 + bob, 9.0, 1.0);
    R(c, L.skin, 5.5, 13.5 + bob, 6.5, 0.5);

    // 3/4 Back-Right Chibi Hair
    if (hairKind === 'none') {
      R(c, 'rgba(255,255,255,0.28)', 6.5, 6.0 + bob, 2.5, 1.0);
    } else if (hairKind === 'cap') {
      R(c, OL, 4.0, 4.5 + bob, 9.5, 6.5);
      R(c, '#2d689c', 4.5, 5.0 + bob, 8.5, 5.0);
      R(c, '#1b4166', 12.0, 6.0 + bob, 3.0, 1.0);
      R(c, '#1b4166', 6.5, 9.5 + bob, 2.5, 1.0);
      R(c, hairCol, 4.5, 10.5 + bob, 7.5, 2.0);
    } else {
      R(c, OL, 4.5, 4.5 + bob, 8.5, 1.5);
      R(c, OL, 3.5, 5.5 + bob, 10.0, 7.5);
      R(c, hairCol, 5.0, 5.0 + bob, 7.5, 1.5);
      R(c, hairCol, 4.0, 6.0 + bob, 9.0, 6.5);
      R(c, hairCol, 4.5, 12.5 + bob, 7.5, 1.0);
      R(c, 'rgba(255,246,222,0.18)', 5.5, 5.5 + bob, 5.0, T);
      R(c, 'rgba(16,10,26,0.20)', 4.5, 11.5 + bob, 7.5, 1.5);

      if (hairKind === 'ponytail') {
        R(c, hairBand, 6.0, 7.5 + bob, 2.5, 1.0);
        R(c, OL, 5.5, 8.5 + bob, 3.5, 4.5);
        R(c, hairCol, 6.0, 8.5 + bob, 2.5, 3.5);
      } else if (hairKind === 'twinBuns') {
        R(c, OL, 3.0, 3.5 + bob, 3.5, 2.5);
        R(c, OL, 10.5, 4.5 + bob, 3.5, 2.5);
        R(c, hairCol, 3.5, 3.5 + bob, 2.5, 2.0);
        R(c, hairCol, 11.0, 4.5 + bob, 2.5, 2.0);
        R(c, hairBand, 4.0, 5.0 + bob, 1.5, T);
        R(c, hairBand, 11.5, 6.0 + bob, 1.5, T);
      } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
        R(c, OL, 4.5, 12.5 + bob, 7.5, 2.0);
        R(c, hairCol, 5.0, 12.5 + bob, 6.5, 1.5);
      } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
        R(c, hairCol, 4.5, 4.0 + bob, 2.0, 1.5);
        R(c, hairCol, 7.5, 4.0 + bob, 2.0, 1.0);
        R(c, hairCol, 10.5, 4.0 + bob, 2.0, 1.5);
      } else if (hairKind === 'ahogeMessy') {
        R(c, OL, 7.0, 4.0 + bob, 3.0, 1.0);
        R(c, hairCol, 7.5, 4.0 + bob, 2.0, 1.0);
      } else if (hairKind === 'curlyPuff') {
        R(c, OL, 3.0, 4.0 + bob, 11.5, 8.0);
        R(c, hairCol, 3.5, 4.5 + bob, 10.5, 7.0);
        dither(c, 'rgba(255,246,222,0.16)', 4.5, 5.0 + bob, 8.5, 5.0);
      }
    }

    if (L.accessory === 'headset') {
      R(c, '#343746', 4.5, 4.5 + bob, 8.0, T);
      R(c, '#5fd068', 3.5, 9.0 + bob, 1.5, 3.0);
      R(c, '#4aa3d8', 11.5, 11.0 + bob, 2.5, T);
    }
  }
  c.restore();
}

/**
 * 2:1 isometric standing & walking renderer for Classic Pixel (`16x24`).
 * - `down` (+ty, Down-Left) and `right` (+tx, Down-Right) are 3/4 Front mirrors.
 * - `up` (-ty, Up-Right) and `left` (-tx, Up-Left) are 3/4 Back mirrors.
 */
function drawClassicIso(c: Ctx, L: Look, dir: D3, pose: number, isIdle: boolean) {
  const isFront = dir === 'down' || dir === 'right';
  const flip = dir === 'right' || dir === 'left';
  const px = (x: number, w: number) => (flip ? 16 - x - w : x);
  const ty = isIdle ? [0, -0.5, -0.5, 0][pose % 4] : [0, -0.5, 0, -0.5][pose % 4];
  const p = pose % 4;

  // --- 1. Legs with 2:1 isometric floor stance & diagonal stride (0.5-aligned) ---
  const drawLeg = (x: number, topY: number, len: number, lifted: boolean, dark: boolean) => {
    const lx = px(x, 3.5);
    R(c, OL, lx, topY, 3.5, len + 1.5);
    R(c, L.pants, lx + 0.5, topY, 2.5, len);
    if (dark) R(c, 'rgba(16,10,26,0.20)', lx + 0.5, topY, 2.5, len);
    else R(c, 'rgba(255,246,222,0.10)', lx + 0.5, topY + 0.5, 1.0, Math.max(1, len - 1));
    R(c, '#2a2230', lx + 0.5, topY + len, 2.5, 1.0);
    if (lifted && !isFront) R(c, '#d8d0c4', lx + 0.5, topY + len + 0.5, 2.0, 0.5);
  };

  if (isIdle) {
    drawLeg(5.0, 16.5, 5.0, false, !isFront);
    drawLeg(8.5, 17.5, 5.0, false, isFront);
  } else {
    const phase = isFront ? p : (p + 2) % 4;
    if (phase === 0) {
      drawLeg(4.0, 17.0, 5.0, false, !isFront);
      drawLeg(9.0, 16.0, 5.0, false, isFront);
    } else if (phase === 1) {
      drawLeg(5.0, 16.5, 5.0, false, !isFront);
      drawLeg(8.5, 16.0, 4.0, true, isFront);
    } else if (phase === 2) {
      drawLeg(6.5, 16.0, 5.0, false, !isFront);
      drawLeg(7.0, 17.5, 5.0, false, isFront);
    } else {
      drawLeg(5.0, 16.0, 4.0, true, !isFront);
      drawLeg(8.5, 17.0, 5.0, false, isFront);
    }
  }

  // --- 2. Far Arm (counter-swinging along isometric diagonal) ---
  const armSwX = isIdle ? 0 : [1.0, 0, -1.0, 0][p] * (isFront ? 1 : -1);
  const armSwY = isIdle ? 0 : [0.5, 0, -0.5, 0][p] * (isFront ? 1 : -1);
  if (isFront) {
    const fax = px(3.0 - armSwX, 2.5);
    const fay = 9.0 + ty + armSwY;
    B(c, fax, fay, 2.5, 6.5, L.shirt);
    R(c, L.skin, fax + 0.5, fay + 5.0, 1.5, 1.0);
  } else {
    const fax = px(3.0 + armSwX, 2.5);
    const fay = 9.0 + ty - armSwY;
    B(c, fax, fay, 2.5, 6.5, L.shirt);
    R(c, L.skin, fax + 0.5, fay + 5.0, 1.5, 1.0);
  }

  // --- 3. Torso with 2:1 isometric shoulder & waist slope ---
  R(c, OL, px(4.0, 4.5), 8.5 + ty, 4.5, 8.5);
  R(c, OL, px(8.0, 4.5), 9.5 + ty, 4.5, 8.5);
  R(c, L.shirt, px(4.5, 4.0), 9.0 + ty, 4.0, 7.5);
  R(c, L.shirt, px(8.0, 4.0), 10.0 + ty, 4.0, 7.5);
  R(c, 'rgba(255,246,222,0.18)', px(4.5, 3.5), 9.0 + ty, 3.5, 1.0);
  R(c, 'rgba(255,246,222,0.16)', px(8.5, 3.5), 10.0 + ty, 3.5, 1.0);
  R(c, 'rgba(16,10,26,0.18)', px(10.5, 1.5), 10.5 + ty, 1.5, 6.5);
  if (isFront) R(c, L.skin, px(6.5, 2.0), 9.5 + ty, 2.0, 1.0);
  dither(c, 'rgba(16,10,26,0.18)', px(5.0, 6.5), 13.0 + ty, 6.5, 3.0);

  // --- 4. Near Arm (lower-right +tx side) ---
  const nax = px(11.0 + armSwX, 2.5);
  const nay = 10.0 + ty - armSwY;
  B(c, nax, nay, 2.5, 6.5, L.shirt);
  R(c, 'rgba(255,246,222,0.14)', nax + 0.5, nay + 0.5, 1.5, TEXEL);
  R(c, L.skin, nax + 0.5, nay + 5.0, 1.5, 1.0);

  // --- 5. 3/4 Isometric Head (0.5-aligned, hair flush with top crown) ---
  B(c, px(3.0, 9.5), 0.5 + ty, 9.5, 9.0, L.skin);
  R(c, 'rgba(255,246,222,0.14)', px(4.0, 7.5), 1.5 + ty, 7.5, 1.0);
  dither(c, 'rgba(120,70,40,0.16)', px(4.0, 7.5), 6.5 + ty, 7.5, 2.5);
  const style = L.hairStyle ?? 'flat';
  const hairCol = style === 'cap' ? '#2d689c' : L.hair;

  if (isFront) {
    if (style !== 'none') {
      R(c, hairCol, px(3.5, 8.5), 1.0 + ty, 8.5, 2.5);
      R(c, hairCol, px(10.0, 2.0), 3.0 + ty, 2.0, 4.0);
      if (style === 'spike') {
        R(c, hairCol, px(4.5, 2.0), 0.0 + ty, 2.0, 1.0);
        R(c, hairCol, px(8.0, 2.0), 0.0 + ty, 2.0, 1.0);
      } else if (style === 'cap') {
        R(c, '#1d456b', px(2.0, 8.5), 3.0 + ty, 8.5, 1.0);
      }
      R(c, 'rgba(255,246,222,0.16)', px(4.5, 6.0), 1.0 + ty, 6.0, TEXEL);
    }
    R(c, OL, px(4.5, 1.0), 5.0 + ty, 1.0, 2.0);
    R(c, OL, px(8.0, 1.0), 5.5 + ty, 1.0, 2.0);
    R(c, '#b0605a', px(6.0, 1.5), 7.5 + ty, 1.5, 1.0);
    if (L.accessory === 'glasses') {
      R(c, '#1d1722', px(3.5, 2.5), 5.0 + ty, 2.5, TEXEL);
      R(c, '#1d1722', px(7.5, 2.5), 5.5 + ty, 2.5, TEXEL);
      R(c, '#1d1722', px(6.0, 1.5), 5.5 + ty, 1.5, TEXEL);
    } else if (L.accessory === 'headset') {
      R(c, '#343746', px(3.5, 8.0), 1.0 + ty, 8.0, TEXEL);
      R(c, '#5fd068', px(11.5, 1.5), 5.0 + ty, 1.5, 2.5);
      R(c, '#4aa3d8', px(8.5, 3.0), 7.5 + ty, 3.0, TEXEL);
    }
  } else {
    if (style !== 'none') {
      R(c, hairCol, px(3.5, 7.5), 1.0 + ty, 7.5, style === 'cap' ? 6.0 : 7.0);
      if (style === 'spike') {
        R(c, hairCol, px(4.5, 2.0), 0.0 + ty, 2.0, 1.0);
        R(c, hairCol, px(8.0, 2.0), 0.0 + ty, 2.0, 1.0);
      } else if (style === 'cap') {
        R(c, '#1d456b', px(10.5, 3.5), 2.5 + ty, 3.5, 1.0);
      }
      R(c, 'rgba(255,246,222,0.14)', px(4.5, 5.5), 1.0 + ty, 5.5, TEXEL);
    }
    if (L.accessory === 'headset') {
      R(c, '#343746', px(3.5, 7.5), 1.0 + ty, 7.5, TEXEL);
      R(c, '#5fd068', px(2.5, 1.5), 4.5 + ty, 1.5, 2.5);
    }
  }
}

/**
 * 2:1 isometric standing & walking renderer for Chibi styles (`16x24`).
 * - `down` (+ty, Down-Left) and `right` (+tx, Down-Right) share a mirrored 3/4 Front pose.
 * - `up` (-ty, Up-Right) and `left` (-tx, Up-Left) share a mirrored 3/4 Back pose.
 */
function drawChibiIso(
  c: Ctx,
  L: Look,
  dir: D3,
  pose: number,
  isIdle: boolean,
  charStyle: Exclude<CharacterStyle, 'classic'>,
) {
  const T = TEXEL;
  const isFront = dir === 'down' || dir === 'right';
  const flip = dir === 'right' || dir === 'left';
  const px = (x: number, w: number) => (flip ? 16 - x - w : x);
  const span = (col: string, x: number, y: number, w: number, h: number) => {
    const sx = px(x, w);
    R(c, OL, sx - T, y - T, w + 2 * T, h + 2 * T);
    R(c, col, sx, y, w, h);
  };

  const isWalk = !isIdle;
  const p = pose % 4;
  const walkBob = isWalk ? [0, -0.5, 0, -0.5][p] : 0;
  const idleBob = isIdle ? [0, -0.5, -0.5, 0][p] : 0;
  const ty = isWalk ? walkBob : idleBob;
  const hairLag = isWalk ? [0, 0.5, 0, 0.5][p] : isIdle && p === 1 ? 0.5 : 0;
  const blink = isIdle && p === 2;

  const outfit =
    charStyle === 'executive'
      ? 1
      : charStyle === 'casual'
        ? 3
        : (L.outfit ?? 0) % 4;
  const isSkirt = L.bottom === 'skirt' && (charStyle !== 'executive' || outfit !== 1 || (L.outfit ?? 0) % 2 === 1);
  const skirtCol = charStyle === 'executive' ? '#25293b' : L.pants;
  const legCol = charStyle === 'executive' ? '#25293b' : L.pants;
  const skinOrTights = charStyle === 'executive' ? '#2d293a' : L.skin;
  const shoeCol = charStyle === 'casual' ? '#3b4b66' : charStyle === 'executive' ? '#1b1622' : '#2a2030';
  const tieCol = TIES[(outfit + (L.hair.charCodeAt(1) || 0)) % TIES.length];
  const innerCol = '#f4f1ea';
  const rolled = charStyle === 'casual';
  const hairKind = resolveChibiHair(L);
  const hairCol = L.hair;
  const hairY = ty + hairLag;
  const hairBand = charStyle === 'executive' ? '#d4b46a' : '#e05d76';

  const drawShoe = (x: number, y: number, w: number) => {
    const sx = px(x, w);
    R(c, OL, sx - T, y - T, w + 2 * T, 1.5 + 2 * T);
    R(c, shoeCol, sx, y, w, 1.5);
    if (charStyle === 'casual') {
      R(c, '#f0ede4', sx, y + 1.0, w, T);
      R(c, 'rgba(255,255,255,0.45)', sx + (flip ? w - 1.0 : T), y, T, T);
    } else {
      R(c, 'rgba(255,246,222,0.28)', sx + T, y, w - 1.0, T);
    }
  };

  // --- 1. Stubby Chibi Legs on 2:1 Isometric Floor Plane (0.5-aligned) ---
  const legPaint = isSkirt ? skinOrTights : legCol;
  const drawIsoLeg = (lx: number, footY: number, lifted: boolean, dark: boolean, skirtAnchorY: number) => {
    const lyTop = (isSkirt ? skirtAnchorY : 16.5) + ty;
    const len = Math.max(1.5, footY - lyTop);
    const slx = px(lx, 2.0);
    R(c, OL, slx - T, lyTop, 3.0, len + T);
    R(c, legPaint, slx, lyTop, 2.0, len);
    if (dark) R(c, 'rgba(12,8,18,0.24)', slx, lyTop, 2.0, len);
    else R(c, 'rgba(255,246,222,0.12)', slx + T, lyTop, T, Math.max(T, len - 1));
    drawShoe(lx - (isFront ? 0.5 : 0), footY, 2.5);
    if (lifted && !isFront) {
      R(c, '#d8d0c4', px(lx, 2.0), footY + 0.5, 2.0, 1.0);
    }
  };

  if (!isSkirt) {
    R(c, OL, px(5.0, 3.5), 16.0 + ty, 3.5, 2.0);
    R(c, OL, px(8.0, 3.5), 17.0 + ty, 3.5, 2.0);
    R(c, legCol, px(5.5, 3.0), 16.5 + ty, 3.0, 1.0);
    R(c, legCol, px(8.0, 3.0), 17.5 + ty, 3.0, 1.0);
  }

  if (isIdle) {
    drawIsoLeg(5.0, 20.5, false, !isFront, 17.5);
    drawIsoLeg(8.5, 21.5, false, isFront, 18.5);
  } else {
    const phase = isFront ? p : (p + 2) % 4;
    if (phase === 0) {
      drawIsoLeg(4.0, 21.5, false, !isFront, 17.5);
      drawIsoLeg(9.5, 21.0, false, isFront, 18.5);
    } else if (phase === 1) {
      drawIsoLeg(5.0, 20.5, false, !isFront, 17.5);
      drawIsoLeg(8.0, 20.0, true, isFront, 18.5);
    } else if (phase === 2) {
      drawIsoLeg(6.5, 20.0, false, !isFront, 17.5);
      drawIsoLeg(7.5, 22.0, false, isFront, 18.5);
    } else {
      drawIsoLeg(5.0, 20.0, true, !isFront, 17.5);
      drawIsoLeg(8.5, 21.5, false, isFront, 18.5);
    }
  }

  if (isSkirt) {
    R(c, OL, px(4.5, 4.0), 16.0 + ty, 4.0, 3.0);
    R(c, OL, px(7.5, 4.0), 16.5 + ty, 4.0, 3.0);
    R(c, skirtCol, px(5.0, 3.5), 16.5 + ty, 3.5, 2.0);
    R(c, skirtCol, px(8.0, 3.5), 17.0 + ty, 3.5, 2.0);
    R(c, 'rgba(16,10,26,0.22)', px(5.0, 3.5), 18.0 + ty, 3.5, T);
    R(c, 'rgba(16,10,26,0.22)', px(8.0, 3.5), 18.5 + ty, 3.5, T);
  }

  // --- 2. Far Chibi Arm (upper-left -tx side, swinging along diagonal) ---
  const armPhase = isFront ? p : (p + 2) % 4;
  const farSw = isWalk ? [-1.0, 0, 1.0, 0][armPhase] : 0;
  const farSwY = isWalk ? [-0.5, 0, 0.5, 0][armPhase] : 0;
  const farAx = 3.0 + farSw;
  const farAy = 12.0 + ty - farSwY;
  span(L.shirt, farAx, farAy, 2.0, 3.5);
  R(c, 'rgba(12,8,18,0.22)', px(farAx, 2.0), farAy, 2.0, 3.5);
  R(c, L.skin, px(farAx + 0.5, 1.5), farAy + 3.0, 1.5, 1.0);

  // --- 3. Petite Compact Chibi Torso with 2:1 Isometric Shoulder & Hem Slope ---
  R(c, OL, px(4.5, 4.0), 12.0 + ty, 4.0, 5.0);
  R(c, OL, px(8.0, 4.0), 12.5 + ty, 4.0, 5.5);
  R(c, L.shirt, px(5.0, 3.5), 12.5 + ty, 3.5, 4.0);
  R(c, L.shirt, px(8.0, 3.5), 13.0 + ty, 3.5, 4.5);
  R(c, 'rgba(255,246,222,0.20)', px(5.0, 3.5), 12.5 + ty, 3.5, T);
  R(c, 'rgba(255,246,222,0.18)', px(8.5, 3.0), 13.0 + ty, 3.0, T);
  R(c, 'rgba(16,10,26,0.18)', px(10.0, 1.5), 13.5 + ty, 1.5, 4.0);
  R(c, 'rgba(16,10,26,0.18)', px(5.0, 3.5), 15.5 + ty, 3.5, 1.0);
  R(c, 'rgba(16,10,26,0.18)', px(8.5, 3.0), 16.5 + ty, 3.0, 1.0);

  if (isFront) {
    if (charStyle === 'executive') {
      R(c, innerCol, px(6.0, 2.5), 12.5 + ty, 2.5, 2.0);
      R(c, tieCol, px(6.5, 1.0), 12.5 + ty, 1.0, 3.5);
      R(c, '#e8c67a', px(6.5, 1.0), 14.0 + ty, 1.0, T);
      R(c, '#231c28', px(5.0, 1.5), 12.5 + ty, 1.5, 3.0);
      R(c, '#231c28', px(8.0, 1.5), 13.0 + ty, 1.5, 3.0);
      R(c, '#f4f1ea', px(9.5, 1.0), 14.5 + ty, 1.0, T);
    } else if (charStyle === 'casual') {
      R(c, innerCol, px(6.0, 2.5), 12.5 + ty, 2.5, 1.5);
      if (outfit % 2 === 0) {
        R(c, '#f4f1ea', px(6.0, T), 13.5 + ty, T, 2.0);
        R(c, '#f4f1ea', px(8.0, T), 14.0 + ty, T, 2.0);
      } else {
        R(c, innerCol, px(6.5, 1.5), 12.5 + ty, 1.5, 3.5);
      }
    } else {
      if (outfit === 0 || outfit === 2) {
        R(c, innerCol, px(5.5, 2.5), 12.5 + ty, 2.5, 1.5);
        R(c, tieCol, px(6.5, 1.0), 12.5 + ty, 1.0, 3.0);
      } else {
        R(c, innerCol, px(6.0, 2.5), 12.5 + ty, 2.5, 1.5);
        R(c, '#c94c64', px(6.5, 1.5), 13.0 + ty, 1.5, 1.0);
      }
    }
  } else {
    if (charStyle === 'casual') {
      R(c, 'rgba(16,10,26,0.24)', px(6.0, 3.5), 12.5 + ty, 3.5, 1.5);
    } else if (charStyle === 'executive') {
      R(c, innerCol, px(7.0, 2.0), 12.5 + ty, 2.0, T);
      R(c, 'rgba(16,10,26,0.24)', px(8.0, 1.0), 15.0 + ty, 1.0, 2.0);
    } else {
      R(c, innerCol, px(7.0, 2.0), 12.5 + ty, 2.0, T);
    }
  }

  // --- 4. Near Chibi Arm (lower-right +tx side, counter-swinging along diagonal) ---
  const nearSw = isWalk ? [1.0, 0, -1.0, 0][armPhase] : 0;
  const nearSwY = isWalk ? [0.5, 0, -0.5, 0][armPhase] : 0;
  const nearAx = 10.5 + nearSw;
  const nearAy = 13.0 + ty - nearSwY;
  span(L.shirt, nearAx, nearAy, 2.0, 4.0);
  R(c, 'rgba(255,246,222,0.18)', px(nearAx, T), nearAy, T, 2.0);
  if (rolled) {
    R(c, 'rgba(255,246,222,0.24)', px(nearAx, 2.0), nearAy + 2.0, 2.0, T);
    R(c, L.skin, px(nearAx, 2.0), nearAy + 2.5, 2.0, 1.5);
  } else {
    if (charStyle === 'executive') R(c, innerCol, px(nearAx, 2.0), nearAy + 2.5, 2.0, T);
    R(c, L.skin, px(nearAx + T, 1.5), nearAy + 3.0, 1.5, 1.0);
  }

  // --- 5. Big Rounded 3/4 Isometric Chibi Head (strictly 0.5-aligned) ---
  if (isFront) {
    R(c, OL, px(12.0, 1.5), 7.0 + ty, 1.5, 2.5);
    R(c, L.skin, px(12.0, 1.0), 7.5 + ty, 1.0, 1.5);
    R(c, OL, px(4.0, 8.0), 2.0 + ty, 8.0, 1.5);
    R(c, OL, px(3.0, 10.0), 3.0 + ty, 10.0, 2.0);
    R(c, OL, px(2.0, 11.5), 4.5 + ty, 11.5, 5.0);
    R(c, OL, px(3.0, 10.0), 9.0 + ty, 10.0, 2.0);
    R(c, OL, px(4.5, 7.5), 10.5 + ty, 7.5, 1.5);
    R(c, L.skin, px(4.5, 7.0), 2.5 + ty, 7.0, 1.0);
    R(c, L.skin, px(3.5, 9.0), 3.5 + ty, 9.0, 1.5);
    R(c, L.skin, px(2.5, 10.5), 5.0 + ty, 10.5, 4.5);
    R(c, L.skin, px(3.5, 9.0), 9.5 + ty, 9.0, 1.0);
    R(c, L.skin, px(5.0, 6.5), 10.5 + ty, 6.5, 1.0);
    R(c, 'rgba(255,246,222,0.18)', px(5.0, 4.5), 3.0 + ty, 4.5, 1.0);

    // 3/4 Front eyes (clean 0.5-aligned: y = 6.0 far, y = 6.5 near)
    if (blink) {
      R(c, OL, px(3.5, 2.0), 7.0 + ty, 2.0, T);
      R(c, OL, px(7.5, 2.0), 7.5 + ty, 2.0, T);
    } else {
      R(c, OL, px(3.5, 2.0), 6.0 + ty, 2.0, T);
      R(c, OL, px(7.5, 2.5), 6.5 + ty, 2.5, T);
      R(c, OL, px(4.0, 1.5), 6.0 + ty, 1.5, 2.0);
      R(c, OL, px(7.5, 2.0), 6.5 + ty, 2.0, 2.0);
      R(c, '#3a4670', px(4.0, 1.5), 7.5 + ty, 1.5, T);
      R(c, '#3a4670', px(7.5, 2.0), 8.0 + ty, 2.0, T);
      R(c, '#ffffff', px(4.0, T), 6.5 + ty, T, 1.0);
      R(c, '#ffffff', px(7.5, 1.0), 7.0 + ty, 1.0, 1.0);
    }
    // Rosy cheek blush strictly below eyes & centered petite smile
    R(c, 'rgba(235,105,115,0.45)', px(3.0, 1.5), 8.5 + ty, 1.5, 1.0);
    R(c, 'rgba(235,105,115,0.45)', px(9.5, 1.5), 9.0 + ty, 1.5, 1.0);
    R(c, '#b35c5c', px(5.5, 1.0), 10.0 + ty, 1.0, T);
  } else {
    // 3/4 Back-Right (or mirrored Back-Left) Chibi Head
    R(c, OL, px(3.0, 1.5), 6.0 + ty, 1.5, 2.5);
    R(c, L.skin, px(3.5, 1.0), 6.5 + ty, 1.0, 1.5);
    R(c, OL, px(4.5, 7.5), 2.0 + ty, 7.5, 1.5);
    R(c, OL, px(3.5, 9.5), 3.0 + ty, 9.5, 2.0);
    R(c, OL, px(3.0, 11.0), 4.5 + ty, 11.0, 5.0);
    R(c, OL, px(3.5, 10.0), 9.0 + ty, 10.0, 2.0);
    R(c, OL, px(4.5, 7.5), 10.5 + ty, 7.5, 1.5);
    R(c, L.skin, px(5.0, 6.5), 2.5 + ty, 6.5, 1.0);
    R(c, L.skin, px(4.0, 8.5), 3.5 + ty, 8.5, 1.5);
    R(c, L.skin, px(3.5, 10.0), 5.0 + ty, 10.0, 4.5);
    R(c, L.skin, px(4.0, 9.0), 9.5 + ty, 9.0, 1.0);
    R(c, L.skin, px(5.0, 6.5), 10.5 + ty, 6.5, 1.0);
  }

  // --- 6. 3/4 Isometric Chibi Hair (crown + bangs kept clear of eyes) ---
  if (hairKind === 'none') {
    R(c, 'rgba(255,255,255,0.28)', px(5.5, 2.5), 3.0 + ty, 2.5, 1.0);
  } else if (hairKind === 'cap') {
    if (isFront) {
      R(c, OL, px(3.0, 10.0), 1.5 + ty, 10.0, 3.5);
      R(c, '#2d689c', px(3.5, 9.0), 2.0 + ty, 9.0, 2.5);
      R(c, '#f4f1ea', px(5.5, 2.0), 2.5 + ty, 2.0, 1.0);
      R(c, '#1b4166', px(1.5, 9.5), 4.0 + ty, 9.5, 1.0);
      R(c, '#1b4166', px(1.0, 4.0), 4.5 + ty, 4.0, 1.0);
      R(c, hairCol, px(10.5, 2.5), 4.5 + ty, 2.5, 2.5);
    } else {
      R(c, OL, px(3.5, 9.5), 1.5 + ty, 9.5, 6.5);
      R(c, '#2d689c', px(4.0, 8.5), 2.0 + ty, 8.5, 5.0);
      R(c, '#1b4166', px(11.5, 3.0), 3.0 + ty, 3.0, 1.0);
      R(c, '#1b4166', px(6.0, 2.5), 6.5 + ty, 2.5, 1.0);
      R(c, hairCol, px(4.0, 7.5), 7.5 + ty, 7.5, 2.0);
    }
  } else if (isFront) {
    R(c, OL, px(3.5, 9.0), 1.5 + ty, 9.0, 1.5);
    R(c, OL, px(2.5, 11.0), 2.5 + ty, 11.0, 2.5);
    R(c, hairCol, px(4.0, 8.0), 2.0 + ty, 8.0, 1.5);
    R(c, hairCol, px(3.0, 10.0), 3.0 + ty, 10.0, 2.0);
    R(c, hairCol, px(11.0, 2.0), 4.5 + ty, 2.0, 4.5);
    R(c, 'rgba(255,246,222,0.20)', px(4.5, 5.5), 2.5 + ty, 5.5, T);

    if (hairKind === 'ponytail') {
      R(c, hairBand, px(12.0, 1.5), 3.5 + hairY, 1.5, 1.5);
      R(c, OL, px(13.0, 2.5), 4.0 + hairY, 2.5, 5.0);
      R(c, hairCol, px(13.0, 2.0), 4.5 + hairY, 2.0, 4.0);
      R(c, hairCol, px(3.5, 6.5), 4.5 + ty, 6.5, 1.0);
    } else if (hairKind === 'twinBuns') {
      R(c, OL, px(2.5, 3.0), 0.5 + hairY, 3.0, 2.0);
      R(c, OL, px(10.5, 3.0), 1.5 + hairY, 3.0, 2.0);
      R(c, hairCol, px(3.0, 2.0), 0.5 + hairY, 2.0, 1.5);
      R(c, hairCol, px(11.0, 2.0), 1.5 + hairY, 2.0, 1.5);
      R(c, hairBand, px(3.5, 1.5), 1.5 + hairY, 1.5, T);
      R(c, hairBand, px(11.0, 1.5), 2.5 + hairY, 1.5, T);
      R(c, hairCol, px(3.5, 6.5), 4.5 + ty, 6.5, 1.0);
    } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
      R(c, OL, px(11.5, 2.5), 6.5 + hairY, 2.5, 6.0);
      R(c, hairCol, px(11.5, 2.0), 6.5 + hairY, 2.0, 5.5);
      R(c, hairCol, px(2.0, 1.5), 4.5 + ty, 1.5, 3.5);
      R(c, hairCol, px(4.5, 5.5), 4.5 + ty, 5.5, 1.0);
    } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
      R(c, hairCol, px(3.5, 2.0), 1.0 + hairY, 2.0, 1.5);
      R(c, hairCol, px(7.0, 2.0), 1.0 + hairY, 2.0, 1.0);
      R(c, hairCol, px(10.5, 2.0), 1.0 + hairY, 2.0, 1.5);
      R(c, hairCol, px(3.0, 2.5), 4.5 + ty, 2.5, 1.0);
      R(c, hairCol, px(6.5, 2.5), 4.5 + ty, 2.5, 1.0);
    } else if (hairKind === 'curlyPuff') {
      R(c, OL, px(2.0, 12.0), 1.0 + ty, 12.0, 4.0);
      R(c, hairCol, px(2.5, 11.0), 1.5 + ty, 11.0, 3.5);
      dither(c, 'rgba(255,246,222,0.16)', px(3.5, 9.0), 2.0 + ty, 9.0, 2.5);
    } else if (hairKind === 'ahogeMessy') {
      R(c, OL, px(6.5, 3.0), 1.0 + hairY, 3.0, 1.0);
      R(c, hairCol, px(7.0, 2.0), 1.0 + hairY, 2.0, 1.0);
      R(c, hairCol, px(3.0, 7.5), 4.5 + ty, 7.5, 1.0);
    } else {
      R(c, hairCol, px(3.0, 7.0), 4.5 + ty, 7.0, 1.0);
    }
  } else {
    R(c, OL, px(4.0, 8.5), 1.5 + ty, 8.5, 1.5);
    R(c, OL, px(3.0, 10.0), 2.5 + ty, 10.0, 7.5);
    R(c, hairCol, px(4.5, 7.5), 2.0 + ty, 7.5, 1.5);
    R(c, hairCol, px(3.5, 9.0), 3.0 + ty, 9.0, 6.5);
    R(c, hairCol, px(4.0, 7.5), 9.5 + ty, 7.5, 1.0);
    R(c, 'rgba(255,246,222,0.18)', px(5.0, 5.0), 2.5 + ty, 5.0, T);
    R(c, 'rgba(16,10,26,0.20)', px(4.0, 7.5), 8.5 + ty, 7.5, 1.5);

    if (hairKind === 'ponytail') {
      R(c, hairBand, px(5.5, 2.5), 4.5 + hairY, 2.5, 1.0);
      R(c, OL, px(5.0, 3.5), 5.5 + hairY, 3.5, 5.0);
      R(c, hairCol, px(5.5, 2.5), 5.5 + hairY, 2.5, 4.0);
    } else if (hairKind === 'twinBuns') {
      R(c, OL, px(2.5, 3.5), 0.5 + hairY, 3.5, 2.5);
      R(c, OL, px(10.0, 3.5), 1.5 + hairY, 3.5, 2.5);
      R(c, hairCol, px(3.0, 2.5), 0.5 + hairY, 2.5, 2.0);
      R(c, hairCol, px(10.5, 2.5), 1.5 + hairY, 2.5, 2.0);
      R(c, hairBand, px(3.5, 1.5), 2.0 + hairY, 1.5, T);
      R(c, hairBand, px(11.0, 1.5), 3.0 + hairY, 1.5, T);
    } else if (hairKind === 'wavyLong' || hairKind === 'longLocks') {
      R(c, OL, px(3.5, 8.5), 9.5 + hairY, 8.5, 3.5);
      R(c, hairCol, px(4.0, 7.5), 9.5 + hairY, 7.5, 3.0);
      R(c, 'rgba(16,10,26,0.18)', px(4.0, 7.5), 11.5 + hairY, 7.5, 1.0);
    } else if (hairKind === 'animeSpikes' || hairKind === 'tousledSpikes') {
      R(c, hairCol, px(4.0, 2.0), 1.0 + hairY, 2.0, 1.5);
      R(c, hairCol, px(7.0, 2.0), 1.0 + hairY, 2.0, 1.0);
      R(c, hairCol, px(10.0, 2.0), 1.0 + hairY, 2.0, 1.5);
    } else if (hairKind === 'ahogeMessy') {
      R(c, OL, px(6.5, 3.0), 1.0 + hairY, 3.0, 1.0);
      R(c, hairCol, px(7.0, 2.0), 1.0 + hairY, 2.0, 1.0);
    } else if (hairKind === 'curlyPuff') {
      R(c, OL, px(2.5, 11.5), 1.0 + ty, 11.5, 8.0);
      R(c, hairCol, px(3.0, 10.5), 1.5 + ty, 10.5, 7.0);
      dither(c, 'rgba(255,246,222,0.16)', px(4.0, 8.5), 2.0 + ty, 8.5, 5.0);
    }
  }

  // --- 7. 3/4 Isometric Accessories (0.5-aligned) ---
  if (L.accessory === 'glasses') {
    if (isFront) {
      R(c, OL, px(3.5, 2.5), 6.0 + ty, 2.5, T);
      R(c, OL, px(7.0, 3.0), 6.5 + ty, 3.0, T);
      R(c, OL, px(6.0, 1.0), 6.5 + ty, 1.0, T);
      R(c, OL, px(3.5, 2.5), 8.0 + ty, 2.5, T);
      R(c, OL, px(7.0, 3.0), 8.5 + ty, 3.0, T);
      R(c, 'rgba(154,214,245,0.28)', px(4.0, 1.5), 6.5 + ty, 1.5, 1.5);
      R(c, 'rgba(154,214,245,0.28)', px(7.5, 2.0), 7.0 + ty, 2.0, 1.5);
    }
  } else if (L.accessory === 'headset') {
    if (isFront) {
      R(c, '#343746', px(3.5, 8.5), 1.5 + ty, 8.5, T);
      R(c, '#5fd068', px(11.5, 2.0), 6.5 + ty, 2.0, 3.0);
      R(c, '#4aa3d8', px(8.0, 4.0), 9.5 + ty, 4.0, T);
    } else {
      R(c, '#343746', px(4.0, 8.0), 1.5 + ty, 8.0, T);
      R(c, '#5fd068', px(3.0, 1.5), 6.0 + ty, 1.5, 3.0);
      R(c, '#4aa3d8', px(11.0, 2.5), 8.0 + ty, 2.5, T);
    }
  }
}

function drawChar(
  c: Ctx,
  L: Look,
  dir: D3,
  pose: number,
  sit: boolean,
  bob = 0,
  style: CharacterStyle = 'human',
  isIdle = false,
  hideLegs = false,
) {
  if (style === 'classic') drawClassicChar(c, L, dir, isIdle ? 0 : pose, sit, bob, hideLegs);
  else drawChibiChar(c, L, dir, pose, sit, bob, isIdle, style, hideLegs);
}

export function makeCharFrames(L: Look, style: CharacterStyle = 'human'): CharFrames {
  const mk = (d: D3, p: number, s = false, bob = 0, h = CHAR_H, isIdle = false, hideLegs = false) =>
    make(16, h, (c) => drawChar(c, L, d, p, s, bob, style, isIdle, hideLegs));
  const mkIso = (d: D3, p: number, isIdle: boolean) =>
    make(16, CHAR_H, (c) =>
      style === 'classic' ? drawClassicIso(c, L, d, p, isIdle) : drawChibiIso(c, L, d, p, isIdle, style),
    );
  const mkSitIso = (d: 'up' | 'down' | 'tableDown', p: number) =>
    make(CHAR_ISO_SIT_W, CHAR_ISO_SIT_H, (c) =>
      style === 'classic' ? drawClassicSitIso(c, L, d, p) : drawChibiSitIso(c, L, d, p, style),
    );
  const dirs: D3[] = ['up', 'down', 'left', 'right'];
  const idle = {} as CharFrames['idle'], walk = {} as CharFrames['walk'];
  const idleIso = {} as Record<D3, Texture[]>, walkIso = {} as Record<D3, Texture[]>;
  for (const d of dirs) {
    idle[d] = IDLE_BOB.map((bob, f) => mk(d, f, false, bob, CHAR_H, true));
    walk[d] = Array.from({ length: CHAR_WALK_FRAMES }, (_, p) => mk(d, p));
    idleIso[d] = Array.from({ length: CHAR_IDLE_FRAMES }, (_, f) => mkIso(d, f, true));
    walkIso[d] = Array.from({ length: CHAR_WALK_FRAMES }, (_, p) => mkIso(d, p, false));
  }
  const sitPoses = Array.from({ length: CHAR_SIT_FRAMES }, (_, p) => p);
  return {
    idle,
    walk,
    sit: {
      up: sitPoses.map((p) => mk('up', p, true)),
      down: sitPoses.map((p) => mk('down', p, true, 0, CHAR_SIT_DOWN_H)),
      tableDown: sitPoses.map((p) => mk('down', p, true, 0, CHAR_H, false, true)),
    },
    idleIso,
    walkIso,
    sitIso: {
      up: sitPoses.map((p) => mkSitIso('up', p)),
      down: sitPoses.map((p) => mkSitIso('down', p)),
      tableDown: sitPoses.map((p) => mkSitIso('tableDown', p)),
    },
  };
}
function makeBubble(): Texture {
  return make(14, 11, (c) => {
    B(c, 0, 0, 14, 9, '#ffffff'); R(c, OL, 3, 9, 3, 2); R(c, '#ffffff', 4, 9, 1, 1);
    R(c, OL, 3, 4, 2, 2); R(c, OL, 6, 4, 2, 2); R(c, OL, 9, 4, 2, 2);
  });
}

/** Frames of the working screen; code scrolls calmly with cursor activity. */
export const MONITOR_WORK_FRAMES = 6;

/**
 * Workstation monitor drawn separately from the desk so the screen can go dark
 * when nobody is working or ready at that computer. 16x14 art px, anchor bottom-center.
 * `mode` picks the screen: `off` dark, `still` lit (`ready`), `moving` scrolling
 * code (`working`), `waiting` grey with pause bars (`blocked`).
 */
function makeMonitor(mode: 'off' | 'still' | 'moving' | 'waiting', frame = 0): Texture {
  return make(16, 15, (c) => {
    P(c, 1, 1, 14, 11, '#2b2f3a');
    if (mode === 'off') {
      R(c, '#151923', 2, 2, 12, 8.5);
      R(c, '#252c3b', 4, 3, 5, 1);
      dither(c, 'rgba(90,110,150,0.08)', 2, 7.5, 12, 3);
    } else if (mode === 'waiting') {
      R(c, '#6f7887', 2, 2, 12, 8.5);
      for (let y = 4; y < 10; y += 2) R(c, '#808a99', 2, y, 12, 1);
      R(c, '#3c434f', 5, 4.5, 2, 3); R(c, '#3c434f', 9, 4.5, 2, 3);
      dither(c, 'rgba(40,46,58,0.22)', 2, 7.5, 12, 3);
    } else {
      // Realistic dark-mode IDE workspace: sidebar explorer, tab strip, subtle status bar, code rows
      R(c, '#0f172a', 2, 2, 12, 8.5);
      R(c, '#162032', 2, 2, 2.5, 7.5);
      R(c, '#1e293b', 4.5, 2, 9.5, 1);
      R(c, '#334155', 4.5, 2, 3, 1);
      R(c, '#0369a1', 2, 9.5, 12, 1);
      R(c, '#38bdf8', 2.5, 3.5, 1.5, TEXEL);
      R(c, '#64748b', 2.5, 5, 1.5, TEXEL);
      R(c, '#64748b', 2.5, 6.5, 1.5, TEXEL);
      const snippets: [number, number, string][] = [
        [5, 5.5, '#38bdf8'],
        [5.5, 6.5, '#4ade80'],
        [5.5, 5, '#e2e8f0'],
        [6, 6, '#fbbf24'],
        [5.5, 4.5, '#94a3b8'],
        [5, 4, '#c084fc'],
      ];
      for (let r = 0; r < 6; r++) {
        const [sx, sw, col] = snippets[(r + (mode === 'moving' ? frame : 0)) % snippets.length];
        const y = 3.4 + r * 0.95;
        const w = mode === 'moving' && r === 5 ? 2 + (frame % 3) * 1.5 : sw;
        R(c, col, sx, y, w, TEXEL);
        if (mode === 'moving' && r === 5 && frame % 2 === 0) {
          R(c, '#f8fafc', sx + w + 0.5, y, TEXEL, 0.9);
        }
      }
      R(c, '#4ade80', 12.5, 11, 1, TEXEL);
    }
    // Slim stand neck & foot
    R(c, OL, 7, 12, 2, 2);
    R(c, OL, 5.5, 13.8, 5, 1.1);
    R(c, '#555b6e', 6, 13.9, 4, TEXEL);
    if (mode !== 'off') {
      const bloom = mode === 'waiting' ? 'rgba(190,200,214,0.12)' : 'rgba(120,200,255,0.14)';
      R(c, bloom, 1, 2, 1, 8.5); R(c, bloom, 14, 2, 1, 8.5);
      R(c, bloom, 2, 1, 12, 1);
    }
  });
}

function draw2DPot(
  c: Ctx,
  topW: number,
  botW: number,
  topY: number,
  h: number,
  body: string,
  hi: string,
  rim: string,
) {
  const cx = 8;
  c.fillStyle = body;
  c.beginPath();
  c.moveTo(cx - topW / 2, topY);
  c.lineTo(cx + topW / 2, topY);
  c.lineTo(cx + botW / 2, topY + h);
  c.lineTo(cx - botW / 2, topY + h);
  c.closePath();
  c.fill();
  c.fillStyle = hi;
  c.fillRect(cx - topW / 2 + 1, topY + 1, Math.max(2, topW * 0.35), h - 2);
  c.strokeStyle = OL;
  c.lineWidth = TEXEL;
  c.stroke();
  c.fillStyle = rim;
  c.fillRect(cx - topW / 2 - 0.6, topY - 1, topW + 1.2, 2);
  c.strokeRect(cx - topW / 2 - 0.6, topY - 1, topW + 1.2, 2);
  R(c, '#3d2a1f', cx - topW / 2 + 1, topY - 0.6, topW - 2, 1);
}

function draw2DLeaf(
  c: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ang: number,
  fill: string,
  hi: string,
) {
  c.save();
  c.translate(cx, cy);
  c.rotate(ang);
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, -ry);
  c.quadraticCurveTo(rx, 0, 0, ry);
  c.quadraticCurveTo(-rx, 0, 0, -ry);
  c.closePath();
  c.fill();
  c.strokeStyle = OL;
  c.lineWidth = TEXEL;
  c.stroke();
  c.fillStyle = hi;
  c.beginPath();
  c.moveTo(0, -ry * 0.8);
  c.quadraticCurveTo(-rx * 0.65, 0, 0, ry * 0.7);
  c.closePath();
  c.fill();
  c.restore();
}

function makePlantTexture(variant: ConcretePlantStyle): Texture {
  if (variant === 'monstera') {
    return make(16, 28, (c) => {
      draw2DPot(c, 8.5, 7.2, 19, 8.2, '#d8d2c6', '#efeae0', '#e8e2d7');
      c.strokeStyle = '#25693d';
      c.lineWidth = 1.2;
      for (const [tx, ty] of [[4, 12], [12, 11], [8, 7]]) {
        c.beginPath(); c.moveTo(8, 18.5); c.quadraticCurveTo((8 + tx) / 2, 14, tx, ty); c.stroke();
      }
      draw2DLeaf(c, 4.2, 11.5, 2.8, 3.6, -0.7, '#287846', '#4ab36b');
      draw2DLeaf(c, 11.8, 11.0, 2.8, 3.6, 0.7, '#287846', '#4ab36b');
      draw2DLeaf(c, 8.0, 6.8, 3.2, 4.2, 0, '#329154', '#63c981');
      R(c, '#1c4f30', 6.8, 6.2, 1.5, 0.8);
      R(c, '#1c4f30', 3.0, 11.0, 1.4, 0.8);
      R(c, '#1c4f30', 11.6, 10.6, 1.4, 0.8);
      cs(c, 3, 26.5, 10);
    });
  }
  if (variant === 'palm') {
    return make(16, 28, (c) => {
      draw2DPot(c, 8.6, 6.6, 19.5, 7.8, '#b88852', '#d4a670', '#c99962');
      c.strokeStyle = '#2e7540';
      c.lineWidth = 1.1;
      for (const [tx, ty] of [[3, 12], [13, 12], [8, 7]]) {
        c.beginPath(); c.moveTo(8, 19); c.quadraticCurveTo((8 + tx) / 2, 14, tx, ty); c.stroke();
      }
      for (const [fx, fy, rx, ry, ang, fCol, hCol] of [
        [3.4, 12.0, 1.8, 4.6, -1.0, '#2d7a42', '#4eb362'],
        [12.6, 12.0, 1.8, 4.6, 1.0, '#2d7a42', '#4eb362'],
        [5.0, 8.2, 1.8, 4.8, -0.55, '#3b9650', '#67cc74'],
        [11.0, 8.2, 1.8, 4.8, 0.55, '#3b9650', '#67cc74'],
        [8.0, 6.2, 1.8, 4.6, 0.0, '#4eb362', '#8ef096'],
      ] as const) {
        draw2DLeaf(c, fx, fy, rx, ry, ang, fCol, hCol);
      }
      cs(c, 3, 26.5, 10);
    });
  }
  if (variant === 'bonsai') {
    return make(16, 28, (c) => {
      draw2DPot(c, 11.4, 9.6, 22.5, 4.5, '#3b5875', '#638ab0', '#51769b');
      c.strokeStyle = OL; c.lineWidth = 3.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(8, 22); c.quadraticCurveTo(10.5, 17, 7, 13.5); c.quadraticCurveTo(5.5, 10.5, 8.5, 8); c.stroke();
      c.strokeStyle = '#5c3c27'; c.lineWidth = 2.0; c.stroke();
      for (const [px, py, rx, ry] of [[4.2, 11.5, 3.2, 2.0], [11.8, 10.5, 3.0, 1.9], [8.2, 6.5, 3.8, 2.3]]) {
        c.fillStyle = '#2c7d48';
        c.beginPath(); c.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = OL; c.lineWidth = TEXEL; c.stroke();
        c.fillStyle = '#62bd76';
        c.beginPath(); c.ellipse(px - 0.5, py - 0.5, rx * 0.65, ry * 0.55, 0, 0, Math.PI * 2); c.fill();
      }
      R(c, '#f5a8c4', 3.5, 11, 1.2, 1); R(c, '#f5a8c4', 11.5, 10, 1.2, 1); R(c, '#f5a8c4', 7.5, 5.8, 1.4, 1);
      cs(c, 2, 26.5, 12);
    });
  }
  if (variant === 'cactus') {
    return make(16, 28, (c) => {
      draw2DPot(c, 8.6, 6.4, 19.5, 7.8, '#c2653d', '#e08458', '#d4744a');
      R(c, '#ebe0cc', 5, 23, 6, 1.8); R(c, '#4a6b82', 6, 23.4, 1.2, 1); R(c, '#4a6b82', 9, 23.4, 1.2, 1);
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = OL; c.lineWidth = 3.2;
      c.beginPath(); c.moveTo(6.8, 12); c.lineTo(3.4, 12); c.lineTo(3.4, 8); c.stroke();
      c.strokeStyle = '#338a68'; c.lineWidth = 2.1; c.stroke();
      c.strokeStyle = OL; c.lineWidth = 3.2;
      c.beginPath(); c.moveTo(9.2, 13.5); c.lineTo(12.6, 13.5); c.lineTo(12.6, 9); c.stroke();
      c.strokeStyle = '#338a68'; c.lineWidth = 2.1; c.stroke();
      c.strokeStyle = OL; c.lineWidth = 4.6;
      c.beginPath(); c.moveTo(8, 19); c.lineTo(8, 5.5); c.stroke();
      c.strokeStyle = '#2f805e'; c.lineWidth = 3.4; c.stroke();
      c.strokeStyle = '#56b58c'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(7.3, 18.5); c.lineTo(7.3, 5.5); c.stroke();
      c.fillStyle = '#f2c037';
      c.beginPath(); c.arc(8, 3.2, 1.6, 0, Math.PI * 2); c.fill();
      c.strokeStyle = OL; c.lineWidth = TEXEL; c.stroke();
      cs(c, 3, 26.5, 10);
    });
  }
  // Classic lush indoor ficus in tapered terracotta pot
  return make(16, 28, (c) => {
    draw2DPot(c, 8.8, 6.4, 19, 8.2, '#b5653d', '#d98355', '#c87248');
    c.strokeStyle = '#5c3c27'; c.lineWidth = 1.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(8, 18.5); c.lineTo(8, 11); c.moveTo(8, 14); c.lineTo(4.5, 11); c.moveTo(8, 14); c.lineTo(11.5, 11); c.stroke();
    draw2DLeaf(c, 4.2, 11.2, 2.5, 3.4, -0.75, '#2b733e', '#48a85e');
    draw2DLeaf(c, 11.8, 11.2, 2.5, 3.4, 0.75, '#2b733e', '#48a85e');
    draw2DLeaf(c, 5.5, 7.6, 2.5, 3.5, -0.35, '#378f4e', '#5ec472');
    draw2DLeaf(c, 10.5, 7.6, 2.5, 3.5, 0.35, '#378f4e', '#5ec472');
    draw2DLeaf(c, 8.0, 5.5, 2.7, 3.8, 0, '#45a65c', '#7ce08c');
    cs(c, 3, 26.5, 10);
  });
}

function makePlantVariants(): Record<ConcretePlantStyle, Texture> {
  return {
    classic: makePlantTexture('classic'),
    monstera: makePlantTexture('monstera'),
    palm: makePlantTexture('palm'),
    bonsai: makePlantTexture('bonsai'),
    cactus: makePlantTexture('cactus'),
  };
}

export function generateAssets(
  night: boolean,
  looks: Look[],
  floor: FloorStyle = 'oak',
  characterStyle: CharacterStyle = 'human',
): Assets {
  const plantVariants = makePlantVariants();
  const lampOff: Record<LampType, Texture> = {
    floorLamp: makeLampTexture('floorLamp', false),
    deskLamp: makeLampTexture('deskLamp', false),
    wallSconce: makeLampTexture('wallSconce', false),
  };
  const lampOn: Record<LampType, Texture> = {
    floorLamp: makeLampTexture('floorLamp', true),
    deskLamp: makeLampTexture('deskLamp', true),
    wallSconce: makeLampTexture('wallSconce', true),
  };
  const furn = makeFurniture(plantVariants.classic, night ? lampOn : lampOff);
  return {
    background: makeBackground(night, floor),
    furn,
    plantVariants,
    lampOn,
    lampOff,
    bubble: makeBubble(),
    monitorOn: makeMonitor('still'),
    monitorWorking: Array.from({ length: MONITOR_WORK_FRAMES }, (_, f) => makeMonitor('moving', f)),
    monitorWaiting: makeMonitor('waiting'),
    monitorOff: makeMonitor('off'),
    chars: looks.map((look) => makeCharFrames(look, characterStyle)),
  };
}

export interface RackLed {
  x: number;
  y: number;
  /** Random start angle, so no two LEDs on the panel blink in step. */
  phase: number;
  /** Small random multiplier on the shared blink rate: organic panel, not a chorus. */
  rate: number;
}
/**
 * Blink speed for the NOC rack LEDs. One notch per `working` agent; the idle
 * office keeps a slow heartbeat and the busiest office is capped so the panel
 * still reads as status, not as a warning light.
 */
export function rackBlinkRate(workingAgents: number): number {
  const n = Number.isFinite(workingAgents) ? Math.max(0, Math.floor(workingAgents)) : 0;
  return Math.min(RACK_BLINK_MAX, RACK_BLINK_BASE + RACK_BLINK_STEP * n);
}
/**
 * LED dots on the NOC racks. `scale` is the prop pixel scale and `widthTiles`
 * the rack footprint, so the dots stay centred on the rack face when a prop
 * scale widens or enlarges the rack sprites.
 */
export function makeRackLeds(scale = ART, widthTiles = 1): RackLed[] {
  const leds: RackLed[] = [];
  for (const ty of RACK_ROWS) {
    for (const tx of RACK_COLS) {
      const x = (tx + widthTiles / 2) * TILE;
      const spriteTop = (ty + 1) * TILE - 38 * scale;
      for (let j = 0; j < 4; j++) {
        const y = spriteTop + (2 + j * 9) * scale;
        leds.push({
          x,
          y,
          phase: Math.random() * Math.PI * 2,
          rate: 0.9 + Math.random() * 0.2,
        });
      }
    }
  }
  return leds;
}
