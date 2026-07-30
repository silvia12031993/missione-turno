# Contribuire a Missione Turno

Grazie per voler migliorare Missione Turno.

## Prima di iniziare

- Verifica che non esista già una issue sullo stesso argomento.
- Per modifiche importanti, apri prima una issue descrivendo la proposta.
- Non inserire dati personali, credenziali o file generati nella repository.

## Ambiente di sviluppo

Sono richiesti Node.js 22 e npm.

```bash
npm ci
npm run dev
```

## Invio di una modifica

1. Crea un fork della repository.
2. Crea un branch descrittivo, per esempio `feature/nuovo-promemoria`.
3. Mantieni le modifiche piccole e concentrate su un solo obiettivo.
4. Aggiungi o aggiorna i test quando cambia la logica.
5. Verifica il progetto:

```bash
npm run check
```

6. Apri una pull request spiegando problema, soluzione e prove eseguite.

## Stile

- Usa TypeScript e mantieni attivi i controlli strict.
- Conserva l'interfaccia in italiano.
- Non aggiungere servizi online o tracciamenti senza discuterne prima.
- Mantieni il funzionamento locale e senza registrazione.

Partecipando al progetto accetti che il tuo contributo sia distribuito con
licenza MIT.
