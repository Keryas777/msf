# État de reprise — LoSP Comics

Dernière mise à jour : 31 décembre 2026

## Branche et intégration

- PR dédiée : https://github.com/Keryas777/msf/pull/807
- Branche : `work/losp-comics-v1-20261230`
- Dernier head Comics : `be1cc0e10dc0a28612aa122f946c0804bb59d176` (état de reprise; dernier code lecteur `46c48b4d9cdf46b4bacf6d477c80b83550cc6002`)
- Base Media (#806) : `6571061748197b0c7a367ecbec83b34193f03e0f` (métadonnées comics partagées)
- Les fichiers applicatifs et la documentation propres à Comics restent dans `docs/losp-media/comics/`; le test de régression du lecteur est dans `tests/losp-media-comics-reader.test.mjs`. Aucun fichier de LoSP Video n’est modifié.

## Acquis préservés

- L’interface joueur consulte exclusivement le catalogue distant publié. Import, conversion, compression et gestion restent dans le studio d’administration.
- Import admin des CBZ/ZIP, CBR, CB7/7z, PDF et EPUB; préparation des archives vers un CBZ unique; fichiers sources locaux inchangés.
- Profils original, haute qualité, équilibré et économie. Le navigateur compare JPEG et WebP; une sortie réencodée n’est gardée que si elle est plus légère que la page source. Sinon l’original, sa résolution et ses octets sont conservés. Le studio affiche les tailles source et sortie mesurées.
- Lecteur distant par pages, progression, favoris, marque-pages, séries et numéros; état utilisateur isolé par identité par l’API du Worker Media.
- Extrait de démonstration Pepper&Carrot sous CC BY 4.0 et attribution conservés.

## Stabilisation enregistrée

- `a458108` — charge les deux pages d’une double page en parallèle, crée les pages PDF distantes même sans index CBZ, et n’ajoute au cache que les pages encore proches de la lecture.
- `91ae639` — reprend la synchronisation quand l’application repasse en ligne ou au premier plan et fusionne les changements locaux hors ligne avec l’état distant.
- `57ef4c2` — invalide les chargements continus retirés de la vue et limite les pages continues actives et leurs URL Blob à cinq autour de la page courante.
- `0e49731` — restaure aussi les marque-pages distants lorsqu’un numéro n’a pas encore de progression.
- `75f779f` — premier état de reprise.
- `547e31b` et `cdcb347` — ajoutent la suite de régression et corrigent son harnais de simulation.
- `315144e` — ignore les callbacks d’observation d’un ancien mode après un basculement.
- `ae43b98` — évite les écritures distantes sans changement et conserve les interactions réalisées pendant une reprise de synchronisation.
- `df03bf6` — conserve les pages source lorsqu’un réencodage est plus lourd.
- `efc6ee2` — affiche les tailles réelles source/sortie après l’import.
- `3b75d5c` et `7862d6d` — compare WebP/JPEG et documente le garde-fou de taille.
- `a436785` — ajoute le contrôle du changement de mode de lecture et des anciens observateurs.

## Réorientation bibliothèque (30 décembre 2026)

- `5e59de9` — retire l’introduction promotionnelle, les couvertures décoratives et le menu inter-modules. L’en-tête reprend le retour et l’accueil principal de la WebApp; le lien admin reste conditionné par la réponse de l’API protégée.
- `65554e4` — adopte un fond nuit bleu neutre, des accents bleu/rouge, des rayons horizontaux denses sur mobile et des vignettes 2:3 avec `object-fit: contain` pour garder toute la couverture.
- `8987235` — ajoute le rayon Favoris, le filtre Univers et les regroupements par série, collection ou univers. Nouveautés et reprise affichent uniquement les entrées publiées du catalogue distant.
- Aucun changement au lecteur, au Worker Media, aux pages admin ni aux fichiers LoSP Video dans cette vague.

## Vérifications

- « LoSP Media checks » run 328 a réussi sur `89872353ab690686ac670eb108cb6521aac3b16f`: 23/23 tests Node, dont les cinq scénarios Reader de cache/coalescence, navigation rapide, PDF, page continue obsolète et changement de mode. La vérification syntaxique de `comics.js` passe aussi.
- « Guest LoSP access checks » run 1092 a réussi sur le même head.
- « Validate unified season history PR » run 388 échoue sur quatre assertions hors du périmètre Comics : deux dans `tests/alliance-history-charts.test.mjs` (version d’asset attendue et bandes de ligue) et deux dans `tests/season-history.test.mjs` (`Invalid or duplicate season rank`). Le contrôle du head de base Media `5bba7af` (run 371) présente les mêmes quatre échecs. Aucun fichier concerné n’est modifié dans la PR #807.
- Le premier run du test lecteur avait révélé un objet URL manquant dans le harnais; le harnais a été corrigé, puis le run 326 a passé les cinq scénarios.
- Les tests sur appareils physiques iPhone/iPad restent à effectuer.

## Prévisualisation et prochaine reprise

- La prévisualisation commune reste sous la responsabilité principale de LoSP Media.
- La dernière version Cloudflare observée avant ces commits servait 100 % du Worker `losp-media-preview` (déploiement `7dc907b8-c13b-44b8-b61f-435c5077d8a6`, version `3d496c1d-4692-4097-b9d7-8b628eb107b6`, horodatage Cloudflare 30 décembre 2026 à 15:23 UTC). Elle précède le head source Comics.
- Les commits de cette reprise n’ont rien déployé. LoSP Media a été sollicité dans le commentaire #806 (commentaire 8227783567) pour piloter la mise à jour du bundle commun depuis le head `8987235`, après les contrôles, en conservant les bindings et Cloudflare Access existants. La prévisualisation n’a pas été redéployée par Comics.
- La lecture EPUB actuelle utilise epub.js et télécharge temporairement le fichier EPUB complet en mémoire; les CBZ et PDF sont rendus page par page. Toute amélioration EPUB doit préserver les publications EPUB textuelles/reflowables et rester compatible avec l’accès protégé du Worker.
- Étapes suivantes : faire la recette mobile sur iPhone/iPad (défilement continu, doubles pages, PDF volumineux, reprise entre appareils), puis comparer visuellement les profils sur des comics sous licences compatibles. Le déploiement privé commun doit être piloté par LoSP Media.


## Avancée du 31 décembre 2026

- Le joueur ouvre maintenant une fiche par comic avant la lecture. Elle affiche la couverture sans recadrage, le résumé et les métadonnées renseignées; les rangées vides sont omises. Le bouton devient Lire, Reprendre ou Relire.
- Les cartes sont désormais centrées sur les couvertures réelles, avec titres limités à deux lignes et moins de métadonnées. Le lien d’accueil principal et le retour de secours pointent vers la WebApp.
- Le lecteur est immersif par défaut. Toucher central ou appui long affiche les commandes; glissement horizontal, pincement, double toucher et déplacement zoomé ont des chemins séparés. Les réglages secondaires sont dans un panneau compact. Le cache de pages reste plafonné à cinq.
- Le studio admin permet de modifier les illustrateurs et le nombre de pages; l’import peut aussi reprendre ces valeurs. Le Worker partagé expose ces deux champs uniquement sur les comics et protège leur modification par la permission admin.
- Commits Media : `6ca23147134987c48b3ab2b8d892f04f2bf7d060` (test de contrat) et `6571061748197b0c7a367ecbec83b34193f03e0f` (Worker).
- Checks du head Comics `46c48b4d9cdf46b4bacf6d477c80b83550cc6002` : « LoSP Media checks » run 381 réussi; « Guest LoSP access checks » run 1130 réussi. Le run global 420 échoue encore sur quatre tests d’historique de saisons hors du périmètre Comics (graphique de calendrier, bandes de ligue et deux rangs invalides/dupliqués), comme les runs de base déjà consignés. Le run 421, relancé après la mise à jour de l’état, garde le même résultat.
- Le dépôt décrit le Pepper&Carrot distant comme un extrait d’une page. Cela explique le compte, mais pas le fond presque noir observé. Les octets R2 ne figurent pas dans Git; l’objet et la chaîne réelle d’extraction/rendu ne sont donc pas certifiés. Une couche SVG texte seule ou une image relative absente reste une hypothèse. La page officielle propose six exports français assemblés et une couverture sous CC BY 4.0; Media a été sollicité pour contrôler l’objet par le parcours admin protégé, le remplacer et vérifier l’aperçu.
- Prévisualisation commune : aucun déploiement Comics. Les commentaires de coordination #806 sont les `8239100988` et `8239185746`; Media doit rafraîchir l’aperçu commun après la validation de ses contrôles et la vérification du média de démo.
- Recette physique iPhone/iPad encore à réaliser; les tests automatiques ne remplacent pas cette vérification tactile réelle.