# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## Références et intégration

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809), branche `work/losp-video-v0.2-20261230-rebased`, tête `3523d1ba46c63e78eacef08969462c687a4c32e3).
- Le code joueur et les outils de transcodage étaient déjà enregistrés avant ce commit; `3523d1b` met uniquement à jour ce document.
- PR d’assemblage Media [#810](https://github.com/Keryas777/msf/pull/810), tête `45663b79fe1b3ea427ecbdeb04fc319b6693c869), ouverte en brouillon et désormais fusionnable.
- #810 a été synchronisée avec la tête Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`. Les dix fichiers Comics ayant évolué depuis l’ancienne base ont été repris depuis #807. Le diff actuel de #810 ne contient aucun fichier Comics.
- Aucune PR n’a été fusionnée dans `main`.

## Fonctionnalités joueur présentes

- Catalogue distant publié uniquement, avec affiches personnalisées 2:3, catégories, collections, recherche, favoris, historique, shorts, vidéos longues et « Continuer à regarder ».
- La fiche s’ouvre avant la lecture et affiche l’affiche, le titre, le résumé, la durée, la date, la progression, les favoris et les chapitres uniquement lorsqu’ils existent.
- Sélecteur audio et sélecteur de sous-titres sur la fiche; sous-titres désactivables. Les choix sont transmis au lecteur et restent modifiables pendant la lecture.
- Boutons « Regarder », « Reprendre » et « Recommencer ». Progression conservée localement et synchronisée par utilisateur via le Worker, avec sauvegarde de fermeture `keepalive`.
- HLS/DASH, pistes audio HLS/DASH et annexes, sous-titres, qualité automatique et choix manuel à partir des variantes réelles, navigation temporelle, vitesse, plein écran, Picture-in-Picture et personnalisation des sous-titres.
- Navigation Vidéo indépendante : retour en haut à gauche, accueil principal en haut à droite, sans barre inter-modules.

## Administration et chaîne média

- Administration protégée pour l’import vidéo/flux, l’affiche et son aperçu, les métadonnées, les pistes audio, les sous-titres et les chapitres. Aucun import de fichier personnel ni conversion dans l’interface joueur.
- Compression H.264/AAC et HLS multi-audio. Le ladder est adapté à la source : 1080p/720p/480p si présents; 1440p/2160p uniquement si la source les permet; ratio préservé; pas d’upscale ni de renditions fictives.
- Outils Whisper.cpp, Argos Translate et Piper documentés pour l’administration. La CI valide la compression et l’HLS avec une source synthétique 1080p et deux pistes audio.
- Le traitement d’un film réel par transcription/traduction/doublage et un pipeline cloud sécurisé vers le stockage distant ne sont pas encore validés.

## CI observée

Sur la tête #809 `3523d1ba46c63e78eacef08969462c687a4c32e3` :

- LoSP Video tooling #52876964779 : succès.
- LoSP Media checks #52876964790 : succès.
- Guest LoSP access checks #52876964766 : succès.
- Qualify data publications #52876964796 : succès.
- Validate unified season history PR #52876964864 : 76/80; quatre assertions échouent sur « Invalid or duplicate season rank » dans `tests/season-history.test.mjs`, hors des changements Vidéo.

Sur l’assemblage #810 `45663b79fe1b3ea427ecbdeb04fc319b6693c869` :

- Video tooling #52877884457, Media checks #52877884297, guest #52877884420 et publications #52877884362 : succès.
- Le workflow de prévisualisation privée #52877879515 : qualification et upload d’une version à 0 % de trafic réussis.
- Le contrôle d’historique #52877884366 conserve la même exception indépendante.

## Prévisualisation privée active

- URL : https://losp-media-preview.deliriousfan7.workers.dev/
- Vérifiée dans Cloudflare le 31 décembre à 01:26 UTC : Worker version 25 `45d486bd-d082-4e3e-823b-aaeed8cce795`, déploiement `e5af6344-7023-42f9-bd5d-3b7c3a008b03`, trafic à 100 %.
- Binding `MEDIA_BUCKET` vers R2 `losp-media`; previews de versions désactivées. Le contrôle Access OTP propriétaire déjà vérifié est conservé.
- Le quota applicatif R2 reste 3,9 Go. Une démonstration isolée peut être envisagée sous ce plafond après mesure; ce n’est pas une capacité suffisante pour toute la vidéothèque.

