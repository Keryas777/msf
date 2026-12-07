# War Results Vision V1.5 — morphologie des glyphes numériques

## État initial

- Référence examinée : `main` à `8ae763d55f3b539f2375fac2dd121ad8acf0858f`.
- V1.4 est publiée au merge `166b33896aca8ecc3a156469fe17b6f4ea0f3eb9`.
- L’ancienne expérimentation PR #738 porte sur une proposition OCR morphologique 8/9/5. Elle n’évalue pas une discrimination complémentaire au Template Matching et ne sert pas de base à une correction des chiffres.
- Le bilan complet V1.4 reste la référence. Les quatre nouveaux exports joints donnent les rasters natifs, masques et classements nécessaires à l’étude.

## Anomalies confirmées dans les exports

Les trois associations sont confirmées dans `msf-template-matching-numeric-summary (3).json` :

| Capture | Champ | Position (1-based) | Classe 6 | Classe 8 | Écart visuel | Classement initial |
|---|---|---:|---:|---:|---:|---|
| `IMG_2192.png` | `opponentTrophies` | 2 | 0,942300 | 0,937313 | 0,004987 | 6 devant 8 |
| `IMG_2181.png` | `opponentTrophies` | 2 | 0,940038 | 0,936089 | 0,003949 | 6 devant 8 |
| `IMG_2181.png` | `opponentTrophies` | 3 | 0,945099 | 0,945222 | 0,000123 | 8 devant 6 |

Ces chiffres sont des observations de classement et non une vérité utilisée pendant la reconnaissance. Les valeurs d’évaluation de ces trois positions proviennent du cahier des charges utilisateur; les autres valeurs restent à établir à partir d’une source indépendante, sans reprendre les prédictions comme vérité.

## Fichiers d’entrée enregistrés par empreinte

- 18 captures, diagnostics d’isolation : SHA-256 `db798e5cae958e1425811c0557abdd6f9173ae95ea5bac28115343ea1c5caedd`.
- 18 captures, synthèse numérique : SHA-256 `450ba28117d504767d7a9980432925cd7f47356894ae02c64bedc3defbfbe97c`.
- Validation ciblée V1.4 : diagnostics d’isolation SHA-256 `d8a37badaa05330f81c8d7509c3961ca1137313bd29c0fd24629019c951a222f`; synthèse numérique SHA-256 `b6e4d540e7481802bc3e871fd18c9b2c900b965b5bd33c2801dd832ae7ed049b`.

Les fichiers joints restent à l’extérieur du dépôt. Le rejeu V1.5 sera ajouté ici sans incorporer les captures ni les rasters.

## Questions expérimentales

1. Les espaces négatifs/topologies MSF distinguent-ils assez solidement les classes 6, 8 et 9 sur les références permanentes, en validation par capture exclue ?
2. Les descripteurs apportent-ils une information complémentaire au classement natif, notamment pour l’inversion 8/6, sans écarter les chiffres 8 voisins ?
3. Les résultats restent-ils stables sous de faibles variations de seuillage et de connexité ?
4. Quelle est la performance et la sélectivité sur toutes les classes, y compris les glyphes 0, les autres classes et les références trophées ?

La méthode sera intégrée au laboratoire uniquement si ces contrôles démontrent une amélioration sans nouvelle erreur acceptée. À défaut, le rapport conservera les résultats négatifs et la stratégie de référence restera seule active.
