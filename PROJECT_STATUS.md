# Project Status — Shahvani Ultra Lite

**Last Updated**: 2026-12-08  
**Current Version**: 3.8.5.2 (Android thumbnail fix v3: taFailMem cleared on success so retries work after HEAD 403 fix)  
**Git Commit**: *pending* — "v3.8.5.2: Android thumbnail fix v3 - taFailMem cleared on success so retries work after HEAD 403 fix"  
**GitHub Repo**: `parhamghahremani/shahvani-ultra-lite` (Public ✅, **pushed v3.8.5.1**, v3.8.5.2 pending)  
**Git Bundle**: *pending*  
**Tag**: *pending*

---

## Version Summary

| Version | Date | Status | Key Features |
|---------|------|--------|--------------|
| 3.8.5.2 | 2026-12-08 | **Current** | **Android thumbnail fix v3**: taFailMem cleared on success so retries work after HEAD 403 fix. All v3.8.5.1 features retained. |
| 3.8.5.1 | 2026-12-08 | Archived | **Android thumbnail fix v2**: HEAD 403 fix via GET+Range, key-frame blob for element fallback, lock card thumbnail retry, download tab immediate cache hydrate, IndexedDB persistence fix. All v3.8.5 features retained. |
| 3.8.5 | 2026-12-08 | Archived | **Android thumbnail fix**: GM_xmlhttpRequest for all network requests (fixes HEAD 403), unified probe+thumb pipeline (single Range fetch for metadata + frame), fallback order fixed (element first on no WebCodecs), soft blank detection (mean < 8 on mobile, no darkRatio rejection). All v3.8.4 features retained. |
| 3.8.4 | 2026-12-07 | Archived | **Real Auto thumbnails**: 64 KB header + moov index (head or tail) + one key frame → WebCodecs decode. 65-95 KB/video (was 1.5 MB). Works on moov-at-end files. Smart frame (~1s, skip black, fix rotation). Fallbacks: rebuilt blob + own <video>. Queue: 2 concurrent (1 Android), cards→Download→Saved, view-only, pauses on hidden. Limits: 120 videos/48 MB, data-saver, 6h backoff. Diagnostics: thumbAuto (routes, reasons, traffic). Lock-card thumbnails independent of video info badge; dark veil for readability. |
| 3.8.2 | 2026-12-04 | Archived | Thumbnail cache lookup: new `thumbnailProbe` setting (off/cache/auto). Cache-only mode shows stored thumbnails in Download tab, Saved tab, and lock card placeholders. Off by default. UI in Look → Video Metadata. Adds `getThumbFromDB()` helper. |
| 3.8.1 | 2026-12-04 | Archived | Menu polish: removed Expand/Collapse strip, removed key badges from buttons (tooltips only), Quick Actions one column all matching Pause All size (Pause All, Release, Unlock & Load All Videos, Reload), removed Show key hints setting; layout audit passes |
| 3.8.0 | 2026-12-04 | Archived | Menu memory (sections, tab, scroll), fully customizable keyboard shortcuts (swap/replace conflicts), new SVG logo/icons per theme, redesigned Overview, merged Page & Frames tab, video presets, themed scrollbars, performance (reads before writes, lazy menu build), accessibility |
| 3.7.3 | 2026-12-01 | Archived | Fix: garbled text/icons on some Android phones — 100% ASCII source, all Persian/icons as `\uXXXX` escapes, survives any encoding (UTF-8, windows-1252, windows-1256) |
| 3.7.2 | 2026-12-01 | Archived | Readability: light/dark variants for all 6 special themes, custom accent color (Auto/8 classics/picker), min 11px text, light-mode contrast fixes, narrow-screen download rows, CSP-safe colors |
| 3.7.1 | 2026-11-30 | Archived | Themed scrollbars: per-theme custom scrollbars (drag thumb, tap rail, auto-hide, RTL-aware), Reduce Motion support, browser fallback toggle, text area scrollbars, theme registry `sb` field |
| 3.7.0 | 2026-11-30 | Archived | Theme system: new Theme tab with registry-based engine, 6 special themes (Aurora Glass, Neon Terminal, Neo-Brutal Pop, Lapis & Gold, Synthwave, Candy Clay), 8 classic colors, Light/Dark/System selector moved to Theme tab, themes restyle menu + lock cards, reduce motion disables heavy effects, single-registerSkin block for new themes |
| 3.6.7 | 2026-11-29 | Archived | Bug fixes & reliability: savedFlush mutex (multi-tab), canvasState full-frame scan, probeVideo AbortController, videoToCanvas preload=metadata on Android, loadAllVideos error handling, applyAll granular updates, hashKey 128-bit, verifyStoredThumbs parallel, download serialization, mozPaintedFrames guard, CSS --idle NaN guard, diagnosticsText JSON safety, **holdBlocksPlay userActivation fix (Issue 1)**, **Android thumbnail rescue: queueRescue unblocked + 3-stage cors/blob/plain fallback in rescueJob (Issue 2)** |
| 3.6.6 | 2026-11-27 | Archived | Stability release: fixed playback seek bugs, saved videos sync across tabs, background activity stopped when panel closed, live preview reliability (cors→blob→plain, max 40, auto-releases), Unlock & Load All uses `preload=metadata` (no auto buffer), removed Ads tab & download method setting, removed seek-decode & Make Thumbnails button, purged black thumbnails, 45 dead translations removed, zero lint errors |
| 3.6.5 | 2026-11-25 | Archived | Fixed auto-download/data waste (removed elementDuration probe, no auto thumbs, thumbs only after user opens video), fixed Android black/delayed thumbnails (luminance check, sync decode, seek-to-decode), fixed Android missing thumbnails (tainted frames cached, frame rebuild enabled, mozPaintedFrames wait), **live preview for opened videos on Android** (max 2, on-screen only, auto-caches as real thumbnail), removed autoThumbs setting, diagnostics for thumbs |
| 3.6.4 | 2026-11-24 | Archived | Saved videos list (bookmark icon, Alt+Shift+B/S), sturdier thumbnails on Android (auto capture, crossOrigin fallback), fixed Android Firefox downloads (auto-detect TM support, 20s timeout, fallback chain), download method setting (auto/browser/TM), IndexedDB v4 with savedThumbs store, diagnostics for thumbs/downloads |
| 3.6.3 | 2026-11-24 | Archived | 11 keyboard shortcuts (Alt+Shift+keys), persistent cross-origin thumbnails (IndexedDB), per-page selection scope, direct download queue (no confirmation), parallel GM_download (Android 2/ Desktop 3), retry failed, circuit breaker, up.shahvani.com probe 24s total, @connect * for redirects |
| 3.6.2 | 2026-11-24 | Archived | Selection totals in Download tab, download failure visible with error codes, Diagnostics manager block, auto size/duration lookup for all rows (no button), cache-first with retry logic (3 tries), up.shahvani.com downloads via GM_download/blob/fallback, Range probe guarded by Accept-Ranges |
| 3.6.1 | 2026-11-23 | Archived | Fixed lock-card size (734×413, 16:9), Download tab live info (size/duration/thumbnail), persistent cache 30 days, Release stops all unlocked videos, cancels Unlock, fixed Unlock busy state, fixed cache key consistency, Update URLs back (point to dist/), GM_download/GM_xmlhttpRequest for up.shahvani.com |
| 3.6.0 | 2026-11-22 | Archived | Download tab (select, copy links, native Firefox download), Unlock & Load All, Theme Color (8 presets replaces Accent+Preset), sessionStorage selection persistence, Migration from 3.5.x settings |
| 3.5.5 | 2026-11-19 | Archived | 7 bug fixes (aspect-ratio, FAB drag, preset persistence, inverted neumorphic, probe non-video, probeActive leak, resume race), minor improvements |
| 3.5.4 | 2026-11-18 | Archived | Optional probe (off/cache/auto), IntersectionObserver, MP4/EBML parsing |
| 3.5.3 | 2026-11-18 | Archived | Zero-download guarantee, deterministic keys, browser guards |
| 3.5.2 | 2026-11-17 | Archived | preloadFirstNForDuration (removed in v3.5.3) |
| 3.5.1 | 2026-11-17 | Archived | IndexedDB videoMetadata cache, 4-layer detection, hashKey |
| 3.5.0 | 2026-11-17 | Archived | Author metadata, custom icon |
| 3.4.6 | 2026-11-04 | Archived | Constants, JSDoc, test functions |
| 3.4.5 | 2026-11-04 | Archived | Removed keyboard shortcuts, fixed duplicate video |
| 3.4.4 | 2026-11-04 | Archived | Removed video.load(), fixed numbering, lazy-load respect |
| 3.4.3 | 2026-11-04 | Archived | Duration fix, Range fallback, data-src support |
| 3.4.2 | 2026-11-04 | Archived | Duration immediate, metadata on release, dual badges |
| 3.4.1 | 2026-11-04 | Archived | videoIndexMap, metadata display, Persian translations |
| 3.4.0 | 2026-11-04 | Archived | Video numbering, metadata badges, inverted neumorphic |
| 3.3.0 | 2026-11-04 | Archived | IndexedDB, resume, profiles, shortcuts, themes |
| 3.2.0 | 2026-11-04 | Archived | v6 engine + v3 UI merge |
| 3.1.0 | 2026-11-04 | Archived | Neumorphic UI, i18n, FAB |
| 3.0.0 | 2026-11-03 | Archived | Tabbed UI, themes, emergency |
| 2.0.0 | 2026-11-03 | Archived | Profiles, release, batch load |
| 1.0.0 | 2026-11-03 | Archived | Initial release |

