# Maddoxx phase 3 — Continuité

Le planificateur personnel est hébergé par le Worker de [losp-roster-service](https://github.com/Keryas777/losp-roster-service). Son interface reste statique et utilise JavaScript sans framework. Les données personnelles restent protégées par OAuth.

## Décisions validées

- Les onglets sont À faire, Événements et Récompenses. L’inventaire est accessible par une tuile.
- La planification est intégrée à la fiche de chaque événement. Le prochain palier de l’analyse et le palier visé de la planification ont des rôles distincts.
- Les améliorations possibles, recommandées et planifiées restent distinctes. Seul un choix explicite ajoute une amélioration à À faire.
- Les actions et dépenses communes sont mutualisées. Les soldes inconnus restent inconnus. Les choix sont conservés localement par compte OAuth et les améliorations terminées sont confirmées par le roster.

## Références

La [PR #311](https://github.com/Keryas777/losp-roster-service/pull/311) a été fusionnée au SHA `3d9bd284f7b9c4e7dde2f25e0b1531a1dcaeb9a8`. La [publication contrôlée](https://github.com/Keryas777/losp-roster-service/actions/runs/51111297516) a confirmé la V406 à 100 % lors du contrôle du 22 décembre 2026.

La [documentation de continuité du service](https://github.com/Keryas777/losp-roster-service/blob/main/docs/maddoxx-phase3-20261222.md) décrit le moteur, les sources, les limites, le cas Yelena et les tests. La validation physique iPhone reste à réaliser. La [PR #739](https://github.com/Keryas777/msf/pull/739) reste en brouillon.
