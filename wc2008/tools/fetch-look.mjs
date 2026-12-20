// Scarica da Yugipedia le schermate del gioco con i Duel Disk e i vestiti del tuo duellante
// e le salva in img/look/ come WebP (256x192, come sul DS).
// Uso:  node tools/fetch-look.mjs            (scarica solo quelle che mancano)
//       node tools/fetch-look.mjs --force    (riscarica tutto)
// Le condizioni in italiano stanno in index.html (const LOOK); qui c'è solo id → file di Yugipedia.
//   'id-m' / 'id-f' = versione per ragazzo / ragazza dello stesso oggetto
//   'id'           = oggetto che esiste per un solo sesso
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'img/look');
const FORCE = process.argv.includes('--force');
const UA = 'WC08-fan-guide-image-fetcher/1.0';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const both = (id, f) => ({ [id + '-m']: `WC08-${f}-M.png`, [id + '-f']: `WC08-${f}-F.png` });
const FILES = {
  // Duel Disk
  ...both('academy', 'RedUniform'),
  ...both('standard', 'StandardDuelDisk'),
  ...both('black', 'BlackDisk'),
  ...both('kaibaman', 'KaibamanDisk'),
  ...both('pharaoh', 'PharaohDisk'),
  ...both('alchemy', 'AlchemyDisk'),
  ...both('gorgeous', 'GorgeousDisk'),
  ...both('girls', 'GirlsDisk'),
  ...both('redacademy', 'RedAcademyDisk'),
  ...both('yellowacademy', 'YellowAcademyDisk'),
  ...both('blueacademy', 'BlueAcademyDisk'),
  ...both('vampire', 'VampireDisk'),
  ...both('alien', 'AlienDisk'),
  ...both('amazoness', 'AmazonessDisk'),
  ...both('axel', 'AxelBrodieDisk'),
  ...both('adrian', 'AdrianGeckoDisk'),
  ...both('yubeldisk', 'YubelDisk'),
  // vestiti per tutti e due
  ...both('reduniform', 'RedUniform'),
  ...both('yellowuniform', 'YellowUniform'),
  ...both('blueuniform', 'BlueUniform'),
  ...both('jersey', 'Jersey'),
  ...both('tshirt', 'Tshirt'),
  ...both('kimono', 'Kimono'),
  ...both('wctshirt', 'WorldChampionshipTshirt'),
  // solo ragazzo
  stuffy: 'WC08-StuffyCollaredShirt.png',
  accessories: 'WC08-Accessories.png',
  moonlight: 'WC08-Moonlight.png',
  nightlight: 'WC08-NightLight.png',
  kaibamancoat: 'WC08-KaibamanCoat.png',
  celtic: 'WC08-CelticGuardianCostume.png',
  kingcoat: 'WC08-KingCoat.png',
  neossuit: 'WC08-NeosSuit.png',
  // solo ragazza
  browndress: 'WC08-BrownDress.png',
  blazer: 'WC08-Blazeruniform.png',
  leather: 'WC08-Dressofleather.png',
  gothic: 'WC08-Gothic.png',
  shopuniform: 'WC08-Shopuniform.png',
  whiterobe: 'WC08-Whiterobe.png',
  harpie: 'WC08-HarpieLadyCostume.png',
  dmg: 'WC08-DarkMagicianGirlCostume.png',
  queendress: 'WC08-QueenDress.png',
  tutudress: 'WC08-TutuDress.png',
  // White jacket e Brown jumper: Yugipedia non ha la schermata di WC08
};

function curl(url, out) {
  const args = ['-sS', '-L', '--fail', '-A', UA, '--retry', '4', '--retry-delay', '3', url];
  return out ? execFileSync('curl', [...args, '-o', out]) : execFileSync('curl', args).toString();
}

mkdirSync(OUT, { recursive: true });
const todo = Object.entries(FILES).filter(([id]) => FORCE || !existsSync(path.join(OUT, id + '.webp')));
const url = {};
for (let i = 0; i < todo.length; i += 40) {
  const titles = todo.slice(i, i + 40).map(([, f]) => 'File:' + f).join('|');
  const d = JSON.parse(curl('https://yugipedia.com/api.php?' + new URLSearchParams({ action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url', titles })));
  const back = Object.fromEntries((d.query.normalized || []).map(n => [n.to, n.from]));
  for (const p of Object.values(d.query.pages)) if (p.imageinfo) url[back[p.title] || p.title] = p.imageinfo[0].url;
  await sleep(1500);
}
let ok = 0;
const missing = [];
for (const [id, f] of todo) {
  const u = url['File:' + f];
  if (!u) { missing.push(`${id} (${f})`); continue }
  const raw = path.join(OUT, id + '.png');
  try {
    curl(u, raw);
    execFileSync('convert', [raw, '-quality', '84', path.join(OUT, id + '.webp')]);
    unlinkSync(raw);
    ok++;
    console.log('✓', id);
  } catch (e) { missing.push(`${id} (${e.message.split('\n')[0]})`) }
  await sleep(400);
}
console.log(`\n${ok} immagini nuove, ${Object.keys(FILES).length - todo.length} già presenti.`);
if (missing.length) console.log('Mancano:\n  ' + missing.join('\n  '));
