#!/usr/bin/env python3
"""Create a private-ready adaptive HLS package with shared multilingual audio renditions."""

import json
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path


def fail(message, code=2):
    print(message, file=sys.stderr)
    raise SystemExit(code)


def run():
    if len(sys.argv) != 3:
        fail("Usage: python3 transcode-hls.py input-video output-folder")
    source = Path(sys.argv[1]).expanduser()
    output = Path(sys.argv[2]).expanduser()

    if not source.is_file():
        fail(f"Fichier source introuvable : {source}")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        fail("FFmpeg et ffprobe doivent être installés.")
    if output.exists():
        fail(f"Le dossier de sortie existe déjà : {output}")

    video_probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=avg_frame_rate,r_frame_rate",
            "-of", "json", str(source),
        ],
        check=False, capture_output=True, text=True,
    )
    if video_probe.returncode:
        fail("Impossible de lire la cadence de la piste vidéo.")
    try:
        video_streams = json.loads(video_probe.stdout).get("streams", [])
        if not video_streams:
            fail("La source ne contient pas de piste vidéo.")
        rate_text = str(video_streams[0].get("avg_frame_rate") or "0/0")
        try:
            frame_rate = Fraction(rate_text)
        except (ValueError, ZeroDivisionError):
            frame_rate = Fraction(0, 1)
        if frame_rate <= 0:
            try:
                frame_rate = Fraction(str(video_streams[0].get("r_frame_rate") or "0/0"))
            except (ValueError, ZeroDivisionError):
                frame_rate = Fraction(0, 1)
    except (json.JSONDecodeError, TypeError, KeyError):
        fail("Réponse ffprobe vidéo illisible.")
    if frame_rate <= 0:
        frame_rate = Fraction(30, 1)
    # Match the encoder's maximum GOP to HLS's six-second target.
    gop = max(1, min(6000, round(float(frame_rate) * 6)))

    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "a",
            "-show_entries", "stream=codec_type:stream_tags=language,title",
            "-of", "json", str(source),
        ],
        check=False, capture_output=True, text=True,
    )
    if probe.returncode:
        fail("Impossible de lire les pistes audio de la source.")
    try:
        streams = json.loads(probe.stdout).get("streams", [])
    except json.JSONDecodeError:
        fail("Réponse ffprobe illisible.")
    audio = [stream for stream in streams if stream.get("codec_type") == "audio"]
    if not audio:
        fail("La source doit contenir au moins une piste audio.")
    if len(audio) > 10:
        fail("FFmpeg HLS limite ici le manifeste à dix pistes audio.")

    aliases = {
        "en": "eng", "fr": "fra", "de": "deu", "es": "spa", "it": "ita",
        "pt": "por", "ja": "jpn", "ko": "kor", "zh": "zho", "ar": "ara",
        "ru": "rus", "nl": "nld", "sv": "swe", "pl": "pol",
    }
    names = {
        "eng": "English", "fra": "French", "deu": "German", "spa": "Spanish",
        "ita": "Italian", "por": "Portuguese", "jpn": "Japanese", "kor": "Korean",
        "zho": "Chinese", "ara": "Arabic", "rus": "Russian", "nld": "Dutch",
        "swe": "Swedish", "pol": "Polish", "und": "Audio",
    }
    track_meta = []
    for index, stream in enumerate(audio):
        tags = stream.get("tags", {})
        raw_language = str(tags.get("language", "und")).lower().strip()
        language = aliases.get(raw_language, raw_language)
        if not re.fullmatch(r"[a-z0-9-]{2,8}", language):
            language = "und"
        raw_title = str(tags.get("title", "")).strip()
        title = raw_title or names.get(language, language.upper())
        safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", title).strip("_")[:32] or f"Audio_{index + 1}"
        track_meta.append((language, title, safe_name))

    output.mkdir(parents=True)
    filters = (
        "[0:v:0]split=2[vhd][vsd];"
        "[vhd]scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2[vhdout];"
        "[vsd]scale=w=854:h=854:force_original_aspect_ratio=decrease:force_divisible_by=2[vsdout]"
    )
    command = [
        "ffmpeg", "-hide_banner", "-i", str(source),
        "-filter_complex", filters,
        "-map", "[vhdout]", "-map", "[vsdout]",
    ]
    for index in range(len(audio)):
        command.extend(["-map", f"0:a:{index}"])

    command.extend([
        "-c:v", "libx264", "-preset", "slow", "-profile:v", "main",
        "-pix_fmt", "yuv420p", "-sc_threshold", "0",
        "-g", str(gop), "-keyint_min", "1",
        "-force_key_frames", "expr:gte(t,n_forced*6)",
        "-crf:v:0", "21", "-maxrate:v:0", "2800k", "-bufsize:v:0", "5600k",
        "-crf:v:1", "24", "-maxrate:v:1", "1400k", "-bufsize:v:1", "2800k",
        "-c:a", "aac", "-ac", "2", "-ar", "48000",
        "-b:a", "128k" if len(audio) == 1 else "96k",
    ])

    audio_renditions = []
    for index, (language, title, name) in enumerate(track_meta):
        command.extend([
            f"-metadata:s:a:{index}", f"language={language}",
            f"-metadata:s:a:{index}", f"title={title}",
        ])
        default = ",default:yes" if index == 0 else ""
        audio_renditions.append(
            f"a:{index},agroup:audio{default},language:{language},name:{name}"
        )
    stream_map = audio_renditions + [
        "v:0,agroup:audio,name:HD",
        "v:1,agroup:audio,name:SD",
    ]
    command.extend([
        "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
        "-hls_flags", "independent_segments",
        "-hls_segment_filename", str(output / "variant_%v" / "segment_%05d.ts"),
        "-master_pl_name", "master.m3u8",
        "-var_stream_map", " ".join(stream_map),
        str(output / "variant_%v" / "index.m3u8"),
    ])

    print(f"Transcodage local : {len(audio)} piste(s) audio conservée(s) en renditions HLS séparées.")
    print(f"Cadence source : {float(frame_rate):.3f} i/s · GOP cible : {gop} images (~6 s).")
    result = subprocess.run(command, check=False)
    if result.returncode:
        fail(f"FFmpeg s'est arrêté avec le code {result.returncode}. Le dossier partiel est conservé : {output}", result.returncode)
    print(f"Flux HLS créé dans : {output}")
    print("Importez ce dossier complet dans Administration LoSP Media.")


if __name__ == "__main__":
    run()
