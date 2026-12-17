# Codex — qualification des appuis

## Périmètre et état de référence

Ce chantier étend le parseur, le normaliseur et l’explorateur existants. Il ne publie aucune génération et ne modifie aucune donnée brute. Les contre-attaques restent hors périmètre. Les opérations sont rattachées aux actions sources et conservent leurs références JSON Pointer.

La génération de référence est `sha256:75c31acae871033369f9497ab4c0184bad0ffda41a9550aa88dc3e04c7fe61b8`. Elle contient 526 entités, 392 personnages officiels, 1 943 capacités, 385 mécaniques et 15 763 opérations. Le manifeste public reste inchangé.

Le contrôle historique du manifeste présente un écart préexistant sur l’empreinte des portraits sources. Les octets des payloads de référence sont identiques à ceux reconstruits. Ne pas réécrire la génération historique pour corriger cette métadonnée.

## Sources et méthode

Les fichiers `raw/characters.json`, `raw/procs.json`, le catalogue officiel français et les référentiels du Codex constituent les sources. L’audit parcourt récursivement les objets et tableaux, conserve les chemins et distingue les entités via les mêmes règles et jointures exactes que l’explorateur. Une occurrence de clé peut être contenue dans une autre occurrence. Les nombres de clés ne représentent donc pas des actions exécutées.

Les formes et répartitions complètes figurent dans [codex-assist-audit.json](codex-assist-audit.json). Le flux JSONL facultatif contient chaque pointeur, sa catégorie de traitement et les identifiants des opérations associées. Les catégories techniques et les références conservées ne sont pas assimilées à des opérations exécutées.

| Structure brute | Occurrences | Interprétation retenue |
| --- | ---: | --- |
| `assist` | 1 457 | 1 283 objets vides, 174 non vides. Les formes sont examinées individuellement. |
| `passive_assist` | 111 | 106 marqueurs `nonattack`, 5 `none`. Le marqueur indique une éligibilité, sans prouver une exécution. |
| `assist_call_pct` | 70 | Appels explicites avec chance positive à au moins un niveau. |
| `assist_attack_pct` | 49 | Statistique de chance sur attaque, sous forme de modificateur ou de contrôle. |
| `assist_nonattack_pct` | 22 | Statistique hors attaque, indépendante de la précédente. |
| `AssistNow` | 54 | Applications de l’effet existant, indexées sous son identité conservée. |
| `safety` | 504 | Variantes techniques. Leur présence ne démontre pas à elle seule un appui. |
| `safety_empower` | 6 | Variantes renforcées techniques, conservées comme telles. |
| `counter` | 1 388 | Valeurs booléennes et rares structures, à distinguer d’un appel en appui. |
| `counter_empower` | 1 | Variante renforcée de contre-attaque, hors qualification des appuis. |

Le même parcours est appliqué aux définitions de `procs.json`. Il trouve un modificateur `assist_attack_pct` dans `AssistNow`. Aucun champ `can_trigger_on_assist` ou `canTriggerOnAssist` n’a été trouvé dans cet instantané. Le parcours recherche également les références textuelles et les clés contenant « assist ». Leur présence seule ne constitue pas un déclencheur démontré.

## Règles retenues

La famille `action-assist` réutilise le registre générique. Les opérations `assist_call` préservent la chance par niveau, les filtres, limites, poids et paramètres sources. Une limite ne garantit pas que ce nombre d’alliés soit appelé. Les filtres restent liés à l’entrée qui les porte. Le contexte parent conserve les conditions et les relations entre actions.

Les opérations `stat_modifier` distinguent les deux statistiques. Une progression est classée en hausse ou baisse uniquement lorsque ses valeurs non nulles ont un signe uniforme. Une progression nulle ou de signes mélangés ne produit pas de facette de hausse ou de baisse. Les valeurs et conditions restent consultables. Aucun cumul entre attaque et hors attaque n’est calculé.

Le contrôle `stat_immunity` est conservé comme contrôle de modificateur. Il ne démontre pas une interdiction générale d’appui. Aucune facette « Empêche les appuis » n’est créée sans preuve d’interdiction absolue. Une baisse de 100 % ou une valeur extrême reste un modificateur de statistique.

Le marqueur `passive_assist: nonattack` donne une opération `assist_eligibility` consultable dans les détails techniques. Il ne produit pas de présentation affirmant un appui automatique. Un champ vide, un simple indicateur `counter`, une attaque bonus ou une structure `safety` ne suffit pas à créer un appel.

