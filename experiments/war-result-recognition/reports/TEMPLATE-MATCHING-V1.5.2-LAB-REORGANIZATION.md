# War Results Vision V1.5.2 — réorganisation du laboratoire

## Base et périmètre

- Dépôt : `Keryas777/msf`.
- `main` lu au SHA `a522eb6f0d555d72eff00355ed18e4a097bf8867` avant implémentation.
- Le code V1.5.1 est présent dans cette base. La bibliothèque n’a pas été modifiée.
- La copie disponible de « Spécification vivante - projet-Vision » concerne War Counter Vision; elle ne documente pas les contrats War Results Vision. Le code et les tests du dépôt servent de référence.
- Le parcours normal `Analyser les captures`, ses appels OCR, l’enregistrement local, les moteurs Identité/Résultat de production et l’enregistrement normal des guerres n’ont pas été modifiés.

## Architecture réelle vérifiée

| Moteur | API / orchestration existante | Maturité et limite du laboratoire |
| --- | --- | --- |
| Résultat | `WarResultsResultEngine.analyze(source, options)`, `analyzePixels`, `analyzeRegions`; appelé par `WarResultsVisionEngine.analyze(file)` | L’API accepte une image décodée et décide à partir des pixels du titre/bandeau. La V1.5.2 ajoute un lancement indépendant, capture par capture, sans OCR ni autre moteur. |
| Identité | `WarResultsIdentityEngine.analyzeRegion(source, rect, recognize, options)`; accessible via `WarResultsVisionEngine.locateLaboratoryField` puis `analyzeField` | La section Identité lance les deux champs indépendamment, avec le localisateur proportionnel existant et le worker Tesseract local partagé. Aucun moteur Numérique ou Résultat n’est déclenché. La robustesse de localisation des noms reste à valider séparément. |
| Numérique historique | `WarResultsVisionEngine.analyze(file)`, `analyzeField`, lecteurs OCR/corrections | Reste dans le parcours normal; non modifié. Les comparaisons OCR expérimentales restent accessibles dans les réglages avancés. |
| Numérique expérimental | `WarResultsVisionEngine.locateNumericFields`; `WarResultsTemplateMatchingUI.run`; extraction, Template Matching et morphologie existants | La nouvelle action automatique règle le profil puis appelle cette même orchestration. Elle ne crée aucun localisateur ou moteur parallèle. |

Le laboratoire unique partage `#captureInput` et l’événement `war-results-capture-batch`. Il comporte trois sections repliables. Le runner isolé du moteur Résultat se trouve dans `docs/war-results-lab-v1-5-2.js`; Identité utilise l’orchestration manuelle déjà existante. L’analyse combinée n’est pas activée : les trois résultats n’ont pas encore de contrat commun de sortie, d’état et de consolidation testé. Aucun bouton combiné fictif ni consolidation prédictive n’a été ajouté.

## Profil numérique recommandé

ID/version exportés : `numeric-validation` / `1.5.2`.

Le bouton « Analyser les scores et trophées » sélectionne les quatre champs et configure les contrôles existants comme suit :

- Scores : localisateur V0.2.0 existant, regroupement et ancrage proportionnel.
- Trophées : `icon-anchored-total`, correction V1.3 et segmentation native V1.3.1 existantes.
- Scores jaunes : `adaptive-quality` V1.4; traitement habituel conservé sur les trophées.
- Représentation `native`, corpus `score`, exclusion complète de la capture source.
- Comparaison bibliothèque complète désactivée; diagnostics approfondis activés.
- Morphologie V1.5 activée.
- Seuil par champ : scores `0.010`, trophées `0.005`.

Les classements sont calculés une seule fois. `WarResultsTemplateMatchingThresholds.applyThreshold` reçoit une table de seuils et réapplique les décisions aux classements existants; le module de morphologie reçoit le seuil du champ correspondant. Le seuil réellement appliqué est écrit sur chaque configuration (`appliedThreshold`), ainsi que dans les décisions des glyphes. La synthèse numérique et l’export d’isolation exposent profil et seuils. Le comparateur dynamique historique demeure dans les réglages avancés et peut repasser les résultats présents à un seuil manuel global, sans relancer l’extraction.

