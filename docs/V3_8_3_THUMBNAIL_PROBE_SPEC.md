# v3.8.3 Thumbnail Probe Specification — Auto Thumbnail Fetch for Locked Videos

## Goal
Implement automatic thumbnail fetching for locked videos (never downloading full video) so thumbnails appear on:
- **Lock cards** (placeholder buttons on the page)
- **Download tab** (video list)
- **Saved videos tab** (persisted thumbnails)

Mirror the existing `videoProbe` infrastructure (v3.5.4+) but for thumbnails only.

---

## Architecture Overview

### Video Probe (Reference - v3.5.4+)
- **Modes**: `off` | `cache` | `auto`
- **Auto mode**: IntersectionObserver watches cards in viewport → Range requests (HEAD + bytes 0-16KB + moov tail) → parse size/duration from container headers
- **Storage**: IndexedDB `videoMetadata` (7-day TTL)
- **Concurrency**: 2 simultaneous, max 120 per session

### Thumbnail Probe (New - v3.8.3)
- **Modes**: `off` | `cache` | `auto` (new setting: `thumbnailProbe`)
- **Auto mode**: Same IntersectionObserver infrastructure → Range requests (larger byte ranges) → decode first frame to canvas → store as JPEG data URL
- **Storage**: IndexedDB `thumbnails` (30-day TTL) + `savedThumbs` (permanent) — dual versions: original aspect ratio + `_card` crop (734×413)
- **Concurrency**: 2 simultaneous, max 80 per session
- **Quality**: JPEG 0.85, high-quality interpolation, gradient overlay opacity control

---

## New Constants (Top of IIFE)

```javascript
// v3.8.3: thumbnail probe (auto mode mirrors videoProbe infrastructure)
const THUMB_PROBE_HEAD_BYTES = 24576;       // request 1: ftyp + moov header + mvhd fit easily (larger for video frames)
const THUMB_PROBE_TAIL_BYTES = 16384;       // request 2: starts exactly at the moov box (when it is behind mdat)
const THUMB_PROBE_CONCURRENCY = 2;          // gentle on mobile
const THUMB_PROBE_TIMEOUT_MS = 10000;       // one request of the manager / fetch
const THUMB_PROBE_TOTAL_MS = 30000;         // whole chain of one video thumbnail
const THUMB_PROBE_SESSION_MAX = 80;         // hard cap per page load
```

---

## New Settings (DEFAULTS)

```javascript
// v3.8.2: thumbnail lookup: 'off' (nothing at all) | 'cache' (local cache only) | 'auto' (Range probe of cards in view)
thumbnailProbe: 'off',           // default OFF to be conservative; user enables explicitly
showThumbOnLockCard: false,      // toggle: show cached thumbnail instead of lock card placeholder
```

---

## State Fields (media entry)

```javascript
// v3.8.3: thumbnail probe
thumbCacheState: 0,        // 0 = not looked up, 1 = looking up, 2 = done
thumbProbeState: '',       // '' | queued | running | done | failed
thumbProbed: false,        // a thumbnail probe (or cached probe) already ran for this video
thumbInView: false,        // IntersectionObserver: card is in viewport
```

## Global State (state object)

```javascript
// v3.8.3: thumbnail probe
thumbProbeApplied: '',
thumbProbeObserver: null,
thumbProbeQueue: [],
thumbProbeActive: 0,
thumbProbeCount: 0,
thumbProbeBytes: 0,
thumbProbeControllers: new Set(),
thumbProbeSession: new Map()   // videoKey -> probe result | null (failed)
```

---

## Core Functions

### 1. `thumbProbeMode()` — Accessor (mirrors `probeMode()`)
```javascript
function thumbProbeMode() {
  return settings.enabled && settings.showVideoInfo && settings.thumbnailProbe ? settings.thumbnailProbe : 'off';
}
```

