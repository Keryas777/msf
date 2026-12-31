# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## Références Git

- Dépôt : `Keryas777/msf`
- PR vidéo : [#809](https://github.com/Keryas777/msf/pull/809), ouverte en brouillon sur `work/losp-video-v0.2-20261230-rebased`.
- Tête applicative vérifiée avant cette actualisation : `41bac371b926b7330c660cf64914cd3756873c68`.
- PR d’assemblage commune : [#810](https://github.com/Keryas777/msf/pull/810), branche `work/losp-media-integration-20261230`, basée sur la branche Comics #807.
- Les changements intégrés à #810 concernent les outils de transcodage et le contrôle CI Vidéo. Aucun fichier propre à Comics n’a été modifié.
- Les PR #809 et #810 restent ouvertes en brouillon. Aucune fusion n’a été faite.

## Réalisé sur la branche Vidéo

- La fiche ouvre avant lecture et présente l’affiche personnalisée 2:3, le titre, le résumé, la publication, la durée, la progression, les favoris et les chapitres uniquement lorsqu’ils existent.
- Sélecteur audio et sélecteur de sous-titres avec option « Désactivés » dans la fiche; le choix est transmis au lecteur, où il reste modifiable.
- La reprise est enregistrée localement et synchronisée par identité via le Worker. La fermeture déclenche une sauvegarde `keepalive`. La fiche propose « Reprendre », la progression et « Recommencer ».
- Les qualités du lecteur sont déduites des variantes réellement exposées par HLS/DASH; le mode automatique est disponible. Aucune résolution n’est inventée et aucun plafond 480p n’est codé.
- Le lecteur conserve les commandes de piste, la navigation temporelle, la vitesse, le plein écran, Picture-in-Picture et l’apparence des sous-titres.
- L’administration conserve les outils de compression, de transcodage, d’ajout de pistes, de sous-titres, d’affiches et de métadonnées. Le joueur n’a aucun outil d’import ou de conversion.
- Le transcodeur HLS est maintenant source-aware : 1080p, 720p et 480p si présents; 1440p/2160p uniquement si la source les permet; hauteur native conservée entre les niveaux standards; ratio cinéma/portrait préservé; audio partagé entre qualités.
- Le contrôle synthétique CI encode une source 1080p avec deux pistes et valide les sorties 1080p/720p/480p, les renditions audio et les segments de six secondes. Des cas de limite couvrent les sources 360p, 480p, 720p, 872p, 1080p, 1440p, 2160p et 4320p.

## Contrôles de la PR #809

Sur la tête `41bac371b926b7330c660cf64914cd3756873c68` :

- LoSP Video tooling #52874672749 : succès.
- LoSP Media checks #52874672787 : succès.
- Guest LoSP access checks #52874672905 : succès.
- Qualify data publications #52874672742 : succès.
- Validate unified season history #52874672806 : échec sur quatre assertions d’historique / rang hors du diff Vidéo. Les fichiers concernés ne sont pas modifiés par #809.

## Assemblage et prévisualisation privée

- #810 a reçu le transcodeur HLS, ses tests et sa documentation par commits ciblés; aucun travail Media ou Comics n’a été remplacé.
- Tête #810 actuelle avant cette actualisation : `52503a7c1c9fe8bdbb9e704931b0b65a0023c072`. Le contrôle LoSP Video tooling #52874747942 a réussi.
- Le Worker `losp-media-preview` a été relu dans Cloudflare le 31 décembre 2026 à 00:49 UTC : version `9f6db225-ced1-43e4-9b90-7e6e2d961dd2` active à 100 %, déploiement `3110d679-815d-46a4-aaa2-a6caf2dc334a`. Le binding R2 `losp-media` est présent.
- URL : https://losp-media-preview.deliriousfan7.workers.dev/
- Les contrôles précédents confirment Cloudflare Access OTP, l’autorisation du seul compte propriétaire et la désactivation des URL de prévisualisation de version.
- Le bucket R2 `losp-media` contenait 15 objets, environ 5,95 Mo au dernier relevé. Le plafond de publication applicatif demeure 3,9 Go; cette capacité suffit à préparer une démonstration isolée, pas le catalogue complet.

## Limites restantes, sans promesse implicite

- Sintel sous CC BY 3.0 est identifié comme source légale, avec une vraie affiche, une version 1080p, plusieurs sous-titres et une piste musique/effets sans dialogues. Aucun paquet Sintel n’a encore été importé ni publié dans le catalogue LoSP.
- Les scripts Whisper.cpp, Argos et Piper existent. La CI valide la compression et HLS avec des médias synthétiques; aucune transcription, traduction ou génération de doublage n’a encore été vérifiée sur le film réel.
- GitHub Actions standard peut exécuter des traitements sur un runner hébergé public sans coût de calcul, mais aucun transfert cloud sécurisé de la source vers un traitement, puis vers le catalogue distant, n’est encore câblé. Les contrôles actuels ne prouvent donc pas un pipeline audiovisuel cloud complet.
- L’import HLS et les assets utilisent les formulaires administratifs du Worker; aucune recette authentifiée complète n’a été faite sur iPhone/iPad.
- Aucun test physique de Safari sur iPhone/iPad n’a été réalisé. Les contrôles automatisés ne le remplacent pas.

## Prochaines actions

1. Finaliser avec LoSP Media le mode d’import/transfert distant utilisable par un traitement cloud gratuit, sans exposition de secrets ni altération des permissions.
2. Préparer le paquet Sintel réel : vidéo HLS, pistes anglaise et française, sous-titres correspondants, affiche 2:3 et attribution; ne le publier qu’après génération et validation.
3. Vérifier la transcription, la traduction et le doublage sur le film complet, puis vérifier leur synchronisation et leur taille dans le stockage distant.
4. Recetter la fiche et le lecteur sur Safari iPhone/iPad et Android Chrome, puis consigner les observations réelles.
