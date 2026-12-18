# Identité — convergence OCR et multipolice, 18 décembre 2026

## Périmètre

Les 40 noms sont les données de développement historiques avec annotations visuelles provisoires. Les huit captures indépendantes restent réservées. Les résultats détaillés, les pixels et les références sont archivés en privé. Aucun atlas ni fichier de police ne fait partie du dépôt.

La branche contenait déjà le dernier main vérifié, `729be7b50653d024d9ccb11832a4143be5d4f48d`. La comparaison des historiques et la simulation de fusion n’ont révélé aucun conflit de contenu. Aucun moteur Numérique ou Résultat n’a été modifié. La PR reste en brouillon.

## OCR contrôlé

Les mêmes découpes fixes ont été agrandies deux fois par Pillow en bicubique puis enregistrées en PNG RGB. Les moteurs utilisent OEM 1, PSM 11 et 7, 300 DPI et la conservation des espaces. Le PSM 7 de cette expérience est symétrique et ne reproduit pas le recadrage asymétrique du témoin historique. Un second essai utilise le redimensionnement Canvas haute qualité propre au navigateur.

Tesseract natif 5.5.0 utilise Leptonica 1.84.1. Les cores WASM SIMD et non SIMD annoncent `5.1.0-279-gb981c`. Le modèle partagé décompressé a pour SHA-256 `daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047`. Le modèle natif installé a pour SHA-256 `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`. Le gzip navigateur a pour SHA-256 `ed350f3752f81ee8f38769edc14d92d997dababe23b565c59879372cc46a2468`.

| Lecture sur 40 | Erreurs | Noms exacts |
| --- | ---: | ---: |
| Natif installé, PNG canonique PSM 11 | 97 | 21 |
| Natif partagé, PNG canonique PSM 11 | 108 | 18 |
| WASM, PNG canonique PSM 11, deux navigateurs | 109 | 17 |
| Canvas Chromium, WASM PSM 11 | 103 | 19 |
| Canvas WebKit, WASM PSM 11 | 108 | 18 |

Les 40 PNG canoniques décodés ont les pixels attendus dans chaque navigateur. Les 40 agrandissements Canvas diffèrent entre navigateurs et du canonique. Sur PNG identiques, les sorties WASM concordent entre navigateurs pour les 40 champs. Le natif partagé et WASM divergent sur six lectures PSM 11. Changer uniquement le modèle natif donne 20 lectures différentes. Sur les pixels Canvas, natif partagé et WASM divergent sur six champs dans Chromium et quatre dans WebKit. Les quatre relectures de contrôle n’ont montré aucune différence avec un worker réutilisé ou neuf. Les six divergences à modèle partagé ne sont pas attribuables à une seule cause interne sans instrumentation supplémentaire.

## Hypothèses et filtre

Le générateur borné utilise les lectures RGB 11 et 7 puis une lecture grise lorsque les deux lectures diffèrent ou que la première est vide. Elle a été exécutée cinq fois dans Chromium et quatre dans WebKit. Cette règle de contrôle diffère de la décision de confiance du parcours interactif.

| Couverture | Chromium | WebKit |
| --- | ---: | ---: |
| RGB 11 | 19 | 18 |
| Avec RGB 7 | 20 | 19 |
| Avec gris conditionnel | 21 | 19 |

La couverture historique est 26/40. Le rejeu Chromium manque cinq de ces 26 noms. WebKit en manque huit et couvre un nom supplémentaire. Le diagnostic privé distingue les écarts de longueur, les substitutions multiples et les caractères non observés dans les lectures ou hors génération bornée. Cette attribution est indicative. Les transcriptions attendues interviennent uniquement dans l’évaluation.

## Multipolice

Trois références natives Ultimus sont disponibles. Leur sélection effective par le jeu reste à confirmer. Les références complémentaires couvrent 1 146 scalaires supplémentaires par rapport à l’union des sept références natives, sans garantir leur présence dans le rendu du jeu. Le choix de face se fait par nom. Les points de code manquants peuvent déclencher une face complémentaire. Aucun assemblage de segments entre polices n’est activé. Le mode progressif compare la première face, puis élargit aux deux autres si la marge est faible ou la couverture incomplète. Une face complémentaire peut expliquer des points de code manquants. Le navigateur limite l’analyse à 16 candidats et quatre faces. La mémoire des packs reste locale.

