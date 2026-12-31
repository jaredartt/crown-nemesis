/** Loads artwork and paints card faces onto canvases for the 3D board. */
import * as THREE from 'three';
import { backOf, type CardBack } from '../net/backs';
import type { CardArt, CardDef, Ctx, Crop, Unit } from '../engine/types';
import { maxLife, stat, statusesOf } from '../engine/query';
import type { GameState } from '../engine/types';
import { iconUrl } from '../ui/icons';
import { faceOf, KINGDOMS } from '../data/faces';
import { cardName } from '../lang/card';

export const TEAM = ['#2f6bff', '#d0445c'] as const;

/** Width over height of the picture on a card: a 5:7 card less the name plate under it. */
export const ART_RATIO = 100 / 99;

/** Where to draw the whole image so that it covers a cw×ch frame focused on the crop point. */
export function cropRect(art: Pick<CardArt, 'w' | 'h'>, crop: Crop, cw: number, ch: number) {
  const scale = Math.max(cw / art.w, ch / art.h) * Math.max(1, crop.zoom);
  const w = art.w * scale;
  const h = art.h * scale;
  const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
  return { x: clamp(cw / 2 - crop.x * w, cw - w), y: clamp(ch / 2 - crop.y * h, ch - h), w, h };
}

/**
 * The crop for a frame that may be shorter than the 5:7 card it was chosen for: keep the same framing and
 * trim mostly from the bottom, where faces aren't.
 */
export function frameRect(art: Pick<CardArt, 'w' | 'h'>, crop: Crop, cw: number, ch: number) {
  const full = cw * 1.4;
  if (ch >= full - 0.5) return cropRect(art, crop, cw, ch);
  const r = cropRect(art, crop, cw, full);
  return { ...r, y: Math.min(0, Math.max(ch - r.h, r.y - (full - ch) * 0.14)) };
}

const images = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = pending.get(src);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        images.set(src, img);
        resolve(img);
      };
      img.onerror = () => resolve(img);
      // a picture kept on the game server must say it may be painted on the board
      if (src.startsWith('http')) img.crossOrigin = 'anonymous';
      img.src = src;
    });
    pending.set(src, p);
  }
  return p;
}

const icon = (name: string, color = '#ffffff') => {
  const url = iconUrl(name, color);
  if (!images.has(url)) void loadImage(url);
  return images.get(url);
};

export const preloadIcons = (names: string[]) =>
  Promise.all([
    ...[...names, 'sword', 'heart', 'crown'].map((n) => loadImage(iconUrl(n))),
    ...['shoe', 'target'].map((n) => loadImage(iconUrl(n, '#414447'))),
    ...FACE_ART.map((path) => loadImage(faceArt(path))),
  ]);

/** Cards are only a little round: the corner, as a share of the width. */
export const CORNER = 0.045;

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function rhombusPath(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  g.beginPath();
  g.moveTo(x, y - ry);
  g.lineTo(x + rx, y);
  g.lineTo(x, y + ry);
  g.lineTo(x - rx, y);
  g.closePath();
}

function drawArt(g: CanvasRenderingContext2D, art: CardArt, crop: Crop, x: number, y: number, w: number, h: number) {
  const img = images.get(art.src);
  g.fillStyle = '#d9d2d6';
  g.fillRect(x, y, w, h);
  if (!img || !img.width) return void loadImage(art.src);
  const r = crop === art.card ? frameRect(art, crop, w, h) : cropRect(art, crop, w, h);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.drawImage(img, x + r.x, y + r.y, r.w, r.h);
  g.restore();
}

export interface TokenInfo {
  owner: 0 | 1;
  life: number;
  maxLife: number;
  strength: number;
  king: boolean;
  statuses: { icon: string; color: string }[];
  spent: boolean;
  bare?: boolean; // in a fight the life stands under the card, not on it
}

export function tokenInfo(ctx: Ctx, s: GameState, u: Unit): TokenInfo {
  return {
    owner: u.owner,
    life: u.life,
    maxLife: maxLife(ctx, u),
    strength: stat(ctx, s, u, 'strength'),
    king: ctx.lib[u.cardId].type === 'king',
    statuses: statusesOf(ctx, u).map((d) => ({ icon: d.icon, color: d.color })),
    spent: u.owner === s.active && u.acted && s.phase === 'play',
  };
}

/** Half the width of the rhombus marks on a board card, out of 512. */
const BADGE = 70;

