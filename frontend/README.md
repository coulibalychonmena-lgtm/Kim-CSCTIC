# Kim — frontend (WhatsApp seul)

Écrans de Kim, l'assistant du Centre Sportif, Culturel et des TIC Ivoiro-Coréen Alassane Ouattara (Abidjan).
**Kim répond sur WhatsApp uniquement.** Ce frontend contient :

- le **site vitrine public** (`/`, `/confidentialite`, `/mentions-legales`) : infos, horaires, salles, formations, événements, actualités et le bouton « Écrire à Kim sur WhatsApp » (lien `wa.me` construit avec le numéro saisi dans l'administration). Aucun chat web, aucun compte public ;
- l'**administration** (`/admin`) : tout ce qui pilote Kim sans toucher au code.

## Démarrer

```bash
cd frontend
cp .env.example .env        # VITE_API_BASE_URL = adresse de l'API (seule variable, aucun secret)
npm ci
npm run api:types           # génère src/shared/api/generated-api-types.ts
npm run dev
```

## Contrôles (tous exigés avant livraison)

| Commande | Rôle |
|---|---|
| `npm run typecheck` | `tsc --noEmit`, TypeScript strict |
| `npm run lint` | ESLint, 0 avertissement, accessibilité (jsx-a11y), fichiers ≤ 300 lignes, complexité ≤ 10 |
| `npm test` | tests unitaires et d'accessibilité (axe) |
| `npm run build` | types + `tsc` + construction |
| `npm run bundle:size` | budget : accueil public ≤ 150 Ko compressés, chaque écran admin ≤ 60 Ko |
| `npm run api:types:check` | les types générés sont à jour |
| `npm run dead-code` | knip (code mort) |
| `npm run test:e2e` | parcours réels, nécessitent `KIM_E2E_BASE_URL` (préproduction) |

## Organisation

```
src/app/        coques (publique, administration), routes chargées à la demande
src/features/   auth · public · admin/<écran>/ (api/ + composants), un dossier par écran
src/shared/     api (client unique, session en mémoire) · ui · hooks · format · accessibility
src/i18n/       fr.json · en.json · ko.json + translate.ts (aucun texte en dur ailleurs)
src/styles/     design-tokens.css (seul endroit où s'écrit une couleur)
contract/       contrat d'API proposé (voir docs/decisions/frontend-002)
tests/          unit/ · e2e/ · mocks/ (faux serveur, réservé aux tests)
```

## Règles qui tiennent le code propre (vérifiées par les tests)

Aucun texte visible en dur · aucune couleur hors jetons · aucun HTML injecté · stockage navigateur limité à la langue et au
mode économie de données · jeton d'accès **en mémoire seulement** · toute action sensible passe par `SensitiveActionDialog`
(niveau 1 sans ticket, niveau 2 avec ticket, niveau 3 avec code de double vérification).
