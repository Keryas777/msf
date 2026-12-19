# Qualification fonctionnelle du laboratoire Identité

Campagne de développement du 17 décembre 2026. Les 40 transcriptions historiques restent provisoires. Les huit captures indépendantes restent réservées. Les résultats détaillés, les images et les références sont privés.

## Périmètres

| Étape | État JavaScript et comparaison | Écart ou limite | Coût et suite |
| --- | --- | --- | --- |
| Localisation | Guerre adaptative conservée, témoin fixe de classement limité aux écrans à quatre lignes | Les localisateurs de classement rejetés restent inactifs. La localisation de guerre n’a pas été rejouée sur 40 classements | Rejeu automatique historique ci-dessous. Qualification de guerre sur de nouvelles séances |
| Recadrage | Extensions historiques conservées | Les coordonnées manuelles restent des témoins | Contrôle des dimensions et marges avant OCR |
| RGB | Canvas navigateur, agrandissement 2× | Interpolation du navigateur différente du bicubique Pillow | Comparer les lectures réelles |
| Masques | Luminance locale gaussienne, suppression de lignes et composantes isolées | Les boîtes OCR historiques ne sont pas fournies au rejeu A. Les autres préparations ne sont pas toutes exécutées | Calcul borné à la zone de nom |
| OCR | PSM 11 initial, RGB 7 et gris 11 conditionnel dans le banc de rejeu | Tesseract.js et CLI peuvent différer par modèle, interpolation et extraction des mots | Lecture initiale puis compléments facultatifs |
| Hypothèses | Générateur existant, lectures et substitutions observées de même longueur | Les familles historiques et les alignements de chaînes de longueurs différentes restent incomplets | 12 substitutions générées au maximum, 16 candidats rendus dans le laboratoire |
| Métriques typographiques | Métriques natives fournies localement | Un seul pack sélectionné dans le laboratoire, sélection effective en jeu inconnue | Cache de glyphes limité aux références du pack |
| Reconstruction | Placement par métriques, redimensionnement bilinéaire et gestion des marques manquantes | Rendu estimé, sans shader ni crénage runtime certifiés | Trois polices au rejeu A, une au rejeu navigateur |
| Alignement | Trois échelles et neuf translations | Bornes historiques conservées, aucune inclinaison ni recherche élastique ajoutée | Calcul asynchrone entre candidats |
| Contours | Dice, distance euclidienne dans les deux sens et pénalités historiques | Écarts numériques résiduels mesurés | Carte de distance observée réutilisée |
| Scores visuels | Rejeu de 40 champs sur candidats archivés | 18 scores diffèrent de plus de 10⁻⁶, maximum 0,000417. Les 40 premiers choix concordent | Environ 32 s pour 40 champs, trois polices et jusqu’à 48 candidats sur le poste de rejeu |
| Fusion | Rangs réciproques de poids égaux, k=60, ex aequo moyens | Parité antérieure sur scores figés. Le rejeu complet de toutes les préparations historiques reste incomplet | Réutilise les scores calculés |
| Suggestion | Filtre historique de gain visuel supérieur à 0,05 et deux familles OCR | Familles corrélées, filtre rarement actif avec les lectures progressives | Aucune correction automatique. Abstention si budget dépassé |

Les scores historiques sont comparés sur les mêmes candidats archivés. Le rejeu A ne prouve pas une égalité des masques d’origine ou de la génération. Un contrôle Python direct sur quatre champs, sans boîtes OCR, donne des masques égaux et des écarts de score inférieurs à 10⁻¹⁵ pour les candidats contrôlés.

## Résultats de développement

Les erreurs sont des distances de Levenshtein en points de code. Le dénominateur historique est de 609 points de code. Les mesures de navigateur emploient une seule police et des hypothèses effectivement générées par le banc, sans injection des réponses. Le témoin fixe automatique est limité au format historique à quatre lignes.

| Méthode | Erreurs | Exact | Top 5 | Couverture |
| --- | ---: | ---: | ---: | ---: |
| OCR Python RGB 11 historique | 96 | 22 | — | — |
| OCR Python RGB 7 asymétrique historique | 96 | 23 | — | — |
| Visuel Python historique | 112 | 5 | 21 | 26 |
| Visuel JS, candidats historiques archivés | 112 | 5 | 21 | 26 |
| Fusion Python historique | 88 | 23 | — | 26 |
| Suggestion Python historique | 91 | 24 | — | 26 |

