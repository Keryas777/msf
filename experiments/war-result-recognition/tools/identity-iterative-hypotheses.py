#!/usr/bin/env python3
"""Replay bounded hypothesis enrichment on historical development inputs."""
import argparse
from collections import defaultdict
import difflib
import importlib.util
import json
from pathlib import Path
import resource
import subprocess
import time
import unicodedata

import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location("render", Path(__file__).with_name("identity-render-sequence-study.py"))
render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render)

ROUNDS = 2
PER_ROUND = 12
BASE_LIMIT = 48
TOTAL_LIMIT = BASE_LIMIT + ROUNDS * PER_ROUND
MAX_NAME = 96


def propose(text, edits, budget):
    """Python counterpart to the vanilla JS proposal primitive."""
    seen = {}
    if len(text) > MAX_NAME:
        return {"candidates": [], "considered": 0, "truncated": False}
    for order, edit in enumerate(edits):
        start, end = edit["start"], edit["end"]
        result = text[:start] + edit["replacement"] + text[end:]
        blank = all(c.isspace() and c not in "\x1c\x1d\x1e\x1f" for c in result)
        if blank or result == text or len(result) > MAX_NAME:
            continue
        if result not in seen or edit["priority"] > seen[result][0]["score"]:
            seen[result] = ({"text": result, "score": edit["priority"], "edit": edit,
                            "unicodeIdentity": "unconfirmed"}, order)
    ranked = sorted(seen.values(), key=lambda item: (-item[0]["score"], item[1]))
    return {"candidates": [item[0] for item in ranked[:budget]], "considered": len(seen),
            "truncated": len(seen) > budget}


def family(variant):
    if variant.startswith("baseline_rgb"):
        return "rgb"
    if variant.startswith(("otsu_", "local_bright", "local_dark")):
        return "binary"
    return "channel" if variant.startswith("green_") else "gray"


def features(mask):
    image = Image.fromarray(render.tight(mask).astype(np.uint8)*255)
    return np.asarray(image.resize((16, 16), Image.Resampling.BILINEAR), dtype=np.float32).ravel()/255


class LocalGlyphEvidence:
    def __init__(self, packs):
        refs = [r for p in packs for r in p["references"] if r["width"] and r["height"]]
        self.texts = [ref["text"] for ref in refs]
        self.features = np.stack([features(np.asarray(ref["mask"]).reshape(ref["height"], ref["width"])) for ref in refs])
        self.aspects = np.array([ref["width"] / ref["height"] for ref in refs])

    def search(self, query, limit=3):
        q = render.tight(query)
        if q.sum() < 5:
            return []
        obs = features(q)
        # No catalogue restriction. Aspect is a soft penalty.
        losses = np.abs(self.features - obs).mean(axis=1) + 0.12 * np.abs(np.log(
            self.aspects / (q.shape[1]/q.shape[0])))
        distinct = {}
        for i in np.argsort(losses, kind="stable"):
            distinct.setdefault(self.texts[i], round(1000 * (1-float(losses[i]))))
            if len(distinct) >= limit:
                break
        return list(distinct.items())


def score_render(text, renderer, fonts, mask):
    best = None
    for font in fonts:
        glyphs, spans, missing = renderer.render(text, font)
        score, aligned, _, geometry = render.compare(mask, glyphs, spans, missing, with_geometry=True)
        if best is None or score > best["score"]:
            best = {"score": score, "aligned": aligned, "geometry": geometry, "spans": spans, "font": font}
    return best


def mapped_boxes(text, box_reads):
    indexed = [(i, char) for i, char in enumerate(text) if not char.isspace()]
    seq = "".join(char for _, char in indexed)
    best = {}
    for read in box_reads:
        boxes = [b for b in read["boxes"] if len(b["text"]) == 1 and not b["text"].isspace()]
        obs = "".join(b["text"] for b in boxes)
        mapped = {}
        for block in difflib.SequenceMatcher(None, seq, obs, autojunk=False).get_matching_blocks():
            for n in range(block.size):
                mapped[indexed[block.a+n][0]] = boxes[block.b+n]["bbox"]
        if len(mapped) > len(best):
            best = mapped
    return best


def bounded_region(mask, left, right, y0=0, y1=None):
    a, b = max(0, int(np.floor(left))), min(mask.shape[1], int(np.ceil(right)))
    c, d = max(0, int(np.floor(y0))), min(mask.shape[0], int(np.ceil(y1 if y1 is not None else mask.shape[0])))
    if b <= a or d <= c:
        return None
    return mask[c:d, a:b], (a, c, b, d)


