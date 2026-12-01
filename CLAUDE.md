# fil-da

Application de scan de nourriture pour suivre ses calories. Ce dépôt contient sa direction artistique, ses tokens, son registre de composants et l'outil qui les fait respecter.

## Règle de base

Toute interface se construit à partir du registre de composants validés, avec les tokens de la DA validée. Avant de créer ou modifier un écran, un composant ou un style, charge la skill `interface-da` et suis-la.

- La DA fait foi : `da/da.md`. Ses interdits sont absolus.
- Les composants sont dans `registre/` : `node tool/cli.mjs registre` en donne le catalogue.
- Aucune valeur en dur : uniquement des tokens, sur la grille 4 px.
- Les validations (`valider-da`, `valider-composant`), les dérogations (`da-ignore`) et les changements de tokens appartiennent à l'utilisateur. Ne les fais jamais de ta propre initiative.
- `dist/` est généré : ne le modifie pas.

## Commandes

| Commande | Effet |
| --- | --- |
| `node tool/cli.mjs etat` | Où en sont les validations |
| `node tool/cli.mjs registre` | Catalogue des composants |
| `node tool/cli.mjs proposer-ds` | Contrôle le registre et génère `dist/registre/index.html` |
| `node tool/cli.mjs check` | Valide les tokens, génère `dist/`, lance le lint |
| `node --test` | Tests de l'outil |

Un hook lance le contrôle après chaque modification de fichier et renvoie les problèmes à corriger.

## Aperçu

Le serveur `apercu` de `.claude/launch.json` sert le dossier. La page du registre est à `/dist/registre/index.html`.

## Langue

Le projet est en français : noms de composants, fiches, messages et textes d'interface.
