# Publication des données sur main

Les workflows de collecte produisent et valident leurs fichiers sur une copie de
main obtenue au démarrage du job. Les qualifications de PR conservent leur
référence de PR. Le script `scripts/lib/publish-main.mjs` conserve le commit
candidat dans un tag privé par convention de nommage
`losp-publication/<run>-<attempt>` avant de tenter sa publication. Le dépôt
étant public, ces tags contiennent uniquement des données déjà approuvées pour
publication. Aucun secret ni reçu privé ne doit être ajouté aux fichiers indexés.

Le script relit main à chaque tentative et applique uniquement les fichiers du
candidat dont la version distante reste identique à la base. Il fusionne les
dates de fraîcheur par alliance et champ et refuse une capture plus ancienne
que celle déjà publiée.
Pour Teams, un conflit relit la feuille avant de publier. Les autres conflits
sur un même fichier restent conservés dans le tag pour examen. Cinq tentatives
de push sans force sont autorisées. Le commit distant est vérifié avant la
suppression du tag. Le workflow de reprise relit les tags toutes les 15 minutes.
Une interruption avant la création du tag est reprise automatiquement pour
les imports R2 admissibles par le workflow Recover interrupted R2 imports.
Le rejeu relit les reçus privés existants, selon les autorisations du workflow
source. Il est limité à trois tentatives au total, au même jour UTC et à six
heures après création. Une référence déjà conservée relève du récupérateur
habituel. Les échecs hors fenêtre restent à examiner. Pour une source éphémère
sans reçu, le candidat local reste vulnérable avant son transfert vers le tag. Les limites et autorisations de publication
métier restent applicables.

## Concurrence et exploitation

Les collectes ne partagent plus un groupe GitHub global. Les pushes concurrents
utilisent le contrôle de fast-forward de Git. Les conflits réels et les
échecs du workflow de reprise demandent une vérification des tags conservés.
Les journaux donnent l'heure de mise en attente, chaque tentative et la
confirmation. Les heures de création, démarrage du job et fin de l'API Actions
permettent de mesurer l'attente totale. Le détail de l'attente d'un runner et
celle d'un groupe ne sont pas toujours distinguables par cette API.

Les workflows de branches de travail (fixtures, OpenCV, onboarding et mesures
War Counter) gardent leur destination existante. Les publications depuis une
branche de travail ne doivent jamais être redirigées automatiquement vers main.
Les verrous Durable Objects du Worker sont indépendants des groupes Actions.

## Audit des écritures — qualification du 19 décembre 2026

Inventaire des appels au publieur dans les workflows du dépôt. Les branches de
qualification conservent leur référence et leur destination. Les groupes
ci-dessous sont déclarés dans le YAML, avec leurs expressions non évaluées.
Les groupes de déploiement ne protègent pas les publications de données.

| Workflow | Checkout et destination | Groupe de concurrence |
| --- | --- | --- |
| archive-guest-season-history.yml | main / référence PR protégée si applicable | aucun |
| build-roster-evolution-summaries.yml | main / référence PR protégée si applicable | aucun |
| build-war-counter-opencv-minimal.yml | main ou branche courante | aucun |
| cosmic-season.yml | main / référence PR protégée si applicable | aucun |
| build-war-index.yml | main / référence PR protégée si applicable | aucun |
| build-war-counter-signatures.yml | main ou branche courante | build-war-counter-references-$&#123;&#123; github.ref }} |
| fetch-iso-reco.yml | main / référence PR protégée si applicable | aucun |
| optimize-watermark.yml | main ou branche courante | aucun |
| fetch-characters.yml | main / référence PR protégée si applicable | aucun |
| merge-rosters.yml | main / référence PR protégée si applicable | aucun |
| infos.yml | main / référence PR protégée si applicable | aucun |
| fetch-teams.yml | main / référence PR protégée si applicable | aucun |
| fetch-joueurs.yml | main / référence PR protégée si applicable | aucun |
| pull-alliance-season-ranks-r2.yml | main / référence PR protégée si applicable | aucun |
| pull-alliance-standings-r2.yml | main / référence PR protégée si applicable | aucun |
| publish-events-r2.yml | main / référence PR protégée si applicable | aucun |
| publish-guest-joueurs.yml | main / référence PR protégée si applicable | aucun |
| pull-infos-r2.yml | main / référence PR protégée si applicable | aucun |
| pull-rosters-r2.yml | main / référence PR protégée si applicable | aucun |
| publish-guest-evolution.yml | main / référence PR protégée si applicable | $&#123;&#123; github.event_name == 'pull_request' && format('pr-{0}-{1}', github.workflow, github.event.pull_request.number) \|\| format('publish-{0}-{1}', github.workflow, github.run_id) }} |
| refresh-dd-character-traits.yml | main / référence PR protégée si applicable | aucun |
| rebuild-msf-capabilities.yml | main / référence PR protégée si applicable | aucun |
| snapshot-rosters.yml | main / référence PR protégée si applicable | aucun |
| snapshot-arena.yml | main / référence PR protégée si applicable | aucun |
| update-msf-capabilities.yml | main / référence PR protégée si applicable | $&#123;&#123; github.event_name == 'pull_request' && format('pr-{0}-{1}', github.workflow, github.event.pull_request.number) \|\| format('publish-{0}-{1}', github.workflow, github.run_id) }} |
| update-msf-release-history.yml | main / référence PR protégée si applicable | $&#123;&#123; github.event_name == 'pull_request' && format('pr-{0}-{1}', github.workflow, github.event.pull_request.number) \|\| format('publish-{0}-{1}', github.workflow, github.run_id) }} |
| update-war-season-rules.yml | main / référence PR protégée si applicable | aucun |
| update-msf-magneticzero.yml | main / référence PR protégée si applicable | $&#123;&#123; github.event_name == 'pull_request' && format('pr-{0}-{1}', github.workflow, github.event.pull_request.number) \|\| format('publish-{0}-{1}', github.workflow, github.run_id) }} |
| update-war-counters.yml | main / référence PR protégée si applicable | aucun |
| update-team-recommendations.yml | main / référence PR protégée si applicable | aucun |
| war-data.yml | main / référence PR protégée si applicable | aucun |
| war-counter-r5-embedding-benchmark.yml | main ou branche courante | aucun |
| write-roster-history.yml | main / référence PR protégée si applicable | aucun |
| vendor-war-counter-opencv-js.yml | main ou branche courante | aucun |

