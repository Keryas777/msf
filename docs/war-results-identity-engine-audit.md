# Moteur Identité MSF — audit initial et protocole de validation

Branche : `work/identity-engine-unicode-color-audit`. Source : `docs/war-results-identity-engine.js` sur `main` au 19 novembre 2026.

## Périmètre et architecture

`analyzeRegion(source, rect, recognize, options)` accepte une image, une région et une fonction OCR injectée. Il ne localise pas les noms et n'utilise ni score, ni rang, ni trophées. En revanche `identityText(value, side)` retire le préfixe LoSP lorsque `side === "local"` ; cette règle métier doit migrer vers l'appelant dans une évolution compatible.

La lecture principale est PSM 11 sur un crop agrandi 2× (plafond 4096×1024). Le repli PSM 7 n'est effectué que si la lecture est vide ou sa confiance < 35. Le seuil d'arbitrage contradictoire est 30 points ; les alternatives et l'incertitude sont conservées. Les couleurs proviennent d'un crop RGB non agrandi, plafonné à 1400×520. Les segments proches sont fusionnés à une distance RGB <= 20.

## Taxonomie des erreurs et mécanismes possibles

| Classe | Mécanisme observable dans le code | Diagnostic à mesurer |
| --- | --- | --- |
| Glyphes / chiffres | Confusion du modèle `eng` | Distance d'édition et matrice de confusion lettres/chiffres |
| Unicode / exposants / stylisations | Modèle OCR insuffisant ; `graphemes` fusionne seulement les marques combinantes, pas les séquences ZWJ | Égalité Unicode stricte, code points, graphemes |
| Ponctuation / espaces | `clean` contracte tous les espaces ; l'arbitrage compare les lectures en NFKC minuscules | Insertions/suppressions ponctuation et espaces |
| Contradictions | PSM 7 conditionnel ; conflit conservé sans choix si écart < 30 | Taux de conflits, précision du choix et abstention |
| Reconnaissance partielle | Absence de comparaison de couverture géométrique des lectures | Longueur, boîtes OCR, bords coupés |
| Couleurs | `dominantColor` échantillonne tous les pixels suffisamment lumineux dans les boîtes, y compris du fond | Couverture des pixels réellement textuels, exactitude des couleurs |
| Transitions | Répartition uniforme de la largeur du mot entre ses graphèmes | Écart des frontières de transition |
| Alignement texte/couleur | Association des boîtes par nombre de tokens, puis repli uniforme sur la largeur de l'encre | Taux d'alignement exact, cas sans boîtes |
| Préfixe LoSP | Suppression `side:local` dans le moteur | Compatibilité des appelants après migration |

Ces mécanismes sont des hypothèses techniques, pas des erreurs quantifiées sur les 28 images : aucune image identifiable ne doit être publiée dans le dépôt.

## Priorités proposées

1. **P0 :** corpus local privé commun (guerre + classements), avec partitions développement/validation et mesures reproductibles ; protéger les corrections manuelles et l'API existante.
2. **P1 :** conserver un texte visuel non destructif et une normalisation séparée ; mesurer la gestion des graphèmes complexes ; ajouter des diagnostics de couverture des boîtes.
3. **P1 :** améliorer l'alignement à partir de boîtes de symboles/caractères lorsqu'elles existent, sans inventer de positions ; conserver l'incertitude sinon.
4. **P2 :** comparer PSM 6/7/11, 2×/3× et prétraitements sur chaque catégorie, en mesurant la latence Safari ; ne jamais sélectionner une variante sur le seul total global.
5. **P2 :** comparer les masques de premier plan et la segmentation colorimétrique, avec mesure des frontières multicolores.
6. **P3 :** étude de faisabilité d'un autre OCR uniquement après comparaison du poids, du chargement, des dépendances, de la mémoire et de Safari iOS.

## Protocole

Pour chaque crop privé : référence visuelle Unicode exacte, segments RGB attendus, source guerre/classement utilisée seulement pour stratifier le rapport, dimensions, SHA-256 local, temps, texte OCR, alternatives, confiance, incertitudes et segments. Séparer les partitions par identité de nom et, si possible, par session de capture pour éviter les fuites. Comparer les mêmes images avec les mêmes conditions et présenter les régressions individuelles sans exposer les noms ni les images sur GitHub.