## Démonstration et recette réelle à faire

- Sintel sous CC BY 3.0 est identifié comme source légale possible avec une version 1080p, des sous-titres français/anglais et une piste musique/effets sans dialogues. Aucun paquet Sintel n’a encore été importé ni publié.
- La CI n’a transcodé qu’un média synthétique. Aucun doublage, transcription ou traduction du film complet n’a été vérifié.
- Aucun pipeline gratuit et sécurisé n’est actuellement câblé entre le stockage LoSP, un runner cloud et le stockage de sortie. Les traitements actuellement documentés peuvent encore être locaux.
- Aucune recette physique authentifiée sur Safari iPhone/iPad n’a été réalisée.

## Suite

1. Finaliser avec LoSP Media un chemin temporaire, privé et plafonné pour un traitement sur runner cloud gratuit et un transfert direct vers le stockage distant sans artefacts publics ni coût imprévu.
2. Préparer Sintel en brouillon privé : HLS multirésolution, anglais d’origine, piste française doublée, sous-titres FR/EN, affiche et attribution CC BY 3.0.
3. Vérifier la synchronisation, la navigation temporelle et la reprise sur le film complet.
4. Recetter la fiche et le lecteur sur Safari iPhone/iPad et Android Chrome, puis enregistrer les résultats réels.

## Reprise cloud — 31 décembre 2026

### Intégration et protections
- PR #810 reste une PR brouillon, basée sur la tête Comics synchronisée `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`; aucune modification propre à Comics n’est dans son diff.
- Prévisualisation privée `https://losp-media-preview.deliriousfan7.workers.dev/` : version 25 observée à 100 %, Access OTP propriétaire conservé, binding R2 privé inchangé.
- Test GitHub runner → R2 réussi sur un objet temporaire; l’objet a été supprimé. Le préfixe de smoke est vide.

### Traitement Sintel sur runner hébergé
- Outils ajoutés sur la branche d’intégration #810 : `.github/workflows/publish-sintel-demo.yml` et `tools/losp-media-video/publish-sintel-demo.sh`.
- Le runner télécharge l’archive officielle Sintel, contrôle le MKV avec le MD5 Blender, télécharge l’affiche et extrait les sous-titres anglais/français du conteneur, génère un doublage français sur la piste officielle musique/effets, puis vérifie transcription Whisper, traduction Argos et HLS FFmpeg.
- La première exécution a confirmé le téléchargement, le MD5, l’extraction et le doublage. La traduction a échoué avant tout envoi R2 à cause de PyTorch 2.6 et du modèle Argos historique; le runner est maintenant épinglé à PyTorch CPU 2.5.1.
- Exécution courante au moment de cette sauvegarde : workflow GitHub Actions `52884432088`, commit `ccf51f236d5ee8b63c962d20db847562cfc52599`, en cours. Aucun envoi média R2 n’est confirmé à ce stade. Vérifier son résultat avant toute déclaration de démonstration publiée.
- Le stockage R2 observé juste avant le traitement : 15 objets, 5 953 256 octets. Le pipeline impose une prévalidation globale sous le plafond applicatif LoSP Media de 3,9 Go et garde le média en visibilité administrateur.

### CI et prochaines actions
- Sur #810, commit `ccf51f236d5ee8b63c962d20db847562cfc52599` : LoSP Video tooling, LoSP Media, accès invité et qualifications de publications réussis; le contrôle général d’historique des saisons reste en échec sur des assertions hors diff Vidéo.
- Contrôler le runner #52884432088. S’il réussit, vérifier les objets et enregistrements Sintel dans R2, puis le chargement du catalogue via le Worker privé; mettre à jour le README, la description des PR #809/#810 et ce fichier.
- Si le runner échoue, lire l’étape fautive; corriger seulement cette cause et relancer, sans publier un brouillon incomplet.
- La recette physique sur Safari iPhone/iPad reste à faire par le propriétaire dans la prévisualisation privée. Ne pas la présenter comme testée.