### 2. `probeThumbnail(url)` — Core fetch + decode
```javascript
async function probeThumbnail(url) {
  // 1. HEAD request (via headInfo) → check content-type, accept-ranges
  // 2. Range request 1: bytes 0 - THUMB_PROBE_HEAD_BYTES (24 KB)
  //    - sniff container (mp4/ebml)
  //    - if mp4: scanMp4() to find moov offset
  // 3. If moov behind mdat (a.next > 0):
  //    Range request 2: bytes a.next - (a.next + THUMB_PROBE_TAIL_BYTES)
  //    Combine both parts → valid MP4 blob
  // 4. If faststart (moov first): first part is enough → MP4 blob
  // 5. If WebM (ebml): first chunk → WebM blob
  // 6. blobVideoToCanvas(blob, url) → decode first frame
  // 7. canvasState(canvas) !== 'blank' check
  // 8. canvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY) → data URL
  // 9. Return { url: dataUrl, kind: 'frame', width, height } | null
}
```

### 3. `startThumbCacheLookup(entry)` — Local cache lookup (IndexedDB)
```javascript
function startThumbCacheLookup(entry) {
  // If thumbCacheState !== 0 or not video or audio or no videoSrc → return
  // Set thumbCacheState = 1
  // Get thumbKey(entry) → getThumbFromDB(key, true) // true = forCard (try _card version first)
  // On success: thumbCacheState = 2
  // If cached and showThumbOnLockCard: apply as background-image on placeholder
  // Always call thumbProbeConsider(entry) after (race condition fix)
}
```

### 4. `thumbProbeObserve(entry)` — IntersectionObserver
```javascript
function thumbProbeObserve(entry) {
  // If mode !== 'auto' or loaded or no placeholder → return
  // Create shared IntersectionObserver (rootMargin: PROBE_VISIBLE_MARGIN, threshold: 0.01)
  // Observe entry.placeholder
  // Sync check: if placeholder already in viewport → entry.thumbInView = true → thumbProbeConsider(entry)
}
```

### 5. `thumbProbeConsider(entry)` — Queue probe when conditions met
```javascript
function thumbProbeConsider(entry) {
  // If mode !== 'auto' → return
  // If not video, or audio, or loaded, or not thumbInView, or thumbCacheState !== 2 → return
  // If thumbProbeState or thumbProbed → return
  // If no thumbProbeURL(entry) → return
  // Set thumbProbeState = 'queued'
  // Push to state.thumbProbeQueue
  // Call thumbProbePump()
}
```

### 6. `thumbProbePump()` — Concurrency-controlled execution
```javascript
function thumbProbePump() {
  // If mode !== 'auto' → return
  // While active < CONCURRENCY and queue not empty:
  //   Shift entry
  //   If not in mediaEntries or loaded or not thumbInView → drop
  //   Check thumbProbeSession for same videoKey (dedupe per page)
  //   If session max reached → fail
  //   Set thumbProbeState = 'running', active++, count++
  //   probeThumbnail(url).then(result):
  //     If no result → fail, session.set(key, null)
  //     Else session.set(key, result), applyThumbProbeResult(entry, result)
  //   .catch(err): if AbortError → reset state; else fail, session.set(key, null)
  //   .finally: active--, thumbProbePump()
}
```

### 7. `applyThumbProbeResult(entry, result)` — Store + UI update
```javascript
function applyThumbProbeResult(entry, result) {
  // thumbProbeState = 'done', thumbProbed = true
  // If result.url:
  //   key = thumbKey(entry)
  //   storeThumb(key, result.url, result.width, result.height, 'frame', entry.videoSrc, 1)
  //   // storeThumb writes BOTH original and _card (734×413 crop) versions
  //   If placeholder connected: updatePlaceholderInfo(entry)
  // scheduleUIUpdate()
}
```

### 8. `stopThumbProbing()` — Cleanup
```javascript
function stopThumbProbing() {
  // Abort all controllers
  // Clear queue (reset thumbProbeState)
  // Disconnect observer
}
```

---

## Integration Points

