# Proposition de prévisualisation privée sur iPhone

Aucun environnement distant n’a été créé ou déployé. Cette proposition attend une autorisation explicite.

## Architecture envisagée

Créer un Worker distinct réservé au laboratoire, avec des fichiers statiques issus de la branche expérimentale. Protéger ce seul Worker avec Cloudflare Access et une politique limitant l’accès aux adresses approuvées. Le navigateur importe les captures et les références depuis l’appareil. Les fichiers privés restent locaux et ne font pas partie des assets servis.

Le compte principal connecté présente 11 Workers et deux applications Access existantes lors de l’inventaire en lecture seule. Le laboratoire doit utiliser son propre nom, sa propre application Access et aucune liaison aux données de production. Vérifier les noms disponibles et la politique avant toute création.

## Conditions préalables

1. Confirmer le budget du compte et les limites du forfait gratuit. Les requêtes d’assets statiques sont annoncées gratuites par Cloudflare. Les requêtes exécutant du code Worker restent soumises aux quotas du forfait. Aucun service payant ni abonnement supplémentaire ne doit être activé.
2. Préparer une liste blanche d’adresses et une méthode de connexion Access disponible sur Safari. Activer la protection du Worker dédié avant de rendre son URL accessible. Couvrir les URL workers.dev et les éventuelles URL de prévisualisation. Désactiver les routes inutiles.
3. Vérifier depuis une session non autorisée que HTML, JavaScript, CSS, assets OCR et URL de prévisualisation sont tous bloqués. Vérifier aussi la connexion autorisée et l’absence de partage de l’origine avec la production.
4. N’inclure aucune capture, police propriétaire ou donnée privée dans les assets. Vérifier les dépendances OCR et leur chargement réseau. Préférer des ressources OCR autorisées servies avec le laboratoire si leur licence le permet.
5. Après autorisation, ouvrir l’URL protégée dans Safari, importer une capture de développement et effectuer la revue et l’export privé. Relever les temps et les éventuels arrêts mémoire sur l’appareil.
6. Prévoir la suppression du seul Worker et de sa seule application Access à la fin de l’essai. Ne modifier aucun Worker, domaine ou paramètre Access partagé.

## Sources

