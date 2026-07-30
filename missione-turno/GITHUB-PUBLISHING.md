# Pubblicare Missione Turno su GitHub

## 1. Crea la repository

Su GitHub scegli **New repository**, usa il nome `missione-turno` e seleziona
**Public**. Non aggiungere README, licenza o `.gitignore`: sono già presenti.

## 2. Estrai lo ZIP sorgente

Estrai tutto in una cartella, apri il terminale nella cartella che contiene
`package.json` ed esegui:

```bash
git init
git add .
git commit -m "Prima versione open source di Missione Turno"
git branch -M main
git remote add origin https://github.com/TUO-USERNAME/missione-turno.git
git push -u origin main
```

Sostituisci `TUO-USERNAME` con il tuo nome utente GitHub.

## 3. Impostazioni consigliate

Nella repository abilita:

- **Issues**, per segnalazioni e proposte;
- **Discussions**, se vuoi raccogliere idee;
- **Private vulnerability reporting** nella sezione Security;
- protezione del branch `main`, richiedendo il superamento del controllo CI.

Il workflow incluso eseguirà automaticamente test e build a ogni push e pull
request.
