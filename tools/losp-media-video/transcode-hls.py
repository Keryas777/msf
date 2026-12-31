#!/usr/bin/env python3
"""Create adaptive HLS renditions up to the source resolution, with shared audio."""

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


def available_heights(source_height):
    standard_heights = [2160, 1440, 1080, 720, 480]
    video_heights = [height for height in standard_heights if height <= source_height]
    if source_height < 2160 and source_height not in standard_heights:
        video_heights.insert(0, source_height)
    return video_heights or [source_height]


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
            "-show_entries", "stream=width,height,avg_frame_rate,r_frame_rate",
            "-of", "json", str(source),
        ],
        check=False, capture_output=True, text=True,
    )
    if video_probe.returncode:
        fail("Impossible de lire la résolution ou la cadence de la piste vidéo.")
    try:
        video_streams = json.loads(video_probe.stdout).get("streams", [])
        if not video_streams:
            fail("La source ne contient pas de piste vidéo.")
        width = int(video_streams[0].get("width") or 0)
        source_height = int(video_streams[0].get("height") or 0)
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
    except (json.JSONDecodeError, TypeError, KeyError, ValueError):
        fail("Réponse ffprobe vidéo illisible.")
    if width <= 0 or source_height <= 0:
        fail("Dimensions vidéo invalides.")
    if frame_rate <= 0:
        frame_rate = Fraction(30, 1)

    # Keep portrait and cinema aspect ratios. The source's native height is kept
    # as the top rendition when it falls between standard quality steps.
    video_heights = available_heights(source_height)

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
        fail("Réponse ffprobe audio illisible.")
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
    split_outputs = "".join(f"[source{index}]" for index in range(len(video_heights)))
    filters = [f"[0:v:0]split={len(video_heights)}{split_outputs}"]
    for index, height in enumerate(video_heights):
        if height == source_height:
            filters.append(f"[source{index}]null[video{index}]")
        else:
            width_box = round(width * height / source_height / 2) * 2
            filters.append(
                f"[source{index}]scale=w={width_box}:h={height}:"
                f"force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,"
                f"setsar=1[video{index}]"
            )
    command = [
        "ffmpeg", "-hide_banner", "-i", str(source),
        "-filter_complex", ";".join(filters),
    ]
    for index in range(len(video_heights)):
        command.extend(["-map", f"[video{index}]"])
    for index in range(len(audio)):
        command.extend(["-map", f"0:a:{index}"])

    command.extend([
        "-c:v", "libx264", "-preset", "slow", "-profile:v", "high",
        "-pix_fmt", "yuv420p", "-sc_threshold", "0",
        "-g", str(gop), "-keyint_min", "1",
        "-force_key_frames", "expr:gte(t,n_forced*6)",
        "-c:a", "aac", "-ac", "2", "-ar", "48000",
        "-b:a", "128k" if len(audio) == 1 else "96k",
    ])
    for index, height in enumerate(video_heights):
        maxrate = 14000 if height >= 2160 else 8500 if height >= 1440 else 5800 if height >= 1080 else 3200 if height >= 720 else 1600 if height >= 480 else 900
        crf = 20 if height >= 1080 else 21
        command.extend([
            f"-crf:v:{index}", str(crf),
            f"-maxrate:v:{index}", f"{maxrate}k",
            f"-bufsize:v:{index}", f"{maxrate * 2}k",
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
        f"v:{index},agroup:audio,name:{height}p"
        for index, height in enumerate(video_heights)
    ]
    command.extend([
        "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
        "-hls_flags", "independent_segments",
        "-hls_segment_filename", str(output / "variant_%v" / "segment_%05d.ts"),
        "-master_pl_name", "master.m3u8",
        "-var_stream_map", " ".join(stream_map),
        str(output / "variant_%v" / "index.m3u8"),
    ])

    print(f"Transcodage HLS : {len(video_heights)} qualité(s), source {width}x{source_height}.")
    print("Renditions vidéo (hauteur maximale, sans agrandissement) : " + ", ".join(f"{height}p" for height in video_heights))
    print(f"Audio : {len(audio)} piste(s) AAC partagée(s) entre les renditions.")
    print(f"Cadence source : {float(frame_rate):.3f} i/s · GOP cible : {gop} images (~6 s).")
    result = subprocess.run(command, check=False)
    if result.returncode:
        fail(f"FFmpeg s'est arrêté avec le code {result.returncode}. Le dossier partiel est conservé : {output}", result.returncode)
    print(f"Flux HLS créé dans : {output}")
    print("Importez ce dossier complet dans Administration LoSP Media.")


if __name__ == "__main__":
    run()
