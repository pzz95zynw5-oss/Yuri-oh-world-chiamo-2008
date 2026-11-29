// Scarica da Yugipedia le carte che si vincono in Duel World (eventi speciali e premi dopo i duelli),
// trova ogni carta su YGOPRODeck, scarica le immagini che mancano in img/carte/ e scrive img/rewards.js.
// Uso:  node tools/fetch-rewards.mjs
// Le descrizioni in italiano stanno in index.html (const REW); qui ci sono solo le fonti degli elenchi.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CARDS = path.join(ROOT, 'img/carte');
const CACHE = path.join(ROOT, 'tools/.cache');
const UA = 'WC08-fan-guide-image-fetcher/1.0';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const RAR = { 'ultra rare': 'UR', 'super rare': 'SR', 'rare': 'R', 'common': 'C' };

// id usato in index.html → [pagina Yugipedia, cosa leggere]
//   numero = n-esimo elenco "Video game set list" della pagina
//   'pd'   = elenco nella sezione "Post-Duel Rewards" (premi dopo il duello)
//   {bullets: 'testo'} = elenco puntato che segue quel testo
//   {cards: [...]} = elenco scritto a mano (niente da scaricare)
const SRC = {
  fairy: ['Fairy of the Spring (character)', 0],
  seer: ['Crystal Seer (character)', 0],
  amazon: ['Amazoness Paladin (World Championship character)', 0],
  fish: ['Sunlight Duel World', 0],
  mimic1: ['Dark Mimic LV1 (character)', 0],
  behemoth: ['Molten Behemoth (character)', 'pd'],
  maiden: ['The Unhappy Maiden (character)', 0],
  kotetsu: ['Iron Blacksmith Kotetsu (character)', { bullets: 'Kotetsu requests DP' }],
  limiter: [null, { cards: [['Limiter Removal', '']] }],
  inpachi: [null, { cards: [['Inpachi', ''], ['Blazing Inpachi', ''], ['Woodborg Inpachi', '']] }],
  mimic3: ['Dark Mimic LV3 (character)', 0],
  renge: ['Renge, Gatekeeper of Dark World (character)', { bullets: 'The player receives 1 copy' }],
  ufo1: ['UFOroid (character)', 0],
  ufo2: ['UFOroid (character)', 1],
  nova: [null, { cards: [['Nova Summoner', '']] }],
};
// avversari di Duel World con i premi dopo il duello
for (const t of ['Skull Servant (character)', 'Elemental Hero Knospe (character)', 'Sonic Shooter (character)', 'Kairyu-Shin (character)',
  'Ebon Magician Curran (World Championship character)', 'Warrior Lady of the Wasteland (World Championship character)', 'Kabazauls (character)',
  "Gravekeeper's Commandant (character)", 'Dark Dust Spirit (character)', 'Maiden of the Aqua (World Championship character)',
  'Abyss Soldier (character)', 'Sea Serpent Warrior of Darkness (character)', 'Great Angus (character)', 'Fox Fire (World Championship character)',
  'Luster Dragon (character)', 'Stronghold the Moving Fortress (character)', 'Volcanic Slicer (character)', 'Blazewing Butterfly (character)',
  'Spirit of the Six Samurai (character)', 'Absorbing Kid from the Sky (character)', 'Thunder Nyan Nyan (character)',
  'Freya, Spirit of Victory (character)', 'Royal Knight (character)', 'Guardian Angel Joan (character)', 'Marshmallon (World Championship character)',
  'Dancing Fairy (World Championship character)', 'Mokey Mokey (character)', 'Senju of the Thousand Hands (character)',
  'Evil Hero Malicious Edge (character)', 'Destiny Hero - Plasma (character)', 'Elemental Hero Neos Alius (character)',
  'Cyber End Dragon (character)', 'Green Gadget (character)', 'Horus the Black Flame Dragon LV8 (character)'])
  SRC[norm(t.replace(/\s*\(.*\)$/, ''))] = [t, 'pd'];

async function get(url, as = 'json') {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (r?.status === 404) return null;
    if (r?.ok) {
      if (as !== 'json') return Buffer.from(await r.arrayBuffer());
      const t = await r.text();
      if (t.startsWith('{')) return JSON.parse(t);
    }
    // Yugipedia a volte risponde con un controllo anti-bot: aspetto e riprovo
    await sleep(15000 * (i + 1));
  }
  throw new Error('nessuna risposta da ' + new URL(url).host);
}

// 1) testi delle pagine, 50 per richiesta
const titles = [...new Set(Object.values(SRC).map(s => s[0]).filter(Boolean))];
const text = {};
for (let i = 0; i < titles.length; i += 50) {
  const d = await get('https://yugipedia.com/api.php?' + new URLSearchParams({ action: 'query', format: 'json', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + 50).join('|') }));
  const back = {};
  for (const r of [...(d.query.normalized || []), ...(d.query.redirects || [])]) back[r.to] = r.from;
  for (const p of Object.values(d.query.pages)) {
    let t = p.title; for (let k = 0; k < 3 && back[t]; k++) t = back[t];
    if (p.revisions) text[t] = p.revisions[0].slots.main['*'];
  }
  await sleep(2000);
}

