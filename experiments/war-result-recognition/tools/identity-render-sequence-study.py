#!/usr/bin/env python3
"""Offline full-name rendering study. All inputs and detailed outputs are private.

Native bitmap metrics are extracted by extract_identity_pack.py. Shader, kerning,
font choice, scale and baseline are estimated here, not recovered runtime values.
"""
import argparse
import difflib
import json
import math
import resource
import subprocess
import time
import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, label, distance_transform_edt


def distance(a, b):
    previous = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        current = [i]
        for j, cb in enumerate(b, 1):
            current.append(min(current[-1] + 1, previous[j] + 1, previous[j-1] + (ca != cb)))
        previous = current
    return previous[-1]


def hypotheses(reads, families, limit=96):
    """Use OCR strings only. Keep the original text and Unicode distinctions."""
    texts = list(dict.fromkeys(r.get("text", "") for r in reads if r.get("text")))
    out = list(texts)
    edits = []
    for base in texts:
        changes = {}
        for other in texts:
            for tag, a, b, c, d in difflib.SequenceMatcher(None, base, other, autojunk=False).get_opcodes():
                if tag == "replace" and b-a == d-c:
                    for offset, ch in enumerate(other[c:d]):
                        if base[a+offset] != ch:
                            changes.setdefault(a+offset, []).append(ch)
        for i, ch in enumerate(base):
            for alternate in families.get(ch, []):
                if alternate != ch:
                    changes.setdefault(i, []).append(alternate)
        for i, alternatives in sorted(changes.items()):
            for ch in dict.fromkeys(alternatives):
                edits.append(base[:i] + ch + base[i+1:])
        # Two edits only when both are supported by another OCR reading.
        discord = []
        if len(texts) > 1:
            for other in texts:
                if len(other) == len(base):
                    discord.extend((i, ch) for i, ch in enumerate(other) if ch != base[i])
        discord = list(dict.fromkeys(discord))
        for p, (i, ch) in enumerate(discord):
            for j, cj in discord[p+1:]:
                if i != j:
                    value = list(base)
                    value[i], value[j] = ch, cj
                    edits.append("".join(value))
    for value in edits:
        if value not in out:
            out.append(value)
        if len(out) >= limit:
            break
    return out[:limit]


def foreground(rgba, reads):
    rgb = np.asarray(rgba, dtype=np.float32)[..., :3]
    luminance = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    bg = gaussian_filter(luminance, sigma=(3, 14), mode="nearest")
    mask = (luminance - bg) > 8
    # OCR boxes are measured on the historical 2x input. Restrict only
    # vertically and leave horizontal omissions visible to the comparison.
    boxes = [word["bbox"] for read in reads for word in read.get("wordBoxes", []) if word.get("bbox")]
    if boxes:
        top = max(0, math.floor(min(b["y0"] for b in boxes) / 2) - 7)
        bottom = min(mask.shape[0], math.ceil(max(b["y1"] for b in boxes) / 2) + 7)
        mask[:top] = False
        mask[bottom:] = False
    # Long interface rules are not glyphs. Remove only very thin full-width rows.
    for y in np.flatnonzero(mask.sum(axis=1) > mask.shape[1] * 0.65):
        mask[max(0, y-1):min(mask.shape[0], y+2)] = False
    components, n = label(mask)
    if n:
        sizes = np.bincount(components.ravel())
        mask &= sizes[components] >= 2
    return mask


def tight(mask):
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return np.zeros((1, 1), dtype=bool)
    return mask[ys.min():ys.max()+1, xs.min():xs.max()+1]


