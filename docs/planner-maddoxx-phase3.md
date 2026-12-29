# Maddoxx phase 3 — Continuité

Le planificateur personnel est hébergé par le Worker de [losp-roster-service](https://github.com/Keryas777/losp-roster-service). Son interface reste statique et utilise JavaScript sans framework. Les données personnelles restent protégées par OAuth.

## Décisions validées

- Depuis V3.1, les onglets sont À faire, Événements, Récompenses et Inventaire. À faire s’ouvre par défaut.
- La planification est intégrée à la fiche de chaque événement. Le prochain palier de l’analyse et le palier visé de la planification ont des rôles distincts.
- Les améliorations possibles, recommandées et planifiées restent distinctes. Seul un choix explicite ajoute une amélioration à À faire.
- Les actions et dépenses communes sont mutualisées. Les soldes d’or et de noyaux peuvent être saisis dans Inventaire et conservés dans le stockage privé du service, sous le sujet OAuth vérifié. Les choix restent locaux par session OAuth. Les améliorations terminées sont confirmées par le roster.

## Références

La [PR #311](https://github.com/Keryas777/losp-roster-service/pull/311) a été fusionnée au SHA `3d9bd284f7b9c4e7dde2f25e0b1531a1dcaeb9a8`. La [publication contrôlée](https://github.com/Keryas777/losp-roster-service/actions/runs/51111297516) a confirmé la V406 à 100 % lors du contrôle du 22 décembre 2026.

La [documentation de continuité du service](https://github.com/Keryas777/losp-roster-service/blob/main/docs/maddoxx-phase3-20261222.md) décrit le moteur, les sources, les limites, le cas Yelena et les tests. La validation physique iPhone reste à réaliser. La [PR #739](https://github.com/Keryas777/msf/pull/739) reste en brouillon.

## V3.1 — 23 décembre 2026

La [PR technique #314](https://github.com/Keryas777/losp-roster-service/pull/314) apporte l’individualisation des actions, la reconnaissance des équipes et rôles, le classement par échéance, le halo à moins de 24 heures et les vues exclusives. La progression collective inconnue reste masquée. Les détails et limites figurent dans la [continuité du service](https://github.com/Keryas777/losp-roster-service/blob/main/docs/maddoxx-v31-20261223.md).

Le sujet OAuth vérifié ne prouve pas à lui seul l’unicité du joueur MSF. La validation physique iPhone reste nécessaire. La PR #739 demeure en brouillon.

## V3.2 — objectifs et récompenses directes

Le candidat du service LoSP conserve les identifiants officiels des ressources et sépare récompenses d’objectif, points de phase et récompenses de palier. Le référentiel MSF reste la source commune des noms et illustrations. Les ressources absentes ne sont pas identifiées par leur couleur. Aucun nouvel identifiant ni visuel n’est ajouté sans preuve officielle.

La couverture des archives, les règles de récurrence, les limites économiques et la qualification figurent dans `docs/maddoxx-v32-20261223.md` du dépôt losp-roster-service. La publication du candidat reste à qualifier.

## V3.2 — qualification privée complémentaire

La [PR #319](https://github.com/Keryas777/losp-roster-service/pull/319)
reste en brouillon. Sa [qualification complémentaire](https://github.com/Keryas777/losp-roster-service/blob/work/maddoxx-v32-20261223/docs/maddoxx-v32-finalisation-20261223.md)
décrit la couverture des archives, les limites des récompenses et des
récurrences, le financement séquentiel et les conditions de prévisualisation.
Aucune publication du candidat n’a été effectuée. La V408 était active au contrôle initial. La prévisualisation privée exige une vérification des
quotas, de l’isolation et du parcours OAuth, puis l’accord du propriétaire.

## V3.2 — dernier contrôle de production

La V410 est active à 100 % lors du dernier contrôle du 23 décembre,
version Cloudflare `71fc040a-0d17-45f6-bd2b-23a2c9ee50ee`, commit
`1fafb55dcae33e491ce73eebbe62ff51a360f0b7`. Cette publication relève
de la PR #322 de l’Explorateur Scopely. Maddoxx V3.2 reste en brouillon.
La [qualification complémentaire](https://github.com/Keryas777/losp-roster-service/blob/0b0026bc25fab8c66e398d37bea7eb6a771a341d/docs/maddoxx-v32-finalisation-20261223.md)
documente les limites et les mesures.
