# V1.5.2 — audit initial du laboratoire et des moteurs

## Base de travail

- Dépôt : `Keryas777/msf`.
- `main` inspecté au SHA `a522eb6f0d555d72eff00355ed18e4a097bf8867`.
- V1.5.1 code : `5efced2c1ac72fbc93a50ada1c1653dce8c812e4`.
- Le fichier appelé « spécification vivante projet Vision » disponible localement décrit War Counter Vision, pas War Results Vision; il ne définit donc pas les contrats d’interface des moteurs de cette mission. Le dépôt et ses tests restent la référence pour cette architecture.

## Parcours actuellement présent

- Zone commune de captures : `docs/war-results-vision.html`, `#captureInput`, `#analyzeButton`; le lot est conservé côté page et propagé via `war-results-capture-batch`.
- Parcours normal : `docs/war-results-vision.js` reçoit le clic « Analyser les captures », puis `analyzePending()` appelle l’orchestration historique `WarResultsVisionEngine.analyze(file)`. Ce chemin présente OCR/Tesseract, corrections et validation; il ne doit pas être remplacé dans V1.5.2.
- Laboratoire actuel : une seule grande section dans le même HTML. Elle combine le sélecteur d’un moteur OCR historique, la localisation numérique, les comparateurs d’OCR, de localisateurs et de masques, puis le panneau Template Matching expérimental. Ses boutons sont raccordés dans `docs/war-results-vision.js` et `docs/war-results-template-matching-ui.js`.

## Responsabilités et points d’entrée réels

| Moteur | Point d’entrée | Fonction actuelle et limites |
| --- | --- | --- |
| Résultat | `WarResultsResultEngine.analyze(source, options)`; `analyzePixels(imageData)`; `analyzeRegions(input)` | Classe les couleurs du titre/bandeau, arbitre les sous-régions et peut utiliser un lecteur OCR transmis. Renvoie une valeur win/loss ou une abstention avec diagnostics. L’adaptateur `WarResultsVisionEngine.analyze(file)` appelle déjà ce moteur dans son flux commun. |
| Identité | `WarResultsIdentityEngine.analyzeRegion(source, rect, recognize, options)` | OCR local d’une région, arbitrage primaire/secours, noms normalisés, segmentation colorée et diagnostics. L’adaptateur commun l’utilise déjà pour les zones d’alliances. |
| Numérique historique | `WarResultsVisionEngine.analyze(file)`, `analyzeField(file, field, rect)`, `readTrophyVariant(...)` | Pipeline de production historique appuyé sur Tesseract local, locateurs partagés et corrections utilisateur. À préserver. |
| Numérique expérimental | `WarResultsVisionEngine.locateNumericFields(file, fields, onProgress, options)`; orchestration `WarResultsTemplateMatchingUI` | La localisation sépare scores et trophées. Le laboratoire V1.5.1 gère extraction, Template Matching, morphologie, seuils et rapports, mais l’interface exige actuellement localisation puis comparaison distinctes et un seuil global manuel. |

Le chargement HTML met les moteurs Identité et Résultat avant l’adaptateur vision. Les fonctions de campagne V1.5.1 se trouvent dans `docs/war-results-template-matching-ui.js`; les règles visuelles/morphologiques et les seuils sont séparés dans leurs modules existants.

## Décisions d’implémentation à préserver

1. Recomposer le laboratoire par sections, sans dupliquer l’import des captures ni les moteurs.
2. Ajouter un profil de validation Numérique explicite et versionné, appelé par l’orchestration existante.
3. Calculer extraction et classements une seule fois; appliquer ensuite un seuil spécifique au champ (score/trophée), y compris sur les résultats partiels et repris.
4. Garder les réglages expérimentaux indépendants et ne pas changer silencieusement le profil de référence.
5. Le parcours combiné appelle uniquement les API existantes pour lesquelles le partage de source est sûr. Toute impossibilité d’exécution combinée reste explicitement affichée comme non exécutée, sans donnée inventée.
6. Préserver la gestion des erreurs, la reprise et la libération des ressources de V1.5.1; ne pas relier la nouvelle expérimentation à l’enregistrement de production.

## État initial

L’interface n’a pas encore trois sections d’égale importance ni le profil numérique automatique demandé. Les seuils de décision du Template Matching sont globaux dans l’état existant. Les étapes suivantes doivent introduire un paramètre de seuil par champ sans modifier les règles de décision, puis vérifier la parité entre la configuration manuelle et le nouveau profil à l’aide du véritable moteur JavaScript.