class NativeRenderer:
    def __init__(self, packs):
        self.fonts = {}
        for pack in packs:
            for ref in pack["references"]:
                font = ref["font"]
                self.fonts.setdefault(font, {})[ref["text"]] = ref
        self.cache = {}

    def glyph(self, font, char):
        key = (font, char)
        if key in self.cache:
            return self.cache[key]
        refs = self.fonts[font]
        ref, cap = refs.get(char), refs.get("A")
        if not ref or not cap or len(ref.get("metrics", [])) < 5:
            return None
        w, h = ref["width"], ref["height"]
        if not w or not h:
            return None
        bitmap = np.asarray(ref["mask"], dtype=np.uint8).reshape(h, w)
        width, height, bx, by, advance = ref["metrics"][:5]
        cap_height = cap["metrics"][1]
        if cap_height <= 0 or height <= 0 or width <= 0:
            return None
        factor = 24 / cap_height
        image = Image.fromarray(bitmap * 255).resize(
            (max(1, round(width * factor)), max(1, round(height * factor))), Image.Resampling.BILINEAR)
        result = (image, bx * factor, by * factor, advance * factor)
        self.cache[key] = result
        return result

    def render(self, text, font):
        pen = 2.0
        placements, spans, missing = [], [], 0
        for char in text:
            start = pen
            glyph = self.glyph(font, char)
            if char.isspace():
                pen += 8
            elif glyph is None:
                missing += 1
                pen += 0 if unicodedata.combining(char) else 12
            else:
                image, bx, by, advance = glyph
                placements.append((image, round(pen + bx), round(32 - by)))
                pen += max(0, advance)
            spans.append((start, pen))
        if pen > 1500 or not placements:
            return np.zeros((1, 1), dtype=bool), [], missing + int(not placements)
        canvas = Image.new("L", (max(1, math.ceil(pen + 30)), 64))
        for image, x, y in placements:
            # Lighter overlapping marks are retained.
            layer = Image.new("L", canvas.size)
            layer.paste(image, (x, y))
            canvas = Image.fromarray(np.maximum(np.asarray(canvas), np.asarray(layer)))
        mask = np.asarray(canvas) >= 128
        ys, xs = np.nonzero(mask)
        if not len(xs):
            return np.zeros((1, 1), dtype=bool), [], missing
        x0, x1, y0, y1 = xs.min(), xs.max()+1, ys.min(), ys.max()+1
        return mask[y0:y1, x0:x1], [(a-x0, b-x0) for a, b in spans], missing


def shear_render(mask, spans, slope):
    if not slope or not mask.any():
        return mask, spans
    h, w = mask.shape
    padding = math.ceil(abs(slope) * h)
    offset = padding if slope < 0 else 0
    image = Image.fromarray(mask.astype("uint8") * 255).transform(
        (w + padding, h), Image.Transform.AFFINE,
        (1, slope, -offset - slope * (h - 1), 0, 1, 0), Image.Resampling.BILINEAR)
    shift = offset + slope * (h - 1) / 2
    return np.asarray(image) >= 128, [(a + shift, b + shift) for a, b in spans]


def error_positions(prediction, reference):
    # Align to the reference, preserving insertion slots and substitutions.
    n, m = len(reference), len(prediction)
    table = np.zeros((n + 1, m + 1), dtype=int)
    table[:, 0], table[0, :] = np.arange(n + 1), np.arange(m + 1)
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            table[i, j] = min(table[i-1, j]+1, table[i, j-1]+1,
                              table[i-1, j-1]+(reference[i-1] != prediction[j-1]))
    errors, i, j = set(), n, m
    while i or j:
        if i and j and table[i, j] == table[i-1, j-1] + (reference[i-1] != prediction[j-1]):
            if reference[i-1] != prediction[j-1]:
                errors.add(("sub", i-1))
            i, j = i-1, j-1
        elif i and table[i, j] == table[i-1, j]+1:
            errors.add(("del", i-1))
            i -= 1
        else:
            errors.add(("ins", i, j))
            j -= 1
    return errors


def place(mask, shape, dx, dy):
    out = np.zeros(shape, dtype=bool)
    h, w = mask.shape
    x, y = dx, dy
    x0, x1, y0, y1 = max(0, x), min(shape[1], x+w), max(0, y), min(shape[0], y+h)
    if x1 > x0 and y1 > y0:
        out[y0:y1, x0:x1] = mask[y0-y:y1-y, x0-x:x1-x]
    return out


