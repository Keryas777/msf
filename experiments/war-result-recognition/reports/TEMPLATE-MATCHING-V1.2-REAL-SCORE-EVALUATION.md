# Template Matching V1.2 — evaluation on the iPhone score corpus

This report records the local reproduction of the ten score fields from `msf-template-matching-isolation-diagnostics.json`. The original JSON and its RGBA rasters are deliberately not stored in the repository.

## Reproduce

From the repository root, provide the original diagnostics export as the first argument and an optional report destination as the second:

```sh
node experiments/war-result-recognition/scripts/evaluate-score-mask-strategies.mjs \
  /path/to/msf-template-matching-isolation-diagnostics.json \
  experiments/war-result-recognition/reports/template-matching-v1-2-real-score-evaluation.json
```

The script loads the repository’s real score-mask implementation, locator and Template Matching engine, then verifies the SHA-256 and 88-reference count of the permanent library. It ranks the native masks against the score corpus with the source capture excluded. The confirmed values are applied only after ranking to calculate evaluation metrics. The script fails if the recorded library or headline recognition results differ.

## Inputs and implementation

| Item | Reference |
| --- | --- |
| Input export | 1,257,228 bytes; SHA-256 `a073999dccae6db4be025358df088e1c04b0944402823df1c0f7aa8b7f39b6bb` |
| Fields | 10 score fields from 5 captures; 60 physical positions |
| Matcher | `docs/war-results-template-matching.js` v1.0.0; SHA-256 `627f6332c1cc73b5552bd7706dbb1028b9322fbe9be139568b49e2e71cb26848` |
| Mask implementation evaluated | SHA-256 `aa509298bdecb67d1b8975773d6428137decad678281faeedd5de96ae40689f9` |
| Permanent library | 88 references; SHA-256 `c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af` |
| Matcher options | Native representation; scores corpus; leave-one-capture-out; one-pixel shift tolerance |
| Thresholds | 0.025, 0.020, 0.015, 0.010 and 0.005 |

## Results

Each row covers 60 positions. “Best correct” counts the top-ranked digit before applying the separation threshold; “accepted” counts decisions made at that threshold. Field exactness is calculated after abstentions are reconstructed as `?`.

| Mask strategy | Threshold | Isolated | Best correct | Accepted | Accepted errors | Abstentions | Exact scores |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current | 0.025 | 54/60 | 54/54 | 46 | 0 | 14 | 1/10 |
| Current | 0.020 | 54/60 | 54/54 | 49 | 0 | 11 | 4/10 |
| Current | 0.015 | 54/60 | 54/54 | 53 | 0 | 7 | 8/10 |
| Current | 0.010 | 54/60 | 54/54 | 54 | 0 | 6 | 8/10 |
| Current | 0.005 | 54/60 | 54/54 | 54 | 0 | 6 | 8/10 |
| Green + Otsu | 0.025 | 60/60 | 60/60 | 50 | 0 | 10 | 2/10 |
| Green + Otsu | 0.020 | 60/60 | 60/60 | 55 | 0 | 5 | 5/10 |
| Green + Otsu | 0.015 | 60/60 | 60/60 | 60 | 0 | 0 | 10/10 |
| Green + Otsu | 0.010 | 60/60 | 60/60 | 60 | 0 | 0 | 10/10 |
| Green + Otsu | 0.005 | 60/60 | 60/60 | 60 | 0 | 0 | 10/10 |
| Adaptive | 0.025 | 60/60 | 60/60 | 53 | 0 | 7 | 3/10 |
| Adaptive | 0.020 | 60/60 | 60/60 | 56 | 0 | 4 | 6/10 |
| Adaptive | 0.015 | 60/60 | 60/60 | 60 | 0 | 0 | 10/10 |
| Adaptive | 0.010 | 60/60 | 60/60 | 60 | 0 | 0 | 10/10 |
| Adaptive | 0.005 | 60/60 | 60/60 | 60 | 0 | 0 | 10/10 |

At 0.025 and 0.020, the adaptive strategy has the highest coverage of the three. At 0.015, both alternate strategies recover all six Athena glyphs while preserving the other 54 score glyphs; all 60 top candidates match the confirmed values, with zero accepted errors and ten exact scores. These measurements describe only this five-capture corpus. They do not establish precision on new captures or a production threshold.

Median per-field timings on this Node runner were 1.61 ms extraction / 15.02 ms matching (current), 4.09 / 18.40 ms (green + Otsu), and 3.65 / 19.16 ms (adaptive). Browser and iPhone timings differ. Full per-position rankings, similarities, gaps, threshold decisions and timings are in the adjacent compact JSON report.
