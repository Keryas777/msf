# LoSP Comics

LoSP Comics is a centrally managed, remote library inside LoSP Media. The player reads only comics published to the shared catalog. It has no player-side file picker, personal import flow, or local library.

## Player

- Remote catalog and covers are served through the protected LoSP Media API.
- Search, categories, collections, series, volumes, issue order, favorites, read/unread status, continue reading, and next issue.
- A detailed comic sheet opens before reading and shows only available metadata; the main action changes between Read, Resume, and Read again. The immersive reader starts with controls hidden, supports center tap or long press to show them, horizontal page turns, pinch zoom, double tap, and pan. Secondary controls stay in a compact panel.
- Published CBZ/ZIP pages use a remote index and individual HTTP Range requests. Pages load on demand; the reader coalesces duplicate page requests, keeps a five-page in-memory LRU, and revokes off-screen page URLs so iPhone/iPad memory stays bounded.
- Remote PDF uses PDF.js and the protected media Range route. Remote EPUB is opened by epub.js from a temporary in-memory download.
- A player never receives admin-only catalog entries. Media visibility checks remain on the shared Worker.
- Progress, favorites, and bookmarks are stored in a per-verified-user state record by the shared Worker. A local per-device copy remains available when the state route is temporarily unreachable.

## Administration

The protected “admin” area is visible only after the server confirms the administrator permission. Imports, previews, metadata changes, publication, and deletion use the existing server-checked admin routes.

- Batch selection for CBZ/ZIP, CBR, CB7/7z, PDF, and EPUB, with local preview before upload.
- Four profiles: original, high, balanced, and storage. Existing CBZ/ZIP is uploaded unchanged in the original profile. CBR/CB7 is repacked to CBZ without image re-encoding in that profile.
- High, balanced, and storage profiles use 3,600 px/96%, 2,400 px/90%, and 1,600 px/84% settings. The browser compares JPEG and WebP candidates and keeps the smaller one only when it is also smaller than the source page; otherwise the original image bytes and resolution are kept. After import, the admin status reports measured source and output sizes.
- Import uploads only the final selected rendition. Originals on the administrator’s device are not modified, and an additional remote original copy is not required.
- The first archive page or first PDF page is offered as a generated cover. The administrator can replace it before or after upload. EPUB covers are extracted when the file contains a declared cover. Comic metadata includes illustrators and page count; the page count is extracted from image archives and can be corrected by an administrator.
- New media is private to administrators until an administrator publishes it to the group.

## Shared service

The common Worker on LoSP Media PR #806 accepts CBZ/ZIP/PDF/EPUB comics and exposes the verified-user state endpoint used for progress, favorites, and bookmarks. The state record is keyed from the verified Access identity; the client cannot provide another user's identity. Only comic IDs visible to that identity are accepted in the state.

CBR/CB7 are administrator-side inputs and are published as a single optimized CBZ rendition. The player does not download the full CBZ to open a page; it requests individual ranges.

## Processing limits

CBR/CB7 admin preview uses libarchive-wasm and the browser’s local storage for extracted pages. Existing archive safety limits apply: 192 MiB compressed, 32 MiB per extracted page, 512 MiB extracted total, and 2,500 pages for generated CBZ. The local CBZ writer is limited to classic ZIP (no ZIP64) and a 256 MiB output. EPUB is fetched temporarily in memory before opening and is not retained as a personal player library.


## Licensed preview sample

The existing private sample is documented as a one-page French excerpt from *Pepper&Carrot*, episode 16, under CC BY 4.0. That explains a one-page count in the stored sample: it is not the complete episode. The repository does not contain the stored CBZ bytes, so the linked artwork, transparency, compression, and server response of the object currently in R2 cannot be verified from source alone.

For a functional multi-page preview, use the official episode 16 page’s ready-to-use French “illustration + text” raster renders for pages 1–6, plus its original cover. The source page separates these composed renders from “text only” and “illustration only” assets, and documents CC BY 4.0. Do not use the raw SVG text layer as the page image. The private R2 object still needs to be replaced and inspected through the protected administrator flow before that replacement can be called complete: https://www.peppercarrot.com/fr/article496/episode-16-the-boiling-point