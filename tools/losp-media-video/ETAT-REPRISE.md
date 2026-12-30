# LoSP Video — état de reprise

Mise à jour : 30 décembre 2026

## Références Git

- Dépôt : `Keryas777/msf`
- PR dédiée : [#809](https://github.com/Keryas777/msf/pull/809), toujours ouverte et en brouillon.
- Branche : `work/losp-video-v0.2-20261230-rebased`
- Base vidéo : head #807 Comics `3fe2fa9566dbbf96a9e0c53fc4e47c11731deb31`, elle-même empilée sur #806.
- Référence applicative déployée : commit `a03bee2e3b87255249c4ad771b7d819709e58b79`.
- La PR #809 ne contient pas de changement dans les fichiers propres à Comics.

## Réalisé

- Catalogue joueur sans introduction promotionnelle, avec recherche, filtres, catégories, collections, clips, vidéos longues, favoris et reprise.
- Affiches 2:3 non recadrées. Un appui ouvre une fiche détaillée; la lecture ne démarre qu’après le choix « Regarder » ou « Reprendre ».
- Fiche construite depuis le catalogue publié : résumé, durée, publication, catégories, qualité et langues disponibles, progression, favoris, chapitres et éléments liés si les métadonnées existent.
- Navigation indépendante, sans logo LoSP ni barre inter-modules. Retour en haut à gauche, accueil principal en haut à droite.
- Administration protégée conservée; l’affiche personnalisée se choisit, se remplace et se prévisualise avant envoi.
- Lecteur et routes de streaming inchangés par cette évolution graphique : HLS/DASH, choix de qualité, pistes audio, sous-titres, chapitres, vitesse, plein écran, Picture-in-Picture et reprise.
- Bundle commun déployé à 100 % sur le Worker `losp-media-preview` :
  - Version : `d648a4b9-fc29-401c-8744-4137605deaee`
  - Déploiement : `d082fbf1-3cfc-42dc-8d5e-af7d6b374f38`
  - Prévisualisation privée : https://losp-media-preview.deliriousfan7.workers.dev/
  - Cloudflare Access OTP et politique propriétaire conservés; bindings du Worker, secret d’administration et bucket R2 Europe conservés.

## Contrôles effectués

Sur le commit applicatif `a03bee2` :

- `LoSP Media checks` #52809658184 : succès, y compris les tests UI, Worker et Comics.
- `Guest LoSP access checks` #52809658196 : succès.
- `Qualify data publications` #52809658340 : succès.
- `LoSP Video tooling` #52809658263 : succès; syntaxe Python et pipeline FFmpeg sur média synthétique.
- `Validate unified season history PR` #52809658191 : quatre échecs hors du périmètre Video (version d’asset attendue, qualification de bandes de ligue et validations de rang). Les fichiers concernés ne font pas partie du diff vidéo.

## Limites techniques encore ouvertes

- La chaîne FFmpeg est vérifiée sur un média synthétique; sa qualification sur des sources réelles de 2 Go et ses rendements de stockage restent à mesurer.
- Whisper.cpp, Argos Translate et Piper sont documentés et exercés localement. Un environnement cloud gratuit et durable pour traiter les vrais médias n’est pas encore établi.
- La recette de démonstration Sintel CC BY 3.0 est documentée, mais aucun média bilingue réel avec dialogue, piste audio distincte et sous-titres synchronisés n’est encore publié dans le catalogue.
- Aucun stockage additionnel n’a été raccordé. Le quota R2 connu reste 3,9 Go.
- Recette manuelle sur iPhone/iPad non effectuée.

## Prochaines actions

1. Vérifier la prévisualisation privée sur iPhone et iPad : navigation, fiche vidéo, proportions des affiches, lecteur, pistes, sous-titres et administration.
2. Préparer puis publier une démonstration bilingue réellement licenciée, avec ses fichiers audio et sous-titres distincts.
3. Évaluer un traitement distant gratuit sur une vraie source avant d’annoncer un transcodage cloud sans dépendance au poste administrateur.
4. Mettre à jour cet état lors de toute nouvelle commit applicative, exécution de CI ou publication privée.
