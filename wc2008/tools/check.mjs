// Controllo automatico della guida WC08 (smoke test + accessibilità).
// Uso dalla radice del repository:  node wc2008/tools/check.mjs
// Serve Playwright con Chromium; axe-core è facoltativo (se c'è, controlla anche contrasto e accessibilità).
// Avvia da solo un piccolo server locale e prova ogni vista su iPhone (chiaro e scuro) e su desktop.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
let AXE = null;
try { AXE = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* axe-core non installato */ }

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.css': 'text/css' };

/** Server statico minimo: serve la cartella del repository. */
const server = createServer(async (req, res) => {
  try {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    if (path.endsWith('/')) path += 'index.html';
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end();
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/wc2008/`;

const VIEWS = ['grace', 'sunlight', 'civilization', 'darkness', 'order', 'chaos', 'buste', 'carte', 'anime', 'free', 'mazzi'];
const CONFIGS = [
  ['iPhone chiaro', { ...devices['iPhone 13'], colorScheme: 'light' }],
  ['iPhone scuro', { ...devices['iPhone 13'], colorScheme: 'dark' }],
  ['desktop', { viewport: { width: 1280, height: 900 }, colorScheme: 'light' }],
];
const fails = [];
const fail = (where, msg) => { fails.push(`${where}: ${msg}`); console.log(`  ✗ ${msg}`); };

const browser = await chromium.launch();
try {
  for (const [name, opts] of CONFIGS) {
    console.log(`\n${name}`);
    const ctx = await browser.newContext({ ...opts, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    for (const v of VIEWS) {
      await page.goto('about:blank');
      await page.goto(BASE + '#' + v, { waitUntil: 'networkidle' });
      const m = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        h1: document.querySelector('#app h1')?.textContent || '',
        squeezed: [...document.querySelectorAll('#app .tile')].filter(t => { const w = t.getBoundingClientRect().width; return w > 0 && w < 40; }).length,
      }));
      let line = `  ${v.padEnd(13)} ${m.h1}`;
      if (!m.h1) fail(`${name} ${v}`, 'la vista non ha un titolo');
      if (m.overflow > 1) fail(`${name} ${v}`, `scorrimento orizzontale di ${m.overflow}px`);
      if (m.squeezed) fail(`${name} ${v}`, `${m.squeezed} carte schiacciate (meno di 40px)`);
      if (AXE) {
        await page.addScriptTag({ content: AXE });
        const r = await page.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'], rules: { 'skip-link': { enabled: false } } })).violations
          .filter(x => x.impact === 'serious' || x.impact === 'critical').map(x => `${x.id} (${x.nodes.length})`));
        if (r.length) fail(`${name} ${v}`, 'accessibilità: ' + r.join(', '));
        else line += '  · axe ok';
      }
      console.log(line);
    }

    // Interazioni principali
    await page.goto(BASE + '#buste', { waitUntil: 'networkidle' });
    await page.locator('.pk .tile').first().click();
    if (!(await page.locator('#sheet:not([hidden]) .pcg .tile').count())) fail(name, 'la busta non mostra le sue carte');
    // scheda della carta: cornice con i dati, dove trovarla, mazzi che la usano
    await page.locator('#sh .pcg .tile').nth(2).click();
    if (!(await page.locator('#sh .cf .cfn h3').count())) fail(name, 'la scheda della carta non ha la cornice');
    if (!(await page.locator('#sh .cf .pwd code').count())) fail(name, 'la scheda della carta non mostra la password');
    if (!(await page.locator('#sh .lt[data-p]').count())) fail(name, 'la scheda della carta non mostra le buste');
    // testo italiano della carta (scaricato quando apri la scheda)
    try { await page.locator('#sh .cfx p:not(.hint)').waitFor({ timeout: 5000 }) } catch { fail(name, 'la scheda della carta non mostra il testo in italiano') }
    await page.locator('#sh .lt[data-p]').first().click();
    if (!(await page.locator('#sh .bk').count())) fail(name, 'dalla busta non si torna alla carta');
    await page.locator('#sh .bk').click();
    const deckLink = page.locator('#sh .lt[data-deck]').first();
    if (await deckLink.count()) {
      await deckLink.click();
      if ((await page.locator('#sh .dkg .tile').count()) < 10) fail(name, 'dalla carta non si apre il mazzo');
    }
    await page.keyboard.press('Escape');

    await page.goto(BASE + '#mazzi', { waitUntil: 'networkidle' });
    await page.locator('.sdb').first().click();
    if ((await page.locator('#sheet:not([hidden]) .dkg .tile').count()) < 10) fail(name, 'lo Structure Deck non mostra le carte');
    await page.locator('#sheet .dkg .tile').first().click();
    if (!(await page.locator('#sheet .bk').count())) fail(name, 'dalla carta non si torna al mazzo');
    await page.keyboard.press('Escape');
    await page.fill('#dkq', 'jinzo');
    await page.waitForFunction(() => document.querySelectorAll('#dk-box .dkr').length > 0);
    // una carta si trova anche col nome italiano
    await page.fill('#dkq', 'forza riflessa');
    try { await page.waitForFunction(() => document.querySelectorAll('#dk-box .dkr').length > 0, null, { timeout: 3000 }) } catch { fail(name, 'nei mazzi la ricerca col nome italiano non trova nulla') }

    await page.goto(BASE + '#free', { waitUntil: 'networkidle' });
    const row = page.locator('.op').first();
    await row.locator('.vb[data-d="1"]').click();
    if ((await page.locator('.op').first().locator('output').textContent()).trim().startsWith('0')) fail(name, 'il contatore delle vittorie non sale');
    await page.locator('.op').first().locator('.vb[data-d="-1"]').click();

    await page.goto(BASE + '#carte', { waitUntil: 'networkidle' });
    await page.locator('.mlist a[data-jump]').click();
    await page.waitForFunction(() => location.hash === '#free' && document.getElementById('fd-look'));

    await page.goto(BASE + '#grace', { waitUntil: 'networkidle' });
    await page.click('#sbtn');
    await page.fill('#q', 'kaiba');
    await page.waitForSelector('#app h2');
    // la stessa carta col nome inglese e con quello italiano (anche senza accenti e con l'apostrofo curvo)
    for (const q of ['blue-eyes white', 'drago bianco occhi', 'pinguino dell’incubo', 'nightmare penguin']) {
      await page.fill('#q', q);
      try { await page.locator('#app .sr .tile').first().waitFor({ timeout: 3000 }) } catch { fail(name, `la ricerca “${q}” non trova la carta`) }
    }

    if (errors.length) fail(name, 'errori JavaScript: ' + [...new Set(errors)].join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.log(fails.length ? `\n${fails.length} problemi trovati.` : '\nTutto ok.');
if (!AXE) console.log('(axe-core non trovato: contrasto e accessibilità non controllati. Installa con: npm i axe-core)');
process.exitCode = fails.length ? 1 : 0;