Le bouton standard expose directement la synthèse numérique et les diagnostics d’isolation; le rapport complet demeure dans les réglages avancés. Les panneaux détaillés des captures et du comparateur restent repliés par défaut. Les options avancées ne changent pas la définition du profil versionné. Relancer le profil avec un rapport présent demande confirmation avant remplacement.

## Autres moteurs et comportement indépendant

Le moteur Résultat a un lancement individuel sur les captures déjà importées. Chaque capture fournit un état reconnu, abstention ou erreur technique. Une image décodée est libérée dans `finally`; aucun résultat ne déclenche l’enregistrement de guerre. Son export local versionné n’inclut pas les pixels source.

Le moteur Identité conserve son point d’entrée et son usage en production. Son action de laboratoire utilise le parcours déjà présent pour les zones proportionnelles et `analyzeField`, qui appelle `analyzeRegion` avec le worker local. Le diagnostic reste indépendant des autres moteurs. La stratégie de localisation des noms n’est pas déclarée validée; la section permet de l’évaluer sans déclencher le parcours normal.

## Validation effectuée

- Tests Node : `node --test experiments/war-result-recognition/tests/*.test.mjs experiments/war-result-recognition/tests/*.test.cjs` — 157 tests découverts, 144 réussis, 0 échec, 13 parcours WebKit ignorés faute de `PLAYWRIGHT_WEBKIT=1` en local.
- Test statique du laboratoire : réussi.
- Tests ciblés des seuils, du Template Matching, des modules Identité/Résultat, des localisateurs, des campagnes et de la bibliothèque : réussis dans la suite.
- Vérification syntaxique JS, imbrication HTML et `git diff --check` : réussies.
- Test WebKit réel en local non exécuté : Playwright n’est pas résolu depuis ce checkout. Le workflow GitHub Actions du dépôt installe Playwright/WebKit et doit confirmer le parcours réel sur la PR.
- La fixture WebKit ajoutée exerce le bouton profil, les quatre champs et les seuils exportés par champ; son résultat dépend du workflow GitHub Actions.
- Aucun rejeu des 712 chiffres n’a été présenté comme effectué dans cette mission. Les exports originaux de campagne ne sont pas joints à cette conversation; les scripts/données de référence présents dans le dépôt restent disponibles pour la campagne suivante.

## Intégrité de la bibliothèque

Le fichier permanent vérifié reste strictement conforme : 88 références (48 scores, 40 trophées), 4 830 354 octets, SHA-256 `c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af`.

## Points restant avant l’intégration des trois moteurs

1. Tester la localisation proportionnelle et l’OCR Identité sur des captures réelles; finaliser son mode de référence séparément.
2. Ajouter une consolidation par capture seulement après que les trois moteurs aient des contrats de sortie indépendants et des états complets.
3. Ne pas intégrer le Template Matching expérimental au flux normal tant que la validation générale sur les 43 captures n’est pas terminée.

## Validation iPhone prévue pour la campagne

1. Ouvrir la page War Results Vision publiée et sélectionner une seule fois les 43 captures PNG/JPEG dans « Captures de résultats ».
2. Ne pas appuyer sur « Analyser les captures », qui reste le parcours normal OCR.
3. Ouvrir « Moteur Numérique » puis appuyer sur « Analyser les scores et trophées »; aucune case technique n’est à régler.
4. Suivre l’état. En cas de rapport partiel, ouvrir « Réglages expérimentaux avancés — OCR et Template Matching » puis « Template Matching V1 » et appuyer sur « Relancer les champs en échec ou non traités ». La configuration doit rester identique; le seuil peut être modifié seulement pour l’analyse de sensibilité.
5. Télécharger la synthèse numérique JSON et les diagnostics d’isolation JSON via les deux boutons affichés sous le profil.
6. Pour tester Résultat isolément, ouvrir sa section et utiliser son bouton ainsi que son export JSON. Pour évaluer Identité séparément, ouvrir sa section et lancer « Tester les deux noms d’alliance »; vérifier les propositions et télécharger ses diagnostics JSON. Cette action utilise le localisateur proportionnel existant et son résultat reste expérimental.

## Retour arrière

La PR ne touche pas aux localisateurs, masques, reconnaissance ou production. Une restauration peut être réalisée en révertant le commit de fusion de la PR; l’ancien laboratoire et les parcours normaux restent dans l’historique Git. Les références cache modifiées sont celles de la page, du CSS de laboratoire, de l’orchestration expérimentale et des seuils.
