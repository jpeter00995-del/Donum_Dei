// === 1. Runde-2-Bilder holen + zu webp (Haupt 1000px/q78 + Thumb 700px/q62) ===
// Aufruf: node scripts/fetch_images_runde2.mjs
// Die Bild-URL wird ueber die Commons-API aus dem Dateititel aufgeloest.
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const imgDir = join(here, '..', 'public', 'images', 'plants');
const thumbDir = join(imgDir, 'thumbs');
mkdirSync(imgDir, { recursive: true });
mkdirSync(thumbDir, { recursive: true });

// Wikimedia verlangt einen beschreibenden User-Agent, sonst 403.
const UA = 'DonumDeiBot/1.0 (plant database; https://donum-dei.pages.dev)';

// === 2. QUELLEN (Slug -> Commons-Dateititel) ===
const items = [
  ['myristica-fragrans', 'Myristica fragrans - Köhler–s Medizinal-Pflanzen-097.jpg'],
  ['crocus-sativus', 'Crocus sativus2.jpg'],
  ['illicium-verum', 'Illicium verum 1zz.jpg'],
  ['origanum-majorana', 'Origanum majorana 002.JPG'],
  ['sinapis-alba', 'Sinapis alba - Köhler–s Medizinal-Pflanzen-265.jpg'],
  ['armoracia-rusticana', 'Armoracia rusticana.jpg'],
  ['nigella-sativa', 'Nsativa001Wien.jpg'],
  ['asparagus-officinalis', 'Asparagus officinalis Szparag lekarski 2022-05-22 07.jpg'],
  ['helianthus-tuberosus', 'Helianthus tuberosus tubers & flowers.jpg'],
  ['rumex-acetosa', '(MHNT) Rumex acetosa - Habit.jpg'],
];

async function holeUrl(titel) {
  const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&titles='
    + encodeURIComponent('File:' + titel);
  const r = await fetch(api, { headers: { 'User-Agent': UA } });
  const j = await r.json();
  const seite = Object.values(j.query.pages)[0];
  if (!seite.imageinfo) throw new Error('Datei nicht gefunden: ' + titel);
  return seite.imageinfo[0].url;
}

// === 3. LAUF ===
for (const [slug, titel] of items) {
  try {
    const url = await holeUrl(titel);
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) { console.log(`[FAIL] ${slug}: HTTP ${res.status}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());

    const main = await sharp(buf).rotate().resize({ width: 1000, withoutEnlargement: true })
      .webp({ quality: 78 }).toBuffer();
    writeFileSync(join(imgDir, `${slug}.webp`), main);

    const thumb = await sharp(buf).rotate().resize({ width: 700, withoutEnlargement: true })
      .webp({ quality: 62 }).toBuffer();
    writeFileSync(join(thumbDir, `${slug}.webp`), thumb);

    console.log(`[OK] ${slug}: main ${(main.length / 1024).toFixed(0)}KB, thumb ${(thumb.length / 1024).toFixed(0)}KB`);
  } catch (e) {
    console.log(`[ERR] ${slug}: ${e.message}`);
  }
}
