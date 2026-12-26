// Optimises the source drawings into public/art/<id>.webp and records their sizes.
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const MAP = {
  solenne: '1.webp', keidos: '2.webp', veyl: '3.webp', shu: '4.webp', staccata: '5.webp', dereo: '6.webp',
  'dione-grifo': '7.webp', eva: '8.webp', fey: '9.webp', lumea: '10.webp', mako: '11.webp', nara: '12.webp',
  umiro: '13.webp', stelaris: '14.webp', dorme: '15.jpg', marin: '16.jpg', miah: '17.jpg', aurelle: '18.jpg',
  lium: '19.jpg', wuzu: '20.jpg', himanta: '21.webp', 'anna-unno': 'anna-unno.png', cheneus: 'cheneus.png',
};

mkdirSync('public/art', { recursive: true });
const sizes = {};
for (const [id, file] of Object.entries(MAP)) {
  let img = sharp(`art/source/${file}`);
  if (id === 'cheneus') {
    // drop the black margin around the painted card
    const { width, height } = await img.metadata();
    img = img.extract({ left: Math.round(width * 0.052), top: Math.round(height * 0.039), width: Math.round(width * 0.896), height: Math.round(height * 0.922) });
  }
  const out = await img
    .flatten({ background: '#ffffff' })
    .resize({ width: 1100, height: 1100, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86 })
    .toFile(`public/art/${id}.webp`);
  sizes[id] = [out.width, out.height];
}
writeFileSync('src/data/artSizes.json', JSON.stringify(sizes));
console.log(sizes);
