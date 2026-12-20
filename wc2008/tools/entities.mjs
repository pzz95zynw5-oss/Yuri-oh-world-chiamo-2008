// Legge index.html ed estrae l'elenco di tutte le voci (carte, buste, personaggi)
// esattamente come le registra la guida, con la stessa chiave usata da imgSrc().
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export function loadEntities(htmlPath) {
  const html = readFileSync(htmlPath, 'utf8');
  const start = html.indexOf('const W=[');
  const end = html.indexOf('const MONS=');
  if (start < 0 || end < 0) throw new Error('Struttura di index.html non riconosciuta');
  const code = html.slice(start, end) + '\n;globalThis.__ENT=ENT;';
  const ctx = { globalThis: {}, window: {} };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.__ENT; // { 'c:darkhole': {n:'Dark Hole', k:'c', w:[...]}, ... }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ent = loadEntities(process.argv[2] || 'index.html');
  const by = {};
  for (const [k, e] of Object.entries(ent)) (by[e.k] ||= []).push(e.n);
  for (const [k, list] of Object.entries(by)) console.log(k, list.length, '\n  ' + list.join(' | '));
}