def collect_edits(text, fit, mask, rgb, origin, readings, box_reads, matcher):
    edits = []
    geometry, aligned = fit["geometry"], fit["aligned"]
    boxes = mapped_boxes(text, box_reads)
    ox, oy = origin
    mismatch = {}
    for i, (start, end) in enumerate(fit["spans"]):
        if not geometry or i >= len(text):
            break
        x, scale = geometry["x"], geometry["scale"]
        region = bounded_region(mask, x + start*scale, x + end*scale)
        if not region:
            continue
        selection, (a, _, b, _) = region
        predicted = aligned[:, a:b]
        union = (selection | predicted).sum()
        if union:
            mismatch[i] = float((selection ^ predicted).sum()/union)

    def add(start, end, replacement, kind, priority, **evidence):
        edits.append({"start": start, "end": end, "replacement": replacement,
                      "priority": int(priority), "source": kind, "evidence": evidence})

    # Use common exact context to use OCR fragments, including unequal edits.
    fragments = defaultdict(set)
    for read in readings:
        other = read["text"]
        if not other or len(other) > MAX_NAME:
            continue
        opcodes = difflib.SequenceMatcher(None, text, other, autojunk=False).get_opcodes()
        for index, (tag, a, b, c, d) in enumerate(opcodes):
            if tag == "equal" or max(b-a, d-c) > 5:
                continue
            neighbors = opcodes[max(0, index-1):index] + opcodes[index+1:index+2]
            if any(k == "equal" and stop-start >= 2 for k, start, stop, _, _ in neighbors):
                fragments[(a, b, other[c:d])].add(family(read["variant"]))
    for (a, b, fragment), support in fragments.items():
        residual = max((mismatch.get(i, 0) for i in range(max(a-1, 0), min(b+1, len(text)))), default=0)
        if len(support) >= 2 or residual >= 0.68:
            add(a, b, fragment, "anchored-ocr-fragment", 475+80*len(support)+round(140*residual),
                preparationFamilies=sorted(support), residual=round(residual, 4))

    # Visual matching is restricted to the largest discrepancies.
    sites = sorted(mismatch, key=lambda i: (-mismatch[i], i))
    for i in [i for i in sites if mismatch[i] >= 0.55 and not text[i].isspace()][:5]:
        if i in boxes:
            box = boxes[i]
            region = bounded_region(mask, box["x0"]-ox-1, box["x1"]-ox+1, box["y0"]-oy-2, box["y1"]-oy+2)
            anchor = "ocr-character-box"
        else:
            start, end = fit["spans"][i]
            scale, x = geometry["scale"], geometry["x"]
            region = bounded_region(mask, x+start*scale-1, x+end*scale+1)
            anchor = "estimated-render-advance"
        if not region:
            continue
        pixels, (a,c,b,d) = region
        samples = rgb[c:d, a:b][pixels]
        color = np.median(samples, axis=0).astype(int).tolist() if len(samples) >= 5 else None
        for char, score in matcher.search(pixels):
            if score >= 720 and char != text[i]:
                mark = any(unicodedata.combining(ch) for ch in unicodedata.normalize("NFD", char))
                add(i, i+1, char, "native-shape-mark" if mark else "native-shape", score-45,
                    box=[a+ox,c+oy,b+ox,d+oy], anchor=anchor, rgbMedian=color,
                    residual=round(mismatch[i], 4), shapeScore=score)

    # Insertion or deletion of a space uses a measured gap between adjacent boxes.
    widths = [b["x1"]-b["x0"] for b in boxes.values()]
    typical = float(np.median(widths)) if widths else 0
    gaps = []
    indices = sorted(boxes)
    for i, j in zip(indices, indices[1:]):
        if j-i > 3 or any(not c.isspace() for c in text[i+1:j]):
            continue
        x0, x1 = boxes[i]["x1"], boxes[j]["x0"]
        gap = (x1-x0)/max(1, typical)
        gaps.append((i,j,gap))
        if gap >= 0.35 and j == i+1:
            add(j,j," ","ink-spacing",705+min(130,round(gap*100)), gapRatio=round(gap, 3))
        elif gap < 0.10 and j > i+1:
            add(i+1,j,"","ink-spacing",735,gapRatio=round(gap,3))
    # Uniform tracking may be transcribed as spaces. Keep both readings.
    if len(text) >= 5 and not any(ch.isspace() for ch in text) and len(gaps) == len(text)-1:
        ratios = [gap for _,_,gap in gaps]
        if min(ratios) > 0.20 and float(np.std(ratios)) < 0.23:
            add(0,len(text)," ".join(text),"uniform-tracking-alternative",870,
                gapRatios=[round(x,3) for x in ratios])

    # Offer one isolated omitted shape immediately outside the observed
    # character span. Match its ink before proposing any scalar.
    if boxes and typical:
        left_box, right_box = boxes[indices[0]], boxes[indices[-1]]
        for index, x0, x1 in ((0, left_box["x0"]-1.6*typical, left_box["x0"]-2),
                              (len(text),right_box["x1"]+2,right_box["x1"]+1.6*typical)):
            region = bounded_region(mask,x0-ox,x1-ox)
            if region and 0.5*typical <= render.tight(region[0]).shape[1] <= 1.4*typical:
                for value, score in matcher.search(region[0],2):
                    if score >= 800:
                        add(index,index,value,"uncovered-ink",score-90,shapeScore=score)
    return edits[:256]