| Rejeu navigateur | OCR | Visuel | Combiné | Suggestion | Couverture |
| --- | --- | --- | --- | --- | ---: |
| Chromium, recadrage historique élargi | 103 / 19 | 99 / 21 | 99 / 21 | 103 / 19 | 22 |
| Chromium, fixe automatique | 105 / 20 | 100 / 22 | 99 / 22 | 105 / 20 | 23 |
| WebKit, recadrage historique élargi | 110 / 18 | 106 / 19 | 106 / 19 | 110 / 18 | 20 |
| WebKit, fixe automatique | 110 / 18 | 106 / 19 | 106 / 19 | 110 / 18 | 19 |

Chaque paire indique erreurs et noms exacts sur 40. Le visuel combiné gagne respectivement 2, 2, 1 et 2 noms exacts par rapport au premier choix OCR de ces quatre parcours, sans perte de nom exact. Le filtre ne gagne aucun nom exact. Les détails des top 5, corrections, régressions et abstentions sont conservés dans le rapport privé. Le banc fixe automatique ne remplace aucun localisateur de production.

La différence avec Python inclut la lecture OCR, les redimensionnements, la couverture des préparations, les hypothèses et le nombre de polices. Les résultats ne démontrent aucune supériorité sur un corpus indépendant.

## Temps et mémoire

Sur trois passages successifs de quatre champs par mode, références chargées une fois, les médianes de la première proposition sont de 177–178 ms dans Chromium et 188 ms dans WebKit. Les médianes totales sont de 364 ms et 409–432 ms. Ces temps excluent le démarrage du worker et dépendent du poste de rejeu.

Le PSS de l’arbre de processus Linux inclut Node et le navigateur. Les pics de la campagne instrumentée atteignent 743 Mio dans Chromium et 935 Mio dans WebKit. Après arrêt du worker et retrait de la référence JavaScript, les mesures immédiates atteignent 589 et 690 Mio. Le pic par phase se situe pendant l’OCR. Le navigateur conserve des allocations après libération des objets. Trois passages ne permettent pas de conclure à une fuite ou à une stabilisation. La campagne complète antérieure au chargement unique du pack a atteint 1 313 et 1 509 Mio. Elle retransmettait le pack à chaque champ, ce qui augmente la consommation du banc. Aucun de ces chiffres ne mesure directement Safari iPhone.

## Reproduction privée

Les commandes attendent des chemins privés, sans ajout au dépôt. Installer Pillow, Node, Playwright et Tesseract.js 5 selon le dossier de qualification privée.

```bash
python3 experiments/war-result-recognition/tools/identity-historical-visual-benchmark.py \
  --manifest /prive/manifest.json --images /prive/captures \
  --native /prive/packs.json --render /prive/rendu.json --output /prive/visuel.json
NODE_PATH=/prive/node_modules node \
  experiments/war-result-recognition/tools/identity-functional-browser-replay.cjs \
  /prive/manifest.json /prive/captures /prive/packs.json \
  /prive/eng.traineddata.gz /prive/navigateur.json
```

Pour les mesures successives, ajouter les variables `IDENTITY_CAPTURE_LIMIT=1 IDENTITY_ROUNDS=3`. La sélection automatique utilise l’ordre des lignes, jamais leur transcription. Les rapports contiennent des noms et doivent rester privés.

## Qualification indépendante

Le verrou `war-results-identity-qualification-lock.json` fixe les empreintes des algorithmes et les paramètres de cette campagne. Conserver séparément les empreintes privées des références, des images et le manifeste de séparation par séance et identité. Préparer deux séances iOS et deux Android, chacune avec classement et résultat de guerre. Garder les captures en quarantaine hors calibration. Évaluer une seule fois après contrôle du verrou, avec les témoins historiques, CER, exacts, top 5, couverture, corrections, régressions, abstentions, durée et mémoire. Conserver les ambiguïtés Unicode et les couleurs incertaines. Toute modification ultérieure exige un nouveau lot indépendant.

La prévisualisation privée est documentée dans `war-results-identity-preview-cloudflare.md`. Aucune ressource distante créée. L’accès sur iPhone physique et la vérification de facturation restent en attente.
