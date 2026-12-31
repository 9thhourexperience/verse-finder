# Verse finder

A Bible app for phones that recognises a verse from a few words, a half-remembered phrase or speech. No account, no server, no tracking: it is a folder of static files.

- 129 Bible versions in 51 languages, each listed by its source as public domain or openly licensed
- Speak or type words, a phrase, a question ("what verse says...") or a reference ("first Corinthians thirteen four")
- Tolerates misspellings, wrong words, and quotes that span several verses
- Read, compare versions, save, copy, share; works offline for versions already opened

## Put it online

Host the folder on any static host over https (voice needs https). On GitHub: push this folder to a public repository, then Settings > Pages > Deploy from a branch > main. Phones can then add it to the home screen.

## Live streams (OBS, TikTok LIVE)

`live.html` is the control page: it listens or searches, and puts a verse on the stream. `overlay.html` is the transparent page OBS shows as a browser source. They talk through OBS's own WebSocket server (OBS 28 or later): the control page sends the `obs-browser` vendor request `emit_event`, which OBS hands to its browser sources as a `versefinder` event. Nothing else to install or host.

Open the control page in Chrome on the computer that runs OBS. It can also be a custom dock inside OBS, for typing only: speech recognition is not expected to work there. `overlay.html?bg=green` in a window of the same browser works with any app that can capture a window and remove green.

## Files

`engine.js` recognition, `worker.js` runs it off the main thread, `app.js`/`app.css`/`index.html` the interface, `live.*`/`overlay.html` live streams, `sw.js` offline support, `data/` the texts, `versions.json` names, licences and credits.

`node tools/test.js` checks recognition. `tools/build.py` rebuilds `data/` from its sources; `tools/keep.tsv` lists the texts taken from bible_databases.

## Texts

Converted from [seven1m/open-bibles](https://github.com/seven1m/open-bibles) and [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases). Notes, headings and markup were removed; wording was not changed. Licence and credit for each text are in `versions.json` and shown in the app. Licence labels are those given by the sources. CC BY-SA texts stay under that licence.

Left out: texts marked non-commercial, no-derivatives, copyrighted or without a licence, and four marked public domain whose status looked doubtful (ChiSB, UkrOgienko, CroSaric, SpaPlatense).

Voice uses the browser's own speech recognition, which may send audio to the browser maker's service.