def summarize(rows, key):
    errors = exact = top5 = oracle = corrected = introduced = regressions = gains = abstentions = 0
    oracle_errors = 0
    for row in rows:
        expected, base = row["expected"], row["baseline"]
        top = row[key][0] if row[key] else base
        errors += render.distance(top, expected)
        exact += top == expected
        top5 += expected in row[key][:5]
        oracle += expected in row[key]
        oracle_errors += min((render.distance(x, expected) for x in row[key]), default=len(expected))
        old, new = render.error_positions(base, expected), render.error_positions(top, expected)
        corrected += len(old-new)
        introduced += len(new-old)
        regressions += base == expected and top != expected
        gains += base != expected and top == expected
        abstentions += 1
    return dict(errors=errors, cer=errors/sum(len(r["expected"]) for r in rows), exact=exact,
                top5=top5, oracleExact=oracle, oracleErrors=oracle_errors, exactLost=regressions,
                exactGained=gains, correctedErrorSlots=corrected, introducedErrorSlots=introduced,
                automaticAccepted=0, automaticAbstentions=abstentions)


def combined(scores, supports):
    # Same equal reciprocal rank fusion as the archived experiment.
    def ranks(values):
        groups = defaultdict(list)
        for text, value in values.items():
            groups[value].append(text)
        i, result = 1, {}
        for value in sorted(groups, reverse=True):
            group = groups[value]
            for text in group:
                result[text] = i + (len(group)-1)/2
            i += len(group)
        return result
    v = ranks(scores)
    o = ranks({c: len(supports.get(c, ())) for c in scores})
    return sorted(scores, key=lambda c: -(1/(60+o[c])+1/(60+v[c])))


