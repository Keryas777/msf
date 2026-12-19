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

## Étape expérimentale — correction d'inclinaison (7 décembre 2026)

La stratégie opt-in `shear-tolerant` conserve le descripteur original et ajoute quatre hypothèses de correction par translation entière de chaque ligne du raster natif (pentes -0,1, +0,1, -0,2, +0,2, environ ±5,7° et ±11,3°). Pas de découpe des pixels de premier plan, pas de mutation du raster initial. La correction est effectuée avant la normalisation 24 × 24. Les variantes trop grandes, inutiles ou non représentables sont ignorées et diagnostiquées. Une pénalité de 0,025 pour toute correction non nulle évite de préférer un redressement pour un gain minime. Les seuils 0,90 / 0,04 restent non calibrés.

Chaque candidat peut conserver la pente de correction, son score original et son score corrigé avant pénalité. La typographie conserve proportions et densité initiales, candidats de police classés selon le score baseline non corrigé, et une indication d'inclinaison conditionnelle au meilleur candidat. Cette dernière porte toujours classification=undetermined et uncertain=true. Une correction géométrique ne prouve ni l'italique ni le code Unicode. Le classement reste par texte exact, non par forme ou police. Les candidats Unicode identiques visuellement restent ambigus. Le défaut baseline et le parcours OCR existant ne changent pas.

Réextraction locale vérifiée depuis msf-10.5.0.data.gz : 567 Regular, 565 Medium, 566 Bold. Comparaison numérique indépendante Python/NumPy/SciPy des mêmes formules et du même arrondi de décalage sur le corpus complet. Tri stable des scores arrondis à 13 décimales pour neutraliser les différences numériques de calcul matriciel ; les résultats de classement sur égalité quasi exacte peuvent différer du JS. Les résultats tolerant-shape reproduisent les mesures historiques de contrôle. Les transformations ne sont pas un rendu authentique de TextMesh Pro. Les références et les requêtes partagent le même build Unity ; les résultats « même source » sont un contrôle de transformation, non une mesure de généralisation. La pente +0,2 était déjà présente au benchmark précédent ; -0,2 et +0,15 testent les deux directions et une pente non incluse dans la grille.

| Cas (1698 glyphes chacun) | Stratégie | Top 1 | Top 5 | Exact | Faux | Abstention |
|---|---|---:|---:|---:|---:|---:|
| Droit, même source | tolerant-shape | 1565 | 1698 | 628 | 0 | 1070 |
| Droit, même source | shear-tolerant | 1565 | 1698 | 628 | 0 | 1070 |
| Droit, graisse exclue | tolerant-shape | 971 | 1531 | 216 | 13 | 1469 |
| Droit, graisse exclue | shear-tolerant | 971 | 1531 | 213 | 13 | 1472 |
| +0,2, même source | tolerant-shape | 429 | 912 | 57 | 9 | 1632 |
| +0,2, même source | shear-tolerant | 1560 | 1698 | 624 | 0 | 1074 |
| +0,2, graisse exclue | tolerant-shape | 337 | 746 | 20 | 10 | 1668 |
| +0,2, graisse exclue | shear-tolerant | 962 | 1524 | 128 | 13 | 1557 |
| -0,2, même source | tolerant-shape | 403 | 866 | 50 | 3 | 1645 |
| -0,2, même source | shear-tolerant | 1560 | 1698 | 624 | 0 | 1074 |
| +0,15, même source | tolerant-shape | 646 | 1232 | 97 | 8 | 1593 |
| +0,15, même source | shear-tolerant | 1323 | 1660 | 237 | 0 | 1461 |

La correction améliore fortement la résistance à l'inclinaison, mais retire trois propositions exactes sur glyphes droits avec graisse exclue et ajoute trois fausses propositions sur glyphes inclinés avec graisse exclue. Ne pas adopter globalement la stratégie. Comparer les coûts sur Safari et étudier une activation conditionnelle après segmentation. Une rotation ou un véritable alphabet italique Unicode ne se réduit pas à une cisaille.

Reproduction avec le script Node du dépôt : `node experiments/war-result-recognition/tools/benchmark_identity_pack.cjs /private/identity-pack.json shear-tolerant --shear` ; comparer à tolerant-shape. La comparaison native ci-dessus a été réalisée via le calcul indépendant Python, pas par exécution intégrale de ce script Node.

Tests : 87 assertions expérimentales et 39 historiques exécutées sur la source JavaScript réelle dans l'isolat JS avec assertions minimales ; tests de redressement dans les deux sens, conservation du raster, glyphes droits, ambiguïté Unicode, exclusion de source, petits glyphes et segmentation. Syntaxe du script de benchmark vérifiée. Suite Node complète, validation réelle Safari, comparaison de captures privées et resynchronisation de la branche encore nécessaires. Pas de modification du laboratoire commun ni des autres moteurs, ni publication des références natives.

## Étape expérimentale — segmentation assistée par reconnaissance

Nouvelle API indépendante compareGlyphSegmentations(imageData, library, options). Elle conserve les projections et le parcours normal existants. Pour chaque bande de colonnes occupées, elle compare le groupe intact, une partition en composantes connexes à 8 voisins (avec rattachement prudent des petites marques si un seul groupe de base est plausible), et quelques coupures verticales à faible nombre de connexions traversées. Les alternatives assignent chaque pixel de premier plan une fois et une seule. Les boîtes peuvent se chevaucher pour des composantes disjointes ; la couleur est calculée sur les pixels assignés et non sur la boîte entière.

Le score de partition est la moyenne des meilleurs scores de glyphes moins une pénalité expérimentale (0,025 par composante supplémentaire ; 0,035 + 0,02 × connexions/hauteur pour une coupure). Un meilleur découpage ne devient qu'une préférence diagnostique si tous les scores sont disponibles, le gain sur le second est >= 0,05, tous ses glyphes ont une proposition et le budget n'est pas épuisé. Aucun résultat n'est confirmé ; aucune reconstruction automatique du nom. Les métriques d'avance des fontes natives ne sont pas encore utilisées.

Coût borné par défaut : 96 bandes, 48 appels au matcher, quatre coupures par bande, six bases pour une partition par composantes ; limites configurables et diagnostics d'épuisement. Cela limite les appels mais ne garantit pas la latence iOS avec une grande bibliothèque. Pas d'optimisation ou d'intégration au laboratoire commun dans cette étape. Stratégie de comparaison par défaut pour cette nouvelle API : tolerant-shape ; le matcher historique et la segmentation précédente gardent leurs propres valeurs par défaut.

