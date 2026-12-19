# Codex MSF — Diagnostic Destroyer

État étudié : main après fusion de #777, 5e6f19bd07ffa2db106b5e6c4b066991da123450.
Aucune correction fonctionnelle, reconstruction publique ou modification DD effectuée.

## Reproduction

Depuis une copie du dépôt à ce commit, réunir les fichiers de la génération active de l’explorateur dans une archive ZIP contenant un seul répertoire de génération (avec characters.json et characters/*.json). Exécuter :

```bash
python audit.py /chemin/vers/le/depot /chemin/vers/generation.zip /chemin/vers/resultats
```

Le script ne modifie aucun fichier du dépôt. classification.csv croise les identifiants de toutes les sources, y compris les portraits absents des données brutes. summary.json liste les différences. Les résultats joints proviennent de la génération active sha256-2e5f0fc9c2943d435206e7deda3dac22d0d796217b99031108423a486f7c48e1 et des sources brutes correspondantes.

## Classification

526 entités brutes et shards, 539 portraits, 392 présentations françaises et 392 cartes. Parmi les shards, 392 sont jouables avec official=true, et un est jouable avec status.kind=official et official=false. Les 133 autres comprennent 51 invocations, 36 variantes et 46 entités. Le filtre DD accepte 393 shards. Les 396 portraits marqués jouables comprennent trois identifiants sans données brutes ni présentation : Bastion, MODOK, MoleMan. Leur jouabilité effective et leur disponibilité doivent être vérifiées sur une source plus récente. Aucun personnage du catalogue n’a un portrait marqué non jouable dans cet instantané.

Dans builder.py, _validate_sources construit official depuis les présentations françaises. playable provient de player_Character, avec repli sur la présence d’une présentation quand le drapeau est absent. _entity_status utilise la jouabilité. Le catalogue est rempli uniquement si character_id in official. Destroyer n’a pas de présentation française dans ce fichier et ne reçoit donc pas de carte, alors que son shard indique playable=true et status.kind=official. official=false signifie ici absence de présentation, pas non-jouabilité. Aucune exigence de nombre minimal de capacités dans ce filtre. La validation parcourt les types présents dans abilityKit et vérifie leur contenu. Les 392 kits présents ont 360 configurations à quatre types et 32 à trois types.

La recherche contient une entrée entity pour Destroyer et son shard est accessible par route directe. L’index des mécaniques contient aussi des résultats pour lui. La page catalogue et le générateur DD utilisent toutefois characters.json, qui l’omet.

## Variantes et historique

Destroyer et PVE_Boss_Destroyer existent simultanément dans les sources, avec des portraits différents. Le premier a player_Character=true et cinq traits bruts (Villain, Cosmic, Mystic, Brawler, Asgard). Le second a player_Character=false et ajoute Mythic. Les données de base diffèrent. Le boss invoque des variantes et utilise Rage, alors que la version jouable contient Charged, les seuils 75/25 et une jauge conditionnelle à 5 %. Les variantes PVE_Executioner_DestroyerBoss, PVE_Hela_DestroyerBoss, PVE_LokiTeen_DestroyerBoss, PVE_Odin_DestroyerBoss et PVE_Sylvie_DestroyerBoss sont non jouables et possèdent d’autres kits. Le nom partagé ne suffit pas à les fusionner.

Le billet officiel Scopely du 24 septembre annonce Fallen Asgard, le boss et son déverrouillage comme personnage. Il décrit une seule capacité active pour le jouable. La page officielle anglaise fournit Visor Blast et Enchanted Armor et indique une vitesse de 123 pour le jouable. Les sources conservées ne prouvent pas une migration d’identifiant chez Scopely. Les deux identifiants sont absents des instantanés bruts examinés de juillet à septembre, présents ensemble dans celui du 8 octobre. Les portraits apparaissent ensemble dans le changement du 25 septembre. Les empreintes basic/passive/traits du jouable restent identiques dans les instantanés examinés d’octobre à novembre. Le boss présente une variation intermédiaire en octobre. La présentation française locale ne contient aucun des deux dans les versions examinées.

## Capacités et index

Le shard jouable contient basic et passive, sans special ni ultimate. Les deux noms affichés sont des libellés de repli, les textes et niveaux maximaux officiels sont absents. Les identifiants sont abl_e2a657a8717c1eda et abl_964193d17ad40afa. Les données brutes du basic contiennent une progression ability_damage_pct allant jusqu’à 1000, des conditions Charged/AbilityBlock et une application AssistNow au niveau d’indice 3 sur une cible alliée Cosmic aléatoire limitée à 1. La passive comporte on_start, seuils 75 et 25 et on_turn ennemi. can_revive=false est présent dans le brut. Les restrictions de mode utilisent AVA et GRAND_TOURNAMENT. Les observations du jeu fournies par l’utilisateur complètent les textes, sans créer de texte officiel dans les données.

59 opérations normalisées sont associées à cet identifiant, dont 36 au basic, 11 au passive et 12 sans type de capacité (10 safety, 2 passive_visuals). Le moteur indexe notamment action-assist et assist-now, action-turn-meter, barrier, deathproof, generic-buffs, generic-debuffs, do-t, defense-up, charged et attack-damage. Les opérations de barrière, soin, effets et jauge existent. Les propriétés can_revive et max_hp_pct_suffered_offset ne disposent pas d’opération dédiée dans cette extraction des opérations. Le flag victim_cant_revive d’une attaque concerne sa victime et ne remplace pas can_revive du personnage. Une présentation officielle et la qualification des propriétés restantes sont des sujets distincts de l’inclusion au catalogue.

## DD

build_dd_character_traits.py parcourt les cartes du catalogue puis lit les shards et ajoute les traits événementiels aux seules entrées retenues. Le fichier conservé avant reconstruction comporte 393 entrées, dont Destroyer avec Asgard, Brawler, Cosmic, Mystic, Villain et SPB_05_Omega. La reconstruction avec le catalogue publié donne 392 et supprime uniquement Destroyer. Le correctif #669 a restauré ses traits et accepté le statut explicite, mais n’a pas changé la source d’itération. Le scénario D2 de Limbo précédent montre une éligibilité inconnue si Destroyer est le cinquième cosmique et manque au référentiel. La restauration simulée du référentiel antérieur rétablit l’information. Aucune écriture DD effectuée.

## Architecture proposée pour validation

Construire le catalogue des personnages à partir d’une classification explicite des entités jouables vérifiées, indépendamment de la présence d’une présentation. Conserver séparément le statut de présentation et les références aux capacités existantes. Ne générer aucun texte ni capacité manquants. Vérifier les trois portraits sans brut avant de leur attribuer une fiche mécanique. Garder les boss et variantes dans les shards techniques, sans rapprochement par nom.

Après cette correction, vérifier si le DD se reconstruit naturellement. Étudier une protection indépendante qui parcourt l’inventaire vérifié des shards et contrôle les écarts avec le catalogue, avec erreur explicite en cas de divergence et conservation des appartenances événementielles. Toute évolution du contrat et publication nécessite validation.

Tests proposés : kits de tailles 0, 1, 2, 3, 4 et davantage sans types fictifs, présentation tardive, changement de jouabilité, variantes partageant le nom, identifiants stables, cas sans brut, recherche et routes, résultats mécaniques, réconciliation des catalogues, DD et scénario Limbo. Tester la génération isolée et comparer les opérations et les empreintes des données avant toute publication.

## Références

- https://github.com/Keryas777/msf/pull/777
- https://github.com/Keryas777/msf/commit/11ad02d55b3f7c0e8a75dbc991c8d886dac62b10
- https://github.com/Keryas777/msf/blob/5e6f19bd07ffa2db106b5e6c4b066991da123450/scripts/msf_capabilities_explorer_builder/builder.py
- https://github.com/Keryas777/msf/blob/5e6f19bd07ffa2db106b5e6c4b066991da123450/scripts/build_dd_character_traits.py
- https://marvelstrikeforce.com/updates/blog-update-9-24-26
- https://marvelstrikeforce.com/en/characters/Destroyer

## PR 777 et qualification

HEAD synchronisé 4b0f05b311b79c19aeac38f990484893b2ff22d5. Fusion GitHub réussie en 5e6f19bd07ffa2db106b5e6c4b066991da123450. Le diff propre à la PR ne contient que .github/workflows/rebuild-msf-capabilities.yml. La modification concurrente de team-recommendations.json est étrangère à la PR. Le workflow de reconstruction est déclenché manuellement et n’a pas été lancé.

Validation locale du bloc de contrôle exact du HEAD sur les données publiées correspondantes : 554 modifications directes (335 augmentations, 207 réductions, 12 contextuelles), 109 contrôles (50/24/35), 663 occurrences et 9 facettes. Les tests Python de jauge (16), modificateurs de statistiques (4) et redistribution de santé (15) réussissent. Aucune exécution Actions n’est enregistrée pour le HEAD avant fusion. Le connecteur signale après fusion un échec du run 50270767440 nommé update-msf-capabilities ; aucun job n’a été retourné, la cause n’est pas établie. Le manifeste publié est inchangé. Aucun lancement manuel ou relancement de publication effectué.