/** The square face of a unit on the board: art, frame, a number-free life bar and status marks. */
export function paintToken(canvas: HTMLCanvasElement, card: CardDef, info: TokenInfo) {
  const S = canvas.width;
  const g = canvas.getContext('2d')!;
  const u = S / 512;
  g.clearRect(0, 0, S, S);
  g.save();
  roundRect(g, 0, 0, S, S, S * CORNER);
  g.clip();
  drawArt(g, card.art, card.art.token, 0, 0, S, S);
  if (info.spent) {
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#808080';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(30,22,40,.34)';
    g.fillRect(0, 0, S, S);
  }
  g.restore();

  if (!info.bare) {
    // no edge round the picture: whose it is shows in the colour of the life bar
    // life: one continuous skewed bar, never a number
    const x0 = 46 * u;
    const width = S - 92 * u;
    const y = S - 76 * u;
    const h = 34 * u;
    const skew = 9 * u;
    const bar = (w: number, color: string) => {
      g.beginPath();
      g.moveTo(x0 + skew, y);
      g.lineTo(x0 + w + skew, y);
      g.lineTo(x0 + w - skew, y + h);
      g.lineTo(x0 - skew, y + h);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    // a white rim, so it reads over any picture without shading the card
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x0 + skew + 2 * u - 8 * u, y - 7 * u);
    g.lineTo(x0 + width + skew + 14 * u, y - 7 * u);
    g.lineTo(x0 + width - skew - 2 * u + 8 * u, y + h + 7 * u);
    g.lineTo(x0 - skew - 14 * u, y + h + 7 * u);
    g.closePath();
    g.fill();
    bar(width, '#1a1730'); // the life that is gone
    const share = Math.max(0, Math.min(1, info.life / Math.max(1, info.maxLife)));
    if (share > 0) bar(width * share, info.owner === 0 ? '#5b93ff' : '#ff6079');
  }

  // a king wears its crown in the top left corner; statuses stack down the top right
  const mark = (cx: number, cy: number, color: string, name: string) => {
    g.fillStyle = '#1a1730';
    rhombusPath(g, cx, cy, BADGE * u, BADGE * u);
    g.fill();
    g.fillStyle = color;
    rhombusPath(g, cx, cy, (BADGE - 7) * u, (BADGE - 7) * u);
    g.fill();
    const img = icon(name);
    if (img) g.drawImage(img, cx - 36 * u, cy - 36 * u, 72 * u, 72 * u);
  };
  const edge = (BADGE + 6) * u;
  if (info.king) mark(edge, edge, TEAM[info.owner], 'crown');
  const statuses = info.statuses.slice(0, 4);
  const step = statuses.length > 3 ? 96 : 118; // four close up to stay clear of the life bar
  statuses.forEach((s, i) => mark(S - edge, edge + i * step * u, s.color, s.icon));
}

/** The thin white edge every card has. */
function outline(g: CanvasRenderingContext2D, w: number, h: number) {
  const line = w * 0.012;
  g.lineWidth = line;
  g.strokeStyle = '#ffffff';
  roundRect(g, line / 2, line / 2, w - line, h - line, w * CORNER);
  g.stroke();
}

/** The emblems and coloured texture a card face wears, loaded before any card flies. */
const FACE_ART = ['card/tex-square.png', ...KINGDOMS.map((k) => `kingdoms/${k.id}.png`)];
const faceArt = (path: string) => import.meta.env.BASE_URL + path;

