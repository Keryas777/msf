# Qualification privée de War Results Vision Identité

## Préparer le corpus

Le corpus historique de 40 noms reste réservé au développement. Les deux exports numériques de 5 et 18 captures contiennent 23 SHA-256 distincts, tous présents dans le manifeste plus récent de 52 entrées. Le rapprochement porte sur les fichiers et leurs empreintes. L’entraînement et la qualification se décident par séance et par identité d’alliance.

Pour chaque original, conserver en privé SHA-256, type d’écran, dimensions, séance ou date approximative, appareil si connu et identifiants stables d’alliance. Un alias identique entre captures suffit pour identifier un chevauchement si l’encodage exact du nom est ambigu. Vérifier les doublons SHA-256 et les proximités perceptuelles. Un rendu ou un réencodage apparent reste à confirmer. Tout groupe lié à des images ou des identités déjà utilisées dans le chantier Identité est réservé au développement. Une capture de la campagne Numérique peut faire partie de la qualification si son usage est resté numérique et si sa séance et ses identités sont séparées.

Les candidats provenant du manifeste restent en quarantaine avant vérification. Pour compléter le corpus, rechercher en priorité les 20 originaux historiques dont le SHA-256 manque, ou préparer des captures nouvelles au format PNG ou JPEG. Des classements et des résultats de guerre issus de séances distinctes sur iOS et Android donnent une couverture des deux types d’écran. Le fichier privé d’inventaire contient les empreintes manquantes.

## Protocole avant ouverture des captures de qualification

1. Enregistrer en privé le SHA du code, les SHA des deux jeux d’images, le découpage par séance et identité et les paramètres de chaque témoin. Pour les noms de classement, figer le localisateur et les extensions symétrique et asymétrique. Sur les résultats de guerre, enregistrer les zones source réellement localisées et les revoir après le premier passage.
2. Choisir les témoins avant mesure. Conserver RGB PSM 11 symétrique, RGB PSM 7 asymétrique et la suggestion combinée filtrée du dernier benchmark historique lorsque les entrées concordent. Les variantes itératives restent des expériences de développement.
3. Produire deux annotations privées lorsque la transcription visuelle est délicate. Marquer les homoglyphes, le décor, les couleurs incertaines, les espaces typographiques et les symboles non transcrits. Conserver les identités Unicode confirmées par une source autorisée à part.
4. Capturer les sorties et les mesures avant tout ajustement. Les métriques couvrent CER, top 1, top 5, couverture, oracle, erreurs acceptées, abstentions, pertes de noms exacts, durée et mémoire disponible. Le test sur appareil physique relève également la durée jusqu’à la première proposition et la réussite du téléchargement privé.
5. Conserver les résultats initiaux si une retouche suit. Utiliser de nouvelles séances pour une autre qualification indépendante.

## Rejeu avec le véritable OCR sur ordinateur

Depuis un clone de la branche expérimentale, installer les dépendances dans le clone local.

```bash
npm install --no-save --package-lock=false playwright@1.54.0 tesseract.js@5.0.0 tesseract.js-core@5.0.0
npx playwright install chromium webkit
node experiments/war-result-recognition/tools/identity-real-ocr-browser.cjs \
  --tessdata /chemin/prive/eng.traineddata \
  --capture /chemin/prive/capture.png --field opponentAlliance \
  --full-review --output /chemin/prive/rejeu-identite.json
```

Le rejeu importe la capture via la page Vision, vérifie son SHA-256 et exécute le vrai OCR navigateur en mode émulé. Par défaut, il utilise le localisateur du laboratoire. Pour un témoin géométrique connu, utiliser `--rect x,y,largeur,hauteur` dans le repère de la capture. Sans rectangle fourni, `--full-review` clique aussi sur **Tester les deux noms d’alliance** et contrôle les deux diagnostics téléchargés. Le parcours complet relève les agrandissements disponibles, vérifie le passage d’un caractère hors du plan multilingue et d’une marque combinatoire par l’éditeur, puis contrôle l’export avant confirmation humaine. La correction simulée est conservée à part de la proposition initiale. Utiliser `--browser chromium` ou `--browser webkit` pour isoler un navigateur.

Le rapport indique la durée jusqu’au premier résultat du laboratoire, le temps de préparation de la fiche complète et, sous Linux lorsque disponibles, les mesures PSS échantillonnées de l’arbre de processus Playwright. Ces mesures englobent le navigateur et le programme de rejeu sur cet ordinateur. Sans `--capture`, la commande utilise une image synthétique. Le modèle anglais est servi depuis le chemin local fourni et son empreinte figure dans le rapport. Utiliser `eng.traineddata.gz` de la distribution référencée dans la page pour comparer avec le modèle du laboratoire.

## Test sur Safari iPhone

Lancer la prévisualisation depuis le clone sur un ordinateur du même réseau local. Utiliser un certificat local déjà reconnu par l’iPhone et valable pour l’adresse ou le nom choisi. Les chemins de certificat et de clé sont des fichiers locaux.

```bash
python3 experiments/war-result-recognition/tools/identity-private-preview.py \
  --bind ADRESSE_IP_LOCALE --port 8765 \
  --cert /chemin/local/certificat.pem --key /chemin/local/cle.pem
```

Ouvrir sur Safari l’URL HTTPS affichée par le script. Importer un original PNG ou JPEG issu du développement. Dans le laboratoire, lancer une première lecture Identité, puis utiliser **Analyser les captures** pour la fiche de revue. Contrôler la proposition, les alternatives et les couleurs, agrandir une divergence si elle est signalée, effectuer une correction par point de code, confirmer visuellement la fiche puis télécharger **Exporter la revue Identité privée**. Vérifier le fichier JSON dans Téléchargements. Le serveur fournit les scripts et styles du laboratoire. La capture reste dans le navigateur. L’OCR de la page utilise ses dépendances CDN habituelles au premier chargement. Arrêter le serveur après le test avec Ctrl+C.

Pour un essai à domicile sans certificat existant, créer une autorité de développement dédiée avec [mkcert](https://github.com/FiloSottile/mkcert). Sur l’ordinateur, lancer `mkcert -install` puis `mkcert -cert-file identite-cert.pem -key-file identite-key.pem ADRESSE_IP_LOCALE`. Trouver le certificat racine public `rootCA.pem` avec `mkcert -CAROOT`. Transférer uniquement ce certificat public à l’iPhone, par exemple via AirDrop sur Mac. Installer le profil puis activer la confiance dans **Réglages → Général → Informations → Réglages des certificats**. Garder la clé de l’autorité et la clé du serveur sur l’ordinateur. Arrêter le serveur et retirer le profil de test de l’iPhone après l’essai. [Assistance Apple](https://support.apple.com/fr-fr/102390)
