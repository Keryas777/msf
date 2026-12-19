# Identité — candidat expérimental fast-bicubic-v1

## Périmètre

Le candidat est activé dans la prévisualisation privée préparée localement. Le parcours normal conserve son modèle partagé. Numérique et Résultat gardent leurs algorithmes et leurs dépendances. Aucun déploiement n'a eu lieu lors de cette campagne.

La prévisualisation charge automatiquement le modèle anglais tessdata_fast depuis son origine protégée. L'empreinte SHA-256 est vérifiée avant le démarrage du worker séparé. Le modèle Apache 2.0 et sa licence sont ajoutés au dossier local par le générateur. Le dépôt ne contient aucun modèle, atlas ou capture. Les références typographiques sont choisies localement et restent facultatives.

Le candidat utilise le localisateur adaptatif de guerre, le bicubique déterministe 2×, la première lecture PSM 11 et le repli conditionnel PSM 7. Le classement facultatif réutilise le générateur borné, le comparateur historique, la fusion des rangs et le filtre existant. Les découpes historiques de classement restent les témoins. La sélection supplémentaire de rectangles reste désactivée. Aucune correction automatique.

## Rejeu ciblé

Le [rapport précédent](war-results-identity-ocr-models.md) conserve les lectures OCR brutes. Le nouveau rejeu utilise le vrai worker et les fonctions du candidat sur 40 recadrages fixes de développement. Il inclut l'arbitrage OCR conditionnel. Les valeurs sont identiques dans Chromium et WebKit.

| Méthode | Erreurs | Noms exacts | Couverture |
| --- | ---: | ---: | ---: |
| OCR du candidat | 114 | 20 | 20/40 en sortie OCR |
| Classement une police | 94 | 23 | 23/40 |
| Multipolice progressif | 93 | 23 | 23/40 |
| Suggestion filtrée une police | 113 | 21 | 23/40 parmi les candidats |

Le filtre propose une modification exacte, aucune modification erronée, aucune régression d'un nom exact et 39 abstentions. Le multipolice réduit une erreur sans ajouter de nom exact. Le résultat reste expérimental. Les 97 erreurs et 22 noms exacts du PSM 7 brut ne décrivent pas cet arbitrage complet.

Le rejeu effectue les deux classements séparément et répète donc certaines lectures. Il a utilisé 147 lectures OCR par navigateur. La somme des temps de première proposition par champ est de 2 954 ms dans Chromium et 4 039 ms dans WebKit, hors initialisation du worker. Les temps cumulés des appels de classement, lectures complémentaires incluses, sont respectivement de 3 637 / 3 802 ms et 5 464 / 5 098 ms pour une police / multipolice. Les durées dépendent de la machine.

Le processus de rejeu complet a duré 43,5 s. Le pic PSS de l'arbre Linux a atteint 1 482 387 KiB, avec Python, Node et les navigateurs. Il ne représente pas la mémoire de Safari sur iPhone.

## Validation du parcours

Le test local avec une capture de développement vérifiée a couvert l'import, le bouton rapide, les deux noms de guerre, le zoom, la relecture d'une zone, le remplacement Unicode par point de code et le téléchargement JSON. Chromium et WebKit ont réussi avec et sans références locales progressives. Aucun appel externe ni erreur de page n'a été observé. La présence d'un classement visuel dépend du chargement volontaire des références.

Depuis la prévisualisation privée, importer une capture de développement puis toucher « Tester le candidat Identité ». Le modèle est chargé automatiquement. Ajuster les curseurs de la zone à revoir, vérifier le zoom et relire ce seul champ. Conserver la transcription revue et exporter les diagnostics. Le laboratoire de classement facultatif accepte les références privées depuis les fichiers de l'appareil.

Les diagnostics incluent la configuration, les temps, les lectures et candidats, les erreurs, les rechargements de session et la provenance humaine. Les captures restent locales. Les mesures physiques Safari iOS et Chrome Android restent à effectuer.

## Reproduction

Le générateur `identity-prepare-private-preview.py` accepte `--identity-fast-model` et `--identity-model-license`. Fournir le modèle officiel décompressé dont l'empreinte est inscrite dans le verrou v4 et le texte Apache 2.0. Le dossier produit reste hors dépôt. Les scripts `identity-candidate-live.py` et `identity-candidate-browser.cjs` rejouent les 40 champs privés sur le dossier préparé. `identity-candidate-smoke.cjs` teste le parcours avec une capture locale et, facultativement, un fichier de références locales.

Le verrou v4 est fixé avant accès au lot indépendant. Le verrou v3 reste historique. Les huit captures réservées et les captures en quarantaine restent exclues de la calibration.
