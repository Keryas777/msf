# État de reprise — LoSP Comics

Dernière mise à jour : 30 décembre 2026

## Branche et intégration

- PR dédiée : https://github.com/Keryas777/msf/pull/807
- Branche : `work/losp-comics-v1-20261230`
- Dernier head de code et tests vérifié avant cette actualisation : `a436785e5463f3db24738c231eb054225a538cf2`
- Base Media (#806) : `5bba7af038e30a26480e3d6957a3331cec28ab24`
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

## Vérifications

- « LoSP Media checks » run 326 a réussi sur `a436785e5463f3db24738c231eb054225a538cf2`: 23 tests Node passent, dont les cinq scénarios Reader cache/coalescence, navigation rapide, PDF, chargement continu obsolète et basculement de mode. Les vérifications syntaxiques/configuration passent aussi.
- « Guest LoSP access checks » run 1090 a réussi sur le même head.
- Le run 386 « Validate unified season history PR » échoue séparément sur quatre tests de `tests/season-history.test.mjs` (`Invalid or duplicate season rank`). Aucun fichier de cette zone n’est modifié par Comics; le contrôle avait déjà été signalé comme anomalie hors périmètre.
- Le premier run du test lecteur avait révélé un objet URL manquant dans le harnais; le harnais a été corrigé, puis le run 326 a passé les cinq scénarios.
- Les tests sur appareils physiques iPhone/iPad restent à effectuer.

## Prévisualisation et prochaine reprise

- La prévisualisation commune reste sous la responsabilité principale de LoSP Media.
- La dernière version Cloudflare observée avant ces commits servait 100 % du Worker `losp-media-preview` (déploiement `7dc907b8-c13b-44b8-b61f-435c5077d8a6`, version `3d496c1d-4692-4097-b9d7-8b628eb107b6`, horodatage Cloudflare 30 décembre 2026 à 15:23 UTC). Elle précède le head source Comics.
- Les commits de cette reprise n’ont rien déployé. LoSP Media a été sollicité pour piloter la prochaine publication du bundle commun en conservant les bindings et Cloudflare Access existants.
- La lecture EPUB actuelle utilise epub.js et télécharge temporairement le fichier EPUB complet en mémoire; les CBZ et PDF sont rendus page par page. Toute amélioration EPUB doit préserver les publications EPUB textuelles/reflowables et rester compatible avec l’accès protégé du Worker.
- Étapes suivantes : vérifier les contrôles du commit documentaire, faire la recette mobile sur iPhone/iPad (défilement continu, doubles pages, PDF volumineux, reprise entre appareils), puis comparer visuellement les profils sur des comics sous licences compatibles. Le déploiement privé commun doit être piloté par LoSP Media.
