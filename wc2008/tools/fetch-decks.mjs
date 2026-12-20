// Scarica da Yugipedia i mazzi di tutti i duellanti di WC 2008 (Duel World, Free Duel Single e Tag,
// fantasmi scaricabili), gli Structure Deck (le "ricette" che si comprano nel negozio), il mazzo
// iniziale e la carta chiave di ogni mazzo. Scarica le immagini delle carte che mancano in img/carte/
// e scrive img/decks.js.
// Uso:  node tools/fetch-decks.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CARDS = path.join(ROOT, 'img/carte');
const CACHE = path.join(ROOT, 'tools/.cache');
const UA = 'WC08-fan-guide-image-fetcher/1.0';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

async function get(url, as = 'json', tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return as === 'json' ? await r.json() : Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i >= tries - 1) throw e; await sleep(2000 * 2 ** i) }
  }
}
const wiki = async params => { const d = await get('https://yugipedia.com/api.php?' + new URLSearchParams({ format: 'json', ...params })); await sleep(500); return d };
const wikitext = async page => (await wiki({ action: 'parse', redirects: '1', prop: 'wikitext', page }))?.parse?.wikitext?.['*'] || '';
// testo di molte pagine insieme (50 per richiesta), seguendo i redirect: { titolo richiesto: testo }
async function pages(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50);
    const d = await wiki({ action: 'query', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: chunk.join('|') });
    const alias = new Map();
    for (const r of [...(d?.query?.normalized || []), ...(d?.query?.redirects || [])]) alias.set(r.from, r.to);
    const txt = {};
    for (const p of Object.values(d?.query?.pages || {})) if (p.revisions) txt[p.title] = p.revisions[0].slots.main['*'];
    for (const t of chunk) { let k = t; for (let j = 0; j < 3 && alias.has(k); j++) k = alias.get(k); if (txt[k]) out[t] = txt[k] }
  }
  return out;
}
const link = s => { const m = s.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/); return m ? { page: m[1].trim(), text: (m[2] || m[1]).trim() } : null };
const plain = s => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/^"|"$/g, '').replace(/''+/g, '').trim();
// errori di battitura nelle pagine di Yugipedia
const FIX = { 'Blazing Butterfly': 'Blazewing Butterfly' };
const cardName = s => (t => FIX[t] || t)(s.replace(/\s*\((World Championship 20\d\d|WC0\d|original|card|anime|manga)\)\s*$/i, '').trim());

// 1) tabelle "Duelists (WC08-VG)" e "List of Key Cards (World Championship 2008)": sezione, personaggio, mazzo
const SEC = [[/World of Grace|Grace Duel/, 'grace'], [/World of Sunlight|Sunlight Duel/, 'sunlight'], [/World of Civilization|Civilization Duel/, 'civilization'],
  [/World of Darkness|Darkness Duel/, 'darkness'], [/World of Order|Order Duel/, 'order'], [/World of Chaos|Chaos Duel/, 'chaos'],
  [/Free Single|Single Duel Opp/, 'single'], [/Free Tag|Tag Duel Opp/, 'tag'], [/Ghost/, 'ghost'], [/Structure Decks/, 'sd']];
function tables(wt) {
  const rows = []; let sec = null, who = null, left = 0;
  for (const line of wt.split('\n')) {
    const h = line.match(/^={2,4}\s*(.+?)\s*={2,4}\s*$/);
    if (h) { const s = SEC.find(([re]) => re.test(h[1])); if (s) sec = s[1]; continue }
    if (!sec || !line.startsWith('|') || line.startsWith('|-') || line.startsWith('|}')) continue;
    let cells = line.slice(1).split('||').map(c => c.trim());
    const rs = cells[0].match(/^rowspan\s*=\s*"?(\d+)"?\s*\|\s*(.*)$/);
    if (rs) { who = rs[2]; left = +rs[1] - 1; cells[0] = who }
    else if (left > 0) { cells = [who, ...cells]; left-- }   // righe successive dello stesso personaggio
    else if (cells.length < 2) continue;
    rows.push({ sec, cells });
  }
  return rows;
}
const duel = tables(await wikitext('Duelists (WC08-VG)')).map(({ sec, cells }) => {
  const l = link(cells[0]);
  return { sec, char: plain(cells[0]), page: l ? l.page : plain(cells[0]), deck: plain(cells[1] || ''), rating: +cells[2] || 0 };
});
console.log(`Mazzi nella tabella dei duellanti: ${duel.length}`);
const keys = {}; // sezione|personaggio → carte chiave nell'ordine dei mazzi
for (const { sec, cells } of tables(await wikitext('List of Key Cards (World Championship 2008)'))) {
  const l = link(cells[1] || ''); if (!l) continue;
  (keys[sec + '|' + norm(plain(cells[0]))] ||= []).push(cardName(l.page));
}

