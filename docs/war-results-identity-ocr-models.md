# Identité — modèles OCR et pixels, 19 décembre 2026

## Décision

Le modèle rapide local mérite un essai facultatif. Le moteur partagé reste celui par défaut. Le laboratoire propose un fichier de modèle local et un redimensionnement déterministe réservés à Identité. Aucune correction automatique. Numérique et Résultat restent inchangés.

## Provenance

| Modèle | Origine et famille | Octets décompressés | SHA-256 |
| --- | --- | ---: | --- |
| Rapide | [tessdata_fast, révision 8741641](https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd), eng, LSTM entier | 4 113 088 | `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2` |
| Partagé | [tessdata, révision ced7875](https://github.com/tesseract-ocr/tessdata/tree/ced78752cc61322fb554c280d13360b35b8684e4), eng LSTM, distribué par @tesseract.js-data/eng 1.0.0 sous 4.0.0 | 23 466 654 | `daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047` |

Les modèles amont sont sous Apache 2.0. Le paquet npm de distribution est sous MIT. Les deux portent un identifiant interne 4.00.00alpha:eng:synth20170629, qui ne suffit pas à les identifier. Les empreintes vérifiées identifient les octets. Les tailles gzip recompressées sont respectivement 1 967 599 et 10 838 384 octets. Le modèle rapide installé est identique au modèle amont cité. La compatibilité avec les cores 5 et 7 a été vérifiée sur le rejeu décrit ci-dessous. Le core 7 n'apporte aucune différence de texte sur les lectures testées et n'est pas adopté.

Pour essayer le modèle rapide, télécharger localement le [fichier amont eng.traineddata](https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd/eng.traineddata), puis le sélectionner dans l'option du laboratoire Identité. Le navigateur vérifie son SHA-256. Le modèle est lu depuis le fichier local par un worker séparé, sans envoi et sans cache persistant. Un contexte sécurisé est requis. Aucun modèle n'est ajouté au dépôt.

## Rejeu contrôlé

40 champs historiques, étiquettes provisoires de développement, OEM 1, DPI 300, espaces préservés. PSM 11 utilise les marges verticales 8/8, PSM 7 les marges 4/12. Extension droite de 80 pixels. Les lectures portent sur les mêmes recadrages fixes. Les erreurs sont des distances de Levenshtein par points de code. Le CER agrège les erreurs sur 609 caractères de référence. Les résultats ne constituent pas une qualification indépendante.

| Moteur et préparation | PSM 11 erreurs / exacts | PSM 7 erreurs / exacts |
| --- | ---: | ---: |
| Natif rapide, bicubique Pillow | 97 / 21 | 96 / 23 |
| Natif partagé, bicubique Pillow | 108 / 18 | 107 / 20 |
| Chromium v5 rapide Canvas | 106 / 21 | 102 / 23 |
| WebKit v5 rapide Canvas | 93 / 20 | 100 / 21 |
| Chromium v5 partagé Canvas | 103 / 19 | 109 / 19 |
| WebKit v5 partagé Canvas | 108 / 18 | 111 / 19 |
| Deux navigateurs v5 rapide explicite | 98 / 20 | 97 / 22 |
| Deux navigateurs v5 partagé explicite | 109 / 17 | 108 / 20 |
| Deux navigateurs v7 rapide explicite | 98 / 20 | 97 / 22 |
| Deux navigateurs v7 partagé explicite | 109 / 17 | 108 / 20 |

Le natif utilise le bicubique Pillow. La préparation explicite JavaScript reproduit ses octets sur les 320 vérifications par navigateur pour les quatre configurations explicites. Aucun des 160 essais Canvas par navigateur ne reproduit ces octets. Sur les pixels explicites, les textes v5 et v7 concordent sur les 40 champs dans chaque navigateur. Avec le modèle rapide Canvas, Chromium et WebKit divergent sur 10 lectures PSM 11 et 13 lectures PSM 7. Le rendu Canvas contribue donc aux écarts constatés. Un écart résiduel de 1 erreur par lecture agrégée subsiste entre natif et WASM rapide explicite. Sa cause interne exacte reste indéterminée.

| Configuration | Chromium couverture | WebKit couverture |
| --- | ---: | ---: |
| Rapide Canvas | 23/40 | 21/40 |
| Rapide explicite | 22/40 | 22/40 |
| Partagé Canvas | 20/40 | 19/40 |
| Partagé explicite | 20/40 | 20/40 |
| Historique Python | 26/40 | 26/40 |

La couverture utilise le générateur borné existant avec les deux lectures. Avec le rapide explicite, PSM 7 ajoute deux noms aux 20 de PSM 11 dans chaque navigateur. La génération n'en ajoute aucun sur ce rejeu. Les quatre noms historiques manquants et les gains éventuels par configuration figurent dans le rapport privé. Aucun seuil ou plafond n'a été ajusté aux réponses.

## Coût

Échantillon de quatre champs, une séquence par navigateur. Temps d'initialisation froid/chaud en ms et PSS de l'arbre de processus en Mio avant/pic/après. La mémoire est cumulative et inclut le navigateur et le programme de rejeu. Ces chiffres ne mesurent pas la mémoire d'un iPhone.

| Navigateur / core / modèle | Froid / chaud | PSS avant / pic / après |
| --- | ---: | ---: |
| Chromium v5 rapide | 477 / 172 | 277 / 464 / 392 |
| Chromium v5 partagé | 970 / 388 | 394 / 587 / 392 |
| Chromium v7 rapide | 192 / 137 | 393 / 455 / 408 |
| Chromium v7 partagé | 590 / 171 | 415 / 589 / 442 |
| WebKit v5 rapide | 318 / 173 | 407 / 707 / 557 |
| WebKit v5 partagé | 1 234 / 444 | 565 / 837 / 677 |
| WebKit v7 rapide | 262 / 349 | 679 / 697 / 613 |
| WebKit v7 partagé | 810 / 259 | 616 / 890 / 725 |

Le banc à cache persistant a observé une requête modèle à froid et zéro à chaud. Le modèle local facultatif utilise un cache désactivé et libère son worker à la fin de l'essai. Les temps de reconnaissance et de préparation par configuration sont dans le rapport privé. Les chiffres dépendent de l'ordre et de la charge de la machine.

## Localisation de guerre

La sélection facultative examine au plus trois rectangles géométriques lorsque la confiance initiale est faible. Elle conserve le premier sauf si une lecture satisfait les critères de longueur et de gain de confiance. Sur deux captures de développement vérifiées, les quatre champs totalisent 18 erreurs dans Chromium et 20 dans WebKit. Aucun rectangle n'a été remplacé. Un champ par navigateur reste signalé pour revue. Cette sélection n'a démontré aucun gain. Elle reste désactivée par défaut. Les originaux supplémentaires vérifiés nécessaires à une qualification plus large restent indisponibles. Les captures en quarantaine sont exclues. Les découpes historiques de classement restent les témoins.

## Reproduction et suite

Les outils `identity-model-benchmark.py`, `identity-model-benchmark.cjs` et `identity-model-summary.py` sont sous `experiments/war-result-recognition/tools`. Le premier reçoit un manifeste privé avec les étiquettes de référence, les originaux, les deux modèles et les installations v5/v7. Le second script Python compare la sortie aux candidats historiques archivés. Conserver les étiquettes hors des entrées du moteur. Les résultats détaillés sont sauvegardés dans l'archive privée de campagne.

Le verrou v3 fixe les fichiers et les paramètres avant accès aux huit captures indépendantes. Les tests physiques Safari iOS et Chrome Android restent à effectuer après autorisation d'une prévisualisation privée. Aucun déploiement n'a été réalisé.
