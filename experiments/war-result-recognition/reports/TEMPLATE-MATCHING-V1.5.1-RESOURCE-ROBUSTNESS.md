# V1.5.1 — robustesse des campagnes du laboratoire numérique

## Référence et portée

- Dépôt : `Keryas777/msf`.
- Base examinée et synchronisée : `main` au SHA `3e3421e3337690c020b4dd0911bddeb9fcf86e07`.
- PR de travail : #773, branche `work/war-results-campaign-robustness-v1-5-1`.
- Cette version traite le cycle de vie des ressources graphiques, les erreurs locales, la reprise en session et les rapports partiels. Elle ne modifie aucun localisateur, masque, classement visuel, descripteur morphologique, règle de décision ou seuil.

## Incident Safari : faits et limites

Les diagnostics complets de la campagne du 9 décembre indiquent une `InvalidStateError` pendant le traitement de `localTrophies` pour `Screenshot_2026-11-06-20-52-27-15_739a42e8e21224657982c43bc631f015.jpeg` (203 219 octets). La pile passe par `locateNumericFields`, `locateWithVerticalRecovery`, `readBandImageData`, puis `getImageData`. Les deux scores précédents de cette capture avaient abouti.

Le code initial créait un canvas de bande pour chaque lecture, sans vérifier le contexte renvoyé, puis laissait remonter l’exception hors des boucles campagne/champ. Les diagnostics ne démontrent pas si l’incident vient d’une pression mémoire, d’un contexte indisponible/perdu, d’un état de canvas invalide ou d’un autre défaut de source/rectangle. Aucun Safari iPhone ni raster original de cette capture n’a été utilisé ici pour reproduire l’état exact. La saturation mémoire reste une hypothèse, pas une cause établie.

Aucune mesure de mémoire réelle Safari n’est disponible. Les octets de pixels et surfaces estimées ne sont pas assimilés à la mémoire GPU ou à la mémoire totale du navigateur.

## Audit du cycle de vie

- La localisation numérique ouvre et ferme une source graphique par appel. Le laboratoire l’appelait séparément pour chaque champ ; une capture à quatre champs peut donc être décodée et localisée jusqu’à quatre fois, et davantage si la localisation de référence des trophées est aussi demandée.
- La localisation scores construit une surface de taille native pour sa comparaison. La localisation des trophées conserve une surface d’analyse limitée à 2,5 millions de pixels et lit les bandes avec des canvases temporaires.
- La segmentation et la comparaison gardent les rasters natifs utiles au rapport, les classements et les aperçus RGBA. Ces résultats sont nécessaires à la reprise des seuils et à l’évaluation indépendante.
- Les aperçus complets étaient auparavant matérialisés comme surfaces de canvas pour tous les champs et répétés dans les exports. La nouvelle interface place les aperçus repliés en canvas 1×1 et n’alloue leur taille utile qu’à l’ouverture du détail. À la fermeture, elle les remet à 1×1 et retire la source des images de découpe.
- Les crops et bandes temporaires sont redimensionnés à 1×1 dans `finally`. Les sources `ImageBitmap` sont fermées. Les URL objet de lecture et d’export conservent leur révocation existante.
- Il existe donc une répétition réelle de la localisation entre champs, mais elle reste séquentielle. La fusion des champs dans une seule localisation ferait qu’une exception de localisation pourrait bloquer plusieurs champs à la fois ; elle n’a pas été introduite dans cette version afin de préserver l’isolation demandée. Le code de localisation reste inchangé dans ses résultats.
- Aucun `OffscreenCanvas` n’est utilisé dans le chemin audité.

## Corrections de robustesse

### Lecture graphique bornée

Les lectures de bande trophée et de crop de champ vérifient le contexte et les dimensions, recréent un canvas neuf après échec et retentent une seule fois. Chaque surface temporaire est réduite dans un `finally`. Après un second échec, le nom/type de l’exception, l’étape, le rectangle, les dimensions source/canvas et le nombre de tentatives sont conservés dans le rapport. Aucun seuil, format ou dimension de reconnaissance n’est modifié.

