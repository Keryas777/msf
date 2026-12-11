#!/usr/bin/env python3
"""Private offline extractor for the MSF 10.5.0 WebGL build only.
Requires Python 3 and lz4. Do not commit the generated pack or source assets.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import struct
import lz4.block

STYLES = (("Regular", 352, 574, 573), ("Medium", 352, 572, 571), ("Bold", 344, 572, 571))

def require(condition, message):
    if not condition:
        raise ValueError(message)

def unpack(fmt, data, pos):
    return struct.unpack_from(fmt, data, pos)

def align(pos, n):
    return (pos + n - 1) & ~(n - 1)

def read_shared_assets(raw, asset_name='sharedassets1.assets'):
    data = gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw
    require(data.startswith(b'UnityWebData1.0\0'), 'Not UnityWebData1.0')
    end, = unpack('<I', data, 16)
    pos = 20
    bundle = None
    while pos < end:
        offset, size, n = unpack('<III', data, pos)
        pos += 12
        name = data[pos:pos+n]
        pos += n
        if name == b'data.unity3d':
            bundle = data[offset:offset+size]
    require(bundle is not None and bundle.startswith(b'UnityFS\0'), 'Missing UnityFS bundle')
    version, = unpack('>I', bundle, 8)
    pos = 12
    pos = bundle.index(0, pos) + 1
    stop = bundle.index(0, pos)
    require(version == 8 and bundle[pos:stop] == b'6000.0.67f1', 'Unsupported Unity version')
    size, compressed, expanded, flags = unpack('>QIII', bundle, stop+1)
    require(size == len(bundle) and flags == 0x243, 'Unexpected bundle format')
    pos = align(stop+21, 16)
    info = lz4.block.decompress(bundle[pos:pos+compressed], uncompressed_size=expanded)
    pos = align(pos+compressed, 16)
    count, = unpack('>I', info, 16)
    q = 20
    output = bytearray()
    for _ in range(count):
        u, c, mode = unpack('>IIH', info, q)
        q += 10
        block = bundle[pos:pos+c]
        pos += c
        require(mode & 63 in (0, 2, 3), 'Unsupported block compression')
        chunk = lz4.block.decompress(block, uncompressed_size=u) if mode & 63 else block
        require(len(chunk) == u, 'Wrong block size')
        output.extend(chunk)
    count, = unpack('>I', info, q)
    q += 4
    for _ in range(count):
        offset, size, _flags = unpack('>QQI', info, q)
        q += 20
        stop = info.index(0, q)
        name = info[q:stop]
        q = stop+1
        if name == asset_name.encode('utf-8'):
            return bytes(output[offset:offset+size])
    raise ValueError('Missing serialized asset: ' + asset_name)

def extract(raw, threshold=128):
    require(1 <= threshold <= 255, 'Invalid SDF threshold')
    assets = read_shared_assets(raw)
    source_hash = hashlib.sha256(raw).hexdigest()
    # These offsets are specific to the inspected build, not a generic TMP parser.
    require(hashlib.sha256(assets).hexdigest() == 'a25dbb629c497bb7e178e37d1e49794d2ae18dade9b068d8686fb52c73a81d13', 'Unexpected serialized asset revision')
    packs = []
    for style, delta, expected_glyphs, expected_chars in STYLES:
        font = 'Ultimus-' + style
        name = (font + ' SDF').encode()
        atlas_name = name + b' Atlas'
        a = assets.index(atlas_name)
        z = align(a+len(atlas_name), 4)
        require(unpack('<4I', assets, z) == (0, 1024, 1024, 1048576), 'Unexpected atlas layout')
        require(unpack('<I', assets, z+88)[0] == 1048576, 'Unexpected pixel length')
        atlas = assets[z+92:z+92+1048576]
        p = assets.index(name, z+92+1048576) + delta
        count, = unpack('<I', assets, p)
        require(count == expected_glyphs, 'Unexpected glyph count')
        p += 4
        glyphs = {}
        for i in range(count):
            idx, width, height, bx, by, advance, x, y, w, h, scale, atlas_index, _unused = unpack('<I5f4ifii', assets, p+i*52)
            require(idx not in glyphs and atlas_index == 0 and 0 <= x <= 1024-w and 0 <= y <= 1024-h and w >= 0 and h >= 0, 'Invalid glyph rectangle')
            glyphs[idx] = (x, y, w, h, [width, height, bx, by, advance, scale])
        q = p+count*52
        count, = unpack('<I', assets, q)
        require(count == expected_chars, 'Unexpected character count')
        q += 4
        refs = []
        seen = set()
        for i in range(count):
            kind, cp, idx, scale = unpack('<IIIf', assets, q+i*16)
            require(kind == 1 and idx in glyphs and cp not in seen and cp <= 0x10ffff and not 0xd800 <= cp <= 0xdfff, 'Invalid character mapping')
            seen.add(cp)
            x, y, w, h, metrics = glyphs[idx]
            mask = [int(atlas[row*1024+col] >= threshold) for row in range(y+h-1, y-1, -1) for col in range(x, x+w)]
            if any(mask):
                refs.append(dict(text=chr(cp), font=font, sourceHash=source_hash, width=w, height=h, mask=mask, metrics=metrics, characterScale=scale))
        packs.append(dict(id=font+'-sdf-'+str(threshold), references=refs))
    return packs


# Static, populated SDF atlases in resources.assets of this exact build.
# Offset pairs (atlas name, glyph count) are pinned to its SHA-256.
# Empty/dynamic atlases are deliberately not substituted with fabricated masks.
FALLBACKS = (
    ('LiberationSans', 5392644, 54084688, 250, 1024),
    ('JapanSans70', 5130068, 53961576, 170, 512),
    ('JS Synjai Normal', 6442196, 53952688, 87, 256),
    ('NotoSansHebrew-Regular', 7641348, 54072784, 87, 256),
)

def extract_fallbacks(raw, threshold=128):
    require(1 <= threshold <= 255, 'Invalid SDF threshold')
    assets = read_shared_assets(raw, 'resources.assets')
    require(hashlib.sha256(assets).hexdigest() == '0d9264f46a5292862cc8282ff69b8101d06b0c34f1b9f1936dc1a5e90d32b808', 'Unexpected resources.assets revision')
    source_hash = hashlib.sha256(raw).hexdigest()
    packs = []
    for font, a, p, expected, dim in FALLBACKS:
        atlas_name = (font + ' SDF Atlas').encode()
        require(assets[a:a+len(atlas_name)] == atlas_name, 'Unexpected atlas name')
        z = align(a+len(atlas_name), 4)
        require(unpack('<4I', assets, z) == (0, dim, dim, dim*dim), 'Unexpected fallback atlas layout')
        require(unpack('<I', assets, z+88)[0] == dim*dim, 'Unexpected fallback pixel length')
        atlas = assets[z+92:z+92+dim*dim]
        require(len(atlas) == dim*dim, 'Truncated fallback atlas')
        count, = unpack('<I', assets, p)
        require(count == expected, 'Unexpected fallback glyph count')
        p += 4
        glyphs = {}
        for i in range(count):
            idx, width, height, bx, by, advance, x, y, w, h, scale, atlas_index, _unused = unpack('<I5f4ifii', assets, p+i*52)
            require(idx not in glyphs and atlas_index == 0 and 0 <= x <= dim-w and 0 <= y <= dim-h and w >= 0 and h >= 0, 'Invalid fallback glyph rectangle')
            glyphs[idx] = (x, y, w, h, [width, height, bx, by, advance, scale])
        q = p+count*52
        count, = unpack('<I', assets, q)
        require(count == expected, 'Unexpected fallback character count')
        q += 4
        refs = []
        seen = set()
        for i in range(count):
            kind, cp, idx, scale = unpack('<IIIf', assets, q+i*16)
            require(kind == 1 and idx in glyphs and cp not in seen and cp <= 0x10ffff and not 0xd800 <= cp <= 0xdfff, 'Invalid fallback character mapping')
            seen.add(cp)
            x, y, w, h, metrics = glyphs[idx]
            mask = [int(atlas[row*dim+col] >= threshold) for row in range(y+h-1, y-1, -1) for col in range(x, x+w)]
            if any(mask):
                refs.append(dict(text=chr(cp), font=font, sourceHash=source_hash, width=w, height=h, mask=mask, metrics=metrics, characterScale=scale))
        packs.append(dict(id=font+'-sdf-'+str(threshold), references=refs))
    return packs

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--threshold', type=int, default=128)
    parser.add_argument('--include-fallbacks', action='store_true', help='Include four populated fallback SDF atlases')
    args = parser.parse_args()
    require(args.source.resolve() != args.output.resolve(), 'Output must differ from source')
    raw = args.source.read_bytes()
    packs = extract(raw, args.threshold)
    if args.include_fallbacks:
        packs.extend(extract_fallbacks(raw, args.threshold))
    with args.output.open('x', encoding='utf-8') as f:
        json.dump(packs, f, ensure_ascii=True, separators=(',', ':'))
    print([(p['id'], len(p['references'])) for p in packs])

if __name__ == '__main__':
    main()
