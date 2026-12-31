# LoSP Video — préparation administrative des médias

LoSP Video diffuse exclusivement le catalogue distant publié par l’administration LoSP Media. Le lecteur ne prend pas de fichier personnel, ne crée aucune vidéothèque locale et n’offre aucun outil de conversion. Il lit les médias autorisés par le Worker, qui garde les permissions et masque le fournisseur de stockage.

La préparation, la compression, le transcodage, la transcription, la traduction et le doublage sont des opérations d’administration effectuées avant publication. Les scripts ci-dessous fonctionnent localement; le workflow cloud permet aussi de traiter un brouillon vidéo déjà présent dans le R2 LoSP, sans ordinateur personnel. Le joueur ne peut ni importer ni convertir de fichiers.

## Essai de traitement sur runner cloud

Le workflow `.github/workflows/publish-sintel-demo.yml` télécharge la source publique Sintel, vérifie son empreinte, extrait les sous-titres intégrés, teste Whisper.cpp, Argos Translate et Piper, crée un flux HLS et charge le paquet directement dans le bucket R2 privé existant. Le jeton Cloudflare permet au script d’envoyer le paquet préparé au bucket existant; il n’est pas écrit dans les journaux. Le workflow ne conserve pas de vidéo comme artefact GitHub et prévalide la charge sous le plafond applicatif LoSP Media de 3,9 Go. La fiche de démonstration est privée, réservée à l’administration.

Cet essai couvre un film complet sur runner hébergé. Sintel est une démo privée réservée à l’administration.

## Traiter un brouillon privé dans le cloud

Depuis l’administration LoSP Media, importez le fichier original en choisissant **Administrateurs uniquement · brouillon**. Dans le panneau **Préparer une vidéo sur le runner cloud**, sélectionnez ce brouillon, copiez son identifiant et ouvrez le workflow GitHub. Collez l’identifiant, choisissez anglais ou français comme langue source et l’autre langue comme cible, puis cochez le doublage si vous souhaitez lancer aussi la séparation Demucs et la synthèse Piper.

Le workflow est manuel et n’accepte que les vidéos brouillons stockées dans le fournisseur R2 LoSP qualifié. Il télécharge la source dans l’espace éphémère d’un runner hébergé, génère la transcription et sa traduction, crée les renditions HLS sans agrandir la source, puis envoie directement les résultats au bucket privé. Avec le doublage coché, Demucs sépare la voix de l’accompagnement avant que Piper fabrique la piste cible. Les sous-titres et le flux restent privés pour relecture; la publication reste une décision administrative distincte.

Aucun artefact vidéo n’est conservé dans GitHub. Le workflow prévalide les objets existants et la sortie sous le plafond applicatif LoSP Media de 3,9 Go. Le traitement peut durer longtemps, surtout avec la séparation audio; aucun frais de runner n’est prévu pour ce dépôt public et l’envoi reste limité au quota existant. Les sources stockées chez un fournisseur autre que R2 ne sont pas encore prises en charge par ce workflow.



## Format de publication recommandé

Pour le catalogue principal, privilégiez HLS VOD avec vidéo H.264/AVC et audio AAC-LC. Ce profil fonctionne avec le HLS natif de Safari et avec Shaka Player sur les navigateurs compatibles. Le transcodeur crée des renditions audio HLS distinctes partagées entre les qualités vidéo. Importez les sous-titres WebVTT générés comme pistes annexes depuis l’administration. DASH reste accepté quand un package existant apporte un bénéfice, avec H.264/AAC et sous-titres WebVTT ou TTML.

Pour les clips ou médias simples qui n’ont pas besoin de plusieurs qualités, un MP4 H.264/AAC avec fast start réduit la complexité. Le Worker refuse la publication des sources non préparées; les formats d’entrée restent des brouillons privés jusqu’à leur conversion. AV1/HEVC peuvent réduire le débit dans certains environnements, mais H.264 garde la meilleure compatibilité iOS/Android/ordinateur; ne les choisissez qu’avec une variante H.264 de repli.

## Compresser une vidéo MP4

    bash tools/losp-media-video/compress-video.sh "source.mkv" "sortie-optimisee.mp4" 23