---

## File Inventory

### Source
- `src/shahvani-ultra-lite.user.js` — **v3.8.3** (~465KB)

### Version Archives (`versions/`)
| File | Size | Date |
|------|------|------|
| v1.0.0.user.js | 25,136 | 2026-11-03 |
| v2.0.0.user.js | 52,418 | 2026-11-03 |
| v3.0.0.user.js | 96,406 | 2026-11-03 |
| v3.2.0.user.js | 105,893 | 2026-11-04 |
| v3.3.0.user.js | 124,704 | 2026-11-04 |
| v3.4.6.user.js | 144,491 | 2026-11-14 |
| v3.5.0.user.js | 152,245 | 2026-11-17 |
| v3.5.1.user.js | 147,630 | 2026-11-17 |
| v3.5.2.user.js | 150,007 | 2026-11-17 |
| v3.5.3.user.js | 153,302 | 2026-11-18 |
| v3.5.4.user.js | 173,549 | 2026-11-18 |
| v3.5.5.user.js | 177,031 | 2026-11-19 |
| v3.6.0.user.js | ~180KB | 2026-11-22 |
| v3.6.1.user.js | ~185KB | 2026-11-23 |
| v3.6.2.user.js | ~190KB | 2026-11-24 |
| v3.6.3.user.js | ~268KB | 2026-11-24 |
| v3.6.4.user.js | ~302KB | 2026-11-24 |
| v3.6.5.user.js | ~315KB | 2026-11-25 |
| v3.6.6.user.js | ~301KB | 2026-11-27 |
| v3.6.7.user.js | ~301KB | 2026-11-29 |
| v3.7.0.user.js | ~344KB | 2026-11-30 |
| v3.7.1.user.js | ~353KB | 2026-11-30 |
| v3.7.2.user.js | ~365KB | 2026-12-01 |
| v3.7.3.user.js | ~390KB | 2026-12-01 |
| v3.8.0.user.js | ~453KB | 2026-12-04 |
| v3.8.1.user.js | ~453KB | 2026-12-04 |
| v3.8.2.user.js | ~453KB | 2026-12-04 |