L’effet `assist-now` conserve son identité. `AssistNow` contient un modificateur `assist_attack_pct` de 100 et expire avec `end_of_any_turn`. Les relations entre la mécanique et l’effet sont bidirectionnelles lorsque l’application structurée existe. Le libellé français « Appui prêt » est utilisé dans le référentiel de présentation existant. La description officielle précise l’effet sur le prochain personnage qui attaque à ce tour. Les opérations sources restent distinctes des appels directs.

## Présentation et preuve

Les statistiques de niveau personnage ne sont rattachées à une capacité pour la présentation que si le texte officiel permet un alignement unique de direction. Cet alignement est de niveau intermédiaire et ne transforme pas une statistique globale en action de phase. En cas d’ambiguïté, la source reste accessible dans les statistiques associées. Les deux statistiques sont regroupées dans la présentation uniquement lorsque leurs entrées concordent hors nom de statistique. Les occurrences restent distinctes dans les preuves.

Pour Echo, la capacité passive « Mimétisme parfait » regroupe deux opérations de baisse. Les progressions sont `[0, -50, -50, -100, -100]` pour attaque et hors attaque. La cible brute est `enemy`. La condition compte moins d’un allié correspondant au filtre `AccuracyDown`. Le texte officiel mentionne l’absence d’Aveuglement. Le filtre exact est conservé, sans inventer une cible héritée ni une équivalence plus forte que le texte et les données. La baisse maximale affichable est de 100 %. La structure `safety` d’Echo porte les valeurs maximales 200 % de dégâts, 17 % de perforation et 20 % de chance critique. Elle reste une variante technique et ne devient pas une capacité officielle d’appui.

Les appels d’Ant-Man vers Wasp et de Cable vers Deadpool gardent leurs filtres nominatifs. Captain America WWII présente notamment une entrée visant Bucky et une autre filtrée sur les alliés Invader sans `AssistNow`, avec une limite de deux. Les progressions et entrées exactes des cas demandés sont enregistrées dans le rapport de qualification.

## Résultats

La génération candidate isolée est `sha256:2e5f0fc9c2943d435206e7deda3dac22d0d796217b99031108423a486f7c48e1`. Elle contient 386 mécaniques et 16 010 opérations. Les 15 763 opérations antérieures et les contextes existants restent identiques. Les 247 nouvelles opérations comprennent 70 appels, 106 marqueurs d’éligibilité, 70 modificateurs et un contrôle de statistique. Les 37 nouveaux contextes accompagnent ces opérations. Aucun identifiant de capacité n’est supprimé.

| Facette | Occurrences | Capacités distinctes | Entités distinctes |
| --- | ---: | ---: | ---: |
| Appels | 70 | 60 | 47 |
| Augmentations | 27 | 5 | 17 |
| Réductions | 43 | 13 | 27 |
| Appui prêt | 54 | 48 | 48 |
| Éligibilité technique | 106 | 106 | 89 |
| Contrôle de modificateur | 1 | 0 | 1 |

Les capacités de statistiques globales non alignées sont comptées au niveau entité. Ces mesures ne s’additionnent pas pour obtenir le nombre de personnages distincts. Les 27 hausses se répartissent en 15 sur attaque et 12 hors attaque. Les 43 baisses comprennent 33 sur attaque et 10 hors attaque. Le contrôle de Stryfe concerne les modificateurs de statistique et ne prouve pas une interdiction absolue.

Les occurrences indexées concernent 196 entités distinctes. Le catalogue marque 146 entités officielles, 21 invocations, 18 variantes et 10 autres entités techniques. Une entité supplémentaire a le type de statut officiel sans indicateur officiel dans le catalogue. Le statut et l’indicateur restent indépendants.

Le volume des fichiers passe de 66 529 996 à 67 489 694 octets, manifeste compris, soit environ 1,44 % de plus. Le nombre de fichiers passe de 1 522 à 1 539. La navigation Chromium mobile locale a effectué 32 requêtes et reçu 845 118 octets déclarés sur le parcours complet. Ces mesures locales incluent les navigations et le rechargement du test.

[Différence des opérations et contextes](codex-assist-diff.json) et [qualification du corpus](codex-assist-qualification.json) donnent les références et valeurs exactes. Les entrées absentes du corpus d’opérations sont vérifiées dans l’audit structurel et restent préservées ou exclues selon leur preuve.

## Reproduction

Depuis la racine du dépôt, avec Python et Node installés :

```bash
python -m unittest discover -s tests -p 'test_msf_assist.py' -v
python -m unittest discover -s tests -p 'test_msf_capabilities_*.py' -v
node --test tests/codex-core.test.mjs tests/codex-static.test.mjs
python -m scripts.qualify_msf_assist --output /tmp/codex-assist-candidate --verify
```