// 2) liste dei mazzi dalle pagine dei personaggi (sezione "Decks", parte World Championship 2008)
function decklists(txt) {
  const out = []; let i = 0;
  while ((i = txt.indexOf('{{Decklist', i)) >= 0) {
    let depth = 0, j = i;
    for (; j < txt.length; j++) {
      if (txt.startsWith('{{', j)) { depth++; j++; continue }
      if (txt.startsWith('}}', j)) { depth--; j++; if (depth === 0) { j++; break } }
    }
    out.push([i, txt.slice(i, j)]); i = j;
  }
  return out;
}
const GROUP = { monsters: 'e', 'normal monsters': 'n', 'effect monsters': 'e', 'gemini monsters': 'e', 'spirit monsters': 'e', 'toon monsters': 'e', 'union monsters': 'e',
  'ritual monsters': 'r', 'fusion monsters': 'f', 'spells': 's', 'traps': 't' };
function parseDeck(body) {
  const parts = body.slice(2, -2).split(/\n\s*\|/);
  let name = (parts[0].match(/^Decklist\s*\|\s*([^\n|=]+)$/) || [])[1]?.trim() || '';
  const cards = [], side = [];
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('='); if (eq < 0) continue;
    const k = p.slice(0, eq).trim().toLowerCase(), v = p.slice(eq + 1);
    if (k === 'name') { name = plain(v); continue }
    const g = GROUP[k] || (k.startsWith('side') ? 'x' : null); if (!g) continue;
    for (const line of v.split('\n')) {
      const m = line.trim().match(/^\*\s*\[\[([^\]|]+)(?:\|[^\]]+)?\]\]\s*(?:[x×]\s*(\d+))?/); if (!m) continue;
      (g === 'x' ? side : cards).push([cardName(m[1]), +(m[2] || 1), g]);
    }
  }
  return { name, cards, side };
}
const charPages = await pages([...new Set(duel.filter(r => r.sec !== 'sd').map(r => r.page))]);
const byChar = {}, byName = {};
for (const [page, txt] of Object.entries(charPages)) {
  const m = txt.match(/\n==\s*Decks?\s*==([\s\S]*?)(?=\n==[^=]|$)/); if (!m) continue;
  const heads = [...m[1].matchAll(/\n===\s*([^=\n]+?)\s*===/g)].map(h => [h.index, h[1]]);
  for (const [pos, body] of decklists(m[1])) {
    const h = heads.filter(x => x[0] < pos).pop();
    if (heads.length && !(h && /2008|WC08/.test(h[1]))) continue;
    const d = parseDeck(body);
    (byChar[page] ||= []).push(d); (byName[norm(d.name)] ||= []).push(d);
  }
}