### Erreurs isolées et états explicites

Chaque champ est traité dans son propre `try/catch`, puis le traitement continue avec les autres champs et captures. Les rapports distinguent `processed`, `not-localized`, `not-segmented`, `technical-error` et `pending`. Une abstention de reconnaissance reste une décision algorithmique dans les classements ; elle n’est pas comptée comme une exception technique.

Une erreur globale de bibliothèque, de configuration ou de finalisation reste explicite. Elle produit un état de rapport incomplet, conserve les résultats disponibles, tente de recalculer les seuils et active les exports. Les rapports affichent les compteurs de captures et de champs demandés, traités, partiels, non traités, en échec, ainsi que les tentatives et récupérations.

### Reprise ciblée en session

Le bouton « Relancer les champs en échec ou non traités » reprend uniquement les lignes `technical-error`, `not-processed` ou `pending`. Les lignes achevées, leurs classements et les vérités d’évaluation restent en place. La ligne relancée remplace son état/configuration antérieurs ; ses tentatives restent comptabilisées et les diagnostics d’échec devenus obsolètes sont retirés pour éviter les doublons.

La reprise exige le même ensemble de SHA-256 de captures et les mêmes champs, représentations, corpus, stratégies et options structurelles. Le seuil peut changer sans localisation, extraction, comparaison visuelle ou classement morphologique supplémentaires. La reprise n’est conservée que dans la session courante ; fermeture ou rechargement de page perd le rapport et impose une nouvelle campagne.

## Finalisation et exports partiels

Les résultats disponibles reçoivent le recalcul visuel et morphologique aux seuils 0,025, 0,020, 0,015, 0,010, 0,005 et 0,000, même si d’autres champs sont en erreur. La valeur `selectedThreshold` enregistrée correspond aux décisions exportées. Les égalités et abstentions restent régies par les règles existantes.

Les trois exports sont maintenus et versionnés :

1. Diagnostics complets : schéma v2 à l’écriture. Les aperçus RGBA identiques, de mêmes dimensions, sont conservés une seule fois dans `previewAssets`; les champs pointent vers `{ "assetRef": "…" }`. Un aperçu est résolu en lisant `report.previewAssets[preview.assetRef]`; les chaînes d’aperçu du schéma v1 restent lisibles. Les classements, références, erreurs et preuves morphologiques ne sont pas supprimés.
2. Synthèse numérique : schéma v2, avec état du rapport, seuil retenu, compteurs, classements et données permettant le recalcul de décision. Elle n’embarque pas les gros rasters.
3. Diagnostics d’isolation : schéma v2, avec états, erreurs, performances et diagnostics d’attribution. Les rasters RGBA natifs, masques, dimensions, coordonnées et composantes disponibles sont conservés ; un champ en échec avant extraction est listé sans raster inventé.

Taille mesurée sur le diagnostic complet original attaché, sans nouvelle reconnaissance :

| Sérialisation | Octets | Évolution |
| --- | ---: | ---: |
| JSON d’origine | 109 849 368 | référence |
| Schéma v2 compact et aperçus dédupliqués | 44 068 318 | −65 781 050 (−59,88 %) |

Le rapport comptait 143 lignes, 142 configurations avec classements, 712 résultats de glyphes et 686 aperçus uniques après déduplication. Les tailles après optimisation de la synthèse numérique et des diagnostics d’isolation ne sont pas mesurées ici : leur export original (7) n’était pas accessible et aucun nouvel export iPhone n’a été produit. Les nombres ci-dessus mesurent les fichiers JSON, pas la mémoire navigateur.

## Non-régression numérique

Les résultats de référence communiqués pour cette campagne restent 432/432 scores au seuil 0,010, 280/280 trophées au seuil 0,005 et 712/712 au total, sans erreur ni abstention. Ils n’ont pas été recalculés depuis les rasters dans cette mission. Les changements ne touchent pas aux classificateurs et le rejeu complet depuis les captures originales n’a pas été effectué. La synthèse numérique (7), nécessaire à la comparaison croisée demandée, n’a pas été retrouvée. Ces résultats ne sont donc pas présentés comme une nouvelle validation algorithmique.

