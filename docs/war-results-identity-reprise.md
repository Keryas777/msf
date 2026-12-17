# Reprise du moteur Identité

- Dépôt Keryas777/msf, branche `work/identity-engine-unicode-color-audit`, PR #707 en brouillon. Ne pas fusionner ni déployer.
- Synchronisation de main `97258c1a8efa924adc4a0d8d5667f8661a856318` dans le commit `9adca8fb917d8960a684750bf81d1530b63908ae`. Revue privée ajoutée dans `c1134692df15dda6dca0f2ef0cd41aaa2f422b45`. Qualification correspondante réussie dans le run 50050046015. La qualification Node, Python et navigateurs avec émulation mobile du commit `b3f1f01b3d3fc370191dd3f30155aab73ceb7699` a réussi dans le run 50054394051. La campagne de reconstruction est enregistrée dans `7a4abe8d4372217b083da9be0d218ab41ad2f781` et qualifiée dans le run 50053566436.
- Les moteurs Numérique et Résultat sont conservés. Les expériences de rendu restent hors ligne. Le volet de revue est local, sans publication.
- Le journal `docs/war-results-identity-engine-audit.md` décrit les résultats et les essais rejetés. Les rapports par position et les images restent privés.

- Dernier code qualifié `a703a9c92ce05d3ac133495360faa6acc598aa0d`, run 50054923308 réussi sur Node, Python, Chromium et WebKit, avec revue mobile émulée. Le commit suivant ne contient que le compte rendu de qualification.
- Les rapports détaillés et planches visuelles sont conservés dans la bibliothèque privée sous `identity-visual-reconstruction-2026-12-17-private.zip`. Les sources de police et captures restent hors dépôt.

## Reproduction

Depuis la racine du dépôt, remplacer les chemins entre chevrons par les fichiers privés appropriés.

```bash
node --test experiments/war-result-recognition/tests/war-results-identity*.test.cjs
node experiments/war-result-recognition/tools/identity-equal-group-ranking.cjs <engine> <native> <masks> <study> <output>
python3 experiments/war-result-recognition/tools/identity-render-sequence-study.py --crops <crops> --reads <reads> --native <native> --ocr-variants <variants> --limit 48 --elastic --output <output>
python3 experiments/war-result-recognition/tools/identity-render-ranking-ablation.py --render <render-output> --ocr <variants> --output <output>
python3 experiments/war-result-recognition/tools/identity-render-color-space-ablation.py --crops <crops> --reads <reads> --render <render-output> --output <output>
python3 experiments/war-result-recognition/tools/identity-private-capture-inventory.py --candidates <private-images> --used <historical-images> --manifest <numeric-manifest> --output <output>
```

Le rendu nécessite NumPy, SciPy, Pillow et Node pour charger les familles d’homoglyphes. L’option `--visuals <private-directory>` produit des planches originales, rendues et différentielles. L’option `--shear` ajoute des inclinaisons simulées.

## Qualification indépendante

1. Vérifier les SHA-256 des fichiers originaux et signaler les réencodages possibles. Conserver les originaux hors dépôt.
2. Séparer par séance et identité d’alliance. Toute chaîne de doublons ou de séances liées reste dans un seul ensemble. Mettre les cas non établis en quarantaine.
3. Annoter visuellement le développement seulement. Conserver les ambiguïtés Unicode. Une identité certifiée exige une source autorisée indépendante.
4. Figer SHA du code, paramètres, groupes, métriques et manifeste de séparation avant toute lecture des images de qualification. Garder les références et les sorties privées.
5. Évaluer une seule fois les témoins et la méthode figée avec CER, exacts, top 1/5/N, erreurs acceptées, abstentions, couleurs, espaces, temps et mémoire. Si une correction suit, conserver le premier résultat et réserver un nouveau corpus indépendant.
6. La validation sur appareil iOS et Android reste à réaliser après qualification navigateur. Ne pas activer de correction automatique sur le seul corpus historique.

Prochaine action utile après la qualification CI de cette campagne, vérifier les sources des captures en quarantaine et obtenir leurs séances et identités sans examiner leurs noms. Les fichiers absents du manifeste numérique peuvent être fournis si une qualification indépendante est nécessaire.

## Campagne d’enrichissement des hypothèses

Le diagnostic privé relie les 14 absences aux sorties archivées. L’augmentation de budget et les deux passes avec fragments OCR, géométrie, rendu et relecture ciblée maintiennent la couverture à 26/40. Le témoin filtré à 91 erreurs et 24 exacts reste la référence proposée pour revue. Les scripts, les métriques et les conclusions sont dans le journal. Le run 50058040612 qualifie le véritable OCR navigateur sur image synthétique, ainsi que la revue simulée en profils bureau et mobiles.

Utiliser `docs/war-results-identity-qualification-privee.md` pour figer un corpus indépendant et préparer l’essai Safari. Les 23 SHA du corpus numérique historique sont identifiés, trois originaux correspondants sont disponibles parmi les fichiers retrouvés. Les captures potentiellement indépendantes restent hors des campagnes de développement.

Les résultats privés sont archivés sous `identity-hypothesis-enrichment-2026-12-17-private.zip`. Pour retrouver la variante exacte, exécuter `identity-focused-ocr.py` sur les lectures RGB et les rectangles symétriques du développement, puis `identity-iterative-hypotheses.py` avec les 48 candidats archivés, les boîtes OCR, les packs natifs et les lectures multivariantes. L’option `--focus` ajoute les relectures de mots. L’option `--parity` produit le fichier pour `identity-proposal-parity.cjs`. Les programmes exposent leurs paramètres avec `--help`. Les rapports individuels sont privés.
