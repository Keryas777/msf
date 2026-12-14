/* Local alliance-name OCR and color reconstruction. Numeric image processing is kept separate. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsIdentityEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const clean = (value) => String(value || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().normalize("NFC");
  const normalizeName = (value) => clean(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const now = () => typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();

  function graphemes(value) {
    const output = [];
    for (const char of Array.from(String(value || ""))) {
      if (/\p{M}/u.test(char) && output.length) output[output.length - 1] += char;
      else output.push(char);
    }
    return output;
  }

  function normalizeRect(rect, width, height) {
    if (!rect || width < 1 || height < 1) return null;
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(Number(rect.x) || 0)));
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(Number(rect.y) || 0)));
    const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil((Number(rect.x) || 0) + (Number(rect.width) || 0))));
    const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil((Number(rect.y) || 0) + (Number(rect.height) || 0))));
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  function pixelColor(data, index) {
    const r = data[index], g = data[index + 1], b = data[index + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min;
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    if (brightness < 72 || max < 90) return null;
    let hue = 0;
    if (chroma) {
      if (max === r) hue = ((g - b) / chroma) % 6;
      else if (max === g) hue = (b - r) / chroma + 2;
      else hue = (r - g) / chroma + 4;
      hue = (hue * 60 + 360) % 360;
    }
    const saturation = max ? chroma / max : 0;
    if (saturation < 0.18) return { key: "neutral", hue: null, r, g, b, brightness };
    return { key: String(Math.round(hue / 20) % 18), hue, r, g, b, brightness };
  }

  function hexColor(r, g, b) {
    return "#" + [r, g, b].map((part) => Math.max(0, Math.min(255, Math.round(part))).toString(16).padStart(2, "0")).join("");
  }

  function rgbDistance(first, second) {
    if (!first || !second) return Infinity;
    return Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]);
  }

  function parseHexColor(value) {
    const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(value || ""));
    return match ? match.slice(1).map((part) => parseInt(part, 16)) : null;
  }

  function dominantColor(imageData, bounds) {
    const width = Number(imageData?.width) || 0, height = Number(imageData?.height) || 0, data = imageData?.data;
    if (!width || !height || !data) return { color: null, confidence: 0, samples: 0 };
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(bounds.x0)));
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(bounds.y0)));
    const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil(bounds.x1)));
    const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil(bounds.y1)));
    const groups = new Map();
    let samples = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const index = (y * width + x) * 4;
      if ((data[index + 3] ?? 255) < 96) continue;
      const pixel = pixelColor(data, index);
      if (!pixel) continue;
      samples++;
      const group = groups.get(pixel.key) || { count: 0, r: 0, g: 0, b: 0 };
      group.count++; group.r += pixel.r; group.g += pixel.g; group.b += pixel.b;
      groups.set(pixel.key, group);
    }
    const ranked = [...groups.values()].sort((a, b) => b.count - a.count);
    const best = ranked[0];
    if (!best || samples < 2) return { color: null, confidence: 0, samples };
    return { color: hexColor(best.r / best.count, best.g / best.count, best.b / best.count), confidence: best.count / samples, samples };
  }

  function wordBounds(word) {
    const box = word?.bbox || word;
    if (!box) return null;
    const x0 = Number(box.x0 ?? box.left), x1 = Number(box.x1 ?? (Number(box.left) + Number(box.width)));
    const y0 = Number(box.y0 ?? box.top), y1 = Number(box.y1 ?? (Number(box.top) + Number(box.height)));
    return [x0, x1, y0, y1].every(Number.isFinite) && x1 > x0 && y1 > y0 ? { x0, x1, y0, y1 } : null;
  }

  function findInkBounds(imageData) {
    const width = imageData?.width || 0, height = imageData?.height || 0, data = imageData?.data;
    if (!width || !height || !data) return null;
    let left = width, right = 0, top = height, bottom = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (pixelColor(data, (y * width + x) * 4)) { left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
    }
    return right > left && bottom > top ? { x0: left, x1: right, y0: top, y1: bottom } : null;
  }

  function colorSegments(text, imageData, words = [], scaleX = 1, scaleY = 1) {
    const value = clean(text), chars = graphemes(value);
    if (!value) return { segments: [], symbols: [], colorCoverage: 0 };
    const validWords = words.map((word) => ({ word, bounds: wordBounds(word) })).filter((item) => clean(item.word.text) && item.bounds).sort((a, b) => a.bounds.x0 - b.bounds.x0);
    const ink = findInkBounds(imageData);
    const tokens = value.match(/\S+/gu) || [];
    const ranges = [];
    if (validWords.length === tokens.length) {
      let textIndex = 0;
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const word = validWords[i];
        while (textIndex < value.length && /\s/u.test(value[textIndex])) textIndex++;
        const tokenGraphemes = graphemes(token);
        const width = (word.bounds.x1 - word.bounds.x0) * scaleX;
        let localOffset = 0;
        tokenGraphemes.forEach((char, index) => {
          const left = word.bounds.x0 * scaleX + width * index / tokenGraphemes.length;
          const right = word.bounds.x0 * scaleX + width * (index + 1) / tokenGraphemes.length;
          ranges.push({ text: char, start: textIndex + localOffset, end: textIndex + localOffset + char.length, bounds: { x0: left, x1: right, y0: word.bounds.y0 * scaleY, y1: word.bounds.y1 * scaleY }, confidence: Number(word.word.confidence ?? word.word.conf ?? 0) });
          localOffset += char.length;
        });
        textIndex += token.length;
      }
    } else if (ink) {
      const width = ink.x1 - ink.x0;
      let textIndex = 0;
      chars.forEach((char, index) => {
        ranges.push({ text: char, start: textIndex, end: textIndex + char.length, bounds: { x0: ink.x0 + width * index / chars.length, x1: ink.x0 + width * (index + 1) / chars.length, y0: ink.y0, y1: ink.y1 }, confidence: null });
        textIndex += char.length;
      });
    }
    let coverage = 0;
    const items = ranges.map((item) => {
      const color = dominantColor(imageData, item.bounds);
      if (color.color) coverage++;
      return { ...item, color: color.color, colorConfidence: color.confidence, colorSamples: color.samples };
    });
    // Preserve spaces even if OCR word boxes do not include them.
    if (items.length && items.map((item) => item.text).join("") !== value) {
      let cursor = 0;
      for (const item of [...items]) {
        const at = value.indexOf(item.text, cursor);
        if (at > cursor) items.splice(items.indexOf(item), 0, { text: value.slice(cursor, at), start: cursor, end: at, color: items[items.indexOf(item) - 1]?.color || item.color, colorConfidence: item.colorConfidence });
        cursor = Math.max(cursor, at) + item.text.length;
      }
      if (cursor < value.length) items.push({ text: value.slice(cursor), start: cursor, end: value.length, color: items[items.length - 1]?.color || null, colorConfidence: 0 });
    }
    const segments = [];
    for (const item of items) {
      const prior = segments[segments.length - 1];
      const rgb = parseHexColor(item.color);
      const priorRgb = prior && parseHexColor(prior.color);
      if (prior && ((!rgb && !priorRgb) || (rgb && priorRgb && rgbDistance(prior.anchorRgb, rgb) <= 20))) {
        prior.text += item.text; prior.end = item.end; prior.confidence = Math.min(prior.confidence, Number(item.confidence) || 0); prior.colorConfidence = Math.min(prior.colorConfidence, Number(item.colorConfidence) || 0);
        if (rgb) {
          prior.colorSamples.push(rgb);
          const mean = prior.colorSamples.reduce((sum, sample) => [sum[0] + sample[0], sum[1] + sample[1], sum[2] + sample[2]], [0, 0, 0]).map((part) => part / prior.colorSamples.length);
          prior.color = hexColor(...mean);
        }
      } else segments.push({ text: item.text, color: item.color, start: item.start, end: item.end, confidence: Number(item.confidence) || 0, colorConfidence: Number(item.colorConfidence) || 0, uncertain: !item.color, anchorRgb: rgb, colorSamples: rgb ? [rgb] : [] });
    }
    for (const segment of segments) { delete segment.anchorRgb; delete segment.colorSamples; }
    const symbols = items.flatMap((item) => /\p{S}/u.test(item.text) ? [{ text: item.text, index: item.start, recognized: true, confidence: Number.isFinite(item.confidence) ? item.confidence : null }] : []);
    return { segments, symbols, colorCoverage: items.length ? coverage / items.length : 0 };
  }

  function usableText(result) { return clean(result?.data?.text ?? result?.text); }
  function confidenceOf(result) {
    const value = Number(result?.data?.confidence ?? result?.confidence);
    return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  }
  function identityText(value, side) {
    let text = clean(value);
    if (side === "local") text = text.replace(/^LoSP(?:\s*[:·|\-]\s*|\s+)/iu, "").trim();
    return text;
  }
  function normalizedRead(value) { return clean(value).normalize("NFKC").toLocaleLowerCase(); }

  function arbitrateReads(primary, fallback, side) {
    const firstText = identityText(usableText(primary), side), secondText = identityText(usableText(fallback), side);
    const firstConfidence = confidenceOf(primary), secondConfidence = confidenceOf(fallback);
    const firstGood = Boolean(firstText), secondGood = Boolean(secondText);
    const conflict = firstGood && secondGood && normalizedRead(firstText) !== normalizedRead(secondText);
    // A clear confidence margin can resolve an OCR disagreement without discarding
    // the alternatives. Keep the result uncertain so the user can still review it.
    const margin = 30;
    const text = conflict
      ? firstConfidence != null && secondConfidence != null && Math.abs(firstConfidence - secondConfidence) >= margin
        ? (firstConfidence ?? 0) > (secondConfidence ?? 0) ? firstText : secondText
        : ""
      : firstGood && (!secondGood || (firstConfidence ?? 0) >= (secondConfidence ?? 0)) ? firstText : secondText;
    const confidence = text ? (text === firstText ? firstConfidence : secondConfidence) : null;
    return { text, confidence, conflict, alternatives: conflict ? [...new Set([firstText, secondText])] : [], chosenResult: text ? (text === firstText ? primary : fallback || primary) : null,
      uncertain: !text || conflict || confidence == null || confidence < 55 };
  }

  function makeCanvas(source, rect, maxWidth, maxHeight, multiplier) {
    if (typeof document === "undefined") throw new Error("Canvas navigateur indisponible pour le moteur Identité.");
    const safe = normalizeRect(rect, source.width, source.height);
    if (!safe || safe.width < 2 || safe.height < 2) throw new Error("Zone d’alliance trop petite ou hors capture.");
    const scale = Math.max(0.01, Math.min(multiplier, maxWidth / safe.width, maxHeight / safe.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(safe.width * scale)); canvas.height = Math.max(2, Math.round(safe.height * scale));
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error("Canvas 2D indisponible pour le moteur Identité.");
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, safe.x, safe.y, safe.width, safe.height, 0, 0, canvas.width, canvas.height);
    return { canvas, rect: safe, scale };
  }

  async function analyzeRegion(source, rect, recognize, options = {}) {
    const started = now();
    if (typeof recognize !== "function") throw new Error("Le moteur Identité attend un lecteur OCR local.");
    const colorCrop = makeCanvas(source, rect, 1400, 520, 1);
    const colorData = colorCrop.canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, colorCrop.canvas.width, colorCrop.canvas.height);
    const ocrCrop = makeCanvas(source, rect, 4096, 1024, 2);
    let primary, fallback = null;
    const calls = [];
    try {
      primary = await recognize(ocrCrop.canvas, 11);
      calls.push({ psm: 11, confidence: confidenceOf(primary) });
      const firstText = identityText(usableText(primary), options.side);
      if ((!firstText || (confidenceOf(primary) != null && confidenceOf(primary) < 35))) {
        fallback = await recognize(ocrCrop.canvas, 7);
        calls.push({ psm: 7, confidence: confidenceOf(fallback) });
      }
      const arbitration = arbitrateReads(primary, fallback, options.side);
      const chosen = arbitration.text, chosenResult = arbitration.chosenResult, chosenConfidence = arbitration.confidence;
      const words = (chosenResult?.data?.words || []).filter((word) => !(options.side === "local" && /^LoSP$/iu.test(clean(word.text))));
      const colored = colorSegments(chosen, colorData, words, colorData.width / ocrCrop.canvas.width, colorData.height / ocrCrop.canvas.height);
      const uncertainty = [];
      if (arbitration.conflict) uncertainty.push({ reason: "ocr-read-disagreement", alternatives: arbitration.alternatives });
      if (!chosen) uncertainty.push({ reason: arbitration.conflict ? "conflicting-reads" : "no-text-read" });
      if (chosenConfidence != null && chosenConfidence < 55) uncertainty.push({ reason: "low-text-confidence", confidence: chosenConfidence });
      if (colored.colorCoverage < 0.35) uncertainty.push({ reason: "insufficient-color-pixels", coverage: Number(colored.colorCoverage.toFixed(3)) });
      const uncertainSymbols = colored.symbols.filter((symbol) => symbol.confidence == null || symbol.confidence < 55);
      if (uncertainSymbols.length) uncertainty.push({ reason: "low-symbol-confidence", symbols: uncertainSymbols });
      const richName = chosen ? { schemaVersion: 1, segments: colored.segments.map((segment) => ({ text: segment.text, color: segment.color })) } : null;
      return {
        text: chosen,
        normalizedName: normalizeName(chosen),
        confidence: chosenConfidence,
        uncertain: arbitration.uncertain || uncertainSymbols.length > 0,
        colorUncertain: colored.colorCoverage < 0.35,
        alternatives: arbitration.alternatives,
        symbols: chosen ? colored.symbols : [],
        segments: colored.segments,
        richName,
        uncertainty,
        diagnostics: {
          sourceRect: colorCrop.rect,
          colorReadFrom: "original-capture-rgb",
          ocrScale: ocrCrop.scale,
          colorScale: colorCrop.scale,
          ocrDimensions: { width: ocrCrop.canvas.width, height: ocrCrop.canvas.height },
          colorDimensions: { width: colorCrop.canvas.width, height: colorCrop.canvas.height },
          colorCoverage: Number(colored.colorCoverage.toFixed(3)),
          calls,
          durationMs: Math.round(now() - started),
          text: chosen,
          normalizedName: normalizeName(chosen),
          confidence: chosenConfidence,
          colorUncertain: colored.colorCoverage < 0.35,
          symbols: colored.symbols,
          segments: colored.segments.map(({ text, color, colorConfidence, uncertain: segmentUncertain }) => ({ text, color, colorConfidence, uncertain: segmentUncertain })),
          uncertainty
        },
        sourcePreview: colorCrop.canvas.toDataURL("image/jpeg", 0.86),
        preview: ocrCrop.canvas.toDataURL("image/jpeg", 0.86)
      };
    } finally {
      colorCrop.canvas.width = colorCrop.canvas.height = 1;
      ocrCrop.canvas.width = ocrCrop.canvas.height = 1;
    }
  }


  // Experimental, source-independent pixel preparation. Never applied implicitly
  // to production OCR. A border-derived background is a hypothesis, not a proof.
  function prepareIdentityMask(imageData, options = {}) {
    if(options.maskStrategy==="adaptive-core")return prepareAdaptiveCoreMask(imageData,options);
    if(options.maskStrategy==="local-background")return prepareLocalBackgroundMask(imageData,options);
    const { width, height, data } = imageData || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 3 || height < 3 ||
        width * height > 1400 * 520 || !data || data.length !== width * height * 4) {
      throw new TypeError("Invalid identity raster");
    }
    const threshold = options.threshold ?? 48;
    if (!Number.isFinite(threshold) || threshold < 1 || threshold > 255) throw new RangeError("Invalid mask threshold");
    const channels = [[], [], []];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (x !== 0 && y !== 0 && x !== width - 1 && y !== height - 1) continue;
      const i = (y * width + x) * 4;
      if (data[i + 3] < 96) continue;
      for (let c = 0; c < 3; c++) channels[c].push(data[i + c]);
    }
    const background = channels[0].length ? channels.map(channel => {
      channel.sort((a, b) => a - b);
      return channel[Math.floor(channel.length / 2)];
    }) : null;
    const mask = new Uint8Array(width * height);
    let foreground = 0, borderForeground = 0, transparent = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const p = y * width + x, i = p * 4;
      if (data[i + 3] < 96) { transparent++; continue; }
      const contrast = background ? Math.max(...background.map((v, c) => Math.abs(v - data[i + c]))) : 255;
      if (contrast < threshold) continue;
      mask[p] = 1;
      foreground++;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) borderForeground++;
    }
    const runs = [];
    let start = -1;
    for (let x = 0; x <= width; x++) {
      let occupied = false;
      if (x < width) for (let y = 0; y < height; y++) if (mask[y * width + x]) { occupied = true; break; }
      if (occupied && start < 0) start = x;
      if (!occupied && start >= 0) { runs.push({ x0: start, x1: x }); start = -1; }
    }
    return { width, height, mask, runs, diagnostics: { method: "border-median-max-rgb-distance-v1",
      threshold, background, foreground, borderForeground, transparent,
      warnings: [...(!background ? ["no-opaque-border"] : []), ...(borderForeground ? ["foreground-touches-border"] : []),
        ...(!foreground ? ["empty-mask"] : [])] } };
  }

  // Opt-in background model for a single opaque text line with known empty
  // bottom/right margins. Never assume these margins exist in arbitrary crops.
  // Samples are not erased from the result; contamination is diagnosed.
  function prepareLocalBackgroundMask(imageData, options = {}) {
    const {width,height,data}=imageData||{};
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<64||height<12||
       width*height>1400*520||!data||data.length!==width*height*4)throw new TypeError("Invalid local-background raster");
    const floor=options.localThresholdFloor??24;
    if(!Number.isInteger(floor)||floor<12||floor>48)throw new RangeError("Invalid local threshold floor");
    const bottomRows=5,rightColumns=32,radius=7;
    const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
    // A caller must explicitly assert the margin contract. No silent fallback.
    if(options.confirmBlankMargins!==true)throw new TypeError("Local background requires confirmed blank margins");
    for(let i=3;i<data.length;i+=4)if(data[i]!==255)throw new TypeError("Local background requires opaque raster");
    const column=new Int16Array(width*3),smooth=new Int16Array(width*3);
    for(let x=0;x<width;x++)for(let c=0;c<3;c++){
      const values=[];
      for(let y=height-bottomRows;y<height;y++)values.push(data[(y*width+x)*4+c]);
      column[x*3+c]=median(values);
    }
    for(let x=0;x<width;x++)for(let c=0;c<3;c++){
      const values=[];
      for(let dx=-radius;dx<=radius;dx++)values.push(column[Math.max(0,Math.min(width-1,x+dx))*3+c]);
      smooth[x*3+c]=median(values);
    }
    const rowBias=new Int16Array(height*3);
    for(let y=0;y<height;y++)for(let c=0;c<3;c++){
      const values=[];
      for(let x=width-rightColumns;x<width;x++)values.push(data[(y*width+x)*4+c]-smooth[x*3+c]);
      rowBias[y*3+c]=median(values);
    }
    const distances=new Uint8Array(width*height),noise=[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const p=y*width+x;
      let d=0;
      for(let c=0;c<3;c++){
        const bg=Math.max(0,Math.min(255,smooth[x*3+c]+rowBias[y*3+c]));
        d=Math.max(d,Math.abs(data[p*4+c]-bg));
      }
      distances[p]=d;
      if(y>=height-bottomRows)noise.push(d);
      if(x>=width-rightColumns)noise.push(d);
    }
    const noiseMedian=median(noise),noiseMad=median(noise.map(v=>Math.abs(v-noiseMedian)));
    const noiseThreshold=noiseMedian+6*noiseMad+8;
    const threshold=Math.max(floor,Math.min(48,noiseThreshold));
    const mask=new Uint8Array(width*height),columns=new Uint8Array(width);
    let foreground=0,borderForeground=0,bottomForeground=0,rightForeground=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const p=y*width+x;
      if(distances[p]<threshold)continue;
      mask[p]=1;columns[x]=1;foreground++;
      if(x===0||x===width-1||y===0||y===height-1)borderForeground++;
      if(y>=height-bottomRows)bottomForeground++;
      if(x>=width-rightColumns)rightForeground++;
    }
    const runs=[];let start=-1;
    for(let x=0;x<=width;x++){
      if(x<width&&columns[x]){if(start<0)start=x;}
      else if(start>=0){runs.push({x0:start,x1:x});start=-1;}
    }
    const warnings=["experimental-local-background",...(bottomForeground||rightForeground?["background-sampling-strip-foreground"]:[]),
      ...(borderForeground?["foreground-touches-border"]:[]),...(noiseThreshold>48?["background-noise-high"]:[]),...(!foreground?["empty-mask"]:[])];
    return {width,height,mask,runs,diagnostics:{method:"local-column-row-rgb-v1",threshold,noiseMedian,noiseMad,
      foreground,borderForeground,bottomForeground,rightForeground,bottomRows,rightColumns,transparent:0,warnings}};
  }

// Experimental contrast-relative core, with independent dark and bright profiles.
// A sensitive mask remains available as separate evidence; no source mutation.
function prepareAdaptiveCoreMask(imageData, options = {}) {
  const sensitive=prepareLocalBackgroundMask(imageData,options);
  const {width,height,data}=imageData;
  const fraction=options.coreFraction??0.75, radius=options.coreRadius??7;
  if(!Number.isFinite(fraction)||fraction<0.4||fraction>0.9||!Number.isInteger(radius)||radius<1||radius>24)
    throw new RangeError("Invalid adaptive core settings");
  const median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
  const col=new Int16Array(width*3), smooth=new Int16Array(width*3), bias=new Int16Array(height*3);
  for(let x=0;x<width;x++)for(let c=0;c<3;c++){
    const v=[];for(let y=height-5;y<height;y++)v.push(data[(y*width+x)*4+c]);col[x*3+c]=median(v);
  }
  for(let x=0;x<width;x++)for(let c=0;c<3;c++){
    const v=[];for(let dx=-7;dx<=7;dx++)v.push(col[Math.max(0,Math.min(width-1,x+dx))*3+c]);smooth[x*3+c]=median(v);
  }
  for(let y=0;y<height;y++)for(let c=0;c<3;c++){
    const v=[];for(let x=width-32;x<width;x++)v.push(data[(y*width+x)*4+c]-smooth[x*3+c]);bias[y*3+c]=median(v);
  }
  const distances=new Uint8Array(width*height), polarity=new Uint8Array(width*height);
  const profiles=[new Uint8Array(width),new Uint8Array(width)];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=y*width+x;if(!sensitive.mask[p])continue;
    let pos=0,neg=0;
    for(let c=0;c<3;c++){
      const d=data[p*4+c]-Math.max(0,Math.min(255,smooth[x*3+c]+bias[y*3+c]));pos=Math.max(pos,d);neg=Math.max(neg,-d);
    }
    const k=pos<=8?0:1, d=Math.max(pos,neg);polarity[p]=k;distances[p]=d;
    profiles[k][x]=Math.max(profiles[k][x],d);
  }
  const peaks=profiles.map(profile=>Array.from({length:width},(_,x)=>{
    let peak=0;for(let j=Math.max(0,x-radius);j<=Math.min(width-1,x+radius);j++)peak=Math.max(peak,profile[j]);return peak;
  }));
  const mask=new Uint8Array(width*height), columns=new Uint8Array(width);
  let foreground=0,darkForeground=0,brightForeground=0,borderForeground=0,bottomForeground=0,rightForeground=0;
  for(let p=0;p<mask.length;p++){
    if(!sensitive.mask[p])continue;
    const x=p%width,y=Math.floor(p/width),k=polarity[p];
    if(distances[p]<Math.max(sensitive.diagnostics.threshold,peaks[k][x]*fraction))continue;
    mask[p]=1;columns[x]=1;foreground++;if(k===0)darkForeground++;else brightForeground++;
    if(x===0||x===width-1||y===0||y===height-1)borderForeground++;
    if(y>=height-5)bottomForeground++;if(x>=width-32)rightForeground++;
  }
  const runs=[];let start=-1;
  for(let x=0;x<=width;x++){
    if(x<width&&columns[x]){if(start<0)start=x;}
    else if(start>=0){runs.push({x0:start,x1:x});start=-1;}
  }
  return {width,height,mask,runs,diagnostics:{...sensitive.diagnostics,method:"local-polarity-relative-core-v2",fraction,radius,
    sensitiveForeground:sensitive.diagnostics.foreground,foreground,darkForeground,brightForeground,borderForeground,bottomForeground,rightForeground,
    warnings:[...sensitive.diagnostics.warnings,"experimental-core-excludes-weak-ink",...(!foreground?["empty-core"]:[])]}};
}

  // A small fixed descriptor preserves aspect ratio separately. Tight cropping
  // ignores surrounding padding, but not the original character or font label.
  function glyphDescriptor(reference) {
    const { width, height, mask } = reference || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        width * height > 65536 || !mask || mask.length !== width * height) throw new TypeError("Invalid glyph raster");
    let left = width, right = 0, top = height, bottom = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const v = mask[y * width + x];
      if (v !== 0 && v !== 1) throw new TypeError("Glyph masks must be binary");
      if (v) { left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
    }
    if (right <= left || bottom <= top) throw new TypeError("Empty glyph raster");
    const w = right - left, h = bottom - top, size = 24;
    const pixels = new Uint8Array(size * size);
    let count = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = mask[(top + Math.min(h - 1, Math.floor((y + 0.5) * h / size))) * width +
        left + Math.min(w - 1, Math.floor((x + 0.5) * w / size))];
      pixels[y * size + x] = v;
      count += v;
    }
    if (!count) throw new TypeError("Glyph disappears during sampling");
    return { pixels, count, aspect: w / h };
  }

  // Capped chessboard distance to ink on the existing 24 x 24 grid.
  // Compute lazily so baseline matching keeps its original cost and behavior.
  function glyphInkDistance(descriptor) {
    if (descriptor.inkDistance) return descriptor.inkDistance;
    const size = 24, distance = new Uint8Array(size * size);
    for (let i = 0; i < distance.length; i++) distance[i] = descriptor.pixels[i] ? 0 : 4;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let v = distance[i];
      if (x > 0) v = Math.min(v, distance[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, distance[i - size] + 1);
        if (x > 0) v = Math.min(v, distance[i - size - 1] + 1);
        if (x + 1 < size) v = Math.min(v, distance[i - size + 1] + 1);
      }
      distance[i] = v;
    }
    for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) {
      const i = y * size + x;
      let v = distance[i];
      if (x + 1 < size) v = Math.min(v, distance[i + 1] + 1);
      if (y + 1 < size) {
        v = Math.min(v, distance[i + size] + 1);
        if (x > 0) v = Math.min(v, distance[i + size - 1] + 1);
        if (x + 1 < size) v = Math.min(v, distance[i + size + 1] + 1);
      }
      distance[i] = v;
    }
    descriptor.inkDistance = distance;
    return distance;
  }

  // Morphology on the existing normalized grid. These are raster-dependent
  // measurements, not semantic character classes or a skeleton of the glyph.
  function glyphMorphology(descriptor) {
    if (descriptor.morphology) return descriptor.morphology;
    const pixels=descriptor.pixels, size=24;
    function regions(ink, diagonal, minimum) {
      const seen=new Uint8Array(pixels.length);
      let count=0, area=0;
      for(let i=0;i<pixels.length;i++){
        if(seen[i]||pixels[i]!==ink)continue;
        const queue=[i];seen[i]=1;let border=false;
        for(let k=0;k<queue.length;k++){
          const p=queue[k],x=p%size,y=Math.floor(p/size);
          if(x===0||y===0||x===size-1||y===size-1)border=true;
          for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
            if(!dx&&!dy||(!diagonal&&dx&&dy))continue;
            const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=size||ny>=size)continue;
            const n=ny*size+nx;if(!seen[n]&&pixels[n]===ink){seen[n]=1;queue.push(n);}
          }
        }
        if(queue.length>=minimum&&(ink||!border)){count++;area+=queue.length;}
      }
      return {count,area};
    }
    const holes=regions(0,false,4),components=regions(1,true,3),runs=new Array(8).fill(0);
    let interior=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=y*size+x;if(!pixels[i])continue;
      if(x===0||!pixels[i-1])runs[Math.floor(y/6)]+=1/6;
      if(y===0||!pixels[i-size])runs[4+Math.floor(x/6)]+=1/6;
      if(x>0&&x<size-1&&y>0&&y<size-1&&pixels[i-1]&&pixels[i+1]&&pixels[i-size]&&pixels[i+size])interior++;
    }
    return descriptor.morphology={aspect:descriptor.aspect,inkDensity:descriptor.count/576,
      holeCount:holes.count,holeFraction:holes.area/576,componentCount:components.count,
      interiorFraction:interior/descriptor.count,runProfile:runs};
  }

  function morphologySimilarity(query, reference) {
    const q=glyphMorphology(query),r=glyphMorphology(reference);
    return {density:Math.min(q.inkDensity,r.inkDensity)/Math.max(q.inkDensity,r.inkDensity),
      holes:1-Math.min(1,Math.abs(q.holeCount-r.holeCount)/2),
      holeArea:1-Math.min(1,Math.abs(q.holeFraction-r.holeFraction)*3),
      components:1-Math.min(1,Math.abs(q.componentCount-r.componentCount)/3),
      interior:1-Math.abs(q.interiorFraction-r.interiorFraction),
      runs:1-Math.min(1,q.runProfile.reduce((n,v,i)=>n+Math.abs(v-r.runProfile[i]),0)/24)};
  }

  function describeGlyphMorphology(reference, options={}) {
    const descriptor=glyphDescriptor(reference),features=glyphMorphology(descriptor);
    return {...features,runProfile:features.runProfile.slice(),
      method:"normalized-24x24-morphology-v1",uncertain:true};
  }

  // A full-height wide region may be several letters. A wide thin mark may
  // be legitimate punctuation. Do not reject either automatically.
  function inspectGlyphExtent(bounds,capHeight) {
    if(!bounds||![bounds.x0,bounds.x1,bounds.y0,bounds.y1,capHeight].every(Number.isFinite)||
      bounds.x1<=bounds.x0||bounds.y1<=bounds.y0||capHeight<=0)throw new TypeError("Invalid glyph extent");
    const widthRatio=(bounds.x1-bounds.x0)/capHeight,heightRatio=(bounds.y1-bounds.y0)/capHeight;
    return {widthRatio,heightRatio,suspectedGroup:widthRatio>=1.8&&heightRatio>=0.65,
      reviewWidth:widthRatio>=1.35&&heightRatio>=0.65,uncertain:true};
  }

  function glyphShapeScores(query, reference, strategy) {
    const morphological = strategy === "morphology-soft";
    const tolerant = strategy === "tolerant-shape" || morphological;
    const qd = tolerant ? glyphInkDistance(query) : null;
    const rd = tolerant ? glyphInkDistance(reference) : null;
    let overlap = 0, qToR = 0, rToQ = 0;
    for (let i = 0; i < query.pixels.length; i++) {
      const q = query.pixels[i], r = reference.pixels[i];
      overlap += q & r;
      if (tolerant) { qToR += q * rd[i]; rToQ += r * qd[i]; }
    }
    const dice = 2 * overlap / (query.count + reference.count);
    const aspectSimilarity = Math.min(query.aspect, reference.aspect) / Math.max(query.aspect, reference.aspect);
    const baselineScore = dice * aspectSimilarity;
    const inkSimilarity = tolerant ? 1 - (qToR / query.count + rToQ / reference.count) / 8 : null;
    const score = strategy === "soft-aspect" ? dice * Math.pow(aspectSimilarity, 0.25)
      : tolerant ? (0.25 * dice + 0.75 * inkSimilarity) * Math.pow(aspectSimilarity, 0.2) : baselineScore;
    if(morphological){
      const morphology=morphologySimilarity(query,reference);
      const m=morphology;
      const adjusted=score*Math.pow(aspectSimilarity,0.35)*(0.65+0.08*m.density+0.08*m.holes+0.05*m.holeArea+0.04*m.components+0.05*m.interior+0.05*m.runs);
      return {score:adjusted,dice,aspectSimilarity,baselineScore,inkSimilarity,morphology,unadjustedScore:score};
    }
    return { score, dice, aspectSimilarity, baselineScore, inkSimilarity };
  }

  // Correct slant on the original binary raster before resampling.
  // Signed, integer row shifts preserve all ink; do not mutate the source.
  const SHEAR_SLOPES = [0, -0.1, 0.1, -0.2, 0.2];
  const SHEAR_PENALTY = 0.025;

  function glyphShearQueries(reference, original) {
    const { width, height, mask } = reference;
    let left = width, right = 0, top = height, bottom = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
    const w = right - left, h = bottom - top;
    const queries = [{ slope: 0, descriptor: original }], skipped = [];
    for (const slope of SHEAR_SLOPES.slice(1)) {
      const extent = Math.round((h - 1) * Math.abs(slope));
      if (!extent || (w + extent) * h > 65536) { skipped.push(slope); continue; }
      const newWidth = w + extent;
      const corrected = new Uint8Array(newWidth * h);
      for (let y = 0; y < h; y++) {
        const shift = Math.sign(slope) * Math.round((h - 1 - y) * Math.abs(slope)) + (slope < 0 ? extent : 0);
        for (let x = 0; x < w; x++) corrected[y * newWidth + x + shift] = mask[(top + y) * width + left + x];
      }
      try {
        queries.push({ slope, descriptor: glyphDescriptor({ width: newWidth, height: h, mask: corrected }) });
      } catch (error) {
        if (!(error instanceof TypeError) || error.message !== "Glyph disappears during sampling") throw error;
        skipped.push(slope);
      }
    }
    return { queries, skipped };
  }

  // Packs are supplied by the caller, not downloaded by the engine. A pack can
  // contain native or empirical masks; identical visual forms retain distinct
  // Unicode labels. No proprietary font/texture data is included here.
  function createGlyphLibrary(packs = []) {
    if (!Array.isArray(packs)) throw new TypeError("Invalid glyph packs");
    const ids = new Set(), entries = [];
    for (const pack of packs) {
      if (typeof pack?.id !== "string" || !pack.id.trim() || ids.has(pack.id) || !Array.isArray(pack.references))
        throw new TypeError("Invalid or duplicate glyph pack");
      ids.add(pack.id);
      for (const ref of pack.references) {
        if (entries.length >= 10000) throw new RangeError("Too many glyph references");
        if (typeof ref?.text !== "string" || !ref.text || typeof ref.font !== "string" || !ref.font.trim() ||
            typeof ref.sourceHash !== "string" || !ref.sourceHash.trim()) throw new TypeError("Missing glyph provenance");
        entries.push({ text: ref.text, font: ref.font, sourceHash: ref.sourceHash, pack: pack.id, descriptor: glyphDescriptor(ref) });
      }
    }
    const matchCache = new Map();
    let matchCacheHits = 0, matchCacheMisses = 0;
    function packedMaskKey(mask) {
      const bytes = new Array(Math.ceil(mask.length / 8));
      for (let i = 0; i < mask.length; i += 8) {
        let value = 0;
        for (let bit = 0; bit < 8 && i + bit < mask.length; bit++) value |= mask[i + bit] << bit;
        bytes[i >> 3] = value;
      }
      return String.fromCharCode(...bytes);
    }
    function cloneMatchValue(value) {
      if (Array.isArray(value)) return value.map(cloneMatchValue);
      if (value && typeof value === "object") {
        const copy = {};
        for (const [key, nested] of Object.entries(value)) copy[key] = cloneMatchValue(nested);
        return copy;
      }
      return value;
    }
    function matchCacheKey(query, reference, strategy, minScore, minMargin, options) {
      const excluded = options.excludeSourceHash ? [typeof options.excludeSourceHash, String(options.excludeSourceHash)] : null;
      const shearGeometry = strategy === "shear-tolerant" ? [reference.width, reference.height, packedMaskKey(reference.mask)] : null;
      return JSON.stringify([strategy, minScore, minMargin, excluded, options.morphologyDiagnostics === true,
        query.aspect, packedMaskKey(query.pixels), shearGeometry]);
    }
    function match(reference, options = {}) {
      const query = glyphDescriptor(reference);
      const strategy = options.strategy ?? "baseline";
      if (!["baseline", "soft-aspect", "tolerant-shape", "shear-tolerant", "morphology-soft"].includes(strategy)) throw new RangeError("Unknown glyph strategy");
      const minScore = options.minScore ?? 0.90, minMargin = options.minMargin ?? 0.04;
      if (![minScore, minMargin].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw new RangeError("Invalid experimental threshold");
      const cacheKey = matchCacheKey(query, reference, strategy, minScore, minMargin, options);
      if (matchCache.has(cacheKey)) {
        const cached = matchCache.get(cacheKey);
        matchCache.delete(cacheKey); matchCache.set(cacheKey, cached);
        matchCacheHits++;
        return cloneMatchValue(cached);
      }
      matchCacheMisses++;
      const shear = strategy === "shear-tolerant" ? glyphShearQueries(reference, query) : null;
      const bestByText = new Map();
      const styleByText = strategy === "baseline" ? null : new Map();
      for (const entry of entries) {
        if (options.excludeSourceHash && entry.sourceHash === options.excludeSourceHash) continue;
        const d = entry.descriptor;
        const raw = glyphShapeScores(query, d, shear ? "tolerant-shape" : strategy);
        let scores = raw, correctionSlope = 0, score = raw.score;
        if (shear) for (const q of shear.queries.slice(1)) {
          const alternative = glyphShapeScores(q.descriptor, d, "tolerant-shape");
          const penalized = Math.max(0, alternative.score - SHEAR_PENALTY);
          if (penalized > score) { scores = alternative; score = penalized; correctionSlope = q.slope; }
        }
        const { dice, aspectSimilarity } = scores;
        const candidate = { text: entry.text, font: entry.font, pack: entry.pack, sourceHash: entry.sourceHash, score, dice, aspectSimilarity };
        if(strategy==="morphology-soft"||options.morphologyDiagnostics===true)
          Object.assign(candidate,{morphology:scores.morphology??morphologySimilarity(query,d),unadjustedScore:scores.unadjustedScore??score});
        if (shear) Object.assign(candidate, { correctionSlope, uncorrectedScore: raw.score, correctedScore: scores.score });
        if (styleByText) {
          candidate.baselineScore = scores.baselineScore;
          candidate.inkSimilarity = scores.inkSimilarity;
          let fonts = styleByText.get(entry.text);
          if (!fonts) { fonts = new Map(); styleByText.set(entry.text, fonts); }
          const prior = fonts.get(entry.font);
          if (!prior || raw.baselineScore > prior.baselineScore) fonts.set(entry.font, {
            font: entry.font, pack: entry.pack, baselineScore: raw.baselineScore,
            aspect: d.aspect, inkDensity: d.count / d.pixels.length
          });
        }
        const previous = bestByText.get(entry.text);
        if (!previous || score > previous.score) bestByText.set(entry.text, candidate);
      }
      const ranked = [...bestByText.values()].sort((a, b) => b.score - a.score);
      const best = ranked[0], second = ranked[1];
      const margin = second && best ? best.score - second.score : null;
      const reason = !best ? "no-reference" : best.score < minScore ? "low-score" :
        second && (margin === 0 || margin < minMargin) ? "ambiguous-shape" : "proposal-only";
      // Morphology-soft regressed on the supervised corpus. It is an
      // experimental ranking only; never promote its score to a proposal.
      const result = { text: reason === "proposal-only" && strategy!=="morphology-soft" ? best.text : null, uncertain: true,
        reason:strategy==="morphology-soft"?"morphology-experimental-ranking":reason, margin,
        ...(strategy==="morphology-soft"||options.morphologyDiagnostics===true?{morphology:describeGlyphMorphology(reference)}:{}),
        candidates: ranked.slice(0, 5),
        ...(styleByText ? { typography: {
          // Conditional on the leading character, not a confirmed font or italic classification.
          character: best?.text ?? null, uncertain: true, aspect: query.aspect,
          inkDensity: query.count / query.pixels.length,
          ...(shear ? { slantEvidence: {
            uncertain: true, correctionSlope: best?.correctionSlope ?? null,
            correctionDegrees: best ? Math.atan(best.correctionSlope) * 180 / Math.PI : null,
            gain: best ? best.score - best.uncorrectedScore : null,
            // A preferred correction is not a confirmed italic classification.
            classification: "undetermined"
          } } : {}),
          fontCandidates: best ? [...styleByText.get(best.text).values()].sort((a, b) => b.baselineScore - a.baselineScore).slice(0, 5) : []
        } } : {}),
        diagnostics: { minScore, minMargin, candidateCount: ranked.length, experimental: true,
          ...(styleByText ? { strategy, thresholdsCalibrated: false } : {}),
          ...(shear ? { shearSlopes: shear.queries.map(q => q.slope), skippedShearSlopes: shear.skipped, shearPenalty: SHEAR_PENALTY } : {}) } };
      if (matchCache.size >= 128) matchCache.delete(matchCache.keys().next().value);
      matchCache.set(cacheKey, cloneMatchValue(result));
      return result;
    }
    function matchCacheStats() { return { hits: matchCacheHits, misses: matchCacheMisses, entries: matchCache.size, limit: 128 }; }
    function clearMatchCache() { matchCache.clear(); matchCacheHits = 0; matchCacheMisses = 0; }
    return { packCount: ids.size, referenceCount: entries.length, match, matchCacheStats, clearMatchCache };
  }

  // Experimental projection segmentation. Disconnected marks on the same
  // columns stay with their base glyph; touching glyphs are NOT forcibly split.
  // Rectangles and original RGB samples always use crop-local coordinates.
  function analyzeGlyphCandidates(imageData, library, options = {}) {
    if (!library || typeof library.match !== "function") throw new TypeError("Expected glyph library");
    const prepared = prepareIdentityMask(imageData, options);
    const { width, height, mask, runs } = prepared;
    const maxRuns = options.maxRuns ?? 96;
    if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > 256) throw new RangeError("Invalid run limit");
    if (runs.length > maxRuns) return { glyphs: [], uncertain: true, diagnostics: { ...prepared.diagnostics, runCount: runs.length, warnings: [...prepared.diagnostics.warnings, "too-many-runs"] } };
    const glyphs = [];
    for (const run of runs) {
      let top = height, bottom = 0, count = 0;
      for (let y = 0; y < height; y++) for (let x = run.x0; x < run.x1; x++) {
        if (mask[y * width + x]) { top = Math.min(top, y); bottom = Math.max(bottom, y + 1); count++; }
      }
      const w = run.x1 - run.x0, h = bottom - top;
      const bounds = { x0: run.x0, x1: run.x1, y0: top, y1: bottom };
      const warnings = [];
      if (run.x0 === 0 || run.x1 === width || top === 0 || bottom === height) warnings.push("touches-crop-edge");
      if (w / h > 1.4) warnings.push("wide-run-possible-joined-glyphs");
      if (count < 3) warnings.push("tiny-run");
      if (w * h > 65536) warnings.push("oversize-run");
      if (warnings.includes("oversize-run")) {
        glyphs.push({ bounds, foregroundPixels: count, color: null, match: null, warnings });
        continue;
      }
      const local = new Uint8Array(w * h);
      const colors = new Map();
      for (let y = top; y < bottom; y++) for (let x = run.x0; x < run.x1; x++) {
        const p = y * width + x;
        if (!mask[p]) continue;
        local[(y - top) * w + x - run.x0] = 1;
        const i = p * 4, rgb = [imageData.data[i], imageData.data[i+1], imageData.data[i+2]];
        const key = rgb.map(v => v >> 4).join(",");
        const bin = colors.get(key) || { sum: [0, 0, 0], n: 0 };
        bin.n++;
        for (let c = 0; c < 3; c++) bin.sum[c] += rgb[c];
        colors.set(key, bin);
      }
      const ranked = [...colors.values()].sort((a,b) => b.n - a.n);
      const best = ranked[0];
      const color = best ? hexColor(...best.sum.map(v => v / best.n)) : null;
      const colorSupport = best ? best.n / count : 0;
      if (colorSupport < 0.6) warnings.push("mixed-or-antialiased-color");
      let match = null;
      if (!warnings.includes("tiny-run")) {
        try {
          match = library.match({ width: w, height: h, mask: local }, options);
        } catch (error) {
          if (!(error instanceof TypeError) || error.message !== "Glyph disappears during sampling") throw error;
          warnings.push("glyph-disappears-during-sampling");
        }
      }
      glyphs.push({ bounds, foregroundPixels: count, color, colorSupport, match, warnings });
    }
    return { glyphs, uncertain: true, diagnostics: { ...prepared.diagnostics, runCount: runs.length,
      segmentation: "column-projection-v1", experimental: true,
      warnings: [...prepared.diagnostics.warnings, "segmentation-not-confirmed"] } };
  }

  // A separate laboratory experiment: compare complete, pixel-preserving
  // partitions of each projection run. No OCR result is changed.
  function compareGlyphSegmentations(imageData, library, options = {}) {
    if (!library || typeof library.match !== "function") throw new TypeError("Expected glyph library");
    const prepared = prepareIdentityMask(imageData, options);
    const { width, height, mask, runs } = prepared;
    const maxMatchCalls = options.maxMatchCalls ?? 48;
    const maxCuts = options.maxCuts ?? 4;
    const maxRuns = options.maxRuns ?? 96;
    if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > 256) throw new RangeError("Invalid run limit");
    if (!Number.isInteger(maxMatchCalls) || maxMatchCalls < 1 || maxMatchCalls > 128 ||
        !Number.isInteger(maxCuts) || maxCuts < 0 || maxCuts > 8) throw new RangeError("Invalid segmentation budget");
    const strategy = options.strategy ?? "tolerant-shape";
    const warnings = [...prepared.diagnostics.warnings, "experimental-partitions-not-confirmed"];
    const results = [];
    if (runs.length > maxRuns) return {runs:results,uncertain:true,diagnostics:{...prepared.diagnostics,
      method:"component-cut-comparison-v1",strategy,matchCalls:0,maxMatchCalls,maxCuts,maxRuns,runCount:runs.length,
      experimental:true,warnings:[...warnings,"too-many-runs"]}};
    let matchCalls = 0, exhausted = false;
    const visited = new Uint8Array(mask.length);
    function boundsOf(pixels) {
      let x0 = width, x1 = 0, y0 = height, y1 = 0;
      for (const p of pixels) {
        const x = p % width, y = Math.floor(p / width);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
      }
      return { x0, x1, y0, y1 };
    }
    function evaluateGroup(pixels) {
      const bounds = boundsOf(pixels);
      const w = bounds.x1 - bounds.x0, h = bounds.y1 - bounds.y0;
      let match = null;
      const bins = new Map(), notes = [];
      for (const p of pixels) {
        const i = p * 4, rgb = [imageData.data[i], imageData.data[i+1], imageData.data[i+2]];
        const key = rgb.map(v => v >> 4).join(",");
        const bin = bins.get(key) || { sum: [0,0,0], n: 0 };
        bin.n++;
        for (let c=0;c<3;c++) bin.sum[c] += rgb[c];
        bins.set(key, bin);
      }
      const best = [...bins.values()].sort((a,b) => b.n-a.n)[0];
      if (w*h > 65536) notes.push("oversize-group");
      else if (matchCalls >= maxMatchCalls) { exhausted = true; notes.push("match-budget-exhausted"); }
      else {
        const local = new Uint8Array(w*h);
        for (const p of pixels) local[(Math.floor(p/width)-bounds.y0)*w+p%width-bounds.x0] = 1;
        matchCalls++;
        try { match = library.match({width:w,height:h,mask:local},{...options,strategy}); }
        catch (error) {
          if (!(error instanceof TypeError) || error.message !== "Glyph disappears during sampling") throw error;
          notes.push("glyph-disappears-during-sampling");
        }
      }
      return { bounds, foregroundPixels:pixels.length, color:hexColor(...best.sum.map(v=>v/best.n)),
        colorSupport:best.n/pixels.length, match, warnings:notes };
    }
    function evaluatePartition(method, groups, penalty, detail) {
      // The alternatives must assign every foreground pixel exactly once.
      const assigned = new Set();
      let count = 0;
      for (const group of groups) for (const p of group) { assigned.add(p); count++; }
      if (assigned.size !== count) throw new Error("Overlapping partition ownership");
      const glyphs = groups.map(evaluateGroup).sort((a,b)=>a.bounds.x0-b.bounds.x0 || a.bounds.y0-b.bounds.y0);
      const scores = glyphs.map(g => g.match?.candidates?.[0]?.score);
      const score = scores.every(Number.isFinite) ? scores.reduce((s,v)=>s+v,0)/scores.length-penalty : null;
      return { method, glyphs, foregroundPixels:count, score, penalty, ...detail };
    }
    // Establish the unsplit option for each run before spending the budget on splits.
    const allRuns = [];
    for (const run of runs) {
      const pixels = [];
      for (let y=0;y<height;y++) for(let x=run.x0;x<run.x1;x++) if(mask[y*width+x]) pixels.push(y*width+x);
      const base = evaluatePartition("unsplit",[pixels],0,{});
      const result = { bounds:boundsOf(pixels), foregroundPixels:pixels.length, alternatives:[base], preferredMethod:null, uncertain:true, warnings:[] };
      allRuns.push({run,pixels,result});
      results.push(result);
    }
    for (const {run,pixels,result} of allRuns) {
      if (matchCalls >= maxMatchCalls) { exhausted = true; result.warnings.push("match-budget-exhausted"); continue; }
      const {x0,x1,y0,y1} = result.bounds, h = y1-y0;
      if (pixels.length < 6 || x1-x0 < 2) continue;
      const components = [];
      // 8-connected components: overlapping x-ranges need not mean touching ink.
      for (const p of pixels) {
        if (visited[p]) continue;
        const queue=[p]; visited[p]=1;
        for (let k=0;k<queue.length;k++) {
          const q=queue[k], x=q%width, y=Math.floor(q/width);
          for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
            const nx=x+dx,ny=y+dy;
            if ((!dx&&!dy)||nx<x0||nx>=x1||ny<y0||ny>=y1) continue;
            const n=ny*width+nx;
            if(mask[n]&&!visited[n]) { visited[n]=1;queue.push(n); }
          }
        }
        components.push({pixels:queue,bounds:boundsOf(queue)});
      }
      result.componentCount=components.length;
      // Keep short disconnected marks attached only to a plausible tall base.
      // No forced attachment when two bases are equally plausible.
      const bases=components.filter(c=>c.bounds.y1-c.bounds.y0>=Math.max(3, h*0.5));
      if(bases.length>=2 && bases.length<=6) {
        const groups=bases.map(c=>c.pixels.slice());
        let ambiguous=false;
        for(const c of components) {
          if(bases.includes(c)) continue;
          const b=c.bounds;
          const choices=bases.map((base,index)=>{
            const a=base.bounds;
            const overlap=Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0);
            const gap=Math.max(0,a.y0-b.y1,b.y0-a.y1);
            return {index,overlap,gap,rank:overlap*2-gap};
          }).filter(v=>v.overlap>0&&v.gap<=h*0.5).sort((a,b)=>b.rank-a.rank);
          if(!choices.length || (choices[1]&&choices[0].rank-choices[1].rank<1)) { ambiguous=true;break; }
          for(const p of c.pixels) groups[choices[0].index].push(p);
        }
        if(ambiguous) result.warnings.push("ambiguous-component-attachment");
        else if(matchCalls+groups.length<=maxMatchCalls) {
          result.alternatives.push(evaluatePartition("components",groups,0.025*(groups.length-1),{}));
        } else {exhausted=true;result.warnings.push("match-budget-exhausted");}
      }
      // Evaluate a few low-crossing vertical boundaries, not all O(width²)
      // intervals. Count actual ink connections across the proposed boundary.
      const cuts=[];
      for(let x=x0+1;x<x1;x++) {
        let crossing=0, leftInk=0,rightInk=0;
        for(let y=y0;y<y1;y++) {
          if(mask[y*width+x-1]) {
            leftInk++;
            for(let dy=-1;dy<=1;dy++) if(y+dy>=y0&&y+dy<y1&&mask[(y+dy)*width+x]) crossing++;
          }
          if(mask[y*width+x]) rightInk++;
        }
        cuts.push({x,crossing,adjacentInk:leftInk+rightInk});
      }
      cuts.sort((a,b)=>a.crossing-b.crossing||a.adjacentInk-b.adjacentInk||Math.abs(a.x-(x0+x1)/2)-Math.abs(b.x-(x0+x1)/2)||a.x-b.x);
      let attempted=0;
      for(const cut of cuts) {
        if(attempted>=maxCuts) break;
        // Don't cut through a dense stem. This is a conservative heuristic.
        if(cut.crossing>Math.max(3,h*0.45)) continue;
        const left=[],right=[];
        for(const p of pixels) (p%width<cut.x?left:right).push(p);
        if(left.length<3||right.length<3) continue;
        if(matchCalls+2>maxMatchCalls) {exhausted=true;result.warnings.push("match-budget-exhausted");break;}
        attempted++;
        result.alternatives.push(evaluatePartition("vertical-cut",[left,right],0.035+0.02*cut.crossing/h,{cutX:cut.x,crossing:cut.crossing}));
      }
      if(result.alternatives.some(a=>a.foregroundPixels!==pixels.length)) throw new Error("Incomplete partition");
      const ranked=result.alternatives.filter(a=>Number.isFinite(a.score)).slice().sort((a,b)=>b.score-a.score);
      // A score preference is only meaningful with a complete comparison.
      if(ranked.length===result.alternatives.length && ranked.length>=2 && ranked[0].score-ranked[1].score>=0.05 &&
         !result.warnings.includes("match-budget-exhausted") && ranked[0].glyphs.every(g=>g.match?.text!=null)) {
        result.preferredMethod=ranked[0].method;
        result.preferredCutX=ranked[0].cutX??null;
      }
    }
    if(exhausted) warnings.push("match-budget-exhausted");
    return {runs:results,uncertain:true,diagnostics:{...prepared.diagnostics,method:"component-cut-comparison-v1",
      strategy,matchCalls,maxMatchCalls,maxCuts,maxRuns,runCount:runs.length,experimental:true,warnings}};
  }


  // Line-level slant comparison. A row translation is bijective: every ink
  // pixel keeps its source index and RGB. Never rethreshold a transformed image.
  function compareLineShears(imageData, library, options = {}) {
    if (!library || typeof library.match !== "function") throw new TypeError("Expected glyph library");
    const prepared = prepareIdentityMask(imageData, options);
    const {width,height,mask} = prepared;
    const maxMatchCalls=options.maxMatchCalls??96, maxRuns=options.maxRuns??96;
    if(!Number.isInteger(maxMatchCalls)||maxMatchCalls<1||maxMatchCalls>256||
       !Number.isInteger(maxRuns)||maxRuns<1||maxRuns>256)throw new RangeError("Invalid line shear budget");
    const strategy=options.strategy??"tolerant-shape";
    const extended=options.targetedExtraSlopes===true;
    const slopes=extended?[0,-0.25,-0.3]:[0,-0.1,0.1,-0.2,0.2], penalty=0.015, minGain=0.025, minSeparation=0.01;
    const ink=[];
    for(let p=0;p<mask.length;p++)if(mask[p])ink.push(p);
    let matchCalls=0, incomplete=false;
    const alternatives=[];
    const warnings=[...prepared.diagnostics.warnings,"line-shear-experimental"];
    const refinePhases=options.refinePhases===true;
    const phaseGrid=[0.2,0.4,0.6,0.8], minPhaseGain=0.001;
    function offsetsFor(slope,phase){
      const raw=Array.from({length:height},(_,y)=>Math.sign(slope)*Math.round((height-1-y)*Math.abs(slope)+phase));
      const min=Math.min(...raw);
      return raw.map(v=>v-min);
    }
    function evaluate(slope,phase=0){
      const rowOffsets=offsetsFor(slope,phase);
      const correctedWidth=width+Math.max(...rowOffsets);
      if(!ink.length)return {slope,phase,correctedWidth,rowOffsets,glyphs:[],score:null,foregroundPixels:0,complete:true};
      if(correctedWidth*height>1000000){incomplete=true;return {slope,phase,complete:false,reason:"oversize-shear"};}
      const columns=new Uint32Array(correctedWidth);
      for(const p of ink){const y=Math.floor(p/width);columns[p%width+rowOffsets[y]]++;}
      const runs=[];let start=-1;
      for(let x=0;x<=correctedWidth;x++){
        if(x<correctedWidth&&columns[x]){if(start<0)start=x;}
        else if(start>=0){runs.push({x0:start,x1:x});start=-1;}
      }
      if(runs.length>maxRuns||matchCalls+runs.length>maxMatchCalls){
        incomplete=true;return {slope,phase,correctedWidth,rowOffsets,runCount:runs.length,complete:false,reason:runs.length>maxRuns?"too-many-runs":"match-budget-exhausted"};
      }
      const columnOwner=new Int32Array(correctedWidth).fill(-1);
      const groups=runs.map((r,i)=>{for(let x=r.x0;x<r.x1;x++)columnOwner[x]=i;return [];});
      for(const p of ink){const y=Math.floor(p/width);groups[columnOwner[p%width+rowOffsets[y]]].push(p);}
      const glyphs=[];
      for(let i=0;i<groups.length;i++){
        const pixels=groups[i],run=runs[i];
        let top=height,bottom=0,left=width,right=0;
        const bins=new Map();
        for(const p of pixels){
          const x=p%width,y=Math.floor(p/width);
          top=Math.min(top,y);bottom=Math.max(bottom,y+1);left=Math.min(left,x);right=Math.max(right,x+1);
          const rgb=[imageData.data[p*4],imageData.data[p*4+1],imageData.data[p*4+2]];
          const key=rgb.map(v=>v>>4).join(","),bin=bins.get(key)||{sum:[0,0,0],n:0};
          bin.n++;for(let c=0;c<3;c++)bin.sum[c]+=rgb[c];bins.set(key,bin);
        }
        const w=run.x1-run.x0,h=bottom-top;
        const bounds={x0:left,x1:right,y0:top,y1:bottom},correctedBounds={...run,y0:top,y1:bottom};
        const best=[...bins.values()].sort((a,b)=>b.n-a.n)[0];
        let match=null,notes=[];
        if(w*h>65536)notes.push("oversize-group");
        else{
          const local=new Uint8Array(w*h);
          for(const p of pixels){const y=Math.floor(p/width);local[(y-top)*w+p%width+rowOffsets[y]-run.x0]=1;}
          matchCalls++;
          try{match=library.match({width:w,height:h,mask:local},{...options,strategy});}
          catch(error){if(!(error instanceof TypeError)||error.message!=="Glyph disappears during sampling")throw error;notes.push("glyph-disappears-during-sampling");}
        }
        glyphs.push({bounds,correctedBounds,foregroundPixels:pixels.length,color:hexColor(...best.sum.map(v=>v/best.n)),
          colorSupport:best.n/pixels.length,match,warnings:notes});
      }
      const total=glyphs.reduce((n,g)=>n+g.foregroundPixels,0);
      if(total!==ink.length)throw new Error("Line shear lost foreground pixels");
      // Pixel-weighted evidence prevents many tiny fragments from dominating.
      // No OCR text, truth label, expected length or known alliance is used.
      const scored=glyphs.every(g=>Number.isFinite(g.match?.candidates?.[0]?.score));
      const score=scored?glyphs.reduce((n,g)=>n+g.foregroundPixels*g.match.candidates[0].score,0)/total-(slope?penalty:0):null;
      return {slope,phase,correctedWidth,rowOffsets,glyphs,score,foregroundPixels:total,complete:scored};
    }
    for(const slope of slopes)alternatives.push(evaluate(slope,extended?(slope===-0.25?0.25:slope===-0.3?0.5:0):0));
    const baseline=alternatives[0], ranked=alternatives.filter(a=>a.complete&&Number.isFinite(a.score)).slice().sort((a,b)=>b.score-a.score);
    const best=ranked[0],runner=ranked[1];
    const complete=!incomplete&&alternatives.every(a=>a.complete);
    const prefer=complete&&baseline.complete&&Number.isFinite(baseline.score)&&best&&best.slope!==0&&
      best.score-baseline.score>=minGain&&runner&&best.score-runner.score>=minSeparation;
    let selected=prefer?best:baseline;
    const phaseAlternatives=[];
    // Refine only a slope already selected by the original comparison.
    // Distinct row shifts, not arbitrary subpixel interpolation.
    if(refinePhases&&prefer){
      const seen=new Set([selected.rowOffsets.join(",")]);
      for(const phase of phaseGrid){
        const key=offsetsFor(selected.slope,phase).join(",");
        if(seen.has(key))continue;
        seen.add(key);
        phaseAlternatives.push(evaluate(selected.slope,phase));
      }
      const phaseComplete=phaseAlternatives.every(a=>a.complete);
      if(phaseComplete){
        const refined=phaseAlternatives.slice().sort((a,b)=>b.score-a.score)[0];
        if(refined&&refined.score-selected.score>=minPhaseGain)selected=refined;
      }else warnings.push("incomplete-phase-comparison");
    }
    if(!complete)warnings.push("incomplete-line-comparison");
    if(best&&best.slope!==0&&!prefer)warnings.push("slant-not-resolved");
    return {glyphs:selected.glyphs??[],alternatives,preferredSlope:prefer?best.slope:null,selectedSlope:selected.slope,
      ...(refinePhases?{selectedPhase:selected.phase,phaseAlternatives}:{}),
      uncertain:true,diagnostics:{...prepared.diagnostics,method:refinePhases?"line-shear-phase-v2":"line-shear-projection-v1",strategy,matchCalls,maxMatchCalls,maxRuns,
        slopes,penalty,minGain,minSeparation,complete,experimental:true,warnings,
        ...(refinePhases?{phaseGrid,minPhaseGain,phaseComplete:phaseAlternatives.every(a=>a.complete)}:{})}};
  }


  // Visual layout evidence, not a Unicode classifier. Anchors must be supplied
  // by a separate line-layout estimator or supervised calibration.
  function describeGlyphLayout(bounds, anchors) {
    const {y0,y1}=bounds||{}, {baseline,capHeight}=anchors||{};
    if (![y0,y1,baseline,capHeight].every(Number.isFinite)||y1<=y0||capHeight<=0)
      throw new TypeError("Invalid glyph layout anchors");
    const relativeHeight=(y1-y0)/capHeight;
    const baselineLift=(baseline-y1)/capHeight;
    const raised=relativeHeight<=0.8&&baselineLift>=0.25;
    return {relativeHeight,baselineLift,appearance:raised?"raised-small":"undetermined",
      uncertain:true,unicodeConfirmed:false};
  }

  // Preserve the evidence of each specialist rather than treating a restricted
  // alphabet's high score or margin as a globally calibrated decision.
  function compareGlyphCollections(reference, collections, options={}) {
    if(!Array.isArray(collections)||!collections.length||collections.length>8)
      throw new TypeError("Invalid glyph collections");
    const ids=new Set();
    const results=collections.map(c=>{
      if(typeof c?.id!=="string"||!c.id.trim()||ids.has(c.id)||typeof c.library?.match!=="function")
        throw new TypeError("Invalid or duplicate glyph collection");
      ids.add(c.id);
      const result=c.library.match(reference,options);
      return {id:c.id,referenceCount:c.library.referenceCount,result};
    });
    const layout=options.layout?describeGlyphLayout(options.layout.bounds,options.layout.anchors):null;
    return {text:null,uncertain:true,reason:"collection-evidence-only",layout,collections:results};
  }


  // A deliberately limited Latin/Greek/Cyrillic-style base + marks diagnostic.
  // Never normalize the stored candidate or equate compatibility characters.
  function describeCompositeSequence(value) {
    if(typeof value!=="string"||!value||Array.from(value).length>16)
      throw new TypeError("Invalid composite sequence");
    const scalars=Array.from(value), nfd=value.normalize("NFD"), parts=Array.from(nfd);
    const base=parts[0], marks=parts.slice(1);
    const supported=/^\p{L}$/u.test(base)&&marks.every(c=>/^\p{M}$/u.test(c));
    return {text:value,codepoints:scalars.map(c=>"U+"+c.codePointAt(0).toString(16).toUpperCase().padStart(4,"0")),
      canonicalKey:value.normalize("NFC"),decomposed:nfd,base:supported?base:null,
      marks:supported?marks:[],supported,composite:supported&&marks.length>0,uncertain:true};
  }

  // Group only the visible evidence, never turn canonical equivalence into
  // a claim about the exact original encoding. No automatic decision.
  function compareCompositeGlyph(reference, collections, options={}) {
    const evidence=compareGlyphCollections(reference,collections,options);
    const groups=new Map();
    for(const c of evidence.collections)for(const candidate of c.result.candidates){
      const sequence=describeCompositeSequence(candidate.text);
      let group=groups.get(sequence.canonicalKey);
      if(!group){group={canonicalKey:sequence.canonicalKey,variants:[],observedEncodings:[],bestScore:0};groups.set(sequence.canonicalKey,group);}
      group.bestScore=Math.max(group.bestScore,candidate.score);
      if(!group.observedEncodings.includes(candidate.text))group.observedEncodings.push(candidate.text);
      group.variants.push({collection:c.id,...candidate,sequence});
    }
    return {...evidence,reason:"composite-evidence-only",canonicalGroups:[...groups.values()].sort((a,b)=>b.bestScore-a.bestScore),
      exactEncodingConfirmed:false};
  }

  // Input is an already isolated/redressed binary line mask. Coordinates refer
  // to that mask. No pixel is removed; attachment is a hypothesis, not a split.
  function proposeMarkAttachments(raster, anchors, options={}) {
    const {width,height,mask}=raster||{}, {capHeight,baseline}=anchors||{};
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>1400*520||
       !mask||mask.length!==width*height||!Number.isFinite(capHeight)||capHeight<=0||!Number.isFinite(baseline))
      throw new TypeError("Invalid composite raster or anchors");
    const maxComponents=options.maxComponents??128;
    if(!Number.isInteger(maxComponents)||maxComponents<1||maxComponents>256)throw new RangeError("Invalid component limit");
    const seen=new Uint8Array(mask.length),components=[];
    let foreground=0;
    for(const v of mask){if(v!==0&&v!==1)throw new TypeError("Expected binary mask");foreground+=v;}
    for(let p=0;p<mask.length;p++){
      if(!mask[p]||seen[p])continue;
      if(components.length>=maxComponents)return {components:[],attachments:[],foregroundPixels:foreground,uncertain:true,complete:false,reason:"component-budget"};
      const pixels=[p];seen[p]=1;
      let x0=width,x1=0,y0=height,y1=0;
      for(let k=0;k<pixels.length;k++){
        const q=pixels[k],x=q%width,y=Math.floor(q/width);
        x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const nx=x+dx,ny=y+dy;if((!dx&&!dy)||nx<0||nx>=width||ny<0||ny>=height)continue;
          const n=ny*width+nx;if(mask[n]&&!seen[n]){seen[n]=1;pixels.push(n);}
        }
      }
      components.push({id:components.length,bounds:{x0,x1,y0,y1},foregroundPixels:pixels.length,pixels});
    }
    const bases=components.filter(c=>c.bounds.y1-c.bounds.y0>=0.5*capHeight&&Math.abs(c.bounds.y1-baseline)<=0.45*capHeight);
    const attachments=[];
    for(const mark of components){
      const m=mark.bounds,mh=m.y1-m.y0,mw=m.x1-m.x0;
      if(bases.includes(mark)||mh>0.45*capHeight||mw>0.8*capHeight)continue;
      const candidates=[];
      for(const base of bases){
        const b=base.bounds, above=m.y1<=b.y0, below=m.y0>=b.y1;
        if(!above&&!below)continue;
        const gap=above?b.y0-m.y1:m.y0-b.y1;
        const horizontalGap=Math.max(0,b.x0-m.x1,m.x0-b.x1);
        const centerDistance=Math.abs((m.x0+m.x1-b.x0-b.x1)/2);
        if(gap>0.35*capHeight||horizontalGap>0.2*capHeight||centerDistance>0.65*capHeight)continue;
        const cost=(gap+horizontalGap*2+centerDistance*0.5)/capHeight;
        candidates.push({baseId:base.id,position:above?"above":"below",cost});
      }
      candidates.sort((a,b)=>a.cost-b.cost);
      const preferred=candidates.length&&(!candidates[1]||candidates[1].cost-candidates[0].cost>=0.12)?candidates[0].baseId:null;
      attachments.push({markId:mark.id,candidates,preferredBaseId:preferred,uncertain:true});
    }
    return {components,attachments,foregroundPixels:foreground,uncertain:true,complete:true,reason:"mark-attachment-hypotheses"};
  }


  // Directional ink runs in an isolated/redressed region. A run can be a
  // natural stroke, an overlay or a junction. Never erase or classify it.
  function inspectTraversingStrokes(raster, anchors, options={}) {
    const {width,height,mask}=raster||{}, {capHeight,baseline}=anchors||{};
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
       width>512||height>256||width*height>65536||!mask||mask.length!==width*height||
       !Number.isFinite(capHeight)||capHeight<3||capHeight>height*2||!Number.isFinite(baseline))
      throw new TypeError("Invalid traversing stroke raster or anchors");
    const maxCandidates=options.maxCandidates??16;
    if(!Number.isInteger(maxCandidates)||maxCandidates<1||maxCandidates>64)throw new RangeError("Invalid stroke candidate limit");
    let foreground=0;
    for(const v of mask){if(v!==0&&v!==1)throw new TypeError("Expected binary mask");foreground+=v;}
    const slopes=[0,-0.5,0.5,-1,1,-2,2];
    const radius=Math.max(2,Math.round(capHeight*0.16));
    const candidates=[];
    const at=(x,y)=>x>=0&&x<width&&y>=0&&y<height&&mask[y*width+x]===1;
    // The projected rows are traversed without allocating a sheared image.
    // Each slope visits each input pixel exactly once in the run scan.
    for(const slope of slopes){
      const offsets=Array.from({length:width},(_,x)=>Math.round(slope*x));
      const low=Math.min(0,offsets[width-1]),high=Math.max(0,offsets[width-1]);
      const minSpan=Math.max(4,Math.ceil(capHeight*(slope===0?0.48:0.36)/Math.sqrt(1+slope*slope)));
      for(let b=-high;b<height-low;b++){
        let start=-1;
        for(let x=0;x<=width;x++){
          if(x<width&&at(x,b+offsets[x])){if(start<0)start=x;continue;}
          if(start<0)continue;
          const end=x,span=end-start;const x0=start;start=-1;
          if(span<minSpan)continue;
          const midY=b+offsets[Math.floor((x0+end-1)/2)];
          // Only middle-body strokes are considered; top/bottom bars and
          // punctuation still need separate recognition.
          if(midY<baseline-capHeight*0.85||midY>baseline-capHeight*0.15)continue;
          let above=0,below=0,both=0,unsupported=0;
          for(let j=x0;j<end;j++){
            const y=b+offsets[j];let up=false,down=false;
            for(let d=-1;d<=1;d++){
              up=up||at(j+d,y-radius);
              down=down||at(j+d,y+radius);
            }
            above+=Number(up);below+=Number(down);both+=Number(up&&down);unsupported+=Number(!up&&!down);
          }
          if(!above||!below||!unsupported)continue;
          const evidenceScore=span*Math.sqrt(1+slope*slope)*(unsupported/span)*Math.min(1,(above+below)/span);
          candidates.push({slope,x0,x1:end,y0:b+offsets[x0],y1:b+offsets[end-1],span,
            aboveSupport:above,belowSupport:below,bothSupport:both,unsupported,evidenceScore});
        }
      }
    }
    candidates.sort((a,b)=>b.evidenceScore-a.evidenceScore||a.x0-b.x0||a.y0-b.y0);
    // Adjacent parallel runs describe the same thick stroke, not extra marks.
    const distinct=[];
    for(const c of candidates){
      if(distinct.some(d=>d.slope===c.slope&&Math.abs(d.y0-c.y0)<=radius&&
        Math.max(0,Math.min(d.x1,c.x1)-Math.max(d.x0,c.x0))>=0.65*Math.min(d.span,c.span)))continue;
      distinct.push(c);
      if(distinct.length>=maxCandidates)break;
    }
    return {foregroundPixels:foreground,strokeCandidates:distinct,slopes,radius,uncertain:true,
      overlayConfirmed:false,reason:"directional-stroke-evidence-only",candidateCount:candidates.length};
  }

  // Match the complete glyph, including any natural or added strokes.
  // Geometry is additional evidence, not a way to rewrite the character.
  function compareTraversingGlyph(reference, collections, anchors, options={}){
    const geometry=inspectTraversingStrokes(reference,anchors,options);
    const evidence=compareCompositeGlyph(reference,collections,options);
    const encodingEvidence=evidence.canonicalGroups.map(group=>({
      canonicalKey:group.canonicalKey,
      variants:group.observedEncodings.map(text=>{
        const scalars=Array.from(text);
        // Unicode U+0334..U+0338 are combining overlays; single-scalar
        // alternatives are not thereby identified as an unmodified letter.
        const overlayMarks=Array.from(text.normalize("NFD")).filter(c=>c.codePointAt(0)>=0x0334&&c.codePointAt(0)<=0x0338);
        return {text,kind:overlayMarks.length?"combining-overlay":scalars.length===1?"single-scalar":"other-sequence",
          overlayMarks:overlayMarks.map(c=>"U+"+c.codePointAt(0).toString(16).toUpperCase().padStart(4,"0"))};
      })
    }));
    return {...evidence,geometry,encodingEvidence,reason:"traversing-glyph-evidence-only",overlayConfirmed:false};
  }


  // Experimental whole-line lattice. OCR may rerank visible hypotheses, never
  // invent a missing glyph. Keep exact strings and uncalibrated evidence apart.
  function reconstructNameHypotheses(paths, ocrReads=[], options={}) {
    const beamWidth=options.beamWidth??12, maxCandidates=options.maxGlyphCandidates??5;
    const maxExpansions=options.maxExpansions??40000, ocrWeight=options.ocrWeight??0.2;
    const maxAlignmentCells=options.maxAlignmentCells??4000000;
    const capHeight=options.anchors?.capHeight??options.capHeight??24;
    if(!Array.isArray(paths)||paths.length>16||!Array.isArray(ocrReads)||ocrReads.length>4||
       !Number.isInteger(beamWidth)||beamWidth<2||beamWidth>32||
       !Number.isInteger(maxCandidates)||maxCandidates<1||maxCandidates>8||
       !Number.isInteger(maxExpansions)||maxExpansions<1||maxExpansions>100000||
       !Number.isInteger(maxAlignmentCells)||maxAlignmentCells<1||maxAlignmentCells>16000000||
       !Number.isFinite(ocrWeight)||ocrWeight<0||ocrWeight>0.4||
       !Number.isFinite(capHeight)||capHeight<=0)throw new RangeError("Invalid name reconstruction budget");
    const reads=ocrReads.map((read,index)=>{
      const raw=typeof read==="string"?read:read?.data?.text??read?.text;
      if(typeof raw!=="string"||Array.from(raw).length>256)throw new TypeError("Invalid OCR name read");
      const comparisonText=raw.replace(/\s+/gu," ").trim();
      return {id:index,rawText:raw,comparisonText,
        psm:typeof read==="object"&&[7,11].includes(read?.psm)?read.psm:null,
        confidence:typeof read==="string"||(read?.data?.confidence??read?.confidence)==null?null:confidenceOf(read),tokens:graphemes(comparisonText)};
    }).filter(r=>r.comparisonText);
    // Incremental Levenshtein rows: extend once per candidate, rather than
    // recomputing the whole edit matrix for every sort comparison.
    function extendRows(state,extra){
      return reads.map((r,index)=>{
        let prior=state.ocrRows[index], n=state.tokens.length;
        for(const token of extra){
          const next=[++n];
          for(let j=1;j<=r.tokens.length;j++)next[j]=Math.min(prior[j]+1,next[j-1]+1,
            prior[j-1]+Number(token===null||token!==r.tokens[j-1]));
          prior=next;
        }
        return prior;
      });
    }
    function similarity(state,index,prefix){
      const row=state.ocrRows[index],target=reads[index].tokens;
      const distance=prefix?Math.min(...row):row[target.length];
      return Math.max(0,1-distance/Math.max(1,state.tokens.length,prefix?0:target.length));
    }
    const visual=s=>s.ink?s.sum/s.ink-s.pathPenalty:0;
    const rank=(s,prefix,weight)=> {
      const ocr=reads.length?Math.max(...reads.map((r,i)=>similarity(s,i,prefix))):null;
      return visual(s)*(ocr===null?1:1-weight)+(ocr??0)*weight;
    };
    let expansions=0,alignmentCells=0,beamPruned=false,budgetExhausted=false,alignmentBudgetExhausted=false,candidatesTruncated=false;
    const warnings=["experimental-name-reconstruction","scores-not-calibrated"];
    function keep(states){
      // Keep separate visual and OCR-aware beams to retain shape-only evidence.
      const by=(weight)=>states.map(s=>({s,score:rank(s,true,weight)})).sort((a,b)=>b.score-a.score).slice(0,beamWidth).map(v=>v.s);
      const chosen=[...new Set([...by(0),...by(ocrWeight)])];
      if(chosen.length<states.length)beamPruned=true;
      return chosen;
    }
    function glyphChoices(g){
      const raw=g.match?.candidates??[];
      const sorted=raw.filter(c=>typeof c.text==="string"&&c.text&&!/\s/u.test(c.text)&&
        Array.from(c.text).length<=16&&Number.isFinite(c.score)&&c.score>=0&&c.score<=1)
        .slice().sort((a,b)=>b.score-a.score);
      const distinct=[...new Map(sorted.slice().reverse().map(c=>[c.text,c])).values()].sort((a,b)=>b.score-a.score);
      if(distinct.length>maxCandidates||g.match?.candidatePoolTruncated)candidatesTruncated=true;
      // Do not turn low scores into an assertion; preserve the unknown option.
      return [...distinct.slice(0,maxCandidates),null];
    }
    function gaps(previous,current){
      if(!previous)return [{text:"",penalty:0,uncertain:false}];
      const gap=(current.correctedBounds??current.bounds).x0-(previous.correctedBounds??previous.bounds).x1;
      const ratio=gap/capHeight;
      if(ratio<=0.10)return [{text:"",penalty:0,uncertain:false,gap}];
      if(ratio>=0.32)return [{text:" ",penalty:0,uncertain:true,gap},{text:"",penalty:0.035,uncertain:true,gap}];
      return [{text:"",penalty:ratio>0.21?0.015:0,uncertain:true,gap},{text:" ",penalty:ratio<=0.21?0.015:0,uncertain:true,gap}];
    }
    function append(states,g){
      const out=[];
      if(!g?.bounds||![g.bounds.x0,g.bounds.x1,g.bounds.y0,g.bounds.y1].every(Number.isFinite)||
        g.bounds.x1<=g.bounds.x0||g.bounds.y1<=g.bounds.y0||!Number.isInteger(g.foregroundPixels)||g.foregroundPixels<1)
        throw new TypeError("Invalid name glyph evidence");
      const choices=glyphChoices(g);
      for(const s of states)for(const gap of gaps(s.previous,g))for(const c of choices){
        if(expansions>=maxExpansions){budgetExhausted=true;return [];}
        expansions++;
        const value=c?.text??null;
        const extra=[...(gap.text?[" "]:[]),...(value?graphemes(value):[null])];
        if(s.tokens.length+extra.length>256){budgetExhausted=true;return [];}
        const cost=extra.length*reads.reduce((n,r)=>n+r.tokens.length+1,0);
        if(alignmentCells+cost>maxAlignmentCells){budgetExhausted=true;alignmentBudgetExhausted=true;return [];}
        alignmentCells+=cost;
        const typography=options.anchors?describeGlyphLayout(g.correctedBounds??g.bounds,options.anchors):null;
        const sequence=value?describeCompositeSequence(value):null;
        const item={text:value,bounds:g.bounds,correctedBounds:g.correctedBounds??null,
          foregroundPixels:g.foregroundPixels,color:g.color??null,colorSupport:g.colorSupport??null,
          candidate:c,sequence,layout:typography,matchProposal:g.match?.text??null,
          typography:g.match?.typography??null,collectionEvidence:g.match?.collectionEvidence??null,
          ...(options.morphologyDiagnostics===true?{extent:inspectGlyphExtent(g.correctedBounds??g.bounds,capHeight),
            morphology:g.match?.morphology??null}:{}),
          warnings:g.warnings??[],gapBefore:gap};
        out.push({...s,previous:g,tokens:[...s.tokens,...extra],ocrRows:extendRows(s,extra),
          items:[...s.items,item],ink:s.ink+g.foregroundPixels,
          sum:s.sum+((c?.score??0)-gap.penalty-(s.stagePenalty??0))*g.foregroundPixels,unknown:s.unknown+Number(!c)});
      }
      return keep(out);
    }
    const completed=[];
    const seenIds=new Set();
    let expectedNamePixels=null;
    for(const path of paths){
      if(typeof path?.id!=="string"||!path.id||seenIds.has(path.id)||!Array.isArray(path.stages)||path.stages.length>96||
         !Number.isInteger(path.expectedPixels)||path.expectedPixels<1||
         !Number.isFinite(path.penalty??0)||(path.penalty??0)<0||(path.penalty??0)>1)throw new TypeError("Invalid name segmentation path");
      seenIds.add(path.id);
      if(expectedNamePixels===null)expectedNamePixels=path.expectedPixels;
      if(expectedNamePixels!==path.expectedPixels)throw new Error("Name paths must describe the same foreground");
      if(!path.stages.length)continue;
      let states=[{tokens:[],ocrRows:reads.map(r=>Array.from({length:r.tokens.length+1},(_,i)=>i)),items:[],previous:null,ink:0,sum:0,unknown:0,pathPenalty:path.penalty??0,methods:[]}];
      for(const stage of path.stages){
        if(!Array.isArray(stage)||!stage.length||stage.length>16)throw new TypeError("Invalid name stage");
        let merged=[];
        let expected=null;
        for(const alt of stage){
          if(!Array.isArray(alt.glyphs)||!alt.glyphs.length||alt.glyphs.length>96||
            !Number.isFinite(alt.penalty??0)||(alt.penalty??0)<0||(alt.penalty??0)>1)throw new TypeError("Invalid segmentation alternative");
          const ink=alt.glyphs.reduce((n,g)=>n+g.foregroundPixels,0);
          if(expected===null)expected=ink;
          if(ink!==expected)throw new Error("Alternative pixel count mismatch");
          let local=states.map(s=>({...s,methods:[...s.methods,alt.method??"unspecified"],stagePenalty:alt.penalty??0}));
          for(const g of alt.glyphs){
            local=append(local,g);
            if(!local.length)break;
          }
          merged.push(...local);
          if(budgetExhausted)break;
        }
        if(budgetExhausted){states=[];break;}
        states=keep(merged);
      }
      for(const s of states){
        if(s.ink!==path.expectedPixels)throw new Error("Name path pixel count mismatch");
        const exactText=s.unknown?null:s.tokens.join("");
        const agreements=reads.map((r,i)=>({id:r.id,similarity:similarity(s,i,false),
          comparisonExact:exactText!==null&&exactText===r.comparisonText,rawExact:exactText!==null&&exactText===r.rawText}));
        completed.push({pathId:path.id,complete:path.complete!==false,text:exactText,
          canonicalName:exactText===null?null:exactText.normalize("NFC"),displayText:s.tokens.map(t=>t??"�").join(""),
          unknownGlyphs:s.unknown,foregroundPixels:s.ink,visualScore:visual(s),score:rank(s,false,ocrWeight),
          ocrEvidence:agreements,methods:s.methods,glyphs:s.items,
          segments:s.items.map(g=>({text:g.text,color:g.color,colorSupport:g.colorSupport,gapBefore:g.gapBefore.text})),
          glyphProposalsAgree:s.items.every(g=>g.text!==null&&g.text===g.matchProposal)});
      }
      if(budgetExhausted)break;
    }
    completed.sort((a,b)=>b.score-a.score);
    // Keep distinct exact readings, including canonical alternatives. Unknown
    // paths remain separate from literal replacement-character hypotheses.
    const distinct=new Map();
    for(const h of completed){
      const key=JSON.stringify(h.glyphs.flatMap(g=>[g.gapBefore.text,g.text]));
      if(!distinct.has(key))distinct.set(key,{...h,alternatePaths:[],alternateReadings:[]});
      else {
        const d=distinct.get(key);
        if(d.alternatePaths.length<8&&h.pathId!==d.pathId&&!d.alternatePaths.includes(h.pathId))d.alternatePaths.push(h.pathId);
        if(d.alternateReadings.length<3)d.alternateReadings.push({pathId:h.pathId,complete:h.complete,score:h.score,
          visualScore:h.visualScore,methods:h.methods,glyphs:h.glyphs,segments:h.segments});
      }
    }
    const hypotheses=[...distinct.values()].slice(0,beamWidth);
    const top=hypotheses[0]??null;
    const visualBest=completed.slice().sort((a,b)=>b.visualScore-a.visualScore)[0]??null;
    if(beamPruned)warnings.push("beam-pruned");
    if(candidatesTruncated)warnings.push("glyph-candidates-truncated");
    if(budgetExhausted)warnings.push("name-search-budget-exhausted");
    if(alignmentBudgetExhausted)warnings.push("ocr-alignment-budget-exhausted");
    if(paths.some(p=>p.complete===false))warnings.push("incomplete-segmentation-comparison");
    if(!reads.length)warnings.push("no-ocr-evidence");
    if(new Set(reads.map(r=>r.comparisonText)).size>1)warnings.push("ocr-reads-disagree");
    if(top?.unknownGlyphs)warnings.push("unresolved-glyphs");
    if(top&&reads.length&&!top.ocrEvidence.some(a=>a.comparisonExact))warnings.push("ocr-disagrees-with-ranked-reading");
    return {text:null,uncertain:true,exactEncodingConfirmed:false,reason:"experimental-name-evidence-only",
      preferredHypothesis:top,visualBest,ocrReads:reads.map(({tokens,...r})=>r),hypotheses,
      diagnostics:{beamWidth,maxCandidates,maxExpansions,expansions,maxAlignmentCells,alignmentCells,alignmentBudgetExhausted,beamPruned,budgetExhausted,candidatesTruncated,
        pathCount:paths.length,completedCount:completed.length,ocrWeight,warnings}};
  }


  // An extra complete partition using the existing mark-attachment hypotheses.
  // Source pixel ownership and RGB are reconstructed through the row offsets.
  function attachmentNamePath(imageData,adapter,selected,options){
    if(!options.anchors||!selected?.rowOffsets)return {path:null,reason:"anchors-or-shear-unavailable"};
    const prepared=prepareIdentityMask(imageData,options);
    const {width,height,mask}=prepared, w=selected.correctedWidth, offsets=selected.rowOffsets;
    if(w*height>1400*520)return {path:null,reason:"oversize-attachment-line"};
    const corrected=new Uint8Array(w*height);
    for(let p=0;p<mask.length;p++)if(mask[p]){
      const y=Math.floor(p/width);corrected[y*w+p%width+offsets[y]]=1;
    }
    const marks=proposeMarkAttachments({width:w,height,mask:corrected},options.anchors);
    if(!marks.complete)return {path:null,reason:marks.reason};
    const preferred=marks.attachments.filter(a=>a.preferredBaseId!==null);
    if(!preferred.length)return {path:null,reason:"no-preferred-mark-attachments",attachments:marks.attachments};
    const budget=options.attachmentMatchCalls??32;
    if(!Number.isInteger(budget)||budget<1||budget>96)throw new RangeError("Invalid attachment matching budget");
    const groups=new Map(marks.components.map(c=>[c.id,c.pixels.slice()]));
    for(const a of preferred){
      if(!groups.has(a.markId)||!groups.has(a.preferredBaseId))throw new Error("Invalid mark ownership");
      for(const p of groups.get(a.markId))groups.get(a.preferredBaseId).push(p);
      groups.delete(a.markId);
    }
    if(groups.size>budget)return {path:null,reason:"attachment-match-budget",attachments:marks.attachments};
    const glyphs=[];
    for(const [id,pixels] of groups){
      let x0=w,x1=0,y0=height,y1=0,sourceX0=width,sourceX1=0;
      const bins=new Map();
      for(const p of pixels){
        const y=Math.floor(p/w),x=p%w,sx=x-offsets[y];
        if(sx<0||sx>=width||!mask[y*width+sx])throw new Error("Invalid inverse mark mapping");
        x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
        sourceX0=Math.min(sourceX0,sx);sourceX1=Math.max(sourceX1,sx+1);
        const j=(y*width+sx)*4,rgb=[imageData.data[j],imageData.data[j+1],imageData.data[j+2]];
        const key=rgb.map(v=>v>>4).join(","),bin=bins.get(key)||{sum:[0,0,0],n:0};
        bin.n++;for(let k=0;k<3;k++)bin.sum[k]+=rgb[k];bins.set(key,bin);
      }
      const gw=x1-x0,gh=y1-y0,local=new Uint8Array(gw*gh);
      if(gw*gh>65536)return {path:null,reason:"oversize-attachment-group",attachments:marks.attachments};
      for(const p of pixels)local[(Math.floor(p/w)-y0)*gw+p%w-x0]=1;
      const best=[...bins.values()].sort((a,b)=>b.n-a.n)[0];
      let match=null;
      try{match=adapter.match({width:gw,height:gh,mask:local},options);}
      catch(error){if(!(error instanceof TypeError)||error.message!=="Glyph disappears during sampling")throw error;}
      glyphs.push({bounds:{x0:sourceX0,x1:sourceX1,y0,y1},correctedBounds:{x0,x1,y0,y1},
        foregroundPixels:pixels.length,color:hexColor(...best.sum.map(v=>v/best.n)),colorSupport:best.n/pixels.length,
        match,warnings:preferred.some(a=>a.preferredBaseId===id)?["hypothetical-mark-attachment"]:[]});
    }
    glyphs.sort((a,b)=>a.correctedBounds.x0-b.correctedBounds.x0||a.correctedBounds.y0-b.correctedBounds.y0);
    if(glyphs.reduce((n,g)=>n+g.foregroundPixels,0)!==prepared.diagnostics.foreground)throw new Error("Incomplete mark partition");
    return {path:{id:"attached-marks",expectedPixels:prepared.diagnostics.foreground,complete:glyphs.every(g=>g.match?.candidates?.length),
      penalty:(selected.slope?0.015:0)+0.01,stages:[[{method:"mark-attachments",glyphs}]]},
      reason:"attachment-hypothesis",attachments:marks.attachments,matchCalls:glyphs.length};
  }

function proposeTargetedCuts(raster, capHeight, options={}) {
  const {width,height,mask}=raster||{};
  const maxAlternatives=options.maxAlternatives??8;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||width>128||height<1||height>128||
    !mask||mask.length!==width*height||!Number.isFinite(capHeight)||capHeight<3||
    !Number.isInteger(maxAlternatives)||maxAlternatives<1||maxAlternatives>12)throw new TypeError("Invalid targeted cut input");
  const columns=new Uint32Array(width),prefix=new Uint32Array(width+1),crossings=new Uint32Array(width);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=mask[y*width+x];if(v!==0&&v!==1)throw new TypeError("Expected binary mask");
    columns[x]+=v;
    if(v&&x+1<width)for(let dy=-1;dy<=1;dy++)if(y+dy>=0&&y+dy<height&&mask[(y+dy)*width+x+1]===1)crossings[x+1]++;
  }
  for(let x=0;x<width;x++)prefix[x+1]=prefix[x]+columns[x];
  const minWidth=Math.max(2,Math.round(capHeight*0.15)), minInk=Math.max(3,Math.round(capHeight*0.25));
  const valid=(a,b)=>b-a>=minWidth&&prefix[b]-prefix[a]>=minInk;
  const candidates=[];
  function offer(cuts){
    const edges=[0,...cuts,width];
    if(!edges.slice(1).every((b,i)=>valid(edges[i],b)))return;
    const crossing=cuts.reduce((n,x)=>n+crossings[x],0);
    const valley=cuts.reduce((n,x)=>n+columns[x-1]+columns[x],0);
    const balance=edges.slice(1).reduce((n,b,i)=>n+Math.abs((b-edges[i])/width-1/(cuts.length+1)),0);
    const cost=crossing/height+0.12*valley/height+0.18*balance;
    candidates.push({cuts,crossing,cost,penalty:0.012*cuts.length+0.018*crossing/height});
  }
  const eligible=[];
  for(let x=minWidth;x<=width-minWidth;x++)if(crossings[x]<=Math.max(3,height*0.55)&&valid(0,x)&&valid(x,width))eligible.push(x);
  for(const x of eligible)offer([x]);
  if(width/capHeight>=1.35)for(let i=0;i<eligible.length;i++)for(let j=i+1;j<eligible.length;j++)offer([eligible[i],eligible[j]]);
  // Allocate space to both split counts; adjacent cuts may yield different glyphs.
  const ranked=[];
  for(const count of [1,2]){
    const ordered=candidates.filter(c=>c.cuts.length===count).sort((a,b)=>a.cost-b.cost||a.cuts[0]-b.cuts[0]||(a.cuts[1]??0)-(b.cuts[1]??0));
    const limit=count===1?Math.ceil(maxAlternatives*0.75):Math.floor(maxAlternatives*0.25);
    const selected=[];
    for(const c of ordered){
      if(selected.length>=limit)break;
      if(selected.some(s=>s.cuts.every((v,i)=>Math.abs(v-c.cuts[i])<2)))continue;
      selected.push(c);
    }
    ranked.push(...selected);
  }
  return {foregroundPixels:prefix[width],alternatives:ranked,eligibleBoundaries:eligible.length,uncertain:true};
}

  // Explore only suspicious, full-height regions in the preferred shear path.
  // All other glyphs and the original segmentation remain available.
  function targetedNamePath(imageData,adapter,selected,options){
    const capHeight=options.anchors?.capHeight??options.capHeight??24;
    const maxGroups=options.targetedMaxGroups??3, maxMatchCalls=options.targetedMatchCalls??48;
    if(!Number.isInteger(maxGroups)||maxGroups<1||maxGroups>6||
       !Number.isInteger(maxMatchCalls)||maxMatchCalls<1||maxMatchCalls>96)
      throw new RangeError("Invalid targeted segmentation budget");
    const diagnostic={groups:[],matchCalls:0,budgetExhausted:false,uncertain:true};
    if(!selected?.complete||!selected.rowOffsets||!selected.glyphs?.length)
      return {path:null,...diagnostic,reason:"complete-shear-path-required"};
    const suspicious=selected.glyphs.map((g,index)=>({g,index,extent:inspectGlyphExtent(g.correctedBounds??g.bounds,capHeight)}))
      .filter(v=>v.extent.reviewWidth).sort((a,b)=>b.extent.widthRatio-a.extent.widthRatio);
    if(!suspicious.length)return {path:null,...diagnostic,reason:"no-suspicious-region"};
    const prepared=prepareIdentityMask(imageData,options),{width,height,mask}=prepared;
    if(prepared.diagnostics.foreground!==selected.foregroundPixels)throw new Error("Targeted source foreground mismatch");
    const offsets=selected.rowOffsets;
    const stages=selected.glyphs.map(g=>[{method:"projection",glyphs:[g]}]);
    for(const {g,index,extent} of suspicious.slice(0,maxGroups)){
      const b=g.correctedBounds,w=b.x1-b.x0,h=b.y1-b.y0;
      const group={index,bounds:b,extent,alternatives:0};diagnostic.groups.push(group);
      if(w>128||h>128){group.reason="oversize-region";continue;}
      const local=new Uint8Array(w*h),sourceIndices=new Int32Array(w*h).fill(-1);
      for(let y=b.y0;y<b.y1;y++)for(let x=b.x0;x<b.x1;x++){
        const sx=x-offsets[y];
        if(sx<0||sx>=width)continue;
        const p=y*width+sx,j=(y-b.y0)*w+x-b.x0;
        if(mask[p]){local[j]=1;sourceIndices[j]=p;}
      }
      const proposals=proposeTargetedCuts({width:w,height:h,mask:local},capHeight);
      if(proposals.foregroundPixels!==g.foregroundPixels)throw new Error("Targeted region ownership mismatch");
      const memo=new Map();
      function part(l,r){
        const key=l+":"+r;if(memo.has(key))return memo.get(key);
        if(diagnostic.matchCalls>=maxMatchCalls){diagnostic.budgetExhausted=true;return null;}
        const pixels=[],bins=new Map();
        let sx0=width,sx1=0,cy0=h,cy1=0,cx0=r,cx1=l;
        for(let y=0;y<h;y++)for(let x=l;x<r;x++){
          const p=sourceIndices[y*w+x];if(p<0)continue;
          pixels.push({x,y,p});sx0=Math.min(sx0,p%width);sx1=Math.max(sx1,p%width+1);
          cx0=Math.min(cx0,x);cx1=Math.max(cx1,x+1);cy0=Math.min(cy0,y);cy1=Math.max(cy1,y+1);
          const rgb=[imageData.data[p*4],imageData.data[p*4+1],imageData.data[p*4+2]];
          const k=rgb.map(v=>v>>4).join(","),bin=bins.get(k)||{sum:[0,0,0],n:0};
          bin.n++;for(let c=0;c<3;c++)bin.sum[c]+=rgb[c];bins.set(k,bin);
        }
        if(!pixels.length)return null;
        const gw=cx1-cx0,gh=cy1-cy0,partMask=new Uint8Array(gw*gh);
        for(const p of pixels)partMask[(p.y-cy0)*gw+p.x-cx0]=1;
        const best=[...bins.values()].sort((a,b)=>b.n-a.n)[0];
        let match=null;diagnostic.matchCalls++;
        try{match=adapter.match({width:gw,height:gh,mask:partMask},options);}
        catch(error){if(!(error instanceof TypeError)||error.message!=="Glyph disappears during sampling")throw error;}
        const item={bounds:{x0:sx0,x1:sx1,y0:b.y0+cy0,y1:b.y0+cy1},
          correctedBounds:{x0:b.x0+cx0,x1:b.x0+cx1,y0:b.y0+cy0,y1:b.y0+cy1},foregroundPixels:pixels.length,
          color:hexColor(...best.sum.map(v=>v/best.n)),colorSupport:best.n/pixels.length,match,warnings:["targeted-cut-hypothesis"]};
        memo.set(key,item);return item;
      }
      for(const proposal of proposals.alternatives){
        const edges=[0,...proposal.cuts,w],parts=[];
        for(let i=1;i<edges.length;i++){
          const g=part(edges[i-1],edges[i]);if(!g)break;parts.push(g);
        }
        if(parts.length!==edges.length-1)continue;
        if(parts.reduce((n,p)=>n+p.foregroundPixels,0)!==g.foregroundPixels)throw new Error("Targeted partition lost pixels");
        stages[index].push({method:"targeted-cut:"+proposal.cuts.join(","),glyphs:parts,penalty:proposal.penalty});
        group.alternatives++;
      }
      if(diagnostic.budgetExhausted)break;
    }
    diagnostic.skippedGroups=Math.max(0,suspicious.length-diagnostic.groups.length);
    if(!diagnostic.groups.some(g=>g.alternatives))return {path:null,...diagnostic,reason:"no-usable-cut"};
    return {path:{id:"targeted:"+selected.slope+":"+(selected.phase??0),expectedPixels:selected.foregroundPixels,
      complete:!diagnostic.budgetExhausted&&!diagnostic.skippedGroups&&!diagnostic.groups.some(g=>g.reason==="oversize-region"),penalty:selected.slope?0.015:0,stages},
      ...diagnostic,reason:"targeted-partition-hypotheses"};
  }

  // Connect the existing segmentation methods to independent collections.
  // This is a lab-only API; the caller provides raw OCR reads for the same crop.
  function analyzeNameCandidates(imageData,collections,ocrReads=[],options={}){
    if(!Array.isArray(collections)||!collections.length||collections.length>8)throw new TypeError("Invalid name collections");
    const ids=new Set();
    for(const c of collections){
      if(typeof c?.id!=="string"||!c.id.trim()||ids.has(c.id)||typeof c.library?.match!=="function")throw new TypeError("Invalid name collection");
      ids.add(c.id);
    }
    const adapter={match(reference,opts){
      const evidence=compareGlyphCollections(reference,collections,opts);
      const byText=new Map();
      for(const c of evidence.collections)for(const candidate of c.result.candidates){
        const prior=byText.get(candidate.text);
        const item={...candidate,collection:c.id};
        if(!prior||candidate.score>prior.score)byText.set(candidate.text,item);
      }
      const candidates=[...byText.values()].sort((a,b)=>b.score-a.score);
      // The collection-specific margins are not comparable; no global acceptance.
      return {text:null,uncertain:true,candidates:candidates.slice(0,8),
        ...(opts.morphologyDiagnostics===true?{morphology:describeGlyphMorphology(reference)}:{}),candidatePoolTruncated:candidates.length>8||evidence.collections.some(c=>(c.result.diagnostics?.candidateCount??0)>c.result.candidates.length),collectionEvidence:evidence.collections};
    }};
    const opts={...options,strategy:options.strategy??"tolerant-shape"};
    const partition=compareGlyphSegmentations(imageData,adapter,{...opts,maxMatchCalls:options.partitionMatchCalls??48});
    const shear=compareLineShears(imageData,adapter,{...opts,targetedExtraSlopes:false,maxMatchCalls:options.shearMatchCalls??96,refinePhases:true});
    const paths=[];
    if(partition.runs.length&&partition.runs.every(r=>r.alternatives.length)){
      paths.push({id:"partition",expectedPixels:partition.diagnostics.foreground,
        complete:!partition.diagnostics.warnings.includes("match-budget-exhausted"),
        stages:partition.runs.map(r=>r.alternatives.map(a=>({method:a.method,glyphs:a.glyphs,penalty:a.penalty})))});
    }
    for(const a of [...shear.alternatives,...(shear.phaseAlternatives??[])]){
      if(!a.glyphs?.length)continue;
      paths.push({id:"shear:"+a.slope+":"+(a.phase??0),expectedPixels:a.foregroundPixels,complete:a.complete,
        penalty:a.slope?0.015:0,stages:[[{method:"projection",glyphs:a.glyphs}]]});
    }
    const selected=[...shear.alternatives,...(shear.phaseAlternatives??[])].find(a=>a.slope===shear.selectedSlope&&(a.phase??0)===(shear.selectedPhase??0));
    const attachment=attachmentNamePath(imageData,adapter,selected,opts);
    if(attachment.path)paths.push(attachment.path);
    const base=reconstructNameHypotheses(paths,ocrReads,options);
    let result=base,targetedDiagnostics=null;
    if(options.targetedSegmentation===true){
      const top=base.preferredHypothesis;
      const shearPath=[...shear.alternatives,...(shear.phaseAlternatives??[])].find(a=>"shear:"+a.slope+":"+(a.phase??0)===top?.pathId);
      const {path:extra,...diagnostics}=targetedNamePath(imageData,adapter,shearPath,opts);
      const alternatives=[];
      if(extra)alternatives.push({id:"targeted-cut",result:reconstructNameHypotheses([extra],ocrReads,options)});
      let extendedDiagnostics=null;
      // The second pass has its own budget and never replaces the V2 grid.
      // Compare only complete paths on the same mask; skip non-shear baselines.
      if(options.targetedExtendedShears===true&&shearPath?.complete){
        const extended=compareLineShears(imageData,adapter,{...opts,targetedExtraSlopes:true,refinePhases:false,
          maxMatchCalls:options.targetedShearMatchCalls??96});
        extendedDiagnostics=extended.diagnostics;
        for(const a of extended.alternatives){
          if(!a.slope||!a.complete||!a.glyphs?.length)continue;
          if(a.foregroundPixels!==shearPath.foregroundPixels)throw new Error("Extended shear foreground mismatch");
          const path={id:"extended-shear:"+a.slope+":"+a.phase,expectedPixels:a.foregroundPixels,complete:true,
            penalty:0.015,stages:[[{method:"extended-projection",glyphs:a.glyphs}]]};
          alternatives.push({id:path.id,result:reconstructNameHypotheses([path],ocrReads,options)});
        }
      }
      const eligible=alternatives.filter(a=>a.result.preferredHypothesis?.complete&&!a.result.diagnostics.budgetExhausted&&
        (a.id!=="targeted-cut"||a.result.preferredHypothesis.glyphs.some(g=>g.warnings.includes("targeted-cut-hypothesis"))));
      eligible.sort((a,b)=>b.result.preferredHypothesis.score-a.result.preferredHypothesis.score);
      const winner=eligible[0];
      const improved=!base.diagnostics.budgetExhausted&&winner&&winner.result.preferredHypothesis.score>(top?.score??-Infinity)+0.000001;
      if(improved){
        const chosen=winner.result;
        // The original result and each alternate search remain inspectable.
        const hypotheses=[chosen.preferredHypothesis],seen=new Set([JSON.stringify([chosen.preferredHypothesis.pathId,chosen.preferredHypothesis.displayText])]);
        for(const h of [...base.hypotheses,...alternatives.flatMap(a=>a.result.hypotheses)].sort((a,b)=>b.score-a.score)){
          const key=JSON.stringify([h.pathId,h.displayText]);if(seen.has(key))continue;
          seen.add(key);hypotheses.push(h);if(hypotheses.length>=chosen.diagnostics.beamWidth)break;
        }
        result={...chosen,hypotheses,visualBest:[base.visualBest,...alternatives.map(a=>a.result.visualBest)].filter(Boolean).sort((a,b)=>b.visualScore-a.visualScore)[0]??null};
      }
      targetedDiagnostics={...diagnostics,preferred:improved?winner.id:null,baseline:top,
        baselineDiagnostics:base.diagnostics,baselineHypotheses:base.hypotheses,extendedShear:extendedDiagnostics,
        alternatives:alternatives.map(a=>({id:a.id,hypothesis:a.result.preferredHypothesis,hypotheses:a.result.hypotheses,
          diagnostics:a.result.diagnostics}))};
    }
    const {path:attachmentPath,...attachmentDiagnostics}=attachment;
    return {...result,segmentationDiagnostics:{partition:partition.diagnostics,shear:shear.diagnostics,attachment:attachmentDiagnostics,
      ...(targetedDiagnostics?{targeted:targetedDiagnostics}:{})},collectionIds:[...ids]};
  }


  // Independent browser entry point: use the same local OCR callback as the
  // production reader, but retain both raw reads and their separate evidence.
  async function analyzeNameRegion(source,rect,recognize,collections,options={}){
    if(typeof recognize!=="function")throw new TypeError("Expected local OCR reader");
    const started=now();
    const colorCrop=makeCanvas(source,rect,1400,520,1);
    let ocrCrop=null;
    try{
      const data=colorCrop.canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,colorCrop.canvas.width,colorCrop.canvas.height);
      ocrCrop=makeCanvas(source,rect,4096,1024,2);
      const reads=[],calls=[];
      for(const psm of [11,7]){
        try{
          const read=await recognize(ocrCrop.canvas,psm);
          const raw=read?.data?.text??read?.text;
          const confidence=confidenceOf(read);
          if(typeof raw!=="string"||Array.from(raw).length>256){
            calls.push({psm,status:"invalid-ocr-text",confidence});continue;
          }
          reads.push({text:raw,confidence,psm,wordBoxes:Array.isArray(read?.data?.words)?read.data.words:[],symbolBoxes:Array.isArray(read?.data?.symbols)?read.data.symbols:[]});
          calls.push({psm,status:"read",confidence});
        }catch(error){calls.push({psm,status:"ocr-error"});}
      }
      const result=analyzeNameCandidates(data,collections,reads,options);
      const localHybrid=options.localHybrid===true?reconstructLocalNameEvidence(data,reads,result,{...options,
        scaleX:colorCrop.canvas.width/ocrCrop.canvas.width,scaleY:colorCrop.canvas.height/ocrCrop.canvas.height}):null;
      return {...result,...(options.localHybrid===true?{localHybrid}:{}),regionDiagnostics:{sourceRect:colorCrop.rect,colorScale:colorCrop.scale,ocrScale:ocrCrop.scale,
        calls,durationMs:Math.round(now()-started),experimental:true}};
    }finally{
      colorCrop.canvas.width=colorCrop.canvas.height=1;
      if(ocrCrop)ocrCrop.canvas.width=ocrCrop.canvas.height=1;
    }
  }


  function normalizeOcrSpatialTokens(read, width, height, scaleX=1, scaleY=1){
    const data=read?.data??read??{};
    const rawWords=read?.wordBoxes??read?.words??data.words??[];
    const rawSymbols=read?.symbolBoxes??read?.symbols??data.symbols??[];
    if(!Array.isArray(rawWords)||!Array.isArray(rawSymbols)||rawWords.length>512||rawSymbols.length>1024)
      throw new TypeError("Invalid OCR box collection");
    function convert(items,kind){
      const out=[];
      for(const item of items){
        const text=String(item?.text??item?.symbol??"");
        if(!text||Array.from(text).length>64)continue;
        const raw=wordBounds(item);
        if(!raw)continue;
        const x0=Math.max(0,Math.min(width,raw.x0*scaleX));
        const x1=Math.max(0,Math.min(width,raw.x1*scaleX));
        const y0=Math.max(0,Math.min(height,raw.y0*scaleY));
        const y1=Math.max(0,Math.min(height,raw.y1*scaleY));
        if(x1<=x0||y1<=y0)continue;
        const confidence=Number(item?.confidence??item?.conf);
        out.push({text,kind,source:"ocr-"+kind,confidence:Number.isFinite(confidence)?Math.max(0,Math.min(100,confidence)):null,
          bounds:{x0,y0,x1,y1},rawBounds:raw});
      }
      return out.sort((a,b)=>a.bounds.y0-b.bounds.y0||a.bounds.x0-b.bounds.x0);
    }
    const words=convert(rawWords,"word"),symbols=convert(rawSymbols,"symbol");
    return {words,symbols,tokens:words.length?words:symbols};
  }

  function analyzeOcrSpatialCoverage(imageData, ocrReads, options={}){
    const {width,height,data}=imageData||{};
    const scaleX=options.scaleX??1,scaleY=options.scaleY??1,threshold=options.coverageThreshold??48;
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<3||height<3||width*height>1400*520||
       !data||data.length!==width*height*4||!Array.isArray(ocrReads)||ocrReads.length>4||
       !Number.isFinite(scaleX)||scaleX<=0||scaleX>16||!Number.isFinite(scaleY)||scaleY<=0||scaleY>16||
       !Number.isFinite(threshold)||threshold<1||threshold>255)
      throw new TypeError("Invalid OCR spatial coverage input");
    const prepared=prepareIdentityMask(imageData,{threshold}),mask=prepared.mask;
    const totalInkPixels=prepared.diagnostics.foreground;
    const reads=ocrReads.map(read=>{
      const boxes=normalizeOcrSpatialTokens(read,width,height,scaleX,scaleY);
      const all=[...boxes.words,...boxes.symbols];
      const covered=new Uint8Array(mask.length);
      for(const box of all){
        const x0=Math.max(0,Math.floor(box.bounds.x0)),x1=Math.min(width,Math.ceil(box.bounds.x1));
        const y0=Math.max(0,Math.floor(box.bounds.y0)),y1=Math.min(height,Math.ceil(box.bounds.y1));
        for(let y=y0;y<y1;y++)covered.fill(1,y*width+x0,y*width+x1);
      }
      let coveredInkPixels=0,ignoredInkPixels=0;
      const columnMissing=new Uint32Array(width),columnTop=new Int32Array(width).fill(height),columnBottom=new Int32Array(width);
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const p=y*width+x;if(!mask[p])continue;
        if(covered[p])coveredInkPixels++;
        else{ignoredInkPixels++;columnMissing[x]++;columnTop[x]=Math.min(columnTop[x],y);columnBottom[x]=Math.max(columnBottom[x],y+1);}
      }
      const ignoredRegions=[];let start=-1,pixels=0,y0=height,y1=0;
      function flush(end){
        if(start<0)return;
        ignoredRegions.push({bounds:{x0:start,x1:end,y0,y1},foregroundPixels:pixels,
          uncertain:true,source:"uncovered-image-ink"});
        start=-1;pixels=0;y0=height;y1=0;
      }
      for(let x=0;x<=width;x++){
        if(x<width&&columnMissing[x]){
          if(start<0)start=x;
          pixels+=columnMissing[x];y0=Math.min(y0,columnTop[x]);y1=Math.max(y1,columnBottom[x]);
        }else flush(x);
      }
      const tokenInk=token=>{let count=0;
        const x0=Math.max(0,Math.floor(token.bounds.x0)),x1=Math.min(width,Math.ceil(token.bounds.x1));
        const y0=Math.max(0,Math.floor(token.bounds.y0)),y1=Math.min(height,Math.ceil(token.bounds.y1));
        for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)count+=mask[y*width+x];
        return count;
      };
      const words=boxes.words.map(t=>({...t,foregroundPixels:tokenInk(t)}));
      const symbols=boxes.symbols.map(t=>({...t,foregroundPixels:tokenInk(t)}));
      const geometryAvailable=all.length>0;
      const inkCoverage=geometryAvailable&&totalInkPixels?coveredInkPixels/totalInkPixels:null;
      return {psm:[7,11].includes(read?.psm)?read.psm:null,rawText:String(read?.text??read?.data?.text??""),
        geometryAvailable,wordBoxes:words,symbolBoxes:symbols,inkCoverage,
        totalInkPixels,coveredInkPixels:geometryAvailable?coveredInkPixels:null,ignoredInkPixels:geometryAvailable?ignoredInkPixels:null,
        ignoredRegions:geometryAvailable?ignoredRegions:[],
        coverageStatus:!geometryAvailable?"geometry-unavailable":!totalInkPixels?"no-detected-ink":ignoredInkPixels?"uncovered-ink":"all-detected-ink-boxed",
        mask:{method:prepared.diagnostics.method,threshold:prepared.diagnostics.threshold,
          foreground:totalInkPixels,warnings:prepared.diagnostics.warnings}};
    });
    return {kind:"ocr-spatial-coverage-v1",uncertain:true,exactEncodingConfirmed:false,scale:{x:scaleX,y:scaleY},reads,
      diagnostics:{method:"ocr-box-union-v1",threshold,totalInkPixels,maskWarnings:prepared.diagnostics.warnings,
        warning:"Box coverage is geometric evidence only; it is not OCR completeness or confidence calibration."}};
  }

  function localVisualGlyphChoices(glyph,maxChoices=4){
    const found=[];
    function add(item,source){
      const text=typeof item==="string"?item:item?.text;
      if(typeof text!=="string"||!text||/\s/u.test(text)||Array.from(text).length>16)return;
      const score=typeof item==="object"&&Number.isFinite(item.score)?item.score:null;
      if(!found.some(v=>v.text===text))found.push({text,source,score,
        collection:typeof item==="object"&&typeof item.collection==="string"?item.collection:null,
        font:typeof item==="object"&&typeof item.font==="string"?item.font:null});
    }
    if(typeof glyph?.text==="string"){
      const supporting=[glyph.candidate,...(glyph.collectionEvidence??[]).flatMap(collection=>
        (collection?.result?.candidates??[]).map(candidate=>({...candidate,collection:collection.id})))];
      const selected=supporting.find(candidate=>candidate?.text===glyph.text);
      add(selected?{...selected,text:glyph.text}:glyph.text,"selected-visual-hypothesis");
    }
    add(glyph?.candidate,"visual-glyph-candidate");
    for(const collection of glyph?.collectionEvidence??[])
      for(const candidate of collection?.result?.candidates??[])add({...candidate,collection:collection.id},"visual-glyph-candidate");
    return found.slice(0,maxChoices);
  }

  function localWordVisualVariants(glyphs,indices,maxVariants,maxChoices){
    let states=[{text:"",glyphEvidence:[],complete:true}];
    for(let n=0;n<indices.length;n++){
      const index=indices[n],glyph=glyphs[index],choices=localVisualGlyphChoices(glyph,maxChoices);
      const gap=n===0?"":(typeof glyph?.gapBefore?.text==="string"?glyph.gapBefore.text:null);
      if(!choices.length)return [{text:null,glyphEvidence:[...states[0].glyphEvidence,{index,text:null,candidates:[]}],complete:false}];
      const next=[];
      for(const state of states)for(const choice of choices){
        next.push({text:state.text===null||gap===null?null:state.text+gap+choice.text,
          glyphEvidence:[...state.glyphEvidence,{index,text:choice.text,source:choice.source,score:choice.score,
            collection:choice.collection,font:choice.font,color:glyph.color??null,colorSupport:glyph.colorSupport??null,bounds:glyph.bounds}],
          complete:state.complete&&state.text!==null&&gap!==null});
        if(next.length>=maxVariants)break;
      }
      states=next.slice(0,maxVariants);
    }
    return states;
  }

  function reconstructLocalNameEvidence(imageData,ocrReads,visualResult,options={}){
    const maxVisualHypotheses=options.localMaxVisualHypotheses??6;
    const maxCombinations=options.localMaxCombinations??32;
    const maxGlyphChoices=options.localMaxGlyphChoices??3;
    const minGlyphOverlap=options.localMinGlyphOverlap??0.18;
    const scaleX=options.scaleX??1,scaleY=options.scaleY??1;
    if(!Array.isArray(ocrReads)||ocrReads.length>4||!Number.isInteger(maxVisualHypotheses)||maxVisualHypotheses<1||maxVisualHypotheses>12||
       !Number.isInteger(maxCombinations)||maxCombinations<1||maxCombinations>64||!Number.isInteger(maxGlyphChoices)||maxGlyphChoices<1||maxGlyphChoices>6||
       !Number.isFinite(minGlyphOverlap)||minGlyphOverlap<0||minGlyphOverlap>1)
      throw new RangeError("Invalid local reconstruction budget");
    const visual=visualResult?.profiles?.find(p=>p.id===visualResult.preferredProfile)?.result??visualResult;
    const allHypotheses=[visual?.preferredHypothesis,visual?.visualBest,...(visual?.hypotheses??[])].filter(Boolean);
    const seen=new Set(),hypotheses=[];
    for(const h of allHypotheses){
      const key=JSON.stringify([h.pathId??null,h.text??null,h.glyphs?.length??0]);
      if(seen.has(key)||!Array.isArray(h.glyphs)||!h.glyphs.length||h.glyphs.length>96)continue;
      seen.add(key);hypotheses.push(h);if(hypotheses.length>=maxVisualHypotheses)break;
    }
    const coverage=analyzeOcrSpatialCoverage(imageData,ocrReads,{...options,scaleX,scaleY});
    const perRead=[];
    const visualReadHypotheses=hypotheses.filter(h=>typeof h.text==="string"&&h.text.trim()).map(h=>({
      text:h.text,displayText:h.displayText??h.text,complete:h.complete===true&&h.unknownGlyphs===0,
      assemblyComplete:h.complete===true&&h.unknownGlyphs===0,
      source:"standalone-visual-hypothesis",localReconstruction:false,ranked:false,
      visualPathId:h.pathId??null,visualScore:h.visualScore??null,ocrPsm:null,
      uncertain:true,exactEncodingConfirmed:false,
      segments:(h.glyphs??[]).map((g,index)=>({text:g.text??null,source:"visual-glyph",bounds:g.bounds,
        separatorBefore:g.gapBefore?.text??null,separatorSource:"visual-spacing-hypothesis",
        choice:{source:"visual-glyph",text:g.text??null,glyphIndex:index,color:g.color??null,
          colorSupport:g.colorSupport??null,candidate:g.candidate??null,collectionEvidence:g.collectionEvidence??null,
          unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false}}))}));
    let combinationBudgetExhausted=false,generated=0;
    for(let ri=0;ri<ocrReads.length;ri++){
      const read=ocrReads[ri],spatial=coverage.reads[ri],
        tokens=spatial.symbolBoxes.length?spatial.symbolBoxes:spatial.wordBoxes;
      const rawReadText=String(read?.text??read?.data?.text??"");
      const standaloneRead=rawReadText?{text:rawReadText,displayText:rawReadText,complete:false,
        assemblyComplete:false,spatiallyCovered:Boolean(spatial.geometryAvailable&&spatial.inkCoverage===1),
        source:"standalone-ocr-read",localReconstruction:false,ranked:false,visualPathId:null,visualScore:null,
        ocrPsm:spatial.psm,uncertain:true,exactEncodingConfirmed:false,
        segments:[{text:rawReadText,source:"standalone-ocr-read",bounds:null,separatorBefore:"",
          choice:{text:rawReadText,source:"standalone-ocr-read",psm:spatial.psm,confidence:confidenceOf(read),
            unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false}}]}:null;
      if(!spatial.geometryAvailable||!tokens.length){
        const candidates=standaloneRead?[standaloneRead]:[];
        perRead.push({psm:spatial.psm,coverage:spatial,candidates,localCandidates:[],standaloneRead,
          reason:"ocr-box-geometry-unavailable"});
        continue;
      }
      const visualCandidates=[];
      let readCombinationBudgetExhausted=false;
      for(const h of hypotheses){
        const glyphs=h.glyphs;
        const owners=Array(glyphs.length).fill(null),assignments=tokens.map(()=>[]);
        const boxes=tokens.map(t=>t.bounds);
        for(let gi=0;gi<glyphs.length;gi++){
          const g=glyphs[gi],b=g.correctedBounds??g.bounds;
          if(!b||![b.x0,b.x1,b.y0,b.y1].every(Number.isFinite)||b.x1<=b.x0||b.y1<=b.y0)continue;
          const area=(b.x1-b.x0)*(b.y1-b.y0),cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2;
          const matches=boxes.map((q,ti)=>{
            const iw=Math.max(0,Math.min(b.x1,q.x1)-Math.max(b.x0,q.x0));
            const ih=Math.max(0,Math.min(b.y1,q.y1)-Math.max(b.y0,q.y0));
            let ratio=area?iw*ih/area:0;
            if(cx>=q.x0&&cx<=q.x1&&cy>=q.y0&&cy<=q.y1)ratio=Math.max(ratio,0.5);
            return {ti,ratio};
          }).filter(v=>v.ratio>=minGlyphOverlap).sort((a,b)=>b.ratio-a.ratio||a.ti-b.ti);
          if(matches.length&&!(matches.length>1&&matches[0].ratio-matches[1].ratio<0.05)){
            owners[gi]=matches[0].ti;assignments[matches[0].ti].push(gi);
          }
        }
        const events=[];
        let cursor=0;const rawText=String(read?.text??read?.data?.text??"");
        const tokenReadOrder=tokens.map((t,ti)=>{
          let at=rawText.indexOf(t.text,cursor);
          if(at<0)at=rawText.indexOf(t.text);
          const end=at<0?-1:at+t.text.length;
          if(end>cursor)cursor=end;
          return {ti,at,end};
        });
        function rawSeparator(prevIndex,nextIndex){
          if(prevIndex==null)return "";
          const before=tokenReadOrder[prevIndex],after=tokenReadOrder[nextIndex];
          if(!before||!after||before.end<0||after.at<before.end)return null;
          const between=rawText.slice(before.end,after.at);
          return /\s/u.test(between)?between:"";
        }
        for(let ti=0;ti<tokens.length;ti++){
          const token=tokens[ti],indices=assignments[ti].slice().sort((a,b)=>a-b);
          if(!indices.length){
            events.push({kind:"unanchored-ocr-token",bounds:token.bounds,tokenIndex:ti,separatorBefore:null,
              choices:[{text:null,source:"unanchored-ocr",psm:spatial.psm,confidence:token.confidence??null,ocrText:token.text}],
              ocrText:token.text,provenance:{kind:token.kind,psm:spatial.psm,confidence:token.confidence??null}});
            continue;
          }
          const variants=localWordVisualVariants(glyphs,indices,8,maxGlyphChoices);
          const firstIndex=indices[0],firstGlyph=glyphs[firstIndex];
          const visualBounds={x0:Math.min(...indices.map(i=>(glyphs[i].correctedBounds??glyphs[i].bounds).x0)),
            x1:Math.max(...indices.map(i=>(glyphs[i].correctedBounds??glyphs[i].bounds).x1)),
            y0:Math.min(...indices.map(i=>(glyphs[i].correctedBounds??glyphs[i].bounds).y0)),
            y1:Math.max(...indices.map(i=>(glyphs[i].correctedBounds??glyphs[i].bounds).y1))};
          const separator=firstIndex===0?"":(typeof firstGlyph.gapBefore?.text==="string"?firstGlyph.gapBefore.text:null);
          const tokenGraphemes=graphemes(String(token.text??""));
          const containsRightToLeft=tokenGraphemes.some(value=>Array.from(value).some(ch=>{
            const cp=ch.codePointAt(0);
            return (cp>=0x0590&&cp<=0x08ff)||(cp>=0xfb1d&&cp<=0xfdff)||
              (cp>=0xfe70&&cp<=0xfeff)||(cp>=0x1ee00&&cp<=0x1eeff);
          }));
          const leftToRightGeometry=indices.every((gi,n)=>{
            if(n===0)return true;
            const prior=glyphs[indices[n-1]].correctedBounds??glyphs[indices[n-1]].bounds;
            const current=glyphs[gi].correctedBounds??glyphs[gi].bounds;
            return prior&&current&&(prior.x0+prior.x1)<(current.x0+current.x1);
          });
          if(tokenGraphemes.length===indices.length&&!containsRightToLeft&&leftToRightGeometry){
            // Tesseract supplies word boxes much more often than symbol boxes.
            // If, and only if, the visual path has a one-to-one ordered glyph
            // count for that word, project the word's graphemes onto those
            // glyph regions. These are explicit alignment hypotheses, not
            // character-level OCR boxes.
            for(let ci=0;ci<indices.length;ci++){
              const gi=indices[ci],glyph=glyphs[gi],bounds=glyph.correctedBounds??glyph.bounds;
              const grapheme=tokenGraphemes[ci];
              const localChoices=localVisualGlyphChoices(glyph,maxGlyphChoices);
              const alignmentMethod=token.kind==="symbol"?"tesseract-symbol-box":
                "equal-word-grapheme-and-visual-glyph-count";
              const ocrSource=token.kind==="symbol"?"ocr-symbol":"ocr-word-character-projection";
              const choices=[{text:grapheme,source:ocrSource,psm:spatial.psm,
                ocrTokenConfidence:token.confidence??null,
                confidenceLevel:token.kind==="symbol"?"symbol":"word",
                tokenIndex:ti,graphemeIndex:ci,ocrTokenText:token.text,
                ocrTokenBounds:token.bounds,alignmentMethod,
                visualGlyphIndices:[gi],visualBounds:bounds,color:glyph.color??null,
                colorSupport:glyph.colorSupport??null,colorEvidenceSource:"aligned-visual-glyph-hypothesis",
                comparison:localChoices[0]?.text?{exact:localChoices[0].text===grapheme,
                  canonicalEquivalent:localChoices[0].text.normalize("NFC")===grapheme.normalize("NFC"),
                  uncertain:true,exactEncodingConfirmed:false}:null,
                unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false}];
              for(const choice of localChoices)if(!choices.some(c=>c.text===choice.text))
                choices.push({text:choice.text,source:choice.source,pathId:h.pathId??null,
                  visualScore:h.visualScore??null,visualGlyphIndices:[gi],
                  glyphEvidence:[{index:gi,text:choice.text,source:choice.source,score:choice.score,
                    collection:choice.collection,font:choice.font,color:glyph.color??null,
                    colorSupport:glyph.colorSupport??null,bounds}],
                  color:glyph.color??null,colorSupport:glyph.colorSupport??null,
                  unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false});
              const charSeparator=ci>0?"":separator;
              events.push({kind:"ocr-region",bounds,ocrBounds:token.bounds,visualBounds:bounds,
                visualGlyphIndices:[gi],tokenIndex:ti,tokenCharacterIndex:ci,
                tokenCharacterCount:indices.length,separatorBefore:charSeparator,
                separatorSource:ci>0?"ocr-word-token-interior":"visual-gap-hypothesis",
                choices,ocrText:grapheme,ocrTokenText:token.text,
                provenance:{kind:token.kind,psm:spatial.psm,confidence:token.confidence??null,
                  visualPathId:h.pathId??null,visualScore:h.visualScore??null,
                  alignmentMethod,
                  tokenIndex:ti,graphemeIndex:ci,graphemeCount:indices.length}});
            }
            continue;
          }
          const choices=[{text:token.text,source:token.source,psm:spatial.psm,confidence:token.confidence??null,
            bounds:token.bounds,visualGlyphIndices:indices,visualBounds,visualVariants:variants,
            unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false,
            comparison:variants[0]?.text?{exact:variants[0].text===token.text,
              canonicalEquivalent:variants[0].text.normalize("NFC")===token.text.normalize("NFC"),
              uncertain:true,exactEncodingConfirmed:false}:null,
            alignmentMethod:containsRightToLeft?"whole-word-region-rtl-order-not-projected":
              tokenGraphemes.length===indices.length?"whole-word-region-nonmonotonic-glyph-order":
                "whole-word-region-grapheme-count-mismatch"}];
          for(const variant of variants)if(variant.text&& !choices.some(c=>c.text===variant.text))
            choices.push({text:variant.text,source:"visual-glyph-run",pathId:h.pathId??null,
              visualScore:h.visualScore??null,visualGlyphIndices:indices,glyphEvidence:variant.glyphEvidence,
              unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false});
          events.push({kind:"ocr-region",bounds:token.bounds,visualBounds,visualGlyphIndices:indices,
            tokenIndex:ti,separatorBefore:separator,choices,ocrText:token.text,
            provenance:{kind:token.kind,psm:spatial.psm,confidence:token.confidence??null,
              visualPathId:h.pathId??null,visualScore:h.visualScore??null}});
        }
        for(let gi=0;gi<glyphs.length;gi++)if(owners[gi]===null){
          const g=glyphs[gi],b=g.correctedBounds??g.bounds,choices=localVisualGlyphChoices(g,maxGlyphChoices)
            .map(c=>({text:c.text,source:c.source,pathId:h.pathId??null,visualScore:h.visualScore??null,
              candidateScore:c.score,collection:c.collection,font:c.font,bounds:b,
              glyphIndex:gi,color:g.color??null,colorSupport:g.colorSupport??null,unicodeIdentity:"unconfirmed",
              uncertain:true,exactEncodingConfirmed:false}));
          if(!choices.length)choices.push({text:null,source:"unresolved-visual-glyph",pathId:h.pathId??null,
            bounds:b,glyphIndex:gi,color:g.color??null,colorSupport:g.colorSupport??null,
            unicodeIdentity:"unconfirmed",uncertain:true,exactEncodingConfirmed:false});
          events.push({kind:"visual-only-glyph",bounds:b,visualGlyphIndices:[gi],
            separatorBefore:gi===0?"":(typeof g.gapBefore?.text==="string"?g.gapBefore.text:null),choices,
            provenance:{kind:"visual-segmentation-hypothesis",pathId:h.pathId??null,visualScore:h.visualScore??null}});
        }
        events.sort((a,b)=>a.bounds.y0-b.bounds.y0||a.bounds.x0-b.bounds.x0||
          (a.kind==="ocr-region"?-1:1));
        // Preserve OCR spacing when adjacent recognized words provide it; use
        // the visual spacing hypothesis only where no OCR word boundary exists.
        let priorToken=null;
        for(const event of events){
          if(event.kind==="ocr-region"){
            if(Number.isInteger(event.tokenCharacterIndex)&&event.tokenCharacterIndex>0){
              event.separatorBefore="";event.separatorSource="ocr-word-token-interior";
              continue;
            }
            const sep=rawSeparator(priorToken,event.tokenIndex);
            if(priorToken===null&&event.visualGlyphIndices?.[0]!==0){
              event.separatorSource="visual-gap-hypothesis";
            }else if(sep!==null){event.separatorBefore=sep;event.separatorSource="ocr-raw-text";}
            else event.separatorSource="visual-gap-hypothesis";
            priorToken=event.tokenIndex;
          }else event.separatorSource="visual-gap-hypothesis";
        }
        // Ink outside OCR boxes must be accounted for by a visual glyph box or
        // remain an explicit unknown portion in every assembled candidate.
        for(const miss of spatial.ignoredRegions){
          const hits=glyphs.some(g=>{
            const b=g.correctedBounds??g.bounds;
            return b&&Math.max(b.x0,miss.bounds.x0)<Math.min(b.x1,miss.bounds.x1)&&
              Math.max(b.y0,miss.bounds.y0)<Math.min(b.y1,miss.bounds.y1);
          });
          if(!hits)events.push({kind:"unlocated-ink",bounds:miss.bounds,separatorBefore:null,
            separatorSource:null,choices:[{text:null,source:"unlocated-image-ink",foregroundPixels:miss.foregroundPixels,
              bounds:miss.bounds,uncertain:true,exactEncodingConfirmed:false}],
            provenance:{kind:"coverage-gap",foregroundPixels:miss.foregroundPixels}});
        }
        events.sort((a,b)=>a.bounds.y0-b.bounds.y0||a.bounds.x0-b.bounds.x0);
        let states=[{parts:[]}];
        for(const event of events){
          const buckets=event.choices.map(()=>[]);
          const perChoiceLimit=Math.max(1,Math.ceil(maxCombinations/Math.max(1,event.choices.length)));
          let overflow=false;
          for(let choiceIndex=0;choiceIndex<event.choices.length;choiceIndex++){
            const choice=event.choices[choiceIndex];
            for(const state of states){
              if(buckets[choiceIndex].length>=perChoiceLimit){overflow=true;break;}
              buckets[choiceIndex].push({parts:[...state.parts,{text:choice.text,separatorBefore:event.separatorBefore,
                separatorSource:event.separatorSource??null,source:choice.source,choice,eventKind:event.kind,
                bounds:event.bounds,ocrText:event.ocrText??null,provenance:event.provenance}]});
            }
          }
          // Keep the source alternatives represented round-robin. Reaching the
          // cap prunes branches, but never stops assembly before later regions.
          const next=[];
          for(let offset=0;next.length<maxCombinations;offset++){
            let added=false;
            for(const bucket of buckets)if(offset<bucket.length){
              next.push(bucket[offset]);added=true;
              if(next.length>=maxCombinations)break;
            }
            if(!added)break;
          }
          if(overflow||buckets.reduce((n,b)=>n+b.length,0)>maxCombinations||
             buckets.some(b=>b.length<states.length)){
            combinationBudgetExhausted=true;readCombinationBudgetExhausted=true;
          }
          states=next;
        }
        for(const state of states){
          const allText=state.parts.every(p=>typeof p.text==="string");
          const allSeparators=state.parts.every((p,i)=>i===0||typeof p.separatorBefore==="string");
          const mapped=tokens.every((_,ti)=>assignments[ti].length>0);
          const displayText=state.parts.map((p,i)=>(i&&typeof p.separatorBefore==="string"?p.separatorBefore:"")+
            (typeof p.text==="string"?p.text:"�")).join("");
          const textValue=allText&&allSeparators?state.parts.map((p,i)=>(i? p.separatorBefore:"")+p.text).join(""):null;
          const hasBudgetWarning=visual?.diagnostics?.budgetExhausted===true;
      const assemblyComplete=Boolean(textValue!==null&&mapped&&h.complete===true&&!hasBudgetWarning&&
        events.every(e=>e.kind!=="unlocated-ink"&&e.kind!=="unanchored-ocr-token"));
      visualCandidates.push({text:textValue,displayText,segments:state.parts,visualPathId:h.pathId??null,
            source:"local-region-assembly",visualScore:h.visualScore??null,visualComplete:h.complete===true,ocrPsm:spatial.psm,
            ocrCoverage:spatial.inkCoverage,ocrIgnoredInkPixels:spatial.ignoredInkPixels,
            unanchoredOcrTokens:tokens.length-assignments.filter(x=>x.length).length,
            complete:assemblyComplete,assemblyComplete,
            uncertain:true,exactEncodingConfirmed:false,ranked:false});
          generated++;if(visualCandidates.length>=maxCombinations){
            combinationBudgetExhausted=true;readCombinationBudgetExhausted=true;break;
          }
        }
        if(visualCandidates.length>=maxCombinations)break;
      }
      for(const candidate of visualCandidates){
        candidate.alternativesTruncated=readCombinationBudgetExhausted;
        candidate.searchExhaustive=!readCombinationBudgetExhausted;
      }
      const candidates=[...(standaloneRead?[standaloneRead]:[]),...visualCandidates];
      perRead.push({psm:spatial.psm,coverage:spatial,candidates,localCandidates:visualCandidates,standaloneRead,
        reason:visualCandidates.length?"local-regions-combined":hypotheses.length?"no-geometry-aligned-visual-path":"no-visual-hypothesis"});
    }
    return {text:null,uncertain:true,exactEncodingConfirmed:false,method:"local-ocr-visual-evidence-v1",
      candidates:[...visualReadHypotheses,...perRead.flatMap(r=>r.candidates)],reads:perRead,
      diagnostics:{hypothesisCount:hypotheses.length,standaloneVisualHypothesisCount:visualReadHypotheses.length,
        ocrReadCount:ocrReads.length,generated,
        maxVisualHypotheses,maxCombinations,maxGlyphChoices,combinationBudgetExhausted,
        warnings:["experimental-local-reconstruction","scores-not-calibrated","source-provenance-preserved",
          ...(!hypotheses.length?["no-visual-hypotheses"]:[]),...(combinationBudgetExhausted?["local-combination-budget-exhausted"]:[])]}};
  }

  // Compare hypotheses from DIFFERENT masks outside the same-foreground lattice.
  // Reference core coverage and overwide boxes are heuristic evidence, not truth.
  function rankNameMaskEvidence(reference, profiles, capHeight=24){
    if(!reference?.mask||!Number.isFinite(capHeight)||capHeight<=0||
      !Array.isArray(profiles)||!profiles.length||profiles.length>3)throw new TypeError("Invalid mask evidence");
    const referencePixels=reference.mask.reduce((n,v)=>n+v,0);
    const ids=new Set();
    const ranked=profiles.map(profile=>{
      if(typeof profile.id!=="string"||!profile.id||ids.has(profile.id)||profile.prepared?.mask?.length!==reference.mask.length||
        profile.prepared.width!==reference.width||profile.prepared.height!==reference.height)throw new TypeError("Incompatible mask evidence");
      ids.add(profile.id);
      const h=profile.result?.preferredHypothesis;
      const intersection=reference.mask.reduce((n,v,i)=>n+v*profile.prepared.mask[i],0);
      const retention=referencePixels?intersection/referencePixels:null;
      let weightedWide=0,area=0;
      for(const g of h?.glyphs??[]){
        const b=g.correctedBounds??g.bounds,w=b.x1-b.x0,boxArea=w*(b.y1-b.y0);
        area+=boxArea;
        weightedWide+=Math.max(0,Math.min(1,w/capHeight-1.2))*boxArea;
      }
      const widePenalty=area?weightedWide/area:0;
      const rankScore=h&&Number.isFinite(h.score)&&h.glyphs?.length?
        h.score-0.35*(1-(retention??1))-0.15*widePenalty:null;
      return {id:profile.id,foregroundPixels:profile.prepared.diagnostics.foreground,referencePixels,intersection,
        coreRetention:retention,widePenalty,rankScore,hypothesis:h??null,complete:h?.complete??false,
        warnings:profile.result?.diagnostics?.warnings??[]};
    }).sort((a,b)=>(b.rankScore??-Infinity)-(a.rankScore??-Infinity));
    return {text:null,uncertain:true,exactEncodingConfirmed:false,
      preferredProfile:ranked.find(p=>p.rankScore!==null)?.id??null,
      preferredHypothesis:ranked.find(p=>p.rankScore!==null)?.hypothesis??null,ranked,
      diagnostics:{method:"multi-mask-evidence-v2",referencePixels,coverageWeight:0.35,wideWeight:0.15,
        warnings:["cross-mask-ranking-experimental","scores-not-calibrated",...(!referencePixels?["empty-reference-core"]:[])]}};
  }

  function analyzeNameMaskHypotheses(imageData,collections,ocrReads=[],options={}){
    // Fixed profiles for a controlled benchmark; caller must explicitly confirm margins.
    const {maskStrategy,threshold,localThresholdFloor,coreFraction,coreRadius,...common}=options;
    const definitions=[
      {id:"sensitive",options:{...common,maskStrategy:"local-background",localThresholdFloor:24}},
      {id:"core",options:{...common,maskStrategy:"adaptive-core",localThresholdFloor:24,coreFraction:0.75,coreRadius:7}},
      {id:"selective",options:{...common,threshold:120}}
    ];
    const profiles=definitions.map(d=>({id:d.id,prepared:prepareIdentityMask(imageData,d.options),
      result:analyzeNameCandidates(imageData,collections,ocrReads,d.options)}));
    const reference=profiles[1].prepared;
    const ranked=rankNameMaskEvidence(reference,profiles,options.anchors?.capHeight??options.capHeight??24);
    return {...ranked,profiles:profiles.map(p=>({id:p.id,maskDiagnostics:p.prepared.diagnostics,result:p.result}))};
  }


  // Comparison keys are diagnostic only. Never use them as returned names.
  function compareNameUnicode(left,right){
    if(typeof left!=="string"||typeof right!=="string"||[left,right].some(v=>Array.from(v).length>256))
      throw new TypeError("Invalid Unicode name comparison");
    const fold=v=>v.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
    const a=graphemes(left),b=graphemes(right);
    const groups=["O0ОΟ","AАΑ","PРΡ","BВΒ","CСϹ","EЕΕ","HНΗ","KКΚ","MМΜ","TТΤ","XХΧ","YУΥ","I1lІΙ","oоο°ø","SЅ","sѕ"];
    const scalars=v=>Array.from(v,c=>"U+"+c.codePointAt(0).toString(16).toUpperCase().padStart(4,"0"));
    const differences=[];
    if(a.length===b.length)for(let i=0;i<a.length;i++){
      if(a[i]===b[i])continue;
      const x=a[i],y=b[i];
      const kind=x.normalize("NFC")===y.normalize("NFC")?"canonical-equivalent":
        fold(x)===fold(y)?"case-or-marks":
        groups.some(g=>Array.from(g).includes(x)&&Array.from(g).includes(y))?"visual-neighbors":"different";
      differences.push({index:i,left:x,right:y,leftCodepoints:scalars(x),rightCodepoints:scalars(y),kind});
    }
    const scriptSummary=v=>["Latin","Greek","Cyrillic","Hebrew","Arabic"].filter(s=>new RegExp("\\p{Script="+s+"}","u").test(v));
    return {exact:left===right,canonicalEquivalent:left.normalize("NFC")===right.normalize("NFC"),
      caseMarkEquivalent:fold(left)===fold(right),spaceEquivalent:left.replace(/\s/gu,"")===right.replace(/\s/gu,""),
      positionalComparison:a.length===b.length,differences,leftScripts:scriptSummary(left),rightScripts:scriptSummary(right),
      uncertain:true,exactEncodingConfirmed:false};
  }

  // Independent source arbitration. V3 hypotheses are supplied intact, not
  // rescored as if OCR confidence and template similarity were comparable.
  function arbitrateNameEvidence(ocrReads,visualResult,options={}){
    const policy=options.policy??"fallback";
    const weakConfidence=options.weakConfidence??40;
    if(!["fallback","contextual"].includes(policy)||!Number.isFinite(weakConfidence)||weakConfidence<0||weakConfidence>100||
      !Array.isArray(ocrReads)||ocrReads.length>4)throw new TypeError("Invalid arbitration settings");
    const seen=new Set(), candidates=new Map();
    function add(text,source){
      if(typeof text!=="string"||!text.trim()||Array.from(text).length>256)return;
      if(!candidates.has(text))candidates.set(text,{text,sources:[]});
      candidates.get(text).sources.push(source);
    }
    const reads=ocrReads.map(r=>{
      if(!r||![7,11].includes(r.psm)||seen.has(r.psm)||typeof r.text!=="string"||Array.from(r.text).length>256||
        (r.confidence!=null&&(!Number.isFinite(r.confidence)||r.confidence<0||r.confidence>100)))throw new TypeError("Invalid OCR evidence");
      seen.add(r.psm);
      // Preserve raw OCR separately. Whitespace cleanup matches the V3 comparison.
      const text=r.text.replace(/\s+/gu," ").trim();
      const read={psm:r.psm,rawText:r.text,text,confidence:r.confidence??null};
      add(text,{kind:"ocr",psm:r.psm,confidence:read.confidence});return read;
    });
    const h=visualResult?.preferredHypothesis??null;
    const validVisual=h&&typeof h.text==="string"&&h.text.trim()&&Array.from(h.text).length<=256&&
      h.complete===true&&h.unknownGlyphs===0&&Number.isFinite(h.visualScore)&&h.visualScore>=0&&h.visualScore<=1&&
      !visualResult.diagnostics?.budgetExhausted;
    const selectedProfile=visualResult?.ranked?.find(p=>p.id===visualResult.preferredProfile);
    const retention=selectedProfile?.coreRetention??null;
    if(h?.text)add(h.text,{kind:"hybrid",profile:visualResult.preferredProfile??null,pathId:h.pathId??null,
      visualScore:h.visualScore??null,complete:h.complete===true,coreRetention:retention});
    for(const p of (visualResult?.ranked??[]).slice(0,3)){
      const q=p.hypothesis;if(q?.text)add(q.text,{kind:"mask-alternative",profile:p.id,score:p.rankScore??null});
    }
    for(const q of (visualResult?.hypotheses??[]).slice(0,12))
      if(q?.text)add(q.text,{kind:"hybrid-alternative",pathId:q.pathId??null,score:q.score??null});
    const usable=reads.filter(r=>r.text).sort((a,b)=>(b.confidence??-1)-(a.confidence??-1)||b.psm-a.psm);
    const best=usable[0]??null;
    let preferred=best?.text??null, source=best?"ocr":null, reason=best?"nonempty-ocr":"no-readable-source";
    const warnings=["experimental-source-arbitration","scores-not-calibrated"];
    if(usable.length===2&&usable[0].text!==usable[1].text)warnings.push("ocr-reads-disagree");
    if(!best&&validVisual){preferred=h.text;source="hybrid";reason="ocr-empty-visual-fallback";}
    // Optional development policy: keep decorative evidence when only case/
    // marks differ, or prefer a complete visual reading over TWO weak OCR reads.
    // These are hypotheses, not acceptance thresholds. Missing confidence
    // and a single nonempty OCR read cannot trigger the weak-pair rule.
    if(best&&validVisual&&policy==="contextual"&&Number.isFinite(retention)&&retention>=0.8){
      const diff=compareNameUnicode(best.text,h.text);
      const markCount=s=>Array.from(s.normalize("NFD")).filter(c=>/\p{M}/u.test(c)).length;
      if(usable.length===2&&usable.every(r=>r.text===best.text)&&!diff.exact&&diff.caseMarkEquivalent&&
        markCount(h.text)>markCount(best.text)&&h.visualScore>=0.90&&retention>=0.9){
        preferred=h.text;source="hybrid";reason="decorative-mark-hypothesis";
      }else if(usable.length===2&&usable.every(r=>r.confidence!==null&&r.confidence<weakConfidence)&&h.visualScore>=0.88){
        preferred=h.text;source="hybrid";reason="two-weak-ocr-reads";
      }
    }
    const preferredHypothesis=preferred===null?null:{...candidates.get(preferred),source,reason,
      // Never transfer visual colors or positions to a conflicting OCR string.
      visualGlyphs:validVisual&&preferred===h.text?h.glyphs??null:null};
    const alternatives=[...candidates.values()].filter(c=>c.text!==preferred).map(c=>({...c,
      comparison:preferred===null?null:compareNameUnicode(preferred,c.text)}));
    return {text:null,uncertain:true,exactEncodingConfirmed:false,policy,preferredHypothesis,alternatives,ocrReads:reads,
      diagnostics:{reason,warnings,visualEligible:!!validVisual,coreRetention:retention,weakConfidence}};
  }

  function arbitrateNameMaskResult(ocrReads,result,options={}){
    const chosen=result?.profiles?.find(p=>p.id===result.preferredProfile)?.result;
    return arbitrateNameEvidence(ocrReads,{...result,hypotheses:chosen?.hypotheses??[],
      diagnostics:{...result?.diagnostics,budgetExhausted:result?.profiles?.some(p=>p.result.diagnostics.budgetExhausted)??true}},options);
  }

    return { analyzeRegion, arbitrateReads, colorSegments, dominantColor, normalizeName, normalizeRect, graphemes, prepareIdentityMask, createGlyphLibrary, analyzeGlyphCandidates, compareGlyphSegmentations, compareLineShears, describeGlyphLayout, compareGlyphCollections, describeCompositeSequence, compareCompositeGlyph, proposeMarkAttachments, inspectTraversingStrokes, compareTraversingGlyph, reconstructNameHypotheses, analyzeNameCandidates, analyzeNameRegion, rankNameMaskEvidence, analyzeNameMaskHypotheses, describeGlyphMorphology, inspectGlyphExtent, proposeTargetedCuts, targetedNamePath, compareNameUnicode, arbitrateNameEvidence, arbitrateNameMaskResult, analyzeOcrSpatialCoverage, reconstructLocalNameEvidence };
});