### In `commitVideoDefer()` (after placeholder created)
```javascript
// v3.5.4: 'off' does nothing; 'cache' / 'auto' read local cache first
if (probeMode() !== 'off') startCacheLookup(entry);
// v3.8.3: thumbnail probe cache lookup
if (thumbProbeMode() !== 'off') startThumbCacheLookup(entry);
```

### In `refreshProbeMode()` (mode change handler)
```javascript
// Thumbnail probe mode handling
if (thumbMode === 'off') {
  stopThumbProbing();
  // Reset all thumbCacheState, thumbProbeState, thumbInView
  // Clear displayed thumbnails
}

// v3.8.3 fix: when transitioning from 'off' to active mode, reset cache state so lookups re-run
const thumbModeWasOff = prevThumbMode === 'off' || prevThumbMode === '';
const thumbModeNowActive = thumbMode === 'cache' || thumbMode === 'auto';
if (thumbModeWasOff && thumbModeNowActive) {
  // Reset thumbCacheState, thumbProbeState, _thumbShown for all entries
}

if (thumbMode === 'cache') stopThumbProbing();

// For each entry:
startThumbCacheLookup(entry);
if (thumbMode === 'auto') thumbProbeObserve(entry);
```

### In `updatePlaceholderInfo(entry)` — Display cached thumbnail on lock card
```javascript
// v3.8.2: show cached thumbnail from IndexedDB on lock card
if (settings.thumbnailProbe !== 'off' && settings.showThumbOnLockCard && entry.kind === 'video' && !entry.audio) {
  const thumbKeyVal = thumbKey(entry);
  if (thumbKeyVal && !entry._thumbShown) {
    entry._thumbShown = true;
    getThumbFromDB(thumbKeyVal, true).then(t => {
      if (t && t.url && entry.placeholder && entry.placeholder.isConnected) {
        entry.placeholder.style.setProperty('background-image', `url("${t.url}")`, 'important');
        entry.placeholder.style.setProperty('background-size', 'cover', 'important');
        entry.placeholder.style.setProperty('background-repeat', 'no-repeat', 'important');
        entry.placeholder.style.setProperty('background-position', 'center', 'important');
        const poster = entry.placeholder.querySelector('.shv-poster');
        if (poster) poster.style.display = 'none';
        entry.placeholder.style.setProperty('--shv-thumb-overlay-opacity', '0.15', 'important');
      }
    }).catch(() => {});
  }
}
```

---

## UI Changes

### Look Tab (secVideoMeta section)
Add after `videoProbe` segment:
1. **Checkbox**: `showThumbOnLockCard` — "Show thumbnail on lock card" — when ON, shows cached thumbnail as card background instead of play icon + gradient
2. **Segment**: `thumbnailProbe` — ['off', 'cache', 'auto'] — "Thumbnail lookup mode" (user-selectable, not forced)
3. **Note**: Explanation of modes

### Diagnostics (getDiagnostics / diagnosticsText)
Add `thumbProbe` section:
```javascript
thumbProbe: {
  mode: thumbProbeMode(),
  requests: state.thumbProbeCount,
  bytesRead: state.thumbProbeBytes
}
```

---

## Key Technical Details

### Thumbnail Key (deterministic)
```javascript
function thumbKey(entry) {
  if (!entry.videoSrc) return null;
  return 'thumb_' + hashKey(videoKeyUrl(entry.videoSrc));
}
```

### Dual Version Storage (v3.8.2)
```javascript
// storeThumb stores TWO versions:
// 1. Original aspect ratio (key)
// 2. _card crop 734×413 (key + '_card') — using canvas drawImage with high-quality interpolation
```

### Canvas Blank Detection (v3.6.7 improved)
```javascript
function canvasState(canvas) {
  // Full-frame scan up to 64×64 + 24×24 downsample
  // Checks: alpha threshold, mean luminance, std deviation, dark pixel ratio
  // Android: relaxed thresholds (limited range 16-235)
  // Returns: 'blank' | 'ok' | 'unknown' (tainted)
}
```

