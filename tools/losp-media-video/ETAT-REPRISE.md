# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## PR et séparation des chantiers

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809) : ouverte en brouillon, branche `work/losp-video-v0.2-20261230-rebased`; tête de code antérieure à cette mise à jour `acecc1109b85e02c3362f6941fd362677fe2a4ee`.
- PR d’intégration Media [#810](https://github.com/Keryas777/msf/pull/810) : ouverte en brouillon, branche séparée basée sur Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`. Son diff vérifié ne modifie aucun fichier propre à Comics.
- Aucune PR n’a été fusionnée dans `main`.

## État du produit Vidéo dans #809

- Catalogue de contenus distants publiés, affiches personnalisées verticales 2:3, catégories, collections, recherche, favoris, historique, shorts, vidéos longues et « Continuer à regarder ».
- La fiche vidéo s’ouvre avant la lecture. Elle montre l’affiche, le titre, le résumé, la durée, la date, la progression, les favoris et les chapitres uniquement lorsqu’ils existent.
- Sélecteur audio et sélecteur de sous-titres, dont « Désactivés ». Les choix sont envoyés au lecteur et restent modifiables pendant le visionnage.
- Reprise persistante, « Recommencer », progression locale et synchronisation par utilisateur via le Worker.
- HLS/DASH, pistes audio adaptatives et annexes, sous-titres, qualité automatique et qualités manuelles réellement fournies, navigation temporelle, vitesse, plein écran, Picture-in-Picture et apparence des sous-titres.
- Administration protégée séparée de l’expérience joueur. Aucun import de vidéos personnelles ni outil de conversion n’est accessible aux joueurs.
- Administration mobile conçue pour smartphone et tablette; aucune recette authentifiée réelle sur Safari iPhone/iPad n’a encore été réalisée.

## Chaîne média et limites de stockage

- Outils de compression MP4 H.264/AAC et de transcodage HLS multi-audio. La sélection des résolutions est liée à la source, sans agrandissement ni résolution fictive.
- La CI vérifie une source synthétique 1080p avec deux pistes audio et les renditions 1080p/720p/480p.
- La PR d’intégration #810 ajoute un traitement manuel sur runner cloud : Whisper.cpp, Argos, FFmpeg, Piper et Demucs facultatif. Un téléverseur R2 parallèle conserve la publication du record vidéo en dernière étape.
- Le workflow générique est câblé, mais n’a pas encore traité de source média fournie par le propriétaire. Le fournisseur qualifié est actuellement R2 seulement.
- Le plafond applicatif du bucket est 3,9 Go. Cela ne couvre pas plusieurs dizaines de Go de sources annoncés; la fédération multistockage reste sous la responsabilité de LoSP Media.

## CI observée

Sur la tête #809 `acecc1109b85e02c3362f6941fd362677fe2a4ee` :

- LoSP Video tooling #52885943099 : succès.
- LoSP Media checks #52885943081, guest access #52885943158 et publications #52885943091 : succès.
- Validate unified season history PR #52885943080 : quatre assertions échouent sur « Invalid or duplicate season rank » dans `tests/season-history.test.mjs`, fichier hors du diff Vidéo.

Le commit d’état précédent `a3c864c697e4781b9761ab8e71645c71b3836339` conserve le même résultat : Video tooling #52896697752 réussi, Media #52896697705 et guest #52896697664 réussis; le contrôle des saisons #52896697645 garde les quatre assertions hors périmètre.

## Prévisualisation privée

- https://losp-media-preview.deliriousfan7.workers.dev/
- Worker version 31 `8751ff36-85ad-42f4-b3e8-2bbd968d948d`, active à 100 % via le déploiement `50991cfc-2f6a-4f3f-902c-f77fae76ca3a`.
- Cloudflare Access OTP est limité au propriétaire sur le domaine exact; session de 4 h. Le bucket R2 demeure privé.
- Le panneau d’administration permet d’ouvrir le workflow de traitement de #810.

## Démonstration légale Sintel et reprise

- Sintel sous CC BY 3.0 est préparé comme démonstration longue : affiche officielle, sous-titres EN/FR, audio anglais original et piste française Piper distincte sur l’accompagnement officiel musique/effets; transcription Whisper et traduction Argos exécutées sur runner cloud.
- Source 1920×818 : variantes attendues 818p natif, 720p et 480p; aucun faux 1080p ni agrandissement.
- Les anciens runs #52893491654 et #52894993742 ont été annulés après avoir révélé le coût en temps d’un téléversement Wrangler séquentiel. Le runner parallèle est testé sur CI et utilisé par le nouveau run.
- Le nouveau run #52898982693 était en cours lors de la dernière vérification. Les objets partiels sont privés; aucun record vidéo Sintel n’est encore validé.
- Le dernier relevé R2 comptait 877 objets / 742 539 425 octets au total, dont 862 objets des exécutions partielles; 120 anciennes fiches segment sont encore sous `catalog/`. Elles doivent être supprimées en lot après publication seulement, et uniquement après vérification de leur copie sous `stream-assets/`.
- L’état détaillé du pipeline, des commits et des actions à reprendre est dans le même fichier sur la branche d’intégration #810. Ne pas lancer un second traitement tant que #52898982693 tourne.

## Prochaines actions

1. Vérifier la fin de #52898982693, son record vidéo, affiche, pistes audio, sous-titres, résolutions et volume.
2. Confirmer les copies HLS sous `stream-assets/`, puis supprimer les anciennes fiches segment de Sintel sous `catalog/` en lot.
3. Vérifier le succès des contrôles Vidéo/Media sur les dernières têtes des deux PR.
4. Mettre à jour l’état dans #809 et #810 avec les résultats R2 réels.
5. Présenter le lien privé au propriétaire pour recette authentifiée Safari iPhone/iPad; cette validation manuelle reste ouverte.

## État de reprise — 31 décembre 2026

### Commits et contrôles

- Branche `work/losp-video-v0.2-20261230-rebased`, tête code documentée : `3781ff249ab86346df9cb6033781a735c3b097a1`. PR #809 et #810 restent ouvertes en brouillon, sans fusion.
- Correction audio commune : les libellés techniques génériques HLS comme `audio_0`/ `audio_1` retombent sur le nom de langue; le choix par défaut ne double plus la même piste dans le sélecteur. Les pistes alternatives restent disponibles.
- Sur la tête #810, les contrôles Video tooling `52904467021`, LoSP Media `52904467072`, guest access `52904466988` et publications `52904467172` ont réussi; le smoke R2 automatisé a été sauté. Sur #809, Video tooling `52904430227`, guest `52904430233`, Media `52904430377` et publications `52904430234` ont réussi. Le contrôle général des saisons garde quatre assertions en échec hors diff, dans `tests/season-history.test.mjs`.
- Le script de démonstration signale désormais une affiche verticale à proportions d’origine. `.github/workflows/publish-sintel-demo.yml` a été remis en déclenchement manuel après la recette pour éviter tout retraitement automatique.

### Pipeline cloud et démonstration distante

- Run GitHub Actions `52898982693` terminé avec succès sur runner hébergé `ubuntu-latest`; aucun ordinateur du propriétaire n’a servi au traitement. Whisper.cpp, Argos, Piper et FFmpeg ont tous été exécutés. La piste audio française Piper est synthétique et non officielle; elle est produite à partir des sous-titres français sur la piste officielle musique/effets sans dialogues.
- Sintel CC BY 3.0 est enregistré dans R2 avec accès catalogue `admins`. Son record indique 888 secondes; l’affiche JPEG officielle fait 457 811 octets; les sous-titres WebVTT EN/FR font respectivement 1 295 et 1 396 octets.
- Le master HLS réel contient deux pistes audio séparées `eng` et `fra`, plus trois renditions de source 1920×818 : 818p, 720p et 480p. Aucun 1080p fictif n’est produit pour cette source. Le record référence 745 objets `stream-assets/`, tous présents, avec 745 objets média correspondants.
- La transcription Whisper et la traduction Argos ont été générées pour qualification dans le runner; les sous-titres associés à la démo publiée restent les sous-titres officiels EN/FR. Le workflow admin générique conserve ses sorties de traitement dans les brouillons R2.
- Préflight R2 : environ 742 MB déjà présents + 736,9 MB pour le package Sintel, sous le plafond applicatif de 3,9 GB. Après publication, 113 anciennes fiches segment `catalog/{id}.json` redondantes ont été supprimées en lot, seulement après confirmation de leurs copies `stream-assets/` et objets média. Le record Sintel, l’affiche, les sous-titres, les vidéos de démonstration existantes et le record Pepper&Carrot sont préservés. Vérification finale : 11 fiches catalogue restantes, 745 fiches stream-assets, aucune fiche segment redondante.
- Le traitement de démonstration est désormais manuel; ne pas relancer le run réussi.

### Prévisualisation et recette mobile

- URL privée : https://losp-media-preview.deliriousfan7.workers.dev/
- Worker version 33 `1cb00e59-9f4c-4105-9638-850d8266f69a`, active à 100 % via `e6860c0d-136b-46c6-81a6-45e21b9042d2`. La vérification Access après déploiement confirme le domaine exact, l’accès OTP propriétaire et une session de 4 h; R2 reste privé.
- Le contrôle réel authentifié sur Safari iPhone/iPad reste à faire; ne pas annoncer de test physique.
