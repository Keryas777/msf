# Affichage ISO-8 dans LoSP

## Référentiel et résolution

`docs/data/iso-icons.json` contient les cinq classes et les quatre paliers. Les quinze URL Scopely restent inchangées. Les cinq images orange sont les PNG 128 × 128 fournis par le propriétaire dans `docs/assets/iso8/`. Les chemins locaux sont relatifs au catalogue.

`iso-display.js` normalise les classes et couleurs, résout l’image et fournit le libellé français, le palier, le niveau de classe actif et l’état des données. Le niveau vient de `isoClassLevel` lorsqu’il est présent. `isoMax` reste le maximum débloqué et ne détermine ni la couleur équipée ni le niveau actif. Une donnée absente reste inconnue.

## Usages

| Vue | Fichiers | Traitement |
| --- | --- | --- |
| Classements et équipes | `app.js`, `index.html` | Fenêtre de détail et catalogue commun |
| Fiche joueur et roster | `joueur.js`, `joueur.html` | Badge commun à partir du roster sélectionné |
| ISO-8 et recommandations | `iso.js`, `iso.html` | Classe et couleur normalisées par le module commun |
| Évolution | `evolution.js`, `evolution-visuals.js` | Couleur de la capture et même catalogue |
| Fiche personnage | `historique-personnages-profile-data.js`, `historique-personnages-profile.js` | Illustration commune dans le classement |
| Codex et guerre | `codex.js`, `war-counters.js`, `war-attack-checker.js` | Aucun rendu direct de classe ISO-8 identifié |
| Maddoxx | `losp-roster-service/public/event-planner/` | Calcul des améliorations et matrice des cristaux. Les ressources et les classes de combat restent distinctes |
| Explorateur | `losp-roster-service/src/game-iso-icons-r2.js`, `public/admin-game-iso-icons-r2.js` | Audit administratif des sources Scopely, sans badge joueur de classe |
| Classement dimensions obscures | `dd-ranking-engine.mjs` | Seuil de progression `isoMax`, sans rendu de classe |
| Cache | `sw.js` | Nouvelle version, catalogue et PNG disponibles dans le cache PWA |

## Captures vérifiées

La capture R2 du 22 décembre fournit pour Defelgar les classes suivantes. Les mêmes classes et la couleur orange figurent dans le roster publié.

| Personnage | Classe de la capture | Palier |
| --- | --- | --- |
| Hulk | Attaquant | P4 |
| Spider-Man | Fantassin | P4 |
| Blade (Puissant) | Attaquant | P4 |
| Rachel Cole-Alves | Fantassin | P4 |
| Spider-Woman (Julia) | Escarmoucheur | P4 |

Les quatre premières classes diffèrent de celles indiquées dans la demande. Les Champions de la capture conservent leur couleur violette.

Pour Éki, les lignes Crossbones et Yellowjacket contiennent Fantassin dans le roster publié, mais leur couleur est vide. Les CSV archivés le 22 décembre indiquent `orange` et `raider`, avec un niveau actif 15 et des puissances identiques aux lignes publiées. L’import antérieur à la PR #797 ne conservait pas la couleur du CSV. Le contrôle de campagne empêche de réimporter une campagne déjà publiée. La correction ciblée restaure ces deux couleurs et niveaux à partir de la capture vérifiée. Le workflow de fusion des rosters régénère l’agrégat après fusion sur main.

La validation physique iPhone reste à confirmer par le propriétaire.


## Qualification du 23 décembre

Les niveaux de classe actifs issus du CSV restent distincts du maximum débloqué.
La présentation ramène le niveau cumulatif actif à 1–5. La couleur vient du
champ de matrice équipé. Le maximum est présenté comme un déblocage lorsqu'il
progresse seul. Une capture incomplète ne prouve aucun changement de classe.

Le classement du Codex lisait les champs du personnage avant la table ISO du
roster. Il lit désormais la table ISO et utilise le référentiel commun. Pour les
rosters publiés avant la correction d'import, les champs manquants de huit
alliances ont été complétés depuis les archives R2 existantes du 22 décembre,
uniquement lorsque le joueur, le personnage, la puissance et la classe
concordaient. Les valeurs existantes sont conservées. Les autres captures
restent inchangées.

| Usage | Source et traitement |
| --- | --- |
| Joueurs, équipes et classements | Roster courant, résolution commune de la classe et de la couleur |
| Évolution | Captures historiques, comparaison du niveau équipé et du déblocage séparés |
| Codex, classement des joueurs | Roster sélectionné, illustration et niveau équipé si connus |
| ISO et recommandations | Catalogue commun, classe recommandée ou équipée selon la vue |
| Maddoxx | Ressources et coûts ISO, distincts des illustrations de classe |

Le cache PWA v35 renouvelle le catalogue et les scripts concernés. Les cinq
PNG orange restent inchangés. La validation physique iPhone relève du propriétaire.

### Comparaisons mobiles dans Évolution

Le rendu d'Évolution utilisait le filtre d'URL des matériaux de capacités
pour les classes ISO. Ce filtre rejetait les fichiers orange locaux. Les
illustrations ISO utilisent désormais les URL déjà validées par le référentiel
commun. Le filtre des matériaux reste inchangé. Le cache PWA passe à v36.

Le test mobile de bout en bout couvre les comparaisons ISO et le classement
du Codex sous Chromium et WebKit aux quatre largeurs, avec des données de test.
La validation physique iPhone reste à effectuer par le propriétaire.
