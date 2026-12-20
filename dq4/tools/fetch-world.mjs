// Scarica da Dragon Quest Wiki i dati dei luoghi usati nella guida (negozi, mostri per capitolo, nome italiano),
// le immagini di oggetti, mostri e boss, e scrive dq4/world.js. Le immagini vanno in dq4/img/.
// Uso: node dq4/tools/fetch-world.mjs [--force]
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const API = 'https://dragon-quest.org/w/api.php';
const UA = 'DQ4-fan-guide-builder/1.0';
const FORCE = process.argv.includes('--force');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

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
  titles = [...new Set(titles)];
  for (let i = 0; i < titles.length; i += 40) {
    const d = await get({ action: 'query', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + 40).join('|') });
    const back = {};
    for (const r of [...(d.query.normalized || []), ...(d.query.redirects || [])]) (back[r.to] ||= []).push(r.from);
    for (const p of Object.values(d.query.pages)) {
      const txt = p.revisions ? p.revisions[0].slots.main['*'] : null;
      const names = [p.title]; for (let k = 0; k < names.length; k++) for (const f of back[names[k]] || []) names.push(f);
      for (const n of names) out[n] = txt;
    }
    await sleep(1200);
  }
  return out;
}
const link = s => (s.match(/\[\[([^|\]#]+)/) || [])[1]?.trim();
const itName = w => { const m = (w || '').match(/\{\{OtherLanguages([\s\S]*?)\n\}\}/); const it = m && m[1].match(/\|it=([^|\n]*)/); const v = it && it[1].replace(/\{\{[^}]*\}\}|\[\[|\]\]|''+/g, '').trim(); return v || undefined };
const infoImg = w => ((w || '').match(/\|\s*image\s*=\s*\[\[(?:Image|File):([^|\]]+)/i) || [])[1]?.trim();
const canon = s => s.trim().replace(/^.*#/, '').replace(/\barmor\b/g, 'armour').replace(/^Battle axe$/, 'Battle-axe');
// "Chapter 2", "Chapters 5 & 6", "Chapter 5-6 only" → elenco dei capitoli
const chOf = s => { const m = s.match(/Chapters? ([\d ,&and\-–]+)/i); if (!m) return null;
  const out = new Set(); for (const r of m[1].matchAll(/(\d)\s*[-–]\s*(\d)|(\d)/g)) { if (r[3]) out.add(r[3]); else for (let k = +r[1]; k <= +r[2]; k++) out.add(String(k)) } return [...out] };

// ---- dati della guida ----
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(readFileSync(path.join(ROOT, 'data.js'), 'utf8'), ctx);
const G = ctx.window.DQ4;
const placeNames = [...new Set(G.chapters.flatMap(c => c.steps.map(s => s.w)).filter(Boolean))];
const bossNames = [...new Set(G.chapters.flatMap(c => c.steps.map(s => s.boss?.img)).filter(Boolean))];
const tesNames = [...new Set(G.chapters.flatMap(c => c.steps.flatMap(s => (s.tes || []).map(t => Array.isArray(t) ? t[0] : t))))].filter(n => !/^\d+ gold/.test(n));

// ---- 1) luoghi ----
const ptext = await pages(placeNames);
const places = {}, shopItems = new Set(), monNames = new Set();
for (const n of placeNames) {
  const w = ptext[n]; if (!w) { console.log('✗ luogo', n); continue }
  const P = { it: itName(w), shops: [], mon: {} };
  // negozi
  let ctxt = '', cur = null;
  for (const line of w.split('\n')) {
    const h = line.match(/^(=+)\s*(.*?)\s*\1\s*$/); if (h) { ctxt = h[2]; continue }
    const st = line.match(/\{\{(Item|Weapon|Armou?r)Shop\/Start([^}]*)\}\}/i);
    if (st) { const title = (st[2].match(/title=([^|}]*)/) || [])[1] || ''; const sub = (st[2].match(/subtitle=([^|}]*)/) || [])[1] || '';
      cur = { t: /weapon/i.test(st[1]) ? 'arma' : /arm/i.test(st[1]) ? 'armatura' : 'oggetti', when: (ctxt + ' ' + title + ' ' + sub).replace(/\{\{DQ4 (Chapters?[^}]*)\}\}/g, '$1').trim(), title: title.trim(), items: [] }; continue }
    const it = line.match(/\{\{(?:Item|Weapon|Armou?r)Shop\/Item\|([^}]*(?:\{\{[^}]*\}\}[^}]*)*)\}\}/i);
    if (it && cur) { const f = Object.fromEntries([...it[1].matchAll(/(\w+)=([^|]*)/g)].map(m => [m[1], m[2].trim()])); if (f.name) cur.items.push([canon(f.name), (f.price || '').replace(/\D/g, ''), /^(Attack|Defen[cs]e|Strength|Agility|Luck|Wisdom)\s*\+\d+/.test(f.attributes || '') ? f.attributes.match(/^\w+\s*\+\d+/)[0] : '']); continue }
    const en = line.match(/\{\{(?:Item|Weapon|Armou?r)Shop\/End(?:\|note=([^\n]*))?/i);
    if (en && cur) {
      // via gli oggetti che la nota dice solo della versione NES
      const nesOnly = new Set();
      for (const sentence of (en[1] || '').split(/<br\s*\/?>|\. /)) if (/NES/.test(sentence) && !/(PSX|DS|remake)/i.test(sentence)) for (const m of sentence.matchAll(/\[\[([^|\]]+)/g)) nesOnly.add(canon(m[1]));
      cur.items = cur.items.filter(i => !nesOnly.has(i[0]) && !/Boomerang|Thorn whip/i.test(i[0]));
      const all = cur.when + ' ' + (en[1] || '');
      let ch = chOf(all);
      if (!ch && /magic key|ultimate key|secret/i.test(all)) ch = ['5', '6'];
      if (!ch && /tournament/i.test(all)) ch = ['2'];
      cur.ch = ch;
      cur.lab = /secret/i.test(all) ? 'Negozio segreto (serve la Magic Key)' : /tournament/i.test(all) ? 'Negozio del torneo' : /magic key/i.test(all) ? 'Serve la Magic Key' : /ultimate key/i.test(all) ? 'Serve la Ultimate Key' : '';
      delete cur.when; delete cur.title; if (!cur.lab) delete cur.lab;
      if (cur.items.length) { P.shops.push(cur); cur.items.forEach(i => shopItems.add(i[0])) }
      cur = null;
    }
  }
  // mostri: sezioni "Monsters" (dentro) e "Nearby" (nei dintorni), divise per capitolo
  let sec = null, ch = null;
  for (const line of w.split('\n')) {
    const h = line.match(/^(=+)\s*(.*?)\s*\1\s*$/);
    if (h) {
      if (/monsters|mfamilies|\{\{monster\}\}s/i.test(h[2]) && !/^\(|chapter/i.test(h[2])) { sec = /nearby/i.test(h[2]) ? 'near' : 'in'; ch = null }
      else if (sec && /chapter/i.test(h[2])) ch = chOf(h[2].replace(/\{\{DQ4 (Chapters?[^}]*)\}\}/, '$1'));
      else if (!/entrance|floor|outside|inside|area|level|above|beneath|tower|basement|before|after|stage/i.test(h[2])) sec = null; // finita la sezione dei mostri
      continue;
    }
    if (sec && /^\*/.test(line)) {
      const m = link(line); if (!m) continue;
      const note = (line.match(/\)\s*$/) ? line.match(/\(([^()]*(?:\([^)]*\))?[^()]*)\)\s*$/)?.[1] : '') || '';
      const chs = ch || chOf(note.replace(/\{\{DQ4 (Chapters?[^}]*)\}\}/g, '$1')) || ['*'];
      for (const c of chs) (P.mon[sec] ||= {}, P.mon[sec][c] ||= []).includes(m) || P.mon[sec][c].push(m);
      monNames.add(m);
    }
  }
  places[n] = P;
}
console.log('luoghi:', Object.keys(places).length, '| oggetti nei negozi:', shopItems.size, '| mostri:', monNames.size);

