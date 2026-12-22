# Changelog

## 3.8.7 (from 3.8.6)

Feature and maintenance release. File: `shahvani-ultra-lite_user_3.8.7.js`. The 3.8.6 file was not modified. Everything below was checked by reading the code; the pieces that can be tested outside a browser were tested in Node (see "Validation").

### New
- **Sequential Auto lookup (size, duration, thumbnails).** With "Size & duration lookup" and/or "Thumbnail lookup" set to Auto, the script now walks the videos of the page **one by one in document order, from the first video to the last**. Nothing depends on what is on screen, so no scrolling is needed. For each video it first asks the local cache, then reads size and duration (HEAD + one or two tiny Range reads), then makes the thumbnail (index + one key frame); only then does it move to the next video. The video itself is never downloaded. The walk pauses while the tab is hidden and continues by itself; videos added to the page later are picked up in their place. Switching a mode on or off applies at once.
  - Limits raised so the walk can reach the last file: lookups per page 120 -> 1000 (both engines), thumbnail data per page 48 MB -> 200 MB. The browser's data-saver flag still stops thumbnail requests.
  - Download tab: while the walk is running it fills the rows itself (the separate per-row lookup waits, so the same video is not asked twice). Saved-list rows still load their thumbnails when they come into view.
  - Both mode descriptions (English and Persian) were updated.
- **Backup includes the Saved list.** The backup file now holds settings, the Saved list and its thumbnails (the text box export holds settings and the Saved list, without thumbnails, because they can be large). Import **merges**: saved videos that are already there are kept, nothing is deleted, thumbnails are only added for videos that have none. Older backups (plain settings) still import.
- A "What's new" line (English and Persian) and new messages (`stDlPct`, `dlOpenLink`, `stImportedPack`).

### Bugs fixed
- **Import could wipe all settings.** A file that was valid JSON but not a settings object (`123`, `{}`, `[]`) reset every setting to its default and still said "imported". Now a file without any known setting is refused ("Invalid settings JSON"). A partial file only changes the settings it contains; the other settings keep their **current** value (before: the default).
- **Resume position lost on early release.** A video released before its metadata arrived overwrote its known resume position with 0. The position is now kept, and the waiting `loadedmetadata` listener is removed on release / replaced on the next seek (stale listeners used to pile up).
- **Memory downloads** (the route used for `up.shahvani.com`, where the streaming downloader had failed before; the order of routes is unchanged): they now run **one at a time** (was up to two files of up to 200 MB in RAM together), show a **percentage** in the status line, and ask the browser to **warn before the tab is closed** while one is running.
- **Failed downloads: link opened in a tab without a tap** (blocked by browsers, F-005 of the 3.8.5 audit). Replaced by tappable "Open link N in a new tab" links under the error text of the Download / Saved tab (the links are still listed in the copy box too).

