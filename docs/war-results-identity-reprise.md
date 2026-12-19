# Reprise du moteur Identité

## Reprise après localisation et rendu navigateur

La branche de travail reste `work/identity-engine-unicode-color-audit`, PR #707 en brouillon. Ne pas fusionner ni déployer. Le journal décrit la campagne de localisation et les résultats rejetés.

Le laboratoire Vision propose une section « Localisation et classement visuel expérimentaux ». Elle utilise le localisateur de guerre et un fichier JSON de références choisi localement. Une seule police est conservée en mémoire après sélection. Le bouton de lecture ordinaire fournit la première proposition sans lancer le classement visuel. Le classement expérimental ne modifie aucun champ validé.

Les scripts de recherche et les commandes de génération figurent dans `experiments/war-result-recognition/tools/README-identity.md`. Les rapports privés de cette campagne sont archivés dans la Bibliothèque. Les captures, polices et références générées restent hors dépôt.

Rapport privé `identite-localisation-typographie-navigateur-2026-12-17-prive.zip` dans le dossier privé de la Bibliothèque. Il contient les résultats, manifestes de travail et empreintes des rapports, sans captures ni polices. Le code de la campagne a été poussé dans `c8c0cfe2511f8a180c2f84f284197580b226a6df`.

### Étapes suivantes

1. Vérifier la qualification GitHub du dernier commit et l’état de fusion de la PR.
2. Conserver les 8 captures indépendantes attendues hors calibration, avec séance, appareil, type d’écran et identités d’alliance. Figer les paramètres et le manifeste avant ouverture.
3. Étudier les champs TMP avec les schémas de types correspondants et confirmer l’ordre de substitution à l’exécution.
4. Mesurer le classement sur plusieurs hypothèses réellement étayées. Les essais actuels n’ont fourni qu’une hypothèse par champ.
5. Examiner l’augmentation du PSS WebKit sur trois répétitions. Une mesure sur iPhone reste nécessaire. La proposition Cloudflare figure dans `docs/war-results-identity-preview-cloudflare.md` et attend une autorisation explicite.

La qualification navigateur GitHub a été ajustée après l’annulation d’une installation système trop lente. Le job utilise désormais l’image Playwright versionnée et le modèle OCR anglais épinglé par npm. Le commit `fb961c944ab4918fff02c5d8ffcb5ec2398414b7` a réussi les trois jobs dans le run 50121960376.

- Dépôt Keryas777/msf, branche `work/identity-engine-unicode-color-audit`, PR #707 en brouillon. Ne pas fusionner ni déployer.
- Synchronisation de main `97258c1a8efa924adc4a0d8d5667f8661a856318` dans le commit `9adca8fb917d8960a684750bf81d1530b63908ae`. Revue privée ajoutée dans `c1134692df15dda6dca0f2ef0cd41aaa2f422b45`. Qualification correspondante réussie dans le run 50050046015. La qualification Node, Python et navigateurs avec émulation mobile du commit `b3f1f01b3d3fc370191dd3f30155aab73ceb7699` a réussi dans le run 50054394051. La campagne de reconstruction est enregistrée dans `7a4abe8d4372217b083da9be0d218ab41ad2f781` et qualifiée dans le run 50053566436.
- Les moteurs Numérique et Résultat sont conservés. Les expériences de rendu restent hors ligne. Le volet de revue est local, sans publication.
- Le journal `docs/war-results-identity-engine-audit.md` décrit les résultats et les essais rejetés. Les rapports par position et les images restent privés.

- Dernier code qualifié `a703a9c92ce05d3ac133495360faa6acc598aa0d`, run 50054923308 réussi sur Node, Python, Chromium et WebKit, avec revue mobile émulée. Le commit suivant ne contient que le compte rendu de qualification.
- Les rapports détaillés et planches visuelles sont conservés dans la bibliothèque privée sous `identity-visual-reconstruction-2026-12-17-private.zip`. Les sources de police et captures restent hors dépôt.

## Reproduction

Depuis la racine du dépôt, remplacer les chemins entre chevrons par les fichiers privés appropriés.

```bash
node --test experiments/war-result-recognition/tests/war-results-identity*.test.cjs
node experiments/war-result-recognition/tools/identity-equal-group-ranking.cjs <engine> <native> <masks> <study> <output>
python3 experiments/war-result-recognition/tools/identity-render-sequence-study.py --crops <crops> --reads <reads> --native <native> --ocr-variants <variants> --limit 48 --elastic --output <output>
python3 experiments/war-result-recognition/tools/identity-render-ranking-ablation.py --render <render-output> --ocr <variants> --output <output>
python3 experiments/war-result-recognition/tools/identity-render-color-space-ablation.py --crops <crops> --reads <reads> --render <render-output> --output <output>
python3 experiments/war-result-recognition/tools/identity-private-capture-inventory.py --candidates <private-images> --used <historical-images> --manifest <numeric-manifest> --output <output>
```

