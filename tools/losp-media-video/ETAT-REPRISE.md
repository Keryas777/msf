# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## PR et séparation des chantiers

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809) : ouverte en brouillon, branche `work/losp-video-v0.2-20261230-rebased`, tête vérifiée `acecc1109b85e02c3362f6941fd362677fe2a4ee`.
- PR d’intégration Media [#810](https://github.com/Keryas777/msf/pull/810) : ouverte en brouillon. Elle assemble le portail Media et le code Vidéo sur la tête Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`. Son diff vérifié ne modifie aucun fichier propre à Comics.
- Aucune PR n’a été fusionnée dans `main`. Les travaux de Comics restent dans la PR #807.

## État du produit Vidéo dans #809

- Catalogue distant, affiches personnalisées verticales 2:3, catégories, collections, recherche, favoris, historique, shorts, longues vidéos et rangée « Continuer à regarder ».
- La fiche vidéo s’ouvre avant la lecture. Elle montre l’affiche, le titre, le résumé, la durée, la date, la progression, les favoris et les chapitres uniquement lorsqu’ils existent.
- Sélecteur audio et sélecteur de sous-titres, dont « Désactivés ». Les choix sont envoyés au lecteur et restent modifiables pendant le visionnage.
- Reprise persistante, « Recommencer », progression locale et synchronisation par utilisateur via le Worker.
- HLS/DASH, pistes audio adaptatives et annexes, sous-titres, qualité automatique et qualités manuelles réellement fournies, navigation temporelle, vitesse, plein écran, Picture-in-Picture et personnalisation des sous-titres.
- Administration protégée séparée de l’expérience joueur. Aucun import de vidéos personnelles ni outil de conversion n’est accessible aux joueurs.
- Administration mobile conçue pour smartphone et tablette; aucune recette authentifiée réelle sur Safari iPhone/iPad n’a encore été réalisée.

## Chaîne média et limites de stockage

- Outils de compression MP4 H.264/AAC et de transcodage HLS multi-audio. La sélection des résolutions est liée à la source, sans agrandissement ni résolution fictive.
- Les contrôles CI utilisent une source synthétique 1080p avec deux pistes audio et vérifient les renditions 1080p/720p/480p. Ils ne constituent pas une recette de film complet.
- La PR d’intégration #810 ajoute le workflow manuel de traitement privé sur runner cloud, avec Whisper.cpp, Argos, FFmpeg, Piper et Demucs facultatif. Ce chemin est autonome du poste personnel, garde les résultats administrateur seulement et n’archive pas de média dans GitHub.
- Le traitement d’un brouillon administrateur quelconque n’a pas encore été exécuté de bout en bout avec ce workflow générique.
- Le bucket R2 reste plafonné côté application à 3,9 Go. Cela ne couvre pas les environ 65 Go de sources annoncés pour la vidéothèque réelle; le multistockage demeure sous la responsabilité de LoSP Media.

## CI observée sur la tête #809

- LoSP Video tooling #52885943099 : succès.
- LoSP Media checks #52885943081, guest access #52885943158 et publications #52885943091 : succès.
- Validate unified season history PR #52885943080 : échec sur quatre assertions d’historique de saisons, dans `tests/season-history.test.mjs`, fichier hors du diff Vidéo.

## Prévisualisation privée

- https://losp-media-preview.deliriousfan7.workers.dev/
- Version 31 `8751ff36-85ad-42f4-b3e8-2bbd968d948d`, active à 100 % via le déploiement `50991cfc-2f6a-4f3f-902c-f77fae76ca3a`.
- Cloudflare Access OTP est limité au propriétaire sur le domaine exact; session de 4 h. Le bucket R2 demeure privé.
- Le panneau d’administration expose le lancement du workflow cloud de #810. Le workflow de traitement utilise un brouillon privé et ses sorties restent à relire avant publication.

## Démonstration Sintel en cours

- Démonstration fondée sur le film Blender Sintel, licence CC BY 3.0, avec affiche, sous-titres anglais/français et pistes audio séparées. La piste française est une voix Piper générée sur l’accompagnement officiel musique/effets; la transcription Whisper et la traduction Argos sont également exécutées sur runner.
- La source réelle fait 1920×818. Les variantes prévues sont 818p natif, 720p et 480p; aucune qualité 1080p n’est inventée.
- Le run #52893491654 était encore en cours lors de la dernière vérification; aucun record Sintel n’était visible dans R2 à cette vérification.
- Le run #52894993742 était en attente à cause de l’ancien déclencheur push. Le workflow a depuis été limité à un lancement manuel; ce run déjà en attente doit quand même être contrôlé.
- Les scripts d’après-course mettent les fiches des segments sous `stream-assets/`; le premier run utilise une révision précédente du script. Si les enregistrements segment sont dans `catalog/`, les déplacer après vérification, en gardant les playlists, segments, sous-titres et affiches intacts.

## Reprise

1. Vérifier la fin des runs #52893491654 et #52894993742 avant d’affirmer que la démo est publiée.
2. Contrôler le record privé, la durée, le poster, les deux pistes audio, les sous-titres EN/FR et les résolutions présentes.
3. Migrer uniquement les fiches segment Sintel de `catalog/` vers `stream-assets/` si elles ont été écrites avec l’ancien script.
4. Mettre à jour l’état dans #809 et #810 avec les résultats CI et R2 réels; garder les PR ouvertes en brouillon.
5. Le test authentifié sur Safari iPhone/iPad reste à faire par le propriétaire dans la prévisualisation privée.
