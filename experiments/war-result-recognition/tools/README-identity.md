# Moteur Identité — outils hors ligne

Ces outils servent à reproduire les ablations OCR et le prototype de matching ciblé. Ils n’ajoutent aucune dépendance au moteur navigateur. Le manifeste, les captures, les ressources Unity, les bibliothèques de glyphes et les rapports détaillés ne sont pas inclus dans GitHub.

Les sorties contiennent des textes de noms et des diagnostics associés aux captures. Écrire tous les rapports sous un chemin privé.

## Préparation OCR et classement

Prérequis : Python 3, Tesseract CLI avec le modèle `eng`, Pillow, NumPy et SciPy.

```sh
python experiments/war-result-recognition/tools/identity-ocr-preparation-ablation.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --screenshots /chemin/prive/captures \
  --protocol manifest --protocol expanded-history \
  --output /chemin/prive/identity-ocr-ablation.json

python experiments/war-result-recognition/tools/identity-ocr-hypothesis-ranking.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --screenshots /chemin/prive/captures \
  --input /chemin/prive/identity-ocr-ablation.json \
  --output /chemin/prive/identity-ocr-ranking.json
```

Les coordonnées du protocole `manifest` proviennent individuellement du manifeste. `expanded-history` étend chaque rectangle de 80 px à droite et 8 px en haut et en bas, dans les limites de l’image; cette géométrie est uniquement une variante expérimentale.

Pour balayer séparément les marges depuis les rectangles individuels, le script suivant utilise une grille explicite et mesurée après coup :

```sh
python experiments/war-result-recognition/tools/identity-crop-window-sweep.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --screenshots /chemin/prive/captures \
  --output /chemin/prive/identity-crop-window-sweep.json
```

Le diagnostic d’encre sur les bords est un proxy de contraste; il n’identifie pas la sémantique des éléments d’interface voisins et ne constitue pas un sélecteur adaptatif qualifié.

Le premier prototype de sélection par composantes est conservé comme rejet expérimental. Il utilise un masque de contraste local, une estimation géométrique du corps et un regroupement horizontal; 26/40 lignes n’ont pas produit de groupe exploitable, et le PSM 7 reste à 168 erreurs / 14 exacts contre 99 / 21 sur le RGB brut étendu. Ce script sert uniquement à reproduire cet échec :

```sh
python experiments/war-result-recognition/tools/identity-adaptive-crop-probe-rejected.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --screenshots /chemin/prive/captures \
  --output /chemin/prive/adaptive-crop-probe.json
```


## Boîtes de caractères et matching ciblé

Les exports des variantes OCR et les boîtes de mots/alphabet peuvent être préparés à partir des entrées privées du banc V5. Aucun des fichiers générés ne doit être commité.

```sh
python experiments/war-result-recognition/tools/identity-tesseract-character-boxes.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --screenshots /chemin/prive/captures \
  --protocol manifest --protocol expanded-history \
  --output /chemin/prive/identity-character-boxes.json

python experiments/war-result-recognition/tools/identity-targeted-glyph-queries.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --char-boxes /chemin/prive/identity-character-boxes.json \
  --variant-reads /chemin/prive/identity-ocr-ablation.json \
  --baseline-reads-manifest /chemin/prive/v5-manifest-reads.json \
  --baseline-reads-expanded /chemin/prive/v5-expanded-reads.json \
  --output /chemin/prive/identity-targeted-queries.json

node experiments/war-result-recognition/tools/identity-targeted-template-profile-ablation.cjs \
  /chemin/prive/identity-targeted-queries.json \
  /chemin/prive/v5-manifest-crops.json \
  /chemin/prive/v5-expanded-crops.json \
  /chemin/prive/native-packs.json \
  /chemin/prive/identity-targeted-matching.json
```

Le dernier outil charge le véritable moteur JavaScript et les références locales; il classe des silhouettes de boîtes OCR avec trois masques issus de V5. Les scores de similarité restent des scores, pas des probabilités. Ces mesures Node ne qualifient ni Safari iOS ni Chrome Android.


## Audit de la chaîne glyphique et localisateurs par écran

Les outils suivants reproduisent les audits du 15 décembre 2026. Le véritable moteur JS attendu est le blob 42ac744cbe1744bb13f7f288dc51cf66e00baee4 (HEAD 5245904225592593b18571400dd5047d6785c121). Si le moteur du dépôt a changé, les outils Node ciblés échouent volontairement sur l’empreinte : revoir leurs paramètres avant de les actualiser.

