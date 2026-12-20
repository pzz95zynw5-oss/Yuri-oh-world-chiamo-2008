# Le mie guide

Guide ai videogiochi come app web (funzionano anche da telefono e si installano sulla schermata Home).
Ogni gioco ha la sua cartella e la sua grafica; la pagina iniziale `index.html` le elenca tutte.

| Cartella | Gioco |
| --- | --- |
| `wc2008/` | *Yu-Gi-Oh! World Championship 2008* (Nintendo DS) |
| `dq4/` | *Dragon Quest IV: Chapters of the Chosen* (Nintendo DS) |

Per aggiungere un gioco: crea una nuova cartella con `index.html`, `manifest.webmanifest`, `sw.js` e le icone,
e aggiungi la sua copertina in `index.html` (la pagina iniziale).

## Dragon Quest IV (`dq4/`)

Grafica nello stile delle finestre di Dragon Quest. Prologo e capitoli 1–6 passo per passo, con tesori,
consigli, cose da non perdere e schede dei boss (HP, attacchi, punti deboli, strategia); la pagina
*Chi fa cosa* ha una pagina per ogni personaggio in stile guida cartacea (illustrazione, statistiche
iniziali e massime, magie imparate, tutto l'equipaggiamento che può usare con le immagini degli oggetti) e
*Equipaggiamento* è il catalogo di armi, armature, scudi, elmi e accessori con chi può usarli.

- `dq4/data.js`: capitoli, personaggi, magie e consigli (testi in italiano scritti a mano)
- `dq4/gear.js` e `dq4/img/`: statistiche, equipaggiamento e immagini, generati da
  `node dq4/tools/fetch-dq4.mjs` (dati e immagini da [Dragon Quest Wiki](https://dragon-quest.org/))
- `dq4/world.js`: per ogni luogo della guida negozi con prezzi, mostri per capitolo, nomi italiani,
  e le immagini di oggetti, mostri e boss; generato da `node dq4/tools/fetch-world.mjs`
  (da rilanciare quando aggiungi luoghi o tesori in `data.js`)

- `dq4/bestiary.js` e `dq4/img/mon/`: bestiario (statistiche, magie, oggetti lasciati, luoghi, resistenze
  e illustrazioni di oltre 200 mostri), generato da `node dq4/tools/fetch-bestiary.mjs`
- Oggetti: ogni oggetto ha una scheda con tutti i modi per ottenerlo (forzieri, negozi, mostri con la
  percentuale di drop, Re delle medaglie e casinò). In DQ IV non si possono creare oggetti.
  Premi e fonti extra in `dq4/data.js` (`prizes`, `itemWhere`, `itemInfo`)
- Build: in `dq4/data.js` (`builds`), l'equipaggiamento consigliato per ogni fase; la guida calcola
  ATT/DIF totali e trova da sola dove si compra o si trova ogni pezzo

I percorsi dettagliati vengono da [StrategyWiki](https://strategywiki.org/wiki/Dragon_Warrior_IV) (capitoli 1–3)
e dalla guida di [Woodus](https://www.woodus.com/den/games/dw4nes/walkthru.php) (capitoli 4–5, versione NES:
i nomi sono stati portati a quelli del DS). Capitolo 6, Fungeon e Pioneer Town da Dragon Quest Wiki.

Testi originali; trama, tesori e statistiche da Dragon Quest Wiki.

## Yu-Gi-Oh! World Championship 2008 (`wc2008/`)

Mondi, buste, carte e personaggi da sbloccare in *Yu-Gi-Oh! World Championship 2008* per Nintendo DS.

- **247 immagini incluse**: 171 carte, 40 buste, 29 personaggi dell'anime e 7 del gioco.
  Manca solo la busta *Structure Decks*, che Yugipedia non ha: puoi caricarla tu dalla guida.
- **Contenuto delle buste**: tocca una busta per vedere tutte le sue carte divise per rarità
  (1.965 carte, quasi tutte con immagine). Tocca una carta per vedere in quali buste si trova.
  La ricerca trova anche le carte dentro le buste.
- **Carte vinte in Duel World** (pagina *Carte*): mondo per mondo, gli eventi speciali che regalano carte
  (sorgente, pesca, forzieri, Kotetsu, UFOroid…) e gli spiriti che dopo il duello a volte ti danno una carta,
  con immagine e rarità di ogni carta. Nella scheda di una carta, *In Duel World* ti porta all'evento giusto.
- I progressi ("Fatto", "Sbloccata") e le immagini che carichi tu restano salvati nel browser.
- Funziona anche offline dopo la prima apertura.

## Pubblicarla con GitHub Pages (una volta sola)

1. Nel repository su GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
   (Con un account gratuito il repository deve essere pubblico.)
2. Porta le modifiche sul ramo `main` (unisci la pull request).
3. Il workflow *Pubblica la guida su GitHub Pages* parte da solo: dopo un minuto circa le guide sono su
   `https://<tuo-utente>.github.io/<nome-repository>/` (Yu-Gi-Oh! in `wc2008/`, Dragon Quest IV in `dq4/`).
4. Sul telefono apri il link → *Condividi* → **Aggiungi a Home** (iPhone) oppure menu → **Installa app** (Android).

Ogni nuovo push su `main` aggiorna l'app.

## Struttura

| File | Cosa fa |
| --- | --- |
| `wc2008/index.html` | La guida (dati, grafica e logica in un unico file) |
| `wc2008/img/` | Le immagini: `carte/`, `buste/`, `anime/`, `personaggi/`, `look/` (Duel Disk e vestiti) |
| `wc2008/img/manifest.js` | Abbina ogni voce della guida alla sua immagine (generato) |
| `wc2008/manifest.webmanifest`, `sw.js`, `icon*` | Rendono la guida un'app installabile e usabile offline |
| `wc2008/img/packs.js` | Carte di ogni busta con la rarità (generato) |
| `wc2008/img/rewards.js` | Carte vinte in Duel World, per evento e per spirito (generato) |
| `wc2008/img/decks.js` | Mazzi di tutti i duellanti, Structure Deck, mazzo iniziale e carte chiave (generato) |
| `wc2008/img/cards.js` | Dati di ogni carta per la scheda: tipo, attributo, livello, ATK/DEF, password e nome italiano (generato) |
| `wc2008/img/testi.json` | Testo in italiano di ogni carta, scaricato quando apri una scheda (generato) |
| `wc2008/tools/fetch-images.mjs` | Scarica le immagini e rigenera `img/manifest.js` |
| `wc2008/tools/fetch-packs.mjs` | Scarica da Yugipedia le carte di ogni busta, le immagini mancanti e rigenera `img/packs.js` |
| `wc2008/tools/fetch-rewards.mjs` | Scarica da Yugipedia le carte vinte in Duel World e rigenera `img/rewards.js` |
| `wc2008/tools/fetch-cards.mjs` | Scarica da YGOPRODeck i dati, i nomi e i testi italiani di tutte le carte della guida e rigenera `img/cards.js` e `img/testi.json` |
| `wc2008/tools/it-overrides.json` | Nome e testo italiano delle poche carte mai stampate in italiano (tradotti a mano) |
| `wc2008/tools/fetch-decks.mjs` | Scarica da Yugipedia i mazzi dei duellanti, gli Structure Deck e le carte chiave, le immagini mancanti e rigenera `img/decks.js` |
| `wc2008/tools/fetch-look.mjs` | Scarica da Yugipedia le immagini dei Duel Disk e dei vestiti in `img/look/` (serve ImageMagick) |
| `wc2008/tools/check.mjs` | Controllo automatico della guida: ogni vista su iPhone (chiaro e scuro) e desktop, errori, layout, interazioni e accessibilità |
| `wc2008/tools/image-overrides.json` | Correzioni a mano: quale immagine usare per una voce |

## Aggiornare le immagini

Serve Node.js 20 o più recente.

```sh
node wc2008/tools/fetch-images.mjs          # scarica solo quelle che mancano (es. dopo aver aggiunto voci alla guida)
node wc2008/tools/fetch-images.mjs --force  # riscarica tutto
node wc2008/tools/fetch-packs.mjs           # aggiorna il contenuto delle buste
node wc2008/tools/fetch-rewards.mjs         # aggiorna le carte vinte in Duel World
node wc2008/tools/fetch-decks.mjs           # aggiorna i mazzi dei duellanti e gli Structure Deck
node wc2008/tools/fetch-cards.mjs           # aggiorna i dati delle carte (lancialo dopo gli altri)
node wc2008/tools/fetch-look.mjs            # riscarica le immagini di Duel Disk e vestiti
```

Per gli spiriti di Darkness Yugipedia non elenca le carte che danno dopo il duello.

Le buste *Structure Decks* e *All at Random* non hanno un elenco proprio: la guida mostra una nota.
L'unica carta senza immagine è *Crystal Counter* (non è su YGOPRODeck).

Per cambiare un'immagine sbagliata aggiungi una riga in `tools/image-overrides.json`, per esempio
`"h:yubel": { "file": "File:Yubel-WC09.png" }` (la chiave è tipo + nome senza spazi né simboli:
`c:` carta, `p:` busta, `h:` personaggio dell'anime, `n:` personaggio del gioco),
oppure sostituisci direttamente il file in `img/` e rilancia lo script per aggiornare il manifest.

## Controllare la guida

Dopo una modifica a `wc2008/index.html` lancia il controllo automatico (serve Playwright con Chromium;
con `axe-core` installato controlla anche contrasto dei colori e accessibilità):

```sh
node wc2008/tools/check.mjs
```

Apre ogni vista su iPhone, in tema chiaro e scuro, e su desktop. Cerca errori JavaScript, pagine che scorrono
di lato, carte schiacciate, e prova le azioni principali: aprire una busta e un mazzo, cercare, segnare le vittorie.
Alla fine scrive «Tutto ok» oppure l'elenco dei problemi.

## Fonti e diritti

Dati delle guide di Yugipedia, Paradisio, cheatcc e RetroAchievements. Immagini delle carte da
[YGOPRODeck](https://ygoprodeck.com/), di buste e personaggi da [Yugipedia](https://yugipedia.com/).
Guida amatoriale non ufficiale, senza scopo di lucro: Yu-Gi-Oh! e tutte le immagini appartengono
a Konami e Kazuki Takahashi.
