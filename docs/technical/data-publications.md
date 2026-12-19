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
dates de fraîcheur par alliance et champ en conservant la date la plus récente.
Pour Teams, un conflit relit la feuille avant de publier. Les autres conflits
sur un même fichier restent conservés dans le tag pour examen. Cinq tentatives
de push sans force sont autorisées. Le commit distant est vérifié avant la
suppression du tag. Le workflow de reprise relit les tags toutes les 15 minutes.
Une interruption avant la création du tag nécessite la reprise du workflow
source ou du reçu R2 existant. Les limites et autorisations de publication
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