def compare(observed, rendered, spans, missing, with_geometry=False):
    """Fit estimated scale and translation, then score spatial windows."""
    oh, ow = observed.shape
    rh, rw = rendered.shape
    if not observed.any() or not rendered.any():
        return (-10.0, None, {}, None) if with_geometry else (-10.0, None, {})
    obs_dist = distance_transform_edt(~observed)
    best = None
    for stretch in (0.92, 1.0, 1.08):
        scale = oh / rh * stretch
        size = (max(1, round(rw*scale)), max(1, round(rh*scale)))
        if size[0] > ow * 2 + 20:
            continue
        resized = np.asarray(Image.fromarray(rendered.astype("uint8") * 255)
                             .resize(size, Image.Resampling.BILINEAR)) >= 128
        for dx in (-2, 0, 2):
            for dy in (-1, 0, 1):
                x = round((ow-size[0])/2) + dx
                y = round((oh-size[1])/2) + dy
                aligned = place(resized, observed.shape, x, y)
                if not aligned.any():
                    continue
                intersection = np.count_nonzero(aligned & observed)
                dice = 2 * intersection / (aligned.sum() + observed.sum())
                width_penalty = abs(size[0] - ow) / max(ow, 1)
                # Select the alignment using the observed distance map. The
                # reverse distance is computed once for the winning alignment.
                score = dice - 0.08 * obs_dist[aligned].mean() - 0.25 * width_penalty - 0.12 * missing
                if best is None or score > best[0]:
                    best = (score, aligned, scale, x)
    if best is None:
        return (-10.0, None, {}, None) if with_geometry else (-10.0, None, {})
    score, aligned, scale, x = best
    pred_dist = distance_transform_edt(~aligned)
    score -= 0.04 * pred_dist[observed].mean()
    local = {}
    for size in (1, 2, 3, 6):
        values = []
        for i in range(0, len(spans), size):
            a = max(0, min(ow, round(x + spans[i][0] * scale)))
            b = max(a, min(ow, round(x + spans[min(i+size-1, len(spans)-1)][1] * scale)))
            left, right = observed[:, a:b], aligned[:, a:b]
            denom = left.sum() + right.sum()
            if denom:
                values.append(2 * np.count_nonzero(left & right) / denom)
        local[str(size)] = float(np.mean(values)) if values else -10.0
    if with_geometry:
        return score, aligned, local, {"scale": scale, "x": x}
    return score, aligned, local


def elastic_alignment(observed, rendered, band=3):
    """Bounded horizontal alignment. Allows local compression and expansion.

    Both masks are already in the same estimated coordinate system. This
    cannot establish character boundaries or resolve Unicode identity.
    """
    if rendered is None or observed.shape != rendered.shape or not observed.any():
        return -10.0
    height, width = observed.shape
    if not width:
        return -10.0
    costs = np.mean(observed[:, :, None] != rendered[:, None, :], axis=0)
    dp = np.full((width + 1, width + 1), np.inf)
    dp[0, 0] = 0.0
    for i in range(1, width + 1):
        for j in range(max(1, i-band), min(width, i+band)+1):
            value = dp[i-1, j-1] + costs[i-1, j-1]
            if j >= 2:
                value = min(value, dp[i-1, j-2] + (costs[i-1, j-2] + costs[i-1, j-1])/2 + 0.05)
            if i >= 2:
                value = min(value, dp[i-2, j-1] + costs[i-2, j-1] + costs[i-1, j-1] + 0.05)
            dp[i, j] = value
    return -float(dp[width, width] / width)


