# LoSP Video — encodage local et gratuit

Le lecteur accepte les fichiers MP4/M4V et WebM, les flux HLS et DASH, des pistes audio séparées et les sous-titres VTT/SRT. Pour un téléphone, privilégiez H.264 + AAC en MP4 pour un fichier unique, ou HLS pour une adaptation de qualité au réseau. Shaka Player pilote les flux HLS/DASH; Safari dispose aussi de son lecteur HLS natif.

## Transcoder en HLS adaptatif

Le script `transcode-hls.sh` crée deux variantes H.264/AAC (720p et 480p), avec segments de six secondes et un manifeste maître. Il nécessite FFmpeg avec l’encodeur `libx264`, et travaille sur le poste local : aucun fichier source n’est envoyé à un service externe.

```bash
bash tools/losp-media-video/transcode-hls.sh "ma-video-source.mkv" "sortie-hls"
```

La sortie est un dossier contenant `master.m3u8`, les playlists de variantes et les segments. Dans l’administration privée, sélectionnez ce dossier dans **Importer un flux adaptatif**. Le manifeste maître sera choisi automatiquement. Vérifiez la taille avant l’envoi : l’encodage HLS peut créer deux copies de l’audio et la bibliothèque actuelle dépend encore du quota de stockage disponible.

Pour un fichier MP4 simple, une conversion de compatibilité courante est :

```bash
ffmpeg -i "source.mkv" -map 0:v:0 -map 0:a:0 -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart "sortie.mp4"
```

Le réglage `crf` et le débit cible sont des points de départ. Le poids final dépend de la durée, du mouvement, de la résolution et de la qualité source. Comparez l’image et le son avant de remplacer un original.

## Pistes audio multilingues

L’administration peut associer à une vidéo des fichiers M4A, MP3, WAV, AAC, OGG ou Opus. Le lecteur les propose séparément et les synchronise sur la position de la vidéo; ce sont de vraies pistes audio, distinctes de la synthèse de démonstration du navigateur.

Pour produire une piste AAC à partir d’une piste source, adaptez la sélection de piste et la langue :

```bash
ffmpeg -i "source.mkv" -map 0:a:1 -vn -c:a aac -b:a 128k "audio-fr.m4a"
```

Vérifiez que la piste commence au même point et a la même durée que la vidéo. Un décalage d’origine doit être corrigé avant l’import.

## Sous-titres et traduction

Le lecteur prend en charge les sous-titres WebVTT et accepte le SRT (conversion en VTT à l’import). Pour une transcription locale sans envoyer la vidéo à un service cloud, `whisper.cpp` propose une exécution hors ligne et des exports de sous-titres. La traduction automatique peut être faite localement avec Argos Translate; relisez les noms, le vocabulaire du jeu et les timecodes avant publication.

- [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
- [Argos Translate](https://github.com/argosopentech/argos-translate)

## Doublage audio gratuit

Le lecteur accepte déjà un fichier audio de doublage importé comme piste distincte. Un flux local possible est : transcription, traduction, génération de voix, montage/synchronisation, export M4A, puis import de la piste. Piper est un moteur TTS local en développement actif dans le projet Open Home Foundation; les licences des modèles de voix doivent être examinées séparément. La qualité, la prononciation MSF et le calage exigent une relecture humaine.

- [Piper TTS](https://github.com/OHF-Voice/piper1-gpl)
- [FFmpeg — formats et muxeurs HLS](https://ffmpeg.org/ffmpeg-formats.html)

## Limites d’exploitation actuelles

Le Worker conserve la protection d’accès et sert les manifests et segments par l’API privée LoSP Media; l’adresse du stockage reste masquée au lecteur. Le quota R2 connu est toujours de 3,9 Go. Il ne suffit pas pour la vidéothèque réelle de plusieurs dizaines de Go : le multistockage géré par le chantier LoSP Media reste nécessaire avant d’importer l’ensemble des vidéos.