```sh
python experiments/war-result-recognition/tools/identity-glyph-input-audit.py \
  --queries /chemin/prive/identity-targeted-queries.json \
  --mask-audit /chemin/prive/targeted-glyph-match.json \
  --matcher /chemin/prive/targeted-glyph-profile-ablation.json \
  --shear /chemin/prive/expanded-targeted-glyph-shear-ablation.json \
  --out /chemin/prive/glyph-input-chain-audit.json

node experiments/war-result-recognition/tools/identity-shear-targeted-glyphs.cjs \
  /chemin/prive/identity-targeted-queries.json \
  /chemin/prive/v5-expanded-crops.json \
  /chemin/prive/native-packs.json \
  /chemin/prive/expanded-targeted-glyph-shear-ablation.json

node experiments/war-result-recognition/tools/identity-manual-segmentation-benchmark.cjs \
  /chemin/prive/manual-segmentation-annotations-v1.json \
  /chemin/prive/identity-targeted-queries.json \
  /chemin/prive/v5-expanded-crops.json \
  /chemin/prive/native-packs.json \
  /chemin/prive/targeted-glyph-match.json \
  /chemin/prive/manual-segmentation-benchmark.json

python experiments/war-result-recognition/tools/identity-adaptive-ranking-row-ablation.py \
  --manifest /chemin/prive/identity-ranking-corpus-v1.json \
  --screenshots /chemin/prive/captures \
  --output /chemin/prive/adaptive-ranking-localizer.json

python experiments/war-result-recognition/tools/identity-war-result-roi-probe.py \
  --images /chemin/prive/captures-war-results \
  --profiles broad-v1 aspect-v2 logical-height-v3 \
  --out /chemin/prive/war-result-roi-ablation.json

python experiments/war-result-recognition/tools/render_private_glyph_input_audit.py \
  /chemin/prive/identity-ranking-corpus-v1.json \
  /chemin/prive/identity-targeted-queries.json \
  /chemin/prive/v5-expanded-crops.json \
  /chemin/prive/targeted-glyph-match.json \
  /chemin/prive/targeted-glyph-profile-ablation.json \
  /chemin/prive/expanded-targeted-glyph-shear-ablation.json \
  /chemin/prive/native-packs.json \
  /chemin/prive/glyph-input-audit.pdf
```

Les entrées citées peuvent provenir des outils privés antérieurs ou des qualifications précédentes; aucun jeu de données ni sortie n’est ajouté au dépôt. Le script de localisation de classement exige une manifeste dont les dix captures ont les SHA-256 attendus. La sonde de résultat accepte des captures extraites du ZIP d’origine et conserve les empreintes des fichiers. Les chaînes OCR, transcriptions, annotations, rapports JSON et PDF peuvent révéler les noms/captures : **écrire toutes les sorties sous un chemin privé et ne pas les commiter**.

Ces expériences n’activent aucune correction OCR ni profil adaptatif dans le moteur. Les localisateurs classement et résultat restent distincts. La fenêtre structurelle de classement détecte 5/5 séparateurs sur 10/10 captures, mais l’estimation serrée par encre a 102 erreurs / 22 exacts PSM 11 contre 96 / 22 pour l’extension RGB de référence; l’estimation horizontale est rejetée. Les profils ROI de résultats de guerre sont exploratoires, sans CER certifié. Aucun résultat de ces prototypes ne doit être interprété comme qualification mobile.


## Qualification des références typographiques et rendu SDF

Le rejeu et les comparaisons ci-dessous consomment des entrées privées déjà produites par les outils d’extraction et d’audit. Les transcriptions restent provisoires. Ne pas publier les masques, packs, références, captures, rapports détaillés ou noms OCR.

Rejouer les 82 masques supervisés avec le moteur historique puis le moteur actuel, en conservant les seuils de décision historiques :

    node experiments/war-result-recognition/tools/supervised-glyph-replay.cjs /chemin/prive/engine-82-baseline.js /chemin/prive/queries-v1.json /chemin/prive/packs-sdf128-v1.json /chemin/prive/replay-historical.json
    node experiments/war-result-recognition/tools/supervised-glyph-replay.cjs docs/war-results-identity-engine.js /chemin/prive/queries-v1.json /chemin/prive/packs-sdf128-v1.json /chemin/prive/replay-current.json

Les quatre packs SDF privés (alpha 96, 128, 160, 192) peuvent être rejoués de la même façon pour isoler l’effet du seuil d’extraction.

