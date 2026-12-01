---
name: interface-da
description: À utiliser avant de créer ou modifier la moindre interface dans ce projet (écran, page, composant, style CSS, balisage HTML ou JSX). Fait respecter la direction artistique validée, les tokens, la grille 4 px, l'accessibilité et le registre de composants en atomic design. Déclencheurs - « crée un écran », « ajoute un bouton », « fais la page de… », « modifie le style », « nouveau composant », « design », « UI ».
---

# Produire une interface dans le respect de la DA

Ce projet a une direction artistique validée par l'utilisateur et un registre de composants validés un par un. Ton travail est de prolonger ce fil, pas d'en inventer un autre. Une interface « jolie » mais hors registre est un échec.

## 1. Lire avant d'écrire

Fais ces trois lectures à chaque nouvelle tâche d'interface, même si tu crois connaître le projet :

1. `da/da.md` : l'intention, les principes et les interdits de la DA. Les interdits sont absolus.
2. `node tool/cli.mjs etat` : où en sont les validations.
3. `node tool/cli.mjs registre` : le catalogue des composants, leurs classes et ce qu'ils assemblent.

Pour chaque composant que tu comptes utiliser, lis son `exemple.html` (le balisage de référence, à reprendre tel quel) et son `fiche.json` (accessibilité, quand l'utiliser, quand l'éviter).

## 2. Réutiliser, sinon composer, sinon proposer

Dans cet ordre, sans sauter d'étape :

1. **Réutiliser** un composant validé. C'est le cas normal.
2. **Composer** des composants validés dans un composant de niveau supérieur (molécule, organisme, écran). Le niveau supérieur place et espace ; il ne redéfinit ni couleur ni typographie.
3. **Proposer** un nouveau composant seulement si rien n'existe. Dis-le à l'utilisateur avant de l'écrire, en expliquant pourquoi les composants existants ne suffisent pas.

Ne contourne jamais un manque par du style écrit sur place dans un écran.

## 3. Écrire un composant

Un dossier par composant : `registre/<niveau>/<nom>/` avec `<nom>.css`, `fiche.json` et `exemple.html`. Niveaux : `atomes`, `molecules`, `organismes`, `ecrans`. Prends un composant voisin comme modèle.

- Le CSS n'utilise que des tokens (`var(--…)`, liste dans `dist/tokens.json`). Aucune couleur, longueur, durée ou police en dur.
- Les couleurs passent par les tokens sémantiques (`--color-text-*`, `--color-bg-*`, `--color-border-*`, `--color-accent-*`), jamais par `--color-palette-*`.
- Les espacements sont des multiples de 4 px, donc des tokens `--space-*`.
- Les classes commencent toutes par le nom du composant (`.nom`, `.nom__element`, `.nom--variante`).
- Un composant interactif a un style `:focus-visible` et une hauteur minimale issue de `--size-control-*` ou `--size-target-*`.
- Une molécule, un organisme ou un écran déclare dans `compose` les composants qu'il utilise directement.
- La fiche dit le rôle, les variantes, les états, les règles d'accessibilité, quand utiliser le composant et quand l'éviter.

Il manque un token ? Ne l'invente pas et n'écris pas la valeur en dur : demande à l'utilisateur, car ajouter un token modifie la DA.

## 4. Vérifier

Un hook contrôle chaque fichier que tu modifies et te renvoie les problèmes : corrige-les tous avant de continuer. Avant de rendre la main, lance aussi :

```bash
node tool/cli.mjs proposer-ds
node tool/cli.mjs check
node --test
```

`proposer-ds` régénère `dist/registre/index.html`, où l'utilisateur voit chaque composant. Regarde toi-même le rendu, en clair et en sombre, avant de le lui montrer.

## 5. Ce qui appartient à l'utilisateur

- **Valider** : ne lance jamais `valider-da` ni `valider-composant`. Présente ce que tu proposes et attends sa décision. Un composant validé que tu modifies repasse « à valider » : dis-le.
- **Déroger** : n'ajoute jamais `da-ignore` sans son accord explicite, et jamais pour faire taire le linter.
- **Changer la DA** : ne modifie ni `tokens/` ni `da/da.md` sans qu'il le demande.

Ne touche pas à `dist/` : tout y est généré.

## Accessibilité, en plus de ce que le linter vérifie

Le linter ne voit pas tout. À ta charge :

- Un seul `<h1>` par écran, des niveaux de titres qui se suivent.
- Un libellé visible pour chaque champ, relié par `for` et `id`.
- Jamais d'information portée par la couleur seule.
- Des identifiants uniques sur une même page.
- Un texte neutre et non culpabilisant, conforme aux interdits de `da/da.md`.