function setLists(wt) {
  return wt.split('{{Video game set list').slice(1).map(block => {
    const body = block.split(/\n\}\}/)[0];
    return body.slice(body.indexOf('cards')).split('\n').slice(1).map(l => l.trim())
      .filter(l => l && !l.startsWith('|') && !l.startsWith('}}'))
      // una riga senza rarità ha la stessa rarità della riga sopra
      .map(function (l) { const [n, r] = l.split('//')[0].split(';').map(s => s.trim()); this.prev = RAR[(r || '').toLowerCase()] || this.prev || ''; return [n.replace(/\s*\(World Championship 2008\)*\s*$/i, ''), this.prev] }, {});
  });
}
function bullets(wt, marker) {
  const lines = wt.slice(wt.indexOf(marker)).split('\n').slice(1);
  const out = [];
  for (const l of lines) {
    if (!l.trim()) { if (out.length) break; else continue }
    const m = l.match(/^\*\s*"?\[\[([^|\]]+?)(?:\s*\(World Championship 2008\))?(?:\|[^\]]*)?\]\]"?\s*(?:-\s*(.+))?$/);
    if (!m) { if (out.length) break; else continue }
    out.push([m[1].trim(), '', (m[2] || '').trim()]);
  }
  return out;
}

const lists = {};
for (const [id, [page, how]] of Object.entries(SRC)) {
  let cards = [];
  if (how?.cards) cards = how.cards;
  else if (!text[page]) console.log(`✗ ${id}: pagina "${page}" non trovata`);
  else if (how === 'pd') {
    const sec = text[page].match(/==\s*Post-Duel Rewards\s*==([\s\S]*?)(\n==[^=]|$)/);
    cards = sec ? (setLists(sec[1])[0] || []) : [];
  } else if (typeof how === 'number') cards = setLists(text[page])[how] || [];
  else if (how?.bullets) cards = bullets(text[page], how.bullets);
  lists[id] = cards;
  console.log(`${id}: ${cards.length} carte`);
}

// 2) abbinamento con YGOPRODeck (database in cache per un giorno, condiviso con fetch-packs.mjs)
mkdirSync(CACHE, { recursive: true });
const dbFile = path.join(CACHE, 'ygoprodeck.json');
let db;
if (existsSync(dbFile) && Date.now() - statSync(dbFile).mtimeMs < 864e5) db = JSON.parse(readFileSync(dbFile, 'utf8'));
else {
  const d = await get('https://db.ygoprodeck.com/api/v7/cardinfo.php');
  db = d.data.map(c => ({ n: c.name, id: c.card_images?.[0]?.id || c.id }));
  writeFileSync(dbFile, JSON.stringify(db));
}
const BY = new Map(db.map(c => [norm(c.n), c]));
const all = [...new Set(Object.values(lists).flat().map(c => c[0]))];
const resolve = new Map(all.filter(n => BY.has(norm(n))).map(n => [n, n]));
const todo = all.filter(n => !resolve.has(n));
for (let i = 0; i < todo.length; i += 50) {
  const chunk = todo.slice(i, i + 50);
  const d = await get('https://yugipedia.com/api.php?' + new URLSearchParams({ action: 'query', format: 'json', redirects: '1', titles: chunk.join('|') }));
  const map = new Map([...(d?.query?.normalized || []), ...(d?.query?.redirects || [])].map(r => [r.from, r.to]));
  for (const n of chunk) {
    let t = n; for (let k = 0; k < 3 && map.has(t); k++) t = map.get(t);
    t = t.replace(/\s*\([^)]*\)\s*$/, '');
    if (BY.has(norm(t))) resolve.set(n, t);
  }
  await sleep(2000);
}

// 3) immagini mancanti (WebP se c'è ImageMagick)
mkdirSync(CARDS, { recursive: true });
const have = () => Object.fromEntries(readdirSync(CARDS).map(f => [f.replace(/\.[^.]+$/, ''), f.slice(f.lastIndexOf('.') + 1)]));
let files = have(), dl = 0;
for (const n of all) {
  const real = resolve.get(n);
  if (!real || files[norm(real)]) continue;
  const c = BY.get(norm(real));
  const buf = await get(`https://images.ygoprodeck.com/images/cards_small/${c.id}.jpg`, 'buf');
  if (!buf) continue;
  const jpg = path.join(CARDS, norm(real) + '.jpg');
  writeFileSync(jpg, buf); dl++;
  try { execFileSync('convert', [jpg, '-quality', '80', jpg.replace(/\.jpg$/, '.webp')]); unlinkSync(jpg) } catch { /* resta jpg */ }
  await sleep(70);
}
files = have();

// 4) img/rewards.js: [nome, rarità UR/SR/R/C, nota (es. prezzo), estensione se non webp | 0 se senza immagine]
const out = {};
for (const [id, cards] of Object.entries(lists)) out[id] = cards.map(([n, r, x]) => {
  const name = resolve.has(n) ? BY.get(norm(resolve.get(n))).n : n;
  const ext = files[norm(name)];
  const row = [name, r || '', x || ''];
  if (!resolve.has(n) || !ext) row.push(0); else if (ext !== 'webp') row.push(ext);
  return row;
});
writeFileSync(path.join(ROOT, 'img/rewards.js'),
  '// Generato da tools/fetch-rewards.mjs: carte vinte in Duel World [nome, rarità, nota, (estensione se non webp | 0 se senza immagine)]\n' +
  'window.WC08_REW=' + JSON.stringify(out).replace(/\],"/g, '],\n"') + ';\n');
const miss = all.filter(n => !resolve.has(n));
console.log(`\nCarte diverse: ${all.length}, immagini nuove: ${dl}`);
if (miss.length) console.log('Senza abbinamento su YGOPRODeck:\n  ' + miss.join('\n  '));