Contrôles exécutés sur le code relu depuis GitHub, dans l'isolat JS :
- 119 assertions expérimentales et 39 historiques (assertions minimales, pas une exécution Node complète).
- Deux caractères synthétiques L et Γ dont les intervalles en x se chevauchent : la projection forme une seule bande de 20 pixels, les deux composantes disjointes donnent deux glyphes de 10 pixels, couleurs #ff0000 et #0000ff, propositions L et Γ. Score non découpé 0,626709 ; partition par composantes 0,975 ; préférence expérimentale components.
- Deux O synthétiques reliés par un pixel : 25 pixels, une composante, deux coupures candidates à score égal 0,848018 contre 0,722828 non découpé. Chaque coupure conserve 25 pixels (12+13 ou 13+12) mais ne donne qu'une proposition O et une abstention. Aucune préférence. La séparation des lettres réellement jointives reste incomplète.
- Limites de bandes et appels, bibliothèque vide, raster vide, conservation de l'encre et absence de préférence sur comparaison incomplète testées.
- Préfixe de code du moteur de production strictement identique à main au moment du contrôle (jusqu'au bloc expérimental).

Ces fixtures synthétiques utilisent des références de même forme. Elles ne constituent ni un benchmark Ultimus ni une validation de captures MSF. Restent nécessaires : segmentation des ligatures et coupures obliques, rattachement de marques déportées, usage des avances natives et contexte de ligne, benchmark sur noms complets synthétiques puis captures privées, calibration, latence Safari, synchronisation avec main et intégration coordonnée au laboratoire.

## Étape expérimentale — corpus synthétique de noms complets

Nouvel outil hors ligne `experiments/war-result-recognition/tools/benchmark_identity_words.cjs`. À partir des packs privés produits par l'extracteur, renderWord utilise les métriques [largeur, hauteur, bearingX, bearingY, avance] et les silhouettes SDF binaires. Il compose une ligne sur fond constant, avec échelle, approche, cisaillement global et palette RGB configurables. Chaque pixel visible est associé à un glyphe de vérité terrain ; si les silhouettes se recouvrent, le dernier glyphe peint possède le pixel et les collisions sont comptabilisées. L'outil ne reproduit ni l'anticrénelage TMP, ni le crénage par paire, ni les effets des matériaux. Les espaces utilisent une avance synthétique de 12 unités et sont exclus du score de séquence, car le moteur ne les reconstruit pas encore.

Matrice de 10 noms (LoSP, Nova, Écho, IIO, OO, WIM, AΩ-7, iïé, Lo SP, éL), 3 graisses, 6 géométries : 180 cas prévus par campagne sur le pack complet. Comparaison analyzeGlyphCandidates et compareGlyphSegmentations, en sélectionnant la partition préférée seulement si elle est disponible, sinon le groupe intact. Mesures : nombre de glyphes correct, séquence de propositions exacte, séquence top 1, couverture top 5, correspondance des couleurs et IoU des boîtes. Les mesures par position et couleur ne sont calculées que si le nombre de glyphes est correct ; cela n'est pas une validation pixel à pixel de l'appartenance. Les diagnostics enregistrent les pixels visibles attendus, les collisions, les cas non résolus et le budget.

Réextraction locale du pack : 1698 références avec métriques, trois graisses. Empreinte du fichier source SHA-256 8263126da3a767f42d3306d9f7045f98aeab8d5ff69014cf8a194ac1f88c2c2d. Le code JavaScript réel du dépôt (moteur blob afa0aac63043c05cfd8f3aa4e54d209680408278, benchmark blob 8f0985125be9da6fc317daa6d1489231cd228161 avant ajout de l'option CLI pilot) a été exécuté dans un isolat JS sur un sous-ensemble de 21 références natives, sept caractères I,L,O,P,S,o,é dans les trois graisses. Transfert des masques par RLE de lignes et vérification de leur empreinte FNV-1a individuelle. Aucun masque ni pack n'a été publié. Cinq noms sont disponibles dans le pilote, donnant 90 cas par campagne. La bibliothèque contient 21 références en même source, 14 en graisse exclue ; les deux campagnes ont été exécutées avec tolerant-shape. Le corpus complet de 1698 candidats n'a pas été exécuté avec le moteur du dépôt dans cette session : pack natif dans le conteneur local, code distant accessible via le connecteur, pas de téléchargement direct du dépôt dans ce conteneur.

| Scénario (15 lignes chacun) | Nombre de glyphes correct (chaque segmentateur) | Séquence proposée exacte même source | Séquence proposée exacte graisse exclue |
|---|---:|---:|---:|
| Normal monochrome | 15 | 5 | 3 |
| Normal multicolore | 15 | 5 | 3 |
| Demi-échelle | 15 | 5 | 3 |
| Approche -3 | 15 | 5 | 3 |
| Approche -7 multicolore | 0 | 0 | 0 |
| Inclinaison +0,2 / approche -3 multicolore | 0 | 0 | 0 |
| Total | 60/90 | 20/90 | 12/90 |

Les deux segmentateurs ont donné les mêmes résultats sur ce pilote. Même source : 128/180 propositions exactes parmi les glyphes alignés, 60/90 séquences top 1 exactes. Graisse exclue : 104/180 propositions exactes parmi les glyphes alignés, 30/90 séquences top 1 exactes. Chaque campagne comporte 270 glyphes attendus, 180 alignés, 180/180 couleurs exactes parmi ces glyphes alignés, IoU moyenne des boîtes 1, 60/90 séquences entièrement couvertes en top 5. Les 30 lignes difficiles échouent géométriquement. Dans chaque campagne, les 15 cas d'approche -7 présentent des collisions d'encre, alors que les 15 cas italiques rapprochés n'en présentent aucune : la projection commune est liée au chevauchement horizontal et non à une occlusion réelle. Tous les pixels visibles attendus sont détectés dans 90/90 cas de chaque campagne. Pas de progrès end-to-end mesuré de la nouvelle partition ; le problème majeur est la séparation du texte incliné et rapproché. Les résultats d'un sous-ensemble fermé ne sont pas un taux de reconnaissance MSF et ne peuvent pas être comparés directement aux benchmarks à 1698 candidats.

Reproduction du pilote : `node experiments/war-result-recognition/tools/benchmark_identity_words.cjs /private/identity-pack.json tolerant-shape same-source --pilot` puis `held-out --pilot`. Sans --pilot : corpus complet. L'option pilot a été ajoutée après le calcul, pour reproduire exactement le filtrage des sept caractères. Aucune modification du moteur dans cette étape. Tests du générateur : 27 assertions, en plus des 119 expérimentales et 39 historiques (exécution JS isolée avec assertions minimales ; suite Node réelle et Safari non exécutées).

Priorité suivante : corriger l'inclinaison à l'échelle de la ligne avant de segmenter, en conservant une correspondance vers les pixels RGB originaux, puis comparer sur les mêmes géométries. Pour les collisions réelles, utiliser des hypothèses de frontières et d'avances typographiques, sans inventer des pixels masqués. Exécuter le corpus complet avant de calibrer les seuils ou de choisir une stratégie. Branche toujours en brouillon, aucun changement des localisateurs, du laboratoire ou de la production.

## Étape expérimentale — redressement global avant segmentation

Nouvelle API compareLineShears(imageData, library, options), distincte des voies existantes. Le masque est calculé une seule fois dans le repère original. Pour chaque pente de correction 0, ±0,1, ±0,2, une translation entière des lignes est appliquée aux indices des pixels de premier plan, sans interpolation ni second seuillage. Les projections sont calculées dans le repère redressé, tandis que les couleurs et les boîtes originales sont calculées à partir des indices de pixels source. Chaque résultat fournit correctedBounds, bounds (source) et rowOffsets permettant de reconstituer la correspondance x_corrigé = x_source + rowOffsets[y]. Chaque hypothèse évaluée conserve tous les pixels de premier plan et ne modifie pas le raster source.

Score de ligne : moyenne des meilleurs scores de glyphes pondérée par le nombre de pixels, moins 0,015 pour toute correction non nulle. Une correction est préférée seulement si toutes les hypothèses sont évaluées, le gain sur la ligne non corrigée atteint 0,025 et l'écart au deuxième score atteint 0,01. Sinon, maintien du scénario non corrigé. Les seuils restent expérimentaux, la préférence est toujours incertaine ; le score n'est pas une probabilité ni une confirmation d'italique. Limites : 96 appels au matcher, 96 régions par défaut, plafond d'un million de positions pour le repère transformé, maximum 256 appels configurable. La correction globale utilise actuellement la projection simple, pas la recherche de coupures par composantes. Les deux segmentateurs antérieurs et la voie OCR normale restent inchangés.

Le benchmark de noms inclut désormais lineShear en plus de projection et partition, avec pente retenue, préférence, budget et conservation du premier plan. Réextraction vérifiée cette session depuis msf-10.5.0.data.gz : SHA-256 8263126da3a767f42d3306d9f7045f98aeab8d5ff69014cf8a194ac1f88c2c2d ; mêmes 1698 références (567/565/566). Pilote identique à la précédente campagne (21 références I,L,O,P,S,o,é, 14 en graisse exclue ; transfert RLE et contrôle FNV-1a des 21 rasters). Exécution réelle des blobs JavaScript 503ac177f1c3d1d5913e1b8f40c2bc16aea97872 (moteur) et bff6e6a86eb145958b79cbb1146a1bc0e358ff0d (benchmark) dans l'isolat JS. 90 lignes par campagne ; tolerant-shape. Le pack complet n'est pas exécuté dans le matcher (accès réseau au dépôt impossible dans le conteneur local).

| Mesure (90 lignes, 270 glyphes attendus) | Projection / partition même source | Redressement même source | Projection / partition graisse exclue | Redressement graisse exclue |
|---|---:|---:|---:|---:|
| Nombre de glyphes correct | 60 | 71 | 60 | 71 |
| Séquence proposée exacte (hors espaces) | 20 | 23 | 12 | 14 |
| Séquence top 1 exacte | 60 | 71 | 30 | 35 |
| Séquence couverte en top 5 | 60 | 71 | 60 | 71 |
| Glyphes alignés | 180 | 211 | 180 | 211 |
| Propositions glyphes exactes parmi alignés | 128 | 148 | 104 | 120 |
| Couleurs exactes parmi alignés | 180 | 211 | 180 | 211 |
| IoU moyenne des boîtes alignées | 1 | 1 | 1 | 1 |

Dans chaque campagne : les 60 lignes droites sans collision précédemment correctes gardent toutes la pente 0 et les mêmes résultats. Les 15 lignes inclinées à +0,2 sans collision sélectionnent toutes la correction -0,2 ; 11/15 obtiennent le nombre correct de glyphes (contre 0/15), soit 31 glyphes alignés supplémentaires avec couleurs exactes et IoU 1. Les quatre cas restants n'ont pas encore le nombre correct de glyphes. Les 15 lignes droites fortement jointives avec collisions restent toutes en échec géométrique ; une choisit à tort une correction +0,2, ce qui empêche d'affirmer que la détection d'italique est fiable. Ne pas adopter globalement la stratégie. Toutes les hypothèses ont été évaluées dans les 180 lignes (90 par campagne), toutes préservent les pixels visibles attendus. Maximum observé 18 appels au matcher pour la nouvelle voie dans ce pilote ; aucune extrapolation de latence à Safari ni au pack complet.

Le corpus est synthétique, fermé à sept caractères, avec styles issus du même build ; les propositions ne constituent pas une mesure de reconnaissance sur captures MSF. Reproduction avec `node experiments/war-result-recognition/tools/benchmark_identity_words.cjs /private/identity-pack.json tolerant-shape same-source --pilot` et `held-out --pilot`. Les campagnes complètes, captures privées, validation Safari et resynchronisation restent à faire.

Tests ciblés : conservation des pixels et du raster, pente opposée dans les deux sens, couleurs, correspondance inverse des indices, ligne droite, bibliothèque vide, budget et intégration au benchmark. Priorité suivante : étudier les quatre échecs inclinés (phase de l'arrondi des translations, composantes après correction), puis les collisions physiques et les avances typographiques, en conservant ce pilote comme référence. Aucun changement de production ni publication des références natives.

## Étape expérimentale — raffinement de phase du redressement global

Le décalage entier de chaque ligne dépend de l'origine de l'arrondi. Même pour une pente inverse correcte, une origine différente laisse un décalage résiduel d'un pixel sur certaines lignes. Nouvelle option refinePhases=true de compareLineShears : après la sélection d'une pente non nulle par la méthode V1, compare les phases 0,2 / 0,4 / 0,6 / 0,8 en plus de la phase initiale 0. Les décalages identiques sont dédupliqués. La pente sélectionnée par V1 ne change pas. Le meilleur score de phase est retenu uniquement si toutes les phases évaluées ont un score et si le gain atteint 0,001 ; à défaut, la phase initiale est conservée. L'option est désactivée par défaut ; aucun changement du parcours OCR normal. Pas de nouvel échantillonnage, ni de suppression de pixels. Les hypothèses et décalages restent disponibles dans phaseAlternatives et selectedPhase ; les coordonnées originales restent dans bounds.

Réextraction locale du fichier Unity vérifiée : source SHA-256 8263126da3a767f42d3306d9f7045f98aeab8d5ff69014cf8a194ac1f88c2c2d ; sharedassets1.assets SHA-256 a25dbb629c497bb7e178e37d1e49794d2ae18dade9b068d8686fb52c73a81d13. 567/565/566 références, 1698 au total ; empreintes FNV-1a des 21 masques du pilote identiques aux précédentes. Exécution du moteur blob a4f66c25c74fa6386fda5c871e4bce06c0f0ccc4 et du benchmark blob ae0cd468f126449c8b1e55b7c91fb52fb34f416a dans l'isolat JS, en tolerant-shape. Même pilote de 90 lignes par campagne (21 références, 14 en graisse exclue).

| Mesure (90 lignes) | V1 même source | V2 même source | V1 graisse exclue | V2 graisse exclue |
|---|---:|---:|---:|---:|
| Nombre de glyphes correct | 71 | 75 | 71 | 75 |
| Séquence proposée exacte hors espaces | 23 | 25 | 14 | 15 |
| Séquence top 1 exacte | 71 | 75 | 35 | 37 |
| Séquence couverte en top 5 | 71 | 75 | 71 | 75 |
| Glyphes alignés | 211 | 225 | 211 | 225 |
| Propositions glyphes exactes parmi alignés | 148 | 161 | 120 | 130 |
| Couleurs exactes parmi alignés | 211 | 225 | 211 | 225 |
| IoU moyenne des boîtes alignées | 1 | 1 | 1 | 1 |

Sur les 15 lignes inclinées dans chaque campagne, segmentation correcte 11/15 -> 15/15, couleurs exactes 31/31 -> 45/45, conservation des pixels dans toutes les hypothèses évaluées. Les 60 cas droits sans collision précédemment corrects restent inchangés. Les 15 cas avec collisions physiques échouent encore et la préférence d'inclinaison injustifiée sur un cas droit persiste (la nouvelle option ne change pas la sélection de pente). Maximum d'appels matcher observé 31 au lieu de 18 dans ce pilote ; aucune latence Safari mesurée. Les 180 comparaisons sont complètes. Ne pas extrapoler à la bibliothèque complète ni aux captures réelles. Reproduction : mêmes commandes --pilot que précédemment ; le rapport inclut phaseShear. Les résultats de référence V1 ont été reproduits dans la même exécution.

Tests : 251 assertions glyphes, 38 benchmark mots, 39 historiques (328 au total) sur la source JavaScript réelle, avec assertions minimales en isolat JS. Huit fixtures d'inclinaison/phase (deux sens, quatre phases), 0/8 séparations V1 -> 8/8 V2 ; conservation, couleurs, phase exacte et fallback si budget incomplet. Vérification du préfixe de production identique à main. Aucun pack privé publié, aucune fusion. Corpus complet, Safari, branche à resynchroniser et laboratoire commun restent à traiter. Les composantes après redressement et métriques typographiques dans le segmentateur n'ont pas été ajoutées à cette étape, le raffinement suffit pour les quatre échecs du pilote. Priorité suivante : lettres physiquement jointives et séparation guidée par couleur, géométrie et avances, avec tests monochromes distincts pour ne pas dépendre de la couleur.

## Étape corpus réel — classement mondial et isolation des faibles contrastes (9 décembre 2026)

Dix captures WebP 1536 × 710, IMG_5477 à IMG_5486, rangs 1–40, découpes manuelles de 430 × 42 px. Manifest privé local avec SHA-256 des sources, coordonnées et labels visuels provisoires, aucune vérité terrain Unicode ou pixel certifiée. Répartition proposée par capture : 28 noms de développement, 12 réservés (captures 5478, 5483, 5486). Tous les noms ont déjà été inspectés pour la conception : ces 12 ne sont pas un test aveugle indépendant. Ne pas publier captures ni masques. La fréquence des collisions physiques n'est pas mesurée ; priorité reportée au profit du corpus réel. La police réelle du classement n'a pas encore été identifiée.

Un premier modèle de fond uniquement horizontal, seuil bas avec propagation par voisinage, introduisait de grandes bandes parasites ; rejeté. Nouvelle option de prepareIdentityMask : maskStrategy="local-background", confirmBlankMargins=true, pour une ligne opaque avec marges inférieure (5 px) et droite (32 px) supposées libres. Médiane verticale sur les cinq dernières lignes, lissage médian horizontal sur 15 colonnes, correction RGB par ligne à partir des 32 colonnes de droite. Distance maximale RGB absolue au fond local, donc texte noir ou clair. Seuil max(plancher, min(48, médiane résiduelle + 6 × MAD + 8)), plancher 24 par défaut. Aucun effacement de composantes, aucune propagation. Les valeurs sont expérimentales. Les marges sont un prérequis, pas une preuve : la contamination détectée déclenche un avertissement, sans suppression silencieuse. Les options historiques et l'OCR de production restent inchangés.

Mesures sur les 40 régions, par comparaison NumPy/SciPy puis exécution Node des deux fonctions JS copiées à l'identique du moteur blob b89a750e6447dd2cb6e07be3f1fa2d010a3fd352 (bloc trim de 6110 caractères, FNV-1a d58cf1f vérifiée). Les comptes concordent sur les 40 cas. Le script Node complet du dépôt a été testé en fixture, mais n'a pas été exécuté directement dans le conteneur local (code distant transféré par bloc vérifié). Résultats :

| Mesure | Historique | Fond local |
|---|---:|---:|
| Pixels détectés sur les 40 régions | 127272 | 148785 |
| Pixels détectés dans les 143 premières colonnes du rang 35, zone du texte noir approximative | 163 | 1680 |
| Pixels détectés dans les 32 dernières colonnes | 0 | 0 |
| Pixels détectés dans les 5 dernières lignes | 108 | 175 |

21513 pixels ajoutés, 0 pixel de l'ancien masque retiré. Le nouveau masque retrouve visuellement le préfixe noir du rang 35, mais aucune précision/rappel pixel n'est calculable sans annotation. Le compte historique non nul (163) diffère de l'audit sur une sous-zone plus étroite ; ne pas assimiler à une récupération du texte entier. Le seuil vaut 24 sur les 40 cas : l'ajustement par bruit n'a pas changé le plancher dans ce corpus. Les 32 colonnes servent elles-mêmes à estimer le fond ; zéro détection dans cette marge n'est pas une validation indépendante. 10 régions signalent des pixels au bord ; 9 présentent des pixels dans la marge inférieure. Les recadrages sont provisoires et leur marge doit être corrigée/contrôlée avant validation. Aucun taux de segmentation, de reconnaissance ou de couleur certifiée n'est annoncé.

Reproduction privée : python experiments/war-result-recognition/tools/prepare_identity_crops.py /private/manifest.json /private/screenshots /private/crops.json ; node experiments/war-result-recognition/tools/benchmark_identity_masks.cjs /private/crops.json. Le premier vérifie les empreintes des captures, le second exécute les deux options du vrai moteur. Ne pas committer les entrées privées. Tests ciblés sur gradient, texte noir, RGB saturé, raster intact, marges et erreurs de contrat : 266 assertions glyphes, 38 mots, 39 historiques dans l'isolat JS (343). Aucun test Safari dans cette étape. Priorité suivante : corriger les recadrages, annoter des glyphes réels et identifier objectivement la police native parmi les références disponibles, puis comparer segmentation/matcher sur les images réelles. La branche reste en brouillon, pas de fusion ni publication.

## Étape multipolice — extension des atlas et première calibration réelle (11 décembre 2026)

Reprise après interruption : au début de la session, la PR ne contenait que l'extracteur Ultimus et les travaux précédents sur les masques. Aucun résultat multipolice n'était encore enregistré.

Extraction locale de l'archive WebGL MSF 10.5.0 (Unity 6000.0.67f1), hash sharedassets1.assets a25dbb629c497bb7e178e37d1e49794d2ae18dade9b068d8686fb52c73a81d13 et resources.assets 0d9264f46a5292862cc8282ff69b8101d06b0c34f1b9f1936dc1a5e90d32b808. Quatre nouveaux atlas statiques remplis ; tables caractère/glyphe, unicité des mappings et rectangles vérifiés par lecture binaire locale.

| Police | Dimensions | Mappings | Silhouettes non vides SDF >=128 |
|---|---:|---:|---:|
| Ultimus Regular | 1024² | 573 | 567 |
| Ultimus Medium | 1024² | 571 | 565 |
| Ultimus Bold | 1024² | 571 | 566 |
| LiberationSans | 1024² | 250 | 235 |
| JapanSans70 | 512² | 170 | 170 |
| JS Synjai Normal | 256² | 87 | 87 |
| NotoSansHebrew-Regular | 256² | 87 | 87 |
| Total | | 2309 | 2277 |

941 Unicode distincts parmi les 2277 références non vides, 373 distincts nouveaux par rapport à Ultimus seul. LiberationSans contient 94 caractères ASCII visibles, les trois autres ajouts sont japonais, thaï et hébreu. Aucun caractère Mathematical Alphanumeric Symbols dans les sept collections. Certains autres atlas portant des noms de polices (NotoSans-Bold, Anton, Roboto-Bold, Oswald, Bangers, Electronic Highway Sign) sont vides ou 1×1 dans les objets inspectés ; ne pas considérer ces ressources comme des silhouettes exploitables. Les fichiers de contours TTF/OTF éventuellement disponibles sont une autre source possible, à traiter et étiqueter séparément du rendu SDF natif ; aucune preuve de la police de substitution effective pour chaque caractère du classement.

extract_identity_pack.py accepte désormais --include-fallbacks (option explicite, comportement Ultimus seul préservé) et ajoute les quatre packs avec le hash d'assets et les offsets contrôlés. Le pack reste privé. Reproduction : python experiments/war-result-recognition/tools/extract_identity_pack.py /private/msf-10.5.0.data.gz /private/identity-multipack.json --include-fallbacks. L'extraction locale équivalente a été exécutée à partir des octets sources ; le fichier Python final du dépôt n'a pas été exécuté intégralement dans le conteneur dans cette session. Les 2277 références ont toutes passé la normalisation 24×24 et le chargement effectif dans createGlyphLibrary.

Calibration supervisée : 82 glyphes, 37 labels visuels distincts, sept noms de développement aux rangs 1,13,17,29,30,33,34. Recadrages selon le manifest privé existant. Exploration du seuil local, pente et phase avec nombre attendu de glyphes connu, puis contrôle visuel des bandes et labels sur montage local. Aucun nom des trois captures réservées dans le comparatif de scores. Les réglages sont choisis par nom : ce n'est pas une validation automatique de la segmentation. Les labels sont visuels, pas un référentiel Unicode certifié. Aucun nom décoratif ni caractère de fallback non latin dans ce petit comparatif.

Comparaison numérique indépendante Python/NumPy/SciPy des descripteurs du matcher avec le caractère connu, à quatre seuils SDF ; moyenne du score tolerant-shape par famille éligible. Les trois collections non latines ne comportent pas ces labels, donc pas de score comparable pour elles.

| Seuil SDF | Ultimus Regular | Ultimus Medium | Ultimus Bold | LiberationSans |
|---|---:|---:|---:|---:|
| 96 | 0,9015 | 0,9168 | 0,8967 | 0,8543 |
| 128 | 0,8751 | 0,9253 | 0,9166 | 0,7856 |
| 160 | 0,6627 | 0,8162 | 0,9005 | 0,5713 |
| 192 | 0,4113 (8 glyphes) | 0,5127 (76 glyphes) | 0,7460 (82 glyphes) | non disponible |

À 128 : Medium meilleure correspondance pour 55/82, Bold 27/82 ; à 160 : Bold 82/82. Au seuil 96 : Medium 52, Regular 11, Bold 10, LiberationSans 9. Un seuil élevé peut rendre un glyphe vide. Les scores sont des similarités, non des probabilités ; le résultat dépend du seuil et de la préparation. Ultimus Medium à 128 est un bon point de départ sur ces noms classiques, pas une identification exclusive ni définitive de la police de MSF.

Test de classement non filtré par label sur les 82 glyphes déjà isolés, seuil SDF 128, stratégie tolerant-shape, minScore 0,90, minMargin 0,04 : 49 top1, 76 top5, 2 propositions exactes, 0 erronée, 80 abstentions, identiques en Ultimus seul (1698 références) et sept collections (2277 références). Les calculs indépendants ont été confirmés par exécution Node du bloc matcher copié à l'identique du moteur de branche blob b89a750e6447dd2cb6e07be3f1fa2d010a3fd352, bloc trim 10702 caractères, FNV-1a 7e6e3419 vérifiée avant exécution. Le test utilise le matcher réel, mais pas la chaîne automatique complète de traitement. Les égalités et labels confusables restent non résolus. Pas d'augmentation observée des erreurs dans cet échantillon ; pas une preuve de non-régression sur toutes les écritures.

Un outil reproductible de calibration supervisée est enregistré dans experiments/war-result-recognition/tools/calibrate_identity_fonts.py (NumPy, SciPy, Pillow, lz4). Commande : python experiments/war-result-recognition/tools/calibrate_identity_fonts.py /private/msf-10.5.0.data.gz /private/identity-ranking-corpus-v1.json /private/screenshots. Les réglages par rang sont explicitement réservés au benchmark. Il reproduit la méthode du prototype indépendant ; le fichier exact du dépôt n'a pas été exécuté intégralement localement. Les références et les rasters ne sont pas committés.

Prochaine priorité : calibrer plusieurs rendus SDF sur des glyphes réels sans changer le code Unicode, mesurer les ambiguïtés et la marge de classement, exploiter des références supplémentaires pour les alphabets décoratifs (contours disponibles ou exemples empiriques confirmés), puis passer à des captures non utilisées pour la conception. Ne pas assouplir simplement les seuils pour réduire les abstentions. Conserver la distinction code Unicode / famille / poids / rendu / couleur. Aucune modification du moteur JS ni du parcours de production dans cette étape, pas de fusion, pas de déploiement. La branche est très en retard sur main : synchronisation et validation du laboratoire commun restent nécessaires. Les packs externes sont toujours facultatifs.

## Étape contours natifs et polices libres complémentaires

Les sources externes officielles ont été identifiées : https://notofonts.github.io/math/ ; https://github.com/notofonts/symbols ; https://github.com/liberationfonts/liberation-fonts. Le studio Swell Type décrit la police conçue pour MSF et commercialisée comme Ultimatum (https://swelltype.com/custom-fonts/marvel-strike-force/). L'identité exacte entre cette version commerciale et les Ultimus internes n'est pas prouvée. Aucun achat ni téléchargement de police commerciale. Téléchargement direct raw.githubusercontent.com impossible (DNS), donc utilisation des versions libres installées localement, pas des versions les plus récentes vérifiées.

generate_identity_outline_packs.py, exécuté localement (FNV-1a 4de56594, 4139 caractères, identique au code enregistré), génère des silhouettes hors ligne à partir des contours SFNT détectés dans resources.assets (SHA-256 déjà vérifié) ou de fichiers de police fournis. Il conserve nom, version, SHA-256 du fichier de police, provenance, paramètres de rendu et métriques. Les références sont binarisées avec Pillow/FreeType, 32 px et seuil alpha 128 par défaut. Paramètres ajustables ; ce n'est pas le rendu TMP. La sélection des plages Unicode est fixe ; les caractères de contrôle, marques combinantes isolées et espaces sont exclus. 17 fichiers embarqués identifiés, 12 collections de silhouettes non vides (9124 références, 1784 Unicode distincts), quatre CJK et une police emoji réservées pour un chantier ultérieur. Les six versions libres locales donnent 7025 références, 3457 Unicode distincts.

| Police externe locale | Version | Références |
|---|---|---:|
| Noto Sans Math | 2.001 | 1209 |
| Noto Sans Symbols | 2.001 | 435 |
| Noto Sans Symbols2 | 2.003 | 375 |
| Noto Sans Regular | 2.004 | 1714 |
| Noto Sans Bold | 2.004 | 1714 |
| Liberation Sans | 2.1.5 | 1578 |

996 références du bloc Mathematical Alphanumeric Symbols dans Noto Sans Math. Les Noto Sans embarqués sont version 1.04 et Liberation Sans 2.00.1 ; ne pas assimiler aux versions externes. Aucun fichier de police ni pack publié. Le nom de police et sa couverture ne prouvent pas son utilisation effective pour un glyphe MSF.

Reproduction : extraire resources.assets via read_shared_assets(raw, 'resources.assets') de extract_identity_pack.py, puis python generate_identity_outline_packs.py /private/native.json --resources /private/resources.assets ; pour les polices libres, répéter --font /chemin/local/vers/police.ttf avec les six fichiers autorisés. Générer séparément les packs SDF aux seuils 96,128,160 avec --include-fallbacks, puis réunir les trois listes JSON pour la comparaison multirendu. Ne pas dépasser 10000 références dans createGlyphLibrary. Les sources restent des entrées privées.

Benchmark réel sur les mêmes 82 glyphes supervisés que l'étape précédente. SHA-256 des dix captures vérifiés, 82 rasters régénérés depuis manifest/réglages et identiques octet pour octet dans leurs champs au corpus local précédent. Nouveau --export-queries dans calibrate_identity_fonts.py : python calibrate_identity_fonts.py /private/msf-10.5.0.data.gz /private/manifest.json /private/screenshots --export-queries /private/queries.json. Le protocole local a été reproduit ; le script distant modifié n'a pas été exécuté intégralement dans le conteneur. Nouveau benchmark_identity_library_sets.cjs : node benchmark_identity_library_sets.cjs /private/queries.json /private/sets.json, où sets est une liste d'objets {id,sources:[{path,fonts?}]} (fonts filtre les metadata.font, facultatif). Exemple sources pour le jeu SDF + décoratif : [{path:"/private/sdf128.json"},{path:"/private/external.json",fonts:["Noto Sans Math Regular","Noto Sans Symbols Regular","Noto Sans Symbols2 Regular"]}]. Smoke test réussi dans l'isolat JS. Mesures ci-dessous exécutées sous Node sur le vrai bloc matcher (FNV-1a 7e6e3419, 10702 caractères, contrôlé contre GitHub), et non par le script CLI final du dépôt.

| Collection | Références | Top1 | Top5 | Proposition correcte | Fausse | Abstention |
|---|---:|---:|---:|---:|---:|---:|
| SDF 128 | 2277 | 49 | 76 | 2 | 0 | 80 |
| Contours internes seuls | 9124 | 44 | 62 | 3 | 0 | 79 |
| Contours externes seuls | 7025 | 2 | 17 | 0 | 2 | 80 |
| SDF 128 + trois familles décoratives | 4296 | 48 | 73 | 2 | 0 | 80 |
| SDF 96/128/160 | 6690 | 43 | 70 | 2 | 0 | 80 |
| SDF multirendu + décoratives | 8709 | 43 | 70 | 2 | 0 | 80 |

Tolerant-shape, mêmes seuils 0,90/0,04, mêmes glyphes déjà isolés, labels visuels provisoires. Ne pas extrapoler aux noms complets, caractères décoratifs, nouvelles captures, ni à Safari. Les 3 collections décoratives ajoutent 2019 références mais dégradent légèrement le classement latin ; le multirendu brut dégrade aussi le classement. Les deux erreurs des seuls contours externes montrent que la couverture seule ne suffit pas. Recommandation : SDF128 demeure référence expérimentale principale pour les caractères classiques ; collections spécialisées à évaluer par des hypothèses alternatives et sur un corpus Unicode décoratif confirmé, sans fusion globale ni abaissement aveugle des seuils. Tester les variantes d'un même caractère avec une calibration appropriée et comparer l'OCR. La limite 10000 reste inchangée. Aucun changement de production, aucun changement du matcher, aucune fusion ou publication. Branche toujours en retard sur main.

## Étape caractères décoratifs — hypothèses visuelles, collections spécialisées et exposants

Seize glyphes réels sélectionnés manuellement dans sept noms de développement aux rangs 11,12,21,23,24,31,36 : deux ornements étoilés, un A cerclé, six lettres DTA surélevées, deux caractères accentués, trois tildes et deux formes ambiguës. Les captures réservées ne sont pas incluses. Découpes et seuils supervisés (85 ou 120, correction de pente -0,25 et phase 0,25, suppression des composantes de moins de 2 pixels). Les hypothèses Unicode sont provisoires, non exhaustives et ne constituent pas une vérité terrain certifiée ; en particulier la casse, les diacritiques, les petites capitales et les exposants restent ambigus. Pas de validation automatique de la segmentation.

L'inspection des cmap des 17 fichiers embarqués montre que Noto Sans Arabic Regular contient U+06DE (۞), omis du générateur initial parce qu'en dehors de ses plages. Noto Sans SC/TC/KR/JP et NotInter contiennent U+24B6 ; Noto Sans Regular/Bold et Liberation Sans contiennent U+1D2C/U+1D30/U+1D40. Génération ciblée locale de 15 silhouettes dans 9 collections, à 32 px et seuil alpha 128, sans publier les fichiers de police. Nouveau --codepoint répétable (maximum 512 scalaires explicites, sélection hachée dans l'identifiant de pack), permettant de consulter les contours CJK pour quelques caractères sans charger les milliers de glyphes. Les polices emoji restent exclues. Le prototype local équivalent a été exécuté ; la version CLI finale du dépôt n'a pas encore été exécutée intégralement.

Comparaison sous Node du bloc matcher réel (FNV-1a 7e6e3419, inchangé), tolerant-shape et seuils 0,90/0,04. Le nombre de cas ayant au moins une hypothèse visuelle dans les candidats n'est pas une exactitude Unicode.

| Collection | Références | Top 1 compatible | Top 5 compatible | Propositions non nulles |
|---|---:|---:|---:|---:|
| SDF 128 | 2277 | 5 | 9 | 0 |
| Contours internes | 9124 | 2 | 10 | 0 |
| Contours externes | 7025 | 3 | 10 | 0 |
| SDF + décoratives | 4296 | 3 | 8 | 1 |
| SDF + décoratives + sélection ciblée | 4311 | 5 | 12 | 1 |
| Sélection ciblée seule | 15 | 9 | 9 | 5 |

Les propositions non nulles sont compatibles avec les hypothèses saisies, mais non vérifiées Unicode. La sélection ciblée est définie après inspection, donc son résultat n'est pas un test de généralisation et sa marge ne peut être comparée directement à la marge d'une bibliothèque large. Les deux ornements obtiennent U+06DE en tête avec la référence embarquée Noto Sans Arabic (scores 0,8622 et 0,8509), contre °/⚙ ou des lettres grecques dans les bibliothèques précédentes. Pas d'acceptation aux seuils actuels. A cerclé U+24B6 premier dans SDF+décoratives (Noto Sans Symbols, 0,8934), non accepté. Les formes DTA produisent des confusions entre lettres latines, cyrilliques, petites capitales et caractères mathématiques ; les tildes se confondent notamment avec des traits horizontaux. Les graphies des noms les plus complexes, notamment rangs 4,9,35, restent à traiter ; les rangs 8,39 réservés ne sont pas évalués ici.

Nouvelles fonctions opt-in describeGlyphLayout(bounds, anchors) et compareGlyphCollections(reference, collections, options). La première signale une petite forme surélevée à partir d'une hauteur de référence et d'une ligne de base fournies par l'appelant ; seuils expérimentaux 0,8 et 0,25. Elle ne confirme jamais le code Unicode. Les six glyphes DTA font 17 pixels de haut ; les étendues d'encre principales utilisées comme ancres approximatives sont 25 et 32 pixels, avec bas y=33 et y=37 ; ces étendues incluent éventuellement des descendants et ne sont pas de vraies hauteurs de capitales ni de vraies lignes de base. La seconde fonction retourne indépendamment les classements de huit collections au maximum, sans arbitrage ni proposition globale (text=null). Les ambiguïtés et la provenance sont conservées ; aucune activation automatique des collections. Les 282 assertions expérimentales glyphes, 38 mots et 39 historiques (359) passent dans l'isolat JS à assertions minimales ; pas de suite Node complète ni Safari. Le parcours OCR reste intact.

Préparation reproductible : prepare_identity_decorative_queries.py /private/identity-decorative-corpus-v1.json /private/screenshots /private/queries.json ; manifest privé livré séparément avec hash des captures et hypothèses. benchmark_identity_library_sets.cjs accepte désormais des requêtes munies de hypotheses au lieu de text et rapporte la compatibilité, avec détail par glyphe et diagnostic de layout facultatif. Smoke test du nouvel outil sur fixture réussi. La campagne Node ci-dessus utilise le bloc matcher vérifié, pas le CLI final. Aucun pack ni capture publié, aucune fusion ou mise en production.

Priorité : obtenir des noms Unicode exacts par une source autorisée ou une saisie copiée (pas une transcription visuelle), étudier les caractères décoratifs à marques combinantes et les exposants en contexte, estimer automatiquement les ancres de ligne, calibrer un arbitrage inter-collections sans favoriser arbitrairement un alphabet. Tester les variantes d'épaisseur et de seuil sur les petits symboles avant de diminuer les seuils de décision. Puis valider sur captures indépendantes. Les packs externes Scopely restent facultatifs.

## Étape graphèmes composites — séquences originales et rattachement des marques (12 décembre 2026)

Trois nouvelles fonctions expérimentales, sans changement du parcours OCR normal :
- describeCompositeSequence : codepoints exacts, clé canonique NFC et décomposition NFD, base lettre et marques. Domaine volontairement limité à une lettre avec marques combinantes ; pas un segmentateur UAX #29 complet. Pas de NFKC ni assimilation de caractères visuellement proches.
- compareCompositeGlyph : regroupe les candidats visibles (top 5 par collection) par équivalence canonique, conserve chaque texte exact et sa provenance, retourne text=null et exactEncodingConfirmed=false. Les variantes absentes du top 5 ne sont pas inventées ; aucun arbitrage ou marge de groupe calibrés.
- proposeMarkAttachments : sur un masque déjà isolé et redressé, composantes à 8 voisins, hypothèses de rattachement des petites marques au-dessus/au-dessous de bases plausibles. Ancres capHeight et baseline fournies, seuils géométriques expérimentaux, écart de coût 0,12 avant préférence. Tous les pixels du masque sont attribués une seule fois à une composante, sauf retour explicite budget dépassé (128 composantes par défaut, max 256). Les préférences restent incertaines, sans fusion automatique des pixels ni reconnaissance de la séquence. Marques soudées, overlays traversants et bases elles-mêmes jointives restent non résolus.

Générateur hors ligne generate_identity_composite_packs.py : utilise Pillow/FreeType avec RAQM pour composer chaque séquence complète (sans superposition manuelle inventée), vérifie la couverture cmap de tous ses scalaires, garde les chaînes originales, hash et version de la police, métriques, paramètres de rendu et NFC. Sélection explicite bornée à 512 séquences, 16 scalaires chacune. Exécuté localement (3376 caractères, FNV-1a 3a5f008d identique au fichier GitHub). 36 séquences par police, 32 px et seuil alpha 128 : Noto Sans Regular 36, Noto Sans Bold 36, Liberation Sans 36, total 108, aucune séquence ignorée. Dix séquences avec U+0336 ou U+0338 par police. Onze paires précomposées/décomposées (Ş,Ę,İ,Ğ,É,Á,Ś,Ü,Ż,é,ï) par police : 33/33 silhouettes binaires strictement identiques après recadrage. Cela prouve l'ambiguïté visuelle de ces paires dans ces rendus, pas l'identité des formes dans toutes les conditions ni le comportement exact de TextMesh Pro. Pas de test du matcher avec les 108 références sur les captures à cette étape. Polices locales complémentaires, non preuve de leur utilisation réelle par MSF. Reproduction : python generate_identity_composite_packs.py /private/composites.json --sequences /private/sequences.json --font /chemin/police.ttf (répéter --font). Séquences testées : les 22 variantes NFC/NFD ci-dessus ; u,n,d,y,W,a,r,i,s + U+0336 ; o + U+0338 ; e + U+0301 + U+0327 dans les deux ordres ; ø, Ł. Aucun fichier de police ou pack publié.

Étude réelle sur deux captures du corpus de développement (rangs 9 et 35). Hash SHA-256 contrôlé. Rectangles de ligne élargis de 4 px en haut et 7 px en bas par rapport au manifest v1 ; masque de différence RGB locale, suppression de composantes <3 px avant cisaillement -0,25 phase 0,25 ; fenêtres supervisées et ancres approximatives (capHeight=25, baseline=35 ou 34). Huit masques transférés sous forme de lignes hexadécimales et contrôlés individuellement par FNV-1a ; exécution du moteur JS réel (blob f1142c02e3fad3c9c2a2ffa10df2d5e8ac15c51b) dans l'isolat JS.

| Région (labels visuels provisoires) | Seuil | Pixels du masque | Marques détachées avec préférence |
|---|---:|---:|---:|
| Rang 35 É noir | 24 | 183 | 1 (7 pixels) |
| Rang 35 Á noir | 24 | 235 | 1 (7 pixels) |
| Rang 35 É noir | 40 | 110 | 0 |
| Rang 35 Á noir | 40 | 160 | 0 |
| Rang 35 Ś rouge | 120 | 263 | 1 (18 pixels) |
| Rang 35 Ü rouge | 120 | 277 | 2 (15 et 13 pixels) |
| Rang 9 fenêtre point 1 | 120 | 416 | 1 (10 pixels) |
| Rang 9 fenêtre point 2 | 120 | 309 | 1 (6 pixels) |

1953/1953 pixels des huit masques fournis conservés (ne concerne pas les pixels éliminés par la préparation). Les accents noirs disparaissent au seuil 40, les bases restent visibles. Cinq marques détachées du rang 35 ont une préférence vers la base isolée attendue visuellement. Les deux points du rang 9 ont une préférence géométrique, mais une base regroupe plusieurs lettres jointives ; impossible de valider le rattachement au caractère exact. Un fragment de 2 px après redressement reste sans base candidate. Aucun taux de reconnaissance Unicode, de segmentation de nom ou de rappel pixel certifié. Les rangs réservés ne sont pas utilisés. Préparation et paramètres supervisés, non automatisés.

Manifest privé identity-composite-corpus-v1.json (huit entrées) : prepare_identity_decorative_queries.py accepte désormais correctedRows, attachmentAnchors et caseId ; node benchmark_identity_composites.cjs /private/queries.json rapporte les préférences et la conservation des pixels sans publier les masques. Smoke test du benchmark réussi ; les nouveaux CLI de préparation et de benchmark n'ont pas été exécutés intégralement ensemble dans le conteneur. Tests moteur : 311 assertions glyphes, 38 mots, 39 historiques (388) dans l'isolat JS à assertions minimales ; égalité de coûts, budget, marques dessus/dessous, conservation et overlay connecté sans découpe forcée. Préfixe de production identique à main. Aucun changement de production, aucune fusion, aucun déploiement.

Priorité suivante : reconnaissance des overlays connectés avec silhouettes composites et références natives quand disponibles ; comparer sur les graphèmes réels complexes en conservant les hypothèses, puis obtenir des noms Unicode exacts auprès d'une source autorisée. Estimer les ancres de ligne automatiquement, vérifier les masques sur les faibles contrastes, intégrer les hypothèses à la segmentation existante seulement après validation. Resynchronisation, exécution Node complète et Safari toujours nécessaires.

## Étape marques traversantes — distinction entre trait visuel et encodage (12 décembre 2026)

Nouvelles fonctions opt-in inspectTraversingStrokes et compareTraversingGlyph. La première examine les suites de pixels d'encre le long de sept pentes (0, ±0,5, ±1, ±2) dans une région déjà isolée et redressée. Elle recherche des suites dans le corps du caractère, avec support d'encre vertical de part et d'autre et portions sans support, puis déduplique approximativement les traits parallèles proches. Les scores géométriques ne sont ni des probabilités ni des scores Unicode. Les limites sont 512 × 256 et 65536 pixels, 16 candidats par défaut (maximum 64), ancres fournies. La seconde compare le glyphe complet sans effacer les traits, conserve les résultats des collections et les groupes canoniques, et ajoute des diagnostics de séquences : scalar unique, marques combinatoires U+0334–U+0338 ou autre séquence. Aucun caractère ni overlay confirmé automatiquement ; text=null. Aucun changement de la production OCR.

Pilote supervisé réel : six fenêtres du rang 9 (u, yi jointif, A découpé manuellement dans W+A, deux r et o) et quatre témoins classiques A/H/T/L des rangs 30/33/29/30. Captures vérifiées SHA-256, préparation RGB locale, seuil 120, composantes <3 px éliminées avant redressement -0,25 phase 0,25, ancrages approximatifs hauteur 25, baseline 35 pour rang 9, 34 pour témoins. 10 masques transférés avec empreintes FNV-1a vérifiées individuellement ; exécution du vrai inspectTraversingStrokes dans l'isolat JS. Tous les 1789 pixels des masques fournis conservés, sans mutation. Une erreur de transcription de la fixture H a été détectée par son empreinte et corrigée avant comptabilisation.

| Fenêtre | Pixels | Traits retenus | Horizontal |
|---|---:|---:|---|
| u | 165 | 16 | 19 px, score géométrique 9 |
| yi jointif | 240 | 8 | 24 px, score 3 |
| A-window | 206 | 5 | aucun |
| r1 | 90 | 4 | aucun |
| o | 230 | 0 | aucun |
| r3 | 89 | 5 | aucun |
| A témoin | 231 | 8 | 14 px, score 2 |
| H témoin | 246 | 11 | 14 px, score 2 |
| T témoin | 148 | 6 | aucun |
| L témoin | 144 | 1 | aucun |

Les quatre témoins ordinaires présentent aussi des indices directionnels : la géométrie seule ne discrimine pas les caractères barrés. L'absence de trait détecté dans o ne permet pas de rejeter une forme barrée. Aucune mesure de rappel/précision des marques n'est possible sans annotation indépendante.

Comparatif de silhouettes complètes : 92 chaînes présélectionnées après inspection (lettres usuelles, lettres autonomes barrées, combinaisons U+0335 à U+0338), 3 polices locales (Noto Sans Regular et Bold 2.004, Liberation Sans Regular 2.1.5), 276 références rendues à 32 px alpha 128 par RAQM ; toutes chargées par createGlyphLibrary. Génération locale selon le même principe que generate_identity_composite_packs.py, sans publication des polices. Neuf fenêtres comparées (yi exclu : plusieurs lettres). Le calcul numérique Python indépendant a été confirmé par le vrai bloc matcher JavaScript exécuté sous Node, trim 10702 caractères, FNV-1a 7e6e3419 vérifié contre GitHub. Les neuf premiers candidats et leurs scores concordent. Les scores sont des similarités, pas des probabilités. Ensemble fermé, sélection de références supervisée, codes Unicode réels inconnus.

| Fenêtre | Meilleur candidat | Similarité | Alternative notable | Proposition interne aux seuils 0,90/0,04 |
|---|---|---:|---|---|
| u | Ʉ U+0244 | 0,93450 | ʉ 0,92028 ; u 0,79491 | abstention (marge) |
| A-window | Ⱥ U+023A | 0,93623 | A 0,83585 | Ⱥ |
| r1 | ɍ U+024D | 0,88611 | r 0,83682 | abstention |
| o | o + U+0338 | 0,86478 | ø 0,86214 ; s 0,86146 | abstention |
| r3 | ɍ U+024D | 0,95114 | r 0,77423 | ɍ |
| A témoin | A | 0,85961 | Ⱥ 0,85307 | abstention |
| H témoin | H | 0,82414 | h 0,82328 | abstention |
| T témoin | T | 0,88605 | I 0,87281 | abstention |
| L témoin | L | 0,87530 | Ł 0,81540 | abstention |

Les quatre témoins ont un premier candidat attendu visuellement, sans proposition automatique. Les deux propositions internes du rang 9 restent des hypothèses et non une reconnaissance Unicode confirmée. L'aspect du premier u peut être une lettre autonome Ʉ/ʉ plutôt qu'un u avec barre combinatoire. Ne pas reconstruire le nom complet sur ces résultats. L'échantillon ne teste pas le rappel sur les 108 références précédentes ni le classement face à toute la bibliothèque native ; ne pas assimiler aux performances globales. La fonction de comparaison globale reste volontairement abstentionniste.

Reproduction privée : manifest identity-traversing-corpus-v1.json, séquences identity-traversing-sequences-v1.json, rapport identity-traversing-outline-pilot-v1.json. Préparer les requêtes avec prepare_identity_decorative_queries.py /private/manifest.json /private/screenshots /private/queries.json ; générer les packs avec generate_identity_composite_packs.py /private/packs.json --sequences /private/sequences.json --font /chemin/police.ttf (répéter pour les trois polices) ; exécuter node experiments/war-result-recognition/tools/benchmark_identity_traversing.cjs /private/queries.json /private/packs.json yi-joined. Nouveau CLI testé en fixture ; pas exécuté intégralement avec les captures dans le conteneur (mesures réelles obtenues par exécution du code géométrique en isolat et du bloc matcher vérifié sous Node). Tous les fichiers privés restent hors Git.

Tests ciblés : 334 assertions glyphes, 38 mots et 39 historiques (411) réussies sur la source JavaScript réelle dans l'isolat JS avec assertions minimales ; tests de barre horizontale, diagonale, H ordinaire, stem, conservation, dimensions et ambiguïtés d'encodage. Pas de validation Safari ou chaîne de production complète. Priorité : intégrer les références autonomes aux collections natives avec évaluation contrôlée de la concurrence, puis séparation des zones yi et W+A, et comparaison sur d'autres noms décoratifs indépendants. Les preuves exactes Unicode doivent venir de noms copiés ou d'une source autorisée. Branche en brouillon, aucun merge ni déploiement.

## Étape reconstruction intelligente du nom entier — V1 expérimentale (12 décembre 2026)

Le moteur ajoute trois API indépendantes : reconstructNameHypotheses(paths, ocrReads, options), analyzeNameCandidates(imageData, collections, ocrReads, options) et analyzeNameRegion(source, rect, recognize, collections, options). Pas de changement du parcours OCR historique, du laboratoire commun, des localisateurs ou des deux autres moteurs. Le préfixe de production a été comparé à main et est identique.

- Chaque segmentation constitue un chemin : alternatives intactes/composantes/coupures par région, hypothèses de redressement et phases évaluées, plus une partition par rattachement des marques si les ancres sont fournies et une préférence géométrique existe. Les variantes d'une même région doivent avoir le même nombre de pixels, et tous les chemins du même nom aussi. Pour le rattachement, l'inverse des translations de lignes restitue les coordonnées et couleurs RGB source ; aucune suppression de pixels après isolation. Les comparaisons de chemins n'acceptent pas des masques différents. Les ancres ne sont pas estimées automatiquement.
- Les collections indépendantes (max 8) fournissent leurs candidats exacts, scores et provenance. Fusion diagnostique par chaîne exacte, meilleur score de chaque chaîne ; aucun transfert de marge de confiance entre collections. Les top 5 par collection, le plafond de 8 candidats fusionnés et le plafond de 5 par glyphe (configurable) peuvent écarter des alternatives. La troncature est diagnostiquée. Le moteur ne confond pas cette fusion brute avec un arbitrage inter-collections calibré. Les composites, caractères décoratifs ou barrés sont reconnus si leurs références sont fournies ; les diagnostics directionnels autonomes ne constituent pas encore un facteur de classement du nom.
- Recherche par deux faisceaux bornés, l'un visuel, l'autre guidé par OCR, largeur 12 chacun. Comparaison des lectures complètes avec similarité visuelle pondérée par pixels, pénalités de partition/redressement/espacement et similarité Levenshtein au niveau des graphèmes existants (lettre + marques, pas UAX #29 complet). OCR à 20 % par défaut, au maximum 40 %, paramètres non calibrés. Alignement incrémental par lignes de matrice ; plafond 40000 expansions et 4000000 cellules d'alignement par défaut. Les espaces sont hypothétiques et dérivés de l'écart horizontal rapporté à une hauteur de référence (24 par défaut ou ancre fournie). Les hypothèses OCR ne peuvent pas ajouter un caractère absent des candidats visuels ; une région sans candidat reste inconnue, représentée par un marqueur d'affichage distinct de la chaîne exacte.
- Les chaînes originales, clés NFC séparées, codes Unicode, candidats, couleurs et support colorimétrique, boîtes source et redressées, provenance de collection, indices de présentation surélevée et alternatives typographiques restent disponibles. Les lectures avec le même découpage textuel conservent jusqu'à trois autres interprétations de mise en forme. Les scores bruts et les préférences ne certifient ni police ni encodage. La sortie text est toujours null, uncertain=true et exactEncodingConfirmed=false ; preferredHypothesis et visualBest sont seulement des hypothèses.
- Le point d'entrée navigateur réutilise le contrat recognize(canvas, psm) et demande les modes 11 et 7. Le texte OCR brut, le mode et la confiance sont conservés, sans retirer le préfixe LoSP ni normaliser Unicode ; seule la comparaison des espaces OCR utilise une chaîne distincte nettoyée. Un OCR en échec ne bloque pas la voie visuelle. Les deux canvas temporaires sont libérés. Le callback OCR réel du laboratoire n'a pas encore été exécuté dans cette nouvelle voie.

Validation sur fixtures synthétiques avec le code JS relu depuis GitHub, isolat JS et assertions minimales : 64 nouvelles assertions de reconstruction, 334 glyphes, 38 mots et 39 historiques (475). Exemple L0 SP visuellement préféré, Lo SP préféré avec OCR simulé, La SP impossible si a absent des candidats. M visuellement préféré à un découpage AB, mais AB privilégié avec OCR simulé. NFC/NFD distincts, noir et rouge conservés, exposant géométrique, absence de candidat, conflit OCR, budget, compte de pixels, provenance et alternatives de typographie testés. Chaîne image -> masque local -> segmentation -> collections -> rattachement -> reconstruction testée sur une image synthétique de 98 pixels de premier plan, deux collections de référence, avec OCR fourni comme chaîne. 11 contrôles supplémentaires ponctuels sur un Canvas simulé et callback OCR simulé : modes 11/7, erreur partielle et totale, conservation du texte OCR et libération des canvas. Pas de véritable navigateur, pas de test Tesseract réel, pas de benchmark des 40 captures avec ce nouveau moteur. La nouvelle suite CJS est experiments/war-result-recognition/tests/war-results-identity-reconstruction.test.cjs ; elle reste à exécuter sous Node et dans CI. Les performances Safari et les scores/limites de calcul ne sont pas qualifiés. Les comparaisons utilisent des scores bruts et peuvent perdre des chemins par élagage ; ne pas assimiler le meilleur candidat à un résultat exhaustif. Aucune fusion, aucun déploiement, aucune publication des références natives.

Prochaine étape : construire le benchmark de noms complets sur les 40 captures privées, avec OCR 11/7 réel, comparaison visuel seul/OCR seul/hybride, mesure CER et couverture de candidats (labels visuels distincts des noms Unicode certifiés), abstentions, segmentation/espaces/couleurs et latence. Utiliser les 28 noms de développement, puis des captures de validation non utilisées pour la calibration ; les 12 noms déjà inspectés ne sont pas un test aveugle. Ajuster les budgets et coefficients en fonction des résultats. Ne pas modifier le laboratoire commun avant convergence coordonnée avec main.

## Grand benchmark réel — V1 sur les 40 noms du classement (12 décembre 2026)

Première évaluation de bout en bout expérimentale sur les 10 captures MSF et les 40 régions du manifest privé identity-ranking-corpus-v1.json. Les 10 SHA-256 et dimensions ont été vérifiés. Les 40 labels sont des transcriptions visuelles provisoires, pas les noms Unicode certifiés ; le rang 12 contient notamment le texte de remplacement [symbol], conservé littéralement dans le calcul CER. 28 noms de développement, 12 réservés déjà inspectés auparavant (pas de test aveugle). Aucun label ni rang n'est fourni au moteur de reconnaissance.

OCR réel : Tesseract CLI 5.5.0, eng, image RGB agrandie 2x Pillow bicubique, modes 11 et 7 systématiques, mots TSV concaténés par espaces, confiance moyenne non pondérée des mots. 80 lectures. Ce n'est pas l'OCR historique du navigateur ni sa sélection des lectures.

Reconstitution locale exacte des blocs nécessaires du moteur JS depuis le blob ee8d62433d1c75eef8fdbfb853d04acac0972a5c : FNV-1a vérifiées helpers b52eb899, mask d58cf1f, matcher 7e6e3419, segmentation 2c77d196, layout 4860cfad, marks 6a30fc7, reconstruction 7cb68bb2, integration e370f0b5. Exécution Node sur ces blocs, pas de checkout complet du dépôt ni de navigateur. Les helpers sont les trois fonctions graphemes, hexColor, confidenceOf assemblées. Appel réel analyzeNameCandidates sur chaque crop RGBA d'origine. Deux passes, sans OCR puis avec les deux lectures OCR réelles, cache déterministe des matchs par crop et collection, mêmes options. Aucun partage entre captures. Les durées de la seconde passe sont avec cache et ne constituent pas une latence hybride indépendante.

Collections natives réextraites avec les empreintes des deux assets Unity vérifiées (2277 références SDF128). Configuration enrichie : 2277 natives + 2019 décoratives (Noto Math/Symbols/Symbols2) + 108 composites + 276 traversantes + 15 ciblées, soit 4695 références dans 5 collections. Les packs spécialisés proviennent des travaux antérieurs et ne représentent pas un ensemble indépendant de calibration. Les 17 polices internes ne sont pas toutes utilisées dans cette campagne. Options fixes pour tous : tolerant-shape, local-background, plancher 24, confirmBlankMargins=true (hypothèse expérimentale de marges, avertissements toujours présents), ancres approximatives baseline=32 et capHeight=25, autres budgets et poids par défaut. Les ancres ne sont pas estimées automatiquement.

| Méthode, 40 noms | Exact visuel provisoire | Distance édition / 609 scalaires | CER | Top12 exact | Abstentions moteur |
|---|---:|---:|---:|---:|---:|
| OCR PSM 11 | 17 | 170 | 27,91 % | — | — |
| OCR PSM 7 | 17 | 169 | 27,75 % | — | — |
| Visuel natif | 0 | 579 | 95,07 % | 0 | 40 |
| Hybride natif | 0 | 540 | 88,67 % | 0 | 40 |
| Visuel enrichi | 0 | 578 | 94,91 % | 0 | 40 |
| Hybride enrichi | 0 | 542 | 89,00 % | 0 | 40 |

OCR vide 5/40 en PSM11, 4/40 en PSM7. Toutes les passes visuelles et hybrides exécutées sans exception ni épuisement du budget de reconstruction. Aucun nom validé automatiquement (text=null). Les troncatures de candidats restent signalées pour les 40 noms. Hybride natif meilleur en distance d'édition sur 24 noms, moins bon sur 1, inchangé sur 15 par rapport au visuel natif. Enrichi : améliore 23, dégrade 0, inchangé 17 par rapport à son propre visuel. Le CER hybride enrichi est toutefois légèrement moins bon que celui natif. Sur les 12 noms réservés, CER natif visuel 170/176, hybride 158/176 ; enrichi 169/176 et 160/176. Sur 28 développement, natif et enrichi : 409/433 visuel, 382/433 hybride. Le CER est une distance Levenshtein sur scalaires Unicode (espaces et placeholders inclus, pas de normalisation). Ce n'est pas un taux certifié Unicode.

Défaillance majeure en amont : 30/40 noms ont au plus trois régions de projection initiale avec le masque local24. Le natif hybride ne retient que 156 glyphes (enrichi 154), contre un décompte visuel approximatif de 533 hors espaces en comptant chaque placeholder [symbol] comme une forme. Seulement 2/40 ont le nombre de régions correspondant au label. Les couleurs RGB sont disponibles pour les régions, mais pas de vérité terrain de leur attribution (support médian natif environ 0,218, enrichi 0,212). Les scores élevés ne garantissent pas une silhouette valable : rang 30 BLADE RUNNER, deux régions de 85 et 104 px de large pour 27 px de haut, reconnues comme U+00AD et underscore avec scores 0,947 et 0,975. Le matcher tolerant-shape n'est pas assez discriminant face aux groupes de lettres. Il n'y a pas de sens à calibrer l'acceptation avant de résoudre ces erreurs de segmentation.

Contrôles sur les 28 noms de développement seulement, même OCR et bibliothèque native, mêmes ancres et autres paramètres. Les seuils ont été choisis après examen de la première campagne (exploration, pas validation indépendante).

| Masque | Glyphes hybrides | CER visuel | CER hybride | Noms exacts hybrides |
|---|---:|---:|---:|---:|
| Local24 | 119 | 409/433 = 94,46 % | 382/433 = 88,22 % | 0 |
| Local48 | 200 | 383/433 = 88,45 % | 334/433 = 77,14 % | 0 |
| Fond médian120 | 358 | 334/433 = 77,14 % | 192/433 = 44,34 % | 2 |

Le seuil 120 améliore 27/28 distances par rapport au masque local24, dégrade 1. Les deux noms exacts deviennent New Age of Pymps et Eat My Hammer!. Le rang 35 perd la partie noire et ne conserve que des formes rouges. Le seuil 120 n'est donc pas une solution globale. Étude supplémentaire de projection sur développement avec 7 configurations de masque, 4 pentes, 4 phases. À pente -0,25 phase 0,25, le compte attendu est atteint pour 2/28 au local24, 3/28 au local48, 3/28 au médian48, 12/28 au médian80, 16/28 au médian100, 17/28 au médian120, 18/28 au médian150 (un masque vide). Ces comptes ne vérifient pas les frontières. Pentes -0,25/-0,3 hors grille actuelle, à évaluer, sans les introduire silencieusement.

Durée locale médiane visual pass (cache intra-crop) : 193,5 ms native24, 404,5 ms enrichie24, sur développement 298,5 ms local48, 700,5 ms médian120 ; seconde passe hybride avec cache 22/25 ms sur les 40 noms natifs/enrichis. Pas de mesure Safari ni comparaison de latence indépendante. Le budget des subdivisions de régions reste à examiner. Aucune modification du moteur dans cette étape.

Reproduction : prepare_identity_crops.py /private/manifest.json /private/screenshots /private/crops.json ; prepare_identity_ocr_reads.py /private/manifest.json /private/screenshots /private/reads.json ; node experiments/war-result-recognition/tools/benchmark_identity_names.cjs /private/crops.json /private/reads.json /private/config.json. Config JSON : {collections:[{id:"native",path:"/private/native-sdf128.json"}],options:{maskStrategy:"local-background",confirmBlankMargins:true,localThresholdFloor:24,anchors:{baseline:32,capHeight:25},strategy:"tolerant-shape"}}. Pour les contrôles, ajouter split:"development" ; local48 change localThresholdFloor à 48 ; médian120 remplace les options de masque local par threshold:120. Les deux nouveaux CLI sont enregistrés pour reproduction ; le benchmark CJS a passé un smoke test complet avec le moteur du dépôt en isolat, mais ces CLI finaux n'ont pas encore été exécutés intégralement ensemble sur les 40 noms. Les résultats réels proviennent des scripts locaux et blocs contrôlés décrits ci-dessus. Rapport détaillé privé identity-real-benchmark-v1.json remis séparément, sans captures, masques ni fonts.

Priorité suivante : isolation multi-hypothèses préservant les faibles contrastes et séparant les caractères lumineux, segmentation avec grilles de pentes réalistes et subdivisions plus longues, contrôle strict des proportions et de la structure interne des glyphes, puis réévaluation sur développement avant qualification indépendante. Les masques de foreground différent ne sont pas actuellement comparables dans reconstructNameHypotheses ; prévoir une comparaison inter-masques explicitement calibrée, sans modifier cette invariant silencieusement. Ne pas augmenter simplement le poids OCR ni accepter des caractères manquants. Maintenir OCR historique, moteur Identité expérimental et autres moteurs séparés. Aucune fusion, aucun déploiement.

## Isolation adaptative V2 — comparaison inter-masques (12 décembre 2026)

Priorité issue du benchmark réel V1 : améliorer l'isolation des glyphes sans sacrifier les noms sombres. Nouvelle option expérimentale maskStrategy="adaptive-core" : modèle de fond identique à local-background, pixels candidats issus du masque sensible (plancher 24), profil maximal de contraste par colonne séparé en deux polarités (écart positif maximal <=8 pour les pixels sombres, autres pixels dans le second profil). Maximum sur +/-7 colonnes par défaut, seuil relatif à 75 % de ce maximum, avec le seuil sensible comme plancher. Le masque relatif est un sous-ensemble du sensible ; les contours et accents faibles peuvent disparaître, d'où conservation du masque sensible comme hypothèse indépendante. Pas de modification des pixels source. Les paramètres sont expérimentaux, pas des couleurs certifiées. Le modèle de fond est recalculé dans la fonction V2 pour conserver les chemins historiques intacts.

Nouvelle API analyzeNameMaskHypotheses(imageData,collections,ocrReads,options) : profils fixes sensible local24, core relatif75 et sélectif médian120, chaque profil exécutant indépendamment analyzeNameCandidates. Le contrat confirmBlankMargins=true reste requis ; ne pas supposer que la zone de recadrage respecte effectivement cette hypothèse. Comparaison séparée via rankNameMaskEvidence : score de la première hypothèse du profil - 0,35 × fraction du masque relatif absente - 0,15 × pénalité de largeur excessive (moyenne pondérée par aire des boîtes, clamp(width/capHeight - 1,2, 0, 1)). Encre de référence = masque relatif, non annotation certifiée. La pénalité peut également affecter de vrais caractères larges. Les scores ne sont pas calibrés entre masques ; aucun résultat n'est accepté automatiquement, toutes les lectures restent accessibles. L'invariant de conservation des pixels à l'intérieur de chaque lattice n'a pas été modifié. Pas de fusion des segmentations inter-masques ni de nouveau matcher morphologique à ce stade. Le point d'entrée historique et le raccordement navigateur restent inchangés.

Exploration de fractions 0,45/0,55/0,65/0,75/0,85 et rayons 3/7/12 sur les 28 noms de développement, avec projection à pente -0,25 phase 0,25 dans un prototype Python ; la somme des écarts absolus de compte de régions est 41 à fraction 0,75 rayon 7. Les 12 noms réservés n'ont pas servi à la nouvelle campagne. Les paramètres ont été choisis après examen de ce corpus ; ce n'est pas une validation indépendante. Le seuil 120 perd toujours le texte noir, la nouvelle approche conserve deux voies à faible contraste.

Campagne réelle intégrée sous Node : mêmes 28 crops RGBA et lectures OCR CLI PSM11/7 que V1 ; mêmes 2277 références natives SDF128, ancres approximatives baseline=32 capHeight=25, stratégie tolerant-shape et poids OCR 0,2. Blocs historiques identiques à V1, nouvelle fonction adaptive core FNV-1a 867a1f2b (3195 caractères), multi-mask 7f3a29c4 (3333 caractères), vérifiés contre blob moteur 1be430f3f7fa23ad3a0d8493d45f36ed0371d8a6. Exécution de l'API intégrée sur 28 noms, 3 profils × 2 passes par nom, soit 168 évaluations, plus campagne core seule (56 évaluations). Labels non fournis au moteur. Aucun plantage. CER sur 433 scalaires, labels visuels provisoires et placeholder [symbol] compté littéralement.

| Méthode | Erreurs visuel | Erreurs hybride | CER hybride | Noms exacts hybrides |
|---|---:|---:|---:|---:|
| V1 local24 | 409 | 382 | 88,22 % | 0 |
| local48 | 383 | 334 | 77,14 % | 0 |
| core75 seul | 346 | 224 | 51,73 % | 2 |
| médian120 seul | 334 | 192 | 44,34 % | 2 |
| multimasque V2 | 311 | 165 | 38,11 % | 3 |
| OCR PSM11 | — | 121 | 27,94 % | 11 |
| OCR PSM7 | — | 124 | 28,64 % | 11 |

Réduction 217/382 = 56,8 % des erreurs hybrides par rapport au V1. 359 glyphes visuels et 355 hybrides reconstruits, contre 119 hybrides V1. Les trois hypothèses exactes sont New Age of Pymps, Rest in Peace et Eat My Hammer!. Choix hybrides : 21 sélectifs, 6 relatifs, 1 sensible. Choix visuels : 22 sélectifs, 4 relatifs, 2 sensibles. 28 abstentions, aucun résultat accepté. Rang 35 : 3760 pixels sensibles, 2047 relatifs dont 1055 classés sombres, 1338 sélectifs ; couverture du relatif par le sélectif 48,46 %. Le relatif est préféré, mais le nom reste incorrect. Rang 3 : 1756 pixels relatifs, 40 sélectifs ; couverture 2,28 %. Le relatif est préféré et la lecture hybride correspond au label. Les comptes de pixels n'établissent pas un rappel certifié des glyphes. Les noms classiques restent perturbés par des caractères Unicode de formes similaires. Durée médiane locale première passe visuelle multimasque 1656,5 ms ; seconde passe hybride avec cache des matchs 147 ms ; ne pas assimiler à une latence hybride indépendante ni à une mesure Safari. OCR réutilisé, pas inclus dans ces durées.

Tests : 28 assertions nouvelles, 92 reconstruction + 334 glyphes + 38 mots + 39 historiques = 503 réussies en isolat JS sur le code GitHub. Test synthétique noir/rouge avec pont faible : sensible 147 pixels et 2 régions, relatif 144 pixels et 3 régions, sélectif 96 pixels (perte du noir). Source inchangée, pénalités de couverture/largeur, marges obligatoires, limites, masque vide et absence d'acceptation testées. benchmark_identity_names.cjs prend config.multiMask=true ; smoke test réussi sur le moteur complet du dépôt. Les CLI finaux n'ont pas été exécutés intégralement ensemble ; le benchmark réel a été exécuté avec les blocs GitHub vérifiés. Rapport privé identity-real-benchmark-v2.json, sans masques ni polices, remis séparément.

Reproduction : même protocole V1, config {multiMask:true,split:"development",collections:[{id:"native",path:"/private/native-sdf128.json"}],options:{confirmBlankMargins:true,anchors:{baseline:32,capHeight:25},strategy:"tolerant-shape"}}. Aucun changement de production, aucune fusion, aucun déploiement. Prochaine priorité : segmentation des mots encore jointifs avec pentes réalistes, contrôles morphologiques par glyphe (proportions/épaisseur/structure, pas seulement pénalité globale des boîtes), puis réévaluation avant test indépendant. Vérifier également l'impact sur les couleurs, accents et exposants, les coûts des trois passes, et envisager des hypothèses inter-masques au niveau du segment tout en conservant la provenance des pixels. Ne pas assouplir les seuils de décision ni ajouter des références sans preuve de gain. 

## Contrôle morphologique V1 — diagnostic conservateur (12 décembre 2026)

Nouvelle fonction describeGlyphMorphology : à partir du descripteur existant 24×24, aspect, densité d'encre, cavités de fond à 4 voisins (aire minimale 4), composantes d'encre à 8 voisins (aire minimale 3), fraction des pixels d'encre possédant quatre voisins d'encre (proxy d'épaisseur, pas épaisseur physique), profils de nombre de runs horizontaux/verticaux répartis en quatre bandes chacun. Cache des descripteurs morphologiques. Aucune modification du raster ni du score historique. Les cavités et composantes dépendent de la binarisation/résolution ; ce n'est pas une squelettisation ni un comptage d'intersections/extrémités.

Comparaison numérique indépendante Python/NumPy/SciPy sur les 82 glyphes réels supervisés aux rangs 1,13,17,29,30,33,34 déjà utilisés pour la calibration, 2277 références natives SDF128 réextraites, SHA-256 des deux assets Unity et des dix captures vérifiés. Même préparation supervisée qu'avant, aucun nouveau corpus indépendant. Le témoin tolerant-shape reproduit 49 top1, 76 top5, 2 propositions correctes, 0 erreur, 80 abstentions. Quatre variantes (B=score tolerant-shape, A=similarité d'aspect, D=densité, H=nombre de cavités, HA=aire des cavités, C=composantes, T=interior, R=profil de runs) :
- témoin B ;
- aspect B × A^0,6 ;
- morphologie forte B × A^0,6 × (0,45 + 0,12 D + 0,12 H + 0,08 HA + 0,08 C + 0,07 T + 0,08 R) ;
- morphologie modérée B × A^0,35 × (0,65 + 0,08 D + 0,08 H + 0,05 HA + 0,04 C + 0,05 T + 0,05 R).

| Variante | Top1 | Top5 | Propositions exactes simulées | Fausses simulées | Abstentions simulées |
|---|---:|---:|---:|---:|---:|
| témoin |49|76|2|0|80|
| aspect |33|51|4|2|76|
| morphologie forte |40|69|3|1|78|
| morphologie modérée |45|71|4|1|77|

Les propositions simulées utilisent les seuils historiques 0,90 et 0,04 : ce ne sont pas des décisions de la nouvelle API. Les trois variantes dégradent le classement et introduisent des erreurs acceptées si les seuils sont repris tels quels. Ne pas adopter. La stratégie JS morphology-soft implémente uniquement la variante modérée, à titre de recherche, text=null systématique. Le prototype Python sur glyphes réels n'est pas une exécution de cette stratégie JS sur les 82 rasters ; la stratégie JS a été testée sur fixtures. Le mode opt-in morphologyDiagnostics=true expose les mesures et similarités sans modifier le score ni le choix du matcher historique. Pour shear-tolerant, les diagnostics morphologiques non intégrés au score concernent le descripteur original. Aucune modification des seuils ni de la production.

Nouvelle fonction inspectGlyphExtent : diagnostic de largeur relative à capHeight fourni ; reviewWidth >=1,35 et heightRatio>=0,65 ; suspectedGroup >=1,8 et heightRatio>=0,65. Les traits fins très larges ne sont donc pas systématiquement signalés. Ces seuils sont heuristiques et ne prouvent pas la présence de plusieurs lettres. Les informations sont exposées par glyphe dans les hypothèses complètes lorsque morphologyDiagnostics=true. Aucun découpage automatique nouveau.

Audit rétrospectif des rapports privés V1 et V2 sur les mêmes 28 noms de développement, capHeight=25, coordonnées redressées si disponibles, sans réexécution de la reconnaissance :

| Rapport | Glyphes hybrides | reviewWidth | suspectedGroup |
|---|---:|---:|---:|
| V1 local24 |119|56|50|
| V2 multimasque |355|4|0|

En visuel seul V1 : 118 glyphes, 55 reviewWidth, 50 suspectedGroup ; V2 : 359 glyphes, 4 reviewWidth, 0 suspectedGroup. Les quatre alertes hybrides V2 sont les rangs 12,17,18,29, régions respectivement 44×25, 37×19, 40×24 et 41×26, toutes proposées comme signe moins. Le V2 résout donc déjà beaucoup des erreurs grossières de largeur ; ces quatre régions sont prioritaires pour une segmentation concurrente ciblée, mais aucun label de frontière certifié ne permet de quantifier précision/rappel de l'alerte.

Validation JS sur le code complet relu depuis GitHub, isolat à assertions minimales : 30 nouvelles assertions (122 reconstruction +334 glyphes +38 mots +39 historiques =533). Cavités ouvertes/fermées/multiples, composantes détachées, raster inchangé, diagnostics de largeur, comparaison exacte des candidats et scores historiques avec/sans diagnostics, stratégie morphologique abstentionniste, pipeline multimasque synthétique identique avec/sans diagnostic. Pas de test Node complet, pas de Safari, pas de nouvelle campagne de noms entiers. Le rapport privé identity-morphology-pilot-v1.json contient les résultats Python et l'audit rétrospectif, pas de masques ni de fichiers de police. 

Prochaine étape : comparer des découpages supplémentaires des régions encore suspectes (notamment rangs 12,17,18,29), sur les masques redressés, avec conservation du nombre et de la provenance des pixels, puis évaluer sur les 28 noms complets. Les critères morphologiques restent des diagnostics ou hypothèses concurrentes, non une règle de rejet systématique. Explorer séparément les profils de traits, la calibration des proportions du rendu et les ambiguïtés Unicode. Aucune fusion, aucun déploiement.

## Segmentation intelligente ciblée V1 — découpes concurrentes et pentes supplémentaires (12 décembre 2026)

Nouvelles fonctions opt-in proposeTargetedCuts et targetedNamePath. Déclenchement sur les régions du chemin de redressement préféré par V2 qui vérifient reviewWidth (largeur >=1,35 capHeight et hauteur >=0,65 capHeight). Le chemin doit être complet ; les chemins partition et attached-marks ne sont pas redécoupés par cette méthode. Le groupe intact reste disponible. Les frontières verticales sont classées par connexions d'encre traversées (8 voisins), densité des deux colonnes adjacentes et équilibre relatif des largeurs. Les découpes en deux ou trois parties sont proposées avec largeur/encre minimales, seuil de franchissement expérimental, diversification des positions et pénalité explicite. Aucun texte OCR, rang, label ou dictionnaire dans la proposition des frontières. Limites : région 128×128, 8 alternatives par défaut (maximum 12 dans la fonction), 3 groupes et 48 nouveaux matchs par profil par défaut, cache des fragments par intervalle. Les références physiques et métriques typographiques avancées ne sont pas encore utilisées pour les frontières ; pas de couture non verticale ni découpage récursif arbitraire. Chaque partition répartit exactement tous les pixels d'encre du groupe, restitue les coordonnées originales par translation inverse et les couleurs RGB à partir du raster initial. Les limites ou régions hors budget sont signalées ; aucune acceptation automatique.

Nouvelle option analyzeNameCandidates/analyzeNameMaskHypotheses targetedSegmentation=true ; seconde recherche indépendante du budget V2, reconstruction des noms avec hypothèses intactes et coupées. Option supplémentaire targetedExtendedShears=true : pour un chemin de référence shear complet, deux nouvelles pentes -0,25 phase 0,25 et -0,30 phase 0,5, via compareLineShears (passe distincte avec baseline 0, budget 96 matchs par profil par défaut, pas de raffinement de phase), puis reconstruction sur chaque chemin complet. Le chemin V2 n'est remplacé comme hypothèse préférée que par un score strictement supérieur (epsilon 1e-6), si la recherche de référence et celle de l'alternative ne sont pas épuisées ; une alternative de découpage doit réellement utiliser un fragment ciblé. Baseline, diagnostics, hypothèses concurrentes et candidats sont conservés dans segmentationDiagnostics.targeted. Pas de modification des règles historiques, du matcher tolerant-shape ni de rankNameMaskEvidence. Désactivé par défaut. Les budgets des passes sont séparés, leur cumul et la mémoire des hypothèses restent à qualifier sur mobile. Les deux nouvelles pentes privilégient le sens d'inclinaison observé dans ce corpus, pas une généralité.

Pilote réel : 10 SHA-256 des captures vérifiés, manifest contrôlé par empreinte contre rapport V2 ; quatre régions suspectes des rangs 12,17,18,29 réextraites avec masque V2 sélectionné, translation de ligne et boîtes redressées enregistrées. Les comptes d'encre de chaque masque correspondent à V2. Code géométrique exécuté sous Node, FNV-1a a8af54f7 (2646 caractères), identique au bloc GitHub du moteur 49d548f42877cf19414d0ac1fa5bc7786d3a3968. Comparaison numérique des silhouettes avec les 2277 références natives SDF128 réextraites pour le pilote morphologique précédent, prototype NumPy/SciPy tolerant-shape.

| Rang | Région | Pixels | Alternatives | Exemple de meilleurs candidats par fragment |
|---|---|---:|---:|---|
| 12 | 44×25 | 595 | 6 | aXy / ∂xy |
| 17 | 37×19 | 472 | 1 | w° |
| 18 | 40×24 | 548 | 1 | Wв |
| 29 | 41×26 | 651 | 1 | Wű (O figure dans le top 5) |

2266/2266 pixels des quatre masques conservés dans chaque partition respective ; 9 alternatives au total. Trois régions (12,17,18) ont une frontière candidate sans connexion d'encre traversée. Cette mesure ne constitue pas un rappel certifié des frontières. Le o de Swords ne figure pas dans le top5 du second fragment au découpage retenu ; aucune invention par OCR.

Pilote de rejeu sur les 28 noms de développement : masque retenu par V2 figé par nom, 25 chemins shear reconstitués, 3 chemins attached-marks laissés intacts. Recherche Python indépendante avec mêmes références, pondération visuelle/OCR 0,8/0,2, deux faisceaux de largeur 12, espaces et pénalités de V2. Pour les quatre régions suspectes, recherche sur alternatives de découpage au sein du chemin ; pour les 25 noms shear, deux chemins supplémentaires aux pentes/phases ci-dessus. Choix par score, comparé à la lecture V2 enregistrée, aucun label fourni au classement. Rejeu du score du chemin V2 à 1,11e-16 près sur 25 cas ; chaîne exacte reproduite seulement 9/25, différences de classement en cas de scores identiques et d'ordre des candidats (notamment homoglyphes). Ne pas assimiler le prototype à une exécution exacte du nouveau moteur JS. 12 noms réservés non évalués. Les labels sont toujours provisoires, avec placeholders comptés littéralement.

| Méthode | Erreurs / 433 | CER | Noms exacts |
|---|---:|---:|---:|
| Hybride V2 enregistré | 165 | 38,11 % | 3/28 |
| Pilote ciblé + pentes étendues (masque V2 figé) | 133 | 30,72 % | 7/28 |
| OCR PSM11 (référence historique CLI) | 121 | 27,94 % | 11/28 |

Réduction 32/165 = 19,4 % ; 17 améliorations, 9 identiques en distance d'édition, 2 régressions (16 Dr°pbears -> Ωr°phears, 24 NAO @VENGERS ֺ DLX -> NAO @VENG˙ERS . DLX). Choix : V2 8, découpes 2, pente -0,25 13, pente -0,30 5. Exemples : S−rds of X -> Sw°rds of X (découpe), N− PLANET OF APES -> NWO PLANET OF APES (découpe), The Dorks FI− -> The Dorks FIWB (-0,25), ArcAngeỉs -> ArcAngels (-0,25), BLADE ∙NNER -> BLADE RUNNER (-0,30). Le rang 12 reste incorrect. Les quatre noms exacts supplémentaires ne sont pas validés Unicode. Le pilote reste en retrait de l'OCR seul ; pas de qualification V3 officielle, pas de mesure de latence.

Tests sur le moteur complet relu depuis GitHub : 32 nouvelles assertions (154 reconstruction + 334 glyphes +38 mots +39 historiques =565) dans l'isolat JS à assertions minimales ; conservation des pixels, RGB, alternative intacte, deux/trois fragments, rejet des coupes dans un bloc plein, limites, pentes/phases, abstention et options. Comparaison exacte des sorties JSON de six fixtures multimasques avec l'ancien moteur (opt-in désactivé) : 6/6 identiques. Préfixe de production identique à main. Le CLI benchmark_identity_names.cjs accepte déjà les options et expose désormais les diagnostics ciblés compacts des trois profils ; smoke test réussi. Reproduction complète à effectuer avec les données privées et config V2 + options.targetedSegmentation=true, options.targetedExtendedShears=true. Pas d'exécution de ce CLI sur les 28 noms durant ce jalon, ni de Safari. Le transfert direct du dépôt dans le conteneur reste indisponible (DNS raw.githubusercontent.com). Rapport privé identity-targeted-segmentation-pilot-v1.json (résultats du rejeu et régions, sans masques ni polices) remis séparément.

Priorité : campagne JS multimasque complète V2/V3 sur les 28 noms, mesures du coût, qualification des régressions et calibration de la concurrence des pentes/partitions ; ensuite validation indépendante. Pour les glyphes encore ambigus, comparer la couverture des candidats et la discrimination entre formes proches, sans imposer l'encodage Unicode. Aucune fusion, aucun déploiement, autres moteurs et laboratoire commun inchangés.

## Qualification réelle V3 — moteur JavaScript intégral (12 décembre 2026)

Le précédent pilote Python est désormais confronté au moteur JavaScript complet. Aucun changement de l'algorithme de reconnaissance pendant cette qualification : blob moteur 49d548f42877cf19414d0ac1fa5bc7786d3a3968. Le transfert direct raw.githubusercontent.com reste bloqué par DNS dans le conteneur ; résolution durable par workflow GitHub Actions identity-experimental-qualification, strictement limité à la branche work/identity-engine-unicode-color-audit, permissions contents:read, sans déploiement. Le premier commit de qualification 1e7075e219fda94cdcea61a702157bc7c3c53e95 (run 49003033629, artefact 16628891651) a fourni une archive Git authentique des sources ; SHA-256 de source.tar 0b211bb9b2884c2c16449f3b85800ef9e1420f28c919cb1a2cc3221edd2b2491 et blob moteur vérifiés localement. Pas de police, masque ou capture dans les artefacts CI.

Première CI réelle : suite historique OK, trois suites expérimentales en échec au chargement du module. Cause confirmée : package.json à la racine type=module ; Node 22 importe le fichier navigateur UMD comme ESM sans module.exports, alors que le global WarResultsIdentityEngine est bien initialisé. Les anciens isolats injectaient module.exports et ne reproduisaient pas cette configuration. Correction atomique 9b95081c597f333facf565119dd098433044476c : dix consommateurs expérimentaux CJS (trois tests et sept outils de benchmark) chargent le fichier puis utilisent globalThis.WarResultsIdentityEngine comme le test historique ; aucun changement du moteur, du package.json, du navigateur ni du laboratoire commun. Nouveau run dédié 49003445914, job 150725356203, succès : 4 fichiers de tests Node passés, 0 échec. Artefact 16629575622 incluant package.json, moteur, quatre tests et outils, SHA-256 source.tar 458a8860cefb2036263d02c9df39df9ccf6e5d45074495ce923731f1e0737d28. Rejeu local exact de node --test sous Node v22.16.0 avec cet artefact et son package.json : 4/4 suites également. Deux autres workflows historiques de capacités MSF apparaissent en échec sur les commits de branche ; aucune étape de leurs jobs n'est retournée par l'API consultée, cause non déterminée, hors de ce périmètre ; ne pas assimiler à un échec du job Identité.

Campagne : mêmes 28 crops de développement du manifeste v1, les dix captures et dimensions contrôlées par SHA-256, 12 noms réservés non évalués. Réextraction des 2277 références SDF128 (sept packs) avec extract_identity_pack.py exact de l'archive, empreintes des deux assets Unity vérifiées. Lectures OCR PSM 11/7 réutilisées du benchmark V2, pas de nouveau calcul OCR ni temps OCR dans la latence. Même config V2 (3 masques, ancres baseline32/capHeight25, tolerant-shape et poids OCR0,2). V3 ajoute targetedSegmentation=true et targetedExtendedShears=true. Deux exécutions complètes du CLI benchmark_identity_names.cjs archivé avant correction d'import, dans un répertoire isolé sans package.json (CommonJS), moteur strictement identique au blob de la branche. V2 reproduit les 28 lectures hybrides, scores et chemins exacts du rapport V2 ; V3 utilise le code JS intégré, aucune simulation du matcher ou du beam. La correction d'import ne modifie aucun calcul ; les six mesures indépendantes sous le package.json corrigé reproduisent aussi exactement les textes/scores des deux campagnes.

| Méthode | Erreurs / 433 scalaires | CER | Noms exacts | Exact dans top12 du profil choisi |
|---|---:|---:|---:|---:|
| V2 visuel |311|71,82 %|0|0|
| V3 visuel |281|64,90 %|0|0|
| V2 hybride |165|38,11 %|3|3|
| V3 hybride |136|31,41 %|7|8|
| Pilote Python (comparaison historique) |133|30,72 %|7|non comparable|
| OCR PSM11 |121|27,94 %|11|—|
| OCR PSM7 |124|28,64 %|11|—|

V3 hybride : 29 erreurs en moins (17,58 % relatif), 14 noms améliorés, 14 stables en distance d'édition, 0 régression sur ce corpus ; 20 lectures textuelles différentes (6 changements à distance identique). 368 glyphes proposés contre 355 V2 ; 28/28 abstentions, aucun nom accepté. Exact visuel provisoire : rangs 2,3,13,18,29,30,33. Dropbears rang16 : V2 Dr°pbears -> V3 Drophears (toujours une erreur), le label exact existe désormais dans le top12. NAO Avengers rang24 : V2 NAO @VENGERS ֺ DLX -> V3 NAO ®VENGERS ฺ DLX (deux erreurs dans les deux cas). Les deux régressions du pilote Python ne se reproduisent pas. Cas exemplaires : ArcAngels, The Dorks FIWB, NWO PLANET OF APES, BLADE RUNNER deviennent exacts ; Swords of X devient Sw°rds of X. Aucune affirmation d'encodage Unicode certifié ni de frontières/couleurs exactes. Le rang12 contient encore le placeholder littéral [symbol] compté dans le CER : si on exclut ce seul nom, V2=136/398, V3=114/398 (28,64 %), OCR PSM11=104/398 (26,13 %). Garder le dénominateur historique 433 pour le suivi principal.

Chemins sélectionnés V3 hybride : 8 baselines V2, 2 découpes ciblées, 12 pentes -0,25 phase0,25, 6 pentes -0,30 phase0,5. Masques : 19 sélectifs, 8 relatifs, 1 sensible. Sur les 84 profils hybrides : 53 groupes examinés, 233 alternatives de coupe, 68 explorations des pentes supplémentaires, 2258 appels logiques supplémentaires au matcher (cache inclus). Aucun épuisement des budgets de reconstruction principaux ou alternatifs, aucune exhaustion du budget de coupe, aucune exploration étendue incomplète ; aucune exception dans les deux campagnes. La troncature des candidats et l'élagage ne garantissent pas l'exhaustivité.

Durées locales Node (OCR exclu) : première passe visuelle avec cache intra-crop, médianes V2 1523,5 ms et V3 1789 ms ; seconde passe hybride avec réutilisation des matchs 158,5 ms et 275,5 ms. Les deux campagnes tournent en parallèle sur le conteneur, donc mesures indicatives. Contrôle séparé sans cache de matchs, avec code archivé corrigé sous package.json type module, bibliothèque préinitialisée et ordre V2/V3 alterné sur six cas représentatifs choisis (rangs 2,17,29,35,3,9) : médiane V2 1570,5 ms (1014–2192), V3 2039 ms (1242–2662), environ +29,8 % sur cet échantillon, 12/12 textes et scores identiques à la campagne intégrale. Pas de benchmark complet sans cache, pas de mesure mémoire maximale ni Safari. Aucun ajout de cache au moteur.

Comparaison avec OCR PSM11 : V3 meilleur sur 7 noms, égal sur 9, inférieur sur 12 ; gain notamment sur les noms à OCR vide, les diacritiques complexes et le noir/rouge. Oracle a posteriori (choix de la meilleure lecture par distance au label, impossible en production sans vérité terrain) : min(PSM11,PSM7,V3)=97/433, CER22,40 %, 11 noms exacts ; preuve de complémentarité, pas une performance déployable. Priorité : conserver séparément les lectures OCR et visuelles, calibrer un classement fondé sur la qualité des preuves, les candidats homoglyphes, les espaces et la couverture de segmentation, sans injecter de lettres non corroborées dans la reconstruction visuelle. Ne pas augmenter arbitrairement le poids OCR ni accepter automatiquement les hypothèses. Les labels sont provisoires, réservés déjà inspectés mais non utilisés à ce jalon ; qualification indépendante et Safari restent nécessaires.

Reproduction : télécharger l'artefact source-only du workflow, extraire source.tar, utiliser extract_identity_pack.py avec --include-fallbacks, les crops RGBA issus du manifeste et les lectures OCR V2 ; node experiments/war-result-recognition/tools/benchmark_identity_names.cjs /private/crops.json /private/reads.json /private/config.json ; config V2 et V3 comme décrit. Rapport privé identity-real-benchmark-v3.json (SHA-256 a387aa8b46570b31cd61b4d1fd7125a51eab809e9ed7d2f9a83b6bd34d3b40ab) : comparatifs détaillés et mesures, aucun raster, aucune police publiée. La V3 est qualifiée en développement Node mais reste expérimentale et désactivée par défaut. PR #707 conservée en brouillon, aucun merge, aucun déploiement.

## Arbitrage intelligent V4 — sources indépendantes et ambiguïtés Unicode (12 décembre 2026)

Nouvelles API expérimentales compareNameUnicode, arbitrateNameEvidence et arbitrateNameMaskResult, blob moteur 4ccb9493f70dfadf506aaf4ec3eff28f3bb59f5c (commit b6ed126a3692eb3fe26335504f75f1687a1f7e61). Aucun changement des algorithmes V3, du parcours de production ou du laboratoire commun. Les lectures OCR (PSM 11/7) constituent désormais des hypothèses indépendantes de la reconstruction visuelle. Texte OCR brut, comparaison d'espacement, provenance PSM/confiance et hypothèses V3 exactes conservés ; regroupement uniquement des chaînes strictement identiques. Les alternatives des trois masques et du top12 du profil choisi sont exposées. Aucune lettre OCR injectée dans le lattice visuel. Les couleurs/coordonnées des glyphes ne sont associées à la lecture préférée que si son texte est exactement celui de l'hypothèse visuelle éligible. text=null, uncertain=true, exactEncodingConfirmed=false systématiques.

compareNameUnicode conserve les chaînes et scalaires originaux. Diagnostics distincts : égalité exacte, équivalence canonique NFC, comparaison sans marques/casse (NFD), comparaison sans espaces, groupes de voisins visuels limités explicitement (O/0/О/Ο, A/А/Α, P/Р/Ρ, I/1/l/І/Ι, o/о/ο/°/ø etc.), scripts Latin/Greek/Cyrillic/Hebrew/Arabic. Comparaison positionnelle uniquement si même nombre de graphèmes du segmentateur historique (pas UAX #29 complet). Aucun remplacement ou normalisation de la chaîne produite ; groupes non exhaustifs, ne certifient pas l'équivalence typographique. Scores OCR et visuels ne sont pas assimilés à des probabilités comparables.

Deux politiques :
- fallback (par défaut) : meilleure confiance parmi OCR non vides, priorité PSM11 en cas d'égalité, confiance manquante non inventée ; si tous vides, V3 préférée uniquement si complète, texte présent, zéro glyphe inconnu, score visuel fini et pas d'épuisement de budget principal. Cette éligibilité ne constitue pas un seuil de fiabilité.
- contextual (opt-in) : même base, avec préférence V3 si deux OCR non vides concordent et si les chaînes sont identiques après retrait des marques et comparaison de casse, mais V3 présente plus de marques, visualScore>=0,90 et couverture core>=0,90 ; ou si deux OCR non vides ont tous deux une confiance connue <40, visualScore>=0,88 et couverture core>=0,80. Une seule lecture OCR faible n'autorise pas ce basculement. Paramètres exploratoires dérivés du développement ; aucune acceptation automatique. Pas de nouvelle comparaison de silhouettes, ni de calibration statistique des confiances.

Rejeu développement : rapport identity-real-benchmark-v3.json exact (SHA-256 a387aa8b46570b31cd61b4d1fd7125a51eab809e9ed7d2f9a83b6bd34d3b40ab), 28 noms, 433 scalaires, même OCR CLI et hypothèses V3. Le code V4 intégral a été récupéré via CI 49031190918, artefact 16641246349, source.tar SHA-256 8cb50d36f8b83a8c641e104052115749c09d4d21317aba58514baa7d95b352eb ; git hash-object identique au blob ci-dessus. Rejeu réel sous Node v22.16.0 ; aucun label ni rang fourni à l'API d'arbitrage. benchmark_identity_arbitration.cjs (commit 92c4afa65b2a606a67e824a8cd5aa18899e902fe, FNV-1a 7ebf1a19, 3464 caractères) exécuté avec le moteur exact et comparé aux résultats du premier rejeu. 

| Lecture | Développement erreurs/433 | CER | Exact visuel provisoire |
|---|---:|---:|---:|
| OCR PSM11 |121|27,94 %|11|
| OCR PSM7 |124|28,64 %|11|
| V3 hybride |136|31,41 %|7|
| V4 fallback |103|23,79 %|11|
| V4 contextual |97|22,40 %|11|

Fallback améliore 4/28 cas par rapport à PSM11, 24 égaux, 0 régression. Contextual améliore 7/28, 21 égaux, 0 régression ; par rapport à V3, 12 meilleurs, 16 égaux, 0 pire. Les 3 gains contextuels supplémentaires concernent rangs 4 (indices d'accents : 7->4 erreurs), 21 (deux OCR faibles : 7->6), 35 (deux OCR faibles :14->12). La variante contextuelle égale par hasard l'oracle a posteriori des 3 sources sur ce corpus déjà inspecté : ne pas confondre avec une garantie générale. Sensibilité au seuil de confiance faible 25/30 :100 erreurs ; 35/40/45 :97 ; 50/60 :99. Seuil 40 conservé, sans ajustement après le test réservé. Toutes les lectures demeurent incertaines, aucun nom accepté.

Contrôle réservé après gel des règles (12 noms des captures IMG_5478, IMG_5483, IMG_5486 ; déjà inspectés dans le benchmark V1, mais non utilisés pour calibrer V2/V3/V4). Les dix SHA-256 et dimensions vérifiées, recadrages originaux exacts du manifeste, annotations et lectures OCR CLI PSM11/7 reprises du rapport V1 sans recalcul OCR. Les 2277 références natives SDF128 réextraites via le script exact de l'archive, hash du pack 033a28eb228ade86c878f87138f27790312f03559ce85398c337ad93b75c5ab6 identique au V3. Exécution du véritable benchmark_identity_names.cjs avec les options V3 inchangées (multimasque, baseline32/capHeight25, tolerant-shape, découpage ciblé et pentes supplémentaires), puis rejeu V4 avec les règles gelées et sans exploration de seuils sur réservé. 12/12 noms analysés sans exception. Ce contrôle est un holdout de développement, pas une validation aveugle ou indépendante.

| Lecture | Réservé erreurs/176 | CER | Exact |
|---|---:|---:|---:|
| OCR PSM11 |49|27,84 %|6|
| OCR PSM7 |45|25,57 %|6|
| V3 hybride |49|27,84 %|3|
| V4 fallback |42|23,86 %|6|
| V4 contextual |40|22,73 %|6|

Fallback 2 améliorations, 10 égaux, 0 régression contre PSM11 ; contextual 4 améliorations, 8 égaux, 0 régression. Contextual améliore deux cas face à fallback : H.U.L.K. of S.C.R.U.B.S (15->14), X-Ac0demy (2->1). SIGMA INFAMOUSLY STRANGE (rang38) : OCR11 « iM », OCR7 « SIGMA », V3 14 erreurs, V4 19 ; le défaut principal est maintenant la détection des OCR partiels, non traitée par cette politique. Aucun réajustement des règles à la suite de ce contrôle.

Bilan des 40 noms (609 scalaires) : OCR11 170 erreurs (27,91 %), OCR7 169 (27,75 %), V3 185 (30,38 %), fallback145 (23,81 %), contextual137 (22,50 %), soit 19,4 % d'erreurs en moins contre OCR11 et 18,9 % contre OCR7. Tous 17 noms exacts pour OCR11/7 et V4, V3 10. Les gains sont surtout des diminutions d'erreur sur les noms incorrects ; pas de gain de nombre de noms exacts. Labels Unicode non certifiés, placeholder [symbol] compté littéralement. Toutes les sorties V4 sont abstentionnistes. Pas de latence Safari ni de benchmark de bout en bout avec Tesseract navigateur. Les deux rapports privés (aucun raster ni font) : identity-arbitration-v4.json SHA-256 1adb6edc51658a2e1545bc43fbd6b12f3d6076e9390203d2db1ee143d5e75598 ; identity-arbitration-v4-reserved.json SHA-256 272fd297005355ed0a3461fec0c2c6600e7889fe40c8c2cccb48938f2ff919c6. Reproduction : node experiments/war-result-recognition/tools/benchmark_identity_arbitration.cjs /private/identity-real-benchmark-v3.json ; pour réservé, exécuter d'abord benchmark_identity_names.cjs sur les 12 crops/lectures avec config V3 puis passer son rapport au nouvel outil avec argument reserved-for-later-validation.

Validation : tests ajoutés au fichier reconstruction, commit 3d24ae5f8078bd18e35f0e27a576b5b33115c1a6. CI Node 22 run 49031251880, job 150815522289, 4/4 fichiers de tests, zéro échec. Dernier run dédié du commit outil 92c4afa65b2a606a67e824a8cd5aa18899e902fe : 49031592536 success. Deux workflows historiques de capacités MSF restent en échec sur la branche, hors périmètre et cause non établie. Aucun déploiement, fusion ou modification des autres moteurs. Prochaine priorité : traitement des OCR partiels, ambiguïtés de segmentation/espaces et classement des candidats homoglyphes, puis un nouveau corpus inédit et qualification Safari, avant toute acceptation automatique ou intégration au laboratoire commun.

## Reconstruction hybride locale V5 — OCR spatial et alternatives locales (12 décembre 2026)

### Implémentation

La nouvelle voie opt-in ajoute analyzeOcrSpatialCoverage et reconstructLocalNameEvidence. Elle conserve chaque lecture PSM comme source distincte, mesure la part d'encre du masque comprise dans l'union des boîtes OCR, repère les régions d'encre hors boîtes et rattache les boîtes aux glyphes par intersection géométrique. L'unique adaptation avant ces fonctions concerne l'API navigateur déjà expérimentale analyzeNameRegion : elle préserve les boîtes reçues et appelle V5 seulement si localHybrid=true. La voie par défaut est inchangée ; le préfixe du moteur jusqu'à cette API expérimentale est octet pour octet identique au blob V4. Les boîtes sont remises à l'échelle vers le crop RGB d'origine. Une couverture complète est seulement géométrique : elle ne prouve pas qu'une chaîne OCR contient tous les caractères du nom.

Quand Tesseract fournit des boîtes de symboles, elles sont préférées aux boîtes de mots. Sinon, une boîte de mot peut être projetée sur des glyphes si le nombre de graphèmes est identique et que l'ordre visuel gauche-droite est monotone. Chaque caractère obtenu par cette projection reste explicitement une hypothèse dérivée d'une boîte de mot ; la confiance conservée est identifiée comme confiance du mot, jamais comme confiance du caractère. Cette projection est désactivée pour les textes hébreux/arabe. Si l'alignement n'est pas sûr, la lecture reste au niveau du mot.

Chaque segment conserve texte, source, PSM, confiance de token, boîte source, glyphe aligné, couleur et incertitude Unicode. Les lectures OCR et hypothèses visuelles complètes restent aussi disponibles séparément. Les alternatives locales sont assemblées par un faisceau borné : six hypothèses visuelles, 32 combinaisons par lecture, trois choix visuels par glyphe. L'élagage conserve la possibilité de traiter les régions ultérieures et indique désormais explicitement si la recherche a été tronquée. Les candidats n'ont aucun classement calibré ; text reste null, uncertain=true et exactEncodingConfirmed=false. La complétude structurelle d'un assemblage n'est pas une reconnaissance exacte. Un premier défaut qui interrompait l'assemblage après l'atteinte du budget a été détecté par fixture et corrigé avant le benchmark rapporté.

Le script privé prepare_identity_local_v5_inputs.py vérifie les dix SHA-256 des captures du manifeste, produit 40 crops fixes de 510 × 50 px et exécute Tesseract CLI 5.5.0 en anglais, PSM 11 et 7, sur des images agrandies 2× par bicubique. Ses crops et ses 80 lectures ont été comparés élément par élément aux entrées effectivement utilisées pour le rejeu : égalité des pixels, textes, confiances et boîtes. Le contrôle local-background au plancher 24 avec marges confirmées détecte zéro pixel de premier plan dans les marges droite et basse des 40 crops. Les marges restent une hypothèse du protocole.

### Résultats sur le même recadrage

Le pack Unity transmis a été vérifié avant extraction : SHA-256 de l'archive privée 6afdcc6724bb21a22c4ecc3d60d314550935f73778e9ff5e2e488b81d1d734d9 ; SHA-256 de msf-10.5.0.data(2).gz 8263126da3a767f42d3306d9f7045f98aeab8d5ff69014cf8a194ac1f88c2c2d. Sa signature est celle d'un WebData Unity brut, pas d'un flux gzip. Le pack extrait de 2277 références natives correspond au SHA-256 historique 033a28eb228ade86c878f87138f27790312f03559ce85398c337ad93b75c5ab6. Aucun raster, nom de police, fichier de police, pack ou capture n'a été ajouté au dépôt.

Le moteur JavaScript intégral de la branche a été exécuté sous Node 24 avec trois profils de masque (sensible, core relatif et sélectif), la segmentation ciblée et les deux pentes supplémentaires déjà présentes. Les labels sont des transcriptions visuelles provisoires, fournis uniquement à l'étape de calcul des métriques. Les 28 lignes de développement servent à l'exploration ; les 12 lignes réservées ont déjà été inspectées dans les étapes antérieures et ne sont donc pas un test indépendant.

| Méthode | Développement (433 scalaires) | Réservé déjà inspecté (176) | Total (609) |
|---|---:|---:|---:|
| OCR PSM 11 | 188 / 43,42 % / 6 exacts | 29 / 16,48 % / 5 exacts | 217 / 35,63 % / 11 exacts |
| OCR PSM 7 | 188 / 43,42 % / 5 exacts | 28 / 15,91 % / 5 exacts | 216 / 35,47 % / 10 exacts |
| V4 fallback, mêmes crops V5 | 178 / 41,11 % / 6 exacts | 28 / 15,91 % / 5 exacts | 206 / 33,83 % / 11 exacts |
| V4 contextual, mêmes crops V5 | 195 / 45,03 % / 6 exacts | 32 / 18,18 % / 5 exacts | 227 / 37,27 % / 11 exacts |
| Oracle a posteriori de toutes les sources V5 | 155 / 35,80 % / 7 exacts | 27 / 15,34 % / 5 exacts | 182 / 29,89 % / 12 exacts |
| Oracle a posteriori des assemblages locaux V5 seuls | 370 / 85,45 % / 1 exact | 139 / 78,98 % / 0 exact | 509 / 83,58 % / 1 exact |

L'oracle V5 minimise après coup la distance entre toutes les hypothèses candidates et le label connu. Il ne correspond ni au top 1, ni au top 5, ni à une décision disponible en production. L'unique nom exact supplémentaire au-delà des lectures PSM seules provient d'un assemblage local dans le développement ; le ranking ne sait pas encore le sélectionner. Les assemblages locaux seuls sont très faibles et ne dépassent pas l'OCR. Les mesures historiques V4 sur les anciens crops ne sont pas directement comparables à cette campagne : seul V4 recalculé sur les mêmes nouveaux crops sert de référence ici.

Sur les 80 lectures PSM, 72 ont une couverture d'encre mesurable : 26 couvrent tout le masque détecté et 46 laissent de l'encre hors boîtes ; 8 n'ont pas de géométrie exploitable. Couverture moyenne parmi les lectures mesurables : 0,9468 (0,9234 développement ; 0,9969 réservé). Cela ne mesure pas l'exhaustivité linguistique de l'OCR. Le budget de combinaisons a été tronqué pour 37 des 40 noms ; les listes V5 ne sont donc pas exhaustives.

Le temps médian de reconstruction locale sous Node est de 3,64 ms (P95 développement 7,16 ms), hors traitement des masques, matching visuel et OCR. Le traitement visuel complet par nom a une médiane de 1,60 s sur le développement (P95 2,64 s) et de 1,11 s sur les 12 lignes réservées (P95 2,27 s). Le rejeu complet de 40 noms dure 62,98 s ; le maximum RSS du processus est de 371752 KiB (environ 363 MiB), incluant le pack, les 40 crops RGBA chargés, le rapport de candidats et le runtime Node. Ce chiffre n'est ni une mesure par capture ni une estimation mémoire mobile. Ces durées proviennent d'un conteneur Node, sans mesure Safari iOS, Android ni navigateur Discord ; elles ne qualifient pas les performances mobiles. Le benchmark distingue le temps d'assemblage du temps du moteur visuel, mais ne mesure pas encore le temps OCR total ni une latence de bout en bout navigateur.

### Qualification et reproduction

Syntaxe vérifiée et cinq suites Node sur cinq réussies localement sous Node 24, notamment les tests de couverture, boîtes de symboles, projection de caractères depuis une boîte de mot, conservation de l'ordre RTL, provenance des couleurs, budget et abstention. Le workflow Identité ajoute une qualification synthétique Chromium et WebKit avec la version Playwright 1.54.0 épinglée ; ces exécutions GitHub Actions sont encore à obtenir. Ce test n'est pas une validation iPhone Safari réel.

Reproduction privée : extraire le pack avec extract_identity_pack.py et --include-fallbacks ; préparer crops et lectures avec :
python experiments/war-result-recognition/tools/prepare_identity_local_v5_inputs.py /private/identity-ranking-corpus-v1.json /private/screenshots /private/v5-crops.json /private/v5-reads.json
Puis exécuter benchmark_identity_local_v5.cjs avec la configuration fixe : multiMask=true, boxScaleX=0.5, boxScaleY=0.5, tolerant-shape, ancres baseline=32 et capHeight=25, ocrWeight=0.2, coreFraction=0.75, coreRadius=7, localThresholdFloor=24, targetedSegmentation=true, targetedExtendedShears=true, confirmBlankMargins=true, max 6 hypothèses, 32 combinaisons et 3 choix par glyphe. Les crops, lectures, pack et rapport complet restent privés.

Conclusion expérimentale : V5 augmente le plafond des candidats, mais n'a pas encore de politique de classement sûre ni de gain démontré en top 1. Le taux de candidats exacts ne peut pas justifier une acceptation automatique. Prochaine recherche : classer les alternatives à partir de preuves calibrables et locales, mesurer top 1/top 5 sans consulter les labels pour choisir les paramètres, puis attendre un nouveau corpus inédit avant toute qualification indépendante. La PR #707 reste en brouillon ; aucune fusion, publication ou modification des autres moteurs.


## Addenda après le rejeu V5 et l’écran d’accord

Ces résultats complètent la section V5 précédente. Les lignes sur les premières qualifications (« encore à obtenir » et cinq tests) décrivent l’état antérieur et sont remplacées par ce relevé final.

Le benchmark de provenance a été rejoué après correction d’un défaut dans `localVisualGlyphChoices` : quand un candidat visuel correspondait au texte de glyph choisi, le doublon était supprimé avant de conserver son score, sa collection et sa police. Le moteur associe désormais au texte sélectionné le candidat exactement correspondant. Ce score reste une mesure de matching non calibrée ; aucun classement ou seuil d’acceptation n’en dépend. Le correctif est couvert par le test V5 de provenance. Le rejeu exact donne le même CER et les mêmes comptes d’exacts que le rapport V5 ci-dessus. Son SHA-256 privé est `91f09288588b2a16043ea7266bb637a3c228235257a411bb5c5efd428adc7126`.

Une expérience supplémentaire teste une règle explicable, sans réglage de paramètres : une chaîne devient seulement « éligible » si OCR PSM 11, OCR PSM 7 et V4 fallback sont strictement identiques. Cette règle est rejetée comme décision d’identité. Sur les 28 noms de développement, 21 sont éligibles, mais 16 de ces 21 ne sont pas exacts vis-à-vis des transcriptions provisoires (114 erreurs sur 319 scalaires). Sur les 12 noms déjà inspectés, 9 sont éligibles, avec 4 non exacts (6 erreurs sur 137 scalaires). Les sources sont corrélées, puisque V4 fallback exploite déjà l’OCR et l’analyse visuelle ; le meilleur résultat du petit groupe réservé ne constitue pas une confirmation indépendante. Le script reproductible `benchmark_identity_local_v5_consensus.cjs` et ses tests ne publient aucun texte reconnu et gardent `productionText: null`.

Le job navigateur a d’abord échoué avant lancement des tests, parce que `ubuntu-latest` résolvait vers Ubuntu 26.04, non pris en charge par Playwright 1.54.0. Le job seul est maintenant épinglé à Ubuntu 24.04 ; les autres workflows ne sont pas modifiés. Le workflow Identité #13, run `49042371215`, a réussi sur le commit `49f520f1993e21190a881ec7adc6f2e7e08b0d7a` : les six suites Node sous Node 22 et la qualification synthétique Chromium 139 / WebKit 26. Le parcours navigateur contrôle l’API expérimentale, les deux appels PSM, les boîtes redimensionnées, la provenance/couleur, l’abstention et la libération des canvases temporaires. Il ne valide ni Safari iOS sur appareil réel, ni une capture MSF réelle dans le navigateur. Les deux workflows historiques `rebuild-msf-capabilities` et `update-msf-capabilities` échouent encore ; ils sont hors périmètre et n’ont pas été modifiés.

Cette règle d’accord ne résout pas la sélection entre les alternatives V5. La couverture top 1/top 5 reste donc non qualifiée ; l’ordre d’émission n’est pas un classement et l’oracle reste une borne a posteriori. Le moteur demeure en abstention. La PR #707 reste ouverte en brouillon, sans fusion, déploiement, remplacement du moteur existant ni modification des deux autres moteurs.


## Correction du protocole de recadrage — 14 décembre 2026

Cette section remplace toute comparaison antérieure qui traitait le recadrage V5 fixe comme une variation conservant la fenêtre historique. La PR #707 reste ouverte en brouillon. Aucun moteur de production ni autre chantier n’a été modifié.

### Référence historique rétablie

Les ressources privées ont été restaurées et leurs empreintes vérifiées avant exploitation. Les dix captures correspondent aux empreintes du manifeste; les JSON privés et la spécification passent SHA256SUMS. Les signatures du fichier Unity, du JavaScript et du WASM ont été vérifiées malgré les extensions .gz trompeuses. L’extraction du pack restitue 2 277 références et son empreinte correspond à l’archive historique. Aucun fichier privé, capture, police ou pack n’est ajouté au dépôt.

Le manifeste privé identity-ranking-corpus-v1 fournit les 40 rectangles individuels de 430 × 42 pixels. Le rejeu utilise Tesseract 5.5.0, anglais, PSM 11 et 7, agrandissement Pillow bicubique 2× et sortie TSV. Le parseur conserve la colonne text brute, y compris les guillemets et tabulations. Sur le protocole manifeste, les deux lectures reproduisent exactement les 40/40 lignes OCR archivées.

| Méthode sur les rectangles historiques | Erreurs / 609 | CER | Noms exacts |
| --- | ---: | ---: | ---: |
| OCR PSM 11 | 170 | 27,91 % | 17/40 |
| OCR PSM 7 | 169 | 27,75 % | 17/40 |
| V3 hybride archivée | 185 | 30,38 % | 10/40 |
| V4 conservatrice, moteur historique | 145 | 23,81 % | 17/40 |
| V4 contextuelle, moteur historique | 137 | 22,50 % | 17/40 |

Le rejeu V4 a chargé le moteur privé dont le blob exact est 4ccb9493f70dfadf506aaf4ec3eff28f3bb59f5c et les preuves visuelles V3 du blob 49d548f42877cf19414d0ac1fa5bc7786d3a3968. Les transcriptions restent provisoires et ne certifient pas les identités Unicode.

### Ablations de recadrage

Les variantes contrôlées conservent le rectangle du manifeste puis ajoutent, séparément, 80 pixels à droite, 8 pixels en haut et en bas, ou les deux. L’agrandi 510 × 58 préserve intégralement les pixels historiques; son aire est 63,8 % plus grande.

| Protocole | Taille | Fenêtre historique complète | PSM 11 : erreurs / exacts | PSM 7 : erreurs / exacts |
| --- | ---: | ---: | ---: | ---: |
| Manifeste historique | 430 × 42 | 40/40 | 170 / 17 | 169 / 17 |
| V5 fixe avec y constant | 510 × 50 | 12/40; 28 coupent le haut | 217 / 11 | 216 / 10 |
| Extension horizontale seule | 510 × 42 | 40/40 | 138 / 19 | 155 / 20 |
| Extension verticale seule | 430 × 58 | 40/40 | 117 / 21 | 124 / 19 |
| Extension horizontale et verticale | 510 × 58 | 40/40 | 96 / 22 | 99 / 21 |

La géométrie fixe remplace les y individuels du manifeste par 264 + 96 × indice. Elle omet 91 160 pixels d’aire historique au total, tous en haut des 28 rectangles incomplets; aucun rectangle historique n’est coupé en bas. Le masque V5 local-background au seuil 24 détecte 4 565 pixels de premier plan historiques hors de la fenêtre fixe, sur 26 lignes. C’est une perte typographique observée, pas une hypothèse. L’extension verticale seule améliore davantage le CER OCR que l’extension horizontale seule; leur combinaison est la meilleure variante historique mesurée. Cette observation ne constitue pas encore une généralisation à de nouvelles captures.

### Rejeu V4 contrôlé et vrai moteur V5

Le tableau V4 ci-dessous remplace uniquement les lectures OCR dans les preuves visuelles V3 archivées et exécute le moteur V4 historique. Il isole l’effet OCR et ne prétend pas recalculer la segmentation visuelle des nouveaux rectangles.

| Protocole | V4 conservatrice : erreurs / exacts | V4 contextuelle : erreurs / exacts |
| --- | ---: | ---: |
| Manifeste historique | 145 / 17 | 137 / 17 |
| V5 fixe | 186 / 11 | 165 / 12 |
| Extension horizontale | 120 / 20 | 113 / 20 |
| Extension verticale | 117 / 21 | 113 / 21 |
| Extension complète | 97 / 22 | 94 / 22 |

Le véritable moteur JavaScript du HEAD 70baa8e45a07b3bb19ef702776390426d3ef748f a ensuite été exécuté sur les 40 noms pour chacun des cinq protocoles, avec le pack natif privé vérifié. Les sorties de l’arbitrage de chaque exécution ci-dessous utilisent des masques et preuves visuelles recalculés sur le rectangle correspondant; elles ne remplacent donc pas le rejeu V4 contrôlé.

| Protocole | Arbitrage conservateur : erreurs | Arbitrage contextuel : erreurs | Oracle de tous les candidats V5 : erreurs / exacts | Oracle local seul : erreurs / exacts | Combinaisons locales au budget |
| --- | ---: | ---: | ---: | ---: | ---: |
| Manifeste historique | 145 | 148 | 128 / 17 | 493 / 2 | 37/40 |
| V5 fixe | 206 | 227 | 182 / 12 | 510 / 1 | 37/40 |
| Extension horizontale | 120 | 122 | 106 / 20 | 477 / 2 | 38/40 |
| Extension verticale | 117 | 126 | 104 / 21 | 415 / 2 | 40/40 |
| Extension complète | 97 | 103 | 89 / 22 | 471 / 2 | 40/40 |

Les CER se calculent sur 609 scalaires provisoires. L’oracle choisit après coup le meilleur candidat à l’aide de la transcription; il ne représente aucune prédiction automatique. Les listes V5 ne sont pas classées : top 1, top 5 et top N restent indisponibles. L’oracle V5 historique retrouve les mêmes 17 noms exacts que les deux OCR, sans ajouter de nom exact; il réduit seulement le total d’erreurs de caractères. Le local seul est très mauvais. Sur l’extension complète, l’oracle atteint 89 erreurs et 22 noms exacts, mais reste non classé et n’ajoute aucun nom exact à PSM 11. Aucun gain de production n’est revendiqué.

### Couverture spatiale, masques et segmentation

Les boîtes OCR fournissent une géométrie mesurable pour 71/80 lectures historiques; 23 de ces lectures couvrent tous les pixels de premier plan du masque choisi. Sur l’extension complète, les 80 lectures ont une géométrie, mais aucune ne couvre tout le premier plan détecté. La couverture dépend du masque et des boîtes; elle ne prouve pas que le texte OCR est complet et ne constitue pas une probabilité.

Les trois profils de masque sont réexécutés pour chaque protocole. Les rapports privés conservent les pixels détectés, les hypothèses segmentées, les glyphes avec support couleur, les séquences portant des marques combinatoires, les coûts de partition, les budgets épuisés, les boîtes OCR et les régions non couvertes. Ces compteurs décrivent les hypothèses émises; ils ne mesurent pas l’exactitude des couleurs, accents ou frontières de glyphes. Aucune référence Unicode certifiée par glyphe n’est disponible pour les 40 lignes.

Chaque campagne V5 locale a duré environ 60 à 69 secondes sur Node 24.24.0, avec un RSS maximal d’environ 350 à 367 Mio. C’est une mesure hors ligne sur cet environnement, pas une qualification mobile. Les tests navigateur sur le runner GitHub, Safari iOS réel, Chrome Android, PWA et appareil Discord restent des validations distinctes.

### Sources autorisées pour les identités

Le manuel MSF transmis décrit /player/v1/alliance/card, qui renvoie la fiche de l’alliance du compte autorisé, et /player/v1/alliance/members. Il ne documente pas de classement mondial récupérable. /player/v1/alliance/{allianceId}/card nécessite un identifiant explicite et des droits; aucune restriction n’a été contournée.

Le dépôt losp-roster-service sur le HEAD bfa9103214c060531612f167824528513a18f037 expose /api/public/guest-season-ranks à partir de captures AllianceCard déjà autorisées. Cette projection ne fait pas d’appel Scopely lors de sa lecture, ne contient que les alliances invitées approuvées et conserve une fenêtre glissante de 22 jours. C’est une source de vérification possible pour une partie du corpus, pas un référentiel global ni un lien temporel automatique vers chaque capture. Quelques correspondances officielles candidates ont été conservées dans le rapport privé; elles ne certifient pas les 40 identités ni la capture exacte. Les détails et niveaux de confiance ne sont pas publiés dans le dépôt.

### Décisions et suite

1. Le protocole par défaut des outils revient aux coordonnées exactes du manifeste. Les protocoles fixes et élargis restent disponibles sous des noms distincts pour reproduire les ablations.
2. Le gain OCR de l’extension complète est conservé comme résultat du corpus historique, avec ses contrôles séparés; le recadrage fixe est rejeté.
3. La divergence de V4 contextuel sur le rectangle historique est localisée : l’arbitrage conservateur produit les mêmes 40 sorties; le contexte modifie 5 sorties, dont 4 empirent et 1 s’améliore, pour +11 erreurs nettes. La différence vient de la preuve visuelle recalculée par le chemin multi-masque V5 au lieu des preuves V3 archivées. Quatre décisions « deux lectures OCR faibles » gardent leur motif, mais le nom visuel sous-jacent diffère; une décision de marque décorative n’est plus déclenchée.
4. Le classement V5 demeure la faiblesse principale. Le plafond de candidats ne doit jamais être annoncé comme top 1. La reconstruction locale est maintenue comme piste expérimentale avec budgets et provenance explicites.
5. Les 12 lignes réservées ont déjà été inspectées; elles ne constituent pas une qualification indépendante. Aucune fusion ni publication n’est autorisée par ce journal.



## Résultat final de la qualification de reprise — 14 décembre 2026

Le workflow Identité run `49333904963` a terminé avec succès sur le commit de code `da4781b746b6e3c04c439380296a0ea5ff32ed0c`. Le job `identity-node` a exécuté les suites Node exactes du dépôt et a réussi; le job `identity-browser` a installé Playwright 1.54.0 avec Chromium et WebKit puis a réussi la qualification synthétique dans les deux moteurs. Cela valide le code et les parcours synthétiques CI. Cela ne remplace ni une validation Safari iOS sur appareil réel, ni Chrome Android, ni Discord/PWA sur appareil.

La qualification a donc confirmé la reproductibilité du moteur et de ses nouvelles interfaces sur Node, Chromium et WebKit pour ce commit précis. Le commit documentaire qui consigne ce résultat n’altère aucun fichier exécuté par le workflow. Les deux workflows historiques de capacités MSF restent hors de ce périmètre et demeurent non modifiés.


## Réduction du coût de matching V5 — 14 décembre 2026

Un profil CPU Node d’une zone réelle (2 264 échantillons, 2,43 s) attribue 1 293 échantillons cumulés, soit 57,1 %, à `glyphShapeScores` dans les frames V8 correspondantes. Le goulot mesuré se trouve donc dans la comparaison de descripteurs avec les références typographiques, pas dans l’assemblage OCR local.

La bibliothèque ajoute un cache LRU borné à 128 résultats par collection. Sa clé inclut le masque normalisé, le ratio, la stratégie, les seuils, l’exclusion de provenance et les options morphologiques; pour la correction d’inclinaison, elle inclut aussi le masque et les dimensions sources. Les résultats stockés sont des instantanés isolés; les lectures répétées reçoivent une copie, et `clearMatchCache()` permet de libérer le cache. Les diagnostics exposent hits, misses et taille courante.

Sur le protocole historique, avec le même Node 24.24.0, les mêmes 40 rectangles et la même configuration, un rejeu sans cache a duré 70,74 s, contre 54,99 s avec le cache (−22,3 % sur cette paire). Les médianes de traitement visuel par zone sont passées de 1,687 à 1,354 s; le P95 de 2,733 à 1,892 s. Une paire précédente mesurait 64,15 s contre 56,92 s : les exécutions isolées varient, mais les deux essais sont en faveur du cache. Sur le rejeu final, 1 956 appels ont été servis depuis 10 308 misses. La comparaison complète des sorties hors durées est identique : CER, exacts, candidats, provenance et abstentions ne changent pas.

Le pic RSS Node observé sur le rejeu final est de 383 580 Kio avec cache contre 355 116 Kio sans cache, soit environ 27,8 Mio de plus. Ces mesures de haute eau varient selon l’exécution et proviennent d’un benchmark hors ligne de 40 zones; elles ne qualifient pas la mémoire d’une capture isolée sur iPhone ou Android. Le cache reste expérimental jusqu’à une mesure réelle mobile. L’oracle V5 et la disponibilité top 1/top 5/top N ne changent pas.

Quatre nouveaux tests couvrent l’isolation des copies, les options de clé, la géométrie shear et l’éviction/vidage du cache. Le workflow de qualification a réussi sur `fd6455eb5a18ee8454c570c111fdd0fa8ba4a65c`, run `49338937834` : Node, Chromium et WebKit. Cette qualification synthétique ne constitue pas un essai mobile réel. Aucun fichier privé n’a été ajouté au dépôt.


## Ablations de recherche et règles de classement — 14 décembre 2026

Les paramètres de recadrage sont restés identiques. Les transcriptions provisoires n’ont servi qu’à mesurer les sorties produites, après génération.

| Variante de reconstruction locale | Candidats total | Lignes avec budget épuisé | Oracle candidat : erreurs / 609, exacts | Oracle local seul : erreurs / 609, exacts | Temps Node |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6 hypothèses visuelles, 32 assemblages | 1 271 | 37/40 | 128 / 17 | 493 / 2 | 54,99 s |
| 6 hypothèses, 64 assemblages | 2 211 | 35/40 | 128 / 17 | 493 / 2 | 55,73 s |
| 12 hypothèses, 32 assemblages | 1 511 | 37/40 | 125 / 17 | 493 / 2 | 56,33 s |
| 12 hypothèses, 64 assemblages | 2 471 | 37/40 | 125 / 17 | 493 / 2 | 57,25 s |

L’augmentation du budget d’assemblage double presque le volume, ne retire que deux lignes de l’état tronqué, et ne change aucun résultat oracle; elle est rejetée. Doubler les hypothèses visuelles ajoute 240 candidats et réduit l’oracle global de trois erreurs de caractère, mais ne rend aucun nom complet supplémentaire exact et ne change pas l’oracle d’assemblage local. Ce gain de plafond après coup est trop marginal pour retenir le surcroît de candidats et de durée. La combinaison des deux limites n’apporte rien de plus. Le défaut 6/32 est conservé.

Les sorties V5 par texte ne sont pas classées. Un contrôle exploratoire regroupant les textes identiques a montré 455 répétitions parmi 1 271 candidats, majoritairement entre assemblages PSM 11 et PSM 7. Les répétitions portent des chemins et provenances distincts; elles ne sont donc pas supprimées automatiquement. Un futur classement devra agréger leur soutien sans effacer ces preuves géométriques.

Une règle de décision fondée sur la stricte égalité des OCR directs PSM 11 et 7 accepte 21/28 lignes de développement, dont 10 restent incorrectes; sur les 12 lignes réservées déjà inspectées, elle en accepte 8 dont 2 incorrectes. Une règle de support ad hoc accepte 13/28 (6 exactes, 7 incorrectes) et 6/12 (3 exactes, 3 incorrectes). Ces sources sont corrélées, l’assemblage local réutilise les lectures OCR, et les 12 lignes ne sont pas indépendantes. Les deux règles sont rejetées : aucun top 1 n’est déclaré et les seuils ne sont pas calibrés.

Les collections d’assemblages locaux seules atteignent 493 erreurs et seulement 2 noms exacts sur 609 scalaires provisoires. L’oracle global V5 reste un plafond a posteriori; le CER plus bas des candidats ne constitue pas une amélioration automatique. Top 1, top 5, top N, calibration, qualité Unicode certifiée et décision d’abstention restent ouverts.


## Ablations de préparation OCR, marges et matching ciblé — 14 décembre 2026

Les dix captures sources ont passé les contrôles SHA-256 du manifeste. Toutes les mesures OCR ont été exécutées avec Tesseract 5.5.0, modèle eng. Les noms du corpus restent des transcriptions visuelles provisoires, pas des identités Unicode certifiées. Les images, leurs sorties détaillées et le pack typographique privé ne sont pas publiés.

### Préparation d’image OCR

Un balayage de 22 préparations a produit 3 520 lectures sur 40 noms, deux recadrages et PSM 11/7. Les dimensions de départ sont restées strictement séparées : rectangles individuels du manifeste versus extension expérimentale de 80 px à droite et 8 px en haut et en bas. Aucun paramètre de préparation n’a été choisi selon le nom attendu.

| Protocole | Méthode | Erreurs / 609 | Noms exacts |
| --- | --- | ---: | ---: |
| Manifeste | RGB brut PSM 11 / PSM 7 | 170 / 169 | 17 / 17 |
| Manifeste | Masque local clair T8 PSM 11 / PSM 7 | 114 / 110 | 18 / 18 |
| Extension complète | RGB brut PSM 11 / PSM 7 | 96 / 99 | 22 / 21 |
| Extension complète | Masque local clair T8 PSM 11 / PSM 7 | 120 / 122 | 17 / 15 |

Le masque local aide fortement sur les fenêtres historiques, mais régresse nettement sur 510×58. Le RGB brut reste la référence expérimentale sur l’extension. Le résultat confirme que la préparation dépend du recadrage; aucun prétraitement universel n’est retenu.

### Ablation indépendante des marges

Un second balayage a évalué 14 géométries, en PSM 11 et 7, soit 1 120 lectures. Chaque géométrie est définie par rapport au rectangle propre à la ligne dans le manifeste.

| Marges ajoutées | PSM 11 : erreurs / exacts | PSM 7 : erreurs / exacts |
| --- | ---: | ---: |
| Aucune | 170 / 17 | 169 / 17 |
| Droite 40, haut/bas 8 | 98 / 22 | 101 / 21 |
| Droite 80, haut/bas 8 | 96 / 22 | 99 / 21 |
| Droite 120, haut/bas 8 | 111 / 22 | 109 / 21 |
| Droite 160, haut/bas 8 | 125 / 22 | 110 / 21 |
| Droite 80, haut/bas 0 | 138 / 19 | 155 / 20 |
| Droite 80, haut 4 / bas 12 | 99 / 22 | 96 / 23 |
| Droite 80, haut 12 / bas 4 | 100 / 22 | 106 / 21 |
| Gauche 16, droite 80, haut/bas 8 | 185 / 0 | 205 / 0 |

Le PSM 7 avec haut 4 et bas 12 atteint 96 erreurs et 23 exacts. Il gagne trois erreurs et deux noms exacts sur les 28 lignes de développement par rapport au PSM 7 à marges 8/8, puis deux erreurs et deux noms exacts sur les 12 lignes réservées déjà inspectées. Ce sont les mêmes 40 noms provisoires; ce n’est pas une qualification indépendante ni un réglage accepté.

Le proxy de contraste local relève beaucoup de pixels dans les extensions haute et droite, presque aucun dans la bande basse, et du signal dans l’extension gauche. Pourtant l’ajout à gauche dégrade fortement l’OCR; les grandes fenêtres droite 120/160 régressent aussi. La présence de contraste ne distingue pas le nom des composants voisins. La grille ne qualifie aucun recadrage adaptatif. Les coordonnées du manifeste restent immuables; une fenêtre automatique devra estimer les marges depuis la géométrie de l’encre et arrêter avant les lignes ou éléments voisins.

### Arbitrage OCR multihypothèses

Le classement des variantes corrélées donne, sur le manifeste, 100 erreurs / 21 exacts au meilleur CER top 1 étudié; une règle à support borné atteint 111 erreurs / 23 exacts. Sur l’extension, la meilleure politique top 1 testée atteint 123 erreurs / 23 exacts, donc moins bien que le RGB PSM 11 à 96 / 22. Le top 5 contient 24 noms exacts; son oracle fait 83 erreurs, et l’oracle après examen de tous les candidats 72 erreurs. Ces deux derniers chiffres sont des plafonds a posteriori, pas une reconnaissance automatique. Les confiances Tesseract ne sont pas calibrées et l’accord entre variantes n’est pas une preuve indépendante. Aucune politique de décision ou d’acceptation n’est retenue.

### Rejeu JavaScript V5 et divergence V4

Le véritable moteur JavaScript, le pack privé de 2 277 références et la configuration documentée ont été exécutés sur les mêmes 40 zones. Sur le manifeste, l’arbitrage conservateur/contextuel recalculé produit 145 / 148 erreurs, l’oracle de tous les candidats V5 128 erreurs / 17 exacts, et l’oracle des assemblages locaux seuls 493 / 2. Sur l’extension complète, les valeurs sont 97 / 103, puis 89 / 22 pour l’oracle V5, et 471 / 2 pour l’oracle local seul. Le top 1/5/N V5 reste indisponible sans classement calibré.

Le rejeu V4 contextuel historique à preuves V3 archivées conserve 137 erreurs. Le recalcul V5 des preuves visuelles monte à 148 : cinq lignes changent, quatre se dégradent et une s’améliore, soit +11 erreurs nettes. La cause documentée reste la nouvelle preuve visuelle multi-masque recalculée; l’arbitrage conservateur est identique. Le nombre 148 n’est pas présenté comme une nouvelle référence V4.

### Template Matching ciblé

Le déclenchement sur les divergences de cinq familles OCR a sélectionné 98 positions sur le manifeste et 99 sur l’extension. Le matcher JavaScript réel a interrogé chaque boîte à partir des trois masques de ligne complets V5 (sensible, core, sélectif), avec la bibliothèque native. Sur l’extension, le meilleur glyphe top 1 n’est correct que dans 1/97 cas par profil; le caractère attendu apparaît au top 5 dans 5/97, 6/97 et 8/97 cas. Les seuils produisent surtout ambiguïtés et faibles scores; aucune substitution de texte n’a été appliquée.

Sur les deux protocoles, 572 appels ont pris 4,49 s au total, médiane 5,2 ms et P95 8,2 ms par matcher, avec un pic RSS de 427 176 Kio. Le cache de 128 entrées a obtenu 0 hit et 572 misses. Ce prototype est plus court que la reconnaissance visuelle V5 intégrale (environ 53–57 s pour les deux jeux de 40 lignes, pic RSS 382–388 Mio), mais il traite seulement des positions déclenchées et ne reconstruit pas de nom; la comparaison de ressources n’est donc pas équivalente. Le surcoût mémoire et l’échec de précision écartent cette stratégie de production. L’essai précédent qui reconstruisait un masque indépendant dans les petits fragments OCR était également négatif.

### Sauvegarde et suite

Les scripts génériques de reproduction et leurs commandes sont ajoutés sous experiments/war-result-recognition/tools. Le journal ne contient que des mesures agrégées; un rapport privé exportable conserve les résultats détaillés. Aucun fichier de capture, police, ressource Unity ou bibliothèque propriétaire n’est ajouté. Le moteur de production n’a pas changé; les tests navigateur ne sont pas rejoués puisque seul l’outillage hors ligne et la documentation évoluent. Node local ne qualifie pas iOS Safari, Android Chrome ou le navigateur Discord.

Prochaine étape : tester un sélecteur géométrique d’extension haut/droite utilisant les composantes et les bandes réellement détectées, avec abstention aux frontières ambiguës, puis évaluer séparément la récupération spatiale OCR et un matching local qui conserve la relation aux glyphes voisins. Ne pas utiliser les transcriptions pour choisir les fenêtres.


## Probe de recadrage adaptatif par composantes — 14 décembre 2026

Un prototype hors ligne a construit un masque de contraste local sur une zone de recherche limitée à 16 px vers le haut, 160 px à droite et 16 px vers le bas. Il a estimé la hauteur des glyphes, recherché le corps de ligne dans la fenêtre historique, relié les composantes horizontales et attaché les petites marques voisines. Aucun nom attendu n’est transmis à la sélection de fenêtre.

Le signal ne sépare pas suffisamment les lettres des détails de l’interface : 26/40 zones ne forment aucun groupe de ligne exploitable; une autre n’a aucun composant central admissible; seulement 13/40 groupes sont retenus, dont 9 atteignent la limite droite de recherche. Les boîtes ne fournissent donc pas de frontière fiable avant l’élément voisin.

| PSM | Erreurs / 609 | Noms exacts | OCR manifeste |
| --- | ---: | ---: | ---: |
| 11 | 183 | 14/40 | 170 / 17 |
| 7 | 168 | 14/40 | 169 / 17 |

Le PSM 7 retire un caractère d’erreur, mais perd trois noms exacts; il est aussi très inférieur à la fenêtre étendue testée (96 erreurs / 23 exacts dans la variante PSM 7 haut 4/bas 12). Le prototype est rejeté. Son code de reproduction est nommé explicitement comme expérience rejetée; il n’est pas intégré au moteur. Les mesures détaillées restent dans le rapport privé.

La prochaine recherche de fenêtres adaptatives devra distinguer plus sûrement la ligne ciblée du contenu voisin. Une simple projection et un seuil de contraste local sont insuffisants sur ces captures. Les rectangles individuels du manifeste restent la référence; l’extension fixe demeure une comparaison de développement et ne devient pas un réglage universel.


## Audit individuel de la chaîne glyphique et localisation par famille d’écran — 15 décembre 2026

### Hypothèse et protocole

L’écart entre les glyphes isolés sous supervision et les positions OCR déclenchées suggérait que le matcher recevait souvent un fragment qui n’était pas un seul glyphe. Avant de modifier ses poids, l’audit a séparé boîtes OCR, fragments de masque, redressement et classement. Il a rejoué le véritable moteur JavaScript du dépôt, blob `42ac744cbe1744bb13f7f288dc51cf66e00baee4`, avec les 2 277 références locales (1 698 natives Ultimus et 579 spécialisées). Captures, polices, atlas, packs et sorties détaillées restent privés.

Le lien entre une position OCR et la transcription visuelle n’est pas toujours unique. L’alignement a été recalculé sur **tous** les chemins Levenshtein également optimaux, et non sur un chemin arbitraire : parmi 99 positions ciblées, 79 ont une correspondance scalaire non ambiguë, 19 restent ambiguës et une est non mappée. La mesure historique sur un seul chemin (97 positions) n’est pas un dénominateur fiable pour certifier la reconnaissance. Les sorties de caractères restent des étiquettes visuelles provisoires, pas des identités Unicode.

### Premier maillon défaillant observé : boîte OCR vers glyphe

Les transformations de coordonnées sont restées dans les limites des images et le facteur d’agrandissement ×2 avec inversion verticale des boîtes Tesseract est cohérent. En revanche, les boîtes de caractères OCR ne décrivent pas la silhouette d’un glyphe :

- 86/99 boîtes cibles recouvrent au moins une autre boîte OCR; 70/99 ont au moins 10 % de recouvrement par rapport à l’aire de la boîte cible.
- Dans l’exemple visuel rang 9, la boîte lue « y » englobe physiquement le « d », le « y » et une partie du « i ». Le premier défaut est ici l’association boîte OCR–glyphe, avant la classification.
- Selon le masque, les pixels de premier plan débordent de la boîte OCR dans 90 à 98 cas sur 99; un débordement d’au moins 10 % apparaît dans 58 à 81 cas. Recadrer ces masques par boîte ne donne donc pas une isolation indépendante garantie.
- L’ambiguïté d’alignement, le chevauchement de boîtes et le débordement peuvent se cumuler. Ces constats identifient un maillon fragile, mais ne permettent pas d’attribuer avec certitude chacune des 99 erreurs à un seul maillon.

Une planche privée permet de revoir pour les 99 cibles la capture, la boîte OCR, les trois masques concurrents, le fragment effectivement classé, son redressement et les cinq références classées. Elle reste hors du dépôt.

### Segmentation supervisée : contrôle de potentiel, pas système évalué

Un pilote manuel a tracé 10 glyphes diagnostiques sur des captures de développement : un groupe fusionné rang 9, six caractères décoratifs adjacents rang 35, et deux caractères témoins rang 36. Les coupes suivent la silhouette visuelle autant que possible, mais certaines lettres italiques se chevauchent; ces limites ne sont pas un oracle de vérité typographique. Les annotations n’entrent jamais dans la chaîne automatique évaluée.

Seules huit positions ont un indice automatique comparable. Le nombre de bonnes réponses top 1/top 5 est :

| Profil / stratégie | Automatique (8) | Frontière manuelle (8) |
| --- | ---: | ---: |
| Sensible local / forme tolérante | 0 / 0 | 0 / 0 |
| Sensible local / cisaillement | 1 / 1 | 0 / 0 |
| Adaptatif / forme tolérante | 0 / 3 | 1 / 2 |
| Adaptatif / cisaillement | 2 / 4 | 2 / 3 |
| Sélectif / forme tolérante | 0 / 1 | 0 / 1 |
| Sélectif / cisaillement | 2 / 3 | 1 / 1 |

Les frontières manuelles ne procurent donc pas de gain régulier. Plusieurs identifications visuellement exactes restent refusées par les seuils 0,90/0,04; un exemple reste ambigu. Le pack spécialisé seul place 0/8 bonnes réponses dans son top 5, alors que le pack natif large est nécessaire.

Conclusion limitée : une segmentation correcte ne suffit pas à rendre le matcher fiable sur ces exemples, mais l’échantillon est trop petit et les annotations trop provisoires pour quantifier un plafond de reconnaissance. Ne pas optimiser les poids ni promouvoir le redressement oblique sur cette seule base.

### Localisation des noms : deux familles d’écrans séparées

#### Classements

Un localisateur structurel a trouvé les cinq séparateurs cyan (en-tête et quatre rangées) sur 10/10 captures de classement, après vérification des empreintes SHA-256 du manifeste. Une fenêtre serrée autour de l’encre a d’abord échoué : les lignes horizontales cyan dominaient la projection verticale. Après suppression des rangées occupant au moins 55 % de la largeur projetée, trois seuils d’encre ont été balayés. À seuil 18, l’OCR obtient 102 erreurs / 22 noms exacts en PSM 11 et 106 / 21 en PSM 7; la référence RGB à extension historique complète donne 96 / 22 en PSM 11. Les lectures concordent sur 38/40 rangées : deux régressent, aucune ne s’améliore. Le localisateur est donc un diagnostic structurel utile, mais sa fenêtre encre n’est pas activée comme préparation OCR.

L’estimation automatique des bords horizontaux a été rejetée : même avec 32–48 px de marge, elle tombe à 201 erreurs / zéro nom exact (PSM 11) et 197 / zéro (PSM 7). La phrase de faible contraste à droite est tronquée. Le rectangle étendu complet reste un témoin de développement, pas une dimension universelle.

#### Résultats de guerre

Les captures de résultats ont été analysées séparément : deux noms encadrent des emblèmes centraux, trophées et scores. Une première région large mord sur ces composants; une région affinée selon le rapport d’aspect donne plusieurs lectures OCR reconnaissables mais sans vérité certifiée pour calculer CER ou noms exacts. Un prototype fondé uniquement sur la hauteur logique échoue ou se dégrade sur deux captures de 1536×1009 et est rejeté. Les profils restent exploratoires et ne sont pas intégrés. Une qualification utile exigera davantage de captures de résultats annotées visuellement.

### Bibliothèque, classement et abstention

Sur les 79 positions à correspondance non ambiguë, le meilleur top 5 agrégé du matcher reste faible et très dépendant du couple masque/redressement : 6/79 pour le masque sélectif sans cisaillement, 6/79 pour l’adaptatif avec cisaillement, 4/79 pour le sensible local. Le top 1 ne dépasse pas 1/79 pour les profils sans cisaillement et 1/79 pour les variantes avec cisaillement (selon les profils, aucun gain global robuste). Un cisaillement améliore parfois le top 5 et en détériore parfois un autre; aucune variante n’est retenue par défaut. Au seuil historique, une hypothèse sensible erronée est acceptée sur le jeu réservé précédemment inspecté; les autres profils s’abstiennent sur ces cibles. Cette abstention ne rend pas les candidats correctement classés.

Ces mesures ne sont pas comparables au sous-corpus supervisé : populations et indices différents. Elles ne démontrent pas non plus que le CER OCR est une identité certifiée. Les références OCR étendues demeurent les témoins : RGB PSM 11 symétrique, 96 erreurs / 22 exacts; RGB PSM 7 asymétrique, 96 / 23. Toute correction ciblée future devra démontrer séparément erreurs corrigées, erreurs introduites, refus, abstentions et noms exacts gagnés/perdus, sans dégrader la lecture de référence par défaut.

### Coût et limites

Le rejeu manuel a pris environ 3,1–3,5 s pour 10 glyphes sur ce poste, pic RSS 206–208 Mio. L’audit de cisaillement ciblé exact a traité 594 requêtes en 9,0 s, pic RSS environ 199 Mio, cache sans réutilisation. Ces coûts sont des mesures locales de recherche, pas une mesure mobile et pas une comparaison de traitements équivalents à une reconnaissance complète. Aucun appareil réel n’a été testé pendant cette campagne. Aucun moteur de production ni page Vision n’a été modifié.

### Reproduction et confidentialité

Les six outils ajoutés dans `experiments/war-result-recognition/tools/` relancent l’audit géométrique/top-k, le pilote supervisé, le balayage de localisation des classements, la sonde ROI des résultats de guerre, le test de cisaillement avec le vrai moteur et la génération PDF privée. Ils vérifient le blob moteur attendu lorsque le moteur est exécuté. Exécuter uniquement avec les ressources privées disponibles; les JSON et PDF de sortie contiennent noms, lectures OCR, références de glyphes ou captures. Ils doivent rester hors de GitHub. Les scripts ne redistribuent ni images, ni police, ni atlas, ni packs.

### Protocole figé pour le deuxième corpus

Le deuxième corpus devra être séparé **par séance de capture et identité d’alliance** : aucune capture, alliance ou session/source corrélée ne peut se retrouver à la fois en développement et en qualification indépendante. Garder les familles classement et résultat distinctes et stratifier les styles difficiles (multicolore, sombre/lumineux, décoratif, composite/barré, multilingue, exposants, symboles). Archiver les originaux et leurs SHA-256, ainsi que l’identifiant de session et le type d’écran. Figer code, paramètres, seuils et métriques avant d’ouvrir l’ensemble indépendant.

Chaque annotation distingue (a) transcription visuelle provisoire, (b) ambiguïté Unicode non résolue, (c) identité officiellement vérifiée par une source autorisée. Aucune retranscription Unicode manuelle n’est requise pour un homoglyphe visuellement indiscernable. Les scores CER sur transcriptions visuelles doivent être publiés séparément des résultats certifiés; la qualification rapportera aussi top 1/5/N, oracle séparé, acceptations erronées, abstentions, segmentation, espaces, couleurs, temps et mémoire. Les 40 captures historiques restent exclusivement développement/régression.


## Qualification des références typographiques et du rendu Unity — 15 décembre 2026

### Rejeu des 82 glyphes supervisés

Le corpus diagnostique de 82 glyphes a été rejoué avec les références SDF privées à seuil alpha 128 et la stratégie historique tolerant-shape (score minimal 0,90, marge 0,04). Les transcriptions de ces glyphes sont visuelles et provisoires; l’isolation a été faite sous supervision.

| Moteur JavaScript | Blob | Top 1 | Top 5 | Acceptés corrects | Acceptés erronés | Abstentions |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Moteur historique | b89a750e6447dd2cb6e07be3f1fa2d010a3fd352 | 49/82 | 76/82 | 2 | 0 | 80 |
| Moteur actuel | 42ac744cbe1744bb13f7f288dc51cf66e00baee4 | 49/82 | 76/82 | 2 | 0 | 80 |

Les listes de candidats et les sorties de chaque position sont identiques entre les deux blobs, pour le pack natif Ultimus seul et pour l’ensemble des 2 277 références. Aucune divergence de classement n’est reproduite sur ce protocole. Ce résultat qualifie le comportement du matcher sur des masques déjà isolés; il ne qualifie ni la segmentation automatique ni la reconnaissance d’un nom complet.

Les boîtes serrées des 82 masques supervisés ont une hauteur de premier plan de 18 à 26 pixels, médiane 24, et une largeur médiane de 14 pixels dans les coordonnées des captures source. Cela situe la petite taille des silhouettes réellement comparées, sans établir à elle seule la taille Unity logique ou le facteur de rendu à l’écran.

### Ablation du seuil d’extraction SDF

Le même moteur actuel a comparé les mêmes 82 observations aux variantes extraites des atlas privés. Les seuils sont des coupures alpha simulées sur les données SDF; ils ne sont pas assimilés au seuil du shader Unity.

| Seuil alpha simulé | Références Ultimus | Toutes références | Top 1 toutes | Top 5 toutes | Acceptés corrects / erronés | Abstentions |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 96 | 1 698 | 2 277 | 27/82 | 59/82 | 1 / 0 | 81 |
| 128 | 1 698 | 2 277 | 49/82 | 76/82 | 2 / 0 | 80 |
| 160 | 1 693 | 2 136 | 40/82 | 58/82 | 4 / 0 | 78 |
| 192 | 1 070 | 1 077 | 1/82 | 9/82 | 0 / 0 | 82 |

Avec Ultimus seul, le seuil 96 donne 28/82 top 1 et 56/82 top 5; 128 donne 49/82 et 76/82; 160 donne 40/82 et 59/82; 192 donne 1/82 et 9/82. Le seuil 128 reproduit exactement la référence supervisée historique. Le seuil 160 augmente ici le nombre de bonnes acceptations au prix de moins de candidats attendus dans le top 5; cela ne suffit pas à en faire une décision sûre. Aucun seuil simulé n’est promu au moteur.

### Paramètres Unity confirmés et limites

L’inspection des ressources sérialisées MSF confirme trois matériaux d’atlas Ultimus (Regular, Medium et Bold) utilisant le shader TextMeshPro Mobile Distance Field. Les matériaux sérialisés ont un atlas Alpha8 de 1 024 × 1 024 pixels, un seul niveau (sans mipmaps), un contour et une ombre désactivés, un décalage/dilatation de face nul et une GradientScale de 6. La couleur sérialisée de face est blanche; les valeurs WeightBold diffèrent entre les trois styles. Ces éléments décrivent les ressources inspectées, pas nécessairement le matériau effectivement assigné à chaque nom d’alliance pendant l’exécution.

La liaison runtime entre le composant de nom d’alliance et son matériau n’a pas pu être établie à partir des objets MonoBehaviour récupérables. Le facteur UV/écran, les dérivées du shader, le seuil effectif du contour, l’anticrénelage final et une éventuelle transformation appliquée par le layout restent donc non confirmés. Les matériaux de presets UI avec ombre/contour ne prouvent pas qu’ils sont utilisés pour les noms. Les seuils 96/128/160/192 et les dilatations, érosions, redimensionnements et cisaillements ci-dessous sont explicitement des simulations.

### Transformations simulées sur identités connues

Un contrôle croisé a retenu 37 caractères communs aux trois poids de police; à chaque essai, le poids interrogé est absent de la bibliothèque et les deux autres poids fournissent les références. Les 111 comparaisons sont synthétiques et dérivées du même asset MSF, pas des observations de captures.

| Variante appliquée au glyphe connu | Top 1 / 111 | Top 5 / 111 | Acceptés corrects / erronés |
| --- | ---: | ---: | ---: |
| Alpha 128 | 54 | 89 | 7 / 1 |
| Alpha 96 | 33 | 58 | 1 / 2 |
| Alpha 160 | 65 | 97 | 8 / 0 |
| Dilatation binaire 1 px | 39 | 71 | 3 / 1 |
| Érosion binaire 1 px | 71 | 103 | 12 / 0 |
| Réduction surfacique à 16 px | 54 | 84 | 5 / 1 |
| Cisaillement +0,10 | 52 | 78 | 1 / 1 |
| Cisaillement −0,10 | 46 | 74 | 1 / 0 |

L’érosion aide Medium (14 à 30 top 1) et Bold (14 à 22), mais dégrade Regular (26 à 19). Une transformation uniforme est donc injustifiée. Le contrôle synthétique établit qu’une différence de graisse/rendu peut affecter le rang; il ne démontre ni que MSF applique cette transformation ni qu’elle améliore les captures.

### Références empiriques, avec séparation capture et identité

82 masques supervisés provenant de 5 captures et 7 identités visuelles de développement ont servi de références expérimentales. L’évaluation a exclu toutes ces captures et identités : 5 autres captures, 13 autres identités visuelles et 70 positions glyphiques uniques avec alignement visuel non ambigu. Treize positions ambiguës et une espace ont été exclues du classement. Ces captures appartiennent toujours au corpus historique déjà exploré; il s’agit d’une séparation diagnostique interne, pas d’une qualification indépendante.

La comparaison à alphabet égal porte sur les 48 positions dont le caractère attendu figure dans les 37 caractères couverts par la bibliothèque empirique. Top 1 et top 5 ci-dessous sont calculés sur ces 48 positions; la couverture de référence avant filtrage est 48/70 pour ces trois familles.

| Profil de masque | Références natives, alphabet commun | Empiriques seules | Natives + empiriques |
| --- | ---: | ---: | ---: |
| Sensible au fond local : top 1 / top 5 | 9/48 / 16/48 | 4/48 / 17/48 | 9/48 / 15/48 |
| Cœur adaptatif : top 1 / top 5 | 12/48 / 21/48 | 8/48 / 19/48 | 10/48 / 20/48 |
| Sélectif seuil 120 : top 1 / top 5 | 10/48 / 24/48 | 9/48 / 20/48 | 10/48 / 24/48 |

Avec la bibliothèque native complète et le profil sélectif, le caractère attendu figure dans les références pour 68/70 positions, mais atteint le top 1 pour 1/70 et le top 5 pour 6/70. Restreindre les candidats à un petit alphabet améliore fortement les rangs sur le sous-ensemble admissible, ce qui confirme l’effet du vocabulaire et interdit de l’interpréter comme un gain de rendu. À alphabet égal, les références empiriques ne dépassent pas les natives; leur ajout ne gagne aucun top 1/top 5 dans le meilleur profil. Une variante sensible accepte aussi deux mauvais résultats avec les références empiriques seules, contre aucun avec le profil sélectif. Les références empiriques ne sont pas promues.

Le matcher expose au plus cinq candidats dans cette étude; les rangs plus bas sont censurés. Les scores et marges ne sont pas des probabilités. Les annotations restent des transcriptions visuelles, jamais des identités Unicode certifiées.

### Repères des résultats de guerre

Les moteurs existants ont été exécutés en lecture seule sur les dix captures de résultats, sans changer leurs algorithmes ni leurs responsabilités. Le moteur Résultat a correctement classé le bandeau victoire/défaite sur les dix images, mais sa région de titre est une bande centrale supérieure configurée, pas un localisateur de nom. Le localisateur Numérique a trouvé quatre boîtes de chiffres de trophées de chaque côté sur les dix images; ces boîtes constituent des repères géométriques candidats. Les détections de scores sont trop souvent rattachées à une autre rangée et ne sont pas utilisables comme ancres de nom.

Un ROI vertical ancré sur la rangée de trophées, avec les bandes horizontales du profil aspect-v2, a été essayé côté par côté. Une planche privée montre les noms entiers dans les 20 découpes, mais les lectures PSM 11 et 7 ne correspondent à la lecture aspect-v2 fixe que sur 3/20 côtés chacune, avec des gains et pertes de caractères mêlés. Une première découpe ancrée conserve visuellement le nom, mais Tesseract perd un mot. Sans annotations Unicode fiables, aucun CER n’est calculable; le repère trophée ne suffit donc pas à définir une fenêtre OCR. Cette variante reste rejetée pour l’automatisation. Les classements et les résultats de guerre gardent des localisateurs distincts.

### Reproduction, protocole et décision

Les outils Node de rejeu supervisé, d’ablation synthétique et de comparaison empirique sont enregistrés avec des instructions de reproduction dans le README des outils. Ils s’exécutent sur le vrai moteur JavaScript et gardent les sorties détaillées hors du dépôt. Le workflow d’identité les archive comme code source seulement et vérifie leur syntaxe; aucune capture, police, atlas, silhouette, annotation ou bibliothèque privée n’est publiée.

Le protocole du prochain corpus reste séparé par séance de capture et identité d’alliance. Les paramètres et l’ensemble de qualification indépendante devront être figés avant toute inspection de cet ensemble. Les transcriptions visuelles provisoires, les ambiguïtés Unicode et les identités certifiées par source autorisée seront évaluées séparément.

Décision : conserver les références natives seuil 128 comme témoin; ne pas adopter de seuil SDF simulé, d’érosion/dilatation uniforme, de référence empirique ni de ROI trophée. Les faiblesses dominantes restent la qualité de segmentation et la capacité discriminante du classement. Un parcours assisté pourra présenter la lecture OCR, les portions spatiales couvertes et les ambiguïtés à un humain; il devra conserver l’abstention automatique et ne pas convertir une équivalence visuelle en identité Unicode.


## Ablation des stratégies de comparaison — 15 décembre 2026

### Hypothèse et protocole

Après avoir confirmé que les références empiriques ne dépassaient pas les natives à alphabet égal, l’hypothèse suivante était que le descripteur fixe 24×24 ou la métrique de similarité ordonnait mal les silhouettes. Les cinq stratégies déjà présentes dans le vrai moteur JavaScript ont été comparées sans modification de pondération ni de seuil : baseline, soft-aspect, tolerant-shape, shear-tolerant et morphology-soft. Toutes utilisent le seuil minimal 0,90 et la marge 0,04.

Deux ensembles ont été exécutés :
- 82 masques supervisés issus des captures de développement, avec les 2 277 références.
- Contrôle synthétique à identité connue sur 564 scalaires communs aux trois poids Ultimus. Pour chaque poids testé, les références de ce poids sont retirées; les deux autres poids composent la bibliothèque. Cela donne 1 692 requêtes atlas, toujours dans la même famille typographique.

Les premiers labels restent des transcriptions visuelles provisoires. Les labels de l’atlas sont connus du pack, mais le second ensemble ne représente pas des glyphes observés en capture. Les mesures de rang, d’acceptation et d’abstention sont rapportées séparément.

### Résultats sur les 82 masques de capture

| Stratégie | Top 1 / 82 | Top 5 / 82 | Acceptés corrects / erronés | Abstentions | Temps local |
| --- | ---: | ---: | ---: | ---: | ---: |
| baseline | 40 | 55 | 2 / 0 | 80 | 0,27 s |
| soft-aspect | 50 | 77 | 1 / 0 | 81 | 0,28 s |
| tolerant-shape | 49 | 76 | 2 / 0 | 80 | 0,49 s |
| shear-tolerant | 51 | 77 | 2 / 0 | 80 | 2,05 s |
| morphology-soft | 45 | 71 | 0 / 0 | 82 | 0,96 s |

Le pack Ultimus seul donne 50/82 top 1 et 78/82 top 5 pour soft-aspect; les références spécialisées retirent une de ces bonnes positions top 5. Soft-aspect gagne un rang top 1 mais perd une acceptation correcte. Shear-tolerant gagne deux rangs top 1 face à tolerant-shape, sans gain d’acceptation correcte, et coûte environ 4,2 fois plus sur ce rejeu local. Morphology-soft régresse et s’abstient partout. Aucun profil ne remplace le témoin courant.

### Généralisation synthétique entre poids

| Stratégie | Top 1 / 1 692 | Top 5 / 1 692 | Acceptés corrects / erronés | Abstentions | Temps local |
| --- | ---: | ---: | ---: | ---: | ---: |
| baseline | 495 | 1 076 | 13 / 67 | 1 612 | 2,27 s |
| soft-aspect | 1 028 | 1 546 | 100 / 50 | 1 542 | 2,34 s |
| tolerant-shape | 969 | 1 527 | 216 / 13 | 1 463 | 4,17 s |
| shear-tolerant | 969 | 1 527 | 213 / 13 | 1 466 | 18,95 s |
| morphology-soft | 686 | 1 318 | 0 / 0 | 1 692 | 4,68 s |

Soft-aspect produit davantage de top 1/top 5 dans ce contrôle, mais accepte 50 mauvaises identités au seuil inchangé. Tolerant-shape a des rangs légèrement plus faibles, avec moins de mauvaises acceptations et davantage de bonnes acceptations. Shear-tolerant donne ici exactement les mêmes top 1/top 5 que tolerant-shape, quatre à cinq fois plus lent et sans meilleure précision d’acceptation. Morphology-soft est inférieur aux deux profils et s’abstient sur toutes les requêtes.

L’effet dépend du poids : pour Regular, tolerant-shape atteint 349/564 top 1 contre 343 pour soft-aspect; pour Medium, 310 contre 340; pour Bold, 310 contre 345. Ce compromis confirme qu’un unique changement de métrique ne s’impose pas uniformément. Les temps proviennent d’un poste de recherche sous Node 24; le RSS rapporté dans le JSON privé est un pic de processus global et ne permet pas une attribution par stratégie. Aucun temps n’est une mesure mobile.

### Décision

L’ablation confirme que le choix du descripteur influence fortement le classement synthétique, mais aucun changement disponible n’améliore simultanément le rang et la sécurité d’acceptation sur les deux populations. Les seuils de décision ne sont pas recalibrés et aucun profil alternatif n’est activé.

Le moteur conserve tolerant-shape comme témoin. La recherche se réoriente vers la qualité de l’isolation et de l’alignement visuel, puis vers une présentation assistée des candidats et des incertitudes. Ne pas traiter une hausse top 1/top 5 isolée comme un gain de reconnaissance automatique tant que les erreurs acceptées et les abstentions ne s’améliorent pas aussi.


## Recherche de références officielles d’identité — sources LoSP accessibles

### Sources inspectées

Le manuel MSF transmis décrit les routes joueur d’alliance suivantes : GET /player/v1/alliance/card, sous le scope m3p.f.ar.pro, retourne un AllianceCard; GET /player/v1/alliance/members retourne les membres actuels et leur indicateur rosterShare. La route explicite /player/v1/alliance/{allianceId}/card est documentée avec droits requis, mais n’est pas une source de découverte globale.

Le code actuel de Keryas777/losp-roster-service confirme que l’AllianceCard lu sur des sessions de capitaine déjà autorisées fournit un id stable et un champ name. Le collecteur de rangs interroge au plus les sessions existantes et conserve les snapshots dans un espace R2 privé à rétention de sept jours. Les sessions manquantes ou indisponibles restent explicitement absentes. Aucune liste mondiale publique n’est prévue par ces sources. L’endpoint membres fournit des identifiants de membres et les consentements de partage; il ne fournit pas une archive générale de noms d’alliance historiques.

La donnée publique actuelle docs/data/alliance-directory.json a 28 entrées; les 28 sont marquées provisional, proviennent de user-supplied-ranking-captures, et aucune ne porte d’identifiant officiel d’alliance. Un rapprochement Unicode normalisé trouve 14 noms distincts parmi les 40 lignes du corpus. Cette couverture partielle ne constitue pas une preuve indépendante : le référentiel a lui-même été transcrit à partir des captures de développement.

### Accès et usage des noms

Cette recherche a porté sur le manuel et le code des services existants. Aucun appel fournisseur, aucune session OAuth ni lecture de R2 privé n’a été effectué pendant cette campagne. Il n’y a donc aucune nouvelle identité certifiée à reporter.

Un AllianceCard obtenu par le service LoSP à partir d’une session de capitaine autorisée pourrait corroborer le champ name pour l’alliance et la date de la lecture. Il ne fournirait pas à lui seul un historique exact du nom au moment de toutes les captures anciennes, ni une couverture des alliances sans session autorisée. Les références du référentiel public actuel restent visuelles et provisoires. Ne pas traiter la route explicite d’alliance comme un accès public, contourner les scopes, ou récupérer des données de comptes non autorisés.

Pour le deuxième corpus, conserver séparément : identité officiellement obtenue d’une session autorisée, transcription visuelle issue de la capture, date/provenance de chaque observation, et ambiguïté Unicode non résolue. Les cas sans preuve indépendante restent évalués visuellement; aucune transcription manuelle certifiée n’est nécessaire pour un homoglyphe impossible à distinguer.


## Présélection des références par preuves OCR — étude appariée (2026-12-15)

Le script `identity-reference-preselection-study.cjs` compare des groupes de références construits uniquement depuis les caractères observés, les lectures OCR concurrentes, leurs familles de préparation, les familles d’homoglyphes et les dimensions mesurées. Les étiquettes visuelles provisoires ne sont lues qu’après le gel des groupes, pour l’évaluation. Elles ne certifient pas l’identité Unicode.

La comparaison a été rejouée sur les mêmes 70 positions et les mêmes 3 masques par position (210 requêtes). Le moteur de la branche reproduit exactement les 210 classements complets archivés. Le caractère de l’étiquette provisoire est présent dans la bibliothèque complète pour 68/70 positions, contre 64/70 pour les groupes semés par OCR. Les rangs ci-dessous sont des comptes sur les 70 positions; ils ne masquent donc pas la couverture manquante.

| Groupe de références | Couverture | Sensible : top 1 / top 5 | Adaptatif : top 1 / top 5 | Sélectif : top 1 / top 5 |
|---|---:|---:|---:|---:|
| Bibliothèque complète | 68/70 | 1 / 4 | 1 / 3 | 1 / 6 |
| OCR concurrent | 64/70 | 34 / 54 | 34 / 52 | 36 / 54 |
| OCR soutenu par 2 familles de préparation | 64/70 | 40 / 60 | 40 / 55 | 41 / 59 |
| OCR + homoglyphes | 64/70 | 29 / 49 | 30 / 48 | 31 / 52 |
| OCR consensuel + homoglyphes | 64/70 | 35 / 54 | 36 / 50 | 36 / 57 |

Les sous-ensembles OCR changent nettement les rangs sur leur couverture commune au témoin complet, mais ils omettent six caractères attendus selon les transcriptions provisoires. L’accord de variantes OCR n’est pas une preuve indépendante : elles partagent Tesseract et les mêmes captures. Dans le profil sensible, le groupe OCR consensuel a produit 9 acceptations correctes et 3 erronées; la variante homoglyphes consensuelle, 6 correctes et 0 erronée sur cet échantillon de développement. Ces décomptes ne qualifient aucun seuil automatique.

Les contrôles négatifs confirment le risque de filtrage artificiel : l’intersection OCR/homoglyphes ne couvre que 16/70, 12/70 et 12/70 positions selon le profil, avec cinq acceptations erronées dans le profil sensible. Une présélection morphologique limitée aux 128 caractères les plus proches ne couvre que 17/70, 12/70 et 12/70. L’union OCR/homoglyphes + morphologie récupère de la couverture, mais obtient seulement 4/10, 2/6 et 3/12 top 1/top 5 dans les trois profils.

La chaîne progressive exploratoire est rejetée pour l’activation : elle retombe sur la bibliothèque complète pour 199/210 masques, augmente les références examinées de 478 170 à 589 445 (+23,3 %) et a introduit trois acceptations erronées nettes sur les profils testés. Sur un seul poste Node 24 x64, son temps de préparation et de matching cumulé est supérieur au matching complet; cette mesure n’est pas une qualification mobile.

Décision : garder la présélection comme générateur explicable de suggestions pour une revue humaine, sans changer l’identité Unicode ni remplacer la recherche complète en cas de doute. Aucun caractère rare ne doit être exclu de façon permanente et aucune stratégie de correction automatique n’est activée.

Le laboratoire commun affiche désormais un volet d’aide pour les deux champs Alliance : texte proposé, source et score lorsqu’ils sont disponibles, lectures alternatives, couleurs connues ou inconnues, symboles, incertitudes, couverture spatiale si le diagnostic l’apporte, ainsi que la provenance. Les zones de capture restent visibles et modifiables dans l’interface existante. Les états « suggestion automatique », « correction humaine en attente » et « vérification visuelle humaine » sont distingués. Le volet indique explicitement qu’une vérification visuelle ne certifie pas l’encodage Unicode ni les homoglyphes indiscernables. Les moteurs Numérique et Résultat ne sont pas modifiés.

Les détails par capture, les masques, les références et les libellés visuels restent privés. Les témoins OCR historiques (96 erreurs / 22 noms exacts pour l’extension symétrique; 96 erreurs / 23 noms exacts pour l’asymétrique) sont conservés sans changement.


## Qualification du volet de revue et de la présélection — 2026-12-15

- Qualification `49672192175` sur le commit de recherche : succès Node et navigateurs.
- Le premier passage de la qualification de l’interface (`49672439859`) a détecté un défaut du test Node, pas de l’application : le dépôt déclare les fichiers JavaScript comme modules ES, alors que le test importait le modèle avec `require()`. Le job navigateur de ce run a réussi en Chromium et WebKit.
- Le test a été corrigé pour charger le module ES et vérifier son global navigateur; le code de l’application n’a pas changé pour cette correction.
- Qualification finale `49672823572`, commit `0b2ddcf85ffaaeecc7dceeaae1fdaadb6585dfcb` : succès complet, jobs `identity-node` et `identity-browser`. La suite Node 22, les contrôles de syntaxe et les essais Chromium/WebKit passent.
- L’archive de qualification ne contient que les chemins de source explicitement sélectionnés; aucune capture, police ou bibliothèque propriétaire n’est ajoutée.
- La PR #707 reste ouverte, en brouillon, non fusionnée. Aucun moteur de production ni déploiement n’a été modifié.
- Les workflows historiques de capacités MSF ont également été déclenchés par les mises à jour de branche et restent en échec; leurs fichiers sont inchangés et leur cause n’a pas été examinée dans ce chantier Identité.

## Synchronisation et export de revue privée — 2026-12-17

La branche a été synchronisée avec main (base main `97258c1a8efa924adc4a0d8d5667f8661a856318`). Le conflit HTML du laboratoire a été résolu en conservant les scripts récents de main et le volet Identité. Les moteurs Numérique et Résultat restent identiques à main. La PR #707 demeure en brouillon. La qualification Identité du commit de synchronisation a réussi dans [le run 50048304963](https://github.com/Keryas777/msf/actions/runs/50048304963). Deux workflows historiques de capacités MSF ont échoué sur ce push, hors périmètre.

Le volet de revue propose désormais une édition par point de code, en conservant les marques combinatoires et les caractères hors du plan multilingue de base. L’export privé local calcule le SHA-256 des octets originaux et conserve la proposition initiale, les alternatives, les coordonnées, les couleurs, les diagnostics disponibles, les corrections et les points de code. Une confirmation visuelle ne fournit aucune certification Unicode officielle. L’export nécessite encore le fichier original et un contexte sécurisé pour SHA-256. Aucun envoi distant n’est effectué.

## Reconstruction des noms complets et revue privée — 2026-12-17

### Comparaison à groupes identiques

Le script `identity-equal-group-ranking.cjs` rejoue les 70 positions et trois masques de la campagne précédente. Les groupes sont construits depuis les lectures OCR archivées, avant l’évaluation des étiquettes. Le témoin uniforme donne une espérance de rang top 1 de 1/n pour une position couverte. Les égalités des classements affichés sont départagées par ordre Unicode et peuvent influencer les comptes.

| Masque sensible, groupe | Taille moyenne / médiane | Couverture | Top 1 OCR / visuel / combiné | Top 1 uniforme attendu |
|---|---:|---:|---:|---:|
| OCR | 40,3 / 20,5 | 64/70 | 31 / 34 / 40 | 9,0 |
| OCR consensuel | 18,7 / 10 | 64/70 | 42 / 40 / 52 | 15,6 |
| OCR + homoglyphes | 45,7 / 34,5 | 64/70 | 31 / 29 / 41 | 8,2 |
| Consensus + homoglyphes | 20,7 / 12 | 64/70 | 42 / 35 / 54 | 14,7 |

Le classement combiné utilise deux rangs à poids égal et conserve les ex æquo dans le calcul des rangs. Les 6 positions absentes restent dans le dénominateur. Les résultats des autres masques sont conservés dans le rapport privé. Les groupes OCR et leurs variantes restent corrélés.

### Rendu typographique expérimental

Le prototype Python reconstruit les glyphes Ultimus à partir des masques SDF128 et de leurs métriques natives, avec avances et décalages de chasse. Le choix de police, l’échelle, la translation et l’inclinaison simulée sont estimés. Le crénage et le shader runtime ne sont pas extraits. Les boîtes OCR servent uniquement à limiter la fenêtre verticale, avec marge et sans couper les extrémités horizontales. Les masques de fond et les contours ne sont pas certifiés.

Sur les 40 noms de développement, le témoin RGB PSM 11 étendu donne 96 erreurs/609 et 22 noms exacts. La génération limitée aux deux lectures OCR et aux substitutions propose seulement 22 noms exacts dans son ensemble de candidats. Le rendu intégral sans inclinaison donne 119 erreurs et 7 exacts. Avec inclinaisons simulées, 123 erreurs et 5 exacts. Ces deux classements sont rejetés pour une correction automatique.

Avec les lectures déjà archivées des 12 préparations OCR, la couverture atteint 26/40. À 48 candidats au maximum, le rendu intégral seul donne 112 erreurs/5 exacts, le classement visuel des groupes de 1, 2, 3 et 6 caractères donne respectivement 168, 132, 130 et 131 erreurs. Les fenêtres sont évaluées sur le même alignement global, sans segmentation manuelle. L’alignement horizontal dynamique borné donne 126 erreurs/3 exacts. Il ne justifie pas une activation.

Sur les mêmes candidats, le classement OCR par familles donne 123 erreurs/24 exacts, le combiné par rangs 88 erreurs/23 exacts, avec la perte d’un nom initialement exact. Une suggestion filtrée par gain visuel supérieur à 0,05 et deux familles OCR donne 91 erreurs/24 exacts, trois changements proposés, deux améliorations, aucune dégradation mesurée. Le témoin OCR filtré donne 123 erreurs/24 exacts. Le filtre combiné par rangs, gain visuel et deux familles OCR donne 91 erreurs/24 exacts, trois changements proposés, deux améliorations, aucune perte de nom exact sur ce corpus. Ces règles exploratoires sont évaluées sur les mêmes données qui ont motivé leur conception. Aucune acceptation automatique n’est activée.

Le prototype multi-OCR sans alignement dynamique prend environ 35 s sur le poste de recherche et atteint environ 109 Mio de RSS. Avec alignement borné, environ 48 s et 113 Mio. Ces mesures Python hors ligne excluent le temps de préparation OCR déjà archivé et ne qualifient aucun appareil mobile.

### Inventaire privé

Le manifeste du rapport numérique retrouvé contient 52 entrées, distinctes de la référence historique annoncée de 23 captures. La recherche par nom et taille dans la bibliothèque a permis de matérialiser 12 fichiers distincts. Dix empreintes correspondent au manifeste numérique. Deux fichiers correspondent exactement aux sources déjà utilisées et six ressemblent à des réencodages selon une empreinte perceptuelle. Les autres restent en quarantaine. Une ressemblance ne certifie pas une identité, une séance ou une indépendance. Aucun nom de ces candidats n’a été inspecté pour calibrer le moteur.

Les fichiers privés et les rapports détaillés restent hors GitHub. Les scripts acceptent des chemins privés explicites et ne contiennent aucune silhouette, capture ou transcription. Les essais de revue navigateur utilisent une image synthétique et une réponse OCR simulée.

### Couleurs, espaces et qualification de revue

Le script `identity-render-color-space-ablation.py` mesure la fidélité des pixels de premier plan à une palette de une ou trois couleurs. L’erreur moyenne RGB est de 27,34 puis 8,93 sur 40 régions. Ce résultat mesure une compression des pixels observés et ne certifie pas l’association couleur–glyphe. Les espaces sont évalués après alignement de leurs voisins sur les transcriptions provisoires. Le témoin OCR obtient 43 espaces corrects, 10 supplémentaires et 19 manquants, avec 32 positions de noms exactes pour les espaces. La suggestion filtrée par visuel donne 43/11/19 et 32; le rendu seul donne 36/17/26 et 25.

La qualification du commit `7a4abe8d4372217b083da9be0d218ab41ad2f781` a réussi dans le [run 50053566436](https://github.com/Keryas777/msf/actions/runs/50053566436). Chromium et WebKit ont exécuté le parcours réel de l’interface avec une image synthétique et une réponse OCR simulée, jusqu’au téléchargement et à la vérification du SHA-256. La nouvelle campagne ajoute des profils mobiles émulés. Aucun appareil physique n’a été testé. L’empreinte du fichier moteur est vérifiée par un test et inscrite dans l’export privé.

La revue affiche aussi des agrandissements proportionnels des positions où les alternatives de même longueur divergent ou où un symbole est signalé incertain. Ces fenêtres sont des repères estimés et ne certifient pas les frontières des glyphes. La qualification `50054394051` a réussi pour Node, Python, Chromium et WebKit, y compris les profils mobiles émulés. Les tests de ces nouvelles fenêtres sont inclus dans la qualification suivante.

### Qualification finale de la campagne

Le commit `a703a9c92ce05d3ac133495360faa6acc598aa0d` a passé Node, les tests Python synthétiques, Chromium et WebKit dans le [run 50054923308](https://github.com/Keryas777/msf/actions/runs/50054923308). Les essais de revue ont réussi sur les profils bureau et les profils mobiles émulés Pixel et iPhone. Ils utilisent une réponse OCR simulée et ne qualifient ni la précision sur de nouvelles captures ni les appareils physiques.

L’empreinte SHA-256 du paquet natif utilisé correspond à celle de la campagne de descripteurs archivée. Le `sourceHash` unique des références correspond aux octets du fichier Unity fourni. Les signatures des ressources ont été vérifiées avant usage. Les fichiers marqués `.gz` fournis portent ici les signatures du contenu déjà décompressé. Le paquet privé de résultats conserve les planches de comparaison et les rapports détaillés hors du dépôt.

Aucune stratégie de correction automatique n’est activée. La prochaine qualification indépendante dépend de la vérification des séances et identités des captures en quarantaine. Le corpus historique reste réservé au développement.

## Couverture des hypothèses

Le diagnostic hors ligne `identity-hypothesis-diagnosis.py` compare individuellement les 14 noms absents des 48 candidats aux sorties OCR archivées et aux candidats V5. Aucun des 14 noms n’est présent à l’identique dans ces deux témoins. Treize recherches ont atteint le plafond de candidats, mais ce constat ne localise pas à lui seul la cause. Une transcription contient un repère de symbole non transcrit. Trois autres transcriptions requièrent un caractère absent du paquet natif. Huit présentent une divergence de symbole ou de ponctuation, deux une divergence d’accent et cinq un remplacement de longueur différente compatible avec une erreur de segmentation. Ces catégories se recoupent et reposent sur un alignement textuel de diagnostic. Leur détail reste privé.

### Recherche à deux passes sur le développement

Deux passes ajoutent au plus 12 candidats chacune. Les sites proviennent des résidus entre rendu et pixels observés, de fragments OCR alignés par le contexte, de groupes d’encre non couverts et d’écarts entre boîtes. Chaque proposition conserve sa provenance. Le rendu est recalculé après une modification. La deuxième passe utilise au plus deux parents dont le score de rendu se maintient à 0,02 du parent précédent. Le prototype compare l’extension à 72 candidats et le remplacement d’une partie des candidats à budget de 48.

| Classement | Erreurs/609 | Top 1 exact | Top 5 exact | Couverture exacte | Minimum d’erreurs parmi les candidats |
|---|---:|---:|---:|---:|---:|
| Combiné archivé | 88 | 23 | 24 | 26 | 74 |
| Deux passes, plafond de 48 | 89 | 23 | 24 | 25 | 73 |
| Deux passes, plafond de 72 | 89 | 23 | 24 | 26 | 72 |
| Deux passes et OCR ciblé, plafond de 72 | 89 | 23 | 24 | 26 | 71 |

L’OCR ciblé exécute 52 lectures Tesseract PSM 8 ou 13 sur les boîtes de mots incertains. Il produit 42 alternatives en 6,1 s. Les deux passes avec ces lectures proposent 561 variantes au total, avec 1,5 s de génération, 12,2 s de rendu et 16,4 s de traitement hors ligne après OCR. Le pic mémoire est de 126 Mio sur ce poste. Les mesures sont indicatives. Les deux passes sans OCR ciblé produisent 539 variantes en 23,5 s, dont 18,0 s de rendu. Le filtre de revue retrouve ses 91 erreurs et 24 noms exacts. Le classement enrichi perd encore un nom exact reconnu par l’OCR RGB. La couverture reste à 26/40, sous l’objectif indicatif de 30. La recherche itérative proposée est écartée pour intégration.

Les médianes RGB des régions interrogées sont conservées comme indices régionaux. Les boîtes OCR et les avances du rendu restent des estimations. La couleur n’est pas propagée à une lettre corrigée et aucun gain d’attribution par glyphe n’est établi. Le transfert JavaScript porte sur la génération bornée à partir d’éditions déjà étayées. Les 142 entrées de la première comparaison et les 146 avec OCR ciblé ont une parité Python et JavaScript exacte pour les candidats, priorités et provenance. Le calcul du résidu visuel et le classement par rendu restent hors ligne.

### Contrôles de couverture, couleur et inventaire

La génération d’origine conserve 26/40 noms exacts avec des plafonds de 48, 72 et 96. Le cap atteint sur 13 des 14 cas ne suffit donc pas à expliquer les absences. Le déplacement des boîtes de couleur de deux pixels a été mesuré sur 100 régions dans 37 noms. La médiane de la plus grande différence RGB vaut 2,87 et six régions dépassent 20. Cette mesure de stabilité spatiale utilise les couleurs des pixels et les boîtes estimées. Elle ne mesure pas l’exactitude couleur par glyphe. Aucun nom nouvellement exact ne provient des propositions d’espacement.

Deux rapports numériques de 5 et 18 captures couvrent 23 SHA-256 disjoints et tous repris dans le manifeste de 52 empreintes distinctes. Les originaux matérialisés concordent avec dix empreintes du manifeste, dont trois des 23 historiques. Deux originaux ont déjà un doublon exact dans le développement Identité. Six portent un signal perceptuel de proximité. Deux autres restent en quarantaine avec une empreinte de manifeste et sans lien à une séance ou une identité vérifiée. Deux fichiers retrouvés ont une empreinte hors du manifeste. Les tests de proximité ne permettent pas de conclure à une indépendance. Les 20 SHA-256 historiques sans original correspondant figurent dans le rapport privé.

Le [run 50058040612](https://github.com/Keryas777/msf/actions/runs/50058040612) du commit `47675c0ce05a96300f1a11270ec609db2b5d4350` a exécuté un véritable Tesseract.js dans Chromium et WebKit sur une image synthétique. Le parcours de revue avec réponse OCR simulée a également réussi. Le mode privé accepte une capture originale et peut exercer la revue complète jusqu’à l’export. La procédure de prévisualisation est décrite dans `docs/war-results-identity-qualification-privee.md`. Le serveur local n’expose que les fichiers statiques de la page. Les outils de recherche et les originaux ne sont pas servis.

Le serveur local a été vérifié en HTTP de boucle locale et en HTTPS avec un certificat de test approuvé par le client local. Les chemins hors page, scripts et styles retournent 404. La validation iPhone physique et le rejeu privé dans les navigateurs restent à effectuer depuis un poste disposant de leurs exécutables. Le téléchargement local de Playwright Chromium a été refusé par le réseau de cet espace, tandis que le runner CI a exécuté le test avec OCR réel.
## Rejeu sur captures réelles de développement — 17 décembre 2026

Le parcours a été exécuté avec Tesseract.js 5 et le modèle anglais référencé par la page, servis en local, dans Chromium et WebKit avec profils mobiles émulés. Deux captures historiques de résultat ont été contrôlées dans le laboratoire Identité et dans le parcours complet. Les quatre passages ont produit les deux diagnostics attendus et un export de revue dont le SHA-256 correspond aux octets importés. La simulation d’une correction a conservé un caractère hors du plan multilingue de base et une marque combinatoire dans le JSON, avec l’état en attente de confirmation. Les couleurs indéterminées et les alternatives OCR restent visibles dans les diagnostics. Les quatre fiches réelles testées n’ont présenté aucune fenêtre de zoom. Le test simulé de revue couvre les fenêtres en présence d’une ambiguïté.

Le localisateur proportionnel a englobé un emblème dans les quatre bandes observées. Un recadrage manuel limité au texte a supprimé les ajouts visibles dus au contexte ou récupéré une lecture locale vide sur ces quatre bandes, dans les deux navigateurs. Les deux noms adverses ont été lus visuellement en entier après recadrage. Les noms locaux restent approximatifs, notamment pour le préfixe et les glyphes stylisés. Une couleur estimée avec confiance ne garantit donc pas la transcription. Les quatre rectangles manuels sont documentés dans le rapport privé. Ce diagnostic sur deux captures ne suffit pas pour déterminer un réglage automatique.

Pour le classement, trois rectangles historiques provenant de deux captures ont été fournis au même moteur OCR sur des PNG issus d’une conversion sans nouvelle perte des pixels WebP décodés. Un nom simple est lu intégralement, un nom difficile reste partiel ou sans proposition retenue et le motif décoratif répété du troisième reste confondu avec de la ponctuation. Sa présence visuelle est observable. Son encodage Unicode reste indéterminé.

L’audit hors ligne du build privé retrouve, dans les tables cmap des polices embarquées, les cinq points de code provisoires absents des packs SDF128 pour trois noms. Les packs natifs de référence totalisent toujours 2 277 références. La couverture d’une table de police établit que le glyphe peut être rendu à partir de cette source. La sélection de police au moment du rendu, la silhouette après shader et la capacité à classer de vrais fragments exigent une validation distincte. Un glyphe partagé entre plusieurs encodages reste ambigu à l’image. Aucun candidat n’a été ajouté aux résultats à partir des annotations.

| Mesure locale sur les deux captures de résultat | Chromium | WebKit |
| --- | ---: | ---: |
| Premier résultat via le bouton Identité | 2,8–3,9 s | 4,8–8,3 s |
| Fiche prête après le lancement de l’analyse complète | 13,6–13,7 s | 14,8–20,2 s |
| Pic PSS observé de l’arbre de processus Playwright | 656–671 Mio | 992–1 153 Mio |

Le pic PSS est échantillonné toutes les 250 ms sous Linux, programme de rejeu inclus. La mesure sur Safari iPhone reste à réaliser. Le moteur navigateur fournit des lectures OCR et une estimation de couleur. Le classement visuel combiné reste un résultat hors ligne. Le dossier privé conserve les sorties par navigateur, la provenance des captures et les bornes du contrôle géométrique.
# Campagne de localisation et de classement visuel expérimental

La localisation de guerre propose plusieurs rectangles à partir de la structure colorée du bandeau et conserve le rectangle proportionnel de secours. La méthode reste expérimentale et s’active dans le laboratoire. Les moteurs Numérique et Résultat conservent leurs algorithmes.

Sur quatre champs de deux captures de développement, le rejeu Tesseract CLI en PSM 7 donne 22 erreurs pour le témoin proportionnel, 15 pour la proposition adaptative et 3 pour les rectangles manuels. Les transcriptions sont provisoires. Les insertions et suppressions sont détaillées dans le rapport privé. Ce témoin proportionnel représente le chemin sans ancrages OCR. Le rejeu navigateur reste nécessaire pour d’autres dispositions.

Le nouvel essai de projection des lignes de classement est rejeté. Sur 40 champs historiques, PSM 11 donne 418 erreurs et 4 noms exacts contre 101 erreurs et 21 exacts pour le témoin fixe. Les rectangles manuels donnent 170 erreurs et 17 exacts avec ces annotations. Le modèle CLI, les annotations et la préparation diffèrent du benchmark historique. Les lignes signalées en bordure restent incertaines. Aucun changement du localisateur de classement n’est activé.

## Typographie

L’inventaire de la ressource Unity trouve 30 objets TMP_FontAsset, 311 composants TextMeshProUGUI et un objet TMP_Settings. Les 311 composants possèdent au moins une référence résolue vers un TMP_FontAsset. Une liste sérialisée de 17 références est repérée dans les paramètres TMP. Le nom exact du champ et son ordre effectif de substitution à l’exécution restent à confirmer avec les schémas de types correspondants. Les pointeurs isolés dans les données brutes sont des candidats, avec risque de correspondances fortuites.

La génération générale depuis les tables cmap produit des références privées sur des plages Unicode explicites, sans utiliser les réponses attendues. Trois polices donnent 1 714 scalaires distincts dont 1 146 absents de l’union des atlas étudiés. Pour la police présente sous le même nom dans les deux ensembles, 219 glyphes sont comparés avec un score médian de 0,866. Une égalité de nom ne prouve pas la sélection effective en jeu. Les références et polices restent hors dépôt.

## Classement navigateur

Le rendu bitmap et son alignement borné disposent d’une référence Python et d’un test de parité sur des données synthétiques. Le score utilise Dice et des pénalités de largeur et de glyphes manquants. Cette version ne reproduit pas toutes les distances ni le rendu du classement hors ligne historique. Les poids et seuils ne sont pas calibrés. Une police privée peut être chargée localement pour l’essai. La correction automatique reste désactivée.

Le laboratoire a été exécuté avec le véritable OCR sur deux captures de développement dans Chromium et WebKit. Chaque champ a fourni une seule hypothèse dans ces essais. Le classement ne démontre donc aucun gain de reconnaissance. Les résultats détaillés, les temps et les mesures mémoire restent dans le rapport privé. Les mesures PSS concernent l’arbre de processus Playwright et ne mesurent pas la mémoire réelle d’un iPhone.

La revue permet maintenant d’ouvrir l’image entière lorsque les alternatives ne donnent pas de position exploitable. Les divergences de longueur proposent un repère estimé. Aucun repère n’est présenté comme une frontière de glyphe certifiée.

Sur trois exécutions successives dans le même contexte, le PSS de l’arbre Playwright à la fin de chaque essai est resté entre 394 et 419 Mio dans Chromium. Dans WebKit il est passé d’environ 847 à 936 Mio. Trois répétitions ne permettent pas de conclure à une fuite. Le pic échantillonné a atteint environ 625 et 1 124 Mio respectivement. Le laboratoire libère le worker et les canvas temporaires. La sélection conserve une seule police en mémoire. La mémoire d’un iPhone physique reste à mesurer.

Le parcours réel de revue, la correction Unicode simulée et l’export privé ont réussi dans Chromium et WebKit sur une capture de développement. Le run GitHub 50121960376 a également réussi les jobs Node, Python et navigateurs. La qualification indépendante reste à réaliser après réception du lot réservé.

## Convergence des rangs et OCR progressif

La fusion reproduit les rangs réciproques de poids égaux (k=60), les rangs moyens des ex aequo, les familles OCR distinctes et les filtres historiques. Sur 40 entrées, la comparaison des classements et filtres est exacte à partir des scores visuels archivés et des lectures fournies. Le jeu de lectures ciblées ne couvre pas toutes les préparations historiques. Ce contrôle ne valide pas les masques ou le rendu historique dans le navigateur.

Le laboratoire lance une lecture RGB PSM 7 complémentaire. Il ajoute une lecture en gris PSM 11 lorsque les lectures divergent ou que la confiance est faible. Le classement reste facultatif. Les scores bitmap restent approximatifs. Les substitutions proviennent des lectures disponibles et aucune correction automatique n’est activée.

Cinq passages successifs sur une capture de développement ont réussi dans Chromium et WebKit. Le PSS maximal de l’arbre Playwright atteint environ 651 et 1 271 Mio respectivement. WebKit varie fortement au fil des passages. Cette mesure ne permet pas de conclure à une fuite sur iPhone. Les détails et temps restent privés.

Les localisateurs de classement rejetés et les moteurs Numérique et Résultat restent inchangés. La sélection des rectangles de guerre et la validation typographique effective demandent encore une qualification indépendante.

## Convergence fonctionnelle et qualification des 40 noms — 17 décembre 2026

Le comparateur JavaScript reproduit les distances de contours et l’alignement historique borné. Sur les recadrages élargis et les candidats archivés, les 40 premiers choix visuels concordent avec Python. Les 18 différences de score supérieures à 10⁻⁶ restent documentées, avec un maximum de 0,000417. Les scores ne sont pas déclarés identiques.

Le rejeu Tesseract.js dans Chromium et WebKit couvre les 40 champs, avec recadrages historiques élargis et un témoin automatique fixe pour les quatre lignes. Sur le témoin automatique, le combiné donne 99 erreurs et 22 exacts dans Chromium, 106 et 19 dans WebKit. Les OCR seuls donnent 105/20 et 110/18. Le filtre ne gagne aucun nom exact. Les références du navigateur sont limitées à une police. Les différences de préparation, de génération et de ressources empêchent une conclusion de parité complète avec les 88 erreurs et 23 exacts historiques.

Les mesures mémoire par phase et les commandes figurent dans `docs/war-results-identity-functional-qualification.md`. Les rapports nominatifs sont archivés dans la Bibliothèque privée sous `identite-qualification-fonctionnelle-2026-12-17-prive.zip`. Les moteurs Numérique et Résultat restent inchangés. Le verrou de qualification indépendante est enregistré. Aucun déploiement ni fusion.

## Convergence OCR et multipolice du 18 décembre

Le rapport `docs/war-results-identity-ocr-multifont.md` consigne les contrôles de pixels, modèles et versions, la couverture des hypothèses et le classement progressif sur les 40 champs. La sélection multipolice est facultative et locale. Le verrou v2 remplace le verrou v1 pour la prochaine qualification indépendante. Aucun moteur Numérique ou Résultat n’a été modifié.

## Campagne OCR ciblée du 19 décembre

Voir [la comparaison des modèles et pixels](war-results-identity-ocr-models.md). Le modèle rapide local et le redimensionnement déterministe sont proposés uniquement en essai Identité. Le contrôle de sélection de recadrage reste facultatif et n'a apporté aucun gain sur les deux captures de développement vérifiées. Les résultats historiques et les méthodes rejetées restent conservés. Le verrou v3 fixe la nouvelle configuration avant qualification indépendante. Les moteurs Numérique et Résultat sont inchangés.

## Stabilisation du candidat du 19 décembre

Voir [le candidat et ses mesures](war-results-identity-candidate.md). Le verrou v4 fixe le candidat expérimental et le parcours de prévisualisation. Le modèle rapide reste isolé des moteurs Numérique et Résultat. Les résultats privés détaillés sont sauvegardés séparément. La prévisualisation distante reste bloquée par la permission de lecture de facturation et la confirmation de l'adresse Access.