Le rendu nécessite NumPy, SciPy, Pillow et Node pour charger les familles d’homoglyphes. L’option `--visuals <private-directory>` produit des planches originales, rendues et différentielles. L’option `--shear` ajoute des inclinaisons simulées.

## Qualification indépendante

1. Vérifier les SHA-256 des fichiers originaux et signaler les réencodages possibles. Conserver les originaux hors dépôt.
2. Séparer par séance et identité d’alliance. Toute chaîne de doublons ou de séances liées reste dans un seul ensemble. Mettre les cas non établis en quarantaine.
3. Annoter visuellement le développement seulement. Conserver les ambiguïtés Unicode. Une identité certifiée exige une source autorisée indépendante.
4. Figer SHA du code, paramètres, groupes, métriques et manifeste de séparation avant toute lecture des images de qualification. Garder les références et les sorties privées.
5. Évaluer une seule fois les témoins et la méthode figée avec CER, exacts, top 1/5/N, erreurs acceptées, abstentions, couleurs, espaces, temps et mémoire. Si une correction suit, conserver le premier résultat et réserver un nouveau corpus indépendant.
6. La validation sur appareil iOS et Android reste à réaliser après qualification navigateur. Ne pas activer de correction automatique sur le seul corpus historique.

Prochaine action utile après la qualification CI de cette campagne, vérifier les sources des captures en quarantaine et obtenir leurs séances et identités sans examiner leurs noms. Les fichiers absents du manifeste numérique peuvent être fournis si une qualification indépendante est nécessaire.

## Campagne d’enrichissement des hypothèses

Le diagnostic privé relie les 14 absences aux sorties archivées. L’augmentation de budget et les deux passes avec fragments OCR, géométrie, rendu et relecture ciblée maintiennent la couverture à 26/40. Le témoin filtré à 91 erreurs et 24 exacts reste la référence proposée pour revue. Les scripts, les métriques et les conclusions sont dans le journal. Le run 50058040612 qualifie le véritable OCR navigateur sur image synthétique, ainsi que la revue simulée en profils bureau et mobiles.

Utiliser `docs/war-results-identity-qualification-privee.md` pour figer un corpus indépendant et préparer l’essai Safari. Les 23 SHA du corpus numérique historique sont identifiés, trois originaux correspondants sont disponibles parmi les fichiers retrouvés. Les captures potentiellement indépendantes restent hors des campagnes de développement.

Les résultats privés sont archivés sous `identity-hypothesis-enrichment-2026-12-17-private.zip`. Pour retrouver la variante exacte, exécuter `identity-focused-ocr.py` sur les lectures RGB et les rectangles symétriques du développement, puis `identity-iterative-hypotheses.py` avec les 48 candidats archivés, les boîtes OCR, les packs natifs et les lectures multivariantes. L’option `--focus` ajoute les relectures de mots. L’option `--parity` produit le fichier pour `identity-proposal-parity.cjs`. Les programmes exposent leurs paramètres avec `--help`. Les rapports individuels sont privés.

## Reprise après le premier rejeu sur captures réelles

