#!/usr/bin/env python3
"""Render a private, multi-page visual audit of exact V5 OCR-box matcher inputs."""
import io, json, math, sys
from pathlib import Path
from PIL import Image, ImageDraw
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.colors import HexColor, black, white
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader

if len(sys.argv) != 9:
    raise SystemExit("Usage: render_private_glyph_input_audit.py CORPUS QUERY CROPS MASKS MATCHES SHEAR PACKS OUTPUT.pdf")
corpus_path, query_path, crop_path, mask_path, match_path, shear_path, pack_path, output_path = map(Path, sys.argv[1:])
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FONT_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
pdfmetrics.registerFont(TTFont('DV', FONT))
pdfmetrics.registerFont(TTFont('DVB', FONT_BOLD))
corpus = json.loads(corpus_path.read_text())
query = json.loads(query_path.read_text())
crops = {r['rank']: r for r in json.loads(crop_path.read_text())}
masks = {r['rank']: r for r in json.loads(mask_path.read_text())['rows']}
matches = {(r['rank'], r['protocol']): r for r in json.loads(match_path.read_text())['rows']}
shear = {r['rank']: r for r in json.loads(shear_path.read_text())['rows']}
packs = json.loads(pack_path.read_text())
refs = {}
for pack in packs:
    for ref in pack['references']:
        refs[(pack['id'], ref['font'], ref['text'])] = ref
capture_rows = {row['rank']: (capture['file'], row) for capture in corpus['captures'] for row in capture['rows']}

def to_grid(rows):
    return [[1 if c == '1' else 0 for c in row] for row in rows]

def descriptor(pixels):
    h, w = len(pixels), len(pixels[0])
    ys = [y for y in range(h) if any(pixels[y])]
    xs = [x for x in range(w) if any(pixels[y][x] for y in range(h))]
    x0, x1, y0, y1 = min(xs), max(xs) + 1, min(ys), max(ys) + 1
    ww, hh = x1 - x0, y1 - y0
    out = [[0] * 24 for _ in range(24)]
    for y in range(24):
        sy = y0 + min(hh - 1, math.floor((y + .5) * hh / 24))
        for x in range(24):
            sx = x0 + min(ww - 1, math.floor((x + .5) * ww / 24))
            out[y][x] = pixels[sy][sx]
    return out

def shear_pixels(pixels, slope):
    h, w = len(pixels), len(pixels[0])
    xs = [x for y in range(h) for x in range(w) if pixels[y][x]]
    ys = [y for y in range(h) for x in range(w) if pixels[y][x]]
    left, right, top, bottom = min(xs), max(xs) + 1, min(ys), max(ys) + 1
    ww, hh = right - left, bottom - top
    extent = round((hh - 1) * abs(slope))
    if slope == 0 or extent == 0:
        return descriptor(pixels)
    nw = ww + extent
    corrected = [[0] * nw for _ in range(hh)]
    for y in range(hh):
        shift = (1 if slope > 0 else -1) * round((hh - 1 - y) * abs(slope)) + (extent if slope < 0 else 0)
        for x in range(ww):
            corrected[y][x + shift] = pixels[top + y][left + x]
    return descriptor(corrected)

def mask_image(rows, white_ink=True):
    grid = to_grid(rows)
    im = Image.new('RGB', (len(grid[0]), len(grid)), 'white')
    px = im.load()
    for y, row in enumerate(grid):
        for x, v in enumerate(row):
            px[x, y] = (16, 16, 16) if v else (255, 255, 255)
    return im

def grid_image(grid):
    im = Image.new('RGB', (len(grid[0]), len(grid)), 'white')
    px = im.load()
    for y, row in enumerate(grid):
        for x, v in enumerate(row):
            px[x, y] = (20, 20, 20) if v else (255, 255, 255)
    return im

def image_bytes(im):
    out = io.BytesIO(); im.save(out, format='PNG'); out.seek(0); return ImageReader(out)

def fit(im, maxw, maxh):
    scale = min(maxw / im.width, maxh / im.height)
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.Resampling.NEAREST)

