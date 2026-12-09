# V1.5.1 — robustesse des campagnes (audit initial)

## Référence

Audit commencé sur `main` au SHA `e509a4a76ad173e2c58f5d7a1ef3eb9e3f15f893` (9 décembre 2026). La branche dédiée est `work/war-results-campaign-robustness-v1-5-1`.

## Faits établis dans le code

- `WarResultsVisionEngine.locateNumericFields` décode le fichier à chaque appel et libère la source dans `finally`. Dans le laboratoire, cette fonction est appelée séparément pour chaque champ ; une capture à quatre champs peut donc être décodée et localisée jusqu'à quatre fois, davantage si une localisation de référence est aussi demandée.
- Le chemin trophées avec reprise verticale construit un canvas par bande et lit `getImageData` sans vérifier le contexte retourné. Le `finally` réduit ensuite la surface à 1×1 même si cette lecture échoue. Le code rend donc plausibles une erreur de contexte invalide et des coûts graphiques répétés, mais ne démontre pas la cause de l'InvalidStateError observée sur Safari.
- L'interface traite les fichiers et champs de façon séquentielle. En revanche, une exception de localisation/extraction remonte au `catch` global : la campagne s'arrête et les captures restantes ne sont pas traitées.
- L'état du rapport est déjà conservé en mémoire et les exports restent disponibles après l'exception globale. Les classements terminés peuvent donc être exportés, mais la finalisation dynamique des seuils et la relance sélective ne sont pas assurées pour un rapport partiel.
- Les comparaisons conservent une prévisualisation RGBA Base64 par glyphe et la référence gagnante en RGBA ; les exports les sérialisent à nouveau. Cela augmente fortement le volume et les chaînes temporaires, sans être une mesure de la mémoire GPU ou de la mémoire du navigateur.
- Les URL objet sont révoquées après décodage ou après le délai d'export. Le chemin de décodage `ImageBitmap` appelle `close()` en `finally`. Aucun `OffscreenCanvas` n'a été trouvé dans ces modules.

## Incident à confirmer

Le message rapporté est `InvalidStateError` dans la lecture de pixels du chemin trophées (`readBandImageData` → reprise verticale → `getImageData`, ligne 612 dans cette révision). Le fichier JPEG original n'est pas nécessaire pour corriger l'arrêt de campagne, mais une reproduction identique de l'état graphique Safari nécessite le raster original ou Safari iOS réel. La pression de ressources demeure une hypothèse : l'exception peut aussi provenir d'un contexte absent/invalide ou d'un rectangle/canvas dans un état incorrect. Aucun compteur mémoire Safari exploitable n'est supposé.

## Export de campagne disponibles

Les diagnostics complets et d'isolation sont disponibles, taille respective 109 849 368 et 25 239 313 octets. La synthèse numérique (7) n'a pas été retrouvée dans les pièces accessibles ; les diagnostics complets sont utilisés pour l'inventaire. Aucun export brut ni capture ne sera ajouté au dépôt.

Inventaire reproductible des diagnostics complets : 143 lignes de champs, 142 configurations avec classements, 712 résultats de glyphes. La 143e ligne est le champ `localTrophies` en attente sur la capture en échec. Aucun chiffre réel n'est saisi dans le rapport. La pile d'appels et les paramètres sont conservés dans le fichier ; le temps total est 51 669 ms. Les résultats numériques communiqués par l'utilisateur (712/712) sont le bilan antérieur de la campagne, et ne sont pas un nouveau rejeu effectué par ce chantier.

## Corrections de robustesse proposées

- La lecture d'une bande de trophées recrée le canvas entre les deux tentatives maximales, vérifie le contexte et les dimensions, libère chaque surface par redimensionnement à 1×1 et attache rectangle, dimensions et nombre de tentatives aux exceptions persistantes.
- L'extraction du champ applique la même lecture bornée à deux essais. Le canvas temporaire et l'ImageBitmap sont libérés dans `finally`, y compris si la segmentation ou l'export d'aperçu échoue.
- Une exception pendant un champ est enregistrée sur cette ligne et ne sort plus des boucles campagne/champ. Les champs suivants restent traités. Les échecs persistants sont visibles et réessayables ; les états de non-localisation/non-segmentation et les abstentions de classement restent distincts des exceptions techniques.
- Le bouton de reprise reprend les lignes techniques ou non traitées depuis les mêmes fichiers et paramètres. Les lignes réussies et leurs valeurs réelles restent dans le rapport. Le seuil peut changer sans refaire les classements ; les paramètres structurels doivent rester identiques. La reprise est limitée à la session ouverte.
- Les seuils et décisions V1.5 sont recalculés pour les classements déjà présents même en cas de rapport partiel. Le seuil retenu est exporté avec ces décisions.
- Le rapport complet garde son schéma v1 et reçoit des champs additionnels compatibles. La synthèse numérique passe au schéma v2 pour inclure état, seuil retenu et compteurs de campagne. Les diagnostics d'isolation passent au schéma v2 et incluent les échecs sans raster, ainsi que l'état et les compteurs ; les rasters disponibles sont conservés.
- Les aperçus de campagnes précédentes sont retirés de la map en mémoire lorsqu'une nouvelle campagne complète démarre. Les données requises pour la campagne courante demeurent disponibles jusqu'à l'export.

## Vérifications et limites

- Suite Node locale : 149 tests, 140 réussis, 9 tests WebKit ignorés faute de navigateur local. Les tests ciblés de morphologie, seuils et intégration statique passent.
- Le runner local ne peut pas télécharger WebKit depuis le CDN Playwright (HTTP 403). La validation navigateur reste donc celle de GitHub Actions ; les exécutions du candidat le plus récent sont suivies dans la PR.
- Le test navigateur ajouté injecte une erreur transitoire `getImageData`, une erreur persistante puis une reprise ciblée, ainsi qu'une campagne séquentielle de 50 captures de 1400×1900 pixels. Ce test n'émule pas la pression mémoire ni l'état interne de Safari iOS.
- Aucun mécanisme de mesure mémoire Safari n'est ajouté. Les nombres de canvas/rasters et la taille JSON sont des volumes de données, pas de la mémoire navigateur/GPU.
- La cause de l'InvalidStateError observée sur l'iPhone reste indéterminée. La nouvelle tentative peut récupérer une invalidation passagère ; elle ne permet pas de déclarer l'incident réel résolu avant validation Safari iOS.
- Les exports avant correctif mesurent 109 849 368 octets (complet) et 25 239 313 octets (isolation). La synthèse (7) non accessible et l'absence de nouvelle exportation iPhone ne permettent pas de mesurer les tailles après modification. Aucun gain chiffré n'est revendiqué.
- Les 712 résultats existants sont présents dans les diagnostics (432 chiffres de score, 280 chiffres de trophées selon le bilan utilisateur). Ils n'ont pas été recalculés depuis les rasters ni comparés visuellement à un export numérique (7) introuvable. Aucun algorithme, seuil ou classificateur V1.5 n'a été modifié.