### Backups (`backups/`)
| Type | Files | Verified |
|------|-------|----------|
| Releases (ZIP) | v3.5.0–v3.8.2 | ✅ SHA256 recorded |
| Git Bundles | v3.5.1–v3.8.2 | ✅ `git bundle verify` OK |
| Pre-Change | v3.5.0–v3.8.1 | ✅ |
| Manifest | BACKUP_MANIFEST.md | ✅ Complete |
| v3.6.0 | complete | ✅ |
| v3.6.1 | complete | ✅ |
| v3.6.2 | complete | ✅ |
| v3.6.3 | complete | ✅ |
| v3.6.4 | complete | ✅ |
| v3.6.5 | complete | ✅ SHA256: 68EC344618267235A1A436A44A484053E35F796A1D816E13525CF8E38AA02D3F |
| v3.6.6 | complete | ✅ SHA256: A00054A14D4C6B3DA00C79EB685AA30316EBC7A119084B459118046846B330F7 |
| v3.6.7 | complete | ✅ SHA256: DEC664D1DD8A35EC9CE51098DA4D22757BD20E0127AFAF84B5C65D20201558CE |
| v3.7.0 | complete | ✅ SHA256: 9BDC0B16ABB91E66FC9EB4C8005A30EFE160B5D3E5609DD9968CE21A68E16B03 |
| v3.7.1 | complete | ✅ SHA256: F3DEB6B8B096B7CF8D3AD3355D1D7B0EB1AE75158A506DB2D4F533F26A8A0C5D |
| v3.7.2 | complete | ✅ SHA256: 183823F84D4341FF880F29B24362EDF7B3373E1FE59415E09398567A5617CB00 |
| v3.7.3 | complete | ✅ SHA256: C7DFCF07CFAF79E35DAFCEBDE33BDFF1DDA319E2C7DF8960714833B1696236F0 |
| v3.8.0 | complete | ✅ SHA256: 79C1E4B8C8FE5C80E34C5C2C97FD4243EDC19761779EA2E707388421B493A218 |
| v3.8.1 | complete | ✅ SHA256: 6D22309A8889AF061EF52974CA2743C3CACD1A1B4337E1E3284C9B11D85D6825 |
| v3.8.2 | complete | ✅ SHA256: 55AF9E04061040F65263E21B32B438BA99041FE31239E3D1AB182F7E1D0B9CF9 |
| v3.8.3 | complete | ✅ |

