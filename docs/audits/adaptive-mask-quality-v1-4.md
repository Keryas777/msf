# V1.4 — évaluation initiale de la qualité des masques

## Reproduction

Le rejeu utilise le vrai extracteur `WarResultsNumericLibrary`, le localisateur jaune partagé, le matcher `WarResultsTemplateMatching` et `library-v1.json`. Les fichiers d’entrée restent hors du dépôt : diagnostics d’isolation, synthèse numérique et rapport indépendant d’évaluation de la campagne des 18 captures.

```sh
node experiments/war-result-recognition/scripts/evaluate-adaptive-mask-quality.mjs \
  "<diagnostics-isolation.json>" \
  "<synthese-numerique.json>" \
  "<evaluation-independante.json>" \
  > docs/audits/adaptive-mask-quality-v1-4-baseline.json
```

Les valeurs réelles ne sont lues qu’après la construction des masques et l’obtention des classements; elles servent exclusivement à calculer les métriques.

## Premier constat sur 312607

Le raster `image0.jpeg/localScore` donne six glyphes valides avec les deux masques. Le masque courant comporte 23 composantes, réparties par position `5, 2, 7, 3, 2, 4`; Otsu en comporte six, une par position.

Le meilleur candidat du quatrième glyphe reste 6 dans les deux cas. Avec le masque courant, ses similarités sont `0.861203` pour 6 et `0.858470` pour 8, soit un écart de `0.002733` : abstention aux cinq seuils demandés. Avec Otsu, elles sont `0.954522` et `0.932658`, soit un écart de `0.021864` : accepté aux seuils `0.020`, `0.015`, `0.010` et `0.005`, abstention à `0.025`. Les cinq autres meilleurs candidats restent identiques et corrects.

Le seuil Otsu observé sur ce champ est 149. L’alternative contient 7 722 pixels de premier plan contre 5 879 pour le masque courant; les deux masques doivent donc être comparés sur leurs formes complètes, pas seulement sur le nombre de composantes.

## Rejeu des 36 scores

Les 36 rasters RGBA8 proviennent des 18 captures. Le corpus comprend 216 positions numériques et utilise la représentation native, les références de score, l’exclusion de la capture source, un déplacement maximal d’un pixel et la moyenne des trois meilleures références par classe.

| Masque | Meilleurs candidats corrects | Acceptés à 0,025 | à 0,020 | à 0,015 | à 0,010 | à 0,005 | Erreurs acceptées |
|---|---:|---:|---:|---:|---:|---:|---:|
| Actuel | 207/216 | 184 | 188 | 201 | 206 | 206 | 0 |
| Canal vert + Otsu | 216/216 | 193 | 202 | 213 | 216 | 216 | 0 |
| Adaptatif V1.2 | 216/216 | 192 | 196 | 210 | 215 | 215 | 0 |

Le masque actuel dépasse six composantes sur quatre champs (23, 18, 40 et 59); les 32 autres comptent six composantes. Otsu produit six composantes sur chacun des 36 champs. L’adaptatif V1.2 sélectionne déjà Otsu sur les deux champs à 40 et 59 composantes, dont l’extraction actuelle échoue. Il garde le masque courant sur les champs à 23 et 18 composantes malgré une extraction techniquement valide. Les meilleurs candidats ne diffèrent que sur deux champs, ceux qui étaient incomplets avec le masque courant; aucune différence n’est observée sur les autres 34.

Ce premier rejeu justifie de tester un contrôle qualitatif de fragmentation indépendante des classements. Il ne suffit pas encore à choisir son seuil ni à conclure à une qualité générale supérieure : densité, pixels ajoutés/retirés, fragments secondaires et géométrie doivent être évalués ensemble, y compris les rasters historiques disponibles.

## Références de l’exécution

Les empreintes SHA-256 des trois fichiers sources, du moteur et de la bibliothèque sont inscrites dans le rapport JSON. La bibliothèque utilisée contient 88 références et conserve son empreinte attendue `c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af`.

Le temps mesuré sur ce runner pour les 108 extractions et comparaisons est d’environ 2.9 s. C’est une mesure de référence, pas une mesure de Safari iOS.
