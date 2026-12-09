# Shahvani Ultra Lite - CHANGELOG 3.8.5 (from 3.8.4)

## Fixed: thumbnails on Firefox for Android
**Cause (from your diagnostics):** `webcodecs: false` and `the video element gave no usable picture`. Firefox for Android has no WebCodecs, and a `<video>` frame drawn on a canvas is blank there. 3.8.4 had only these two ways to get pixels. It also wasted ~3 MB (two 1.5 MB reads).

**Fix:** a software H.264 decoder for ONE key frame, written in plain JavaScript. It does not use the browser's video stack at all.
- Supports baseline / main / high, CAVLC and CABAC, intra 4x4 / 8x8 / 16x16, I_PCM, several slices, cropping, 8-bit 4:2:0.
- Checked bit-exact against ffmpeg on 12 test streams (all profiles, CAVLC/CABAC, 8x8 transform, slices, odd sizes, noise at qp 1). I_PCM is implemented but no test stream contained one.
- The loop filter is skipped on purpose (invisible at 240 px; 40-54 dB PSNR against the filtered picture).
- 720p: ~70 ms in Node; the page gets a breath every few macroblock rows.

## Changes
- **Route order:** WebCodecs -> JavaScript decoder -> `<video>` element (skipped on Android: blank frames, saves the 1.5 MB read).
- **Opened videos** (old "rescue" route) try the same engine first, so they work on Android too.
- **Diagnostics:** `thumbAuto.viaSoft` counts pictures made by the JavaScript decoder; `thumbAuto.recent` lists why each route failed.
- **Not supported by the decoder** (falls to the next route): interlaced, 4:2:2/4:4:4, >8 bit, scaling matrices, slice groups, lossless, HEVC/AV1.
- **Theme previews** (squares in the Theme tab) now receive every variable of a theme, not only the common ones (needed by the grid, petal and paper-rule backgrounds).
- **Registry:** the `logo` field of a theme now also accepts `bp`, `ink` and `petal`.
- **What is new** (Data > About) lists the three themes (English and Persian).

## Added: three more special themes
**Blueprint**, **Paper & Ink** and **Sakura** join the Theme tab (now 9 special themes + the classic colors). Each one has a dark and a light version, its own logo, scrollbar, preview square and lock-card colors on the page, and works with the accent color picker.
- **Blueprint** (dark: blueprint blue with a grid; light: "draft" paper): dashed technical frames, mono labels, `//` section marks, outlined buttons; logo = dashed frame with corner marks and a bolt; scrollbar = dashed rail with a framed thumb.
- **Paper & Ink** (light: cream paper with ruled lines and a margin line; dark: charcoal paper): serif type, ink-black buttons and stamp-like card edges, vermilion accent with a hand-drawn tab underline; logo = ink drop with a bolt; scrollbar = pen line with a pen-nib thumb.
- **Sakura** (light: blossom pink; dark: "Sakura Night"): soft petal dots, rounded cards, gradient tabs / switches / primary buttons, round check boxes; logo = five-petal blossom with a bolt; scrollbar = pink pill.
- Works with everything added in 3.8.3 - 3.8.5 (Download rows, Saved rows, lock cards with thumbnails): no change to the decoder, the thumbnail routes or any setting.

## Tested (Chromium, Android user agent, WebCodecs removed)
Lock cards, Download rows and Saved rows get thumbnails; 65-95 KB read per video; reload = 0 requests.
Themes (Chromium): the Theme tab lists 9 special themes; Blueprint, Paper & Ink and Sakura were opened in dark and light on Overview, Download (rows) and Theme tab with no script error; the theme CSS is correctly scoped and balanced; the rest of the script is unchanged (only the description line, one doc comment, the theme / logo blocks, one preview line and the What-is-new item differ from the 3.8.5 you sent). The file is still 100% ASCII and lint gives the same result as before.