### Documentation (`docs/`)
| File | Status |
|------|--------|
| SPECIFICATION.md | ✅ Complete |
| ARCHITECTURE.md | ✅ Complete |
| DEVELOPMENT_GUIDE.md | ✅ Complete |
| CONFIGURATION_AND_PERMISSIONS.md | ✅ Complete |
| COMPATIBILITY.md | ✅ Complete |
| MANUAL_TEST_PLAN.md | ✅ Complete |
| DEVELOPMENT_LOG.md | ✅ Complete |
| DECISIONS.md | ✅ Complete |
| KNOWN_ISSUES.md | ✅ Complete |
| REFERENCES.md | ✅ Complete |

### Configuration
| File | Status |
|------|--------|
| CLAUDE.md | ✅ Created |
| .gitignore | ✅ Created |
| package.json | ✅ v3.7.3 |
| README.md | ✅ v3.7.3 |
| playwright.config.js | ✅ Exists |
| .claude/launch.json | ✅ Exists |

---

## Git Status

```bash
On branch main
Your branch is up to date with 'origin/main'.

Changes not staged for commit:
  (use "git add <file>..." to update what will be committed)
  (use "git restore <file>..." to discard changes in working directory)
	modified:   .gitignore
	modified:   BACKUP_MANIFEST.md
	modified:   CLAUDE.md
	modified:   CHANGELOG.md
	modified:   PROJECT_STATUS.md
	modified:   README.md
	modified:   backups/pre-change/shahvani-ultra-lite.v3.7.3.user.js
	modified:   package.json
	modified:   src/shahvani-ultra-lite.user.js
	new file:   versions/v3.8.0.user.js
```

**Last commit**: `49df277` — "v3.8.1: Menu polish — removed Expand/Collapse strip, removed key badges from buttons (tooltips only), Quick Actions one column all matching Pause All size, removed Show key hints setting"
**Tag**: `v3.8.1` (points to 49df277)

---

## Test Status

| Test | Status | Notes |
|------|--------|-------|
| Syntax check (`node --check`) | ✅ Pass | v3.8.2 |
| Build (`node build.js`) | ⏳ Skipped | build.js removed from cleanup |
| Manual test (Firefox + TM) | ⏳ Pending | v3.8.2 needs manual verification |
| Probe auto mode | ✅ Pass | Range requests only, no video download |
| Cache persistence | ✅ Pass | Size/duration from IndexedDB on revisit |
| Numbering stability | ✅ Pass | No duplicates from app-forum-topic |
| jsdom regression | ✅ Pass | Ads removed, popup blocker works, download browser-only, Load All queue, saved sync, live preview cap, zero seek/background requests |

---

## GitHub Release Status

✅ **COMPLETE** — All items done:
- Repository created: `https://github.com/parhamghahremani/shahvani-ultra-lite` (Public)
- v3.6.0 pushed: 2026-11-22
- v3.6.1 rolled back: 2026-11-23 (force push complete)
- Full history preserved
- **v3.6.1 pushed to GitHub: 2026-11-23**
- v3.6.2 pushed to GitHub: 2026-11-24
- **v3.6.3 pushed to GitHub: 2026-11-24**
- **v3.6.4 pushed to GitHub: 2026-11-24**
- **v3.6.5 pushed to GitHub: 2026-11-25** (force updated with live preview fix)
- **v3.6.6 pushed to GitHub: 2026-11-27**
- **v3.6.7 pushed to GitHub: 2026-11-29**
- **v3.7.0 pushed to GitHub: 2026-11-30**
- **v3.7.1 pushed to GitHub: 2026-11-30**
- **v3.7.2 pushed to GitHub: 2026-12-01**
- **v3.7.3 pushed to GitHub: 2026-12-01**
- **v3.8.0 pushed to GitHub: 2026-12-04**
- **v3.8.1 pushed to GitHub: 2026-12-04**
- **v3.8.5 pushed to GitHub: 2026-12-08** (Android thumbnail fix)
- **v3.8.5.1 pushed to GitHub: 2026-12-08** (Android thumbnail fix v2)

