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