Les exports complets et d’isolation disponibles ont été audités ; les rapports bruts et captures ne sont pas ajoutés au dépôt. L’intégrité attendue de la bibliothèque reste 88 références (48 scores, 40 trophées), 4 830 354 octets, SHA-256 `c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af`.

## Vérifications automatisées

- Suite Node locale : 153 tests, 141 réussis, 0 échec, 12 parcours WebKit/iPhone ignorés car le moteur WebKit n’est pas installé localement.
- Couverture ajoutée : exceptions `getImageData` transitoires et persistantes, reprise d’un seul champ, refus de reprise si les captures changent, préservation des lignes déjà réussies, seuils et exports partiels, campagne séquentielle de 50 captures de 1400×1900 pixels, surfaces d’aperçu repliées et schéma JSON v2.
- Ces tests de navigateur sont définis pour GitHub Actions. WebKit automatisé vérifie le parcours et les fautes injectées ; il ne reproduit pas les limites mémoire d’un iPhone réel.
- Sur le candidat de code `71b3b828b6719a85df41b61b1387eae66025c9f1`, le workflow GitHub Actions #48368959575 a terminé avec succès : suite Node 153 tests, 141 réussis, 0 échec, 12 tests navigateur ignorés dans ce job; parcours WebKit séparé 11/11 réussis (lien : https://github.com/Keryas777/msf/actions/runs/48368959575). Les deux vérifient le même candidat et le job WebKit réalise le parcours navigateur complet.
- Le test WebKit de charge sur ce candidat a traité 50 captures de 1400×1900 (50 champs) en 8,849 s de campagne, dont 8,823 s de traitement total. La première capture a pris 224 ms et la dernière 172 ms. Il a créé 150 canvases suivis, n’en a laissé aucun actif, en a explicitement libéré les 150; le pic a été de 2 surfaces simultanées et 2 705 000 pixels estimés cumulés. Aucun canvas temporaire n’est resté non suivi. Il s’agit d’un compte de surfaces/pixels, pas d’une mesure de mémoire réelle Safari. Détails et mesures brutes de CI : https://github.com/Keryas777/msf/actions/runs/48368959575.

## Protocole de validation sur iPhone

Utiliser Safari iOS et la page publiée `https://keryas777.github.io/msf/war-results-vision.html`. Si Safari conserve l’ancien HTML en cache, recharger la page une fois ou ouvrir l’URL cache-bustée validée : `https://keryas777.github.io/msf/war-results-vision.html?v=5efced2c1ac72fbc93a50ada1c1653dce8c812e4`. Dans le laboratoire numérique, importer d’abord uniquement la capture JPEG `Screenshot_2026-11-06-20-52-27-15_739a42e8e21224657982c43bc631f015.jpeg` si elle est encore disponible.

1. Dans « A. Champs à analyser », cocher les quatre champs : Score LoSP, Score adverse, Trophées LoSP et Trophées adverses; décocher les autres, puis toucher « Localiser et découper les champs sélectionnés ».
2. Ouvrir « Template Matching V1 — expérimental, sans Tesseract ».
3. Régler « Représentations » : cocher uniquement « Native isolée »; décocher « Normalisée » et « Redressée ».
4. Régler « Corpus de références » : cocher uniquement « Scores uniquement »; décocher « Trophées uniquement » et « Mixte ».
5. Régler « Masques des scores » : cocher uniquement « Masque adaptatif qualitatif — V1.4 expérimental »; décocher « Masque actuel — référence », « Canal vert + Otsu » et « Masque adaptatif ».
6. Cocher « Template Matching + morphologie — V1.5 expérimentale ».
7. Choisir « Pictogramme + groupe du total (expérimental) » pour le localisateur des trophées.
8. Choisir le seuil « 0,010 ». Laisser « Exclure toutes les références de la capture analysée » coché; décocher « Comparer aussi à la bibliothèque complète »; laisser « Diagnostics approfondis d’attribution » coché.
9. Toucher « Comparer le Template Matching ». Pour considérer le traitement technique réussi, vérifier que les quatre champs sont traités, que le panneau de statut ne signale aucun échec technique et que les totaux de captures/champs concordent. Une abstention de reconnaissance reste distincte d’un échec technique.
10. Pour cette capture unique, télécharger les trois exports : diagnostics complets, synthèse numérique et diagnostics d’isolation. Vérifier la capture par empreinte, les quatre champs, le seuil sélectionné, les statuts, les tentatives/récupérations et l’accord entre les décisions exportées. Si un champ est en échec ou non traité, toucher une seule fois « Relancer les champs en échec ou non traités », puis contrôler que les lignes réussies restent uniques et inchangées.

