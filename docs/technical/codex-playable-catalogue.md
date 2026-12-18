# Catalogue jouable — qualification

## Contrat et provenance

Le catalogue utilise les entités du graphe de combat dont le portrait porte explicitement
`player_Character: true`. Une présentation française ne constitue pas une preuve de
jouabilité. Un portrait absent ou sans indicateur reste non vérifié. Les portraits
sans entité de combat ne créent pas de fiche. Les boss et invocations restent dans
les shards techniques, avec leurs identifiants propres.

Dans les shards, `official` conserve sa signification historique de présence d'une
présentation française. `playable`, `status.kind`, `playabilitySource`,
`technicalDataAvailable`, `presentationStatus` et `presentationLanguage` distinguent
les autres dimensions. Le catalogue et la recherche utilisent `playable`.
Les compteurs `officialCharacters` et `technicalCharacters` décrivent désormais
les cartes jouables et les autres entités. `officialPresentations` compte toujours
les présentations de capacités. Le DD lit les cartes et leurs shards et conserve
les appartenances événementielles. Les identifiants des opérations restent stables.

## Présentations françaises

La réponse officielle de
`https://api-prod.marvelstrikeforce.com/services/api/getCharacterAbilities?lang=fr`
a été vérifiée par le contrôle de continuité linguistique sur 392 entrées. Son
SHA-256 brut est `ce60d6c1a51622b19ae87c5be212600074d20407c87802e2e7f640f3cc57f4a8`.
Elle contient 399 entrées. L'import ciblé a ajouté les deux capacités de
Destroyer (niveaux 7 et 5) sans modifier les présentations existantes. L'importeur
accepte désormais les kits de taille variable et préserve les types connus en
cas de réponse partielle. Les nouveaux identifiants sans données de combat
attendent leur disponibilité avant import automatique.

Bastion, MODOK et MoleMan ont des présentations officielles françaises complètes
et des portraits marqués jouables, mais aucun combat dans cet instantané. Le
blog Scopely du 8 décembre annonce leurs voies de déverrouillage, ouvertes le 11
décembre. Les noms et capacités proviennent du même endpoint officiel, sans
fiche mécanique inventée. Trois autres portraits, Deadpool2099, Doom2099 et
Punisher2099, sont également sans combat dans cet instantané. Un drapeau de
portrait ne suffit pas à confirmer leur disponibilité effective.

## Destroyer et DD

Le shard `Destroyer` conserve basic et passive, 47 opérations associées et 12
techniques. `PVE_Boss_Destroyer` reste distinct. Les effets et statistiques
indexés sont accessibles par les liens des mécaniques. La propriété brute
`can_revive` du personnage et certaines règles de perte de vie restent sans
opération dédiée. Le flag de non-résurrection de la victime d'une attaque
n'établit pas à lui seul la règle du personnage. Leur qualification demande
un chantier séparé.

Comparer une génération isolée avec la génération publiée en exécutant
`python -m scripts.qualify_msf_catalogue --candidate <explorer> --output <répertoire>`.
La commande vérifie l'inventaire SHA-256, l'identité des opérations projetées,
les six facettes Appuis, la classification et les traits DD existants.
Le workflow de qualification construit deux fois et conserve les preuves.
Aucun manifeste public n'est écrit par cette qualification.

## Échec après #777

Le run https://github.com/Keryas777/msf/actions/runs/50270767440 signale un
workflow YAML invalide avant création des jobs. À la ligne 127 de
`update-msf-capabilities.yml`, des séquences littérales `\\n` réunissaient
deux étapes. Le fichier était déjà identique avant la fusion de #777, et la
malformation était présente dans l'historique de #660. La correction rétablit
les lignes YAML. L'actualisation quotidienne et les futurs déclenchements
étaient empêchés par cette erreur de syntaxe. Aucun lancement de publication
n'a été demandé.

Le diagnostic historique et son audit restent dans
`docs/technical/codex-destroyer-diagnostic/`. Ils décrivent la situation avant
cette correction.

## Qualification de la candidate isolée

Le rapport exhaustif des compteurs est conservé dans
`codex-playable-catalogue-qualification.json`. La candidate
`sha256:eba48524e30ce2079c916d9de653866405c6c43b82957b2d30f1393879efbd1e`
ajoute uniquement Destroyer au catalogue et au DD. Les 392 autres ensembles
de traits sont identiques. Les 16 010 opérations projetées restent identiques.
Les six facettes Appuis conservent leurs occurrences. Le volume passe de
67 263 887 à 67 354 284 octets, soit 90 397 octets supplémentaires.

Les parcours mobiles Chromium et WebKit ont été exécutés localement sur la
candidate, avec recherche, deux capacités, rechargement, retour et séparation
des variantes PvE. WebKit automatisé ne constitue pas un test sur iPhone
physique. Le workflow conserve les captures et rapports de chaque exécution.
