# Calendrier commun LoSP

La page Événements importe le module généré depuis le dépôt losp-roster-service. La version exacte et les empreintes SHA-256 sont dans `scripts/event-calendar-source.json`.

Pour mettre à jour le module, modifier la source du Worker, qualifier cette modification, puis renseigner son commit immuable dans le manifeste. Générer les fichiers avec `node scripts/vendor-event-calendar.mjs` et vérifier avec `node scripts/vendor-event-calendar.mjs --check --remote`.

Le catalogue public fournit la sélection de référence niveau 110 avec ses métadonnées de complétude. Le moteur classe le catalogue complet avant de sélectionner les événements et les objectifs. Les références absentes ou périmées affichent un état indisponible. Maddoxx utilise le même moteur avec la sélection personnelle du joueur.

Le rejeu anonymisé du 19 décembre donne 27 à 7 phases, 2 Postes de commandement conservés, 5 événements classiques conservés et 105 à 80 objectifs. La liste des 25 objectifs retirés figure dans le journal du dépôt Worker. Ces nombres décrivent le rejeu, pas une constante de production. La comparaison dans le jeu reste nécessaire.

Source qualifiée et fusionnée dans le Worker par la PR #273, commit `eabf8cf22a6e26d0bdf21d0c04f93860079ce47f`. Déploiement contrôlé GitHub Actions #54, exécution 50507138253.

La publication automatique du catalogue a créé le commit `e200a6ccd2c2b5b7fc793331cc11362d9a5efca1`. Le catalogue de production contient 177 entrées, 109 identifiants de référence et 16 identifiants historiques. Le rejeu donne 7 phases, 2 postes, 5 événements et 80 objectifs. La PR Worker #274 complète l’affichage des données personnelles indisponibles ou périmées.

Source finale du Worker après PR #274, commit `6946697db221ee80f2952df329b051ae76493ff8`.

Déploiement contrôlé #55 du Worker réussi, exécution 50508101649. Version active vérifiée à 100 % `3a482942-c992-4f94-abda-35af55481729`.
