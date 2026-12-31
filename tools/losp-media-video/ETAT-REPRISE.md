# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## Références Git

- Dépôt : `Keryas777/msf`
- PR vidéo : [#809](https://github.com/Keryas777/msf/pull/809), ouverte en brouillon sur `work/losp-video-v0.2-20261230-rebased`.
- Tête applicative vérifiée : `46378ccc282be3420ba483e52b7ee3150fdc1c9f`. Le présent commit actualise seulement cet état de reprise.
- PR d’assemblage commune : [#810](https://github.com/Keryas777/msf/pull/810), branche `work/losp-media-integration-20261230`, toujours basée sur la branche Comics #807.
- Les changements Vidéo intégrés à #810 restent limités au lecteur, à sa fiche, aux styles communs nécessaires et aux tests. Aucun fichier propre à Comics n’a été modifié.
- Les PR #809 et #810 restent ouvertes en brouillon. Aucune fusion n’a été faite.

## Réalisé sur la branche Vidéo

- La fiche ouvre avant lecture et présente l’affiche personnalisée en 2:3, le titre, le résumé, la publication, la durée, la progression, les favoris et les chapitres seulement s’ils existent.
- Un sélecteur audio et un sélecteur de sous-titres avec option « Désactivés » sont présents dans la fiche. Le choix est transmis au lecteur, où il reste modifiable.
- Les qualités sont dérivées des variantes réellement exposées par HLS/DASH; le mode automatique est disponible. La sélection manuelle reste cachée lorsqu’aucun choix distinct n’est exposé. Aucune résolution n’est inventée et aucun plafond 480p n’est codé.
- La fiche joueur masque codecs, format, résolution technique et noms de fichiers; les métadonnées d’administration restent disponibles.
- La reprise est enregistrée localement et synchronisée par identité via le Worker. La fermeture de page déclenche une sauvegarde `keepalive`. La fiche propose « Reprendre », affiche la progression et propose « Recommencer ».
- Les commandes de lecture, la navigation temporelle, la vitesse, le plein écran, Picture-in-Picture et l’apparence des sous-titres sont raccordés.
- L’administration conserve les outils de compression, de transcodage HLS, de pistes audio, de sous-titres et d’affiches. Les lecteurs ne disposent d’aucun outil d’import ou de conversion.

## Contrôles de la PR #809

Sur la tête applicative `46378ccc282be3420ba483e52b7ee3150fdc1c9f`, les runs GitHub Actions #52868490624, #52868490627, #52868490660 et #52868490587 ont réussi :

- LoSP Video tooling : succès.
- Guest LoSP access checks : succès.
- LoSP Media checks : succès.
- Qualify data publications : succès.
- Validate unified season history #52868490796 : échec sur quatre assertions d’historique / rang hors du diff Vidéo. Aucun fichier de ces données n’est modifié par #809.

## Assemblage et prévisualisation privée

- #810 intègre les changements Vidéo dans l’assemblage commun, sans écraser les fichiers propres à Comics.
- Sur la tête #810 `ad0e7f5de210e53bf219d6c9e941dc7cbb423dc7`, les contrôles LoSP Media, accès invité, publication des données et LoSP Video ont réussi. La validation d’historique échoue sur des données / rangs hors périmètre.
- Le Worker `losp-media-preview` a été relu dans Cloudflare le 31 décembre 2026 à 00:20 UTC : version `70170de2-4910-4089-b6ad-3d483447c16d` active à 100 %, déploiement `629fb2d1-959e-47ca-9287-90a1de41609d`. Il conserve les assets et le binding R2 `losp-media`.
- URL : https://losp-media-preview.deliriousfan7.workers.dev/
- Cloudflare Access OTP et la politique propriétaire seulement sont conservés selon les contrôles précédents; aucune URL alternative de version n’est activée.

## Limites restantes, sans promesse implicite

- Le média de démonstration Sintel est identifié : la page officielle du projet indique une licence CC BY 3.0, une version 1080p et des sous-titres français/anglais; une piste musique/effets sans dialogues est publiée pour le doublage. Aucun paquet bilingue LoSP n’a encore été importé ni publié. Les données synthétiques de CI ne constituent pas une démonstration éditoriale réelle.
- Compression, HLS, sous-titres Whisper.cpp, traduction Argos et doublage Piper sont documentés et exercés via des outils locaux / CI synthétique. Aucun environnement cloud gratuit et durable n’est établi pour traiter les sources réelles de plusieurs Go.
- Le plafond configuré pour le stockage R2 reste 3,9 Go. Le catalogue complet original (environ 20 × 2 Go et plusieurs dizaines de clips de 500 Mo) exige la qualification du multistockage et des fournisseurs par LoSP Media. Aucun plafond vidéo 480p imposé par le joueur n’est codé.
- Recette physique Safari sur iPhone/iPad non effectuée dans cette exécution.

## Prochaines actions

1. Confirmer l’issue du workflow d’assemblage #810, vérifier les bindings, l’accès et l’activation 100 % du nouveau Worker.
2. Obtenir / préparer les ressources légales Sintel dans le stockage distant, fabriquer et relire le doublage français et les sous-titres associés, puis vérifier reprise, seek, audio et sous-titres sur un média réellement publié.
3. Recetter Safari iPhone et iPad et Android Chrome; consigner les résultats réels.
4. Mettre à jour cet état après tout commit, contrôle ou version déployée.
