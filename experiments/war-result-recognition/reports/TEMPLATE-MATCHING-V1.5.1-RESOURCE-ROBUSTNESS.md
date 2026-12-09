# V1.5.1 — robustesse des campagnes (audit initial)

## Référence

Audit commencé sur `main` au SHA `e509a4a76ad173e2c58f5d7a1ef3eb9e3f15f893` (9 décembre 2026). La branche dédiée est `work/war-results-campaign-robustness-v1-5-1`.

## Faits établis dans le code

- `WarResultsVisionEngine.locateNumericFields` décode le fichier à chaque appel et libère la source dans `finally`. Dans le laboratoire, cette fonction est appelée séparément pour chaque champ ; une capture à quatre champs peut donc être décodée et localisée jusqu'à quatre fois, davantage si une localisation de référence est aussi demandée.
- Le chemin trophées avec reprise verticale construit un canvas par bande et lit `getImageData` sans vérifier le contexte retourné. Le `finally` réduit ensuite la surface à 1×1 même si cette lecture échoue. Le code rend donc plausibles une erreur de contexte absent/invalide et des coûts graphiques répétés, mais ne démontre pas la cause de l'InvalidStateError observée sur Safari.
- L'interface traite les fichiers et champs de façon séquentielle. En revanche, une exception de localisation/extraction remonte au `catch` global : la campagne s'arrête et les captures restantes ne sont pas traitées.
- L'état du rapport est déjà conservé en mémoire et les exports restent disponibles après l'exception globale. Les classements terminés peuvent donc être exportés, mais la finalisation dynamique des seuils et la relance sélective ne sont pas assurées pour un rapport partiel.
- Les comparaisons conservent une prévisualisation RGBA Base64 par glyphe et la référence gagnante en RGBA ; les exports les sérialisent à nouveau. Cela augmente fortement le volume et les chaînes temporaires, sans être une mesure de la mémoire GPU ou de la mémoire du navigateur.
- Les URL objet sont révoquées après décodage ou après le délai d'export. Le chemin de décodage `ImageBitmap` appelle `close()` en `finally`. Aucun `OffscreenCanvas` n'a été trouvé dans ces modules.

## Incident à confirmer

Le message rapporté est `InvalidStateError` dans la lecture de pixels du chemin trophées (`readBandImageData` → reprise verticale → `getImageData`, ligne 612 dans cette révision). Le fichier JPEG original n'est pas nécessaire pour corriger l'arrêt de campagne, mais une reproduction identique de l'état graphique Safari nécessite le raster original ou Safari iOS réel. La pression de ressources demeure une hypothèse : l'exception peut aussi provenir d'un contexte absent/invalide ou d'un rectangle/canvas dans un état incorrect. Aucun compteur mémoire Safari exploitable n'est supposé.

## Export de campagne disponibles

Les diagnostics complets et d'isolation sont disponibles dans Library, taille respective 109 849 368 et 25 239 313 octets. L'export de synthèse numérique (7) n'a pas encore été localisé sous ce nom exact ; il sera recherché avant l'analyse croisée. Aucun des fichiers bruts volumineux ne sera ajouté au dépôt.

Les résultats numériques communiqués par l'utilisateur (712/712) sont la référence de non-régression. Toute comparaison de JSON sera étiquetée comme telle et ne sera pas présentée comme un rejeu du moteur depuis les rasters.
