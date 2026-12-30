# État de reprise — LoSP Comics

Dernière mise à jour : 30 décembre 2026

## Branche et intégration

- PR dédiée : https://github.com/Keryas777/msf/pull/807
- Branche : `work/losp-comics-v1-20261230`
- Head noté ici : `0e49731ef3812e117d98672cd9efde6bb55bf79d`
- Base Media (#806) : `5bba7af038e30a26480e3d6957a3331cec28ab24`
- Le diff de #807 reste limité au dossier `docs/losp-media/comics/`. Aucun fichier de LoSP Video n’est modifié.

## Acquis préservés

- L’interface joueur consulte exclusivement le catalogue distant publié. Import, conversion, compression et gestion restent dans le studio d’administration.
- Import admin des CBZ/ZIP, CBR, CB7/7z, PDF et EPUB; préparation des archives vers un CBZ unique; fichiers sources locaux inchangés.
- Profils d’optimisation existants : original, haute qualité, équilibré et économie. Le réencodage n’est retenu que lorsqu’il réduit la taille.
- Lecteur distant par pages, progression, favoris, marque-pages, séries et numéros; état utilisateur isolé par identité par l’API du Worker Media.
- Extrait de démonstration Pepper&Carrot sous CC BY 4.0 et attribution conservés.

## Stabilisation enregistrée

- `a458108` — charge les deux pages d’une double page en parallèle, crée les pages PDF distantes même sans index CBZ, et n’ajoute au cache que les pages encore proches de la lecture.
- `57ef4c2` — invalide les chargements continus retirés de la vue et limite les pages continues actives et leurs URL Blob à cinq autour de la page courante.
- `91ae639` — reprend la synchronisation quand l’application repasse en ligne ou au premier plan et fusionne les changements locaux hors ligne avec l’état distant.
- `0e49731` — restaure aussi les marque-pages distants lorsqu’un numéro n’a pas encore de progression.

## Vérifications

- Sur le head antérieur `90beb931bae834ebdd27b3bf31f5659d39e97d39`, les workflows « LoSP Media checks » et « Guest LoSP access checks » ont réussi.
- Sur le head source `0e49731ef3812e117d98672cd9efde6bb55bf79d`, les workflows « LoSP Media checks » (run 310) et « Guest LoSP access checks » (run 1074) étaient en cours au moment de cette note. Vérifier leurs résultats dans l’onglet Checks de la PR #807.
- Les tests sur appareils physiques iPhone/iPad restent à effectuer.

## Prévisualisation et prochaine reprise

- La prévisualisation commune reste sous la responsabilité principale de LoSP Media.
- La dernière version Cloudflare observée avant ces commits servait 100 % du Worker `losp-media-preview` (déploiement `7dc907b8-c13b-44b8-b61f-435c5077d8a6`, version `3d496c1d-4692-4097-b9d7-8b628eb107b6`, horodatage Cloudflare 30 décembre 2026 à 15:23 UTC). Elle précède le head Comics relevé à 16:10 UTC.
- Les commits de cette reprise n’ont rien déployé. LoSP Media doit coordonner la prochaine publication du bundle commun en conservant les bindings et Cloudflare Access existants.
- La lecture EPUB actuelle utilise epub.js et télécharge temporairement le fichier EPUB complet en mémoire; les CBZ et PDF sont rendus page par page. Toute amélioration EPUB doit préserver les publications EPUB textuelles/reflowables et rester compatible avec l’accès protégé du Worker.
- Étapes suivantes : vérifier la CI du head source; transmettre à LoSP Media le head Comics stabilisé pour le déploiement commun; effectuer la recette mobile sur iPhone/iPad, notamment défilement continu, doubles pages, PDF volumineux et reprise entre appareils; mesurer les quatre profils sur quelques comics sous licences compatibles.
