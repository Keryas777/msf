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

## Point de reprise ajouté le 31 décembre 2026

- Correction ciblée dans `docs/losp-media/videos/videos.js` : une piste HLS marquée `DEFAULT=YES`, ou la piste principale native/Shaka, ne s’affiche plus une deuxième fois en plus du choix « Audio d’origine ». Les pistes alternatives restent sélectionnables. Commit de branche : adac51e51410190633df354fe1cde10184f45cb3.
- Les contrôles Video tooling, LoSP Media, guest access et publications sont verts sur les nouvelles têtes. Le contrôle général des saisons garde quatre assertions en échec, dans `tests/season-history.test.mjs`, hors du diff Vidéo/Media. Le smoke R2 du workflow Video a été sauté; la publication Sintel séparée reste le vrai essai distant en cours.
- PR #810 a téléversé la version Worker 32 `e7fbc218-c229-48f4-84c9-cd2aa58bd9a1`; déploiement privé actif à 100 % `ee816761-5bd2-4c24-965e-e1e7ef07981e`. Cloudflare Access a été relu après déploiement : domaine exact, politique propriétaire uniquement, OTP, session 4 h. Le bucket est privé.
- Le run Sintel #52898982693 reste en cours dans son étape de traitement/transcription/traduction/doublage/transcodage/publication. Dernier relevé : pas de record vidéo Sintel publié; R2 listait 877 objets / 742 539 425 octets. Laisser ce run terminer et valider sa publication avant tout nettoyage.
- Aucune recette physique authentifiée dans Safari iPhone ou iPad n’a été exécutée.

Prochaines actions immédiates : attendre #52898982693 sans le relancer; vérifier en R2 le record, la durée mesurée, le poster, l’anglais original, le doublage français distinct, les sous-titres EN/FR et les renditions HLS; confirmer les fiches `stream-assets/` avant suppression des anciennes fiches segment `catalog/`; repasser le workflow Sintel en manuel; actualiser ces états et les descriptions de PR.