// ---- 2) pagine di oggetti, mostri, boss, personaggi ----
const CH = { hero: 'Hero (Dragon Quest IV)', ragnar: 'Ragnar McRyan', alena: 'Alena', kiryl: 'Kiryl', borya: 'Borya', torneko: 'Torneko Taloon', meena: 'Meena Mahabala', maya: 'Maya Mahabala', psaro: 'Psaro (Character)', healie: 'Healie', hank: 'Hank Hoffman Jr.' };
// anche gli oggetti lasciati dai mostri (bestiary.js) e i premi
const extra = [...(G.prizes || []).map(x => x[0]), ...Object.keys(G.itemInfo || {})];
if (existsSync(path.join(ROOT, 'bestiary.js'))) { const bx = { window: {} }; vm.createContext(bx); vm.runInContext(readFileSync(path.join(ROOT, 'bestiary.js'), 'utf8'), bx); for (const m of bx.window.DQ4M) if (m.drop) extra.push(m.drop[0]) }
const itemNames = [...new Set([...shopItems, ...tesNames.map(canon), ...extra.map(canon)])];
const all = await pages([...itemNames, ...monNames, ...bossNames, ...Object.values(CH)]);
const items = {}, mons = {}, bosses = {}, chars = {};
for (const n of itemNames) items[n] = { it: itName(all[n]), f: infoImg(all[n]) };
// tengo solo le pagine che sono davvero mostri
for (const n of [...monNames]) if (!/Monster Infobox|DQ4Enemy/.test(all[n] || '')) monNames.delete(n);
for (const p of Object.values(places)) for (const sec of Object.values(p.mon)) for (const c of Object.keys(sec)) sec[c] = sec[c].filter(m => monNames.has(m));
for (const n of monNames) mons[n] = { it: itName(all[n]), f: infoImg(all[n]) };
for (const n of bossNames) bosses[n] = { it: itName(all[n]), f: infoImg(all[n]) };
for (const [id, t] of Object.entries(CH)) chars[id] = itName(all[t]);

