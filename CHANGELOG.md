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
