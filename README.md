# Urbex Sicilia

Mappa dei luoghi abbandonati in Italia, con attenzione alla Sicilia. Si installa sul telefono come app.

## Pubblicare su GitHub Pages

1. Crea un repository pubblico su github.com (es. `urbex`).
2. **Add file → Upload files** e trascina **tutto il contenuto** di questa cartella, comprese le cartelle
   `data`, `icons` e `.github` (su Windows le cartelle che iniziano col punto possono essere nascoste:
   in Esplora file attiva *Visualizza → Elementi nascosti*).
3. **Settings → Pages → Branch: main, cartella / (root) → Save**. Dopo un paio di minuti l'app è su
   `https://TUONOME.github.io/urbex/`.
4. **Settings → Actions → General → Workflow permissions → Read and write permissions → Save**
   (serve all'aggiornamento automatico settimanale dei dati).

## Installarla sul telefono

- **iPhone:** apri il link in Safari → pulsante Condividi → **Aggiungi alla schermata Home**.
- **Android:** apri il link in Chrome → menu ⋮ → **Installa app**.

## Da dove arrivano i dati e quando si aggiornano

| Fonte | Cosa prende | Quando |
|---|---|---|
| **Wikidata** | Luoghi in Italia segnati come abbandonati, dismessi o chiusi; città fantasma | ogni 24 ore, dal telefono |
| **OpenStreetMap** | Edifici abbandonati, ruderi, stazioni dismesse in Sicilia | ogni 24 ore dal telefono, se i server rispondono; altrimenti la copia `data/osm-sicilia.json`, aggiornata ogni lunedì da GitHub |
| **Selezione curata** (`data.js`, `CURATED`) | Borghi rurali siciliani e siti noti con una breve storia | quando modifichi il file |
| **Wikipedia** | Storia e foto | quando apri un luogo |

L'aggiornamento settimanale gira da solo su GitHub (`.github/workflows/aggiorna-dati.yml`);
si può lanciare anche a mano da **Actions → Aggiorna dati OSM → Run workflow**.

## Livello di rischio

Ogni luogo ha un livello **Moderato**, **Elevato** o **Critico**, con i motivi. Per la selezione
curata è scritto a mano (campo `risk` in `CURATED`); per gli altri è una stima automatica
(funzione `riskOf` in `data.js`) basata sul tipo di luogo (borgo, edificio, rudere, miniera…) e
sulle informazioni delle fonti (pericoli segnalati, accesso vietato, condizioni pessime).
Non sostituisce un sopralluogo.

## Provarla sul PC

```powershell
python -m http.server 8080
```

Poi apri http://localhost:8080.

## Aggiungere un luogo alla selezione curata

In `data.js`, aggiungi una riga a `CURATED` con il codice Wikidata del luogo (es. `Q3642543`),
la categoria e una breve storia. Coordinate e foto vengono prese da Wikidata.

## Attenzione

Molti luoghi sono proprietà private o pericolanti. Entrare senza permesso può essere reato.
Informati, chiedi l'accesso, non andare da solo, non rompere nulla.