// 3) Structure Deck e mazzo iniziale (elenchi "Video game set list" con le quantità)
const setList = wt => {
  const out = [];
  for (const block of wt.split('{{Video game set list').slice(1)) for (const line of block.split(/\n\}\}/)[0].split('\n')) {
    const t = line.trim(); if (!t || t.startsWith('|') || t.startsWith('}}')) continue;
    const [n, , q] = t.split('//')[0].split(';').map(s => s.trim());
    const c = cardName(n.replace(/^\*\s*/, '')); if (c && !c.includes('=')) out.push([c, +(q || 1), '']);
  }
  return out;
};
const setTitles = [];
for (let cont = {}; ;) {
  const d = await wiki({ action: 'query', list: 'categorymembers', cmtitle: 'Category:Yu-Gi-Oh! World Championship 2008 sets', cmlimit: '500', ...cont });
  setTitles.push(...(d?.query?.categorymembers || []).map(x => x.title));
  if (!d?.continue) break; cont = d.continue;
}
const sdPages = await pages(setTitles.filter(t => /^Structure Deck:|^Initial Deck/.test(t)));
const SD = [];
let INITIAL = [];
for (const [t, txt] of Object.entries(sdPages)) {
  const list = setList(txt);
  if (t.startsWith('Initial')) { INITIAL = list; continue }
  const name = t.replace(/^Structure Deck:\s*/, '').replace(/\s*\(World Championship 2008\)$/, '');
  const cost = +((txt.match(/costs\s+([\d,]+)\s*DP/) || [])[1] || '0').replace(/,/g, '');
  const world = ((txt.match(/reached the (\w+) Duel World/) || [])[1] || '').toLowerCase();
  SD.push({ name, cost, world, cards: list, key: (keys['sd|' + norm(name)] || [])[0] || '' });
}
const SD_ORDER = duel.filter(r => r.sec === 'grace' && /Amazoness Paladin/.test(r.char)).map(r => norm(r.deck));
SD.sort((a, b) => SD_ORDER.indexOf(norm(a.name)) - SD_ORDER.indexOf(norm(b.name)));
console.log(`Structure Deck: ${SD.length}, mazzo iniziale: ${INITIAL.length} voci`);

// 4) ogni riga della tabella con la sua lista
const used = {}, missing = [];
const rows = [];
for (const r of duel) {
  const sd = /Amazoness Paladin/.test(r.char) && SD.find(s => norm(s.name) === norm(r.deck));
  let d = null;
  if (!sd) {
    const own = byChar[r.page] || [];
    d = own.find(x => norm(x.name) === norm(r.deck)) || (byName[norm(r.deck)] || [])[0] || null;
  }
  const kk = r.sec + '|' + norm(r.char); used[kk] = (used[kk] || 0) + 1;
  const key = (keys[kk] || [])[used[kk] - 1] || (keys[kk] || [])[0] || '';
  if (!sd && !d) missing.push(`${r.sec}: ${r.char} – ${r.deck}`);
  rows.push({ ...r, sd: sd ? sd.name : '', cards: d ? d.cards : [], side: d ? d.side : [], key });
}

// 5) nomi delle carte → YGOPRODeck (tipo e immagine); nomi del gioco diversi: redirect di Yugipedia
mkdirSync(CACHE, { recursive: true });
const dbFile = path.join(CACHE, 'ygoprodeck-types.json');
let db;
if (existsSync(dbFile) && Date.now() - statSync(dbFile).mtimeMs < 864e5) db = JSON.parse(readFileSync(dbFile, 'utf8'));
else {
  const d = await get('https://db.ygoprodeck.com/api/v7/cardinfo.php');
  db = d.data.map(c => ({ n: c.name, id: c.card_images?.[0]?.id || c.id, t: c.type }));
  writeFileSync(dbFile, JSON.stringify(db));
}
const BY = new Map(db.map(c => [norm(c.n), c]));
const all = [...new Set([...rows.flatMap(r => [...r.cards, ...r.side].map(c => c[0])), ...rows.map(r => r.key),
  ...SD.flatMap(s => [s.key, ...s.cards.map(c => c[0])]), ...INITIAL.map(c => c[0])].filter(Boolean))];
const resolve = new Map(all.filter(n => BY.has(norm(n))).map(n => [n, BY.get(norm(n)).n]));
const todo = all.filter(n => !resolve.has(n));
for (let i = 0; i < todo.length; i += 50) {
  const chunk = todo.slice(i, i + 50);
  const d = await wiki({ action: 'query', redirects: '1', titles: chunk.join('|') });
  const map = new Map();
  for (const r of [...(d?.query?.normalized || []), ...(d?.query?.redirects || [])]) map.set(r.from, r.to);
  for (const n of chunk) {
    let t = n; for (let k = 0; k < 3 && map.has(t); k++) t = map.get(t);
    t = cardName(t.replace(/\s*\([^)]*\)\s*$/, ''));
    if (BY.has(norm(t))) resolve.set(n, BY.get(norm(t)).n);
  }
}
const unmatched = all.filter(n => !resolve.has(n));
const typeOf = (n, g) => {
  const t = BY.get(norm(resolve.get(n) || ''))?.t || '';
  if (!t) return g || 'e';
  if (/Fusion/.test(t)) return 'f'; if (/Ritual/.test(t)) return 'r'; if (/Spell/.test(t)) return 's'; if (/Trap/.test(t)) return 't';
  if (/^Normal/.test(t)) return 'n'; return 'e';
};

