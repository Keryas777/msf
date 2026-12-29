# LoSP Studio

Éditeur statique d’infographies MSF, rangé dans /docs/studio pour rester indépendant des pages existantes.

## Version de départ

- 9 modèles paramétrables : Tour Stark, composition, War Counter, raid, tier list, ISO-8, carte joueur, alliance et événement.
- Catalogue de personnages, équipes et alliances lu depuis /docs/data, sans copie parallèle.
- Fonds vectoriels procéduraux, palettes d’alliance, formats portrait, story, carré et paysage.
- Sélection directe des portraits, groupes et étages réordonnables, textes modifiables, annulation et rétablissement.
- Import local de roster ou lecture à la demande d’une collecte d’alliance. La collecte publique choisie est relayée en lecture seule. Les imports locaux, choix et créations sont traités et conservés dans le navigateur.
- Créations conservées dans localStorage, export de projet JSON, SVG, PNG/JPEG, impression PDF et partage natif quand le navigateur le permet.

Les propositions issues du référentiel et les tris calculés depuis la puissance sont étiquetés comme tels. Ils ne sont jamais présentés comme des équipes réellement jouées.

## Prévisualisation privée

workers/losp-studio-preview/worker.js sert la branche de prévisualisation et relaie uniquement les fichiers MSF publics autorisés par liste blanche. Le Worker ne reçoit aucun projet ni fichier importé. Il relaie les collectes publiques demandées, sans les enregistrer. Cloudflare Access protège le domaine du Worker.

Aucune bibliothèque externe ou API payante n’est requise.