- [Protection d’un Worker avec Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- [Tarification et limites Workers](https://developers.cloudflare.com/workers/platform/pricing/)
- [Protection des prévisualisations](https://developers.cloudflare.com/workers/previews/custom-domains/)

La gratuité et l’isolation restent à confirmer sur le compte au moment d’une éventuelle création. Le kit HTTPS local demeure disponible dans la procédure de qualification privée.

## Préparation de la mise à jour

Après autorisation explicite, préparer un manifeste des seuls fichiers HTML, CSS et JavaScript nécessaires au laboratoire. Exclure les captures, atlas, polices, rapports et fichiers de référence. Les références sont choisies par le sélecteur de fichiers local et restent dans la mémoire du navigateur. Vérifier dans l’onglet réseau de Safari qu’aucun contenu importé ne quitte l’appareil.

Créer un Worker dédié avec assets statiques et Access limité à l’utilisateur autorisé. Vérifier les URL workers.dev et de prévisualisation ainsi que tout domaine associé, en session anonyme et autorisée. Désactiver les routes inutiles. Une mise à jour doit remplacer uniquement les assets de ce Worker après contrôle du manifeste et de ses empreintes. Vérifier le forfait gratuit et les quotas du compte avant toute création. Aucun déploiement n’est autorisé par cette procédure seule.

## Dossier opérationnel préparé le 17 décembre 2026

Aucune création ou publication distante n’a été effectuée. L’inventaire en lecture seule du compte principal a retrouvé 11 Workers et 2 applications Access. La lecture des abonnements a été refusée faute de permission Billing Read. Le budget réel du compte reste donc à vérifier dans le tableau de bord avant toute opération distante.

### Préparation locale

Depuis la racine du dépôt, disposer de Tesseract.js et de son core en version 5.0.0 ainsi que du modèle anglais gzip sous licence vérifiée. Le dossier de sortie doit être neuf et extérieur au dépôt.

```bash
npm install --prefix /chemin/prive/dependances --no-save --package-lock=false \
  tesseract.js@5.0.0 tesseract.js-core@5.0.0 playwright@1.54.0 @tesseract.js-data/eng@1.0.0
python3 experiments/war-result-recognition/tools/identity-prepare-private-preview.py \
  --dependencies /chemin/prive/dependances/node_modules \
  --traineddata /chemin/prive/dependances/node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz \
  --output /chemin/prive/identite-preview
NODE_PATH=/chemin/prive/dependances/node_modules node \
  experiments/war-result-recognition/tools/identity-preview-smoke.cjs /chemin/prive/identite-preview
```

Le générateur copie les scripts et styles explicitement référencés par la page, les composants OCR publics épinglés et leurs licences. Il ajoute une configuration OCR locale, des en-têtes de sécurité et un inventaire SHA-256 extérieur au dossier servi. Vérifier la licence et la provenance du modèle choisi avant publication. Aucun fichier de capture, police de jeu, atlas ou rapport privé ne doit être ajouté au dossier. Le test local vérifie une lecture OCR synthétique et l’absence de requête externe observée dans la page. Il ne valide pas Cloudflare Access.

### Après autorisation explicite seulement

1. Vérifier dans le compte principal le forfait et les quotas Workers et Zero Trust, les éventuels frais Access et l’absence de passage au forfait payant. Les assets statiques sont annoncés gratuits et illimités. Les invocations du code Worker restent soumises aux quotas du forfait. Refuser toute activation payante ou doute sur la facturation.
2. Choisir un nom de Worker inédit réservé à ce laboratoire. Prévoir uniquement des assets statiques, sans liaison D1, R2, KV, secret, route de production ou domaine partagé. Permissions nécessaires à l’opérateur autorisé aux seuls périmètres utiles de gestion des Workers et des applications Access. Billing Read suffit à consulter la facturation.
3. Préparer une application Access propre à ce Worker, destination `worker` couvrant ses URL de service et de version, avec une politique Allow limitée aux adresses approuvées. Ne pas modifier les politiques globales. Vérifier dans la configuration que les URL de version et de prévisualisation sont désactivées si inutiles. Si la protection ne peut pas être établie avant l’exposition du premier contenu, arrêter la publication.
4. Après autorisation, publier uniquement le dossier contrôlé dans ce Worker distinct. Utiliser l’outil Cloudflare déjà configuré pour le projet ou la procédure officielle de déploiement des assets. Comparer les empreintes des fichiers servis au manifeste. Ne jamais envoyer les fichiers privés choisis dans le navigateur.
5. Tester en session anonyme et avec un compte non autorisé la racine, le HTML, chaque famille JS/CSS, le worker OCR, les fichiers WASM et le modèle, ainsi que toutes les URL workers.dev, de version, de prévisualisation et tout domaine associé. Attendre une redirection Access ou un refus. Vérifier aussi l’accès autorisé et le trafic réseau pendant l’import local sur Safari.
6. Pour une mise à jour, reconstruire le dossier depuis le SHA choisi, comparer le manifeste, refaire les contrôles d’accès et de facturation et ne remplacer que ce Worker. Pour supprimer l’essai, retirer ses routes et URL, son application Access dédiée et ce seul Worker après vérification des noms. Confirmer l’indisponibilité des anciennes URL et l’absence de modification des autres services.

Les URL de version peuvent être publiques par défaut. La protection de tous les Workers affecterait les autres projets et reste exclue. Les informations de facturation du compte n’ont pas pu être lues avec la connexion disponible.

Sources officielles consultées le 17 décembre 2026

- https://developers.cloudflare.com/workers/configuration/cloudflare-access/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/

### Séquence de mise en service proposée

Dans le tableau de bord du compte principal, relever le sous-domaine `workers.dev`, le forfait et les quotas. Choisir un nom inédit, par exemple `msf-identity-lab-private`, après vérification de sa disponibilité. Préparer une application Access auto-hébergée pour le nom d’hôte prévu, avec une politique Allow limitée aux adresses approuvées et aucun accès anonyme. Vérifier la couverture de toutes les routes avant de transférer le moindre contenu. Si le tableau de bord exige un Worker existant pour la destination `worker`, prévoir d’abord une protection du nom d’hôte et ne servir aucun contenu tant que la protection du Worker n’est pas confirmée.

Créer le Worker isolé uniquement après autorisation. Dans ses paramètres, conserver uniquement la route `workers.dev` protégée, désactiver les URL de version et de prévisualisation inutiles, et vérifier qu’aucune liaison ou route partagée n’est configurée. Dans Access, choisir la protection de ce Worker seul lorsque cette option est disponible. Ne jamais activer « Protect all Workers ». Le dossier statique préparé localement est la seule source autorisée pour le transfert. Le manifeste SHA-256 reste hors du dossier servi.

Après mise en service autorisée, vérifier en navigation privée les URL de `index.html`, d’un script, de `ocr/worker.min.js`, d’un fichier WASM, de `ocr/eng.traineddata.gz`, des routes de version et des éventuels alias. Un accès anonyme doit être refusé ou redirigé vers Access. Vérifier aussi un compte non autorisé. Si une route répond directement avec son contenu, désactiver immédiatement le service dédié et corriger la protection avant reprise.

Sur Safari iPhone, se connecter via Access, importer une capture et un pack de références depuis Fichiers, lancer la lecture puis le classement facultatif et la revue. Les fichiers restent dans le navigateur. Contrôler l’absence de requête sortante contenant les données importées, le téléchargement JSON et les temps. La suppression doit retirer les seules ressources du laboratoire et vérifier que les autres Workers et applications Access sont inchangés.

## Vérification du 18 décembre

La lecture seule du compte principal a retrouvé 11 Workers et deux applications Access. La lecture des abonnements a été refusée faute de permission de facturation. Une personne disposant de Billing Read doit confirmer les forfaits et quotas effectifs avant toute création. L’accès aux paramètres de Workers et d’Access doit être limité aux ressources dédiées. Aucun environnement n’a été créé.

La documentation Cloudflare distingue les URL de service, de version, de prévisualisation et de déploiement. Désactiver `workers.dev` ne désactive pas les autres URL. Vérifier la destination Access du Worker dédié et chaque alias, ainsi que l’absence de route ou de liaison partagée. Les URL alternatives inutiles doivent être désactivées. Les assets statiques sont annoncés gratuits et illimités. Les invocations du Worker et les fonctions Access restent à vérifier selon le forfait réel.

Sources officielles consultées le 18 décembre 2026

- https://developers.cloudflare.com/workers/configuration/routing/workers-dev/
- https://developers.cloudflare.com/workers/configuration/cloudflare-access/
- https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/

## Contrôle des permissions du 19 décembre

La lecture de facturation a de nouveau été refusée avec HTTP 403 et la permission requise `billing:read`. Le forfait et l'absence de frais ne sont donc pas confirmés pour ce compte. Demander à un administrateur une lecture de facturation et des quotas effectifs. Les permissions prévues pour une éventuelle création sont Workers Scripts Write et Access: Apps and Policies Write, limitées autant que possible au laboratoire. Elles ne sont pas nécessaires pour les essais locaux. Leur présence effective pour une création n'a pas été vérifiée par une écriture.

La procédure existante reste applicable. Un Worker dédié, sans liaison partagée, servirait uniquement les fichiers publics du dossier préparé. Le modèle rapide facultatif et les références restent des fichiers locaux choisis sur l'appareil. Le modèle de démonstration partagé et les fichiers OCR de la prévisualisation doivent être contrôlés avant publication. Aucune capture importée ne doit sortir du navigateur. Vérifier Access sur le nom d'hôte et les URL alternatives, désactiver les URL inutiles et tester un accès anonyme et un compte refusé. Confirmer le budget nul et les limites avant toute opération. Aucune ressource distante n'a été créée ou modifiée.

## Autorisation conditionnelle du 19 décembre

Le connecteur Cloudflare Primary a pu lire la liste des Workers et des applications Access. La lecture des abonnements a été refusée avec HTTP 403, permission manquante `billing:read` ou `billing:write`. Seule **Billing Read** est nécessaire. Le forfait et les quotas effectifs restent non vérifiés. Aucune création ni modification Cloudflare n'a été effectuée.

### Intervention sur le connecteur

Dans ChatGPT, ouvrir Paramètres > Plugins (ou Applications), sélectionner Cloudflare puis le compte Primary. Si l'option Reconnecter est proposée, la choisir et vérifier que l'autorisation du fournisseur inclut Billing Read. Ne pas sélectionner Billing Write et ne pas modifier la connexion Lugdurum. Les réglages « Demander l'autorisation » de ChatGPT ne donnent pas de nouveaux droits au fournisseur.

Si Billing Read n'est pas proposé, demander à l'administrateur du connecteur ou au support du fournisseur d'ajouter la portée `billing:read` pour ce compte. Le connecteur ne permet pas de choisir arbitrairement une portée depuis cette session. Ne transmettre aucun jeton dans le chat. Une fois la connexion corrigée, refaire la lecture des abonnements. Cloudflare documente aussi Billing Read dans les permissions Account des jetons API, mais un jeton séparé ne modifie pas les droits du connecteur.

L'adresse autorisée doit être explicitement confirmée par le propriétaire. Aucun e-mail de connexion au connecteur ne vaut confirmation de l'adresse Access.

### Conditions préalables à toute création

Vérifier le forfait gratuit et les quotas effectifs de Workers et Access, les éventuels frais d'usage et l'absence de souscription payante nécessaire. Si un contrôle échoue, arrêter. Les droits d'écriture prévus sont Workers Scripts Write et Access: Apps and Policies Write, avec restriction maximale des ressources. Les lectures réussies ne prouvent pas les droits d'écriture.

Préparer uniquement un Worker dédié et ses assets statiques, sans liaison à une ressource existante. Appliquer Access au seul Worker et à l'e-mail confirmé. Désactiver les URL de version et de prévisualisation inutiles. Vérifier les URL alternatives et les accès anonymes et refusés. Servir uniquement le dossier public généré, incluant le modèle libre et sa licence. Ne jamais servir les captures, les références propriétaires, ni le manifeste privé. Les fichiers importés sont traités sur l'appareil. Ne modifier aucun Worker, domaine, route ou application Access existant.

Sources officielles

- https://help.openai.com/en/articles/20001494-connecting-and-managing-app-accounts-in-chatgpt
- https://help.openai.com/en/articles/20001495-managing-app-permissions-in-chatgpt
- https://developers.cloudflare.com/billing/understand/billing-permissions/
- https://developers.cloudflare.com/workers/configuration/cloudflare-access/

## Vérification manuelle et décision du 19 décembre

Le connecteur Primary refuse toujours la lecture des abonnements sans `billing:read`. Une reconnexion n’accorde cette portée que si le fournisseur la propose effectivement. Aucun réglage d’autorisation de ChatGPT ne peut l’ajouter. Ne pas demander Billing Write, une clé globale ou modifier la connexion Lugdurum.

Une vérification manuelle par le titulaire du compte est possible dans le tableau de bord Cloudflare. Sélectionner le compte Primary, puis **Manage Account > Billing > Subscriptions** pour relever les forfaits actifs et **Billable Usage** pour les usages facturables. Dans **Workers & Pages**, consulter le forfait et les quotas du compte, puis dans **Zero Trust > Settings > Account** vérifier le forfait et les sièges Access. Les intitulés peuvent varier selon la version du tableau de bord. Relever les limites applicables, l’usage courant, tout dépassement facturable et la possibilité de rester au forfait gratuit. Les alertes de budget ne bloquent pas les dépenses.

Conserver une preuve datée et expurgée des forfaits, limites et usages pertinents. Ne partager aucun moyen de paiement, jeton ou secret. Une absence de facture passée ne suffit pas à garantir l’absence de frais futurs. Si le compte est payant, si les quotas sont partagés sans garantie suffisante ou si une opération exige une offre payante, suspendre la création. Une preuve manuelle doit établir effectivement que les ressources envisagées restent à 0 €.

Avant création, obtenir aussi l’adresse e-mail explicitement confirmée pour Access. Vérifier que l’application dédiée couvre le nom de service et toutes ses URL alternatives, sans modifier la protection globale ni les autres projets. Refuser toute exposition directe des assets. Vérifier en session non authentifiée, puis avec l’identité autorisée et une identité non autorisée. Les captures et références typographiques sont importées localement. Aucun déploiement n’a été réalisé lors de ce contrôle.