def run(args):
    started = time.perf_counter()
    read = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
    crops, input_reads, packs = read(args.crops), read(args.reads), read(args.native)
    renderer = NativeRenderer(packs)
    groups_path = Path(__file__).with_name("identity-reference-candidate-groups.cjs")
    groups = json.loads(subprocess.check_output(["node", "-e",
        "process.stdout.write(JSON.stringify(require(process.argv[1]).HOMOGLYPH_GROUPS))", str(groups_path.resolve())]))
    families = {}
    for group in groups:
        for char in group:
            families.setdefault(char, []).extend(group)
    reads_by_rank = {row["rank"]: row for row in input_reads}
    variant_rows = {}
    if args.ocr_variants:
        for item in read(args.ocr_variants)["rows"]:
            if item.get("protocol") == "expanded-history":
                variant_rows.setdefault(item["rank"], []).append(item)
    fonts = [font for font in renderer.fonts if font.startswith("Ultimus-")]
    if not fonts:
        raise ValueError("No native Ultimus font found")
    results = []
    visual_dir = Path(args.visuals) if args.visuals else None
    if visual_dir:
        visual_dir.mkdir(parents=True, exist_ok=True)
    for crop in crops:
        row = reads_by_rank[crop["rank"]]
        reads = row["reads"]
        extra = variant_rows.get(crop["rank"], [])
        candidate_reads = reads + extra
        # Freeze candidates before consulting the provisional label.
        candidates = hypotheses(candidate_reads, families, args.limit)
        rgba = np.asarray(crop["rgba"], dtype=np.uint8).reshape(crop["height"], crop["width"], 4)
        mask = tight(foreground(rgba, reads))
        ranked = []
        best_visuals = {}
        for candidate in candidates:
            font_results = []
            for font in fonts:
                rendered, spans, missing = renderer.render(candidate, font)
                for slope in ((0.0, 0.22, 0.38) if args.shear else (0.0,)):
                    tilted, tilted_spans = shear_render(rendered, spans, slope)
                    score, aligned, local = compare(mask, tilted, tilted_spans, missing)
                    font_results.append((score, font, aligned, local, tilted_spans, missing, slope))
            score, font, aligned, local, spans, missing, slope = max(font_results, key=lambda x: x[0])
            # All window sizes use the same fitted image and candidate set.
            segment_scores = local or {str(size): -10.0 for size in (1, 2, 3, 6)}
            elastic = elastic_alignment(mask, aligned) if args.elastic else None
            ranked.append({"text": candidate, "full": float(score), "segments": segment_scores,
                           "elastic": elastic + 0.2 * score if elastic is not None else None,
                           "font": font, "missing": missing, "slope": slope})
            if aligned is not None:
                best_visuals[candidate] = aligned
        # Evaluation only starts after all hypotheses and scores have been fixed.
        expected = row.get("label", "")
        baseline = next((r.get("text", "") for r in reads if r.get("psm") == 11), "")
        keys = ("1", "2", "3", "6", "full") + (("elastic",) if args.elastic else ())
        rankings = {key: sorted(ranked, key=lambda r: -(r["full"] if key == "full" else
                    r["elastic"] if key == "elastic" else r["segments"][key])) for key in keys}
        winner = rankings["full"][0]["text"] if ranked else ""
        # Exploratory review policy. Related preprocessing variants are
        # correlated, so their support is a gate, never a probability.
        support = {}
        for reading in extra:
            variant = reading.get("variant", "")
            family = ("rgb" if variant.startswith("baseline_rgb") else
                      "binary" if variant.startswith(("otsu_", "local_bright", "local_dark")) else
                      "channel" if variant.startswith("green_") else "gray")
            support.setdefault(reading.get("text", ""), set()).add(family)
        baseline_score = next((r["full"] for r in ranked if r["text"] == baseline), None)
        winning_score = rankings["full"][0]["full"] if ranked else None
        suggestion = winner if (baseline_score is not None and winning_score is not None
            and winning_score > baseline_score + 0.05
            and len(support.get(winner, set())) >= 2) else baseline
        results.append({"rank": crop["rank"], "expected": expected, "baseline": baseline,
            "candidateCount": len(ranked), "covered": any(r["text"] == expected for r in ranked),
            "reviewSuggestion": suggestion,
            "rankings": {key: [r["text"] for r in values] for key, values in rankings.items()},
            "scores": ranked})
        if visual_dir and winner in best_visuals:
            aligned = best_visuals[winner]
            rgb = np.zeros((*mask.shape, 3), dtype=np.uint8)
            rgb[mask & ~aligned] = (255, 75, 75)
            rgb[aligned & ~mask] = (70, 150, 255)
            rgb[aligned & mask] = (230, 230, 230)
            original = Image.fromarray(rgba[..., :3])
            obs_image = Image.fromarray(mask.astype("uint8") * 255).convert("RGB")
            pred_image = Image.fromarray(aligned.astype("uint8") * 255).convert("RGB")
            diff_image = Image.fromarray(rgb)
            sheet = Image.new("RGB", (max(original.width, mask.shape[1]), original.height + 3*mask.shape[0] + 64), "black")
            draw = ImageDraw.Draw(sheet)
            y = 0
            for title, image in (("Original", original), ("Observed mask", obs_image),
                                 ("Estimated render", pred_image), ("Difference: red observed / blue predicted", diff_image)):
                draw.text((2, y), title, fill="white")
                y += 16
                sheet.paste(image, (0, y))
                y += image.height
            sheet.save(visual_dir / f"rank-{crop['rank']:03d}.png")
    total = sum(len(r["expected"]) for r in results)
    baseline_errors = sum(distance(r["baseline"], r["expected"]) for r in results)
    summary = {}
    for key in ("1", "2", "3", "6", "full") + (("elastic",) if args.elastic else ()):
        errors = exact = top5 = oracle = gained = lost = improved = worsened = 0
        for r in results:
            ordered = r["rankings"][key]
            proposed = ordered[0] if ordered else ""
            d = distance(proposed, r["expected"])
            base = distance(r["baseline"], r["expected"])
            errors += d
            exact += d == 0
            top5 += r["expected"] in ordered[:5]
            oracle += r["covered"]
            gained += base != 0 and d == 0
            lost += base == 0 and d != 0
            improved += d < base
            worsened += d > base
        corrected = introduced = unchanged = changed = 0
        for r in results:
            proposed = r["rankings"][key][0] if r["rankings"][key] else ""
            base_errors = error_positions(r["baseline"], r["expected"])
            new_errors = error_positions(proposed, r["expected"])
            corrected += len(base_errors - new_errors)
            introduced += len(new_errors - base_errors)
            changed += proposed != r["baseline"]
            unchanged += proposed == r["baseline"]
        summary[key] = dict(errors=errors, cer=errors/total if total else None, exact=exact,
            top5=top5, oracleExact=oracle, exactGained=gained, exactLost=lost,
            improved=improved, worsened=worsened, proposedChanges=changed,
            correctedErrorSlots=corrected, introducedErrorSlots=introduced,
            unchanged=unchanged, automaticAccepted=0, automaticAbstentions=len(results))
    suggestions = [r for r in results if r["reviewSuggestion"] != r["baseline"]]
    review = dict(proposedChanges=len(suggestions),
        errors=sum(distance(r["reviewSuggestion"], r["expected"]) for r in results),
        exact=sum(r["reviewSuggestion"] == r["expected"] for r in results),
        exactGained=sum(r["baseline"] != r["expected"] and r["reviewSuggestion"] == r["expected"] for r in results),
        exactLost=sum(r["baseline"] == r["expected"] and r["reviewSuggestion"] != r["expected"] for r in results),
        improved=sum(distance(r["reviewSuggestion"], r["expected"]) < distance(r["baseline"], r["expected"]) for r in suggestions),
        worsened=sum(distance(r["reviewSuggestion"], r["expected"]) > distance(r["baseline"], r["expected"]) for r in suggestions),
        automaticAccepted=0, automaticAbstentions=len(results))
    output = dict(kind="private-identity-render-sequence-v1", labelsUnicodeVerified=False,
        parameters=dict(limit=args.limit, simulatedShear=args.shear, elasticAlignment=args.elastic, extraOcr=bool(args.ocr_variants),
            reviewGate="visual score gain > 0.05 and at least two preprocessing families; uncalibrated",
            fonts=fonts, foreground="local luminance +8",
            metrics="native glyph metrics; no extracted kerning", rendering="binary SDF128 estimated",
            alignment="estimated scale/translation; 3 scale variants",
            acceptance="none; suggestions only"),
        names=len(results), scalars=total, baselineErrors=baseline_errors,
        baselineExact=sum(r["baseline"] == r["expected"] for r in results),
        candidateCovered=sum(r["covered"] for r in results), summary=summary, review=review,
        elapsedSeconds=time.perf_counter()-started, peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        details=results)
    Path(args.output).write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("crops", "reads", "native", "output"):
        parser.add_argument("--" + name, required=True)
    parser.add_argument("--visuals")
    parser.add_argument("--shear", action="store_true")
    parser.add_argument("--elastic", action="store_true")
    parser.add_argument("--ocr-variants", help="Private OCR ablation JSON, same crop protocol")
    parser.add_argument("--limit", type=int, default=32, choices=range(2, 97))
    run(parser.parse_args())