Le script encode en H.264/AAC, limite le grand côté à 1 920 pixels et garde toutes les pistes audio et leurs métadonnées. Le CRF accepte 18 à 30; 23 est le réglage de départ. Un chiffre plus haut réduit généralement davantage le fichier avec une perte d’image plus visible. La compression ne garantit pas une sortie plus petite : comparez les tailles et contrôlez l’image, la synchronisation et chaque piste avant publication. L’original n’est jamais remplacé. Les sous-titres sont à importer séparément.

## Créer un flux HLS adaptatif avec plusieurs langues audio

    bash tools/losp-media-video/transcode-hls.sh "source-multilingue.mkv" "sortie-hls"

Le transcodeur local produit une échelle H.264 sans agrandir la source : 1080p, 720p et 480p lorsque ces niveaux sont présents, avec 1440p et/ou 2160p pour les sources correspondantes. Il garde également la résolution verticale native comme meilleure rendition lorsqu’elle se situe entre ces niveaux, puis écrit des segments de six secondes et un manifeste maître. Le débit audio est partagé entre les renditions vidéo. Chaque piste audio incorporée dans la source devient une vraie rendition AAC du groupe audio HLS; les deux qualités vidéo partagent ce groupe au lieu de dupliquer l’audio pour chaque qualité. Le premier audio est marqué par défaut. Les langues et noms proviennent des métadonnées de piste. Si elles manquent, attribuez-les avant le transcodage avec FFmpeg, par exemple : ffmpeg -i source.mkv -map 0 -metadata:s:a:0 language=eng -metadata:s:a:1 language=fra sortie.mkv.

Dans LoSP Media Administration, choisissez **Importer un flux adaptatif** et sélectionnez le dossier complet, manifeste compris. Vérifiez la taille produite et gardez les segments ensemble. Les transcodages HLS/MP4 peuvent rester volumineux; ils ne créent pas de capacité de stockage.

## Importer de vraies pistes audio indépendantes

Dans l’administration, choisissez **Piste audio** et sélectionnez une ou plusieurs pistes déjà synchronisées. Formats acceptés : M4A, MP3, WAV, AAC, OGG et Opus. Des noms comme film.en.m4a et film.fr.m4a préremplissent la langue. Chaque fichier devient une entrée du catalogue distant et se cale sur la position de la vidéo.

Une piste annexe doit couvrir le même montage et la même durée que la vidéo. Corrigez tout décalage avant publication. Pour extraire une langue présente dans un conteneur :

    ffmpeg -i "source.mkv" -map 0:a:1 -vn -c:a aac -b:a 128k "film.fr.m4a"

Remplacez 0:a:1 par l’index audio voulu. Pour garder ces langues dans HLS, utilisez le transcodeur ci-dessus plutôt que de fabriquer un package où les variantes vidéo possèdent chacune leur copie d’audio.

## Générer des sous-titres localement

