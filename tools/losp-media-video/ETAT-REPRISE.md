# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## PR et branches

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809) : ouverte en brouillon, branche `work/losp-video-v0.2-20261230-rebased`.
- PR d’intégration Media [#810](https://github.com/Keryas777/msf/pull/810) : ouverte en brouillon. Tête de code observée avant cette mise à jour : `adfb46c10f87dc5448256aacfa3b510ee6463fb4`, branche `work/losp-media-integration-20261230`, basée sur la tête Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`.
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

## CI observée

Sur la tête de code #810 `adfb46c10f87dc5448256aacfa3b510ee6463fb4` :

- LoSP Video tooling #52898987679 : succès, avec les tests du téléverseur parallèle et le test réel compression/HLS.
- LoSP Media checks #52898987691, guest access #52898987621 et publications #52898987713 : succès.
- Validate unified season history PR #52898987797 : quatre assertions échouent sur « Invalid or duplicate season rank » dans `tests/season-history.test.mjs`, fichier hors du diff Vidéo.

## Prévisualisation privée

- URL : https://losp-media-preview.deliriousfan7.workers.dev/
- Worker version 31 `8751ff36-85ad-42f4-b3e8-2bbd968d948d`, active à 100 % via le déploiement `50991cfc-2f6a-4f3f-902c-f77fae76ca3a`.
- Cloudflare Access OTP reste limité au propriétaire sur le domaine exact, avec session de 4 h. Le bucket R2 reste privé.
- Le vrai parcours authentifié sur Safari iPhone/iPad n’a pas été exécuté dans cette session. Ne pas annoncer une recette physique comme réussie.

## Démonstration légale Sintel — traitement actuel

- Le film Blender Sintel est sous licence CC BY 3.0. Le pipeline télécharge et vérifie la source officielle, extrait les sous-titres EN/FR, transcrit l’anglais avec Whisper, traduit avec Argos, génère une piste française Piper distincte sur l’accompagnement officiel musique/effets et produit HLS avec FFmpeg.
- La source réelle fait 1920×818. Les variantes sont 818p natif, 720p et 480p; aucun faux 1080p ni agrandissement. La démonstration a deux pistes audio et les sous-titres EN/FR.
- Les anciens runs #52893491654 et #52894993742 ont été annulés après avoir montré que l’envoi séquentiel des centaines d’objets R2 prenait trop longtemps. Ils ont laissé des objets partiels privés, sans record vidéo publié.
- Dernier relevé R2 : 877 objets, 742 539 425 octets au total; 862 objets créés pendant les runs partiels, dont 120 anciennes fiches segment sous `catalog/`. Le record Sintel n’était pas publié. Ces fichiers restent sous le plafond applicatif de 3,9 Go.
- Le run optimisé #52898982693 est en cours depuis le commit `adfb46c10f87dc5448256aacfa3b510ee6463fb4`. Il remplace les assets déterministes et enverra son record vidéo en dernier. Après succès, supprimer en lot uniquement les anciennes fiches segment `catalog/{id}.json` dont les copies `stream-assets/{id}.json` sont confirmées. Ne supprimer aucun média ni record source.
- Le workflow de démonstration est limité aux changements ciblés et utilise `cancel-in-progress: true`; ne pas modifier ses scripts pendant ce traitement sans intention de le redémarrer.

## Prochaines actions

1. Vérifier la fin de #52898982693 et le record Sintel dans R2; ne pas relancer un second traitement.
2. Contrôler le record privé, le poster, la durée, deux pistes audio, sous-titres EN/FR, trois variantes réellement disponibles, et le volume stocké.
3. Vérifier les copies dans `stream-assets/`, puis supprimer en lot les anciennes fiches segment Sintel sous `catalog/`.
4. Remettre le pipeline Sintel en déclenchement manuel une fois la publication vérifiée; garder le traitement générique manuel.
5. Actualiser le présent état après la recette, puis présenter le lien privé au propriétaire pour vérification authentifiée sur Safari iPhone/iPad.

## État de reprise — 31 décembre 2026

### Commits et contrôles

- Branche `work/losp-media-integration-20261230`, tête code documentée : `f4361968cce294948489f5c09436c953b5405921`. PR #809 et #810 restent ouvertes en brouillon, sans fusion.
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
