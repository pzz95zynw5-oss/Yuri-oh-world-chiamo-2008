// Scarica da Dragon Quest Wiki (dragon-quest.org) i dati di personaggi ed equipaggiamento di DQ IV
// e le immagini degli oggetti e dei personaggi; scrive dq4/gear.js e le immagini in dq4/img/.
// Uso: node dq4/tools/fetch-dq4.mjs [--force]
import { existsSync, mkdirSync, writeFileSync, unlinkSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const API = 'https://dragon-quest.org/w/api.php';
const UA = 'DQ4-fan-guide-builder/1.0';
const FORCE = process.argv.includes('--force');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const CHARS = { hero: 'Hero (Dragon Quest IV)', ragnar: 'Ragnar McRyan', alena: 'Alena', kiryl: 'Kiryl', borya: 'Borya',
  torneko: 'Torneko Taloon', meena: 'Meena Mahabala', maya: 'Maya Mahabala', psaro: 'Psaro (Character)', healie: 'Healie', hank: 'Hank Hoffman Jr.' };
const TYPES = { Weapon: 'arma', Weapons: 'arma', Helmet: 'elmo', Helmets: 'elmo', Armor: 'armatura', Armour: 'armatura', Shield: 'scudo', Shields: 'scudo', Accessory: 'accessorio', Accessories: 'accessorio' };

// curl invece di fetch: dietro alcuni proxy le connessioni lunghe di Node si interrompono
async function get(params, as = 'json') {
  const url = typeof params === 'string' ? params : API + '?' + new URLSearchParams({ format: 'json', ...params });
  for (let i = 0; i < 6; i++) {
    try {
      const buf = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', '-A', UA, url], { maxBuffer: 64 << 20 });
      if (as === 'buf') return buf;
      const t = buf.toString('utf8'); if (t.startsWith('{')) return JSON.parse(t);
    } catch (e) { if (/ 404/.test(String(e.stderr || ''))) return null }
    await sleep(3000 * (i + 1));
  }
  throw new Error('nessuna risposta: ' + url.slice(0, 120));
}
async function pages(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 40) {
    const d = await get({ action: 'query', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + 40).join('|') });
    const back = {};
    for (const r of [...(d.query.normalized || []), ...(d.query.redirects || [])]) back[r.to] = r.from;
    for (const p of Object.values(d.query.pages)) {
      let t = p.title; const seen = new Set(); while (back[t] && !seen.has(t)) { seen.add(t); t = back[t] }
      out[t] = p.revisions ? p.revisions[0].slots.main['*'] : null;
    }
    await sleep(1500);
  }
  return out;
}
// stesso oggetto scritto all'americana e all'inglese: uso sempre la grafia inglese del gioco
const canon = s => s.trim().replace(/^.*#/, '').replace(/\barmor\b/g, 'armour').replace(/^Battle axe$/, 'Battle-axe');
const clean = s => (s || '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\{\{(?:HP|MP|Gold|Attack|Defence|Defense|Agility|Luck|Wisdom|Strength)\}\}/g, m => m.slice(2, -2))
  .replace(/\{\{[^{}|]*\|([^{}]*)\}\}/g, '$1').replace(/\{\{([^{}|]*)\}\}/g, '$1').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/\s+/g, ' ').trim();

// ---- 1) personaggi ----
const ctext = await pages(Object.values(CHARS));
const chars = {}, itemNames = new Set();
for (const [id, title] of Object.entries(CHARS)) {
  const w = ctext[title]; if (!w) { console.log('✗ pagina personaggio', title); continue }
  const img = (w.match(/\|\s*Image\s*=\s*\[\[(?:Image|File):([^|\]]+)/i) || [])[1];
  const s = w.indexOf('{{DQ4}}==='); const sec = s >= 0 ? w.slice(s, w.indexOf('\n==={{', s + 10) > 0 ? w.indexOf('\n==={{', s + 10) : undefined) : w;
  // tabella delle statistiche: la prima dopo il titolo "Stats" o "Base stats"
  const st = {}, bs = sec.search(/tats\s*====/), tb = bs >= 0 ? sec.indexOf('{|', bs) : -1;
  if (tb >= 0) for (const row of sec.slice(tb, sec.indexOf('|}', tb)).split('\n|-')) {
    const c = row.split(/\|\||\n\|/).map(x => clean(x)).filter(Boolean);
    if (c.length >= 2 && /^(Level|HP|MP|Strength|Agility|Resilience|Wisdom|Luck|Initial gear)/i.test(c[0])) st[c[0]] = c.slice(1).map(x => x.replace(/^colspan=\d+\|/, ''));
  }
  const eq = {}; const es = sec.indexOf('Equipment====');
  if (es >= 0) {
    const body = sec.slice(es, sec.indexOf('\n====', es + 14) > 0 ? sec.indexOf('\n====', es + 14) : undefined);
    let type = null;
    for (const line of body.split('\n')) {
      const h = line.match(/equipmentType=(\w+)/); if (h) type = TYPES[h[1]] || h[1];
      const m = line.match(/\|entry\|item=\[\[([^|\]]+)(?:\|[^\]]*)?\]\][^|]*\|statModifier=([^}]*)\}\}/);
      if (m && type) { const nm = canon(m[1]); (eq[type] ||= []).push([nm, clean(m[2]).replace(/\s*\+\s*/, ' +')]); itemNames.add(nm) }
    }
  }
  chars[id] = { img: img && img.trim(), st, eq };
  console.log(id, '| immagine:', img, '| stats:', Object.keys(st).length, '| equip:', Object.entries(eq).map(([k, v]) => k + ' ' + v.length).join(', '));
}

