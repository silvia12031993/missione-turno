<p align="center">
  <img src="public/assets/app-icon.png" width="110" alt="Logo di Missione Turno">
</p>

# Missione Turno

App desktop open source, locale e senza registrazione che trasforma le attività
giornaliere in piccole missioni da completare entro la fine del proprio turno.

I dati rimangono sul computer dell'utente: non sono richiesti account, server o
servizi cloud.

## Funzioni

- orario di fine turno configurabile ogni giorno;
- missioni con priorità, modifica, completamento ed eliminazione;
- avvisi a 60, 30 e 10 minuti dalla scadenza;
- popup ricorrenti configurabili ogni 15, 30 o 60 minuti finché restano
  missioni incomplete;
- finestra in primo piano, notifica e allarme sonoro;
- **GAME OVER 😵** un minuto dopo la scadenza se rimangono attività incomplete;
- riporto automatico delle missioni incomplete nella giornata successiva;
- festa animata quando tutte le missioni vengono completate;
- storico giornaliero e serie di giorni completati;
- backup e ripristino tramite file JSON;
- permanenza nell'area di notifica di Windows;
- avvio automatico con Windows opzionale.

Esempio: impostando la fine del turno alle **17:00**, il GAME OVER scatta alle
**17:01:00** se almeno una missione è ancora incompleta.

## Tecnologie

- Electron
- React
- TypeScript
- Vite
- Vitest

## Requisiti

- Node.js 22 o successivo
- npm
- Windows 10/11 per l'app desktop

## Avvio in sviluppo

```bash
git clone https://github.com/TUO-USERNAME/missione-turno.git
cd missione-turno
npm ci
npm run dev
```

Sostituisci `TUO-USERNAME` con il proprietario effettivo della repository.

## Test e build

```bash
npm run check
```

Il comando esegue i test automatici e genera la build Vite.

## Creazione dell'installer Windows

Da Windows:

```bash
npm ci
npm run dist:win
```

L'installer viene creato nella cartella `release`. Poiché una build personale
non è firmata con un certificato commerciale, Windows SmartScreen potrebbe
mostrare un avviso.

## Struttura del progetto

```text
electron/       processo principale e collegamento sicuro con l'interfaccia
public/assets/  icone e personaggi
src/            interfaccia React e logica dell'app
src/lib/        calcolo scadenze, GAME OVER e riporto delle missioni
.github/        controllo automatico di test e build
```

## Dati e privacy

Missione Turno non invia dati in rete. Attività, impostazioni e storico vengono
salvati localmente nel profilo Electron dell'app. Il backup JSON viene creato
soltanto quando l'utente lo richiede.

Per ricevere gli allarmi, il PC deve essere acceso e Missione Turno deve essere
in esecuzione. Chiudendo la finestra, l'app rimane attiva vicino all'orologio di
Windows; per terminarla usa **Esci completamente** dal menu dell'icona.

## Contribuire

Segnalazioni e pull request sono benvenute. Prima di contribuire, leggi
[CONTRIBUTING.md](CONTRIBUTING.md). Per problemi di sicurezza consulta
[SECURITY.md](SECURITY.md).

## Licenza

Codice e risorse grafiche del progetto sono distribuiti con licenza
[MIT](LICENSE). Missione Turno e i suoi personaggi sono un progetto originale e
non sono affiliati a franchise o marchi di terze parti.