def profile_result(rank, idx, pid, strategy='tolerant-shape'):
    row = matches[(rank, 'expanded-history')]
    target = next(t for t in row['targets'] if t['index'] == idx)
    return target['reads'][pid]

def shear_result(rank, idx, pid, strategy='shear-tolerant'):
    row = shear[rank]
    target = next(t for t in row['targets'] if t['index'] == idx)
    return target['profiles'][pid][strategy]

def draw_mask(c, im, x, y, maxw, maxh, border=True):
    fitted = fit(im, maxw, maxh)
    c.drawImage(image_bytes(fitted), x, y, width=fitted.width, height=fitted.height, preserveAspectRatio=True, mask='auto')
    if border:
        c.setStrokeColor(HexColor('#888888')); c.rect(x, y, fitted.width, fitted.height, stroke=1, fill=0)
    return fitted.width, fitted.height

def uplus(text):
    if not text:
        return ''
    return ' '.join('U+%04X' % ord(ch) for ch in text)

W, H = landscape(A4)
CARD_H = 174
PAGE_HEADER = 46
PAGE_FOOTER = 15
all_targets=[]
for row in query['rows']:
    if row['protocol'] != 'expanded-history': continue
    for t in row['targetPositions']:
        all_targets.append((row,t))

c = canvas.Canvas(str(output_path), pagesize=(W,H), pageCompression=1)
c.setTitle('Private Identity engine glyph-input audit — development corpus')
c.setAuthor('War Results Vision research')
profiles = ['sensitive-local-background','adaptive-core','selective-threshold-120']
profile_short = {'sensitive-local-background':'SENSITIVE','adaptive-core':'CORE','selective-threshold-120':'SELECTIVE 120'}
per_page=3; pages=math.ceil(len(all_targets)/per_page)
for page in range(pages):
    c.setFillColor(black); c.setFont('DVB', 14)
    c.drawString(22,H-26,'Glyph input audit — expanded-history OCR boxes')
    c.setFont('DV',7.5); c.setFillColor(HexColor('#444444'))
    c.drawString(22,H-39,f'Private diagnostic • {len(all_targets)} targeted positions • page {page+1}/{pages} • exact engine blob 42ac744cbe1744bb13f7f288dc51cf66e00baee4')
    subset=all_targets[page*per_page:(page+1)*per_page]
    for ci,(row,t) in enumerate(subset):
        bottom=H-PAGE_HEADER-(ci+1)*CARD_H
        c.setStrokeColor(HexColor('#b9b9b9'));c.line(20,bottom,W-20,bottom)
        idx=t['index']; rank=row['rank']; crop=crops[rank]; maskrow=masks[rank]
        mat=profile_result(rank,idx,'selective-threshold-120')
        sres=shear_result(rank,idx,'selective-threshold-120')
        slope=(sres.get('top1') or {}).get('correctionSlope') or 0
        c.setFillColor(black);c.setFont('DVB',8.4)
        c.drawString(24,bottom+CARD_H-12,f"Rank {rank} • box {idx} • OCR={t['observed']!r} • {row['split']}")
        c.setFont('DV',6.8);c.setFillColor(HexColor('#222222'))
        c.drawString(24,bottom+CARD_H-22,'Row transcription (provisional): '+row['label'][:96])
        bb=t['bbox'];c.drawString(24,bottom+CARD_H-31,f"OCR box crop-local [{bb['x0']:.1f}, {bb['y0']:.1f}, {bb['x1']:.1f}, {bb['y1']:.1f}] • target box is padded 2 px, then tight-cropped before matching")
        # Original RGB context with all makebox rectangles.
        full=Image.frombytes('RGBA',(crop['width'],crop['height']),bytes(crop['rgba'])).convert('RGB')
        x0=max(0,int(math.floor(bb['x0']-24)));x1=min(crop['width'],int(math.ceil(bb['x1']+24)))
        patch=full.crop((x0,0,x1,crop['height']));d=ImageDraw.Draw(patch)
        for j,box in enumerate(row['baseCharacterBoxes']):
            b=box['bbox']
            if b['x1']<x0 or b['x0']>x1:continue
            color=(235,35,35) if j==idx else (35,120,230)
            d.rectangle((b['x0']-x0,b['y0'],b['x1']-x0,b['y1']),outline=color,width=1)
        c.setFont('DVB',6.5);c.setFillColor(black);c.drawString(24,bottom+CARD_H-42,'Original RGB + Tesseract boxes (red = target)')
        draw_mask(c,patch,24,bottom+39,190,69)
        # Three actual masks submitted to the matcher.
        c.setFont('DVB',6.5);c.drawString(225,bottom+CARD_H-42,'Actual profile mask sent after target-box crop')
        tmask=next(x for x in maskrow['targets'] if x['index']==idx)
        for j,pid in enumerate(profiles):
            prof=tmask['masks'][pid]
            if not prof.get('tight'):continue
            im=mask_image(prof['tight']['rows'])
            px=225+j*68
            c.setFont('DV',5.7);c.setFillColor(HexColor('#333333'))
            c.drawString(px,bottom+CARD_H-51,profile_short[pid])
            c.drawString(px,bottom+CARD_H-59,f"{prof['tight']['width']}×{prof['tight']['height']} • {prof['foreground']} px")
            draw_mask(c,im,px,bottom+39,60,55)
        # Engine descriptor and top1 deskew hypothesis for selective profile.
        qgrid=descriptor(to_grid(tmask['masks']['selective-threshold-120']['tight']['rows']))
        sgrid=shear_pixels(to_grid(tmask['masks']['selective-threshold-120']['tight']['rows']),slope)
        c.setFont('DVB',6.5);c.drawString(435,bottom+CARD_H-42,'Engine 24×24 query')
        c.setFont('DV',5.7);c.drawString(435,bottom+CARD_H-52,'baseline / shear top1 slope '+f'{slope:+.1f}')
        draw_mask(c,grid_image(qgrid),435,bottom+52,48,48)
        draw_mask(c,grid_image(sgrid),488,bottom+52,48,48)
        # Five best reference silhouettes from the same selective mask / baseline matcher.
        c.setFont('DVB',6.5);c.drawString(548,bottom+CARD_H-42,'Five highest-scoring references • SELECTIVE 120 / tolerant-shape')
        refs5=mat.get('top5',[])
        for j,cand in enumerate(refs5[:5]):
            ref=refs.get((cand.get('pack'),cand.get('font'),cand.get('text')))
            if ref:
                rgrid=descriptor([ref['mask'][y*ref['width']:(y+1)*ref['width']] for y in range(ref['height'])])
                draw_mask(c,grid_image(rgrid),550+j*47,bottom+72,35,35)
            c.setFont('DVB',6.3);c.setFillColor(black)
            c.drawCentredString(567+j*47,bottom+62,(cand.get('text') or '?')[:2])
            c.setFont('DV',5.2);c.setFillColor(HexColor('#333333'))
            c.drawCentredString(567+j*47,bottom+55,f"{cand.get('score',0):.3f}")
        # All top5 text results, by mask, plus matched-font provenance.
        y=bottom+30
        for pid in profiles:
            res=profile_result(rank,idx,pid)
            items=[]
            for cand in res.get('top5',[]):
                items.append(f"{cand['text']} {cand['score']:.3f} ({cand['font']})")
            line=f"{profile_short[pid]} top5: "+'  |  '.join(items)
            c.setFont('DV',5.6);c.setFillColor(HexColor('#202020'));c.drawString(24,y,line[:240]);y-=8
        c.setFont('DV',5.4);c.setFillColor(HexColor('#5b2b2b'))
        c.drawString(24,bottom+5,'Scores are similarity values, not probabilities. This page inspects inputs; OCR boxes/visual labels are not Unicode ground truth.')
    c.setFont('DV',6);c.setFillColor(HexColor('#444444'))
    c.drawRightString(W-22,7,'Private — do not add this report or source imagery to GitHub')
    c.showPage()
c.save()
print(json.dumps({'positions':len(all_targets),'pages':pages,'output':str(output_path),'sizeBytes':output_path.stat().st_size}))