### Security / privacy
- `// @connect *` removed. The header now allows only `shahvani.com` (including subdomains) and `up.shahvani.com`; a request to any other host goes through the manager's own permission prompt.
- A request that is **redirected to a private / loopback / link-local address** is now refused too (the answer is dropped, the request aborted, the request's `onerror` runs). Limit: the redirect hop itself has already been made by the manager when the final address is seen; only the use of the answer is blocked. `GM_download` gives no final address, so it is only covered by the `@connect` list.

### Cleanups
- The in-file changelog blocks (3.8.3 - 3.8.6, about 80 lines) were moved to this file; the script header keeps one short 3.8.7 block. The `@description` line was shortened. The now unused per-card view observer (`probeTargets`, `probeObserver` for lookups) and the old probe queue pump were removed.

### Not changed (decided)
- Item "poster set after the lock is not blocked" and item "synthetic clicks count as a user gesture (`isTrusted`)" from the review of 3.8.6 were **not** part of this release.
- `@updateURL` / `@downloadURL` are still missing from the header: they need the raw URL of the file; it is not in the script.
- The order of download routes for `up.shahvani.com` (memory first) is kept on purpose.

### Validation performed
- `node --check`: syntax OK. ESLint `no-undef` / `no-dupe-keys` / `no-redeclare` / `no-unreachable`: only the 3 known false positives for WebCodecs names (`VideoDecoder`, `EncodedVideoChunk`), which the code guards with `typeof`.
- Node test of the sequencer logic with fake entries (inserted in the order c, a, b but placed a, b, c in the document): visited a, b, c in that order, each "size/duration, then thumbnail", never two at once (max concurrency 1), all flags set.
- Node test of the import: `123`, `{}`, `[]` and broken JSON are refused and change nothing; a partial file changes only its own keys and keeps the others; a full backup merges the Saved list, rejects a `javascript:` link and adds the thumbnail only for a saved video.
- File is CRLF and 100% ASCII (all new Persian text is written as `\uXXXX`).

### Not performed
- No run in a browser or Tampermonkey. The sequencer, the memory-download percentage / leave warning, the "open link" links and the backup file download were not exercised live; try them on both Firefox for Android and desktop.
- H.264 decoding was not touched.

## 3.8.6 (from 3.8.5)

Maintenance release. Based on the audit of `shahvani-ultra-lite_user.js` v3.8.5 (finding IDs refer to that audit report). File: `shahvani-ultra-lite_user_3.8.6.js`. The original file was not modified.

### Bugs fixed
- **F-001** Turning "Show size & duration" on or off now calls `refreshProbeMode()`, so the size/duration lookup starts or stops at once. Before, if the page was loaded with the option off, turning it on had no effect on lookups until a reload or a change of the lookup mode.
- **F-002** Changing the language now calls `refreshAllPlaceholders()`, so lock cards already on the page change their label and text direction immediately.

### Security / privacy
- **F-003** Every request made through the userscript manager (`GM_xmlhttpRequest` / `GM.xmlHttpRequest` and `GM_download` / `GM.download`) now goes through a guard that refuses private, loopback and link-local targets: `localhost`, `*.local`, `*.internal`, `*.lan`, `*.home.arpa`, `127/8`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `100.64/10`, `0.0.0.0/8`, IPv6 `::1`, `fc00::/7`, `fe80::/10` and IPv4-mapped IPv6 forms. A refused request ends in the request's own `onerror` (same path as a network error), so all existing fallbacks keep working. The page's own host is always allowed. `@connect *` was kept so videos on other public hosts keep working.
  - Limit: only literal host names and IPs are checked. A public DNS name that resolves to a private address cannot be detected from the script.

### Dead code removed / cleanups
- **F-006** Removed the unused `aC`, `aD`, `mbCls` bindings and the unused per-macroblock `pred` array in the H.264 decoder (`h264Mb`).
- **F-007** Renamed the `t` callback parameter (it shadowed the translation function) in the two `getThumbFromDB(...).then(...)` handlers and added a `.catch`; updated a stale v3.6.5 comment; fixed one indentation slip.
- **F-008** `optimizeRepeatedCards` now loops over the NodeList instead of spreading it into `push(...)`.

### Version information
`@version`, `@description` and `VERSION` are 3.8.6; a 3.8.6 block was added to the in-file changelog comment.

### Behaviour / compatibility changes
- Manager requests to private addresses are now refused (see F-003). Nothing else changes for users.

### Reported items not changed
- **F-004** (video URLs / titles kept in the site's `localStorage` and IndexedDB): informational, no change.
- **F-005** (`dlFinish` opens the first link in a tab outside a click): optional; left as is to preserve existing behaviour.

### Validation performed
- `node --check`: syntax OK.
- ESLint (`no-undef`, `no-redeclare`, `no-dupe-keys`, unused variables, use-before-define): 0 errors; warnings fell from 49 to 45 (the four removed unused variables).
- Unit test of `isPrivateTarget` / `gmGuarded` in Node: 20 URLs (public, private IPv4/IPv6, mapped IPv6, `.local`, non-http schemes, the page's own host); 0 mismatches. A blocked request calls `onerror` and returns an object with `abort`; a public URL reaches the wrapped function.
- Full diff against the original reviewed: only the changes listed above; file stays CRLF and ASCII-only (as the script's header requires).

### Not performed
- No run in a browser or Tampermonkey; F-001 and F-002 were not exercised live.
- H.264 decoding and the download paths were not re-tested (code unchanged apart from removed unused variables).

## Earlier releases (moved here from the script header in 3.8.7)

Text kept as it was written in the script.

```
/*
 * CHANGELOG 3.8.5 (from 3.8.4)
 *  FIXED  Thumbnails on Firefox for Android (rv:161): no thumbnail on lock cards, none in the Download list, even after opening a video.
 *         Cause (from the diagnostics): Firefox for Android has no WebCodecs, and a <video> frame drawn on a canvas is blank there
 *         ("blank: 8", "no usable picture"). 3.8.4 had only these two ways to get pixels, so it failed. The attempt also cost 2 x 1.5 MB.
 *  NEW    Software H.264 decoder for ONE key frame, written in plain JavaScript (section 15e): it does not use the browser's video stack at all.
 *         baseline / main / high profile, CAVLC and CABAC, intra 4x4 / 8x8 / 16x16, I_PCM, several slices, cropping, 8 bit 4:2:0.
 *         Checked bit-exact against ffmpeg on 12 test streams (every profile, CAVLC / CABAC, 8x8 transform, slices, odd sizes, noise at qp 1).
 *         The loop filter is skipped on purpose (a 240 px thumbnail cannot show it; ~40-54 dB PSNR against the filtered picture).
 *         720p takes ~70 ms in Node; the page is given a breath every few macroblock rows.
 *  NEW    Order of routes: WebCodecs -> JavaScript decoder -> <video> element (not on Android: its frames are blank, saves the 1.5 MB read).
 *         Diagnostics thumbAuto.viaSoft counts the pictures made this way; the reason of every failed route is listed in thumbAuto.recent.
 *  NEW    Opened videos (the old "rescue" route that makes a thumbnail after you opened a video) try the same engine first, so they work on Android too.
 *  Not supported by the JavaScript decoder (the video then falls back to the next route): interlaced, 4:2:2 / 4:4:4, > 8 bit, scaling matrices,
 *         slice groups, lossless, HEVC / AV1.
 */

/*
 * CHANGELOG 3.8.4 (from 3.8.3)
 *  NEW    Thumbnail lookup "Auto" is now a real engine and works in all three places: lock cards, the Download list and the Saved list.
 *         A card / row in view that has no thumbnail gets ONE picture without the video being downloaded:
 *           1) first 64 KB (ftyp + box headers), 2) the moov index (at the start, or exactly where it sits behind the mdat),
 *           3) ONE key frame at the offset / size the index gives (usually 30-300 KB), 4) decoded with WebCodecs (H.264) and drawn small.
 *         Typical cost: 100-500 KB per video instead of the 1.5 MB of 3.8.3. Servers that ignore Range are detected and the body is dropped.
 *  NEW    Smart frame: the first key frame after ~1 s is used (openings are often black), black pictures are skipped (next key frame, then the
 *         first one), a rotated phone video (portrait) is turned the right way up.
 *  NEW    Files with the index at the END (moov behind the mdat) work now. 3.8.3 read only the first 1.5 MB and failed on them.
 *  NEW    Fallbacks: other codecs / no WebCodecs -> a small blob is rebuilt (moov moved in front of the first MB of the mdat) and a <video> of
 *         our own paints the picture; if no canvas route works a Download / Saved row shows the video itself from that tiny blob.
 *  NEW    One shared queue: 2 videos at a time (1 on Android), cards first, then the Download rows, then the Saved rows; only what is in view;
 *         anything that left the view / closed menu is dropped; paused while the page is hidden; stops at once when the mode leaves Auto.
 *  NEW    Limits per page load: 120 videos, 48 MB; "data saver" is respected; a video that cannot work (no Range, unknown file, only black
 *         frames) is remembered for 6 hours and not asked again (cleared by "Thumbnail cache -> Clear"); network errors get one retry.
 *  NEW    Overview (details): "Auto thumbnails (done/tried) - data"; Diagnostics: thumbAuto (WebCodecs yes/no, routes used, reasons, traffic).
 *  FIXED  The lock-card thumbnail was only looked up when a size / duration badge existed ("Show video info" on); now it always works.
 *  NEW    A lock card with a picture gets a dark veil and light text so the play icon and label stay readable.
 *  FIXED  The thumbnail traffic is no longer counted as "probe" traffic; bigger Range reads get a longer timeout.
 *  CLEAN  The old 1.5 MB "blobOnly" rescue route of 3.8.3 is gone (the engine replaces it); texts of the setting, Download tab note updated (EN/FA).
 */

/*
 * CHANGELOG 3.8.3 (from 3.8.2)
 *  FIXED  Thumbnail lookup (cache / auto) threw a ReferenceError (const thumbKey = thumbKey(...)) inside insertPlaceholder, BEFORE the
 *         video was hidden and detached: the lock failed and the rest of that scan was skipped. Fixed; insertPlaceholder and every
 *         scanMedia step are now also guarded, so one failing video can never leave the others unlocked.
 *  FIXED  Lock-card thumbnails are written with !important (the card stylesheet is !important, a plain inline value never showed).
 *  NEW    Thumbnail lookup "Auto" is now real: a card in view without a cached thumbnail gets ONE Range request (first 1.5 MB, through the
 *         manager) to draw a frame; "Cache only" never touches the network. Switching the mode applies immediately.
 *  FIXED  "Off" is honored: the Download / Saved tabs no longer look up size and duration by themselves unless Size & duration lookup
 *         is "Auto"; "Cache only" no longer makes a network request when a video is opened.
 *  FIXED  Privacy: manager requests / downloads send only the site origin as Referer (was: the full page address with query).
 *  FIXED  Privacy: resume / metadata records store the video address without query tokens, and the page address without query.
 *  REMOVED the global test hook (SHV test object) (it could hand GM_xmlhttpRequest / GM_download to any script that predefined it).
 *  FIXED  Persian texts of the thumbnail mode (stray broken characters) rewritten; failed-download message no longer claims links were copied.
 *  FIXED  Blank-frame detector: dark or letterboxed videos and dark posters are no longer rejected / purged (only near-fully-black frames).
 *  FIXED  "Calm animations" and "Remove blur" apply immediately (were only applied after a reload).
 *  FIXED  Downloads: an unknown file size is looked up (HEAD) first; the in-memory routes stop above the memory limit even when the size
 *         was unknown, and large / unknown files go to the manager's streaming downloader first.
 *  FIXED  Thumbnail rescue uses preload=metadata on every platform (it used preload=auto on desktop) and is capped at 40 per page.
 *  FIXED  localStorage fallback rings are smaller (20 + 30 pictures), kept in memory and written in one batch (less quota use, no
 *         full re-parse on every picture).
 *  FIXED  videoMetadata and resumePositions are pruned automatically (14 days / 90 days, size limits), like thumbnails.
 *  FIXED  Saved-list write lock now identifies its owner (tab id) and only the owner releases it.
 *  FIXED  A thumbnail is looked up once per row (was: a database transaction on every 1.5 s refresh); the localStorage fallback is
 *         consulted too.
 *  FIXED  Failed downloads no longer overwrite the clipboard on their own: the links are listed in the box of the Download tab.
 *  CLEAN  Stale comments / header description corrected, unused "showPlaceholders" key removed, diagnostics thumbWhy is a plain list.
 *  NOTE   The default shortcut prefix stays Alt+Shift (changing it would break existing users); it can be changed in the Shortcuts
 *         section if it clashes with the keyboard-layout switch of the system.
 */
```
