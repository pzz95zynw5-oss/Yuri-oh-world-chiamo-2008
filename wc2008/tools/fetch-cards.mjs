// Scarica da YGOPRODeck i dati di ogni carta della guida (tipo, attributo, livello, ATK/DEF, password)
// e i nomi e i testi in italiano. Scrive img/cards.js (dati e nomi italiani, caricato subito)
// e img/testi.json (testi italiani, caricato solo quando apri una carta).
// Le carte mai stampate in italiano prendono nome e testo da tools/it-overrides.json.
// Uso:  node tools/fetch-cards.mjs
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadEntities } from './entities.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CACHE = path.join(ROOT, 'tools/.cache');
const UA = 'WC08-fan-guide-card-data/1.0';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

async function get(url, tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { if (i >= tries - 1) throw e; await sleep(2000 * 2 ** i) }
  }
}

/** Esegue un file dati della guida (window.WC08_…) e restituisce l'oggetto. */
function data(file, name) {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(path.join(ROOT, file), 'utf8'), ctx);
  return ctx.window[name] || {};
}

// 1) tutti i nomi di carta usati nella guida
const names = new Map(); // chiave della guida (norm) -> nome
const add = n => { if (n && !names.has(norm(n))) names.set(norm(n), n) };
for (const e of Object.values(loadEntities(path.join(ROOT, 'index.html')))) if (e.k === 'c') add(e.n);
for (const list of Object.values(data('img/packs.js', 'WC08_PACKS'))) list.forEach(c => add(c[0]));
for (const list of Object.values(data('img/rewards.js', 'WC08_REW'))) list.forEach(c => add(c[0]));
(data('img/decks.js', 'WC08_DECKS').C || []).forEach(c => add(c[0]));

// 2) database di YGOPRODeck (in cache per un giorno)
mkdirSync(CACHE, { recursive: true });
const dbFile = path.join(CACHE, 'ygoprodeck-full.json');
let db;
if (existsSync(dbFile) && Date.now() - statSync(dbFile).mtimeMs < 864e5) db = JSON.parse(readFileSync(dbFile, 'utf8'));
else {
  const d = await get('https://db.ygoprodeck.com/api/v7/cardinfo.php');
  db = d.data.map(c => ({ n: c.name, id: c.id, t: c.type, f: c.frameType, a: c.attribute, l: c.level, atk: c.atk, def: c.def, r: c.race }));
  writeFileSync(dbFile, JSON.stringify(db));
}
const BY = new Map(db.map(c => [norm(c.n), c]));

// 3) nomi diversi tra gioco e YGOPRODeck: segue i redirect di Yugipedia
const found = new Map();
const todo = [];
for (const [k, n] of names) (BY.has(k) ? found.set(k, BY.get(k)) : todo.push(n));
for (let i = 0; i < todo.length; i += 50) {
  const chunk = todo.slice(i, i + 50);
  const d = await get('https://yugipedia.com/api.php?' + new URLSearchParams({ format: 'json', action: 'query', redirects: '1', titles: chunk.join('|') }));
  await sleep(500);
  const map = new Map();
  for (const r of [...(d?.query?.normalized || []), ...(d?.query?.redirects || [])]) map.set(r.from, r.to);
  for (const n of chunk) {
    let t = n; for (let j = 0; j < 3 && map.has(t); j++) t = map.get(t);
    t = t.replace(/\s*\([^)]*\)\s*$/, '');
    if (BY.has(norm(t))) found.set(norm(n), BY.get(norm(t)));
  }
}

// 4) formato compatto
// mostro: [cornice n|e|r|f, attributo, livello, ATK, DEF, tipo, password, extra]   (? = -1)
// magia/trappola: [s|t, proprietà, password]
const FR = { normal: 'n', effect: 'e', ritual: 'r', fusion: 'f', spell: 's', trap: 't', token: 'k' };
const AT = { LIGHT: 'L', DARK: 'D', EARTH: 'E', WATER: 'W', FIRE: 'F', WIND: 'V', DIVINE: 'X' };
const EXTRA = ['Toon', 'Spirit', 'Union', 'Gemini', 'Flip', 'Tuner'];
const out = {};
for (const [k, c] of [...found].sort((a, b) => a[0].localeCompare(b[0]))) {
  const fr = FR[c.f] || (/Spell/.test(c.t) ? 's' : /Trap/.test(c.t) ? 't' : 'e');
  const pass = c.id || 0;
  if (fr === 's' || fr === 't') out[k] = [fr, c.r || 'Normal', pass];
  else out[k] = [fr, AT[c.a] || '', c.l || 0, c.atk ?? -1, c.def ?? -1, c.r || '', pass, EXTRA.filter(x => (c.t || '').includes(x)).join(' ')];
  if (out[k].at(-1) === '') out[k].pop();
}
const miss = [...names.keys()].filter(k => !found.has(k)).map(k => names.get(k));

// 5) nomi e testi in italiano (stessa password; in cache per un giorno)
const itFile = path.join(CACHE, 'ygoprodeck-it.json');
let itdb;
if (existsSync(itFile) && Date.now() - statSync(itFile).mtimeMs < 864e5) itdb = JSON.parse(readFileSync(itFile, 'utf8'));
else {
  const d = await get('https://db.ygoprodeck.com/api/v7/cardinfo.php?language=it');
  itdb = d.data.map(c => ({ id: c.id, n: c.name, d: c.desc, en: c.name_en }));
  writeFileSync(itFile, JSON.stringify(itdb));
}
const IT_ID = new Map(itdb.map(c => [c.id, c])), IT_EN = new Map(itdb.map(c => [norm(c.en || ''), c]));
const OVR = JSON.parse(readFileSync(path.join(ROOT, 'tools/it-overrides.json'), 'utf8'));
const itName = {}, itText = {}, tr = [], noIt = [];
const clean = t => t.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
for (const [k, c] of [...found].sort((a, b) => a[0].localeCompare(b[0]))) {
  const it = IT_ID.get(c.id) || IT_EN.get(norm(c.n)), o = OVR[k];
  const n = it?.n || o?.n, t = it?.d || o?.t;
  if (n && n !== c.n && n !== names.get(k)) itName[k] = n;
  if (t) itText[k] = clean(t);
  if (!it && o?.t) tr.push(k);
  if (!t) noIt.push(names.get(k));
}

writeFileSync(path.join(ROOT, 'img/cards.js'),
  '// Generato da tools/fetch-cards.mjs: dati delle carte da YGOPRODeck\n' +
  '// mostro [cornice, attributo, livello, ATK, DEF, tipo, password, extra] · magia/trappola [s|t, proprietà, password]\n' +
  'window.WC08_CARDS={' + Object.entries(out).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '};\n' +
  '// nomi italiani (solo quelli diversi dal nome inglese)\n' +
  'window.WC08_IT={' + Object.entries(itName).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '};\n');
writeFileSync(path.join(ROOT, 'img/testi.json'), JSON.stringify({ _tr: tr, ...itText }));
console.log(`${Object.keys(out).length} carte su ${names.size}; senza dati: ${miss.length}${miss.length ? '\n  ' + miss.join(' | ') : ''}`);
console.log(`nomi italiani diversi dall'inglese: ${Object.keys(itName).length}; testi italiani: ${Object.keys(itText).length} (tradotti dalla guida: ${tr.length})` +
  (noIt.length ? `\n  senza testo italiano: ${noIt.join(' | ')}` : ''));
