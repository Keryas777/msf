# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## Références Git

- Dépôt : `Keryas777/msf`
- PR vidéo : [#809](https://github.com/Keryas777/msf/pull/809), ouverte en brouillon sur `work/losp-video-v0.2-20261230-rebased`.
- Tête vidéo vérifiée avant cette mise à jour : `a8b899391b534afbb06431ff4157f33dea9d1445`.
- PR d’assemblage commune : [#810](https://github.com/Keryas777/msf/pull/810), branche `work/losp-media-integration-20261230`, toujours basée sur la PR Comics #807.
- Les quatre fichiers intégrés à #810 concernent exclusivement le lecteur Vidéo, sa fiche et ses tests. Les fichiers propres aux Comics restent inchangés.

## Réalisé sur la branche Vidéo

- Fiche d’abord : affiche 2:3 personnalisée, titre, résumé, publication, durée, catégories, progression, favoris et chapitres uniquement s’ils existent.
- Sélecteur audio et sélecteur de sous-titres dans la fiche. Le choix est transmis au lecteur, qui garde ses propres commandes et les applique aux pistes annoncées par HLS/DASH ou aux pistes distantes annexes.
- Sélection de qualité fondée sur les variantes réellement découvertes dans le flux. Le mode automatique est proposé; aucune résolution n’est inventée. Le contrôle manuel reste masqué quand le navigateur ne fournit pas de variantes sélectionnables.
- La fiche retire codec, format, résolution technique et nom de fichier de l’expérience joueur. Les métadonnées et les sources sont conservées pour l’administration et la diffusion.
- Reprise mémorisée dans l’état joueur local et synchronisée par identité via le Worker. La fermeture de page déclenche une sauvegarde courte avec `keepalive`; la fiche affiche « Reprendre », la progression et « Recommencer » lorsque la vidéo n’est pas terminée.
- Commandes lecteur reliées : audio, sous-titres, qualité adaptative, vitesse, navigation temporelle, plein écran et Picture-in-Picture.
- La fiche mobile réduit légèrement l’affiche et présente les sélecteurs sur une colonne.

## Contrôles de la PR #809

Sur la tête `a8b899391b534afbb06431ff4157f33dea9d1445` :

- LoSP Media checks #52866337054 : succès, 31 tests réussis, y compris la syntaxe de `videos.js`.
- LoSP Video tooling #52866336833 : succès.
- Guest LoSP access checks #52866336911 : succès.
- Qualify data publications #52866336922 : succès.
- Validate unified season history #52866336878 : échec sur quatre assertions d’historique / rang hors du diff Vidéo. Ces fichiers ne sont pas modifiés par #809.

## Assemblage et prévisualisation privée

- #810 contient les sélecteurs audio/sous-titres de la fiche, le lecteur mis à jour, les tests de reprise et les styles mobiles, tout en conservant le lien d’accueil de l’assemblage et les styles communs de navigation.
- Le dernier état Cloudflare lu avant la nouvelle version indique encore l’ancien Worker actif : version `aff0a743-275d-41e6-834b-0c2c758f8c7f`, déploiement `775d74db-c56a-44cb-ad05-ec01cf0019e0`.
- Le workflow `LoSP Media private preview version` a été lancé pour la tête d’assemblage `ad0e7f5de210e53bf219d6c9e941dc7cbb423dc7`. Il doit uploader une version sans trafic; contrôler le résultat et l’activation avant d’annoncer la prévisualisation actualisée.
- URL conservée : https://losp-media-preview.deliriousfan7.workers.dev/
- Accès Cloudflare Access OTP, URL de versions désactivées, secret admin, valeurs Access et binding R2 Europe à préserver.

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