### MP4 Moov-at-end Fallback
```javascript
// scanMp4(firstBytes, 0) → { next: moovOffset, duration }
// If next > 0 and first.partial (server supports Range):
//   Fetch exactly at moov offset (THUMB_PROBE_TAIL_BYTES)
//   Combine: firstBytes + secondBytes → valid MP4 with moov at start
// This enables faststart decoding without full download
```

---

## Error Handling

1. **HEAD 403/405**: Continue to Range request (some servers block HEAD but allow Range)
2. **Range 206/200**: Both accepted; `partial` flag indicates Range honored
3. **HTML error pages** (200 OK with text/html): Reject in `fetchRange`/`gmRange` — throw 'HTML error page'
4. **CORS/Network errors**: Mark as failed, don't retry this session (stored in `thumbProbeSession` as `null`)
5. **Blank/tainted canvas**: Mark as failed, don't store
6. **AbortError**: Clean reset (thumbProbeState = ''), can be retried

---

## Concurrency & Limits

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| THUMB_PROBE_CONCURRENCY | 2 | Gentle on mobile, matches videoProbe |
| THUMB_PROBE_SESSION_MAX | 80 | Hard cap per page load (~2-3 MB max) |
| THUMB_PROBE_TIMEOUT_MS | 10000 | Per request (manager/fetch) |
| THUMB_PROBE_TOTAL_MS | 30000 | Whole chain per video |
| THUMB_PROBE_HEAD_BYTES | 24576 | Larger than videoProbe (16KB) for frame data |
| THUMB_PROBE_TAIL_BYTES | 16384 | Moov box typically < 16KB |

---

## Migration from v3.8.2

v3.8.2 already has:
- ✅ `thumbnailProbe` setting (off/cache/auto)
- ✅ `showThumbOnLockCard` toggle with live update
- ✅ Dual thumbnail storage (original + _card 734×413)
- ✅ IndexedDB thumbnail stores (thumbnails, savedThumbs)
- ✅ `thumbKey()`, `getThumbFromDB()`, `storeThumb()`, `idbPruneThumbs()`

v3.8.3 adds:
- ☐ `probeThumbnail()` — Range fetch + canvas decode
- ☐ `thumbProbeObserve()` / `thumbProbeConsider()` / `thumbProbePump()` — Auto mode pipeline
- ☐ `startThumbCacheLookup()` — Called at video defer time
- ☐ `refreshProbeMode()` extension for thumbnail probe
- ☐ `stopThumbProbing()` cleanup
- ☐ Diagnostics integration
- ☐ UI segments in Look tab (user-selectable thumbnailProbe, not forced auto)

---

## Testing Checklist

1. **Syntax**: `node --check src/shahvani-ultra-lite.user.js`
2. **Modes**:
   - `thumbnailProbe: 'off'` → no network, no cache read, no thumbnails shown
   - `thumbnailProbe: 'cache'` → local cache only, no network
   - `thumbnailProbe: 'auto'` → IntersectionObserver + Range requests for visible cards
3. **Lock card display**: `showThumbOnLockCard` ON → cached thumbnail as background, poster hidden, overlay opacity 0.15
4. **Download tab**: Thumbnails appear in video list rows
5. **Saved tab**: Persisted thumbnails survive reload
6. **Cache persistence**: Thumbnails survive browser restart (IndexedDB)
7. **Concurrency**: Max 2 simultaneous probes, session max 80
8. **Dedupe**: Same video URL probed once per page load
9. **Cleanup**: Mode switch to 'off' clears all state and displayed thumbnails
10. **Race condition**: Cards already in viewport get probed (sync viewport check)

---

## Known Issues to Handle

1. **Firefox split-view `document.hidden`**: Use `visibilitychange` + `focus` event to pump probe
2. **Partial MP4 decode**: `blobVideoToCanvas` may fail if moov not in fetched range → ensure combined blob has moov
3. **HEAD blocked**: Some CDNs return 403 on HEAD → Range request still works
4. **Tainted canvas**: Cross-origin video without CORS → canvasState returns 'unknown' → skip
5. **Android hardware decode**: Blank frames → `canvasState` relaxed thresholds handle this