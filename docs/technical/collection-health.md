# Santé des données des membres

L'accueil lit les dates de capture dans member-data-freshness.json et le
périmètre fourni par le Roster Service. La fraîcheur indique les sources déjà
publiées sur GitHub pendant les dernières 24 heures. Le détail indique les
sources les plus anciennes et les connexions à vérifier.

Une alliance en attente de première connexion est exclue du dénominateur.
Une connexion perdue est signalée séparément. La couverture des consentements
et l'état des publications sont disponibles dans l'administration.

Les workflows partageant main-data-writer utilisent queue: max. GitHub peut
mettre en attente jusqu'à 100 exécutions. La réconciliation R2 du Roster
Service vérifie également les checkpoints et réessaie les publications
interrompues dans la limite de la rétention. Les dates de publication ne
remplacent jamais les dates de capture.
