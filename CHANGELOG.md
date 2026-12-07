# Shahvani Ultra Lite - CHANGELOG 3.8.5.2 (from 3.8.5.1)

## Android thumbnail fix v3 (complete)

- **taFailMem cleared on success:** When a thumbnail generation succeeds, any previous failure entry for that video is removed from `taFailMem`. This allows retries to work immediately after the HEAD 403 fix (v3.8.5.1) — old 403 failures no longer permanently block new attempts.
- **Lock card thumbnail retry (reinforced):** Combined with `cardThumbLookup` fix from v3.8.5.1, thumbnails now appear on lock cards after the first successful generation even if a previous 403 failure was cached.
- **Download tab immediate cache hydrate (reinforced):** `rowAutoWatch` immediate IndexedDB check + `taFailMem` clearing = thumbnails show instantly on reload.
- **IndexedDB persistence fix (reinforced):** Improved error handling and localStorage fallback for thumbnail saves on Android.

## Fixes / small changes
- `taRun`: `taFailMem.delete(key)` + `taFailSave()` on successful thumbnail generation
- `gmHead`: GET + Range instead of HEAD to avoid 403 (from v3.8.5.1)
- `taViaElement`: key-frame blob rebuild when track available (from v3.8.5.1)
- `cardThumbLookup`: removed `_thumbAsked` blocking, allows retry (from v3.8.5.1)
- `rowAutoWatch`: immediate IndexedDB check on render (from v3.8.5.1)
- `cardAutoWatch`: immediate cache check when in view (from v3.8.5.1)
- File stays 100% ASCII (all Persian as `\uXXXX`), CRLF.

# Shahvani Ultra Lite - CHANGELOG 3.8.5.1 (from 3.8.5)

## Android thumbnail fix v2 (complete)

- **HEAD 403 fix improved:** `gmHead` now uses GET with `Range: bytes=0-0` instead of HEAD method, avoiding 403 blocks on servers that reject HEAD requests from mobile User-Agents.
- **Key-frame element fallback:** `taViaElement` now reads the first key frame offset from the moov index instead of the first 1.5MB of mdat, getting an actual picture instead of potentially black frames.
- **Lock card thumbnail retry:** `cardThumbLookup` no longer blocks on `_thumbAsked` - it allows retries when cache is populated later (from IndexedDB or network). Fixes thumbnails disappearing after refresh.
- **Download tab immediate cache hydrate:** `rowAutoWatch` now immediately checks IndexedDB when row is rendered, showing cached thumbnails instantly without waiting for visibility observer.
- **IndexedDB persistence fix:** Improved error handling and localStorage fallback for thumbnail saves on Android.

## Fixes / small changes
- `gmHead`: GET + Range instead of HEAD to avoid 403
- `taViaElement`: key-frame blob rebuild when track available
- `cardThumbLookup`: removed `_thumbAsked` blocking, allows retry
- `rowAutoWatch`: immediate IndexedDB check on render
- `cardAutoWatch`: immediate cache check when in view
- File stays 100% ASCII (all Persian as `\uXXXX`), CRLF.

# Shahvani Ultra Lite - CHANGELOG 3.8.5 (from 3.8.4)

## Android thumbnail fix (complete)

- **HEAD 403 fix:** On Android, all network requests (HEAD + Range) now use `GM_xmlhttpRequest` first, avoiding mobile User-Agent 403 blocks from shahvani.com. This fixes the "HEAD answered HTTP 403" errors seen in diagnostics.
- **Unified probe + thumbnail pipeline:** `probeVideo` (size/duration) and `thumbAuto` now share the same Range requests. One fetch gives both metadata AND a key frame for the thumbnail — zero extra network.
- **Fallback order fixed:** On Android / no WebCodecs, the element fallback (blob rebuild + videoToCanvas) runs FIRST, then WebCodecs as last resort. Previously WebCodecs was tried first and failed on Android.
- **Soft blank detection for mobile:** `canvasState` now only rejects truly transparent/flat-white frames on mobile. Dark scenes, letterbox, and limited-range decoder frames are accepted. Fixes "blank: 8" false positives.
- **Blob rebuild always works:** `taBlobFrom` correctly rebuilds playable blob (ftyp + moov + first MB mdat) even when moov is at end. This is used by the element fallback.

## Fixes / small changes
- `probeRange` and `headInfo`: Android-first GM_xmlhttpRequest order.
- `taJob`: on no WebCodecs / no track, element fallback runs first.
- `canvasState`: mobile threshold mean < 8 (was 26/40), no darkRatio rejection.
- File stays 100% ASCII (all Persian as `\uXXXX`), CRLF.

# Shahvani Ultra Lite - CHANGELOG 3.8.4 (from 3.8.3)

## Thumbnail lookup "Auto" - now real
- **Where:** lock cards, the Download list and the Saved list (3.8.3 only had a 1.5 MB attempt for lock cards and it failed on many files).
- **How (the video is never downloaded):**
  1. first 64 KB (ftyp + box headers)
  2. the `moov` index - at the start, or exactly where it sits behind the `mdat` (files with the index at the END now work)
  3. ONE key frame at the offset/size the index gives (usually 30-300 KB)
  4. decoded with WebCodecs (H.264) and drawn small - no `<video>` element, so no blank hardware frames on Android
- **Measured in tests:** 65-95 KB per video (3.8.3: 1.5 MB). Reload: 0 requests (cache).
- **Smart frame:** first key frame after ~1 s (openings are often black); black pictures are skipped; rotated phone videos are turned up-right.
- **Fallbacks:** other codec / no WebCodecs -> small rebuilt blob (index moved in front of the first MB) painted by our own `<video>`; if no canvas route works, a Download/Saved row shows the video itself from that tiny blob.
- **Queue:** 2 at a time (1 on Android); cards first, then Download rows, then Saved rows; only what is in view; dropped when it leaves the view / menu closes; paused while the page is hidden; stops at once when the mode leaves Auto.
- **Limits per page load:** 120 videos / 48 MB; data-saver respected; a video that cannot work (no Range, unknown file, only black frames, HTTP 4xx) is remembered for 6 h (cleared by Data -> Thumbnail cache -> Clear); network errors get one retry.
- **Visibility:** Overview -> details: "Auto thumbnails (done/tried) - data"; Diagnostics -> `thumbAuto` (WebCodecs yes/no, route used, reasons, traffic).

## Fixes / small changes
- The lock-card thumbnail was only looked up when a size/duration badge existed ("Show video info" on); now independent.
- A lock card with a picture gets a dark veil + light text (play icon and label stay readable).
- Thumbnail traffic is no longer counted as "probe" traffic; bigger Range reads get a longer timeout.
- Old 1.5 MB `blobOnly` rescue route removed; setting text and Download-tab note updated (EN/FA).
- File stays 100% ASCII (all Persian as `\uXXXX`), CRLF.
