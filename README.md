# fil-da

Garde-fou de direction artistique pour les interfaces produites avec une IA. La DA vit dans le dépôt sous forme de tokens, et un linter refuse tout ce qui en sort.

Étape 1 (ce dépôt aujourd'hui) : socle de tokens, validation, export web, linter. Aucune dépendance, Node 20 ou plus.

## Commandes

```bash
npm run check
```

Valide les tokens, génère `dist/`, puis vérifie les dossiers listés dans `da.config.json`.

| Commande | Effet |
| --- | --- |
| `npm run tokens` | Valide les tokens : références, grille 4 px, cibles tactiles, contrastes clair et sombre |
| `npm run build` | Valide puis écrit `dist/tokens.css` et `dist/tokens.json` |
| `npm run lint -- <chemins>` | Vérifie des fichiers ou dossiers (`--json` pour une sortie machine) |
| `npm test` | Lance les tests de l'outil |

Pour voir le linter refuser une dérive typique :

```bash
npm run lint -- examples/non-conforme
```

## Parcours de validation

Rien n'avance sans la validation précédente. L'état est dans `da/etat.json`.

1. **Brief** : `da/brief.md` décrit le produit.
2. **Proposition de DA** : chaque direction est un fichier `da/directions/<nom>.json` (intention, principes, interdits, et les tokens qu'elle modifie). `npm run da -- proposer` vérifie que chacune respecte la grille et les contrastes, puis génère `dist/apercu/index.html`, qui les montre sur le même écran.
3. **Validation de la DA** : `npm run da -- valider-da <nom>` fige la direction choisie dans `tokens/` et écrit `da/da.md`, le document de référence.
4. **Proposition du design system** : `npm run da -- proposer-ds` contrôle le registre et génère `dist/registre/index.html`, où chaque composant est montré avec sa fiche. Refusé tant que la DA n'est pas validée.
5. **Validation par composant** : `npm run da -- valider-composant <nom…>` (ou `tous`). Un composant validé puis modifié repasse automatiquement « à valider ».

## Le registre

Un dossier par composant, rangé par niveau : `registre/atomes/`, puis `molecules/` et `organismes/`.

| Fichier | Contenu |
| --- | --- |
| `<nom>.css` | Le style, écrit uniquement avec des tokens |
| `fiche.json` | Rôle, variantes, états, accessibilité, quand l'utiliser et quand l'éviter |
| `exemple.html` | Le balisage de référence, affiché sur la page du registre |

En plus du lint, le registre refuse un composant qui style une classe ne portant pas son nom, dont l'exemple utilise une classe absente du registre, dont la fiche est incomplète, ou qui est interactif sans focus visible ni hauteur tactile issue des tokens. Une molécule ou un organisme doit déclarer dans `compose` les composants de niveau inférieur qu'il assemble.

`dist/composants.css` rassemble tous les composants pour une application.

`npm run da -- etat` affiche où en est le projet.

## Garde-fous pour Claude

| Fichier | Rôle |
| --- | --- |
| `CLAUDE.md` | Chargé à chaque session : la règle de base et les commandes |
| `.claude/skills/interface-da/SKILL.md` | La marche à suivre avant toute interface : lire la DA et le registre, réutiliser, composer, sinon proposer |
| `.claude/settings.json` | Le hook qui contrôle chaque fichier modifié, et la confirmation obligatoire avant toute commande de validation |
| `tool/hook.mjs` | Le contrôle lancé par le hook |

Quand Claude écrit un fichier qui sort du contrat, le hook lui renvoie la liste des problèmes et il doit les corriger. `npm run da -- registre` affiche le catalogue des composants.

## Les tokens

- `tokens/primitives.json` : valeurs brutes (palette, espacements, tailles, rayons, typographie, durées, ombres).
- `tokens/semantic.json` : rôles des couleurs (`color.text.*`, `color.bg.*`, …), avec leur valeur en mode sombre.
- `tokens/contrast.json` : paires texte/fond dont le contraste est garanti, et le minimum exigé.

`color.text.onAccent` devient `--color-text-on-accent` en CSS. Les tailles de police sont exportées en `rem`. Les durées passent à 0 ms si l'utilisateur réduit les animations.

Les valeurs actuelles sont celles de la DA validée, décrite dans `da/da.md`.

## Ce que le linter refuse

Fichiers vérifiés : `.css`, `.scss`, `.less`, `.html`, `.vue`, `.svelte`, `.astro`, `.jsx`, `.tsx`.

| Règle | Refuse |
| --- | --- |
| `couleur-en-dur` | Hex, `rgb()`, `hsl()`, `color-mix()`, couleurs nommées |
| `dimension-en-dur` | Toute longueur en `px`, `rem`, `em`, `pt` ; signale les valeurs hors grille 4 px et propose le token |
| `typo-hors-token` | `font-family`, `font-size`, `font-weight`, `line-height` sans token |
| `duree-en-dur` | Durées de transition ou d'animation sans token |
| `token-primitif` | Usage direct d'une couleur de palette |
| `token-inconnu` | Variable CSS absente des tokens |
| `valeur-arbitraire` | Classes du type `mt-[13px]` ou `bg-[#fafafa]` |
| `focus-visible` | `outline: none` sans indicateur de focus de remplacement |
| `img-alt`, `html-lang`, `tabindex-positif`, `clic-non-semantique` | Fautes d'accessibilité courantes dans le balisage |

Les requêtes média, `0`, les pourcentages et les unités de viewport sont libres.

## Dérogation

Une exception se déclare sur la ligne concernée ou juste au-dessus, avec une raison obligatoire :

```css
/* da-ignore: largeur imposée par le widget tiers */
width: 317px;
```

Les dérogations sont comptées dans le résumé du lint.
