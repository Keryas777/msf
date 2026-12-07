# War Results Vision V1.5 — discrimination morphologique complémentaire

## Résumé de décision

La morphologie des références MSF apporte un indice complémentaire exploitable : une comparaison combinant topologie, espaces négatifs et profils d’encre retrouve les 88 classes des références permanentes en validation groupée par capture. Sur les quatre glyphes réels évaluables des deux champs fournis, elle corrige les trois 6 ambigus, conserve le 8 voisin de 2681 et laisse inchangée la chaîne de similarité visuelle.

La variante reste **expérimentale, facultative et limitée au laboratoire**. Elle ne modifie aucun résultat lorsque l’écart visuel dépasse le seuil choisi. Elle ne remplace un résultat visuellement ambigu que si le candidat morphologique est aussi dans les deux premières classes visuelles et satisfait deux garde-fous de distance. Le jeu réel de cette étude est très petit et les vérités d’évaluation complètes des 18 captures sont absentes : les résultats n’établissent donc pas un bilan global 360/360 ni une validation sur de nouvelles captures.

## Références et données

- `main` étudié : `8ae763d55f3b539f2375fac2dd121ad8acf0858f`; V1.4 publiée au merge `166b33896aca8ecc3a156469fe17b6f4ea0f3eb9`.
- Bibliothèque permanente : 88 références (48 scores, 40 trophées), 4 830 354 octets, SHA-256 `c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af`. Aucune référence n’a été ajoutée.
- Diagnostics des 18 captures (V1.3) : SHA-256 `db798e5cae958e1425811c0557abdd6f9173ae95ea5bac28115343ea1c5caedd`; synthèse numérique : `450ba28117d504767d7a9980432925cd7f47356894ae02c64bedc3defbfbe97c`.
- Validation ciblée V1.4 : diagnostics SHA-256 `d8a37badaa05330f81c8d7509c3961ca1137313bd29c0fd24629019c951a222f`; synthèse SHA-256 `b6e4d540e7481802bc3e871fd18c9b2c900b965b5bd33c2801dd832ae7ed049b`.
- La vérité complète employée dans le bilan consolidé V1.4 n’est pas présente dans les fichiers fournis ni dans le jeu historique de `ground-truth.json`. Les seuls labels réels utilisés ici pour les captures inédites sont les trois 6 et le 8 voisin, reconstruits des totaux explicitement fournis par l’utilisateur (2681 et 2661). Les autres suggestions du moteur ne sont jamais traitées comme vérités.
- Le dépôt conserve un compte rendu V1.2 des dix scores historiques et de leurs classements, mais pas les dix rasters source : le rapport d’origine indique qu’ils ont été écartés. Ces 100 positions ne peuvent pas être soumises à un nouveau descripteur; leur bilan V1.4 de 100/100 reste antérieur. La CV groupée par capture sur les 88 références permanentes couvre cinq captures et toutes les classes, mais n’est pas un remplacement de ce rejeu.
- Un autre export contient une ambiguïté 0/8 sans vérité indépendante. Elle est conservée comme abstention d’investigation et exclue des mesures de performance.

Les captures et gros rasters restent hors dépôt. Le script régénère résultats, mesures et planche depuis les deux exports complets de la campagne 18 captures et la bibliothèque du dépôt :
`node experiments/war-result-recognition/scripts/evaluate-morphological-discrimination.mjs <diagnostics-isolation-v1.3.json> <synthese-numerique-v1.3.json> experiments/war-result-recognition/reports/template-matching-v1-5-morphology-results.json experiments/war-result-recognition/reports/template-matching-v1-5-glyph-plate.svg`.

Les deux exports V1.4 ciblés disponibles concernent quatre scores d’Athéna, pas les glyphes trophées visés ici; ils ne sont donc pas comptés comme entrée de cette expérience. Le code de segmentation native V1.3.1 est celui du dépôt au rejeu.

## Étude des glyphes réels

Les glyphes examinés sont les découpes natives RGBA8/masque du champ `opponentTrophies`, puis la silhouette normalisée 48×64 utilisée uniquement pour produire les descripteurs. Le masque transmis au Template Matching n’est ni modifié ni remplacé. Les références sont issues de la bibliothèque permanente, et toutes les références de la capture source sont exclues.

La planche comparative enregistrée dans [`template-matching-v1-5-glyph-plate.svg`](template-matching-v1-5-glyph-plate.svg) montre les quatre silhouettes du jeu avec position des cavités, dimensions natives et pixels de premier plan. La sortie JSON jointe au rapport contient les classements complets par approche et les mesures correspondantes.