Les workflows `import-war-counter-r5-fixture` et
`register-guest-alliance` poussent vers des branches dédiées, jamais main.
Les variantes de travail de `build-war-counter-opencv-minimal`,
`build-war-counter-signatures`, `optimize-watermark`,
`war-counter-r5-embedding-benchmark` et `vendor-war-counter-opencv-js`
gardent leur branche. Le script de reprise et les workflows de qualification
ne sont pas des collecteurs. L'analyse des scripts sous scripts/ ne révèle
aucun autre appel direct à git push hors publieur.

Dans le service Worker, les workflows de validation et de déploiement ne
poussent pas sur main. Les modules de dispatch déclenchent les workflows MSF
de rosters, Infos, historique, annuaire, événements, arène, personnages et
l'intégration invitée. Leurs verrous applicatifs et reçus R2 sont distincts
des groupes Actions. Le groupe de déploiement du service est
`losp-roster-service-production-deploy`.

La collecte et les contrôles précèdent le publieur. Celui-ci n'acquiert aucun
verrou global et utilise le fast-forward Git comme contrôle atomique.
Chaque tentative actualise main. Les fichiers indépendants sont conservés.
Les conflits de contenu restent dans le tag, sauf Teams qui relit la feuille
et les métadonnées de fraîcheur qui fusionnent les champs compatibles.
Une capture plus ancienne est refusée. Une vérification d'ascendance confirme
le commit distant et signale les chemins modifiés ensuite. Une modification
ultérieure légitime peut donc rendre le contenu courant différent.

GitHub documente un maximum de 100 exécutions en attente avec `queue: max`,
et une seule avec la valeur par défaut. Une file pleine annule les nouvelles
exécutions. L'ordre dépend de l'entrée en attente. Source
https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency

Les horodatages de création et de démarrage mesurent l'attente totale.
L'API ne permet pas toujours de séparer runner et groupe. Les événements
`publication-telemetry` mesurent les tentatives et la durée du publieur.
Les verrous Cloudflare restent observés dans la télémétrie du Worker.

## Qualification et surveillance

Les tests utilisent des dépôts Git locaux indépendants, des refus de push,
des interruptions après conservation et après publication, ainsi que des
captures concurrentes et périmées. Ils ne sollicitent pas Scopely.
La reprise avant conservation est testée par simulation des réponses API.
Une campagne réelle reste nécessaire pour qualifier la durée des reprises.

Observer au moins 48 heures, quatre Fetch Teams planifiés, deux campagnes
Infos distinctes et deux campagnes rosters distinctes. Vérifier les reçus
et les données distantes, les refus et les reprises, les tags en attente et
les passages busy du Worker. Une reconstruction manuelle n'est pas exigée
pour accélérer l'observation. Réouvrir en cas de publication perdue, de
conflit non résolu, de tentatives épuisées, de données périmées, ou de busy
sur trois cycles consécutifs. Les campagnes absentes prolongent la période.

Un conflit de contenu est signalé par le code de sortie 2. Le récupérateur
conserve le candidat et pose un marqueur `losp-publication-conflict/<run>-<attempt>`.
Les cycles suivants signalent le blocage sans répéter la tentative. Après
examen et résolution du contenu, retirer les références du candidat et du
marqueur concernés. Une erreur transitoire reste admissible au cycle suivant.
