# Précision sémantique du Codex

## Chaîne et preuves

Le parseur et le normaliseur restent les autorités des opérations. Le générateur de l’explorateur produit une projection de lecture à partir de ces opérations, de leurs contextes et du catalogue d’effets. Les textes français restent des présentations officielles séparées. Aucun texte ne crée une opération.

Les fonctions de `scripts/msf_capabilities_explorer_builder/semantic.py` décrivent les expressions reconnues. Les expressions inconnues restent accessibles dans les détails techniques et leurs pointeurs d’origine. Les conjonctions et alternatives sont conservées dans les résumés reconnus. Les filtres de modes et de côté ignorent les branches niées. Un lien de fiche transporte les identifiants de personnage et, si disponibles, de capacité dans l’URL. Le lien « Afficher tous les résultats » retire ces deux restrictions. La recherche locale de personnage est également partageable.

Les seuils sont qualifiés de premier passage lorsque le contexte `below_health` écrit un état sans expiration, sans type ni catégorie d’effet, et vérifie son absence sur le propriétaire dans ce même contexte. Cette règle décrit le suivi constaté. Elle ne s’étend pas à tous les effets sans catégorie. Les marqueurs qualifiés restent présents dans les preuves techniques et sont masqués dans les étapes destinées au joueur.

Les sélections aléatoires, limites, traits reconnus, exclusions et sélections ordonnées sont décrits à partir des structures. Une relation de camp seule ne démontre pas une sélection de tous les membres. Les cibles et conditions non interprétées restent consultables. La portée du filtre d’un modificateur d’appui est distincte du sujet qui satisfait ce filtre.

Les liens Guerre en défense précédemment déduits de modes ou de côtés niés sont retirés de la projection. Le rapport d’audit donne les identifiants concernés. Les opérations sources restent présentes. Le contrôle du catalogue vérifie les valeurs, les preuves, les liens d’effets et les autres associations mécaniques.

## Cas de référence

- Echo possède deux statistiques distinctes, sur attaque et hors attaque. Le filtre brut compte les alliés portant AccuracyDown et exige un nombre inférieur à un, tandis que la relation du modificateur vise les ennemis. Le texte officiel « Sans Aveuglement » est compatible avec cette lecture sans établir à lui seul l’identité du propriétaire du filtre. La progression demeure 0, −50, −50, −100, −100. Aucune interdiction absolue n’est déduite.
- Explosion de visière possède une sélection aléatoire d’un allié cosmique pour Appui prêt, avec une progression de chance 0, 0, 0, 100. La sélection exige une cible éligible.
- Armure enchantée distingue la mort d’un allié, les deux seuils de vie suivis séparément et le tour d’un ennemi. La variation de jauge est de 5 % et le contexte est Guerre ou Épreuve. La relation alliée de la cible de jauge ne permet pas de déduire une application à toute l’équipe. Le texte officiel précise la lecture attendue.
- Les restrictions de résurrection, immunités et pertes de vie restent au niveau de preuve existant lorsqu’aucune opération normalisée dédiée ne les démontre. Les variantes PvE restent distinctes.

## Reproduction

Construire l’explorateur dans un répertoire temporaire avec `python -m scripts.msf_capabilities_explorer_builder.cli --output /tmp/codex-candidate`, puis exécuter la même commande avec `--check`. Le script `scripts.audit_codex_official_alignment` compare les mentions et libellés contrôlés avec les mécaniques techniques par capacité. Une cooccurrence ne prouve aucune équivalence des conditions, des valeurs ou de la chronologie. Les catégories signalent des écarts à examiner.

Pour reproduire la cartographie des structures, reconstruire d’abord les sorties du parseur, du normaliseur et de l’indexer selon le pipeline existant. Exécuter `python -m scripts.audit_codex_semantics --candidate /tmp/codex-candidate --baseline docs/data/msf-capabilities-explorer --output /tmp/semantic-audit.json`. Les rapports versionnés décrivent la comparaison avec la génération de référence indiquée. Les compteurs de qualification décrivent la capacité du registre à formuler une structure, pas une preuve d’exécution en jeu. Les identifiants d’exemple permettent de remonter aux sources indexées.

Les pages de résultats restent limitées à 80 entrées et à environ 140 ko de contenu sérialisé par page. Les pages sont déterministes et déclarées dans les facettes. Les anciennes générations restent immuables.

## Qualification

Le workflow `qualify-codex-semantics.yml` exécute les tests de contrats, la reconstruction isolée, la vérification déterministe, le corpus et les parcours mobiles Chromium/WebKit. Les captures sont jointes au workflow. WebKit avec profil iPhone constitue une émulation. La validation Safari sur appareil reste distincte.

Le retour arrière suit le mécanisme de publication habituel. Restaurer le manifeste de l’ancienne génération conservée et revenir aux fichiers de restitution compatibles, puis vérifier les sommes de contrôle et le chargement des liens. Éviter de réécrire les générations historiques.