| Capture / position | Vérité évaluation | Raster / encre native | Cavités 4-connexes (centre y; aire après normalisation) | Similarités visuelles 6 / 8 / 9 | Distances combinées 6 / 8 / 9 | Décision à .005 |
|---|---:|---|---|---|---|---|
| IMG_2192, p.2 | 6 | 23×26 / 397 px | 1 (.620; 48) | .942300 / .937313 / .921755 | .14393 / .98990 / .90206 | 6, intervient; marge morph .57326 |
| IMG_2192, p.3 | 8 | 23×26 / 400 px | 2 (.343;55; .617;44) | .921168 / .947027 / .921262 | 1.02447 / .14943 / .95400 | 8, conserve le visuel; marge .80457 |
| IMG_2181, p.2 | 6 | 24×26 / 408 px | 1 (.607; 49) | .940038 / .936089 / .922127 | .30609 / .97908 / .90468 | 6, intervient; marge .44297 |
| IMG_2181, p.3 | 6 | 23×26 / 409 px | 1 (.621; 49) | .945099 / .945222 / .927875 | .18765 / .97671 / .87783 | 6, corrige l’inversion; marge .53151 |

Les silhouettes de cette police MSF montrent bien, sur ces seuls exemples, un espace fermé bas pour les 6 et deux espaces fermés (haut et bas) pour le 8 adjacent. Cet indice n’est pas transformé en règle de décision catégorique : les mesures 4/8-connexes sont des composantes du descripteur composite, pondérées avec les autres traits. Le 9 et le 0 font partie des classes de référence et des validations leave-one-capture-out; leurs formes ne sont pas assimilées à un nombre de cavités fixe.

Une érosion ou dilatation d’un pixel appliquée à une copie d’étude peut modifier la connexité : par exemple, la dilatation d’un 6 réel a parfois ajouté une cavité ou rapproché son classement de 8. La distance morphologique maximale de .4 empêche ces versions perturbées de déclencher une correction sur les exemples examinés. La topologie seule est trop fragile pour être retenue comme méthode.

## Approches mesurées

Descripteurs calculés sur la silhouette normalisée 48×64 :

1. **Topologie** : cavités de fond 4 et 8 connexes, aires, centres et dimensions relatives.
2. **Profils d’encre** : 8 bandes horizontales, 6 verticales, densité et part d’encre sous 60 % de hauteur.
3. **Espaces négatifs** : distribution 4×4 des pixels de fond appartenant aux cavités fermées.
4. **Combinaison** : concaténation des éléments 1 à 3. Distances euclidiennes par dimension standardisée selon les références disponibles, agrégation par moyenne des trois références les plus proches de chaque classe. Ce sont des distances géométriques, pas des probabilités.

| Descripteur seul | CV groupée par capture | Scores | Trophées |
|---|---:|---:|---:|
| Topologie | 44/88 | 25/48 | 19/40 |
| Profils d’encre | 82/88 | 47/48 | 35/40 |
| Espaces négatifs | 43/88 | 24/48 | 19/40 |
| Combinaison | 88/88 | 48/48 | 40/40 |

La matrice de confusion complète de chaque approche est conservée dans le JSON. Pour la combinaison, toutes les classes sont reconnues sur les références tenues à l’écart : 0 (5/5), 1 (9/9), 2 (16/16), 3 (10/10), 4 (6/6), 5 (7/7), 6 (6/6), 7 (9/9), 8 (8/8) et 9 (12/12).

La CV retient à chaque tour toutes les références d’une capture comme test et les quatre autres captures comme références, sans mélanger les glyphes d’une même capture entre entraînement et test. La combinaison fournit donc une séparation utile sur les références MSF, alors que chaque famille isolée échoue. La CV reste petite et liée au domaine des 88 références existantes.

## Règle V1.5 expérimentale

Les indices visuels, leurs similarités, leur écart, l’exclusion de capture source, l’alignement d’un pixel et l’agrégation visuelle top-3 restent inchangés.

La règle complémentaire est minimale :

1. Si l’écart visuel atteint le seuil choisi, garder strictement le résultat visuel.
2. Une égalité visuelle exacte reste une abstention, y compris au seuil de diagnostic zéro.
3. Sinon, ne considérer que les deux classes visuelles de tête.
4. N’intervenir que si la classe morphologique de tête appartient à ces deux classes, sa marge sur la classe suivante est au moins `.4`, et sa distance standardisée au prototype est au plus `.4`.
5. Sinon, conserver l’abstention visuelle.