// 6) immagini mancanti
mkdirSync(CARDS, { recursive: true });
const have = new Set(readdirSync(CARDS).map(f => f.replace(/\.[^.]+$/, '')));
let dl = 0;
const need = [...new Set([...resolve.values()])].filter(n => !have.has(norm(n)));
for (const n of need) {
  const c = BY.get(norm(n));
  const buf = await get(`https://images.ygoprodeck.com/images/cards_small/${c.id}.jpg`, 'buf');
  if (buf) {
    const jpg = path.join(CARDS, norm(n) + '.jpg');
    writeFileSync(jpg, buf); dl++;
    try { execFileSync('convert', [jpg, '-quality', '80', jpg.replace(/\.jpg$/, '.webp')]); unlinkSync(jpg) } catch { /* resta jpg */ }
  }
  await sleep(70); // YGOPRODeck: max 20 richieste al secondo
}
const files = Object.fromEntries(readdirSync(CARDS).map(f => [f.replace(/\.[^.]+$/, ''), f.slice(f.lastIndexOf('.') + 1)]));

// 7) img/decks.js: tabella delle carte C [nome, tipo, (estensione se non webp | 0 senza immagine)],
//    mazzi come liste di indici (indice, oppure [indice, copie])
const C = [], CI = new Map();
const idx = (n, g) => {
  const real = resolve.get(n) || n;
  if (!CI.has(real)) {
    const e = [real, typeOf(n, g)], f = files[norm(real)];
    if (!resolve.has(n) || !f) e.push(0); else if (f !== 'webp') e.push(f);
    CI.set(real, C.length); C.push(e);
  }
  return CI.get(real);
};
const ORD = 'nerfst';
const pack = list => {
  const m = new Map();
  for (const [n, q, g] of list) { const i = idx(n, g); m.set(i, (m.get(i) || 0) + q) }
  return [...m].sort((a, b) => ORD.indexOf(C[a[0]][1]) - ORD.indexOf(C[b[0]][1]) || C[a[0]][0].localeCompare(C[b[0]][0])).map(([i, q]) => q > 1 ? [i, q] : i);
};
const out = {
  C,
  // R: [sezione, personaggio, mazzo, forza, carta chiave (-1 se non nota), carte, side deck, structure deck usato]
  R: rows.map(r => [r.sec, r.char, r.deck, r.rating, r.key ? idx(r.key) : -1, pack(r.cards), pack(r.side), r.sd]),
  // S: [nome, costo DP, mondo da raggiungere, carta chiave, carte]
  S: SD.map(s => [s.name, s.cost, s.world, s.key ? idx(s.key) : -1, pack(s.cards)]),
  I: pack(INITIAL),
};
writeFileSync(path.join(ROOT, 'img/decks.js'),
  '// Generato da tools/fetch-decks.mjs: mazzi dei duellanti, Structure Deck e mazzo iniziale di WC 2008 (fonte: Yugipedia)\n' +
  'window.WC08_DECKS=' + JSON.stringify(out).replace(/\],\["(grace|sunlight|civilization|darkness|order|chaos|single|tag|ghost)"/g, '],\n["$1"') + ';\n');
const cnt = l => l.reduce((s, x) => s + (Array.isArray(x) ? x[1] : 1), 0);
console.log(`Mazzi con lista: ${out.R.filter(r => r[5].length || r[7]).length}/${out.R.length}, carte diverse: ${C.length}, immagini nuove: ${dl}`);
const odd = out.R.filter(r => r[5].length && (cnt(r[5]) < 40 || cnt(r[5]) > 75)).map(r => `${r[1]} – ${r[2]}: ${cnt(r[5])}`);
if (odd.length) console.log('Mazzi con un numero di carte strano:\n  ' + odd.join('\n  '));
if (missing.length) console.log(`Mazzi senza lista (${missing.length}):\n  ` + missing.join('\n  '));
if (unmatched.length) console.log(`Carte senza immagine (${unmatched.length}):\n  ` + unmatched.join('\n  '));
