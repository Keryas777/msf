# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## PR et branches

- PR Vidéo [#809](https://github.com/Keryas777/msf/pull/809) : ouverte en brouillon, branche `work/losp-video-v0.2-20261230-rebased`, tête vérifiée `acecc1109b85e02c3362f6941fd362677fe2a4ee`.
- PR d’intégration Media [#810](https://github.com/Keryas777/msf/pull/810) : ouverte en brouillon, branche `work/losp-media-integration-20261230`, tête actuelle `0a2eee675e21d02982898464b89cad2e982f83d2`, base Comics `a9cbe78aaa9d6b1e096b88a371ba1d1cc8483f9f`.
- Le diff #810 compte 34 fichiers et ne modifie aucun fichier propre à Comics. Les acquis de #807 restent dans sa branche et dans la base de l’intégration.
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
- Le workflow manuel `.github/workflows/process-private-video.yml` traite un brouillon administrateur depuis R2 sur un runner GitHub, avec Whisper.cpp, Argos, FFmpeg et Piper; Demucs est facultatif. Les sorties restent en brouillon privé et sans artefact média dans GitHub.
- Le chemin générique est câblé et sa syntaxe est testée, mais aucun média source fourni par le propriétaire n’a encore été traité par ce workflow. Il accepte actuellement les sources privées hébergées dans le fournisseur R2 qualifié.
- Le workflow de démonstration Sintel est désormais manuel afin que les commits intermédiaires ne relancent plus un transcodage complet.
- Les vérifications R2 utilisent le paramètre documenté `per_page=1000`. La future publication Sintel place aussi les fiches de segments sous `stream-assets/`.
- La limite applicative du bucket reste 3,9 Go. Cela protège le compte dans le stockage R2 gratuit actuel, mais ne couvre pas les quelque 65 Go estimés pour la vidéothèque réelle; la fédération multistockage relève du chantier LoSP Media.

## CI observée

Sur la tête #810 `0a2eee675e21d02982898464b89cad2e982f83d2` :

- LoSP Video tooling #52895849426 : succès.
- LoSP Media checks #52895849421, guest access #52895849440 et publications #52895849505 : succès.
- Validate unified season history PR #52895849431 : 76/80; quatre assertions échouent sur « Invalid or duplicate season rank » dans `tests/season-history.test.mjs`, fichier hors du diff Vidéo.
- Le changement de workflow et l’exécution longue Sintel sont vérifiés séparément ci-dessous.

## Prévisualisation privée

- URL : https://losp-media-preview.deliriousfan7.workers.dev/
- Worker version 31 `8751ff36-85ad-42f4-b3e8-2bbd968d948d`, active à 100 % via le déploiement `50991cfc-2f6a-4f3f-902c-f77fae76ca3a`.
- Cloudflare Access OTP reste limité au propriétaire, sur le domaine exact, avec session de 4 h. Le bucket R2 reste privé.
- Le vrai parcours authentifié n’a pas été exécuté sur appareil iPhone/iPad dans cette session. Ne pas annoncer une recette physique Safari comme réussie.

## Démonstration légale Sintel — traitement encore en cours

- Le film Blender Sintel est sous licence CC BY 3.0. Le script utilise sa vidéo et son affiche, extrait les sous-titres anglais/français, transcrit l’anglais avec Whisper, traduit avec Argos, génère une piste française Piper distincte sur l’accompagnement officiel musique/effets, et produit un HLS source-aware.
- La source réelle fait 1920×818. Les variantes attendues sont 818p natif, 720p et 480p; aucun faux 1080p ni agrandissement n’est ajouté. Le paquet comprend deux pistes audio et les sous-titres EN/FR.
- Le run #52893491654, démarré depuis le commit `7d663d4d676b2f59be753f3582c6f49af697f71f`, était encore en cours lors de la dernière vérification; aucun enregistrement Sintel n’était alors visible dans R2.
- Le run #52894993742 a été mis en attente par l’ancien déclencheur push avant sa suppression. Il peut relancer une fois la même publication idempotente. Il faut vérifier les deux runs avant d’annoncer la démo, puis contrôler le catalogue, les pistes, les sous-titres, l’affiche et le volume R2.
- Le run en cours utilise une version précédente du script, qui enregistre les fiches HLS dans `catalog/`. Si la publication aboutit, migrer seulement les fiches de segments Sintel vers `stream-assets/` après avoir vérifié que les nouvelles fiches sont lisibles; préserver le record vidéo, l’affiche et les sous-titres.

## Prochaines actions

1. Vérifier la fin des runs #52893491654 et #52894993742 ainsi que les objets R2; ne pas relancer manuellement le pipeline.
2. Corriger la localisation des fiches segment Sintel si les runs ont utilisé l’ancien script, sans supprimer les objets audio/vidéo.
3. Vérifier les tests CI du commit actuel et garder la défaillance historique des saisons distincte du diff Vidéo.
4. Mettre à jour ce fichier et l’état de reprise de #809 avec le résultat réel, puis garder les deux PR en brouillon et séparées des fichiers Comics.
5. Présenter le lien privé au propriétaire pour la recette authentifiée sur Safari iPhone/iPad; cette vérification reste manuelle.
