# LoSP Comics

LoSP Comics is a centrally managed, remote library inside LoSP Media. The player reads only comics published to the shared catalog. It has no player-side file picker, personal import flow, or local library.

## Player

- Remote catalog and covers are served through the protected LoSP Media API.
- Search, categories, collections, series, volumes, issue order, favorites, read/unread status, continue reading, and next issue.
- Touch navigation, pinch zoom and pan, single or double pages, continuous or page-by-page reading, reading direction, landscape/full-screen mode, bookmarks, and automatic resume.
- Published CBZ/ZIP pages use a remote index and individual HTTP Range requests. Pages load on demand and a small in-memory page cache is released when the reader closes.
- A player never receives admin-only catalog entries. Media visibility checks remain on the shared Worker.
- Progress, favorites, and bookmarks use the per-device fallback today. Cross-device sync requires the verified-user state endpoint requested from LoSP Media on PR #806; the player is prepared to use that endpoint.

## Administration

The protected “admin” area is visible only after the server confirms the administrator permission. Imports, previews, metadata changes, publication, and deletion use the existing server-checked admin routes.

- Batch selection for CBZ/ZIP, CBR, CB7/7z, PDF, and EPUB, with local preview before upload.
- Four profiles: original, high, balanced, and storage. Existing CBZ/ZIP is uploaded unchanged in the original profile. CBR/CB7 is repacked to CBZ without image re-encoding in that profile.
- High, balanced, and storage profiles use 3,600 px/96%, 2,400 px/90%, and 1,600 px/84% settings. A page is only re-encoded when the result is smaller; otherwise its original image bytes are kept.
- Import uploads only the final selected rendition. Originals on the administrator’s device are not modified, and an additional remote original copy is not required.
- The first archive page is offered as a generated cover. The administrator can replace it before or after upload.
- New media is private to administrators until an administrator publishes it to the group.

## Shared service dependencies

The common Worker on PR #806 currently limits remote comic uploads to CBZ/ZIP. Enabling direct remote PDF/EPUB publication and verified-user cross-device state depends on LoSP Media extending its shared Worker contract. The Comics branch does not modify that Worker.

Until the shared upload allowlist changes, CBZ/ZIP is the remote-ready format; CBR/CB7 can be converted by the admin studio to CBZ. PDF/EPUB can be previewed locally in the admin studio, but the current common upload route rejects them. Remote EPUB rendering downloads the complete EPUB temporarily before opening; it is not stored as a player library.

## Processing limits

CBR/CB7 admin preview uses libarchive-wasm and the browser’s local storage for extracted pages. Existing archive safety limits apply: 192 MiB compressed, 32 MiB per extracted page, 512 MiB extracted total, and 2,500 pages for generated CBZ. The local CBZ writer is limited to classic ZIP (no ZIP64) and a 256 MiB output. PDF.js uses HTTP Range for remote PDF once the shared upload allowlist accepts it.

Package notices and licenses are listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
