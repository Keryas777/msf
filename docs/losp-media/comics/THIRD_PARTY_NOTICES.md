# Notices des composants open source

LoSP Comics charge les bibliothèques ci-dessous à la demande depuis jsDelivr. Les fichiers de comics sélectionnés sont traités dans le navigateur ; ils ne sont pas envoyés à ces fournisseurs.

- **libarchive-wasm 1.2.0** — extraction locale CB7/7z et CBR (RAR4/RAR5). Licence MIT. Dépôt et avis : https://github.com/ofk/libarchive-wasm
- **PDF.js 6.5.438** — rendu PDF dans le navigateur. Licence Apache-2.0. Dépôt : https://github.com/mozilla/pdf.js
- **epub.js 0.3.93** — rendu EPUB paginé ou en défilement. Licence BSD-2-Clause. Dépôt : https://github.com/futurepress/epub.js

Les versions sont épinglées dans reader.js et archive-worker.js. Le lecteur EPUB désactive le contenu scripté des publications.


## Contenu de démonstration

Le catalogue privé décrit actuellement un extrait français d’une page de *Pepper&Carrot*, épisode 16, sous licence **CC BY 4.0**. Cette source explique le compte d’une page, mais ne permet pas de tester un véritable numéro multipage. Attribution de l’épisode : art et scénario de David Revoy; la page officielle indique les crédits de traduction et de correction.

La source officielle distingue les exports assemblés « illustration + texte » des exports « illustration seule » et « texte seul »; elle propose six pages françaises et une couverture originale. Pour remplacer l’extrait, importer les exports assemblés (pages 1–6) et la couverture depuis la page officielle, puis vérifier l’aperçu administrateur avant publication :
https://www.peppercarrot.com/fr/article496/episode-16-the-boiling-point

Les octets du CBZ actuellement stocké ne sont pas présents dans Git. Son intégrité, ses entrées, l’ordre, la transparence et le rendu distant ne peuvent donc pas être certifiés par la seule inspection du dépôt. Le rendu observé — fond sombre avec éléments de lettrage isolés — est cohérent avec une couche SVG de texte seule ou une illustration référencée qui n’a pas suivi la conversion; il reste à confirmer dans l’aperçu protégé. Ne pas annoncer le remplacement comme terminé tant que le nouvel objet distant n’a pas été vérifié.