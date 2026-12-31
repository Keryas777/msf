#!/usr/bin/env python3
"""Build a timed offline TTS dub from translated WebVTT cues and a voice-free audio bed."""

import argparse
import html
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path


TIMESTAMP = re.compile(
    r"(?P<start>(?:\d{2}:)?\d{2}:\d{2}\.\d{3})\s+-->\s+"
    r"(?P<end>(?:\d{2}:)?\d{2}:\d{2}\.\d{3})"
)


def seconds(value):
    parts = value.split(":")
    total = 0.0
    for part in parts:
        total = total * 60 + float(part)
    return total


def cues_from_vtt(path):
    text = path.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    cues = []
    for block in re.split(r"\n[ \t]*\n", text):
        lines = block.split("\n")
        time_index = next((index for index, line in enumerate(lines) if "-->" in line), None)
        if time_index is None:
            continue
        match = TIMESTAMP.search(lines[time_index])
        if not match:
            continue
        speech = " ".join(line.strip() for line in lines[time_index + 1:] if line.strip())
        speech = re.sub(r"<[^>]*>", "", html.unescape(speech)).strip()
        if speech:
            cues.append((seconds(match.group("start")), seconds(match.group("end")), speech))
    return cues


def probe_duration(ffprobe, path):
    result = subprocess.run(
        [
            ffprobe, "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(path),
        ],
        check=False, capture_output=True, text=True,
    )
    if result.returncode:
        raise RuntimeError(f"Impossible de lire la durée audio : {path}")
    try:
        duration = float(result.stdout.strip())
    except ValueError as error:
        raise RuntimeError(f"Durée audio invalide : {path}") from error
    if duration <= 0:
        raise RuntimeError(f"Durée audio invalide : {path}")
    return duration


def numeric_name(path):
    try:
        return (0, int(path.stem))
    except ValueError:
        return (1, path.name.lower())


def main():
    parser = argparse.ArgumentParser(
        description="Créer une piste de doublage AAC calée sur les timecodes d’un VTT."
    )
    parser.add_argument("subtitles", type=Path, help="Sous-titres VTT traduits")
    parser.add_argument("voice_model", type=Path, help="Modèle Piper .onnx installé localement")
    parser.add_argument("voice_free_bed", type=Path, help="Piste musique/effets sans dialogues")
    parser.add_argument("output", type=Path, help="Nouvelle piste doublée .m4a")
    args = parser.parse_args()
    subtitles = args.subtitles.expanduser()
    model = args.voice_model.expanduser()
    bed = args.voice_free_bed.expanduser()
    output = args.output.expanduser()

    for label, path in (("Sous-titres", subtitles), ("Modèle de voix", model), ("Piste sans dialogues", bed)):
        if not path.is_file():
            parser.error(f"{label} introuvable : {path}")
    if output.exists():
        parser.error(f"Le fichier de sortie existe déjà : {output}")
    if output.suffix.lower() != ".m4a":
        parser.error("Le fichier de sortie doit porter l’extension .m4a.")
    if not shutil_which("ffmpeg") or not shutil_which("ffprobe"):
        parser.error("FFmpeg et ffprobe doivent être installés.")
    cues = cues_from_vtt(subtitles)
    if not cues:
        parser.error("Aucun dialogue VTT exploitable n’a été trouvé.")

    try:
        import numpy as np
    except ImportError:
        parser.error("Installez d’abord Piper et NumPy avec : python3 -m pip install piper-tts numpy")

    bed_duration = probe_duration(shutil_which("ffprobe"), bed)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="losp-dub-") as temp_name:
        temp = Path(temp_name)
        lines = temp / "lines.txt"
        wav_dir = temp / "voices"
        wav_dir.mkdir()
        lines.write_text("\n".join(cue[2] for cue in cues) + "\n", encoding="utf-8")
        subprocess.run(
            [
                sys.executable, "-m", "piper_tts", "-m", str(model),
                "--input-file", str(lines), "--output-dir", str(wav_dir),
            ],
            check=True,
        )
        voice_files = sorted(wav_dir.glob("*.wav"), key=numeric_name)
        if len(voice_files) != len(cues):
            parser.error(
                f"Piper a créé {len(voice_files)} audio(s) pour {len(cues)} réplique(s)."
            )

        segments = []
        sample_rate = None
        for path in voice_files:
            with wave.open(str(path), "rb") as wav:
                if wav.getsampwidth() != 2:
                    parser.error("Le modèle Piper a produit un WAV non PCM 16 bits.")
                if wav.getnchannels() not in (1, 2):
                    parser.error("Le modèle Piper a produit un nombre de canaux inattendu.")
                current_rate = wav.getframerate()
                raw = wav.readframes(wav.getnframes())
                values = np.frombuffer(raw, dtype=np.int16)
                if wav.getnchannels() == 2:
                    values = values.reshape(-1, 2).astype(np.int32).mean(axis=1).astype(np.int16)
            if sample_rate is None:
                sample_rate = current_rate
            elif current_rate != sample_rate:
                parser.error("Les WAV Piper ont des fréquences d’échantillonnage différentes.")
            segments.append(values)

        total_samples = int(bed_duration * sample_rate) + sample_rate
        mix = np.zeros(total_samples, dtype=np.int32)
        clipped = 0
        for (start, end, _), values in zip(cues, segments):
            start_index = max(0, int(start * sample_rate))
            end_index = min(total_samples, start_index + len(values))
            if start_index >= total_samples:
                continue
            if end_index > start_index:
                cue_window = max(0.1, end - start)
                if len(values) / sample_rate > cue_window * 1.8:
                    clipped += 1
                mix[start_index:end_index] += values[:end_index - start_index].astype(np.int32)
        audio = np.clip(mix, -32768, 32767).astype(np.int16)
        voice_timeline = temp / "voice-timeline.wav"
        with wave.open(str(voice_timeline), "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(sample_rate)
            wav.writeframes(audio.tobytes())

        ffmpeg = shutil_which("ffmpeg")
        subprocess.run(
            [
                ffmpeg, "-hide_banner", "-i", str(bed), "-i", str(voice_timeline),
                "-filter_complex",
                "[0:a:0]aresample=48000,volume=0.55[bed];"
                "[1:a:0]aresample=48000,volume=1.0[voice];"
                "[bed][voice]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,"
                "alimiter=limit=0.95[out]",
                "-map", "[out]", "-vn", "-c:a", "aac", "-b:a", "128k",
                "-movflags", "+faststart", str(output),
            ],
            check=True,
        )
    print(f"Piste de doublage créée : {output}")
    if clipped:
        print(
            f"Attention : {clipped} réplique(s) dépassent largement leur cue; "
            "raccourcissez le texte ou ajustez la voix avant publication.",
            file=sys.stderr,
        )
    print("Écoutez le mix entier et vérifiez synchronisation, prononciation et niveau avant import.")


def shutil_which(command):
    import shutil
    return shutil.which(command)


if __name__ == "__main__":
    sys.exit(main())
