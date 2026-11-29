# Guida Yu-Gi-Oh! World Championship 2008

App web (funziona anche da telefono, si installa sulla schermata Home) con i mondi, le buste,
le carte e i personaggi da sbloccare in *Yu-Gi-Oh! World Championship 2008* per Nintendo DS.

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
3. Il workflow *Pubblica la guida su GitHub Pages* parte da solo: dopo un minuto circa la guida è su
   `https://<tuo-utente>.github.io/<nome-repository>/`.
4. Sul telefono apri il link → *Condividi* → **Aggiungi a Home** (iPhone) oppure menu → **Installa app** (Android).

Ogni nuovo push su `main` aggiorna l'app.

## Struttura

| File | Cosa fa |
| --- | --- |
| `index.html` | La guida (dati, grafica e logica in un unico file) |
| `img/` | Le immagini: `carte/`, `buste/`, `anime/`, `personaggi/` |
| `img/manifest.js` | Abbina ogni voce della guida alla sua immagine (generato) |
| `manifest.webmanifest`, `sw.js`, `icon*` | Rendono la guida un'app installabile e usabile offline |
| `img/packs.js` | Carte di ogni busta con la rarità (generato) |
| `img/rewards.js` | Carte vinte in Duel World, per evento e per spirito (generato) |
| `tools/fetch-images.mjs` | Scarica le immagini e rigenera `img/manifest.js` |
| `tools/fetch-packs.mjs` | Scarica da Yugipedia le carte di ogni busta, le immagini mancanti e rigenera `img/packs.js` |
| `tools/fetch-rewards.mjs` | Scarica da Yugipedia le carte vinte in Duel World e rigenera `img/rewards.js` |
| `tools/image-overrides.json` | Correzioni a mano: quale immagine usare per una voce |

## Aggiornare le immagini

Serve Node.js 20 o più recente.

```sh
node tools/fetch-images.mjs          # scarica solo quelle che mancano (es. dopo aver aggiunto voci alla guida)
node tools/fetch-images.mjs --force  # riscarica tutto
node tools/fetch-packs.mjs           # aggiorna il contenuto delle buste
node tools/fetch-rewards.mjs         # aggiorna le carte vinte in Duel World
```

Per gli spiriti di Darkness Yugipedia non elenca le carte che danno dopo il duello.

Le buste *Structure Decks* e *All at Random* non hanno un elenco proprio: la guida mostra una nota.
L'unica carta senza immagine è *Crystal Counter* (non è su YGOPRODeck).

Per cambiare un'immagine sbagliata aggiungi una riga in `tools/image-overrides.json`, per esempio
`"h:yubel": { "file": "File:Yubel-WC09.png" }` (la chiave è tipo + nome senza spazi né simboli:
`c:` carta, `p:` busta, `h:` personaggio dell'anime, `n:` personaggio del gioco),
oppure sostituisci direttamente il file in `img/` e rilancia lo script per aggiornare il manifest.

## Fonti e diritti

Dati delle guide di Yugipedia, Paradisio, cheatcc e RetroAchievements. Immagini delle carte da
[YGOPRODeck](https://ygoprodeck.com/), di buste e personaggi da [Yugipedia](https://yugipedia.com/).
Guida amatoriale non ufficiale, senza scopo di lucro: Yu-Gi-Oh! e tutte le immagini appartengono
a Konami e Kazuki Takahashi.