Le seuil visuel reste celui des stratégies existantes (`.025`, `.020`, `.015`, `.010`, `.005`). Les valeurs `.4` sont des bornes d’indice géométrique propre au descripteur composite, non des seuils de similarité visuelle et non des probabilités. Elles sont plus conservatrices que plusieurs variantes évaluées et empêchent de laisser la morphologie proposer une classe absente du duo visuel. Le test de sensibilité figure dans le JSON d’expérimentation.

## Rejeu et résultats

### Références avec capture exclue — 88 glyphes

| Seuil visuel | Référence visuelle : acceptés / erreurs / abstentions | V1.5 combinée : acceptés corrects / erreurs / abstentions | Interventions effectives |
|---:|---:|---:|---:|
| .025 | 72 / 0 / 16 | 87 / 0 / 1 | 15 |
| .020 | 80 / 0 / 8 | 88 / 0 / 0 | 8 |
| .015 | 85 / 0 / 3 | 88 / 0 / 0 | 3 |
| .010 | 86 / 0 / 2 | 88 / 0 / 0 | 2 |
| .005 | 88 / 0 / 0 | 88 / 0 / 0 | 0 |

Le bilan principal score/trophée conserve le seuil V1.4 indiqué par la campagne : `.010` pour scores, `.005` pour trophées. Les 88/88 sont une validation croisée sur les références permanentes, pas les 360 chiffres des captures inédites. À `.005`, il n’y avait aucun chiffre de référence à départager; la CV ne prétend donc pas démontrer une intervention sur ce seuil.

### Les deux champs connus — 8 chiffres

Pour `2681`, le moteur visuel propose `2?81`; V1.5 rend `2681`. Pour `2661`, il propose `2??1`; V1.5 rend `2661`. Les 8 chiffres de ces deux champs sont corrects selon les vérités communiquées par l’utilisateur; trois décisions changent et le 8 de `2681` reste 8, sans intervention. Il s’agit d’une validation de quatre positions problématiques/adjacentes avec les autres chiffres du champ comparés tels quels, pas d’un rejeu des 18 captures.

| Capture | Position | Avant V1.5 | V1.5 | Résultat et motif |
|---|---:|---|---|---|
| IMG_2192 / 2681 | 2 | 6 devant 8, abstention `.004987` | 6 | Indice composite 6 net, dans le duo visuel, distance/marge conformes |
| IMG_2192 / 2681 | 3 | 8 devant 9, accepté à `.005` | 8 | Écart visuel suffisant; aucun remplacement |
| IMG_2181 / 2661 | 2 | 6 devant 8, abstention `.003949` | 6 | Indice composite 6 conforme aux garde-fous |
| IMG_2181 / 2661 | 3 | 8 devant 6, abstention `.000123` | 6 | Indice composite corrige l’inversion, 6 est dans le duo visuel |

Le premier 6 de `2661` et le 8 voisin de `2681` sont donc contrôlés séparément. La vraie morphologie du 8 possède dans cet exemple deux cavités avec centres verticaux `.343` et `.617`; le 6 a une cavité basse autour de `.62`. Ces valeurs contribuent au vecteur, mais aucun simple compte de cavités ne décide seul.

### Autres labels / limites

- Valeurs globales V1.4 communiquées : 357/360 corrects, 0 erreur acceptée, 3 abstentions; 70/72 champs exacts et 16/18 captures exactes. Elles restent un **bilan consolidé antérieur**, pas un rejeu effectué ici.
- Sans fichier de vérité des 18 captures, le script ne peut pas quantifier le total V1.5 sur 216 scores, 144 trophées, 72 champs ou 18 captures. Il ne valide pas non plus les 100 chiffres historiques. Les chiffres visuellement séparés sont mécaniquement inchangés par V1.5; les chiffres ambigus non étiquetés ne sont pas déclarés corrects.
- Une autre ambiguïté visuelle 0/8 sans vérité indépendante est présente dans l’export antérieur. Le résultat morphologique la place hors du duo visuel de tête et ne déclenche pas la règle. Elle demeure non évaluée et aucune valeur ne lui est attribuée.
- Rejouer les rasters découpés valide la segmentation donnée, le masque et la discrimination. Cela ne reteste pas les localisateurs complets pour toutes les images. Pour le jeu ciblé, les champs trophées utilisent les composantes natives V1.3.1 présentes dans le diagnostic; aucun localisateur n’a été modifié.