| Rejeu navigateur sur découpes fixes | Erreurs combinées | Exact | Top 5 | Suggestion exacte |
| --- | ---: | ---: | ---: | ---: |
| Chromium, une face | 100 | 20 | 21 | 19 |
| Chromium, progressif | 99 | 21 | 21 | 19 |
| WebKit, une face | 109 | 18 | 19 | 18 |
| WebKit, progressif | 109 | 18 | 19 | 18 |

Les lectures et candidats sont ceux du rejeu OCR contrôlé. Les 40 champs historiques comprennent 28 champs marqués développement et 12 marqués pour validation ultérieure dans le manifeste ancien. Ces 12 champs ont déjà été exploités dans les campagnes historiques. Aucun paramètre n’a été ajusté sur leurs résultats dans cette campagne. Ils ne constituent pas le nouveau lot indépendant. La fusion est exécutée dans le navigateur sur les mêmes pixels sources pour les deux politiques. Les références sont chargées une fois par page. En mode progressif, les comparaisons de faces sont passées de 60 à 76 dans Chromium et de 46 à 56 dans WebKit. Le temps de classement cumulé est passé de 940 à 1 371 ms et de 1 615 à 1 503 ms respectivement. Ces durées isolées ne constituent pas une mesure fiable de gain de vitesse.

Le filtre n’a proposé aucun changement sur ces 80 passages par politique. Avec le mode progressif, Chromium compte 36 premiers choix identiques à la lecture initiale, trois marges visuelles insuffisantes et un soutien OCR insuffisant. WebKit compte 39 premiers choix identiques et une marge insuffisante. Le filtre conserve ses seuils. Aucune correction automatique n’est activée.

Sur les candidats historiques archivés, le rejeu hors navigateur compare une face à trois faces natives, puis à trois faces complémentaires. Les résultats visuels respectifs sont 120 erreurs et 7 exacts, 112 et 5, 112 et 5. Le mode progressif donne 115 erreurs et 5 exacts. La couverture reste 26/40. Cette expérience utilise une découpe et un comparateur distincts du témoin historique à 112 erreurs et 5 exacts. Elle ne démontre aucun gain de noms exacts et ne justifie pas un chargement systématique des références complémentaires.

## Localisation et parcours réel

Sur deux captures de guerre de développement, quatre champs ont été testés avec le véritable OCR navigateur. Les totaux proportionnel, adaptatif et manuel sont respectivement 47, 18 et 2 erreurs dans Chromium, puis 45, 20 et 5 dans WebKit. Les valeurs 22, 15 et 3 restent les témoins historiques de l’autre protocole. Les rectangles manuels servent uniquement de référence d’évaluation. Pour les classements, le rejeu complet ci-dessus utilise encore les découpes historiques fixes. La projection rejetée reste désactivée. Une localisation automatique générale des lignes de classement n’est pas qualifiée. La sélection automatique ne reçoit aucune transcription.

Le parcours d’importation, revue, zoom, édition Unicode et export privé SHA-256 a réussi sur une capture de guerre réelle dans les deux navigateurs. La confirmation humaine ne certifie pas les points de code. Trois essais successifs du laboratoire multipolice sur cette capture donnent environ 7,6–8,8 s et 445–462 Mio de PSS final dans Chromium, puis 9,2–9,7 s et 920–1 039 Mio dans WebKit. Le PSS inclut les processus du navigateur et du banc de rejeu sous Linux. Il ne mesure pas directement Safari iPhone. La hausse WebKit sur trois passages ne suffit pas à démontrer une fuite. Certaines faces ont été consultées uniquement lorsqu’un caractère restait inexpliqué.

## Reproduction et suite

Les commandes des outils sont décrites dans `experiments/war-result-recognition/tools/README-identity.md`. Fournir les captures, modèles et rapports privés localement. Les options `--help` décrivent les entrées. Le rejeu multipolice accepte `--summarize-existing` pour recalculer les diagnostics sans relancer les navigateurs.

Le dossier local de prévisualisation a été reconstruit avec 44 fichiers et a réussi les contrôles OCR et réseau synthétiques dans les deux navigateurs. Aucun environnement distant n’a été créé.

Le verrou v2 fixe le code et les paramètres avant qualification indépendante. Les mesures de ce rapport restent des résultats de développement. Vérifier les quatre nouvelles séances et leurs identités avant de traiter les huit originaux. Les captures en quarantaine restent exclues. Une mesure sur appareil physique et la vérification des droits de facturation Cloudflare restent nécessaires.
