// === Ersatz-Hauptbilder 2026-12-09 (Haupt 1000px/q78 + Thumb 700px/q62) ===
// Aufruf: node scripts/fetch_images_ersatz_2026-12-09.mjs
// Holt je Art die Datei von Wikimedia Commons, liest Lizenz + Urheber + Beschreibung
// + Kategorien aus der Commons-API und gibt sie zur Kontrolle aus.
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// === 1. PFADE + KONSTANTEN ===
const here = dirname(fileURLToPath(import.meta.url));
const imgDir = join(here, '..', 'public', 'images', 'plants');
const thumbDir = join(imgDir, 'thumbs');
mkdirSync(imgDir, { recursive: true });
mkdirSync(thumbDir, { recursive: true });

// Wikimedia verlangt einen beschreibenden User-Agent, sonst 403.
const UA = 'DonumDeiBot/1.0 (plant database; https://donum-dei.pages.dev)';

// === 2. DATEIEN (Slug -> Commons-Dateiname) ===
const items = [
  ['illicium-verum', 'Dried Star Anise Fruit Seeds.jpg'],
  ['tanacetum-vulgare', 'Close-up photograph of Tanacetum vulgare flowers.jpg'],
  ['ficus-benjamina', 'Ficus benjamina leaves (2).jpg'],
  ['beaucarnea-recurvata', 'Ponytail Palm Houseplant.jpg'],
  ['rumex-acetosa', 'Rumex acetosa (subsp. acetosa) sl11.jpg'],
];

// === 3. HILFSFUNKTIONEN ===
const wartezeit = (ms) => new Promise((r) => setTimeout(r, ms));
const ohneTags = (s) => (s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

async function metadaten(titel) {
  const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', format: 'json', titles: 'File:' + titel,
    prop: 'imageinfo|categories', iiprop: 'url|extmetadata', iiurlwidth: '1200', cllimit: '50',
  });
  const res = await fetch(u, { headers: { 'User-Agent': UA } });
  const j = await res.json();
  const seite = Object.values(j.query.pages)[0];
  const ii = seite.imageinfo[0];
  const m = ii.extmetadata;
  return {
    url: ii.thumburl || ii.url,
    lizenz: m.LicenseShortName?.value,
    urheber: ohneTags(m.Artist?.value),
    quelle: ii.descriptionurl,
    beschreibung: ohneTags(m.ImageDescription?.value).slice(0, 200),
    kategorien: (seite.categories || []).map((c) => c.title.replace('Category:', '')).join('; '),
  };
}

// === 4. HAUPTLAUF ===
for (const [slug, titel] of items) {
  try {
    const meta = await metadaten(titel);
    await wartezeit(1500);
    const res = await fetch(meta.url, { headers: { 'User-Agent': UA } });
    if (!res.ok) { console.log(`[FAIL] ${slug}: HTTP ${res.status}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());

    const main = await sharp(buf).rotate().resize({ width: 1000, withoutEnlargement: true })
      .webp({ quality: 78 }).toBuffer();
    writeFileSync(join(imgDir, `${slug}.webp`), main);

    const thumb = await sharp(buf).rotate().resize({ width: 700, withoutEnlargement: true })
      .webp({ quality: 62 }).toBuffer();
    writeFileSync(join(thumbDir, `${slug}.webp`), thumb);

    console.log(`[OK] ${slug}: main ${(main.length / 1024).toFixed(0)}KB, thumb ${(thumb.length / 1024).toFixed(0)}KB | ${meta.lizenz} | ${meta.urheber} | ${meta.quelle}`);
    console.log(`     Beschr: ${meta.beschreibung}`);
    console.log(`     Kat: ${meta.kategorien}`);
    await wartezeit(1500);
  } catch (e) {
    console.log(`[ERR] ${slug}: ${e.message}`);
  }
}