Le répertoire de sortie doit être vide. La commande construit dans un répertoire temporaire, vérifie les octets de la seconde génération, réconcilie les opérations et contrôle les empreintes des payloads. Elle ne modifie pas les manifestes publics. Le fichier `structures.jsonl` contient l’inventaire détaillé. Les rapports JSON sont reproductibles avec les sources de la branche.

Le workflow `Qualify Codex assists` exécute les tests et conserve une archive temporaire de la génération et des preuves de navigation. Il utilise Chromium et WebKit en émulation mobile. Une validation Safari iPhone physique reste nécessaire avant publication. Aucun workflow de déploiement n’est déclenché par cette qualification.

Le runner est fixé à Ubuntu 24.04 et Playwright 1.56.1. Un premier essai sur `ubuntu-latest` a échoué à l’installation des navigateurs, car Playwright 1.54 ne prenait pas en charge l’Ubuntu 26.04 fourni par le runner.

Un essai suivant a réussi Chromium puis signalé un crash de page WebKit lors d’une seconde navigation complète après rechargement. Le parcours utilise désormais les liens internes du Codex pour rejoindre Appui prêt et revenir aux Appuis. Le rechargement profond reste testé. Le résultat du nouvel essai figure dans le workflow de la PR.

La suite Python Codex locale a exécuté 149 tests avec trois omissions liées aux instantanés historiques ou artefacts absents. Les quatre tests dédiés aux appuis et les 31 tests Node Codex ont réussi. Une assertion ancienne du test de la tuile cosmique supposait la liste complète des tuiles de l’accueil inchangée. Elle vérifie désormais la position et le lien de la tuile concernée et la présence du lien Codex.

Les tests de jauge et de redistribution distinguent les opérations de leur famille des nouvelles opérations d’appui partageant une action source. Les tests de vocabulaire statistique incluent les deux statistiques d’appui. Le contrôle mobile vérifie aussi la largeur des valeurs affichées.

## Validation sur iPhone

Après récupération de la génération candidate dans un environnement de test statique autorisé, ouvrir le Codex sur Safari. Rechercher « Appuis », puis « Réduit les chances d’appui ». Ouvrir la facette, retrouver Echo une seule fois, ouvrir « Mimétisme parfait » et vérifier les valeurs par niveau et la condition. Revenir aux résultats, ouvrir « Appui prêt », puis revenir à la mécanique et à la fiche personnage. Recharger un lien profond et contrôler la navigation retour. Répéter en PWA si utilisée, avec cache existant puis après actualisation des données. Consigner version iOS, captures et éventuelles erreurs.

Une publication ultérieure exige l’autorisation explicite, la réussite des contrôles de navigateur, la validation de la génération et de son manifeste, puis le déploiement selon la procédure existante. Les générations précédentes restent immuables.

## Qualification complémentaire PR 776

La branche a été synchronisée avec main au 0d8a1e1. Les cinq fichiers apportés par main concernent les données applicatives. Les sources du Codex et les générations restent inchangées.

Le contrôle exhaustif des résultats figure dans [codex-assist-results.json](codex-assist-results.json). Les 17 entités avec hausse comprennent 13 résultats jouables et 12 résultats sans capacité associée. Les 27 entités avec baisse comprennent 21 résultats jouables et 14 résultats sans capacité associée. Ces deux derniers décomptes portent sur des ensembles qui peuvent se recouper. Le filtre toutes les entités donne accès aux variantes et invocations. Chaque résultat ouvre désormais la fiche de son entité et les occurrences dépliables affichent valeurs, conditions et progressions. Les paramètres sources restent accessibles depuis le détail de l’opération.

Les neuf tuiles actuelles de l’accueil sont vérifiées dans leur ordre. Le test antérieur avait été réduit pour éviter de bloquer sur les évolutions de l’accueil. Le contrôle complet est rétabli sur les liens réellement présents, avec vérification de leur unicité. Les tests spécialisés distinguent les opérations d’appui qui partagent une action source. Le témoin historique des portraits est enregistré dans [codex-assist-portrait-baseline.json](codex-assist-portrait-baseline.json). L’empreinte du catalogue est identique avant et après le chantier et diffère déjà du manifeste publié.

Le navigateur vérifie la recherche depuis l’accueil, les six facettes, les appels ciblés et multiples, les statistiques globales, les liens vers les capacités et personnages, les relations avec Appui prêt, le rechargement et le retour. Les captures sont produites dans l’artefact du workflow. Aucun hébergement public de prévisualisation autorisé n’a été identifié. La génération reste disponible sous forme d’artefact privé à servir localement.