## Interface, exports et performance

Le laboratoire existant reçoit une case V1.5 décochée par défaut. Les résultats visuels et V1.5 coexistent; le contrôle de seuil ne recalcule ni le classement visuel ni la morphologie. Les trois exports portent la stratégie demandée, la version, les deux classements, les indices/descripteurs, motif, décisions par seuil et temps; l’export d’isolation n’ajoute que des diagnostics de reconnaissance, sans dupliquer les rasters. La valeur réelle reste vide jusqu’à saisie manuelle après les résultats.

Mesures ponctuelles sur Node.js du runner courant : descripteurs permanents pré-calculés `148 ms`; CV des 88 glyphes `384 ms`; décodage/descripteurs/classement des quatre glyphes ciblés `146 ms`. Ces valeurs ne représentent pas Safari/iPhone. En navigateur, le descripteur d’un glyphe est mis en cache et les descripteurs de bibliothèque sont réutilisés. Aucun stockage persistant ni dépendance nouvelle n’est ajouté.

## Vérification

- Suite Node : 146 tests, 140 réussis, 6 ignorés (fixtures matérielles / WebKit), aucun échec.
- Le navigateur WebKit n’est pas disponible localement : le téléchargement Playwright/WebKit a échoué dans l’environnement. Le parcours complet doit être contrôlé par GitHub Actions avant fusion.
- La vérification de bibliothèque a confirmé 88 références et le hash indiqué plus haut.

## Protocole ciblé sur iPhone

À effectuer sur Safari iOS avec les deux captures originales concernées, en gardant leurs noms et sans exporter les images :

1. Ouvrir `https://keryas777.github.io/msf/war-results-vision.html`, charger les captures `IMG_2192.png` (Dionysos contre Transcended Creed) et `IMG_2181.png` (Dionysos contre Laugh Tale) depuis le lot de validation privé.
2. Dans **Moteur numérique**, cocher seulement `Trophées adverses`; laisser `Score LoSP`, `Score adverse` et `Trophées LoSP` décochés.
3. Cocher uniquement la représentation `Native isolée`; décocher `Normalisée` et `Inclinaison native`.
4. Pour le corpus, cocher seulement `Trophées`; décocher `Scores` et `Mixte`. Garder `Exclure la capture source des références` coché; `Comparer aussi la bibliothèque complète` décoché.
5. Pour les masques, laisser `Masque actuel — référence` coché (les trophées gardent leur extraction V1.3.1); décocher `Canal vert + Otsu`, `Masque adaptatif` et `Masque adaptatif qualitatif — V1.4 expérimental`. Garder le localisateur trophées `Reprise + corrections combinées (référence)`. Laisser `Exclure toutes les références de la capture analysée` coché, décocher `Comparer aussi à la bibliothèque complète`, et laisser `Diagnostics approfondis d’attribution (masques et composantes)` coché.
6. Cocher `Template Matching + morphologie — V1.5 expérimentale`. Lancer une fois avec le seuil `0,005`.
7. Vérifier visuellement les classements `6, 8, 6, 6`; l’écart visuel original doit rester respectivement `.004987`, `.025764`, `.003949`, `.000123` environ. Les changements doivent être limités aux positions 2 de 2681 et positions 2–3 de 2661.
8. Changer le seuil à `0,010`, puis revenir à `0,005`. Les classements détaillés, descripteurs et temps de calcul ne doivent pas être recalculés; seule la décision de seuil se met à jour. Comparer les résultats `TM visuel` et `TM + morphologie`.
9. Après avoir vérifié les propositions, saisir dans la zone valeur réelle `2681` puis `2661` afin d’afficher l’évaluation. Cette saisie n’est faite qu’après la reconnaissance.
10. Exporter séparément **Diagnostics JSON complets**, **Synthèse numérique JSON** et **Diagnostics d’isolation JSON**. Confirmer dans le premier les masques/segmentation inchangés, classements initiaux et finaux, descripteurs et durées; dans le second les décisions aux seuils; dans le troisième les rasters originaux nécessaires et les références aux décisions sans répétition des pixels. Conserver ces exports privés.

## Retour arrière

La variante est isolée derrière une case décochée par défaut. Si elle provoque une régression dans le laboratoire, remettre `main` sur le SHA précédant la fusion en créant un commit de revert de la fusion (ou revert de squash si GitHub a produit un squash), puis contrôler le déploiement Pages. Aucun moteur de production ni bibliothèque n’a été modifié par cette branche.
