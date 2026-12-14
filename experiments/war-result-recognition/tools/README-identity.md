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
