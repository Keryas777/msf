#!/usr/bin/env python3
"""Private supervised calibration on ranking screenshots.
Requires NumPy, SciPy, Pillow and lz4. Do not commit inputs or generated masks.
Scores reproduce the 24x24 descriptor and tolerant-shape formula numerically;
this is not an execution of the JavaScript matcher or a blind recognition test.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import median_filter, label, distance_transform_cdt
from extract_identity_pack import extract, extract_fallbacks

# Chosen on the development corpus using the visible text and inspected
# segmentation. Never use these rank-specific settings in production.
CALIBRATION = {
    1: (100, -0.15, 0), 13: (120, -0.3, 0.5),
    17: (120, -0.3, 0), 29: (150, -0.25, 0.25),
    30: (120, -0.3, 0.5), 33: (120, -0.25, 0.25),
    34: (120, -0.25, 0.25),
}

def descriptor(mask):
    y, x = np.where(mask)
    if not len(x):
        return None
    mask = mask[y.min():y.max()+1, x.min():x.max()+1]
    h, w = mask.shape
    yy = np.minimum(h-1, np.floor((np.arange(24)+0.5)*h/24).astype(int))
    xx = np.minimum(w-1, np.floor((np.arange(24)+0.5)*w/24).astype(int))
    pixels = mask[yy[:, None], xx[None, :]].astype(bool)
    if not pixels.any():
        return None
    # All-ink descriptors need an explicit zero distance grid.
    distances = np.zeros_like(pixels, dtype=int) if pixels.all() else np.minimum(4, distance_transform_cdt(~pixels, metric='chessboard'))
    return pixels, w/h, distances

def scores(q, r):
    a, ar, ad = q
    b, br, bd = r
    dice = 2*np.count_nonzero(a & b)/(a.sum()+b.sum())
    aspect = min(ar, br)/max(ar, br)
    ink = 1-(bd[a].mean()+ad[b].mean())/8
    return float(dice*aspect), float((0.25*dice+0.75*ink)*aspect**0.2)

def read_queries(manifest, directory, raw_queries=None):
    result = []
    seen = set()
    for capture in manifest['captures']:
        selected = [r for r in capture['rows'] if r['rank'] in CALIBRATION]
        if not selected:
            continue
        path = directory / capture['file']
        if hashlib.sha256(path.read_bytes()).hexdigest() != capture['sha256']:
            raise ValueError('Screenshot hash mismatch')
        with Image.open(path) as src:
            if src.size != (capture['width'], capture['height']):
                raise ValueError('Screenshot size mismatch')
            for row in selected:
                rank = row['rank']
                if rank in seen:
                    raise ValueError('Duplicate calibration rank')
                seen.add(rank)
                if capture['split'] != 'development':
                    raise ValueError('Reserved capture in calibration')
                arr = np.array(src.convert('RGB').crop(row['rect']), dtype=int)
                h, w, _ = arr.shape
                th, slope, phase = CALIBRATION[rank]
                col = median_filter(np.median(arr[-5:], axis=0), size=(15, 1), mode='nearest')
                rb = np.median(arr[:, -32:]-col[-32:], axis=1)
                distance = np.max(abs(arr-np.clip(col[None]+rb[:, None], 0, 255)), axis=2)
                mask = distance >= th
                components, _ = label(mask, np.ones((3, 3)))
                mask &= np.bincount(components.ravel())[components] >= 3
                shifts = int(np.sign(slope))*np.floor((h-1-np.arange(h))*abs(slope)+phase+0.5).astype(int)
                shifts -= shifts.min()
                corrected = np.zeros((h, w+shifts.max()), bool)
                for y, x in enumerate(shifts):
                    corrected[y, x:x+w] = mask[y]
                edges = np.flatnonzero(np.diff(np.r_[False, corrected.any(0), False]))
                runs = list(zip(edges[::2], edges[1::2]))
                expected = row['visualLabel'].replace(' ', '')
                if len(runs) != len(expected):
                    raise ValueError('Calibration segmentation changed: rank ' + str(rank))
                for i, (ch, (x0, x1)) in enumerate(zip(expected, runs)):
                    q = descriptor(corrected[:, x0:x1])
                    if q is None:
                        raise ValueError('Empty calibration glyph')
                    result.append((rank, i, ch, q))
                    if raw_queries is not None:
                        raw_queries.append(dict(rank=rank, text=ch, width=int(x1-x0), height=h,
                                                mask=corrected[:, x0:x1].astype(int).ravel().tolist()))
    if seen != set(CALIBRATION):
        raise ValueError('Missing calibration ranks')
    return result

def compare(queries, packs, full_ranking=False):
    bank = []
    for pack in packs:
        for ref in pack['references']:
            mask = np.array(ref['mask']).reshape(ref['height'], ref['width'])
            d = descriptor(mask)
            if d is not None:
                bank.append((ref['text'], ref['font'], d))
    stats = defaultdict(list)
    wins = Counter()
    by_rank = defaultdict(Counter)
    for rank, i, ch, q in queries:
        matched = []
        for candidate, font, d in bank:
            if candidate == ch:
                a, b = scores(q, d)
                stats[font].append((a, b))
                matched.append((b, font, a))
        if matched:
            best = max(matched)
            wins[best[1]] += 1
            by_rank[rank][best[1]] += 1
    out = {'knownCharacterWins': dict(wins), 'byRank': dict(by_rank),
           'knownCharacterMeans': {f: {'count': len(v), 'baseline': float(np.mean(v, axis=0)[0]),
                                     'tolerantShape': float(np.mean(v, axis=0)[1])} for f, v in stats.items()}}
    if full_ranking:
        out['ranking'] = {}
        for mode in ('ultimus', 'all'):
            selected = [r for r in bank if mode == 'all' or r[1].startswith('Ultimus')]
            counts = dict(top1=0, top5=0, correct=0, wrong=0, abstentions=0)
            for rank, i, ch, q in queries:
                best = {}
                for candidate, font, d in selected:
                    score = scores(q, d)[1]
                    best[candidate] = max(score, best.get(candidate, 0))
                ordered = sorted(best, key=best.get, reverse=True)
                counts['top1'] += int(ordered[0] == ch)
                counts['top5'] += int(ch in ordered[:5])
                if best[ordered[0]] >= 0.90 and best[ordered[0]]-best[ordered[1]] >= 0.04:
                    counts['correct' if ordered[0] == ch else 'wrong'] += 1
                else:
                    counts['abstentions'] += 1
            out['ranking'][mode] = counts
    return out

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('screenshots', type=Path)
    parser.add_argument('--export-queries', type=Path, help='Export private supervised query rasters and exit')
    args = parser.parse_args()
    raw_queries = [] if args.export_queries else None
    queries = read_queries(json.loads(args.manifest.read_text(encoding='utf-8')), args.screenshots, raw_queries)
    if args.export_queries:
        with args.export_queries.open('x', encoding='utf-8') as f:
            json.dump(raw_queries, f, ensure_ascii=True, separators=(',', ':'))
        print('Exported private queries:', len(raw_queries))
        return
    raw = args.source.read_bytes()
    report = {'queryCount': len(queries), 'distinctVisualCharacters': len({q[2] for q in queries}),
              'ranks': list(CALIBRATION), 'thresholds': {},
              'limitations': ['Supervised crop settings', 'Visual labels not verified Unicode',
                              'No TTF outline references', 'No held-out validation']}
    for threshold in (96, 128, 160, 192):
        packs = extract(raw, threshold)+extract_fallbacks(raw, threshold)
        report['thresholds'][threshold] = compare(queries, packs, threshold == 128)
    print(json.dumps(report, indent=2))

if __name__ == '__main__':
    main()