// ---- 3) immagini ----
const files = [...new Set([...Object.values(items), ...Object.values(mons), ...Object.values(bosses)].map(x => x.f).filter(f => f && !/no.?image/i.test(f)))];
const urls = {};
for (let i = 0; i < files.length; i += 40) {
  const d = await get({ action: 'query', prop: 'imageinfo', iiprop: 'url', titles: files.slice(i, i + 40).map(f => 'File:' + f).join('|') });
  const back = {}; for (const r of d.query.normalized || []) back[r.to] = r.from.replace(/^File:/, '');
  for (const p of Object.values(d.query.pages)) { const u = p.imageinfo?.[0]?.url; if (u) urls[back[p.title] || p.title.replace(/^File:/, '')] = u }
  await sleep(1200);
}
async function save(file, dir, name, size) {
  if (!file || !urls[file]) return undefined;
  mkdirSync(path.join(ROOT, dir), { recursive: true });
  const out = path.join(ROOT, dir, norm(name) + '.webp');
  if (!existsSync(out) || FORCE) {
    const buf = await get(urls[file], 'buf'); if (!buf) return undefined;
    const raw = out + '.src'; writeFileSync(raw, buf);
    try { execFileSync('convert', [raw + '[0]', '-trim', '+repage', '-resize', size, '-quality', '88', out]) } catch { unlinkSync(raw); return undefined }
    unlinkSync(raw); await sleep(120);
  }
  return path.relative(ROOT, out);
}
let ni = 0, nm = 0;
for (const [n, x] of Object.entries(items)) { x.src = await save(x.f, 'img/item', n, '160x160>'); if (x.src) ni++; delete x.f }
for (const [n, x] of Object.entries(mons)) { x.src = await save(x.f, 'img/mon', n, '180x180>'); if (x.src) nm++; delete x.f }
for (const [n, x] of Object.entries(bosses)) { x.src = await save(x.f, 'img/boss', n, '420x420>'); delete x.f }

writeFileSync(path.join(ROOT, 'world.js'), '// Generato da dq4/tools/fetch-world.mjs (dati e immagini da Dragon Quest Wiki)\nwindow.DQ4W=' + JSON.stringify({ places, items, mons, bosses, chars }) + ';\n');
console.log(`oggetti ${itemNames.length} (immagini ${ni}) · mostri ${monNames.size} (immagini ${nm}) · boss ${bossNames.length}`);
console.log('luoghi senza nome italiano:', Object.entries(places).filter(([, p]) => !p.it).map(([k]) => k).join(', '));