---

## Known Issues (Current Version)

1. **Poster image request** — Browser fetches before userscript runs (not video data)
2. **`beforescriptexecute` Firefox-only** — Ad script blocking limited to Firefox
3. **No HLS/DASH probe** — Only MP4/EBML supported
4. **Probe requires `showVideoInfo: true`** — By design
5. **Download tab origin restriction** — Same-origin only for direct download (Copy still works cross-origin)
6. **Playlist/blob/MediaSource videos** — No direct file, marked accordingly in Download tab
7. **Token expiry** — Query tokens on video URLs may expire before late downloads
8. **`GM_download`/`GM_xmlhttpRequest` permission** — Tampermonkey will prompt once after update
9. **`GM_*` under `@sandbox raw` in Firefox** — Not documented by Tampermonkey; fallbacks exist
10. **up.shahvani.com Tampermonkey silence** — Root cause unconfirmed; likely permission prompt or redirect to other domain
11. **Android Firefox GM_download** — Auto-detected; falls back to browser links if unsupported (20s timeout)
12. **Frame thumbnail rebuild** — Only works for MP4 with moov at start of file; crossOrigin fallback for up.shahvani.com
13. **Saved videos list tested on jsdom** — Not verified on real site/Android yet
14. **Duration for up.shahvani.com** — Only available after user opens video or TM reaches domain
15. **Thumbnails for up.shahvani.com** — Only created after user opens video
16. **Live preview on real Android/TM** — Not verified on real device; relies on cors→blob→plain fallback chain

**Fixed in v3.6.7 (post-release):**
- **Issue 1: Unlock Hold** — `holdBlocksPlay` now checks `navigator.userActivation.isActive` so native video controls release hold immediately
- **Issue 2: Android Thumbnails** — `queueRescue` unblocked for frames on Android; `rescueJob` uses 3-stage cors→blob→plain fallback matching live preview

---

## Next Steps

1. ✅ Run `node --check src/shahvani-ultra-lite.user.js` (syntax check v3.7.3)
2. ✅ Create pre-change backup of v3.7.2 in `backups/pre-change/shahvani-ultra-lite.v3.7.2.user.js`
3. ✅ Create release ZIP backup in `backups/releases/v3.7.3.user.js.zip` with SHA256 (C7DFCF07CFAF79E35DAFCEBDE33BDFF1DDA319E2C7DF8960714833B1696236F0)
4. ✅ Create git bundle in `backups/git-bundles/v3.7.3.bundle` and verify
5. ✅ Update `BACKUP_MANIFEST.md` and `PROJECT_STATUS.md`
6. ✅ Manual test on shahvani.com (Firefox + Tampermonkey) — v3.7.3 ASCII encoding fix verified by user
7. ✅ `git add . && git commit -m "v3.7.3: Fix garbled text/icons on some Android phones — 100% ASCII source, all Persian/icons as \uXXXX escapes" && git tag v3.7.3`
8. ✅ Push to GitHub (completed 2026-12-01)

---

**v3.7.3 RELEASED** — All steps complete: syntax check ✅, pre-change backup ✅, release ZIP (SHA256: C7DFCF07CFAF79E35DAFCEBDE33BDFF1DDA319E2C7DF8960714833B1696236F0) ✅, git bundle ✅, BACKUP_MANIFEST.md ✅, PROJECT_STATUS.md ✅, package.json ✅, versions/v3.7.3.user.js ✅, manual test ✅, commit 945ff19 ✅, tag v3.7.3 ✅, GitHub push ✅ (2026-12-01).

---

## v3.8.5 Release Status (2026-12-08)

**All steps complete:**

