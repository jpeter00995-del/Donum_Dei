// === Runde-1 Bilder holen (10 neue Pflanzen) -> webp (Haupt 1000px/q78 + Thumb 700px/q62) ===
// Aufruf: node scripts/fetch_images_runde1.mjs
// Nur Wikimedia Commons, nur CC/PD. Die Datei-URL wird ueber die Commons-API aufgeloest.
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// === 1. PFADE ===
const here = dirname(fileURLToPath(import.meta.url));
const imgDir = join(here, '..', 'public', 'images', 'plants');
const thumbDir = join(imgDir, 'thumbs');
mkdirSync(imgDir, { recursive: true });
mkdirSync(thumbDir, { recursive: true });

// Wikimedia verlangt einen beschreibenden User-Agent, sonst 403.
const UA = 'DonumDeiBot/1.0 (plant database; https://donum-dei.pages.dev)';

// === 2. BILDLISTE (slug, Commons-Dateiname) ===
const items = [
  ['arctium-lappa', '20160816Arctium lappa3.jpg'],
  ['eupatorium-cannabinum', 'Eupatorium cannabinum 01.jpg'],
  ['thymus-serpyllum', '20180505Thymus serpyllum1.jpg'],
  ['polygonum-aviculare', '20170430Polygonum aviculare1.jpg'],
  ['drosera-rotundifolia', 'D-BW - Pfrunger-Burgweiler-Ried - Rundblättriger Sonnentau.JPG'],
  ['peucedanum-ostruthium', 'Peucedanum ostruthium Gorysz miarz 2023-06-09 01.jpg'],
  ['cnicus-benedictus', 'Centaurea benedicta kz03.jpg'],
  ['rubus-idaeus', '20130710Rubus idaeus1.jpg'],
  ['arctostaphylos-uva-ursi', 'Arctostaphylos uva-ursi - img 25648.jpg'],
  ['vaccinium-vitis-idaea', '20220802 122741 Vaccinium vitis-idaea L.jpg'],
];

// === 3. URL + LIZENZ AUS DER COMMONS-API ===
async function fileInfo(name) {
  const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
    + '&iiprop=url|extmetadata&titles=' + encodeURIComponent('File:' + name);
  const r = await fetch(api, { headers: { 'User-Agent': UA } });
  const d = await r.json();
  const page = Object.values(d.query.pages)[0];
  const ii = page.imageinfo?.[0];
  if (!ii) throw new Error('Datei nicht gefunden: ' + name);
  const m = ii.extmetadata || {};
  return {
    url: ii.url,
    license: m.LicenseShortName?.value,
    author: (m.Artist?.value || '').replace(/<[^>]+>/g, '').trim(),
  };
}

// === 4. LAUF ===
for (const [slug, name] of items) {
  try {
    const info = await fileInfo(name);
    const res = await fetch(info.url, { headers: { 'User-Agent': UA } });
    if (!res.ok) { console.log(`[FAIL] ${slug}: HTTP ${res.status}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());

    const main = await sharp(buf).rotate().resize({ width: 1000, withoutEnlargement: true })
      .webp({ quality: 78 }).toBuffer();
    writeFileSync(join(imgDir, `${slug}.webp`), main);

    const thumb = await sharp(buf).rotate().resize({ width: 700, withoutEnlargement: true })
      .webp({ quality: 62 }).toBuffer();
    writeFileSync(join(thumbDir, `${slug}.webp`), thumb);

    console.log(`[OK] ${slug}: main ${(main.length / 1024).toFixed(0)}KB, thumb ${(thumb.length / 1024).toFixed(0)}KB | ${info.license} | ${info.author} | File:${name}`);
  } catch (e) {
    console.log(`[ERR] ${slug}: ${e.message}`);
  }
}