// il set zenithiano non è nell'elenco dell'Eroe sul wiki: lo aggiungo (valori presi dalle pagine degli oggetti)
const ZEN = { 'Zenithian Sword': 'arma', 'Zenithian Helm': 'elmo', 'Zenithian Armour': 'armatura', 'Zenithian Shield': 'scudo' };
for (const [n, t] of Object.entries(ZEN)) { itemNames.add(n); (chars.hero.eq[t] ||= []).push([n, '?']) }

// ---- 2) oggetti ----
const itext = await pages([...itemNames]);
const items = {};
for (const n of itemNames) {
  const w = itext[n]; const it = { };
  if (w) {
    if (/No.?image/i.test(w.match(/\|\s*image\s*=([^\n]*)/i)?.[1] || '')) { } else it.img = (w.match(/\|\s*image\s*=\s*\[\[(?:Image|File):([^|\]]+)/i) || [])[1]?.trim();
    const s = w.search(/===\s*\{\{(DQ4|Dragon Quest IV)\}\}\s*===/);
    const sec = s >= 0 ? w.slice(s, (w.slice(s + 10).search(/\n===\s*[^=]/) + s + 10) || undefined) : '';
    const desc = sec.match(/\|DQ4=([^\n]*)/); if (desc) it.en = clean(desc[1]);
    const text = clean(sec.replace(/\{\{Descriptions[\s\S]*?\n\}\}/, '').replace(/\{\|[\s\S]*?\|\}/g, ''));
    it.txt = text.slice(0, 600);
    const price = text.match(/(?:purchased|bought)[^.]*? for ([\d,]+)/i); if (price) it.buy = price[1];
    const cast = text.match(/casts? ([A-Z][\w' -]+?)(?: on| when|,|\.)/); if (cast) it.cast = cast[1].trim();
    if (/cursed/i.test(text)) it.curse = 1;
    const bon = text.match(/(Attack|Defen[cs]e) bonus of \+(\d+)/i) || text.match(/(Attack|Defen[cs]e)[^.]{0,20}?\+(\d+)/i) || text.match(/(defen[cs]e) by (\d+)/i);
    if (bon) it.bonus = (/att/i.test(bon[1]) ? 'Attack' : 'Defense') + ' +' + bon[2];
    if (n === 'Zenithian Sword') it.bonus = 'Attack +65 → +110';
  }
  items[n] = it;
}

// ---- 3) immagini ----
const files = [...new Set([...Object.values(items).map(i => i.img), ...Object.values(chars).map(c => c.img)].filter(Boolean))];
const urls = {};
for (let i = 0; i < files.length; i += 40) {
  const d = await get({ action: 'query', prop: 'imageinfo', iiprop: 'url', titles: files.slice(i, i + 40).map(f => 'File:' + f).join('|') });
  const back = {}; for (const r of d.query.normalized || []) back[r.to] = r.from.replace(/^File:/, '');
  for (const p of Object.values(d.query.pages)) { const u = p.imageinfo?.[0]?.url; if (u) urls[back[p.title] || p.title.replace(/^File:/, '')] = u }
  await sleep(1500);
}
async function save(file, dir, slug, size) {
  mkdirSync(dir, { recursive: true });
  const out = path.join(dir, slug + '.webp');
  if (existsSync(out) && !FORCE) return path.relative(ROOT, out);
  const u = urls[file]; if (!u) return null;
  const buf = await get(u, 'buf'); if (!buf) return null;
  const raw = path.join(dir, slug + '.src');
  writeFileSync(raw, buf);
  try { execFileSync('convert', [raw + '[0]', '-trim', '+repage', '-resize', size, '-quality', '88', out]) } catch { unlinkSync(raw); return null }
  unlinkSync(raw); await sleep(150);
  return path.relative(ROOT, out);
}
let n = 0;
// valori del set zenithiano nell'elenco dell'Eroe
for (const list of Object.values(chars.hero.eq)) for (const e of list) if (e[1] === '?') e[1] = items[e[0]]?.bonus || '';
for (const it of Object.values(items)) { delete it.txt; delete it.bonus }
for (const [name, it] of Object.entries(items)) { if (it.img) { it.src = await save(it.img, path.join(ROOT, 'img/item'), norm(name), '160x160>'); if (it.src) n++ } delete it.img }
for (const [id, c] of Object.entries(chars)) { if (c.img) c.src = await save(c.img, path.join(ROOT, 'img/pg'), id, '420x560>'); delete c.img }

writeFileSync(path.join(ROOT, 'gear.js'), '// Generato da dq4/tools/fetch-dq4.mjs (dati da Dragon Quest Wiki)\nwindow.DQ4G=' + JSON.stringify({ chars, items }) + ';\n');
console.log(`\nOggetti: ${Object.keys(items).length}, con immagine: ${n}`);
console.log('Senza immagine:', Object.entries(items).filter(([, i]) => !i.src).map(([k]) => k).join(', '));
