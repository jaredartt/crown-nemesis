// Puts each transparent Blender render on a painted backdrop: public/art/<id>.webp (800x1120).
import sharp from 'sharp';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const BACKDROPS = {
  item: ['#f2e3d5', '#b98f95'],
  structure: ['#d9e2d2', '#8e8aa6'],
  dark: ['#8a6f8f', '#3b2d42'],
};
const STRUCTURES = ['stone-wall', 'healing-spring', 'war-banner', 'gold-mine', 'watchtower', 'powder-keg'];
const sizes = JSON.parse(readFileSync('src/data/artSizes.json', 'utf8'));

for (const file of readdirSync('blender/renders').filter((f) => f.endsWith('.png'))) {
  const id = file.replace('.png', '');
  const [top, bottom] = BACKDROPS[id === 'underworld-wall' ? 'dark' : STRUCTURES.includes(id) ? 'structure' : 'item'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1120">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
    <radialGradient id="r"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <rect width="800" height="1120" fill="url(#g)"/>
    <circle cx="400" cy="540" r="420" fill="url(#r)"/>
    <g fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="3">
      <path d="M400 170 L720 560 L400 950 L80 560 Z"/><path d="M400 240 L662 560 L400 880 L138 560 Z"/></g>
  </svg>`;
  await sharp(Buffer.from(svg))
    .composite([{ input: `blender/renders/${file}` }])
    .webp({ quality: 88 })
    .toFile(`public/art/${id}.webp`);
  sizes[id] = [800, 1120];
}
writeFileSync('src/data/artSizes.json', JSON.stringify(sizes));
console.log('composed', Object.keys(sizes).length, 'art files');
