// Scarica da Yugipedia l'elenco delle carte di ogni busta di WC 2008, trova ogni carta su YGOPRODeck,
// scarica le immagini che mancano in img/carte/ e scrive img/packs.js.
// Uso:  node tools/fetch-packs.mjs
// Nomi diversi tra gioco e carte vere (es. "Alkana Knight Joker"): vengono risolti con i redirect
// di Yugipedia; se uno resta senza abbinamento aggiungilo in tools/pack-name-fixes.json.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CARDS = path.join(ROOT, 'img/carte');
const CACHE = path.join(ROOT, 'tools/.cache');
const UA = 'WC08-fan-guide-image-fetcher/1.0';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const RAR = { 'ultra rare': 'UR', 'super rare': 'SR', 'rare': 'R', 'common': 'C' };
const fixes = existsSync(path.join(ROOT, 'tools/pack-name-fixes.json'))
  ? JSON.parse(readFileSync(path.join(ROOT, 'tools/pack-name-fixes.json'), 'utf8')) : {};

async function get(url, as = 'json', tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return as === 'json' ? await r.json() : Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i >= tries - 1) throw e; await sleep(1500 * 2 ** i) }
  }
}
const wiki = params => get('https://yugipedia.com/api.php?' + new URLSearchParams({ format: 'json', ...params }));

// nomi delle buste, nello stesso ordine della guida
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const pkSrc = html.slice(html.indexOf('const PK=['), html.indexOf('const PG='));
const PACKS = [...pkSrc.matchAll(/\['([^']+)',/g)].map(m => m[1]);

// 1) elenco carte di ogni busta
const lists = {};
function parseList(wt) {
  const cards = [];
  for (const block of wt.split('{{Video game set list').slice(1)) {
    const body = block.split(/\n\}\}/)[0];
    const start = body.indexOf('cards');
    for (const line of body.slice(start).split('\n').slice(1)) {
      const t = line.trim();
      if (!t || t.startsWith('|') || t.startsWith('}}')) continue;
      const [rawName, rawRar] = t.split('//')[0].split(';').map(s => s.trim());
      const n = rawName.replace(/\s*\((World Championship 2008|WC08)\)\s*$/i, '').replace(/^\*\s*/, '');
      if (n) cards.push([n, RAR[(rawRar || '').toLowerCase()] || '']);
    }
  }
  return cards;
}
for (const name of PACKS) {
  let cards = [];
  // il nome della pagina varia: provo le forme usate da Yugipedia finché trovo l'elenco
  for (const page of ['Yu-Gi-Oh! World Championship 2008: ' + name, name + ' (World Championship 2008)', name + ' (WC08-BP)', name]) {
    const d = await wiki({ action: 'parse', redirects: '1', prop: 'wikitext', page });
    await sleep(400);
    cards = parseList(d?.parse?.wikitext?.['*'] || '');
    if (cards.length) break;
  }
  lists[name] = cards;
  console.log(`${name}: ${cards.length} carte`);
}

// 2) database YGOPRODeck (una sola richiesta, tenuto in cache per un giorno)
mkdirSync(CACHE, { recursive: true });
const dbFile = path.join(CACHE, 'ygoprodeck.json');
let db;
if (existsSync(dbFile) && Date.now() - statSync(dbFile).mtimeMs < 864e5) {
  db = JSON.parse(readFileSync(dbFile, 'utf8'));
} else {
  const d = await get('https://db.ygoprodeck.com/api/v7/cardinfo.php');
  db = d.data.map(c => ({ n: c.name, id: c.card_images?.[0]?.id || c.id }));
  writeFileSync(dbFile, JSON.stringify(db));
}
const BY = new Map(db.map(c => [norm(c.n), c]));

// 3) nomi senza abbinamento: provo i redirect di Yugipedia (gioco → nome della carta vera)
const all = [...new Set(Object.values(lists).flat().map(c => c[0]))];
const resolve = new Map();
for (const n of all) if (fixes[n]) resolve.set(n, fixes[n]); else if (BY.has(norm(n))) resolve.set(n, n);
const todo = all.filter(n => !resolve.has(n));
for (let i = 0; i < todo.length; i += 50) {
  const chunk = todo.slice(i, i + 50);
  const d = await wiki({ action: 'query', redirects: '1', titles: chunk.join('|') });
  await sleep(400);
  const map = new Map();
  for (const r of [...(d?.query?.normalized || []), ...(d?.query?.redirects || [])]) map.set(r.from, r.to);
  for (const n of chunk) {
    let t = n; for (let k = 0; k < 3 && map.has(t); k++) t = map.get(t);
    t = t.replace(/\s*\([^)]*\)\s*$/, '');
    if (BY.has(norm(t))) resolve.set(n, t);
  }
}
const unmatched = all.filter(n => !resolve.has(n));

// 4) immagini mancanti
mkdirSync(CARDS, { recursive: true });
const have = new Set(readdirSync(CARDS).map(f => f.replace(/\.[^.]+$/, '')));
const out = {};
let dl = 0;
for (const name of PACKS) {
  out['p:' + norm(name)] = lists[name].map(([n, r]) => {
    const real = resolve.get(n);
    return real ? [BY.get(norm(real)).n, r] : [n, r, 0]; // 0 = nessuna immagine
  });
}
const need = [...new Set(Object.values(out).flat().map(c => c[0]))].filter(n => BY.has(norm(n)) && !have.has(norm(n)));
for (const n of need) {
  const c = BY.get(norm(n));
  const buf = await get(`https://images.ygoprodeck.com/images/cards_small/${c.id}.jpg`, 'buf');
  if (buf) {
    const jpg = path.join(CARDS, norm(n) + '.jpg');
    writeFileSync(jpg, buf); dl++;
    try { execFileSync('convert', [jpg, '-quality', '80', jpg.replace(/\.jpg$/, '.webp')]); unlinkSync(jpg) } catch { /* resta jpg */ }
  }
  await sleep(70); // YGOPRODeck: max 20 richieste al secondo
  if (dl % 100 === 0) console.log(`  immagini scaricate: ${dl}/${need.length}`);
}

// estensione reale di ogni immagine (webp o jpg): la pagina la legge da qui
const files = Object.fromEntries(readdirSync(CARDS).map(f => [f.replace(/\.[^.]+$/, ''), f.slice(f.lastIndexOf('.') + 1)]));
for (const list of Object.values(out)) for (const c of list) if (c.length < 3 && files[norm(c[0])] !== 'webp') c.push(files[norm(c[0])] || 0);
writeFileSync(path.join(ROOT, 'img/packs.js'),
  '// Generato da tools/fetch-packs.mjs: carte di ogni busta [nome, rarità UR/SR/R/C, (estensione se non webp, 0 se senza immagine)]\n' +
  'window.WC08_PACKS=' + JSON.stringify(out).replace(/\],"p:/g, '],\n"p:') + ';\n');
console.log(`\nCarte diverse: ${all.length}, immagini nuove: ${dl}`);
if (unmatched.length) console.log(`Senza abbinamento su YGOPRODeck (${unmatched.length}):\n  ` + unmatched.join('\n  '));
