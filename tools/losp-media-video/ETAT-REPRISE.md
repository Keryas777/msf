# LoSP Video — état de reprise

Mise à jour : 31 décembre 2026

## Références Git

- Dépôt : `Keryas777/msf`
- PR Vidéo : [#809](https://github.com/Keryas777/msf/pull/809), ouverte en brouillon sur `work/losp-video-v0.2-20261230-rebased`.
- Tête actuelle de #809 avant cette mise à jour : `7ab4e4ba08020e4fcd6ee1320c90f1ac97ee57e0`.
- Tête applicative du transcodeur et des contrôles HLS : `b1cdf6dfbb437d83ba697f3fdd6db1fb928a3dfe`.
- PR d’assemblage Media : [#810](https://github.com/Keryas777/msf/pull/810), branche `work/losp-media-integration-20261230`, tête `52503a7c1c9fe8bdbb9e704931b0b65a0023c072`.
- Les PR #809 et #810 restent en brouillon. Aucune fusion n’a été effectuée; les fichiers d’interface propres à Comics ne sont pas modifiés par ces changements Vidéo.

## Fonctionnalités joueur présentes

- Catalogue distant avec affiches personnalisées verticales 2:3, catégories, collections, favoris, historique, shorts et vidéos longues.
- Une affiche ouvre la fiche détaillée avant lecture. Elle présente l’affiche, le titre, le résumé, la durée, la date de publication, la progression, les favoris et les chapitres uniquement lorsqu’ils existent.
- Sélecteurs audio et sous-titres utilisables sur la fiche; l’option « Désactivés » est offerte pour les sous-titres. Les choix sont transmis au lecteur, où ils restent modifiables.
- Boutons « Regarder », « Reprendre » et « Recommencer ». Progression conservée localement et synchronisée par identité via le Worker, avec sauvegarde de fermeture `keepalive`.
- Sélection des pistes HLS/DASH et annexes; qualité automatique et choix manuel uniquement parmi les variantes réellement détectées. Pas de plafonnement codé à 480p ni de qualité fictive.
- Lecture, navigation temporelle, vitesse, plein écran, Picture-in-Picture et personnalisation des sous-titres conservés.
- Navigation indépendante Vidéo : retour en haut à gauche, accueil principal à droite, sans barre transversale entre modules.

## Administration et chaîne média

- Administration protégée pour l’import des sources/flux, métadonnées, affiches, pistes et sous-titres. Aucun import, conversion ou accès à une bibliothèque personnelle dans l’interface joueur.
- Compression MP4 H.264/AAC et transcodage HLS H.264 avec audio AAC en renditions multilingues partagées entre qualités.
- Échelle HLS adaptée à la source : 1080p, 720p, 480p si présents; 1440p et 2160p seulement si la source les permet; résolution verticale native conservée entre paliers; aucune mise à l’échelle artificielle.
- Whisper.cpp, Argos Translate et Piper sont documentés et intégrés comme outils de préparation. Leur exécution documentée reste locale; aucun traitement de film complet par ces outils n’a été qualifié.
- CI synthétique : encode une source 1080p avec deux pistes audio et valide le MP4, les renditions audio HLS, les qualités 1080p/720p/480p, les segments et les limites de l’échelle.

## CI observée sur la tête `7ab4e4ba08020e4fcd6ee1320c90f1ac97ee57e0`

- LoSP Video tooling #52875233181 : succès.
- LoSP Media checks #52875233200 : succès, y compris les tests de l’interface Vidéo et les vérifications Worker.
- Guest LoSP access checks #52875233183 : succès.
- Qualify data publications #52875233266 : succès.
- Validate unified season history PR #52875233255 : échec, 76/80 tests réussis. Quatre assertions historiques échouent dans `tests/season-history.test.mjs` avec « Invalid or duplicate season rank ». Le fichier ne fait pas partie des changements de #809; ce contrôle n’évalue pas une fonctionnalité vidéo.

## Prévisualisation commune

- URL : https://losp-media-preview.deliriousfan7.workers.dev/
- Vérification Cloudflare API le 31 décembre à 01:11 UTC : Worker `losp-media-preview`, version `9f6db225-ced1-43e4-9b90-7e6e2d961dd2) active à 100 %, déploiement `3110d679-815d-46a4-aaa2-a6caf2dc334a`.
- Binding R2 `MEDIA_BUCKET` vers `losp-media`; les prévisualisations de versions sont désactivées.
- La protection Access OTP réservée au propriétaire et les bindings communs ont été vérifiés lors du déploiement précédent. Le code publié de #809 n’a pas changé depuis cette version 24.
- Le stockage R2 constaté précédemment contenait 15 objets, environ 5,95 Mo; le plafond applicatif est de 3,9 Go. Cette capacité peut accueillir une démonstration isolée si le total reste sous les plafonds, mais pas la vidéothèque réelle entière.

## Recette réelle et limites restantes

- Sintel sous CC BY 3.0 est identifié comme contenu de démonstration légal possible, avec version 1080p, sous-titres FR/EN et piste musique/effets sans dialogues. Aucun paquet Sintel n’a été importé ni publié dans le catalogue LoSP.
- La CI prouve la compression et le transcodage sur un média synthétique uniquement. Elle ne prouve pas une transcription, traduction ou génération de doublage sur le film.
- Aucun pipeline distant gratuit et sécurisé n’est actuellement câblé entre le stockage LoSP, un runner cloud et le stockage de sortie. Aucun secret ou transfert de média n’a été exposé pour contourner ce manque.
- Aucun test de lecture authentifié sur Safari physique iPhone/iPad n’a été réalisé. Les tests Node et CI ne remplacent pas cette recette.

## Prochaines actions

1. Finaliser avec LoSP Media un chemin temporaire, privé et plafonné pour exécuter les préparations sur runner cloud gratuit et téléverser le résultat vers le stockage distant sans artefacts publics ni coût imprévu.
2. Préparer Sintel en brouillon privé : HLS multirésolution, anglais d’origine, piste française doublée, sous-titres FR/EN, affiche, attribution CC BY 3.0; valider chaque fichier avant publication.
3. Vérifier la synchronisation des pistes sur le film complet, les requêtes de navigation temporelle et la reprise.
4. Recetter la fiche et le lecteur sur Safari iPhone/iPad et Android Chrome et consigner le résultat réel.
