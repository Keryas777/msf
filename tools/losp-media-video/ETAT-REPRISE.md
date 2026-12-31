# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## PR et intégration

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809), brouillon ouvert, branche `work/losp-video-v0.2-20261230-rebased`, tête `acecc1109b85e02c3362f6941fd362677fe2a4ee`.
- PR d’intégration Media [#810](https://github.com/Keryas777/msf/pull/810), brouillon ouvert et fusionnable, branche `work/losp-media-integration-20261230`, basée sur la tête Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`. Le diff vérifié ne remplace aucun fichier Comics.
- Aucune des PR n’est fusionnée. L’intégration ne modifie pas `main`.

## Fonctionnalités déjà présentes

- Catalogue distant publié, affiches personnalisées verticales 2:3, catégories, collections, recherche, favoris, historique, shorts, vidéos longues et « Continuer à regarder ».
- Fiche intermédiaire avant lecture : affiche, titre, résumé, date, durée, progression, favoris, sélecteurs audio et sous-titres, option sans sous-titres, bouton « Regarder/Reprendre » et redémarrage.
- Les choix de piste et de sous-titres sont appliqués au démarrage puis modifiables dans le lecteur. Les résolutions proposées viennent des variantes réellement annoncées par HLS/DASH; aucun upscale n’est créé.
- Progression persistante par utilisateur, synchronisée par Worker, et sauvegarde de fermeture de page.
- HLS/DASH, pistes audio adaptatives et annexes, sous-titres, navigation temporelle, vitesse, plein écran, Picture-in-Picture et personnalisation des sous-titres.
- Administration protégée séparée de l’expérience joueur : import distant, affiche et aperçu, métadonnées, pistes, sous-titres et chapitres facultatifs.
- Navigation indépendante Vidéo avec retour en haut à gauche et accueil en haut à droite, sans barre inter-modules.

## Changements intermédiaires enregistrés sur #810

- Le Worker conserve les fiches des segments HLS sous `stream-assets/`, hors du catalogue joueur paginé. Les anciennes fiches segment dans `catalog/` restent lisibles et supprimables pour compatibilité.
- Le contrôle d’accès vérifie toujours la visibilité de la vidéo parente avant de servir un segment. Les tests ajoutés couvrent la lecture, le masquage et la suppression des segments.
- Les libellés de piste HLS remplacent les séparateurs techniques par des espaces et rétablissent le nom « Français » dans le menu.
- Les contrôles de compression et de flux HLS synthétique avaient réussi sur la CI. Une assertion vérifie aussi l’isolation des assets HLS.

## Pipeline cloud gratuit de démonstration

- Workflow `.github/workflows/publish-sintel-demo.yml` et script `tools/losp-media-video/publish-sintel-demo.sh`.
- Le runner GitHub hébergé télécharge l’œuvre libre Sintel, contrôle le MD5 officiel, extrait les sous-titres intégrés, exécute la génération de voix Piper, la traduction Argos, la transcription Whisper.cpp et le transcodage FFmpeg, puis envoie les médias directement dans le bucket R2 privé. Aucun artefact vidéo n’est conservé dans GitHub.
- La première exécution réelle, #52884432088, a effectué transcription, traduction, doublage et transcodage. Elle s’est arrêtée avant toute écriture R2 car le script attendait 1080p alors que l’image source mesure 1920×818. Aucun objet R2 n’a été ajouté.
- Le contrôle source-aware a été corrigé : la démo doit préserver 818p natif, 720p et 480p sans agrandissement. La seconde exécution #52889016596 (commit de lancement `3c65833bc7562a4c1033d22fe4a9122958abe7d1`) est en cours au moment de cette sauvegarde.
- Le stockage observé avant la seconde exécution : 15 objets, 5 953 256 octets. L’import prévalide l’ensemble des sorties sous le plafond applicatif existant de 3,9 Go et garde la démo en visibilité administrateur.
- Ce pipeline valide la démo Sintel. Il ne constitue pas encore un workflow générique qui prend n’importe quel média original du catalogue pour le traiter en cloud.

## Prévisualisation et recette

- Prévisualisation privée : https://losp-media-preview.deliriousfan7.workers.dev/
- Prévisualisation mise à jour le 31 décembre à 03:02 UTC : Worker version 28 `736ce2d1-4636-471f-a52c-1a30b047164a` déployé à 100 % via `7cc955ac-432e-4d8c-a6a5-a7e3dbedb7ac`. Access OTP reste limité à l’adresse propriétaire avec session de 4 h; bucket R2 privé.
- Les tests actuels sont des tests automatisés de source et de Worker. La recette physique authentifiée sur Safari iPhone/iPad reste à réaliser; ne pas annoncer une validation sur appareil réel.

## Suite

1. Vérifier la fin de #52889016596, ses journaux et la liste R2 avant toute déclaration de publication.
2. En cas de succès, vérifier catalogue privé, affiche, playlist, pistes audio, sous-titres, durée, débit et suppression éventuelle; contrôler les dernières CI de #809/#810.
3. En cas d’échec, corriger la seule cause démontrée et relancer sans envoyer de brouillon incomplet.
4. Mettre à jour ce fichier et le README avec les résultats mesurés. Maintenir les PR brouillonnes et la séparation Comics jusqu’à la recette.
5. Le test Safari iPhone/iPad doit rester explicitement en attente de recette physique.