Mesures : exactitude stricte ; exactitude après normalisation ; distance d'édition par graphèmes ; précision/rappel des symboles et ponctuations ; exactitude des couleurs par caractère ; précision des frontières multicolores ; latence médiane/P95 ; fréquence d'abstention et qualité de calibration.

## Baseline historique fournie (non réexécutée)

PR #704, 28 crops manuels : strict 7/28 ; normalisé 9/28 ; caractères 80,4 % ; segments 46 ; transitions multicolores correctes 2/4. Les variantes PSM 6 et 7 isolées ainsi que l'agrandissement 3× ont chacune atteint 8/28 stricts dans des essais antérieurs, sans justifier leur adoption générale.

## Garde-fous de livraison

Ne pas modifier les localisateurs, les moteurs Numérique/Résultat, ni les données identifiables. Pas de nouveau backend ou framework. Toute évolution algorithmique doit avoir des tests unitaires, une comparaison avant/après sur validation privée et une vérification Safari iOS. Ne pas fusionner avant cette validation.

## Étape expérimentale — références natives et segmentation (6 décembre 2026)

L'extracteur hors ligne `experiments/war-result-recognition/tools/extract_identity_pack.py` est spécifique à MSF 10.5.0 / Unity 6000.0.67f1. Il vérifie l'empreinte de sharedassets1.assets, les tables, les dimensions et les correspondances; il accepte une archive WebData brute ou gzip. Python 3 et lz4 sont nécessaires uniquement pour cet outil, jamais pour la Web-app.

Usage hors dépôt : `python experiments/war-result-recognition/tools/extract_identity_pack.py /private/msf-10.5.0.data.gz /private/identity-pack.json`. Le résultat contient trois packs locaux au format accepté par createGlyphLibrary. Ne pas publier les packs, les atlas, les polices ni les captures. Des références supplémentaires peuvent être fournies par l'appelant sans modifier le matcher. Les packs CDN externes sont facultatifs.

