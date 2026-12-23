# Réconciliation des sorties et des reworks — 23 décembre 2026

## Incident

Le dernier changement publié du registre et de la chronologie avant correction
est le commit `fd2e15cba656` du 7 novembre à 01:17:28 UTC. Le dernier passage
réussi avant correction est [le 19 décembre](https://github.com/Keryas777/msf/actions/runs/50556617744).
Il ne publiait aucun changement. Les sources de capacités n'ont été publiées
de nouveau que le 20 décembre, puis le 22 décembre. Les neuf échecs du 20 au
22 décembre signalent « Unexpected mass change: refusing update », dont
[le dernier échec](https://github.com/Keryas777/msf/actions/runs/51150663608).
Le contrôle de masse bloquait la publication avant la commande Git.

L'ancien format représentait certains booléens par des chaînes dans le nouveau
format et ajoutait une condition commune DimensionalArenaExhausted. La
comparaison brute classait 144 personnages en rework, au-delà du seuil de 45.
L'audit conserve les empreintes avant et après. 558 champs correspondent aux
changements de représentation reconnus. 24 personnages ont d'autres écarts à
examiner. Ces écarts ne constituent pas tous des reworks.

L'incident YAML des capacités est corrigé dans main. Les commits des sources
brutes du 20 et du 22 décembre établissent que les collecteurs ont repris.
Les empreintes utiles sont identiques entre ces deux publications. L'incident
YAML explique une interruption antérieure des sources, tandis que le refus
de masse explique les échecs du suivi après leur reprise.

## Réconciliation nominative

Le catalogue contient 542 entités, les capacités 533. Le registre initial en
comptait 518. Ces ensembles ont des périmètres différents. Parmi les 399
personnages jouables du catalogue, sept n'avaient pas de sortie documentée.

| Identifiant | Nom | Roster publié avant correction | Registre initial | Traitement |
| --- | --- | --- | --- | --- |
| Bastion | Bastion | 204 | absent | Recrutement annoncé le 11 décembre |
| MODOK | M.O.D.O.K. | 235 | absent | Recrutement annoncé le 11 décembre |
| MoleMan | Homme-taupe | 202 | absent | Recrutement annoncé le 11 décembre |
| Destroyer | Destructeur | 193 | présent | Présence constatée au plus tard le 29 novembre, date de sortie inconnue |
| Deadpool2099 | Deadpool 2099 | 0 | absent | Annoncé pour janvier 2027 |
| Doom2099 | Fatalis 2099 | 0 | absent | Annoncé pour janvier 2027, jour inconnu |
| Punisher2099 | Punisher 2099 | 0 | absent | Annoncé pour janvier 2027 |

Les sept figurent dans le catalogue et les capacités. Les nombres de rosters
sont des observations de possession dans les fichiers publics, pas des dates
de sortie. Le blog du [8 décembre](https://marvelstrikeforce.com/en/updates/blog-update-12-8-26)
et celui du [4 décembre](https://marvelstrikeforce.com/en/updates/blog-update-12-4-26)
documentent le début du recrutement des trois Acolytes. Le
[30 novembre](https://marvelstrikeforce.com/en/updates/blog-update-11-30-26)
annonce aussi les reworks de Fatalis et Kang. Le jour d'activation de ces
reworks reste inconnu.

Pour le Destructeur, le [23 octobre](https://marvelstrikeforce.com/en/updates/blog-update-10-23-26)
documente une nouvelle distribution de fragments le 27 octobre. Une
[archive du 29 novembre](https://github.com/Keryas777/msf/blob/6a020f4e85af10fab77b16257f95fc56a5a2a740/docs/data/roster-history/players/defelgar/2026-11-29.json)
atteste sa possession. La date de premier recrutement reste inconnue.

L'équipe Lost in Time et les reworks d'Iron Man et Spider-Man 2099 sont annoncés
pour janvier dans les blogs du [17 décembre](https://marvelstrikeforce.com/en/updates/blog-update-12-17-26)
et du [18 décembre](https://marvelstrikeforce.com/updates/blog-update-12-18-26).
Ils restent en attente. Les autres écarts de capacités nécessitent une
vérification individuelle dans les sources officielles.

## Qualification

Le suivi conserve les années déjà auditées, les anciennes empreintes et le
seuil de sécurité. Les passages répétés sur les mêmes données ne modifient plus
le registre ni la chronologie. Les tests couvrent les données tardives, les
annonces, les événements planifiés, les reworks et l'absence de doublons.

Les trois contrôles indépendants de la PR 799 avaient déjà échoué.
[Classements](https://github.com/Keryas777/msf/actions/runs/51170299549) et
[historique des saisons](https://github.com/Keryas777/msf/actions/runs/51170299506)
présentaient notamment des écarts de calendrier, de bandes et de rangs.
Le [contrôle de l'historique des personnages](https://github.com/Keryas777/msf/actions/runs/51170299511)
signalait les libellés de capacités Spécial et Passif, désormais harmonisés.
Les défauts des deux autres chantiers restent indépendants.

## Captures ISO examinées

Les captures historiques examinées de Defelgar, Éki et Keryas ne contiennent
pas le niveau de classe actif. Pour Keryas I, Kang conserve Attaquant violet
entre le 29 novembre et le 6 décembre, tandis que le maximum passe de 13 à
15. Le déblocage est donc présenté séparément, sans déduire le niveau équipé.
Pour Éki, Kang passe de 14 à 16 dans le maximum, mais la couleur historique
est vide. Pour Bastion, les captures du 20 décembre examinées contiennent
parfois la classe sans couleur. Les données manquantes restent inconnues.
Les nouvelles captures conserveront le niveau de classe et l'état explicitement
non équipé lorsque ces champs sont présents dans le roster.