Comparer des transformations synthétiques sur les 37 caractères connus communs aux trois poids natifs; à chaque itération, le poids de la requête est exclu des références :

    node experiments/war-result-recognition/tools/sdf-synthetic-transform-study.cjs docs/war-results-identity-engine.js /chemin/prive/queries-v1.json /chemin/prive/packs-sdf96-v1.json /chemin/prive/packs-sdf128-v1.json /chemin/prive/packs-sdf160-v1.json /chemin/prive/synthetic-transform-study.json

Comparer les références empiriques en excluant toutes les captures sources et identités d’alliance visuelles d’entraînement :

    node experiments/war-result-recognition/tools/empirical-glyph-reference-study.cjs docs/war-results-identity-engine.js /chemin/prive/queries-v1.json /chemin/prive/native-packs.json /chemin/prive/exact-glyph-query-masks.json /chemin/prive/targeted-glyph-profile-ablation-v2.json /chemin/prive/identity-targeted-queries.json /chemin/prive/identity-ranking-corpus-v1.json /chemin/prive/empirical-reference-study.json

Les transformations de seuil, d’érosion/dilatation, de réduction et de cisaillement sont des contrôles numériques, pas des réglages Unity confirmés. Les rapports de comparaison contiennent des diagnostics et des identités visuelles; ils restent privés. Top 1/top 5 mesurent les rangs, et les sorties acceptées/abstentions restent des mesures distinctes.


## Ablation des stratégies de comparaison des glyphes

Ce rejeu compare uniquement les stratégies déjà implémentées dans le moteur. Il ne modifie aucun poids ni seuil et utilise les mêmes paramètres et références pour les comparaisons.

    node experiments/war-result-recognition/tools/glyph-descriptor-ranking-study.cjs docs/war-results-identity-engine.js /chemin/prive/packs-sdf128-v1.json /chemin/prive/queries-v1.json /chemin/prive/descriptor-ranking-study.json

Le script compare baseline, soft-aspect, tolerant-shape, shear-tolerant et morphology-soft sur les 82 masques supervisés, puis sur les scalaires d’identité connue de l’atlas avec un poids natif laissé de côté à chaque itération. Il exige le blob courant documenté dans le journal; revoir le protocole si le moteur change.

Le JSON de sortie contient les rangs, hypothèses et identités par position. Il reste privé. Les requêtes d’atlas sont un contrôle synthétique de généralisation entre poids d’une même famille typographique, pas une validation sur captures.


## Présélection des références typographiques

Le script suivant compare des groupes OCR, des extensions homoglyphes, une shortlist morphologique et la recherche complète sur les mêmes positions :

```sh
node experiments/war-result-recognition/tools/identity-reference-preselection-study.cjs \
  /chemin/prive/war-results-identity-engine.js \
  /chemin/prive/supervised-queries.json \
  /chemin/prive/native-packs.json \
  /chemin/prive/exact-glyph-query-masks.json \
  /chemin/prive/identity-targeted-queries.json \
  /chemin/prive/identity-ranking-corpus-v1.json \
  /chemin/prive/empirical-study.json \
  /chemin/prive/identity-reference-preselection-study.json
```

Tous les manifests, captures, bibliothèques, masques, requêtes OCR et sorties détaillées sont privés, y compris les fichiers portant un suffixe « public » lorsqu’ils contiennent des noms ou des preuves dérivées des captures. Les groupes sont construits avant lecture des étiquettes, utilisées ensuite uniquement pour l’évaluation. Les mesures de rang sont des comptes sur toutes les positions; toujours publier à côté la couverture des caractères attendus. La concordance de plusieurs préparations OCR demeure une preuve corrélée et ne suffit pas à autoriser une acceptation automatique.

Le volet d’aide à la revue du laboratoire commun est un module statique Vanilla chargé avant l’application Vision. Les tests de données simulées vérifient l’échappement HTML, les états de revue, les incertitudes, les couleurs inconnues et l’absence de certification Unicode. Il réutilise le parcours de capture et d’édition du laboratoire; il ne change pas les moteurs Numérique ou Résultat.

## Vérification des caractères absents des atlas

Avec UnityPy et fontTools installés localement, comparer le diagnostic d’absence aux tables Unicode des ressources Font du même build Unity.

```bash
python3 experiments/war-result-recognition/tools/identity-font-coverage.py \
  --unity-data /chemin/prive/msf-10.5.0.data.gz \
  --native-packs /chemin/prive/native-packs.json \
  --diagnosis /chemin/prive/hypothesis-diagnosis-private.json \
  --output /chemin/prive/font-coverage-private.json
```