Pour la campagne des 43 captures, réimporter les mêmes captures disponibles et conserver exactement les options des étapes 2 à 8; sélectionner les quatre champs pour chacune. Lancer une seule comparaison, sans activer d’autres stratégies. Suivre les compteurs pendant le traitement. Après la fin, exporter la synthèse numérique et les diagnostics d’isolation; télécharger les diagnostics complets si un échec technique nécessite sa pile ou si l’on doit auditer la déduplication des aperçus. Si le rapport est partiel, contrôler les états par champ, relancer uniquement les champs en échec/non traités, puis réexporter. Ne qualifier la campagne de complète que si les 43 captures et 172 champs attendus ont des statuts finaux; sinon conserver et signaler le bilan partiel. Une fermeture ou un rechargement Safari perd la reprise en session.

## État de livraison

PR #773 (https://github.com/Keryas777/msf/pull/773) est fusionnée. SHA de fusion et de publication du code : `5efced2c1ac72fbc93a50ada1c1653dce8c812e4`; le SHA `main` immédiatement après fusion était identique. Le SHA de code testé avant fusion est `71b3b828b6719a85df41b61b1387eae66025c9f1`; la tête de PR `f8c663dbd65a519e45da10bbc6c998dc5c0b3903` ne différait de ce code que par la correction du rapport.

Après fusion, l’exécution GitHub Actions #48370330017 a réussi : Node 153 tests, 141 réussis, 0 échec, 12 tests WebKit ignorés dans ce job; WebKit 11/11 réussis. Son test de charge a traité 50 captures de 1400×1900 en 14,217 s, dont 14,180 s de traitement, avec 150 canvases suivis et libérés, 0 canvas actif en fin de campagne, 2 surfaces au pic et 2 705 000 pixels estimés. Première capture : 357 ms; dernière : 276 ms. Ces mesures décrivent les tests WebKit, pas la mémoire réelle d’un iPhone.

La page de production a été ouverte dans le navigateur cloud Chrome. Le HTML de l’URL cache-bustée `https://keryas777.github.io/msf/war-results-vision.html?v=5efced2c1ac72fbc93a50ada1c1653dce8c812e4` référence le moteur `6.8-campaign-resource-recovery`, le comparateur `1.0.3-deduplicated-previews` et l’interface `1.8.1-campaign-manifest-v1-5-1`; l’interface du laboratoire s’affiche. L’URL canonique a d’abord présenté l’ancien cache juste après la fusion; après propagation et un rechargement complet, elle a servi les trois versions attendues. La navigation directe vers un fichier JS seul a été interceptée par le navigateur (`ERR_BLOCKED_BY_CLIENT`), sans erreur HTTP de la page. Les références du HTML sont confirmées par le fichier de `main` et les tests; le contenu brut du fichier JS n’a pas été vérifié séparément depuis le navigateur.

Les 9 fichiers de la PR appartiennent au périmètre; `docs/data/iso-reco.json` n’a pas été modifié. Le contrôle distinct Guest LoSP access checks #48368959596 échouait sur son assertion existante dans `tests/scoped-roster-pages.test.mjs:74` concernant `joueur.js?v=7`; aucun des fichiers concernés n’est dans la PR.

Retour arrière : lancer `git revert 5efced2c1ac72fbc93a50ada1c1653dce8c812e4` sur une branche dédiée, puis fusionner le commit de réversion après vérification; cela annule uniquement la livraison V1.5.1.
