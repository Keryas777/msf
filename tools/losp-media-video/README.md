# LoSP Video — préparation administrative des médias

LoSP Video diffuse exclusivement le catalogue distant publié par l’administration LoSP Media. Le lecteur ne prend pas de fichier personnel, ne crée aucune vidéothèque locale et n’offre aucun outil de conversion. Il lit les médias autorisés par le Worker, qui garde les permissions et masque le fournisseur de stockage.

La préparation, la compression, le transcodage, la transcription, la traduction et le doublage sont des opérations d’administration effectuées avant publication. Les scripts de ce dossier travaillent localement sur le poste administrateur; les vidéos ne sont pas envoyées à un service tiers.

## Format de publication recommandé

Pour le catalogue principal, privilégiez HLS VOD avec vidéo H.264/AVC, audio AAC-LC et sous-titres WebVTT. Ce profil fonctionne avec le HLS natif de Safari et avec Shaka Player sur les navigateurs compatibles. Les pistes audio sont des renditions HLS distinctes partagées entre les qualités vidéo; les sous-titres sont des pistes WebVTT du manifeste. DASH reste accepté quand un package existant apporte un bénéfice, avec H.264/AAC et WebVTT ou TTML.

Pour les clips ou médias simples qui n’ont pas besoin de plusieurs qualités, un MP4 H.264/AAC avec fast start réduit la complexité. Évitez les fichiers sources, codecs ou conteneurs incompatibles dans le catalogue publié : admin les convertit avant la mise en ligne. AV1/HEVC peuvent réduire le débit dans certains environnements, mais H.264 garde la meilleure compatibilité iOS/Android/ordinateur; ne les choisissez qu’avec une variante H.264 de repli.

## Compresser une vidéo MP4

    bash tools/losp-media-video/compress-video.sh "source.mkv" "sortie-optimisee.mp4" 23

Le script encode en H.264/AAC, limite le grand côté à 1 920 pixels et garde toutes les pistes audio et leurs métadonnées. Le CRF accepte 18 à 30; 23 est le réglage de départ. Un chiffre plus haut réduit généralement davantage le fichier avec une perte d’image plus visible. La compression ne garantit pas une sortie plus petite : comparez les tailles et contrôlez l’image, la synchronisation et chaque piste avant publication. L’original n’est jamais remplacé. Les sous-titres sont à importer séparément.

## Créer un flux HLS adaptatif avec plusieurs langues audio

    bash tools/losp-media-video/transcode-hls.sh "source-multilingue.mkv" "sortie-hls"

Le transcodeur local produit deux qualités H.264 (HD et SD), des segments de six secondes et un manifeste maître. Chaque piste audio incorporée dans la source devient une vraie rendition AAC du groupe audio HLS; les deux qualités vidéo partagent ce groupe au lieu de dupliquer l’audio pour chaque qualité. Le premier audio est marqué par défaut. Les langues et noms proviennent des métadonnées de piste. Si elles manquent, attribuez-les avant le transcodage avec FFmpeg, par exemple : ffmpeg -i source.mkv -map 0 -metadata:s:a:0 language=eng -metadata:s:a:1 language=fra sortie.mkv.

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

## Doublage gratuit

[Piper](https://github.com/OHF-Voice/piper1-gpl) peut générer localement une voix à partir de texte. Une piste française peut être préparée depuis des répliques traduites, exportée en audio puis importée dans l’administration comme piste indépendante. Il faut encore régler le rythme, les silences, les chevauchements, les noms et la synchronisation à la vidéo. Vérifiez la licence de chaque modèle de voix. La synthèse ne fabrique pas un doublage aligné automatiquement et ne remplace pas une validation humaine.

## Stockage et publication

Le Worker garde l’authentification, les contrôles d’accès et le routage vers le fournisseur configuré; le lecteur ne reçoit pas l’identité du fournisseur. Le quota R2 connu est de 3,9 Go. La vidéothèque complète dépasse cette capacité : l’import de masse dépend du multistockage gratuit et du gestionnaire commun pris en charge par LoSP Media. Aucun forfait payant n’est requis par ces outils locaux.
