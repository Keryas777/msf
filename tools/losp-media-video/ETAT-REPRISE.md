# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## PR et branches

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809) : ouverte en brouillon, branche `work/losp-video-v0.2-20261230-rebased`.
- PR d’intégration Media [#810](https://github.com/Keryas777/msf/pull/810) : ouverte en brouillon. dernier commit produit testé `1b2fddb2ec80ba7ec69e32e293048473dca1bec0`; les commits suivants ne modifient que ce fichier d’état, branche `work/losp-media-integration-20261230`, basée sur la tête Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`.
- Le diff #810 compte 36 fichiers et ne modifie aucun fichier propre à Comics. Les acquis de #807 restent dans sa branche et dans la base de l’intégration.
- Aucune de ces PR n’est fusionnée dans `main`.

## Fonctionnalités joueur présentes

- Catalogue de contenus distants publiés, affiches personnalisées verticales 2:3, catégories, collections, recherche, favoris, historique, shorts, vidéos longues et « Continuer à regarder ».
- La fiche s’ouvre avant la lecture : affiche, titre, résumé, durée, date, progression, favoris, sélecteurs audio et sous-titres, option de désactivation et chapitres lorsqu’ils existent.
- Les choix audio et sous-titres sont transmis au lecteur puis restent modifiables. La reprise et le redémarrage persistent localement et se synchronisent par utilisateur via le Worker.
- HLS/DASH, pistes audio adaptatives et annexes, sélection automatique ou manuelle des variantes réellement disponibles, navigation temporelle, vitesse, plein écran, Picture-in-Picture et apparence des sous-titres.
- Navigation Vidéo indépendante : retour en haut à gauche et accueil principal en haut à droite, sans barre de navigation inter-modules.
- Aucun import ni outil de conversion destiné aux joueurs.

## Administration et traitements cloud

- Administration protégée pour l’import distant, les affiches et leur aperçu, les métadonnées, les pistes audio, les sous-titres, les chapitres facultatifs et la publication.
- Le Worker conserve les métadonnées HLS dans `stream-assets/`, hors des pages du catalogue joueur; il lit encore les anciennes fiches segment dans `catalog/` afin d’assurer la compatibilité.
- Le workflow manuel `.github/workflows/process-private-video.yml` traite un brouillon administrateur depuis R2 sur un runner GitHub, avec Whisper.cpp, Argos, FFmpeg et Piper; Demucs est facultatif. Les sorties restent en brouillon privé et aucun média n’est archivé dans GitHub.
- Le workflow générique est câblé et sa syntaxe est testée, mais aucun média source fourni par le propriétaire n’a encore été traité par ce workflow. Il accepte actuellement les sources privées hébergées dans le fournisseur R2 qualifié.
- Un téléverseur R2 Python sans dépendance envoie les segments avec huit requêtes concurrentes, reprend les erreurs temporaires et publie le record vidéo en dernier. Les fiches de segments Sintel sont désormais préparées sous `stream-assets/`.
- La limite applicative du bucket reste 3,9 Go. Cela protège le compte dans le stockage R2 gratuit actuel, mais ne couvre pas plusieurs dizaines de Go de la vidéothèque réelle; la fédération multistockage relève du chantier LoSP Media.

## CI sur les dernières têtes de code (avant les commits documentaires)

- PR #809, commit `5e5bdc5bdc584177a82d081a0f9f02123b078b1a` : Video tooling #52905042621, LoSP Media #52905042582, guest access #52905042581 et publications #52905042507 réussis.
- PR #810, commit `1b2fddb2ec80ba7ec69e32e293048473dca1bec0` : Video tooling #52905040764, LoSP Media #52905040796, guest access #52905040761 et publications #52905040788 réussis. Le smoke R2 automatisé a été sauté; les objets R2 de Sintel ont été vérifiés directement.
- Les contrôles généraux de saison #52905042460 (#809) et #52905040729 (#810) échouent sur quatre assertions `Invalid or duplicate season rank` dans `tests/season-history.test.mjs`, hors des diffs Vidéo/Media.

## Prévisualisation privée

- https://losp-media-preview.deliriousfan7.workers.dev/
- Worker version 33 `1cb00e59-9f4c-4105-9638-850d8266f69a`, active à 100 % via `e6860c0d-136b-46c6-81a6-45e21b9042d2`.
- Cloudflare Access reste limité au propriétaire par OTP sur le domaine exact, session de 4 h; R2 reste privé.
- Le test réel authentifié sur Safari iPhone/iPad reste à faire.

## Démonstration légale Sintel — état vérifié

- Run GitHub Actions `52898982693` terminé avec succès sur runner hébergé `ubuntu-latest`; aucun ordinateur du propriétaire n’a servi au traitement. Le workflow manuel générique traite des brouillons R2 avec Whisper.cpp, Argos, FFmpeg et Piper; Demucs reste facultatif.
- Le catalogue privé admin contient Sintel CC BY 3.0, durée `888 s`, affiche JPEG officielle (`457 811` octets), sous-titres VTT officiels anglais/français et pistes audio HLS distinctes anglais original/français synthétique Piper, généré sur l’accompagnement officiel musique/effets sans dialogues.
- Le master utilise trois variantes réellement disponibles pour la source `1920×818` : `818p`, `720p`, `480p`. Aucun faux 1080p ni agrandissement. Les 745 objets HLS référencés sous `stream-assets/` et leurs médias sont présents.
- Whisper/Argos ont produit des résultats pour qualification cloud; les sous-titres publiés restent les VTT officiels EN/FR. Le workflow admin conserve ses nouvelles sorties en brouillon R2 avant publication.
- Le paquet de démo de 736,9 MB est resté sous le plafond applicatif de 3,9 GB. Après vérification des copies HLS, 113 anciennes fiches segment redondantes ont été supprimées; les autres démos et Pepper&Carrot sont préservés.
- Dernier relevé Cloudflare R2 du compte : 344 662 objets Standard publiés, 5 294 795 767 octets de payload et 20 792 084 octets de métadonnées. Le compteur est agrégé au compte et peut avoir du retard.
- Le workflow de publication Sintel est revenu en déclenchement manuel; ne pas relancer le run réussi.

## Prochaines actions

1. Réaliser la recette authentifiée sur Safari iPhone/iPad : fiche, pistes audio EN/FR, sous-titres ON/OFF, reprise après fermeture, recommencer, seek, qualité, plein écran et PiP.
2. Corriger uniquement les anomalies réellement observées sur mobile.
3. Revoir l’intégration avec LoSP Media, conserver les fichiers propres à Comics et garder les PR en brouillon jusqu’à validation de l’assemblage.
4. Si une source privée représentative devient disponible dans le catalogue administrateur, valider le workflow générique de traitement sur cette source; le run Sintel public-domain/CC déjà réussi reste la preuve cloud actuellement disponible.

## État de reprise — 31 décembre 2026, vérification finale

### Références et contrôles

- PR #809 : branche `work/losp-video-v0.2-20261230-rebased`, dernier commit produit testé `5e5bdc5bdc584177a82d081a0f9f02123b078b1a`; PR #810 : branche `work/losp-media-integration-20261230`, dernier commit produit testé `1b2fddb2ec80ba7ec69e32e293048473dca1bec0`. Les commits suivants ne modifient que ce fichier d’état; les deux PR restent ouvertes en brouillon, sans fusion.
- Le sélecteur n’affiche plus deux fois la piste audio par défaut; les noms HLS génériques retombent sur la langue détectée.
- Les contrôles Vidéo/Media/guest/publications sont verts sur les deux têtes. Les quatre échecs du validateur de saisons restent hors périmètre, dans `tests/season-history.test.mjs`; le smoke R2 automatisé de #810 est sauté.
- Le workflow Sintel reste manuel après le run réussi.

### Démonstration et traitements

- Sintel CC BY 3.0 est bien publié en R2 pour l’accès privé admin : 14 min 48 s, affiche officielle, pistes HLS EN/FR distinctes et sous-titres VTT officiels EN/FR.
- Variantes source-aware : 818p natif, 720p et 480p pour la source 1920×818. Les 745 objets HLS ont tous leur fiche et leur média présents.
- Whisper.cpp et Argos ont été exécutés dans le runner GitHub; leurs sous-titres générés étaient des sorties de qualification, pas ceux publiés. Piper fournit la piste audio française synthétique sur le stem officiel musique/effets sans dialogues.
- Les métriques R2 sont globales au compte : 344 662 objets Standard publiés, 5 294 795 767 octets payload et 20 792 084 octets metadata; Cloudflare indique que ces métriques peuvent être en retard. Aucun abonnement ni changement de forfait n’a été effectué.

### Prévisualisation et prochaine recette

- https://losp-media-preview.deliriousfan7.workers.dev/
- Worker version 33 `1cb00e59-9f4c-4105-9638-850d8266f69a`, active à 100 % via `e6860c0d-136b-46c6-81a6-45e21b9042d2`. Access OTP propriétaire, domaine exact, session de 4 h; R2 privé.
- Recette authentifiée sur Safari iPhone/iPad non exécutée. À vérifier : choix EN/FR audio et sous-titres depuis la fiche puis dans le lecteur, navigation temporelle, fermeture/réouverture et reprise/recommencer, plein écran et PiP.
- Après recette physique, corriger seulement les problèmes observés, puis poursuivre la revue d’intégration de #810 avec LoSP Media en conservant la base Comics intacte.
