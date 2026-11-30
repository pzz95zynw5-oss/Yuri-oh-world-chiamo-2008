// Scarica da Dragon Quest Wiki il bestiario di DQ IV (statistiche, magie, oggetti lasciati, luoghi, resistenze,
// nome italiano e illustrazione di ogni mostro) e scrive dq4/bestiary.js. Immagini in dq4/img/mon/.
// Uso: node dq4/tools/fetch-bestiary.mjs [--force]
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const API = 'https://dragon-quest.org/w/api.php';
const UA = 'DQ4-fan-guide-builder/1.0';
const FORCE = process.argv.includes('--force');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

async function get(params, as = 'json') {
  const url = typeof params === 'string' ? params : API + '?' + new URLSearchParams({ format: 'json', ...params });
  for (let i = 0; i < 6; i++) {
    try {
      const buf = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', '-A', UA, url], { maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
      if (as === 'buf') return buf;
      const t = buf.toString('utf8'); if (t.startsWith('{')) return JSON.parse(t);
    } catch (e) { if (/ 404/.test(String(e.stderr || ''))) return null }
    await sleep(3000 * (i + 1));
  }
  throw new Error('nessuna risposta: ' + url.slice(0, 120));
}
async function category(cat) {
  const out = []; let cont = {};
  do {
    const d = await get({ action: 'query', list: 'categorymembers', cmtitle: 'Category:' + cat, cmlimit: '500', cmnamespace: '0', ...cont });
    out.push(...d.query.categorymembers.map(m => m.title)); cont = d.continue || null; await sleep(800);
  } while (cont);
  return out;
}
async function pages(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 40) {
    const d = await get({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + 40).join('|') });
    for (const p of Object.values(d.query.pages)) out[p.title] = p.revisions ? p.revisions[0].slots.main['*'] : null;
    await sleep(1200);
  }
  return out;
}
const clean = s => (s || '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\{\{fraction\|(\d+)\|(\d+)\}\}/g, '$1/$2')
  .replace(/\{\{DQ4 (Chapters? [^}]*)\}\}/g, '$1').replace(/\{\{(?:HP|MP|Gold)\}\}/g, m => m.slice(2, -2)).replace(/\{\{[^{}|]*\|([^{}]*)\}\}/g, '$1').replace(/\{\{([^{}|]*)\}\}/g, '$1')
  .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/\s+/g, ' ').trim();