Installez et compilez [whisper.cpp](https://github.com/ggml-org/whisper.cpp), puis téléchargez localement un modèle multilingue compatible. Le script extrait la piste audio choisie avec FFmpeg, puis demande à whisper-cli un fichier WebVTT :

    bash tools/losp-media-video/generate-subtitles.sh "source-video.mkv" "models/ggml-base.bin" fr "film.fr.vtt" 0

Le dernier argument est l’index de piste audio (0 par défaut). Utilisez auto comme langue pour la détection. La vidéo est décodée sur place; aucun service de transcription n’est appelé. Relisez les noms, termes MSF, dialogues difficiles et timecodes.

## Traduire les sous-titres sans déplacer les timecodes

Installez Argos Translate et le modèle de langues une seule fois :

    python3 -m pip install argostranslate
    argospm update
    argospm search --from-lang en --to-lang fr
    argospm install translate-en_fr

Puis traduisez un fichier VTT ou SRT en VTT :

    python3 tools/losp-media-video/translate-subtitles.py "film.en.vtt" en fr "film.fr.vtt"

Le script traduit le texte des répliques et garde les identifiants, réglages et timecodes des cues. L’installation des modèles nécessite Internet; la traduction utilise ensuite les modèles installés localement. Vérifiez la paire de langues disponible et relisez toujours le résultat avant publication.

## Générer une piste de doublage

[Piper](https://github.com/OHF-Voice/piper1-gpl) peut générer gratuitement une voix locale. Installez Piper, téléchargez un modèle de voix compatible et vérifiez sa licence :

    python3 -m pip install piper-tts numpy
    python3 -m piper_tts.download_voices --data-dir voices fr_FR-siwis-medium

À partir d’un WebVTT français et d’une piste d’ambiance sans dialogues (musique/effets), générez un vrai fichier audio calé sur les timecodes :

    python3 tools/losp-media-video/generate-dub-track.py "film.fr.vtt" "voices/fr_FR-siwis-medium.onnx" "film-music-effects.wav" "film.fr.m4a"

Le script synthétise chaque réplique localement, la place à son timecode et la mixe avec la piste sans voix. Écoutez le résultat entier; les répliques longues, chevauchements, noms MSF et niveaux demandent une vérification humaine. La sortie M4A peut ensuite être ajoutée dans l’administration comme piste audio française distincte.

## Extraire une affiche ou une miniature

    bash tools/losp-media-video/extract-thumbnail.sh "film.mp4" "film-poster.jpg" 42

Le script extrait une image locale, la réduit au grand côté de 1 280 pixels et la laisse prête à importer comme couverture de la vidéo.

## Démonstration sous licence libre

Sintel est distribué sous CC BY 3.0. Son site de téléchargement fournit des sous-titres français/anglais et une piste musique/effets sans dialogues. L’administration peut y préparer un package HLS local, générer une piste française avec Piper, importer l’anglais d’origine, le doublage français, les deux sous-titres et une affiche, puis prévisualiser le brouillon privé avant publication. Le lecteur ne charge que cette copie publiée par LoSP; il ne lit pas une URL de démonstration externe.

## Catalogue et affiches vidéo

Le catalogue joueur présente les ajouts récents, la reprise, les collections, les catégories, les favoris et les vidéos longues ou courtes. L’appui sur une affiche ouvre d’abord une fiche issue des métadonnées du catalogue; la lecture ne démarre qu’avec le bouton « Regarder » ou « Reprendre ». Pour les flux HLS et DASH, la fiche lit les renditions du manifeste afin d’afficher les qualités disponibles et les pistes audio déclarées.

Dans l’administration commune, le type « Affiche vidéo / couverture de comic » associe ou remplace l’image liée au média et affiche un aperçu avant envoi. Les affiches vidéo sont conçues au format portrait 2:3 et s’affichent sans rognage; les couvertures de comics gardent leur fonctionnement existant. Les affiches restent des médias distants protégés par le Worker.

## Stockage et publication

Le Worker garde l’authentification, les contrôles d’accès et le routage vers le fournisseur configuré; le lecteur ne reçoit pas l’identité du fournisseur. Le quota R2 connu est de 3,9 Go. La vidéothèque complète dépasse cette capacité : l’import de masse dépend du multistockage gratuit et du gestionnaire commun pris en charge par LoSP Media. Aucun forfait payant n’est requis par ces outils locaux.

## Vérifier la chaîne de compression et de diffusion

Exécutez le test local synthétique (il ne lit aucun média personnel et n’envoie rien au stockage) :

    bash tools/losp-media-video/test-pipeline.sh

Le workflow GitHub Actions LoSP Video exécute le même contrôle sur un runner Linux hébergé. Il vérifie FFmpeg/ffprobe, la compression MP4 H.264/AAC, la conservation de deux pistes audio et un manifeste HLS bilingue avec deux renditions audio et les trois qualités 1080p, 720p et 480p. L’échelle ajoute 1440p ou 2160p uniquement si la source atteint ces résolutions.

Cette recette valide les outils avec des données synthétiques. Elle ne constitue pas encore le traitement cloud des vidéos du catalogue : ce dernier demande un transfert privé et temporaire depuis/vers le stockage LoSP. Les scripts restent utilisables localement tant que cette orchestration n’est pas branchée.