/** A box with slanted sides, as on the card in the hand: `left` and `right` say which sides lean. */
function slanted(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, left = true, right = true) {
  const lean = h * 0.2447;
  g.beginPath();
  g.moveTo(x + (left ? lean : 0), y);
  g.lineTo(x + w, y);
  g.lineTo(x + w - (right ? lean : 0), y + h);
  g.lineTo(x, y + h);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/**
 * The face a card wears while it flies from the hand to the board: the card in the hand, to the same
 * measures (`ui.css`, in hundredths of its width).
 */
export function paintCard(canvas: HTMLCanvasElement, card: CardDef) {
  const g = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;
  const u = W / 100;
  const [edge, gap, box, inner] = [4.8 * u, 1.6 * u, 11.5 * u, 8.3 * u];
  const face = faceOf(card);
  const color = (KINGDOMS.find((k) => k.id === face.kingdom) ?? KINGDOMS[0]).color;
  const text = (value: string, x: number, y: number, size: number, ink: string) => {
    g.font = `700 ${size}px Lexend, sans-serif`;
    g.fillStyle = ink;
    g.fillText(value, x, y);
  };
  const picture = (url: string, x: number, y: number, size: number) => {
    const img = images.get(url);
    if (img?.width) g.drawImage(img, x, y, size, size);
    else void loadImage(url);
  };

  g.clearRect(0, 0, W, H);
  g.save();
  roundRect(g, 0, 0, W, H, W * 0.0476); // poker corners
  g.clip();
  drawArt(g, card.art, card.art.card, 0, 0, W, H);
  g.textBaseline = 'middle';

  // fragments and life, top right
  const plays = card.type !== 'item';
  const numbers = [
    ...(card.type !== 'king' && !card.token ? [{ value: card.cost, fill: '#2f6bff', gem: true }] : []),
    ...(plays ? [{ value: card.life, fill: '#ef7a7a', gem: false }] : []),
  ];
  const cell = 15 * u;
  const step = cell + gap - inner * 0.2447;
  let right = W - edge; // where the name bar has to stop
  if (numbers.length) {
    const width = 2 * gap * 1.2447 + cell + (numbers.length - 1) * step;
    const left = W - edge - width;
    slanted(g, left, edge, width, box, '#ffffff');
    numbers.forEach((n, i) => {
      const x = left + gap * 1.2447 + i * step;
      slanted(g, x, edge + gap, cell, inner, n.fill);
      g.textAlign = 'left';
      g.font = `700 ${6.2 * u}px Lexend, sans-serif`;
      const digits = g.measureText(String(n.value)).width;
      const gem = n.gem ? 5 * u : 0;
      const from = x + (cell - digits - gem) / 2;
      if (n.gem) {
        g.fillStyle = 'rgba(255,255,255,.4)';
        rhombusPath(g, from + 1.8 * u, edge + box / 2, 1.8 * u, 1.8 * u);
        g.fill();
      }
      text(String(n.value), from + gem, edge + box / 2, 6.2 * u, '#ffffff');
    });
    right = left + box * 0.2447 - gap;
  }

  // emblem and name
  slanted(g, edge, edge, right - edge, box, '#ffffff', false, true);
  g.fillStyle = color;
  g.fillRect(edge + gap, edge + gap, inner, inner);
  // the paper texture, a paler tint of the kingdom's colour, then the emblem
  const weave = images.get(faceArt('card/tex-square.png'));
  if (weave?.width) {
    const tint = document.createElement('canvas');
    tint.width = tint.height = Math.ceil(inner);
    const t = tint.getContext('2d')!;
    t.drawImage(weave, 0, 0, inner, inner);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = `color-mix(in srgb, ${color} 80%, #f2f2b4)`;
    t.fillRect(0, 0, inner, inner);
    g.drawImage(tint, edge + gap, edge + gap);
  }
  picture(faceArt(`kingdoms/${face.kingdom}.png`), edge + gap + inner * 0.14, edge + gap + inner * 0.14, inner * 0.72);
  g.textAlign = 'left';
  const name = cardName(card).toUpperCase();
  text(name, edge + gap + inner + 2.4 * u, edge + box / 2, Math.min(4.65, 52 / Math.max(name.length, 1)) * u, '#000000');

  // move and reach in the bottom corners
  if (plays) {
    const width = 20 * u;
    const corner = (x: number, symbol: string, value: number) => {
      slanted(g, x, H - edge - box, width, box, '#ffffff');
      // icon and number centred together, as much room on one side as on the other
      g.textAlign = 'left';
      g.font = `700 ${6.2 * u}px Lexend, sans-serif`;
      const from = x + (width - 6.8 * u - g.measureText(String(value)).width) / 2;
      picture(iconUrl(symbol, '#414447'), from, H - edge - box / 2 - 2.7 * u, 5.4 * u);
      text(String(value), from + 6.8 * u, H - edge - box / 2, 6.2 * u, '#000000');
    };
    if (card.type !== 'structure') corner(edge, 'shoe', card.speed);
    corner(W - edge - width, 'target', card.reach);
  }
  g.restore();
}

/** Lines across the field, behind the emblem. */
function pattern(g: CanvasRenderingContext2D, back: CardBack, W: number, H: number) {
  const cx = W / 2;
  const cy = H / 2;
  const u = W / 100;
  g.lineWidth = u * 0.8;
  const line = (points: [number, number][]) => {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  if (back.pattern === 'lattice') {
    for (let d = -H; d < W + H; d += u * 13) {
      line([[d, 0], [d + H, H]]);
      line([[d, 0], [d - H, H]]);
    }
  } else if (back.pattern === 'rays') {
    for (let i = 0; i < 28; i += 2) {
      const a = (i / 28) * Math.PI * 2;
      const b = ((i + 1) / 28) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * H, cy + Math.sin(a) * H);
      g.lineTo(cx + Math.cos(b) * H, cy + Math.sin(b) * H);
      g.closePath();
      g.fill();
    }
  } else if (back.pattern === 'waves') {
    for (let y = u * 6; y < H; y += u * 10) line(Array.from({ length: 41 }, (_, i) => [i * u * 2.5, y + Math.sin(i * 0.63 + y) * u * 3] as [number, number]));
  } else if (back.pattern === 'scales') {
    const r = u * 9;
    for (let row = 0, y = 0; y < H + r; y += r * 0.72, row++)
      for (let x = row % 2 ? r : 0; x < W + r; x += r * 2) {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI);
        g.stroke();
      }
  } else if (back.pattern === 'stars') {
    for (let i = 0; i < 70; i++) {
      const x = ((i * 61.8) % 100) * u;
      const y = ((i * 38.7 + i * i * 0.7) % 140) * u;
      const size = u * (i % 9 === 0 ? 2.6 : i % 3 === 0 ? 1.3 : 0.8);
      rhombusPath(g, x, y, size, size);
      g.fill();
    }
  } else if (back.pattern === 'season') {
    // a sunburst whose number of points belongs to the season, with the season's numeral at its foot
    const points = 5 + (back.season! % 8);
    for (const [out, in_, turn] of [[46, 30, 0], [38, 24, 0.5], [62, 44, 0.5]]) {
      line(
        Array.from({ length: points * 2 + 1 }, (_, i) => {
          const a = ((i + turn * 2) / (points * 2)) * Math.PI * 2 - Math.PI / 2;
          const r = (i % 2 ? in_ : out) * u;
          return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
        }),
      );
    }
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2 - Math.PI / 2;
      rhombusPath(g, cx + Math.cos(a) * u * 46, cy + Math.sin(a) * u * 46, u * 2.4, u * 2.4);
      g.fill();
    }
  } else if (back.pattern === 'crown') {
    for (let y = u * 10; y < H; y += u * 20)
      for (let x = (y / (u * 20)) % 2 < 1 ? u * 10 : u * 20; x < W; x += u * 20) line([[x - 5 * u, y + 3 * u], [x - 5 * u, y - 3 * u], [x - 2 * u, y], [x, y - 4 * u], [x + 2 * u, y], [x + 5 * u, y - 3 * u], [x + 5 * u, y + 3 * u], [x - 5 * u, y + 3 * u]]);
  }
}