const list = s => (s || '').split(/<br\s*\/?>|,\s*(?![^()]*\))/i).map(clean).filter(x => x && !/^(none|n\/a|-|–)$/i.test(x));
const num = s => { const m = (s || '').replace(/,/g, '').match(/\d+/); return m ? +m[0] : null };
const itName = w => { const m = (w || '').match(/\{\{OtherLanguages([\s\S]*?)\n\}\}/); const it = m && m[1].match(/\|it=([^|\n]*)/); const v = it && it[1].replace(/\{\{[^}]*\}\}|\[\[|\]\]|''+/g, '').trim(); return v || undefined };
const infoImg = w => ((w || '').match(/\|\s*image\s*=\s*\[\[(?:Image|File):([^|\]]+)/i) || [])[1]?.trim();
// capitoli dei luoghi, presi dai passi della guida: servono quando il wiki non indica il capitolo
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(readFileSync(path.join(ROOT, 'data.js'), 'utf8'), ctx);
const PLACE_CH = {};
for (const c of ctx.window.DQ4.chapters) for (const st of c.steps) if (st.w && /^c\d$/.test(c.id)) (PLACE_CH[st.w] ||= new Set()).add(c.id.slice(1));
const RES = ['frizz', 'sizz', 'bang', 'crack', 'woosh', 'zap', 'snooze', 'fizzle', 'fuddle', 'sap', 'dazzle', 'whack', 'kamikazee', 'poof', 'drain-magic'];

const titles = [...new Set([...(await category('Dragon Quest IV enemies')), ...(await category('Dragon Quest IV bosses'))])];
const bossSet = new Set(await category('Dragon Quest IV bosses'));
console.log('pagine:', titles.length);
const text = await pages(titles);
const mons = [];
for (const t of titles) {
  const w = text[t]; if (!w) continue;
  const blocks = [...w.matchAll(/\{\{DQ4Enemy([\s\S]*?)\n\}\}/g)].map(m => m[1]);
  blocks.forEach((b, k) => {
    const f = {}; for (const m of b.matchAll(/\n\|[ \t]*([\w-]+)[ \t]*=[ \t]*([^\n]*)/g)) f[m[1]] = m[2]; // un campo vuoto non deve prendere la riga dopo
    const name = clean(f.name) || t;
    const drop = clean(f.item); const dm = drop.match(/^(.+?)\s*\(?(\d+\s*\/\s*\d+|\d+%)\)?\s*$/);
    const locs = (f.locations || '').split(/<br\s*\/?>/i).map(clean).filter(Boolean);
    const loc = locs.join(' · ');
    const chs = new Set();
    for (const l of locs) {
      const m = l.match(/Chapters? ([\d ,&and\-]+)/i);
      if (m) { for (const r of m[1].matchAll(/(\d)\s*-\s*(\d)|(\d)/g)) { if (r[3]) chs.add(r[3]); else for (let x = +r[1]; x <= +r[2]; x++) chs.add(String(x)) } continue }
      const place = l.replace(/\s*\(.*$/, '').replace(/\s+(east |west |north |south )?(entrance )?region$/i, '').trim();
      for (const c of PLACE_CH[place] || []) chs.add(c);
    }
    const res = {}; for (const r of RES) { const v = num(f[r + '-resist']); if (v != null) res[r] = v }
    mons.push({ id: norm(name) + (blocks.length > 1 && k ? '-' + k : ''), n: name, page: t, num: num(f.bestiaryNumber), it: k ? undefined : itName(w),
      hp: num(f.hp), mp: num(f.mp), atk: num(f.attack), def: num(f.defense), agi: num(f.agility), exp: num(f.exp), gold: num(f.gold),
      sp: list(f.spells), sk: list(f.skills), drop: dm ? [dm[1].trim(), dm[2]] : (drop && !/^none$/i.test(drop) ? [drop, ''] : null),
      loc, ch: [...chs].sort(), res, boss: bossSet.has(t) ? 1 : 0, f: infoImg(w) });
  });
}
// immagini
const files = [...new Set(mons.map(m => m.f).filter(f => f && !/no.?image/i.test(f)))];
const urls = {};
for (let i = 0; i < files.length; i += 40) {
  const d = await get({ action: 'query', prop: 'imageinfo', iiprop: 'url', titles: files.slice(i, i + 40).map(f => 'File:' + f).join('|') });
  const back = {}; for (const r of d.query.normalized || []) back[r.to] = r.from.replace(/^File:/, '');
  for (const p of Object.values(d.query.pages)) { const u = p.imageinfo?.[0]?.url; if (u) urls[back[p.title] || p.title.replace(/^File:/, '')] = u }
  await sleep(1200);
}
mkdirSync(path.join(ROOT, 'img/mon'), { recursive: true });
let ni = 0;
for (const m of mons) {
  if (m.f && urls[m.f]) {
    const out = path.join(ROOT, 'img/mon', norm(m.page) + '.webp');
    if (!existsSync(out) || FORCE) {
      const buf = await get(urls[m.f], 'buf');
      if (buf) { const raw = out + '.src'; writeFileSync(raw, buf); try { execFileSync('convert', [raw + '[0]', '-trim', '+repage', '-resize', '260x260>', '-quality', '86', out]) } catch { } if (existsSync(raw)) unlinkSync(raw); await sleep(100) }
    }
    if (existsSync(out)) { m.src = path.relative(ROOT, out); ni++ }
  }
  delete m.f;
}
mons.sort((a, b) => (a.num ?? 999) - (b.num ?? 999) || a.n.localeCompare(b.n));
writeFileSync(path.join(ROOT, 'bestiary.js'), '// Generato da dq4/tools/fetch-bestiary.mjs (dati e immagini da Dragon Quest Wiki)\nwindow.DQ4M=' + JSON.stringify(mons) + ';\n');
console.log(`mostri: ${mons.length}, con immagine: ${ni}, boss: ${mons.filter(m => m.boss).length}`);