def run(args):
    started = time.perf_counter()
    read = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
    packs = read(args.native)
    renderer, matcher = render.NativeRenderer(packs), LocalGlyphEvidence(packs)
    fonts = [font for font in renderer.fonts if font.startswith("Ultimus-")]
    previous = {row["rank"]: row for row in read(args.legacy)["details"]}
    baseline = {row["rank"]: row["reads"] for row in read(args.reads)}
    extras, boxes, focused = defaultdict(list), {}, defaultdict(list)
    for row in read(args.ocr)["rows"]:
        if row["protocol"] == "expanded-history":
            extras[row["rank"]].append({k: row[k] for k in ("text","variant")})
    for row in read(args.boxes)["rows"]:
        if row["protocol"] == "expanded-history":
            boxes[row["rank"]] = row["reads"]
    if args.focus:
        for row in read(args.focus)["rows"]:
            focused[row["rank"]].append({k: row[k] for k in ("text","parent","start","end","alternativeFragment","sourceRect","psm")})
    details, parity = [], []
    total_generation = total_render = 0
    for item in read(args.crops):
        rank = item["rank"]
        legacy = previous[rank]
        scores = {c["text"]: c["full"] for c in legacy["scores"]}
        original = list(scores)
        base = legacy["baseline"]
        rgba = np.asarray(item["rgba"], dtype=np.uint8).reshape(item["height"],item["width"],4)
        mask_all = render.foreground(rgba,baseline[rank])
        xs, ys = np.where(mask_all)[1], np.where(mask_all)[0]
        if len(xs):
            x0,x1,y0,y1 = int(xs.min()),int(xs.max()+1),int(ys.min()),int(ys.max()+1)
            mask, rgb = mask_all[y0:y1,x0:x1], rgba[y0:y1,x0:x1,:3]
        else:
            x0,y0,mask,rgb = 0,0,mask_all,rgba[...,:3]
        supports = defaultdict(set)
        for r in extras[rank]:
            supports[r["text"]].add(family(r["variant"]))
        legacy_order = combined(scores,supports)
        seeds = list(dict.fromkeys([base,*legacy_order[:2]]))
        provenance, generated, budget_hit = {}, [], 0
        rounds_completed = 0
        for step in range(ROUNDS):
            pool = {}
            for seed in seeds:
                if not seed:
                    continue
                t = time.perf_counter()
                fit = score_render(seed,renderer,fonts,mask)
                total_render += time.perf_counter()-t
                t = time.perf_counter()
                edits = collect_edits(seed,fit,mask,rgb,(x0,y0),extras[rank],boxes.get(rank,[]),matcher)
                focus_edits = []
                for item_read in focused[rank]:
                    if item_read["parent"] == seed:
                        focus_edits.append(dict(start=item_read["start"], end=item_read["end"],
                            replacement=item_read["alternativeFragment"], priority=815,
                            source="focused-word-ocr",
                            evidence={"box":item_read["sourceRect"],"psm":item_read["psm"]}))
                edits = (focus_edits + edits)[:256]
                proposals = propose(seed,edits,PER_ROUND)
                total_generation += time.perf_counter()-t
                parity.append({"text":seed,"edits":edits,"budget":PER_ROUND,"expected":proposals})
                budget_hit += proposals["truncated"]
                for c in proposals["candidates"]:
                    name = c["text"]
                    if name not in scores and (name not in pool or c["score"] > pool[name]["score"]):
                        pool[name] = {**c,"parent":seed,"round":step+1}
            finalists = sorted(pool.values(),key=lambda c: -c["score"])[:PER_ROUND]
            if not finalists:
                break
            rounds_completed += 1
            for c in finalists:
                t = time.perf_counter()
                fit = score_render(c["text"],renderer,fonts,mask)
                total_render += time.perf_counter()-t
                scores[c["text"]] = fit["score"]
                provenance[c["text"]] = c
                generated.append(c["text"])
            next_seeds = sorted(finalists,key=lambda c: -scores[c["text"]])[:2]
            seeds = [c["text"] for c in next_seeds if scores[c["text"]] >= scores.get(c["parent"],-10)-0.02]
            if not seeds:
                break
        extended_order = combined(scores,supports)
        fixed_set = set(original[:max(0,BASE_LIMIT-len(generated))] + generated)
        fixed_order = combined({name:score for name,score in scores.items() if name in fixed_set},supports)
        best = extended_order[0] if extended_order else base
        review = best if (len(supports.get(best,())) >= 2 and
                          scores.get(best,-10) > scores.get(base,-10)+0.05) else base
        details.append(dict(rank=rank,baseline=base,legacyOrder=legacy_order,expandedOrder=extended_order,
                            fixedOrder=fixed_order,review=[review],provenance=provenance,
                            roundsCompleted=rounds_completed,generated=len(generated),budgetHits=budget_hit,
                            focusedReadings=list(dict.fromkeys(r["text"] for r in focused[rank]))))
    # Consume the provisional transcription only after all proposals and scores are frozen.
    for row in details:
        row["expected"] = previous[row["rank"]]["expected"]
    study = dict(kind="private-identity-iterative-hypotheses-v1", labelsUnicodeVerified=False,
        budgets=dict(legacy=BASE_LIMIT,rounds=ROUNDS,perRound=PER_ROUND,maxTotal=TOTAL_LIMIT),
        summary={k:summarize(details,k) for k in ("legacyOrder","fixedOrder","expandedOrder","review")},
        generated=sum(r["generated"] for r in details), peakNew=max(r["generated"] for r in details),
        generationSeconds=total_generation, reconstructionSeconds=total_render,
        totalSeconds=time.perf_counter()-started, peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        details=details)
    Path(args.output).write_text(json.dumps(study,ensure_ascii=False,indent=2),encoding="utf-8")
    if args.parity:
        Path(args.parity).write_text(json.dumps(parity,ensure_ascii=False),encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("native","legacy","reads","ocr","boxes","crops","output"):
        parser.add_argument("--"+key,required=True)
    parser.add_argument("--parity")
    parser.add_argument("--focus",help="Optional archived focused OCR readings from the same crop")
    run(parser.parse_args())
