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
