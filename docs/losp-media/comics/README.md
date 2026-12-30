# LoSP Comics

LoSP Comics extends the private LoSP Media preview introduced in PR #806. The app keeps the existing Media portal, Access gate, catalog API, R2 storage and administration contract. Its reader assets are confined to this directory.

## Reader

- Cloud catalog CBZ/ZIP uses the existing private Media API and byte-range page reads.
- Device imports support CBZ/ZIP, CBR, CB7/7z, PDF and EPUB.
- CBZ pages are read on demand. CBR and CB7/7z pages are extracted by a browser Worker and saved in IndexedDB. PDF.js and epub.js render PDF and EPUB in the browser.
- Device files and extracted pages stay in that browser profile. Favourites, reading positions and bookmarks are also local to that device.
- Page and continuous modes, one or two pages, left-to-right or right-to-left, resume, bookmarks, touch swipe, pinch zoom and landscape/full-screen mode are available.
- Local CBZ/CBR/CB7 image archives can export an optimized CBZ on the device. Pages are downscaled to a 2,400 px long edge; 90% JPEG is used when it reduces pixel dimensions or file size. Undecodable pages and pages that would grow without downscaling are kept byte-for-byte. The original stays in the library, and the exported archive is capped at 256 MiB.

## Limits

Local CBR/CB7 archives are limited to 192 MiB compressed, 32 MiB per extracted page and 512 MiB total extracted pages. Local PDF/EPUB files are limited to 250 MiB. CBZ/ZIP page indexing does not yet support ZIP64. Local browser storage is subject to the device's available quota.

The existing shared administrator and R2 upload contract accept CBZ/ZIP for remote comic uploads. CBR, CB7, PDF and EPUB imports are local to the device until the LoSP Media workstream extends the common upload service and quota path. The optimized CBZ export currently applies to image archives (CBZ/ZIP, CBR and CB7/7z); PDF and EPUB stay readable locally but are not converted to comic pages.

Open-source package notices and licenses are in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