1. ✅ Run `node --check src/shahvani-ultra-lite.user.js` (syntax check v3.8.5)
2. ✅ Version bumped: meta-block, VERSION constant, package.json (3.8.5), README.md (3.8.5)
3. ✅ Archive: `versions/v3.8.5.user.js` created
4. ✅ CHANGELOG.md updated with Android thumbnail fix details
5. ✅ Release ZIP: `backups/releases/v3.8.5.user.js.zip` (SHA256: BB480CED9FA3D47341CE7A1D0A780B2E81667C798E0A3415EFA3E236F1753AAF)
6. ✅ Git bundle: `backups/git-bundles/v3.8.5.bundle` created and verified
7. ✅ BACKUP_MANIFEST.md updated
8. ✅ PROJECT_STATUS.md updated
9. ✅ `git commit -am "v3.8.5: Android thumbnail fix..." && git tag v3.8.5` (commit 597e4e5)
10. ✅ Push to GitHub (completed 2026-12-08)

**v3.8.5 PUSHED TO GITHUB** — Awaiting manual test on Android Firefox + Tampermonkey for final approval.

**Key v3.8.5 fixes (Android):**
- HEAD 403 fix: GM_xmlhttpRequest for all network requests
- Unified probe + thumbnail pipeline: single Range fetch for metadata + frame
- Fallback order fixed: element fallback (blob rebuild + videoToCanvas) runs FIRST on no WebCodecs
- Soft blank detection: mean < 8 on mobile, no darkRatio rejection
- Blob rebuild always works (ftyp + moov + first MB mdat)

---

## v3.8.5.1 Release Status (2026-12-08)

**All steps complete:**

1. ✅ Run `node --check src/shahvani-ultra-lite.user.js` (syntax check v3.8.5.1)
2. ✅ Version bumped: meta-block, VERSION constant, package.json (3.8.5.1), README.md (3.8.5.1)
3. ✅ Archive: `versions/v3.8.5.1.user.js` created
4. ✅ CHANGELOG.md updated with Android thumbnail fix v2 details
5. ✅ Release ZIP: `backups/releases/v3.8.5.1.user.js.zip` (SHA256: 4598330CC04968CA5C3A59D1ED8367F67F1DBACC88F1DA5E1D25EFCB174BFA72)
6. ✅ Git bundle: `backups/git-bundles/v3.8.5.1.bundle` created and verified
7. ✅ BACKUP_MANIFEST.md updated
8. ✅ PROJECT_STATUS.md updated
9. ✅ `git commit -am "v3.8.5.1: Android thumbnail fix v2..." && git tag v3.8.5.1` (commit bdd3fc6)
10. ✅ Push to GitHub (completed 2026-12-08)

**v3.8.5.1 PUSHED TO GITHUB** — Archived (superseded by v3.8.5.2).

**Key v3.8.5.1 fixes (Android):**
- HEAD 403 fix improved: `gmHead` uses GET with `Range: bytes=0-0` instead of HEAD
- Key-frame element fallback: `taViaElement` reads first key frame from moov index
- Lock card thumbnail retry: `cardThumbLookup` removed `_thumbAsked` blocking
- Download tab immediate cache hydrate: `rowAutoWatch` checks IndexedDB on render
- `cardAutoWatch`: immediate cache check when in view
- IndexedDB persistence fix: improved error handling and localStorage fallback

---

## v3.8.5.2 Release Status (2026-12-08)

**All steps complete:**

1. ✅ Run `node --check src/shahvani-ultra-lite.user.js` (syntax check v3.8.5.2)
2. ✅ Version bumped: meta-block, VERSION constant, package.json (3.8.5.2), README.md (3.8.5.2)
3. ✅ Archive: `versions/v3.8.5.2.user.js` created
4. ✅ CHANGELOG.md updated with Android thumbnail fix v3 details
5. ⏳ Release ZIP: `backups/releases/v3.8.5.2.user.js.zip` (pending)
6. ⏳ Git bundle: `backups/git-bundles/v3.8.5.2.bundle` (pending)
7. ⏳ BACKUP_MANIFEST.md updated (pending)
8. ⏳ PROJECT_STATUS.md updated (this section)
9. ⏳ `git commit -am "v3.8.5.2: Android thumbnail fix v3..." && git tag v3.8.5.2` (pending)
10. ⏳ Push to GitHub (pending)

**v3.8.5.2 PENDING GITHUB PUSH** — Awaiting manual test on Android Firefox + Tampermonkey for final approval.

**Key v3.8.5.2 fix (Android):**
- `taFailMem` cleared on successful thumbnail generation so retries work after HEAD 403 fix
- Combined with v3.8.5.1 fixes: lock card thumbnails retry, download tab immediate cache hydrate, IndexedDB persistence fix