- La branche incorpore main `729be7b50653d024d9ccb11832a4143be5d4f48d` via `bd8d5287ead679fce06e27e5facaf824a9ebfe77`. Le delta de synchronisation provient exclusivement du JSON de règles de guerre de main.
- Le code et l’outillage de rejeu `b58f11b6a5c5aba18c4ab6254a5c71252ee4b66a` ont passé les jobs Node, Python et navigateurs du run [50063677639](https://github.com/Keryas777/msf/actions/runs/50063677639). La CI utilise des images synthétiques pour le vrai OCR et le contrôle de revue. Les sorties sur captures réelles de développement sont dans l’archive privée.
- Deux résultats de guerre issus du développement et trois bandes de classement déjà annotées ont été rejoués avec le modèle réel dans Chromium et WebKit. Les résultats, le relevé des originaux et l’audit des sources typographiques sont dans `identite-qualification-reelle-2026-12-17-prive.zip`, dans les fichiers du projet. Les sorties de recherche restent privées et aucune annotation ne sert à générer les candidats.
- Parmi 69 fichiers image distincts vérifiés par empreinte, trois des 23 originaux numériques historiques sont confirmés. Des JPEG ou WebP de même nom ont été retrouvés pour les 20 PNG restants. Le rapport privé associe leur nom aux empreintes attendues et décrit les essais de réencodage sans égalité d’octets. La qualification indépendante Identité nécessite des originaux de séances distinctes sur iOS et Android, avec date approximative, appareil, type d’écran et identités d’alliance renseignés en privé.
- Le contrôle manuel des rectangles isole un défaut géométrique reproductible dans les deux navigateurs sur ce petit lot. Pour la prochaine expérience, comparer à l’avance une méthode d’exclusion structurelle des emblèmes à la bande proportionnelle et à la revue complète. Évaluer les noms tronqués et les lectures polluées sur des séances et identités distinctes. Conserver les fenêtres actuelles comme témoins et garder les cas non documentés en quarantaine.
- Le classement visuel combiné reste hors ligne. Avant tout portage, mesurer la couverture et le classement sur un lot indépendant, avec les cas Unicode indéterminables explicitement annotés. Un point de code trouvé dans une police embarquée justifie un contrôle de référence, puis un essai à l’aveugle de la silhouette.
- Pour l’essai sur appareil, suivre `docs/war-results-identity-qualification-privee.md` ou utiliser `identite-safari-kit-local-2026-12-17.zip`. Préparer une capture de développement sur l’iPhone. Relever le temps jusqu’à la première proposition, le résultat de l’export privé et la présence éventuelle du zoom.

## Convergence des rangs

Le laboratoire propose les lectures complémentaires progressives et la fusion historique des rangs sur des scores visuels approximatifs. Le contrôle Python/JavaScript sur 40 entrées porte sur les scores figés et les lectures fournies.

Reproduire avec `python3 experiments/war-result-recognition/tools/identity-fusion-parity.py --render <rapport-rendu-prive> --ocr <lectures-privees> --output <rapport-prive>`. Les captures et références restent privées. Tester les masques, la reconstruction complète et les recadrages supplémentaires avant intégration. Le lot indépendant de huit captures reste attendu.

Le commit `9a820bc5d4703bf9895fbbc457e3c29c73239232` a réussi les trois jobs du run 50157853405. La fusion des rangs est qualifiée sur scores figés. La convergence des masques, du rendu complet et de la sélection géométrique reste ouverte.

## Reprise après convergence fonctionnelle

La campagne est décrite dans `docs/war-results-identity-functional-qualification.md`. Le comparateur historique est disponible dans le laboratoire facultatif. Sur les 40 recadrages élargis et candidats archivés, les premiers choix visuels concordent avec Python. Les scores ne sont pas tous identiques. Les lectures réelles Chromium et WebKit ont été exécutées sur les 40 noms. Le filtre ne gagne aucun nom exact sur ce rejeu.

Le verrou `docs/war-results-identity-qualification-lock.json` fixe les fichiers et paramètres avant l’exploitation des huit captures indépendantes. Les résultats détaillés sont sauvegardés dans la Bibliothèque privée. Le chargement des références reste local. La procédure Cloudflare et le générateur de dossier local sont dans `docs/war-results-identity-preview-cloudflare.md`.

Prochaines étapes utiles

1. Vérifier la qualification CI de la branche et le maintien de la PR en brouillon.
2. Confirmer les permissions de facturation et obtenir une autorisation explicite avant toute création Cloudflare.
3. Vérifier le verrou, le découpage par séance et identité, puis qualifier une seule fois les huit originaux réservés.
4. Mesurer sur iPhone physique la réactivité, la mémoire et le parcours de revue. Les mesures Playwright ne remplacent pas cette validation.
5. Pour poursuivre la convergence, isoler les lectures et la génération historiques manquantes avant de modifier les seuils. Garder les moteurs Numérique et Résultat inchangés.

## Reprise après convergence OCR et multipolice du 18 décembre

Lire `docs/war-results-identity-ocr-multifont.md` et le dossier Cloudflare existant. Le verrou v1 est conservé comme historique. Le verrou actif est `docs/war-results-identity-qualification-lock-v2.json`. Les rapports individuels sont dans l’archive privée de cette campagne.

La comparaison contrôlée a isolé les effets du modèle et des pixels Canvas. Les candidats navigateur couvrent 21/40 noms dans Chromium et 19/40 dans WebKit. Le mode multipolice progressif reste facultatif et le filtre s’abstient de tout changement sur ce rejeu. Les moteurs Numérique et Résultat sont inchangés.

Vérifier la CI du dernier HEAD et garder la PR #707 ouverte en brouillon. Le lot indépendant de huit captures reste attendu. Ne pas l’utiliser pour régler les seuils. Avant toute publication privée Cloudflare, obtenir l’autorisation explicite, vérifier le forfait et les droits de lecture de facturation, puis tester toutes les URL protégées. Ne pas déployer ni fusionner sans autorisation.

### Qualification du code

Le commit `50fd549500f42150bb30be665f6cd436a53174ad` a réussi les jobs Node, Python et navigateurs du [run 50274677100](https://github.com/Keryas777/msf/actions/runs/50274677100). Le rejeu privé sur captures réelles reste distinct des tests synthétiques de CI. Le rapport détaillé est sauvegardé dans la Bibliothèque sous `identite-ocr-multipolice-2026-12-18-prive.zip`.

GitHub indiquait la PR ouverte, en brouillon et fusionnable après ce commit. Aucune fusion ni aucun déploiement n’a été effectué.

## Reprise après campagne OCR du 19 décembre

Lire `docs/war-results-identity-ocr-models.md`, `docs/war-results-identity-preview-cloudflare.md` et le verrou v3. Les modèles et captures restent hors dépôt. Les sorties détaillées sont conservées dans l'archive privée de campagne.

Le modèle rapide local est facultatif. Le rejeu explicite est identique entre navigateurs, mais la couverture atteint 22/40 contre 26/40 historiquement. La sélection géométrique supplémentaire n'a pas amélioré les quatre champs vérifiés. Ne pas changer les seuils pour faire correspondre les réponses.

Vérifier la CI du dernier HEAD et conserver la PR #707 ouverte en brouillon. Attendre les huit captures indépendantes pour la qualification prévue au verrou, sans calibration. La validation physique iOS et Android reste à faire. La facturation Cloudflare exige Billing Read. Aucun environnement distant n'a été créé. Ne pas fusionner ni déployer sans autorisation.

### Qualification du 19 décembre

Le commit `4a3d2fad8cb9ded34275f96091557ffacabba669` a réussi les trois jobs Identité du [run 50415903337](https://github.com/Keryas777/msf/actions/runs/50415903337). Le rapport privé est sauvegardé dans la Bibliothèque sous `identite-ocr-localisation-2026-12-19-prive.zip`. Les deux workflows de mise à jour des capacités affichent un échec sans job retourné et restent hors du périmètre Identité. La branche était synchronisée avec main au moment du contrôle. Vérifier le HEAD et la CI après ce commit documentaire.

## Reprise après stabilisation du 19 décembre

Lire `docs/war-results-identity-candidate.md`, `docs/war-results-identity-preview-cloudflare.md` et le verrou v4. Le candidat fast-bicubic-v1 est prêt localement. Le rejeu complet donne 94 erreurs et 23 noms exacts avec une police, 93 erreurs et 23 noms exacts en multipolice. Les deux navigateurs ont réussi le parcours de revue local.

La prévisualisation Cloudflare reste à créer uniquement après lecture de facturation réussie, contrôle du forfait et des quotas, confirmation explicite de l'e-mail Access et vérification des permissions et de l'isolation. Voir la procédure dans le dossier Cloudflare. Aucune ressource distante créée. Ne pas fusionner la PR. Les huit captures indépendantes restent réservées, hors calibration.

Le rapport privé de campagne est conservé dans la Bibliothèque sous `identite-candidat-pratique-2026-12-19-prive.zip`.

### Qualification du candidat

Le commit `fa79b25f929a90fe89e98ed1079021c9d1f9b413` a réussi les jobs Node, Python et navigateurs du [run 50505117628](https://github.com/Keryas777/msf/actions/runs/50505117628). Deux workflows de capacités sans jobs retournés affichent un échec distinct de cette qualification.

GitHub signale encore la PR non fusionnable. Le contrôle Git local constate que `main` est déjà ancêtre de la branche et que `git merge-tree` ne produit aucun conflit. Ne pas forcer de fusion. Vérifier de nouveau l'état GitHub lors de la reprise.

## Reprise après contrôle ciblé et revue — 19 décembre

Lire `docs/war-results-identity-arbitration-review.md`, le dossier Cloudflare et le verrou v5. L’arbitrage explique les 10 écarts du témoin PSM 7. Les seuils restent inchangés. La revue distingue maintenant les lectures, hypothèses, suggestion et transcription humaine. Les essais locaux Chromium et WebKit avec références progressives ont réussi, y compris recadrage individuel et export.

La création Cloudflare reste suspendue à la vérification effective du budget nul et à la confirmation explicite de l’adresse Access. Le connecteur ne dispose pas de Billing Read. La procédure manuelle est documentée dans le dossier Cloudflare. Aucun déploiement ni fusion. Les huit captures indépendantes restent réservées. Ne pas modifier les moteurs Numérique et Résultat.

La procédure mobile figure dans `docs/war-results-identity-mobile-test.md`. Le rapport privé est sauvegardé sous `identite-revue-arbitrage-2026-12-19-prive.zip`. Le fichier de références locales est fourni séparément dans la Bibliothèque.

Qualification du code `4ef8782016381cbd4925a6b07d7094e4dce8626b` réussie pour les trois jobs Identité du [run 50508308347](https://github.com/Keryas777/msf/actions/runs/50508308347). Deux workflows de capacités distincts ont affiché un échec. La PR demeure ouverte, en brouillon et non fusionnée. GitHub la signale non fusionnable, alors que `main` est ancêtre de la branche au contrôle Git local. Ne pas forcer de fusion.
