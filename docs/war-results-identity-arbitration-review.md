# Identité — arbitrage ciblé et revue pratique

## Contrôle du 19 décembre 2026

Le rejeu ciblé compare les 10 champs où le parcours fast-bicubic-v1 diffère du témoin PSM 7 asymétrique. Les 30 autres concordent avec ce témoin. Les deux navigateurs ont donné les mêmes résultats sur ce contrôle. Les transcriptions attendues servent uniquement à mesurer les résultats après lecture.

| Lecture sur les 10 champs | Erreurs par distance d’édition | Noms exacts |
| --- | ---: | ---: |
| PSM 11 initial | 56 | 0 |
| PSM 7 sur le même rectangle | 56 | 1 |
| PSM 7 asymétrique | 55 | 2 |
| Parcours avec arbitrage | 72 | 0 |

Sur les 10 différences, huit lectures PSM 7 n’ont pas été déclenchées et deux conflits ont abouti à une abstention. Dans huit cas, le recadrage asymétrique change la lecture PSM 7. Le rejeu asymétrique reproduit le témoin sur les dix champs. Une abstention vide compte comme une suppression de chaque point de code attendu dans cette métrique. Les 17 erreurs supplémentaires et deux noms exacts perdus expliquent l’écart global entre 114/20 et 97/22. Cela ne démontre pas qu’un remplacement systématique de l’arbitrage améliorerait le moteur. Les conditions actuelles de déclenchement et de conflit restent inchangées.

Le classement conservé contient la lecture PSM 7 asymétrique dans deux des dix cas. Ce contrôle porte sur les entrées conservées du classement, pas sur toutes les hypothèses internes. Les confiances OCR ne constituent pas des probabilités d’identité.

## Revue

Chaque champ présente la lecture initiale, les lectures complémentaires disponibles, l’arbitrage, les meilleures hypothèses combinée et visuelle, la suggestion filtrée et la transcription humaine. La meilleure hypothèse reste visible lors d’une abstention. Le bouton de revue ouvre le recadrage et la correction Unicode du champ choisi. La validation humaine reste non certifiée. Aucune correction automatique n’est activée.

Le contrôle réel sur une capture de développement a réussi dans Chromium et WebKit avec les références locales progressives. L’export, la correction par point de code et le recadrage individuel ont été vérifiés. Aucune requête externe ni erreur de page n’a été observée dans ce test. Il ne constitue pas un essai sur iPhone physique.

## Reproduction

Utiliser les outils `identity-arbitration-probe.py` et `identity-arbitration-probe.cjs` avec les captures et résultats privés du développement. Les arguments et dépendances sont décrits dans le README des outils. Les sorties privées restent hors du dépôt. Le verrou v5 décrit le candidat après ajout des diagnostics de revue. Les seuils et le modèle restent ceux de v4.
