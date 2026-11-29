// Scarica le immagini di carte, buste e personaggi della guida e le salva in img/.
// Uso:  node tools/fetch-images.mjs            (scarica solo quelle che mancano)
//       node tools/fetch-images.mjs --force    (riscarica tutto)
// Fonti: carte da YGOPRODeck (scaricate e ospitate qui, come chiede il loro regolamento),
//        buste e personaggi da Yugipedia (preferendo le immagini "WC08" del gioco).
// Per correggere un'immagine sbagliata: aggiungi una riga in tools/image-overrides.json
// (campi: "file" = file di Yugipedia, "url", "card" = nome carta YGOPRODeck, "crop" = ritaglio WxH+X+Y)
// oppure metti a mano il file in img/<tipo>/<chiave>.<ext> (non verrà sovrascritto).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadEntities } from './entities.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IMG = path.join(ROOT, 'img');
const FORCE = process.argv.includes('--force');
const UA = 'WC08-fan-guide-image-fetcher/1.0';
const ALIAS = { 'Dark Zane': 'Zane Truesdale', 'Professor Thelonious Viper': 'Thelonious Viper' };
const FACE = '112x112+28+22';
const DIR = { c: 'carte', p: 'buste', h: 'anime', n: 'personaggi' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const hasConvert = (() => { try { execFileSync('convert', ['-version'], { stdio: 'ignore' }); return true } catch { return false } })();
const overrides = existsSync(path.join(ROOT, 'tools/image-overrides.json'))
  ? JSON.parse(readFileSync(path.join(ROOT, 'tools/image-overrides.json'), 'utf8')) : {};

async function get(url, as = 'json', tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 404 || r.status === 400) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return as === 'json' ? await r.json() : Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i >= tries - 1) throw e;
      await sleep(1500 * 2 ** i);
    }
  }
}

const wiki = params => get('https://yugipedia.com/api.php?' + new URLSearchParams({ format: 'json', ...params }));

// ---- carte: YGOPRODeck ----
async function cardUrl(name) {
  const api = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?';
  let d = await get(api + new URLSearchParams({ name }));
  let c = d?.data?.[0];
  if (!c) {
    d = await get(api + new URLSearchParams({ fname: name }));
    const list = d?.data || [];
    c = list.find(x => norm(x.name) === norm(name)) || list[0];
  }
  await sleep(120); // YGOPRODeck: massimo 20 richieste al secondo
  return c?.card_images?.[0]?.image_url_small || null;
}

// ---- buste e personaggi: Yugipedia ----
function pickFile(files, e) {
  const wc = files.filter(f => /WC08/i.test(f) && !/japanese|-jp\b|jp\.png/i.test(f));
  const me = norm(e.n);
  return wc.find(f => norm(f).includes(me)) || wc.find(f => /guardian|pack|deck/i.test(f) || e.k !== 'p') || wc[0] || null;
}

async function wikiUrl(e) {
  const titles = e.k === 'p'
    ? ['Yu-Gi-Oh! World Championship 2008: ' + e.n, e.n + ' (World Championship 2008)', e.n]
    : [ALIAS[e.n] || e.n];
  for (const t of titles) {
    const d = await wiki({ action: 'query', redirects: '1', prop: 'pageimages|images', piprop: 'original', imlimit: '500', titles: t });
    await sleep(300);
    const page = d && Object.values(d.query?.pages || {})[0];
    if (!page || page.missing !== undefined) continue;
    const files = (page.images || []).map(i => i.title);
    const f = pickFile(files, e);
    if (f) { const u = await fileUrl(f); if (u) return u }
    if (e.k !== 'p' && page.original?.source) return page.original.source;
  }
  return null;
}

async function fileUrl(title) {
  const d = await wiki({ action: 'query', prop: 'imageinfo', iiprop: 'url', titles: title.startsWith('File:') ? title : 'File:' + title });
  await sleep(300);
  const p = d && Object.values(d.query?.pages || {})[0];
  return p?.imageinfo?.[0]?.url || null;
}

// ---- salvataggio ----
function existing(dir, slug) {
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).find(x => x.replace(/\.[^.]+$/, '') === slug);
  return f ? path.join(dir, f) : null;
}

function save(buf, dir, slug, srcUrl, crop) {
  mkdirSync(dir, { recursive: true });
  const ext = (srcUrl.match(/\.(png|jpe?g|gif|webp)(\?|$)/i)?.[1] || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  const raw = path.join(dir, slug + '.' + ext);
  writeFileSync(raw, buf);
  // tutto in WebP; le carte YGOPRODeck sono già piccole, il resto lo riduco a max 360px
  if (hasConvert) {
    const out = path.join(dir, slug + '.webp');
    const card = /ygoprodeck/.test(srcUrl);
    try {
      execFileSync('convert', [raw + '[0]', ...(crop ? ['-crop', crop, '+repage'] : []), ...(card ? [] : ['-resize', '360x360>']), '-quality', card ? '80' : '86', out]);
      if (out !== raw) unlinkSync(raw);
      return out;
    } catch { /* tengo l'originale */ }
  }
  return raw;
}

const ent = loadEntities(path.join(ROOT, 'index.html'));
const manifest = {};
const missing = [];
let n = 0;
const keys = Object.keys(ent);
for (const k of keys) {
  const e = ent[k];
  const dir = path.join(IMG, DIR[e.k]);
  const slug = k.slice(2);
  n++;
  let file = existing(dir, slug);
  if (file && !FORCE) { manifest[k] = path.relative(ROOT, file); continue }
  try {
    const o = overrides[k];
    let url = o?.url || null;
    if (!url && o?.file) url = await fileUrl(o.file);
    if (!url && o?.card) url = await cardUrl(o.card);
    if (!url && !o) url = e.k === 'c' ? (await cardUrl(e.n)) || (await wikiUrl(e)) : await wikiUrl(e);
    if (!url) { missing.push(`${k}  (${e.n})`); console.log(`[${n}/${keys.length}] ✗ ${e.n}`); continue }
    const buf = await get(url, 'buf');
    if (!buf) throw new Error('download fallito');
    if (file) unlinkSync(file);
    // le schermate di selezione del duellante di WC08/WC09 (256x192): ritaglio sul volto
    const crop = o?.crop || (e.k === 'h' && /-WC0[89]\.png$/i.test(url) ? FACE : null);
    file = save(buf, dir, slug, url, crop);
    manifest[k] = path.relative(ROOT, file);
    console.log(`[${n}/${keys.length}] ✓ ${e.n}  ←  ${url}`);
  } catch (err) {
    missing.push(`${k}  (${e.n}): ${err.message}`);
    console.log(`[${n}/${keys.length}] ✗ ${e.n}: ${err.message}`);
  }
}

const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(path.join(IMG, 'manifest.js'),
  '// Generato da tools/fetch-images.mjs: chiave della guida -> immagine inclusa nel sito\n' +
  'window.WC08_IMG=' + JSON.stringify(sorted, null, 0).replace(/","/g, '",\n"') + ';\n');
console.log(`\n${Object.keys(sorted).length} immagini nel manifest, ${missing.length} mancanti`);
if (missing.length) console.log('Mancanti:\n  ' + missing.join('\n  '));