Le rapport décrit les correspondances dans les tables cmap et la provenance du build. La présence d’un caractère donne un point de départ pour le contrôle visuel. Le test doit ensuite vérifier la police utilisée à l’écran et les ambiguïtés entre glyphes. Pour le parcours navigateur, suivre `docs/war-results-identity-qualification-privee.md`.
# Localisation, typographie et classement navigateur

Les captures et références sont fournies par des chemins privés. Ne jamais les ajouter au dépôt.

```bash
python3 experiments/war-result-recognition/tools/identity-unity-typography-audit.py --unity-data <unity-data> --output <audit-prive.json>
python3 experiments/war-result-recognition/tools/identity-unity-font-references.py --unity-data <unity-data> --font <nom-police> --output <references-privees.json>
python3 experiments/war-result-recognition/tools/identity-outline-qualification.py --native <packs-natifs.json> --outline <references-privees.json> --output <qualification-privee.json>
python3 experiments/war-result-recognition/tools/identity-localization-study.py --manifest <manifest-prive.json> --images <dossier-prive> --output <etude-privee.json>
```

Le manifeste de localisation contient une entrée par champ avec `file`, `sha256`, `mode` (war ou ranking), `side`, `baseline`, `manual` et éventuellement `label`. Les rectangles utilisent x, y, width et height en pixels de l’original. Les labels sont des transcriptions provisoires à vérifier visuellement.

Pour le rejeu navigateur, ajouter `--identity-experiment --experiment-pack <references-privees.json> --experiment-repeat 3` à la commande de qualification OCR réelle. Le premier élément du fichier JSON est sélectionné. Les mesures PSS concernent l’arbre de processus Playwright.

L’expérience de projection des lignes de classement a été rejetée. Le localisateur de guerre conserve ses hypothèses de secours. Le classement bitmap reste une aide expérimentale sans correction automatique.

## Rejeu fonctionnel et prévisualisation privée

Les commandes et limites du rejeu figurent dans `docs/war-results-identity-functional-qualification.md`. Le banc `identity-functional-browser-replay.cjs` accepte les variables `IDENTITY_CAPTURE_LIMIT` et `IDENTITY_ROUNDS` pour mesurer les importations successives. Il conserve les sorties nominatives dans le fichier privé fourni.

Le générateur `identity-prepare-private-preview.py` prépare un dossier local hors dépôt. Le test `identity-preview-smoke.cjs` vérifie le chargement OCR local et les requêtes externes observées. Aucune commande ne crée de ressource Cloudflare. Voir le dossier opérationnel `docs/war-results-identity-preview-cloudflare.md`.

## Contrôle OCR et multipolice du 18 décembre

Les commandes suivantes utilisent des chemins privés locaux. Les modèles et captures ne doivent jamais être ajoutés au dépôt. Installer les dépendances décrites dans la procédure de qualification privée.

```bash
python3 identity-ocr-pixel-replay.py --help
python3 identity-ocr-coverage-diagnosis.py --help
python3 identity-multifont-benchmark.py --help
python3 identity-multifont-browser.py --help
```

Depuis la racine du dépôt, appeler les scripts sous `experiments/war-result-recognition/tools`. Le premier compare Tesseract natif et le vrai OCR navigateur sur des PNG canoniques et des pixels Canvas. La comparaison multipolice hors ligne accepte les candidats archivés. Le rejeu navigateur multipolice prend le rapport OCR contrôlé, le manifeste de développement, les originaux et les références privées. Le drapeau `--summarize-existing` recalcule les diagnostics à partir des deux sorties navigateur existantes. Les résultats détaillés restent privés.

## Comparaison des modèles du 19 décembre

`identity-model-benchmark.py --help` décrit les entrées privées requises. Le banc lance le natif et Chromium/WebKit avec les mêmes recadrages, puis compare Canvas et le bicubique explicite. Les installations v5 et v7 doivent être locales. `identity-model-summary.py --help` décrit le rapport de couverture. Son entrée historique est le rapport privé des hypothèses itératives et utilise uniquement leur ordre historique. Les étiquettes du manifeste doivent correspondre aux transcriptions de référence. Ne pas publier les modèles ni les sorties nominatives.

## Candidat pratique du 19 décembre

Voir `docs/war-results-identity-candidate.md` pour les scripts de rejeu réel et de test du parcours. Le générateur privé accepte désormais le modèle tessdata_fast décompressé et sa licence Apache 2.0. Ne pas ajouter les modèles, images ou références privées au dépôt.