À SDF >= 128 : Regular 567/573, Medium 565/571, Bold 566/571; total 1698 silhouettes non vides. Toutes acceptées par le descripteur 24 x 24. Les entrées vides sont exclues de la bibliothèque de silhouettes (pas de prédiction d'espacement).

Test Node v22 sur les fonctions glyphDescriptor et createGlyphLibrary copiées à l'identique du moteur de la branche (empreinte FNV-1a 8ea391a3 du bloc, contrôlée avant exécution). Aucun résultat iOS ou capture réelle. Seuils inchangés minScore=0.90, minMargin=0.04.

| Graisse exclue entièrement | Correct | Faux | Ambigu | Score faible | Vérité dans top 5 |
|---|---:|---:|---:|---:|---:|
| Regular (567) | 4 | 14 | 51 | 498 | 458 |
| Medium (565) | 6 | 34 | 63 | 462 | 402 |
| Bold (566) | 3 | 19 | 26 | 518 | 219 |
| Total (1698) | 13 | 67 | 140 | 1478 | 1079 |

Contrôle d'intégrité avec les mêmes références autorisées : 1177 propositions exactes, 521 abstentions ambiguës, 0 fausse proposition. Ce contrôle n'est PAS une mesure de généralisation. La validation par graisse exclue montre une faiblesse majeure; ne pas adopter les propositions sans comparaison sur captures. Le script benchmark_identity_pack.cjs permet de répéter les mesures avec le moteur du dépôt.

analyzeGlyphCandidates fournit les projections verticales et leurs bornes, couleurs RGB quantifiées sur le masque, candidats du matcher et avertissements. La séparation repose sur les colonnes vides : accents déportés, ligatures, glyphes contigus, lignes multiples, espaces et traits italiques restent des limitations. Aucun résultat de cette voie ne remplace l'OCR normal. Les fonctions sont expérimentales et ne nécessitent aucune interface concurrente.

Contrôles synthétiques : 36 assertions nouvelles et 39 assertions historiques exécutées avec le code du moteur dans un isolate JS et une implémentation d'assertions minimale. Ce n'est pas une exécution de la suite Node complète. La validation Safari et la comparaison sur captures privées restent à faire.

## Étape expérimentale — séparation forme et typographie (7 décembre 2026)

Deux stratégies opt-in de createGlyphLibrary().match(ref, { strategy }) :
- baseline : Dice × similarité de proportions (défaut conservé) ;
- soft-aspect : Dice × similarité de proportions ^ 0,25 ;
- tolerant-shape : (0,25 × Dice + 0,75 × similarité symétrique des distances aux pixels d'encre) × similarité de proportions ^ 0,2. Distance de Chebyshev plafonnée à 4 pixels du descripteur 24 × 24. Les glyphes Unicode visuellement identiques restent en concurrence, sans choix arbitraire.

Les variantes retournent séparément typography : proportions observées, densité d'encre et candidats de police conditionnels au meilleur caractère, classés selon le score baseline. Aucun diagnostic ne confirme une police ni une inclinaison réelle. Les scores ne sont pas des probabilités. Les seuils de proposition (0,90 / marge 0,04) sont repris uniquement à titre comparatif, sans calibration.

Réextraction locale depuis le fichier Unity : 567 Regular, 565 Medium, 566 Bold (1698). Calcul indépendant des mêmes descripteurs et formules avec Python/NumPy/SciPy en float64, sur la totalité des 1698 glyphes, une graisse entière retirée à chaque tour. Les trois variantes ont été comparées sur le même corpus de développement (pas un corpus indépendant). La référence native et les requêtes partagent le même build Unity ; il ne s'agit pas de généralisation sur des captures. Les chiffres baseline reproduisent ceux de l'étape précédente. Le script Node du dépôt accepte les trois stratégies ; la comparaison native ci-dessous n'a pas été exécutée à travers ce script Node dans cette session.

| Stratégie | Meilleur candidat exact | Vérité top 5 | Propositions exactes | Propositions fausses | Abstentions |
|---|---:|---:|---:|---:|---:|
| baseline | 495 | 1079 | 13 | 67 | 1618 |
| soft-aspect | 1030 | 1550 | 100 | 50 | 1548 |
| tolerant-shape | 971 | 1531 | 216 | 13 | 1469 |

Test de robustesse distinct : inclinaison artificielle de pente +0,2 (environ 11,3 degrés) de chaque masque original, avec références originales de toutes les graisses disponibles, donc même source. Pas une police italique réelle et pas une validation indépendante.

| Stratégie | Meilleur candidat exact | Vérité top 5 | Propositions exactes | Propositions fausses | Abstentions |
|---|---:|---:|---:|---:|---:|
| baseline | 345 | 712 | 10 | 9 | 1679 |
| soft-aspect | 506 | 1040 | 23 | 0 | 1675 |
| tolerant-shape | 429 | 912 | 57 | 9 | 1632 |

Reproduction via `node experiments/war-result-recognition/tools/benchmark_identity_pack.cjs /private/identity-pack.json tolerant-shape --shear` (remplacer le nom de stratégie pour les comparaisons). Le test Node reste à exécuter sur le pack dans un environnement disposant du dépôt et du pack privé. Les chiffres ci-dessus résultent du calcul indépendant, pas d'une mesure navigateur. Pas de choix définitif de stratégie ; soft-aspect est meilleur en classement, tolerant-shape produit davantage de propositions exactes avec moins de fausses propositions sur le test inter-graisses. Les italiques nécessitent une correction spécifique de pente, à comparer sans perdre les distinctions Unicode.

Vérifications : 61 assertions expérimentales et 39 historiques exécutées sur la source JavaScript du moteur avec l'isolat JS et une implémentation d'assertions minimale. Suite Node complète, mesures de latence Safari, captures réelles, intégration laboratoire et resynchronisation main encore à faire. Aucune modification du parcours OCR normal, du laboratoire ni des deux autres moteurs.
