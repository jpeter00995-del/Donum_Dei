// === 1. Runde-3-Bilder holen + zu webp (Haupt 1000px/q78 + Thumb 700px/q62) ===
// Aufruf: node scripts/fetch_images_runde3.mjs
// Nach Muster fetch_wave_images.mjs; die Datei-URL wird ueber die Commons-API
// aus dem Dateititel aufgeloest (Lizenz + Urheber werden mit ausgegeben).
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// === 2. KONSTANTEN ===
const here = dirname(fileURLToPath(import.meta.url));
const imgDir = join(here, '..', 'public', 'images', 'plants');
const thumbDir = join(imgDir, 'thumbs');
mkdirSync(imgDir, { recursive: true });
mkdirSync(thumbDir, { recursive: true });

// Wikimedia verlangt einen beschreibenden User-Agent, sonst 403.
const UA = 'DonumDeiBot/1.0 (plant database; https://donum-dei.pages.dev)';

// Slug -> Dateititel auf Wikimedia Commons (nur CC/PD, siehe JSON-Dateien)
const items = [
  ['sambucus-ebulus', 'Sambucus ebulus kz5.jpg'],
  ['arum-maculatum', 'Aro scuro.jpg'],
  ['paris-quadrifolia', 'Paris quadrifolia kz18.jpg'],
  ['heracleum-mantegazzianum', 'Giant hogweed in Dunnyduff Woods, Keith.jpg'],
  ['ranunculus-acris', '20130501Ranunculus acris1.jpg'],
  ['solanum-dulcamara', 'Bitterweet Nightshade 2.jpg'],
  ['bryonia-dioica', 'P1000627 Bryonia dioica (Cucurbitaceae) Plant.JPG'],
  ['corylus-avellana', 'Corylus avellana 0001.JPG'],
  ['tanacetum-vulgare', 'Tanacetum vulgare kz09.jpg'],
  ['oxalis-acetosella', 'Oxalis acetosella LC0190.jpg'],
];

// === 3. HILFEN ===
async function aufloesen(titel) {
  const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo'
    + '&iiprop=url|extmetadata&titles=' + encodeURIComponent('File:' + titel);
  const r = await (await fetch(api, { headers: { 'User-Agent': UA } })).json();
  const ii = Object.values(r.query.pages)[0].imageinfo?.[0];
  if (!ii) throw new Error('Datei nicht gefunden: ' + titel);
  const e = ii.extmetadata || {};
  return {
    url: ii.url.split('?')[0],
    lizenz: e.LicenseShortName?.value,
    autor: (e.Artist?.value || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
  };
}

// === 4. HAUPTLAUF ===
for (const [slug, titel] of items) {
  try {
    const info = await aufloesen(titel);
    const res = await fetch(info.url, { headers: { 'User-Agent': UA } });
    if (!res.ok) { console.log(`[FAIL] ${slug}: HTTP ${res.status}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());

    const main = await sharp(buf).rotate().resize({ width: 1000, withoutEnlargement: true })
      .webp({ quality: 78 }).toBuffer();
    writeFileSync(join(imgDir, `${slug}.webp`), main);

    const thumb = await sharp(buf).rotate().resize({ width: 700, withoutEnlargement: true })
      .webp({ quality: 62 }).toBuffer();
    writeFileSync(join(thumbDir, `${slug}.webp`), thumb);

    console.log(`[OK] ${slug}: main ${(main.length/1024).toFixed(0)}KB, thumb ${(thumb.length/1024).toFixed(0)}KB | ${info.lizenz} | ${info.autor.slice(0, 60)}`);
    await new Promise(r => setTimeout(r, 600));
  } catch (e) {
    console.log(`[ERR] ${slug}: ${e.message}`);
  }
}