export function paintBack(canvas: HTMLCanvasElement, owner: 0 | 1, id?: string) {
  const g = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;
  const back = backOf(id);
  const plain = back.pattern === 'crest';
  g.clearRect(0, 0, W, H);
  g.fillStyle = plain ? (owner === 0 ? '#1d2c5e' : '#4a1d30') : back.ink;
  roundRect(g, 0, 0, W, H, W * CORNER);
  g.fill();
  if (!plain) {
    g.save();
    g.beginPath();
    g.rect(W * 0.07, W * 0.07, W * 0.86, H - W * 0.14);
    g.clip();
    g.strokeStyle = g.fillStyle = back.trim;
    g.globalAlpha = back.pattern === 'rays' ? 0.14 : back.pattern === 'season' ? 0.85 : 0.34;
    pattern(g, back, W, H);
    g.restore();
    // a clear field for the emblem
    g.fillStyle = back.ink;
    rhombusPath(g, W / 2, H / 2, W * 0.3, W * 0.3);
    g.fill();
  }
  outline(g, W, H);
  g.strokeStyle = plain ? 'rgba(255,255,255,.7)' : back.trim;
  g.lineWidth = W * 0.012;
  for (const k of [0.36, 0.28]) {
    if (!plain && k > 0.3) continue;
    rhombusPath(g, W / 2, H / 2, W * k, W * k);
    g.stroke();
  }
  if (plain) {
    rhombusPath(g, W / 2, H / 2, W * 0.36, W * 0.36);
    g.stroke();
  }
  g.fillStyle = plain ? TEAM[owner] : back.trim;
  rhombusPath(g, W / 2, H / 2, W * 0.14, W * 0.14);
  g.fill();
  if (back.season) {
    g.font = `500 ${W * 0.11}px Cinzel, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(roman(back.season), W / 2, H - W * 0.19);
  }
}

function roman(n: number) {
  let out = '';
  for (const [value, mark] of [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const)
    while (n >= value) {
      out += mark;
      n -= value;
    }
  return out;
}

export function canvasTexture(width: number, height: number, paint: (c: HTMLCanvasElement) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
