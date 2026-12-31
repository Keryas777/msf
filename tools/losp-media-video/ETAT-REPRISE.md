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

## Point de reprise ajouté le 31 décembre 2026

- Correction ciblée dans `docs/losp-media/videos/videos.js` : une piste HLS marquée `DEFAULT=YES`, ou la piste principale native/Shaka, ne s’affiche plus une deuxième fois en plus du choix « Audio d’origine ». Les pistes alternatives restent sélectionnables. Commit de branche : 52a1be6cd9929bae32b2826bf8b030cfb24578ff.
- Les contrôles Video tooling, LoSP Media, guest access et publications sont verts sur les nouvelles têtes. Le contrôle général des saisons garde quatre assertions en échec, dans `tests/season-history.test.mjs`, hors du diff Vidéo/Media. Le smoke R2 du workflow Video a été sauté; la publication Sintel séparée reste le vrai essai distant en cours.
- PR #810 a téléversé la version Worker 32 `e7fbc218-c229-48f4-84c9-cd2aa58bd9a1`; déploiement privé actif à 100 % `ee816761-5bd2-4c24-965e-e1e7ef07981e`. Cloudflare Access a été relu après déploiement : domaine exact, politique propriétaire uniquement, OTP, session 4 h. Le bucket est privé.
- Le run Sintel #52898982693 reste en cours dans son étape de traitement/transcription/traduction/doublage/transcodage/publication. Dernier relevé : pas de record vidéo Sintel publié; R2 listait 877 objets / 742 539 425 octets. Laisser ce run terminer et valider sa publication avant tout nettoyage.
- Aucune recette physique authentifiée dans Safari iPhone ou iPad n’a été exécutée.

Prochaines actions immédiates : attendre #52898982693 sans le relancer; vérifier en R2 le record, la durée mesurée, le poster, l’anglais original, le doublage français distinct, les sous-titres EN/FR et les renditions HLS; confirmer les fiches `stream-assets/` avant suppression des anciennes fiches segment `catalog/`; repasser le workflow Sintel en manuel; actualiser ces états et les descriptions de PR.
