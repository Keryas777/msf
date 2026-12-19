# Santé des données des membres

L'accueil lit les dates de capture dans member-data-freshness.json et le
périmètre fourni par le Roster Service. La fraîcheur indique les sources déjà
publiées sur GitHub pendant les dernières 24 heures. Le détail indique les
sources les plus anciennes et les connexions à vérifier.

Une alliance en attente de première connexion est exclue du dénominateur.
Une connexion perdue est signalée séparément. La couverture des consentements
et l'état des publications sont disponibles dans l'administration.


Les publications utilisent le contrôle de mise à jour de Git et une reprise
sur les commits candidats conservés. Voir data-publications.md pour les
conflits, les limites et la reprise. La réconciliation R2 vérifie les
checkpoints et les dates de capture.

## Qualification du 19 décembre 2026

Les exécutions Fetch Teams 1758, 1759 et 1760 ont produit 58 équipes puis
échoué au push sur une référence dépassée. Les exécutions 1758 et 1759 ont
attendu environ neuf minutes avant le démarrage effectif du job. Le groupe
main-data-writer couvrait aussi la collecte et le calcul des capacités.
Le roster 768 a réussi après 9 min 50 s d'attente et 2 min 21 s de job.
Le rebuild 1012 utilisait le même groupe et a réussi. Le détail de l'attente
runner versus groupe n'est pas isolable avec les seuls horodatages du job.

La PR 783 mutualise la publication et retire le groupe global des collectes.
Fetch Teams 1762 a publié le commit 5293110cf4e52280943199f640e13f2b47c8910d.
La lecture de main confirme 58 équipes. Les checkpoints de Poséidon et des
deux Endgame sont présents. Les reprises ont utilisé les archives existantes.

La PR 272 ajoute le renouvellement et les détails de contention du verrou de
réconciliation. Le verrou de collecte et celui de réconciliation utilisent des
objets distincts. Aucune causalité avec la file GitHub n'est établie.
Les journaux antérieurs au déploiement comptaient 36 passages busy parmi
176 réconciliations observées sur la période interrogée. La stabilité reste en
qualification partielle jusqu'à plusieurs cycles de production sans blocage
durable, avec contrôle des tags en attente et des refus de push.

Les anciens runs Pages 6103 et 6099 sont encore affichés en cours. Leurs jobs
sont annulés sans heure de démarrage. Aucun lien causal avec les attentes
actuelles n'a été établi.
