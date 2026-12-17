# V1.4 — évaluation qualitative des masques adaptatifs

## Reproduction

Le rejeu appelle les scripts réels du dépôt : `WarResultsNumericLibrary`, `WarResultsScoreLocatorExperiment` et `WarResultsTemplateMatching`. Les rasters RGBA8 et les fichiers de campagne restent hors du dépôt. Le script prend les diagnostics d’isolation, la synthèse numérique et le rapport indépendant des valeurs réelles; ce dernier n’est consulté qu’après le masquage, l’extraction et le classement.

```sh
node experiments/war-result-recognition/scripts/evaluate-adaptive-mask-quality.mjs \
  "<diagnostics-isolation.json>" \
  "<synthese-numerique.json>" \
  "<evaluation-independante.json>" \
  > docs/audits/adaptive-mask-quality-v1-4-baseline.json
```

Pour le corpus historique, utiliser les deux JSON historiques et le fichier de vérités référencées manuellement :

```sh
node experiments/war-result-recognition/scripts/evaluate-adaptive-mask-quality.mjs \
  "<diagnostics-historiques.json>" \
  "<synthese-historique.json>" \
  "<evaluation-historique.json>" \
  > docs/audits/adaptive-mask-quality-v1-4-historical.json
```

Les empreintes SHA-256 des entrées, du moteur et de `library-v1.json` figurent dans chaque rapport. La bibliothèque contient 88 références et conserve l’empreinte attendue `c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af`.

## Cas ciblé 312607

Le raster `image0.jpeg/localScore` donne six glyphes valides avec les deux masques. Le masque courant comporte 23 composantes, réparties par position `5, 2, 7, 3, 2, 4`; Otsu en comporte six. Le meilleur candidat du quatrième glyphe reste 6. Avec le masque courant, ses similarités sont `0.861203` pour 6 et `0.858470` pour 8, soit un écart de `0.002733` : abstention aux cinq seuils testés. Avec Otsu, elles sont `0.954522` et `0.932658`, soit un écart de `0.021864` : abstention à `0.025`, acceptation à `0.020`, `0.015`, `0.010` et `0.005`. Les cinq autres meilleurs candidats restent corrects et identiques.

Otsu observe un seuil de 149 sur ce raster. Le masque passe de 5 879 à 7 722 pixels : 1 917 ajoutés et 74 retirés. Ce seuil est une mesure du raster, jamais une constante de sélection.

## Indicateurs et règle V1.4

L’adaptatif qualitatif évalue uniquement les pixels et les composantes, sans lire les valeurs réelles, les classements, les similarités ni les seuils de reconnaissance.

- **Fragments excédentaires par glyphe** : nombre de composantes connexes au-delà d’une composante principale, normalisé par le nombre de positions effectivement localisées. Il déclenche l’examen, mais n’impose aucun nombre de composantes par chiffre.
- **Part des pixels dans les fragments secondaires** : pondère la fragmentation par sa surface, afin qu’un fragment minuscule ne pèse pas comme une silhouette entière.
- **Validité structurelle Otsu** : tous les groupes doivent être exploitables; les garde-fous géométriques existants, l’absence de composante non attribuée et les contraintes déjà présentes sur la couverture restent requis.
- **Conservation des pixels** : l’alternative doit conserver au moins 90 % des pixels du masque courant et rester entre 0,85× et 1,75× de sa couverture. Ces bornes proportionnelles refusent une alternative qui retirerait une part importante de l’encre ou changerait excessivement la couverture.

Si le masque courant échoue aux contrôles structurels, le secours Otsu V1.2 reste inchangé. S’il est valide, Otsu n’est sélectionné que s’il réduit à la fois le nombre relatif de composantes excédentaires et la part de fragments secondaires, tout en respectant les garde-fous de pixels. Sinon, le masque courant est conservé. La règle est isolée sous `adaptive-quality`; `adaptive` conserve le comportement V1.2 et demeure la valeur par défaut.

Sur les rasters examinés, les deux champs valides mais fragmentés (indices 11 et 12) passent de respectivement 23 et 18 composantes à six avec Otsu. Le contrôle qualité les sélectionne sans consulter leur reconnaissance. Les champs déjà invalides (indices 19 et 20) continuent d’utiliser le secours V1.2. Les 32 autres champs conservent le masque courant.

## Résultats — 36 scores, 18 captures

Réglages : représentation native, corpus scores, exclusion de la capture source, tolérance de déplacement d’un pixel et moyenne des trois meilleures références par classe. Aucun chiffre n’a été accepté à tort.

| Masque | Meilleurs candidats corrects | Acceptés à 0,025 | 0,020 | 0,015 | 0,010 | 0,005 | Champs exacts à 0,010 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Actuel | 207/216 | 184 | 188 | 201 | 206 | 206 | 33/36 |
| Canal vert + Otsu | 216/216 | 193 | 202 | 213 | 216 | 216 | 36/36 |
| Adaptatif V1.2 | 216/216 | 192 | 196 | 210 | 215 | 215 | 35/36 |
| Adaptatif qualitatif V1.4 | 216/216 | 192 | 197 | 211 | 216 | 216 | 36/36 |

Le V1.4 conserve les 216 meilleurs candidats corrects; aucun autre champ ne perd de chiffre accepté par rapport à V1.2 aux seuils testés. Sur `312607`, la décision passe de `312?07` à `312607` à partir de 0,020. Le score adverse du même échange reste exact avec les deux masques, mais ses similarités sont également améliorées avec Otsu.

## Corpus historique — 10 scores

| Masque | Meilleurs candidats corrects | Acceptés à 0,025 | 0,020 | 0,015 | 0,010 | 0,005 |
|---|---:|---:|---:|---:|---:|---:|
| Actuel | 54/60 | 46 | 49 | 53 | 54 | 54 |
| Canal vert + Otsu | 60/60 | 50 | 55 | 60 | 60 | 60 |
| Adaptatif V1.2 | 60/60 | 53 | 56 | 60 | 60 | 60 |
| Adaptatif qualitatif V1.4 | 60/60 | 53 | 56 | 60 | 60 | 60 |

Les deux champs historiques fragmentés étaient déjà récupérés par le secours V1.2; V1.4 n’altère donc pas ces résultats. Aucun chiffre n’est accepté à tort.

## Performances et limites

Sur ce runner, les masques, l’extraction et la comparaison des 36 champs ont pris environ 0,86 s avec le masque actuel, 1,00 s avec Otsu, 1,00 s avec l’adaptatif V1.2 et 1,00 s avec l’adaptatif qualitatif. La moyenne V1.4 est d’environ 27,8 ms par champ, contre 27,7 ms avec V1.2. Les dix champs historiques prennent environ 0,21 s par stratégie. Ces chiffres ne sont pas des mesures Safari iOS. Les rapports portent sur les rasters de champs déjà localisés : ils ne constituent pas une nouvelle validation des localisateurs ni de captures inédites. L’amélioration est établie sur les corpus disponibles uniquement; la prochaine vérification réelle doit porter sur Athena contre Synergia et Athena contre Inumanos Elite.
