# Shahvani Ultra Lite — Changelog

## 3.8.0 — Remembered menu, customizable shortcuts, new logo, new Overview, faster

### Menu memory
- **Every menu section remembers whether it is open or closed** — across page reloads, other pages of the site, and closing / opening the menu.
  Long, rarely used sections (Keyboard shortcuts, Space and memory, About, Details, Theme code, Video info) start **closed**; you only store the difference.
  Before, every re-render opened all sections again (even after changing one option).
- The menu also remembers the **last tab** and the **scroll position of each tab**.
- *Expand all / Collapse all* above tabs with several sections, and **Reset menu layout** in Data.
- Closed long sections are not even built until you open them.
- This memory is kept apart from the settings (it is not part of a backup).

### Keyboard shortcuts (Data tab) — fully customizable
- Every action has its own **on / off switch** and its own **key**; tap the key to edit it.
- Edit by **pressing the keys**, or with the picker (Ctrl / Alt / Shift / Meta chips + a key list) that also works with an on-screen keyboard. Esc cancels, Backspace clears.
- **Conflicts are caught**: if the combination is already used, you are asked: **Swap** (the other action gets the old shortcut of the one you are changing), **Replace** (the other loses its shortcut) or **Cancel**. Enabling an action whose key is taken asks the same.
  Imported or older data with a clash is shown with a red mark and the second action does not run.
- Guards: a shortcut needs Alt, Ctrl or Meta (Shift alone would break typing); Esc is reserved for closing the menu; warnings for combos browsers usually keep (Ctrl+W, Ctrl+T, ...) and for Ctrl+Alt (AltGr);
  AltGr presses, key repeat and IME composition are ignored; capture mode never triggers actions; the shortcut table is rebuilt only when settings change.
- **Start of the default keys** can be changed for all at once: Alt+Shift (default; it also switches the language on Windows), Ctrl+Alt or Ctrl+Shift. Your own keys are not affected.
- New actions (no key until you give one): open each tab, switch light / dark, next theme. New key **Alt+Shift+/** opens this list.
- **Key hints** on buttons (only with a mouse or keyboard), *Restore all defaults*, *Copy the list*.
- The menu button and Esc always work; the floating button always works.
- Moved in Data: **Backup is first**, then Space and memory, Keyboard shortcuts, About.

### New logo and icons
- The lightning emoji is gone. One **SVG sprite** gives a shield-with-bolt logo, plus a **variant per theme**: glass drops (Aurora), `>_` (Terminal), chunky bolt (Brutal), eight-point star (Lapis & Gold), striped sun (Synthwave), soft blob (Clay). Colors follow the theme and the accent color.
- Used on the floating button and in the header; the check mark and the close button are SVG too. The floating button shows a red ring in emergency mode. The same logo is the script icon (`@icon`).

### Overview (redesigned)
- Status switch, then **locked videos**, **locked frames** and **estimated data kept from loading** (from the sizes the lookup already knows; unknown ones are counted separately; says when the lookup is off).
- An emergency banner with a button to turn it off.
- **Loaded videos**: each with Pause and Lock again.
- **Quick actions** as a grid with key hints; the technical counters moved into **Details** (closed by default).

### Other tabs
- **Frames merged into Page**: the tab is now *Page & Frames* (7 tabs). An old saved "Frames" tab opens Page.
- **Video presets**: Gentle / Balanced / Max saving (shows *Custom* when your mix differs).
- **Look** regrouped: Language, Floating button (side, opacity, **count badge** — the setting finally works), Menu (text size, compact, themed scrollbar, reduce motion, **show option descriptions** to shorten the menu), Video info.
- **Theme**: *Lock card style* (moved from Look) and **Theme code** (copy / apply a short `SHV1:...` code with theme, mode and accent).
- **Data**: *Backup* gains **Save as file / Load from file**; new **Space and memory** (clear thumbnail cache, video info cache, resume positions) and **What is new** + **Recent errors** in About; Diagnostics gains a self-check (storage, IndexedDB, browser features) and the menu layout.

### Performance
- **Bursts of new videos**: all layout reads happen before all writes. 800 videos added at once: 944 ms -> about 200 ms; 100 videos no longer produce a long task.
- **Start-up**: only the floating button is built at start; the menu is built when first opened (about 126 ms -> about 30 ms on a 60-video page in the test browser).
- The 15 s auto-release timer only runs while the option is on. No timers while the menu is closed.

### Accessibility
- Tab buttons: arrow keys, Home and End (RTL aware); focus returns to the floating button when the menu closes; soft edges show that more tabs are hidden.

### Fixed
- **Header could be wider than the screen** in the Terminal theme in English (the close button was cut off): the sheet grid column can now shrink.
- Sections no longer re-open themselves when you change an option.
- Tap targets of the new small controls are at least 30 px.

### Under the hood
- The source is still 100% ASCII (see 3.7.3). Lint is clean (only 10 harmless style notes); a few silent `catch` blocks on the new paths now write to the error log.
- Test hook `__SHV_TEST__` gained the new functions.

### Not in this version
- Download tab changes, settings search, pinned "My controls", haptics (left out on request).

### Checked
- Layout audit again over 392 + 1,764 combinations (320x568 / 412x860 / 1280x800, EN / FA, text sizes, 7 themes x dark / light, 7 tabs with every section expanded): nothing overflows, clips, is tiny or too small to tap.
- Shortcut engine: validation, real key presses, custom keys, disabled actions, master switch, prefix change, swap / replace, restore, capture with Esc. Persistence: reload restores tab, sections and scroll; settings changes do not re-open sections.

---

## خلاصهٔ فارسی (۳٫۸٫۰)
- **حافظهٔ منو:** باز یا بسته بودن هر کادر (و آخرین تب و محل اسکرول) با رفرش، رفتن به صفحه‌های دیگر سایت و بستن و باز کردن منو حفظ می‌شود. کادرهای بلند (میانبرها، فضا و حافظه، دربارهٔ اسکریپت، جزئیات) پیش‌فرض بسته‌اند و تا باز نشوند ساخته نمی‌شوند. «باز/بستن همه» و «بازنشانی چیدمان» هم هست.
- **میانبرهای کاملاً قابل تنظیم:** برای هر عملیات سوئیچ روشن/خاموش و کلید دلخواه (با فشردن کلیدها یا انتخاب‌گر لمسی)؛ تداخل با پرسش «جابه‌جایی / جایگزینی / انصراف» که در جابه‌جایی، عملیات تداخل‌دار میانبر قبلی را می‌گیرد؛ شروع پیش‌فرض (Alt+Shift، Ctrl+Alt یا Ctrl+Shift)؛ عملیات تازه (رفتن به هر تب، تعویض روشن/تیره، تم بعدی)؛ راهنمای کلید روی دکمه‌ها؛ هشدار برای ترکیب‌های مرورگر؛ بازگشت به پیش‌فرض و کپی فهرست.
- **ترتیب تب داده:** پشتیبان‌گیری اول (با ذخیره/بارگذاری فایل)، بعد فضا و حافظه، بعد میانبرها، بعد دربارهٔ اسکریپت.
- **لوگو و آیکون تازه:** سپر با رعد به‌جای ایموجی، با یک نسخهٔ جدا برای هر تم؛ آیکون ✓ و ✕ هم SVG شدند؛ حلقهٔ قرمز در حالت قفل اضطراری.
- **نمای کلی تازه:** ویدیو و فریم قفل‌شده، حجم تخمینیِ جلوگیری‌شده از بارگذاری، فهرست ویدیوهای بارگذاری‌شده با «توقف» و «قفل دوباره»، شبکهٔ عملیات سریع، و جزئیات فنی در کادر بستهٔ «جزئیات».
- **تب‌ها:** فریم‌ها در «صفحه و فریم‌ها» ادغام شد؛ پیش‌تنظیم‌های ویدیو (ملایم/متعادل/بیشترین صرفه‌جویی)؛ تب ظاهر دوباره گروه‌بندی شد و «نشان عددی دکمه» حالا کار می‌کند؛ در تب تم «سبک کارت‌های قفل» و «کد تم» اضافه شد.
- **سرعت:** اضافه‌شدن ۸۰۰ ویدیو یک‌جا از ۹۴۴ به حدود ۲۰۰ میلی‌ثانیه؛ شروع اسکریپت حدود ۴ برابر سریع‌تر؛ تایمر آزادسازی فقط وقتی لازم است.
- **باگ:** در تم ترمینال انگلیسی سربرگ از صفحه بیرون می‌زد و دکمهٔ بستن نیمه‌بریده بود؛ رفع شد.
- **انجام نشد (طبق خواسته):** تغییرات تب دانلود، جستجوی تنظیمات، «کنترل‌های من»، لرزش.

---

## 3.7.3 — Fix: garbled text and icons on some Android phones

### Fixed
- **Menu text and icons shown as unreadable letters** (Persian and English, the lightning-bolt button too) on some phones.
  - Cause: the script file contained raw UTF-8 text (Persian words, the lightning bolt, check marks, arrows). When a browser
    reads an unlabeled script file it guesses the encoding from the phone's language. On a Persian-locale
    Firefox for Android the guess can be an Arabic-script legacy encoding (windows-1256), so every non-ASCII character was decoded wrongly:
    the bolt became a few letters and the Persian text became nonsense. It happens when the script is installed from a file
    or link; it did not happen on the phone that got the script by editing an existing install (pasted text is already decoded).
  - Fix: the whole source is now **100% ASCII**. Every Persian letter, icon and symbol is written as a `\uXXXX` escape, so it reads
    the same under any encoding (UTF-8, windows-1252, windows-1256, ...).
  - Reproduced and checked: the 3.7.2 file loaded as windows-1256 or windows-1252 showed garbled text; the 3.7.3 file shows the same
    correct text under all three decodings.
  - Verified that nothing else changed: 3,328 strings, 88 template literals and 38 regular expressions are identical to 3.7.2
    (AST comparison; regular expressions compared on all 65,536 BMP characters). Menu, themes, scrollbar and accent color behave as before.

### Notes
- A comment right under the metadata block explains this, because a future edit that pastes raw Persian text into the file would
  bring the bug back. New non-ASCII text must be written as `\uXXXX`.
- If a phone still shows garbled text after updating, remove the script completely in Tampermonkey and install 3.7.3 again
  (an old copy can stay cached).

---

## خلاصهٔ فارسی (۳٫۷٫۳)
- مشکل «حروف و آیکون‌های ناخوانا» روی sommige گوشی‌ها رفع شد: فایل اسکریپت متن خام UTF-8 داشت و فایرفاکس اندروید با زبان فارسی گاهی رمزگذاری را اشتباه (ویندوز-۱۲۵۶) حدس می‌زد؛ در نتیجه ⚡ و فارسی به حروف بی‌معنی تبدیل می‌شد.
- حالا کل فایل فقط ASCII است و همهٔ حروف و آیکون‌ها با `\uXXXX` نوشته شده‌اند، پس با هر رمزگذاری یکسان خوانده می‌شود.
- هیچ رفتار دیگری تغییر نکرده است (۳٬۳۲۸ رشته، ۸۸ قالب و ۳۸ عبارت باقاعده با نسخهٔ قبل یکسان‌اند).
- اگر بعد از به‌روزرسانی هنوز ناخوانا بود: اسکریپت را کامل از Tampermonkey حذف و ۳٫۷٫۳ را دوباره نصب کن.

---

## 3.7.2 — Readability, light/dark versions of every theme, custom accent

### Added
- **Light and dark version of every special theme.** The Light / Dark / System selector in the Theme tab now works for all of them:
  - Aurora Glass: dark glass + **Milk Glass** (light lavender glass)
  - Neon Terminal: dark phosphor + **Paper Terminal** (cream paper, dark-green ink)
  - Neo-Brutal Pop: light + **Brutal Night** (dark cards, white borders, hard shadows)
  - Lapis & Gold: dark lapis + **Ivory Tile** (ivory with gold)
  - Synthwave: dark neon + **Sunset Pop** (light pink-orange sunset)
  - Candy Clay: light + **Midnight Clay** (dark puffy clay)
  Each version also has its own scrollbar colors, lock-card colors on the site, and preview square.
- **Accent color** (Theme tab): *Auto* (the theme's own), the 8 classic colors, and a free color picker.
  The accent drives buttons, tabs, switches, scrollbar, floating button, glows and the lock cards on the site.
  *Back to Classic* also clears it. Stored as `accentOverride` (empty = auto).

### Fixed / improved
- **Text size**: nothing is smaller than 11px any more, also with *Small* text size (section titles, labels, footer, key hints, notes, theme names).
- **Contrast in light mode**: secondary text (`--mut`) darkened to reach at least 4.5:1 on cards; the accent used as text
  (quality label, active icon buttons) now uses `--act` (a darker accent in light mode) so it stays readable.
- **Download rows on narrow screens (< 380px)**: the three action buttons now sit in one row under the info instead of a tall column, and the
  duration / size chips no longer break into single characters.
- **Header subtitle** no longer wraps on very narrow screens (it is shortened with an ellipsis).
- **Tab strip**: the selected tab is brought into view automatically (also when the tab changes through a shortcut), and the strip keeps its position when the menu re-renders.
- **CSP safety**: preview squares and accent dots set colors through the DOM (`style.setProperty`) instead of `style` attributes.

### Changed (theme engine)
- The six special themes now declare a dark and a light token set (`tokens: { dark: {...}, light: {...} }`) and use variables for their effects.
  Glows, gradients and borders are derived from `--ac` / `--ac2` with `color-mix`, so the accent color changes them too.
- New optional token `--act` (accent used as text). Extra theme variables (`--ink`, `--paper`, `--cl-*`, ...) can be defined per mode.
- `skinCss(skin, override)` and `pageVars(skin, mode, override)` accept the accent override; `modes` is optional (default: both).
- Preview CSS can target the mode with `&[data-mode="light"] .pv{...}`.

### Checked
- 2,688 layout combinations (4 screen sizes from 320x568 to 1280x800, Persian / English, 3 text sizes, 7 themes x dark / light, 8 tabs) plus a focused re-run: no overflow, clipped text, off-screen sheet, tiny text or small tap targets.

---

## خلاصهٔ فارسی (۳٫۷٫۲)
- هر ۶ تم ویژه حالا نسخهٔ تیره و روشن دارد (شفق ← شفق شیری، ترمینال ← ترمینال کاغذی، بروتالیست ← شب بروتالیست، کاشی ← کاشی عاجی، سینت‌ویو ← غروب روشن، خمیر ← خمیر نیمه‌شب) و انتخاب‌گر روشن/تیره/سیستم برای همه آزاد است.
- بخش جدید «رنگ تأکید» در تب تم: خودکار، ۸ رنگ کلاسیک و انتخاب رنگ دلخواه؛ روی دکمه‌ها، تب‌ها، سوئیچ‌ها، نوار اسکرول، درخشش‌ها و کارت‌های روی سایت اثر می‌گذارد.
- هیچ متنی کوچک‌تر از ۱۱px نیست؛ کنتراست متن کم‌رنگ و رنگ تأکید در حالت روشن بهتر شد.
- ردیف دانلود روی صفحه‌های باریک (کمتر از ۳۸۰px) مرتب‌تر شد؛ زیرعنوان سربرگ دیگر دو خطی نمی‌شود؛ تب انتخاب‌شده خودکار به دید می‌آید.

---

## 3.7.1 — Themed scrollbars

The menu now draws its own scrollbar instead of the browser's, and every theme has its own.

### Added
- **Menu scrollbar** (rail + thumb) for the scrolling area of the menu. The real scrolling stays native
  (touch, mouse wheel, keyboard, momentum); the bar only draws the position and adds:
  - drag the thumb to scroll fast, tap the rail to page up / down;
  - a larger invisible touch area around the thumb (finger friendly), minimum thumb length 40px;
  - auto-hide about 1.2 s after scrolling stops; shown while the mouse is over the menu on desktop;
  - placed on the reading-direction side (left edge in Persian, right edge in English) as an overlay, so the layout width does not change.
- **One scrollbar per theme**
  - *Classic colors* (Classic, Midnight, Forest, Sunset, Monochrome, Ocean, Coral, Rose): a round thumb in the theme's accent gradient - only the color changes.
  - Aurora Glass: glass rail with a violet-to-cyan glowing thumb.
  - Neon Terminal: dotted rail with a segmented green block thumb.
  - Neo-Brutal Pop: thick black-bordered rail and thumb with a hard shadow.
  - Lapis & Gold: lapis rail with a gold thumb and a small star ornament.
  - Synthwave: neon yellow-pink-violet thumb with glow.
  - Candy Clay: sunken rail with a puffy raised thumb.
- Theme preview squares show a tiny scrollbar of their theme.
- Setting **Themed scrollbar** (Look tab, Layout section, on by default). Off = the browser scrollbar, tinted with the accent color.
- Text areas now use a thin accent-colored scrollbar.

### Changed
- Theme registry: new optional field `sb` (CSS for `.vsb-rail` / `.vsb-thumb`) and `.pvsb` for the preview.
  A theme without `sb` automatically gets the round accent-gradient thumb, so token-only themes need nothing extra.
- With *Reduce menu motion*: no fade, glow is removed, and the bar stays visible while the content scrolls (nothing flickers).
- The scroll area is now wrapped in a `.bw` container (the scrollbar sits inside it).

### Performance
- One passive scroll listener, throttled with `requestAnimationFrame`, moving the thumb with `transform` only.
- A `ResizeObserver` follows the menu content only while the menu is open; it is disconnected when the menu closes.

### Notes
- The horizontal tab strip keeps its hidden scrollbar.
- Firefox only allows color / thin-or-hidden for native scrollbars, which is why the bar is drawn by the script.

---

## خلاصهٔ فارسی (۳٫۷٫۱)
- منو حالا نوار اسکرول مخصوص خودش را دارد و از نوار مرورگر استفاده نمی‌کند؛ اسکرول واقعی همان قبلی است (لمس، چرخ ماوس، کیبورد).
- دستهٔ نوار قابل کشیدن است و با لمس ریل صفحه‌به‌صفحه جابه‌جا می‌شود؛ بعد از حدود ۱٫۲ ثانیه محو می‌شود.
- هر تم نوار خودش را دارد: رنگ‌های کلاسیک فقط رنگ دسته را عوض می‌کنند و تم‌های ویژه شکل مخصوص خودشان را دارند.
- سوئیچ «نوار اسکرول تم‌دار» در تب ظاهر (پیش‌فرض روشن)؛ خاموش = نوار مرورگر با رنگ تم.
- با «کاهش حرکت منو» بدون محوشدن و درخشش، و نوار هنگام اسکرول ثابت می‌ماند.

---

## 3.7.0 — Theme system

A new **Theme** tab (between *Look* and *Data*) with a registry-based theme engine.
Settings are migrated automatically; nothing the user configured is lost.

### Added
- **Theme tab**: square boxes with a small live preview of each theme; tapping a box applies it at once.
  - **Special themes** (6): Aurora Glass (dark), Neon Terminal (dark), Neo-Brutal Pop (light), Lapis & Gold (dark),
    Synthwave (dark), Candy Clay (light).
  - **Classic colors** (8): Classic (teal), Midnight, Forest, Sunset, Monochrome, Ocean, Coral, Rose
    (the old *Theme Color* choices, now small token-only themes).
  - A *Back to Classic* button.
- **Light / Dark / System** selector moved from *Look* to the Theme tab. A theme that has only one version
  (for example Neon Terminal is dark-only, Candy Clay is light-only) locks the selector and says so.
- Themes restyle the whole menu: floating button, header, tabs, cards, switches, checkboxes, buttons,
  Download tab (rows, thumbnails, chips, icon buttons), toast, text areas and shortcut keys.
- Themes also color the **lock cards on the site** (placeholders), so the page matches the menu.
- **Reduce menu motion** now also switches off theme effects (blur, glow animation, scanlines, masks).

### Changed
- Theme engine (`SKIN REGISTRY` section, right after `ENUMS`):
  - A theme is one `registerSkin({...})` block: id, group, names, modes, accent(+accent2), menu tokens,
    optional page-card colors, optional extra CSS and optional preview CSS.
  - Extra CSS is written flat; selectors are scoped to the theme automatically (`scopeCss`), `&` means the menu root.
    No CSS nesting is used, so it works on older Firefox versions too.
  - The Theme tab, preview squares, settings validation and page-card colors are generated from the registry:
    **adding a theme needs no other code change.**
  - Only the active theme's CSS is injected into the menu (previews use a few tiny shared rules).
- Settings: `themeColor` is replaced by `skin`. Old values migrate (`default` -> `classic`, other colors keep their id;
  3.5.x `accent` / `themePreset` map to the nearest classic color). Unknown or removed theme ids fall back to Classic.
- The *Theme Color* section and its color dots were removed from the Look tab.
- `__SHV_TEST__` exports: `THEME_COLORS` replaced by `SKINS`, `registerSkin`, `scopeCss`, `skinCss`, `currentSkin`, `pageVars`, `resolvedTheme`.

### Fixed
- Menu accent was forced with inline styles; it now comes from the theme variables (single source of truth).

### How to add a theme (short)
1. Copy any `registerSkin({...})` block in the `SKIN REGISTRY` section.
2. Give it a new `id`, `name`, `modes`, `accent` (and `accent2` for gradients).
3. Set the `tokens` you want (`--bg --bg2 --fg --mut --bd --card --on`), optionally `page`, `css`, `pv`.
4. Done: it appears in the Theme tab automatically.

---

## خلاصهٔ فارسی (۳٫۷٫۰)
- تب جدید «تم» بین «ظاهر» و «داده» با مربع‌های پیش‌نمایش و اعمال فوری.
- ۶ تم ویژه: شفق شیشه‌ای، ترمینال نئون، بروتالیست رنگی، کاشی لاجورد و زر، سینت‌ویو غروب، خمیر نرم.
- ۸ رنگ قدیمی در گروه «کلاسیک رنگی» حفظ شد؛ بخش «رنگ تم» حذف شد و تنظیمات قدیمی خودکار منتقل می‌شوند.
- انتخاب روشن/تیره/سیستم به تب تم رفت؛ تم‌های تک‌حالته آن را قفل می‌کنند.
- کارت‌های قفل روی سایت هم رنگ تم را می‌گیرند.
- «کاهش حرکت منو» افکت‌های سنگین تم‌ها (blur، درخشش، خطوط اسکن) را خاموش می‌کند.
- افزودن تم جدید فقط یک بلوک `registerSkin` است.

---

## [3.6.7] - 2026-11-29 — Bug fixes & reliability improvements

All 16 issues from the v3.6.6 code review have been fixed. No new features added — this is a pure correctness and reliability release.

### Critical Fixes
- **savedFlush() race condition (multi-tab):** Added localStorage mutex with 500ms TTL to prevent read-merge-write data loss when multiple tabs save simultaneously
- **canvasState() small black region detection:** Upgraded from 24×24 downsample to full-frame scan (up to 64×64) + dark-ratio check to catch small black regions the downsample missed
- **probeVideo() hang prevention:** Added AbortController with fast abort checks between stages; `gmHead` and `gmRange` now check `signal.aborted` before starting; 24s total timeout now enforced even on stalled manager requests

### High Fixes
- **videoToCanvas() Android full-video download:** Switched to `preload='metadata'` on Android to avoid downloading entire video when only a thumbnail frame is needed
- **loadAllVideos active counter bug:** Error handler now attached first and guarantees `active--` on error, preventing queue stall when a video fails to load
- **applyAll() full UI rebuild for trivial changes:** Granular updates for 20+ trivial settings (theme, lang, showVideoInfo, etc.) — only full rebuild for `enabled`, `profile`, and other structural changes

### Medium Fixes
- **hashKey() collision risk:** Upgraded from 64-bit (two FNV-1a passes) to 128-bit (four FNV-1a passes) eliminating collision risk for IndexedDB keys
- **verifyStoredThumbs() sequential bottleneck:** Parallelized with `Promise.allSettled` — was 4s timeout per thumbnail sequentially, now all run concurrently
- **Cross-origin download serialization:** `DL_CONCURRENCY` (2 Android / 3 Desktop) now properly limits concurrent manager downloads including cross-origin up.shahvani.com
- **mozPaintedFrames Firefox-only guard:** Added `typeof` check — other browsers now skip the painted-frames check instead of treating `-1` as unpainted

### Low Fixes
- **CSS `--idle` NaN guard:** Added `Number.isFinite` check before setting CSS custom property
- **diagnosticsText() JSON.stringify safety:** Added try/catch serialization for `settings` and `thumbWhy` objects to prevent circular reference crashes

### Other
- Updated version to 3.6.7 in meta-block, VERSION constant, package.json, README.md
- All existing tests pass; no behavioral changes for working features

### Fixes in 3.6.7 (post-release, this build)
- **Unlock & Load All hold release on mouse click (Windows Firefox):** Added `click` event listener alongside `pointerdown`/`keydown` to ensure clicking on video controls (which doesn't bubble as `pointerdown` in Firefox) also releases the 30s playback hold. Space key already worked because it fired `keydown`.
- **Android thumbnail persistence across refresh:** Fixed two issues:
  1. Frame rescues for cross-origin videos (up.shahvani.com) were skipped on Android (`queueRescue` returned early for `IS_ANDROID`). Now frame rescues run on Android too, persisting thumbnails via the manager blob route so they survive refresh.
  2. `savedThumbsLoad()` now runs at startup (before UI), loading thumbnails for saved videos from IndexedDB `savedThumbs` store into memory so they appear in Download tab immediately after refresh without re-opening videos.
- **Issue 1: Unlock Hold (Windows Firefox)** — `holdBlocksPlay()` now checks `navigator.userActivation.isActive` so native video controls release hold immediately when clicked (fixes play/pause stopping playback).
- **Issue 2: Android Thumbnails** — `queueRescue()` unblocked for frames on Android (removed early return for `thumbsBlocked()`); `rescueJob()` uses 3-stage cors→blob→plain fallback matching live preview, ensuring cross-origin thumbnails persist to `savedThumbs` (IndexedDB) and survive refresh.

## [3.6.6] - نسخه‌ی پایداری

هدف این نسخه: رفع باگ‌های پیداشده در بازبینی، ساده‌تر و سبک‌تر کردن اسکریپت، و حفظ همه‌ی اصول (بدون دانلود خودکار، کمترین مصرف اینترنت، تامبنیل کش‌شده). قابلیت جدیدی اضافه نشده است.

### رفع باگ
- **پخش به ثانیه‌ی ۰ برمی‌گشت:** seek کمکیِ ساخت تامبنیل بعد از گرفتن فریم، موقعیت پخش را به مقدار قبلی برمی‌گرداند، حتی اگر کاربر وسط کار Play زده بود. کل مکانیزم seek حذف شد (پایین را ببینید).
- **seek روی ویدیوهای خودِ سایت، حتی با اسکریپت خاموش:** با باز کردن تب دانلود، ویدیوهای سایت که فقط متادیتا داشتند seek می‌شدند و داده می‌گرفتند. با حذف seek این هم رفع شد.
- **از دست رفتن ذخیره‌شده‌ها در چند تب:** هر تب کل فهرست خودش را می‌نوشت و موردهای تب دیگر را پاک می‌کرد. حالا هر نوشتن، اول با فهرست موجود در حافظه‌ی مرورگر ادغام می‌شود (فقط موردی حذف می‌شود که همین تب حذف کرده باشد). با رویداد `storage`، تغییر تب دیگر همان لحظه در این تب هم دیده می‌شود.
- **فعالیت پس‌زمینه با منوی بسته:** تب دانلود و فهرست ذخیره‌شده‌ها بعد از بستن منو هم «فعال» حساب می‌شدند (DOM منوی پنهان می‌ماند). به‌روزرسانی ردیف‌ها، جستجوی حجم/مدت‌زمان و پیش‌نمایش‌های زنده در پس‌زمینه ادامه داشت. حالا فقط وقتی منو باز است کار می‌کنند. در تست: با منوی بسته صفر درخواست.
- **پیش‌نمایش زنده:** ردیف‌های در صف جعبه‌ی خالی نشان می‌دادند و ردیف‌هایی که از سقف بیرون می‌رفتند برای همیشه خالی می‌ماندند. حالا تا رسیدن فریم، ▶ نشان داده می‌شود، سقف ۴۰ پیش‌نمایش با ▶ برای بقیه رعایت می‌شود، و با بستن منو یا ترک تب دانلود همه‌ی پیش‌نمایش‌ها اتصال و دیکودر خود را رها می‌کنند.
- **Unlock & Load All Videos (ویندوز):** در نسخه‌ی قبلی هم‌زمانی را محدود کرده بودم ولی بافر هر ویدیو بعد از شروع ادامه پیدا می‌کرد. هر ویدیو با `preload=auto` حدود یک دقیقه جلوتر دانلود می‌کرد و تا آن تمام نمی‌شد اتصال را نگه می‌داشت. ویدیویی که کاربر می‌خواست پخش کند پشت آن‌ها منتظر می‌ماند. حالا Load All هر ویدیو را با **`preload=metadata`** برمی‌گرداند: مرورگر سرآیند (مدت‌زمان و حجم) را می‌گیرد و بعد دانلود را **متوقف می‌کند** تا ویدیو پخش شود. هیچ ویدیویی اتصال را نگه نمی‌دارد، پس پخش ویدیوی دلخواه بلافاصله شروع می‌شود و مصرف اینترنت هم خیلی کمتر است. صف ۳تایی ماند و نفر بعدی با رسیدن سرآیند شروع می‌شود. با شروع پخش هر ویدیو بقیه‌ی صف متوقف می‌شود. ویدیویی که فقط متادیتا دارد و فریم ندارد، در تب دانلود از پیش‌نمایش زنده استفاده می‌کند (در همه‌ی پلتفرم‌ها).

### رفع باگ - تامبنیل و کش در اندروید و ذخیره‌شده‌ها
- **ریشه‌ی ۱ - تامبنیل بعد از رفرش نبود:** ویدیوهای دو دامنه سرآیند CORS نمی‌دهند. پیش‌نمایش زنده فقط از روی آدرس اصلی نشان داده می‌شد. این نمایش «فقط دیدنی» است و از آن نمی‌شود عکس ماندگار گرفت، پس بعد از رفرش چیزی ذخیره نشده بود. حالا پیش‌نمایش سه مرحله دارد: **cors** (اگر میزبان اجازه بدهد)، سپس **blob** (اگر CORS نبود، Tampermonkey فقط اولین ۱.۵MB را با یک درخواست Range می‌خواند و ویدیو از همان blob همان‌مبدأ پخش می‌شود. فریمِ نقاشی‌شده قابل‌خواندن است و برای همیشه کش می‌شود)، و **plain** (آخرین راه: فقط نمایش). بعد از ذخیره، پیش‌نمایش رها می‌شود و بعد از رفرش بدون باز کردن ویدیو تامبنیل از کش می‌آید. فقط برای ویدیوی بازشده و فقط یک بار برای هر ویدیو.
- **ریشه‌ی ۲ - تامبنیل سیاه که می‌ماند:** فریم ویدیوی دامنه‌ی دیگر روی اندروید اغلب سیاه است و چون آلوده است نمی‌شود سیاهی‌اش را سنجید. این فریم به‌صورت canvas در حافظه نگه داشته می‌شد و چون «تامبنیل داشت»، پیش‌نمایش زنده‌ی درست دیگر ساخته نمی‌شد. حالا روی اندروید فریم آلوده اصلاً نگه داشته نمی‌شود و بازسازی دوباره‌ی فریم (که همان بایت‌ها را می‌خواند) روی اندروید خاموش است. مسیر blob جای آن‌ها را می‌گیرد.
- **ریشه‌ی ۳ - تامبنیل‌های سیاه قدیمی:** نسخه‌های قبلی گاهی فریم سیاه را به‌صورت JPEG سیاه ذخیره می‌کردند و تا ۳۰ روز نگه می‌داشتند. حالا هر تامبنیل ذخیره‌شده یک بار بررسی می‌شود. سیاه‌ها حذف می‌شوند و دفعه‌ی بعد که ویدیویشان باز شود دوباره ساخته می‌شوند. تامبنیل سالم (و هرچه این نسخه ساخته) علامت‌گذاری می‌شود و دوباره بررسی نمی‌شود. اگر خواندن پیکسل ممکن نباشد، هیچ‌چیز حذف نمی‌شود.
- **ذخیره‌شده‌ها:** ویدیوی ذخیره‌شده‌ای که در همین صفحه باز است و تامبنیل ندارد، در فهرست ذخیره‌شده‌ها هم از همین مسیر پیش‌نمایش می‌گیرد و تصویرش همراه آیتم ذخیره می‌شود. بعد از رفرش و حتی در صفحه‌ای که ویدیو در آن نیست، نشان داده می‌شود. ویدیوی ذخیره‌شده‌ای که الان باز نیست و تامبنیل ندارد ▶ می‌ماند. برایش چیزی خودکار دانلود نمی‌شود.
- diagnostics: `thumbs.purged` تعداد تامبنیل‌های سیاهِ حذف‌شده را نشان می‌دهد.

### ساده‌سازی و حذف
- **دانلود فقط با مرورگر:** انتخاب «روش دانلود» از منو حذف شد.
  - ویدیوی shahvani.com: لینک ساده‌ی مرورگر.
  - ویدیوی up.shahvani.com: Tampermonkey فایل را به‌صورت blob می‌گیرد و مرورگر ذخیره‌اش می‌کند. چون مرورگر اجازه‌ی دانلود مستقیم از دامنه‌ی دیگر را نمی‌دهد، این مرحله لازم است.
  - فایل‌های بزرگ‌تر از سقف حافظه (۲۰۰MB اندروید، ۸۰۰MB دسکتاپ) یا وقتی هر دو راه بالا شکست بخورند: دانلودر Tampermonkey به‌عنوان آخرین راه (باید ظرف ۲۰ ثانیه جواب بدهد).
  - مکانیزم «سلامت دانلودر» که با یک خطای ساده دانلودر را برای کل نشست خاموش می‌کرد حذف شد.
- **بخش تبلیغات به‌طور کامل حذف شد:** تب Ads، فیلتر فریم‌های تبلیغاتی، مخفی‌سازی کامل، بلاک اسکریپت و درخواست تبلیغات و ردیاب‌ها، پنهان‌کردن کانتینر تبلیغ، دامنه‌های تبلیغاتی دلخواه، و شمارنده‌های Filtered Ads / Blocked scripts / Blocked requests. هیچ wrapperی روی `fetch`، `XMLHttpRequest`، `sendBeacon` و `script.src` صفحه باقی نمانده است (ریسک تداخل با سایت کمتر).
  - **مسدودکننده‌ی پاپ‌آپ** نگه داشته شد (جزو ایمنی است) و به تب «فریم‌ها» منتقل شد. شمارنده‌ی آن هم باقی است.
  - تنظیمات قدیمی ذخیره‌شده هنگام بارگذاری بدون مشکل خوانده می‌شوند و کلیدهای حذف‌شده نادیده گرفته می‌شوند.
- **پیش‌نمایش زنده‌ی ویدیوی بازشده** همیشه روشن است و سوئیچش از منو حذف شد (در اندروید لازم است و در ویندوز معمولاً فعال نمی‌شود).
- **دکمه‌ی «Make thumbnails of opened videos» و seek-decode حذف شد:** با وجود پیش‌نمایش زنده تکراری بود و منشأ دو باگ بالا بود.

### پاکسازی
- حذف کدهای مرده: `elementDuration`، `linkFallback`، `dlBusy`، `DOWNLOAD_CONFIRM_OVER`، `MAX_SAFE_INT`، `MAX_ID_LENGTH`، `MAX_BLOCKED_LOG_ENTRIES`، توابع ثبت درخواست‌های بلاک‌شده و مخزن IndexedDB آن.
- حذف ۴۵ کلید ترجمه‌ی بلااستفاده یا مربوط به قابلیت‌های حذف‌شده (هر دو زبان همچنان کاملاً هم‌تراز: ۲۲۳ کلید).
- بازنویسی `@description` و متن راهنمای دانلود، و اصلاح کامنت‌های کهنه.
- لینت: صفر خطا (پیش‌تر دو خطا).

### تست
- مجموعه‌ی رگرسیون jsdom: بخش تبلیغات حذف شده ولی پاپ‌آپ‌بلاکر کار می‌کند؛ دانلود فقط با مرورگر (هم‌مبدأ: لینک، مبدأ دیگر: blob، فایل بسیار بزرگ: دانلودر)؛ صف Load All (۱۲ از ۱۲ ویدیو بارگذاری می‌شود، هرگز بیش از ۳ هم‌زمان، توقف با شروع پخش)؛ ادغام ذخیره‌شده‌ها در دو تب و رویداد `storage`؛ سقف و رهاسازی پیش‌نمایش‌ها؛ صفر seek؛ صفر درخواست با منوی بسته.
- رفتارهای خاص اندروید و Tampermonkey روی دستگاه واقعی تست نشده‌اند.

## [3.6.5]

### رفع اشکال ۱: دانلود خودکار ویدیوها و مصرف زیاد اینترنت (ویندوز و اندروید)
- **ریشه:** با رفتن به تب دانلود، مرحله‌ی آخرِ پیدا کردن مدت‌زمان یک المنت `<video>` مخفی می‌ساخت و آدرس اصلی ویدیو را به آن می‌داد (`elementDuration`). اگر سرور Range را پشتیبانی نمی‌کرد یا روی فایرفاکس اندروید (که `preload` را نادیده می‌گیرد)، مرورگر کل فایل را می‌خواند. این کار با هر تلاش دوباره تکرار می‌شد و گاهی بیشتر از حجم خود ویدیو مصرف می‌کرد. بخش بزرگی از این مشکل از 3.6.3 شروع شد، چون در آن نسخه قفلِ خودِ اسکریپت را از روی این المنت برداشتم.
- **اصلاح‌ها:**
  - مرحله‌ی المنت از زنجیره‌ی خودکار **حذف شد**. حجم و مدت‌زمان فقط از HEAD و چند کیلوبایت ابتدای فایل (۱۶KB + ۸KB، با Range) خوانده می‌شود. مدتی که پیدا نشود، بعد از باز کردن ویدیو پر می‌شود.
  - **پیش‌نمایش زنده** که در 3.6.5 اولیه اضافه شده بود (ویدیوی واقعی داخل ردیف)، کاملاً برداشته شد.
  - **ساخت تامبنیل خودکار** (تنظیم `autoThumbs`) برداشته شد: هیچ تصویری برای ردیف‌ها خودکار گرفته نمی‌شود.
  - بازسازی تامبنیل cross-origin فقط وقتی انجام می‌شود که **خودت آن ویدیو را باز کرده باشی** و فقط ۱.۵MB ابتدای فایل (از طریق Tampermonkey، با Range) می‌خواند. المنتی که به آدرس اصلی ویدیو اشاره کند (`preload=auto`) حذف شد.
  - تامبنیلی که یک بار پایدار ذخیره شده باشد، با باز کردن دوباره‌ی ویدیو دوباره ساخته نمی‌شود (دانلود تکراری ندارد).
- **تست:** باز کردن تب دانلود با سه ویدیو فقط دو درخواست HEAD بدون بدنه ساخت و هیچ ویدیویی را بارگذاری نکرد.
- **اصل:** تامبنیل فقط برای ویدیویی ساخته و برای همیشه کش می‌شود که یک بار بازش کرده باشی (یا صفحه poster آن را خودش بارگذاری کرده باشد).

### رفع اشکال ۲: تامبنیل سیاه یا دیر پدیدار در اندروید
- **ریشه‌ها (دو مورد):**
  1. تشخیص «فریم سیاه» ضعیف بود. فریم سیاهِ دکودر (سیاه محدوده‌ی محدود) یا فریم نقاشی‌نشده رد نمی‌شد. فریم اول بسیاری از ویدیوها هم خودش سیاه است و ذخیره می‌شد.
  2. تصویر کش‌شده با `decoding='async'` نشان داده می‌شد و تا پایان دیکود، پس‌زمینه‌ی سیاه جعبه دیده می‌شد. به همین دلیل «با کمی صبر درست می‌شد».
- **اصلاح‌ها:**
  - تشخیص جدید بر پایه‌ی میانگین و پراکندگی روشنایی است. فریم شفاف، تیره و یکدست، و سفید یکدست رد می‌شود.
  - فریم‌های اولین ثانیه «زودرس» حساب می‌شوند و با فریم بعد از ثانیه‌ی اول (`timeupdate`، `pause`، `seeked`) جایگزین می‌شوند. تامبنیل نهایی دیگر عوض نمی‌شود.
  - دیکود تصویر کش‌شده همزمان (`sync`) است و پس‌زمینه‌ی جعبه به‌جای سیاه به رنگ کارت درآمد.
- بعضی ویدیوها در اندروید هنوز فریم قابل‌خواندن نمی‌دهند. برای آن‌ها آیکون ▶ می‌ماند و تصویر سیاه ذخیره نمی‌شود.

### رفع اشکال ۳: هیچ تامبنیلی در اندروید نمی‌آمد (هر دو دامنه، حتی بعد از باز کردن ویدیو)
- **ریشه (از خودم بود):** در نسخه‌های قبلی برای اندروید دو مسیر را عمداً بسته بودم، به این خیال که فریم آنجا سیاه می‌شود:
  1. فریم‌های «tainted» (ویدیوی دامنه‌ی دیگر که مرورگر اجازه‌ی خواندن پیکسلش را نمی‌دهد) روی اندروید ذخیره نمی‌شدند.
  2. بازسازی فریم (خواندن ۱.۵MB ابتدای فایل) هم روی اندروید خاموش بود.
  نتیجه این شد که روی اندروید هیچ مسیری برای ساخت تامبنیل نمی‌ماند. ویندوز مشکلی نداشت چون آن شرط‌ها فقط برای اندروید بود.
- **اصلاح‌ها:**
  - فریم tainted در اندروید هم مثل ویندوز در حافظه نگه داشته می‌شود و در تب دانلود دیده می‌شود.
  - بازسازی فریم (برای ماندن بعد از ریلود) روی اندروید هم فعال است، فقط بعد از باز کردن ویدیو توسط تو، با Range و حداکثر ۱.۵MB.
  - برای اینکه فریم سیاه ذخیره نشود (فریم tainted را نمی‌شود از نظر سیاهی بررسی کرد): تا وقتی فایرفاکس واقعاً فریمی نقاشی نکرده (`mozPaintedFrames` صفر است)، چیزی کشیده نمی‌شود و چند بار دیرتر دوباره تلاش می‌شود. فریم‌های اولین ثانیه با فریم بعد از ثانیه‌ی اول جایگزین می‌شوند.
- diagnostics: `thumbs.unpainted` تعداد تلاش‌هایی را نشان می‌دهد که چون فریم هنوز نقاشی نشده بود به تعویق افتاد.

### رفع اشکال ۴: هنوز در اندروید تامبنیل نمی‌آمد (حتی چند دقیقه بعد از بارگذاری کامل)
- **ریشه (محتمل‌ترین):** فایرفاکس اندروید برای ویدیوی «بارگذاری‌شده» اغلب فقط **متادیتا** را می‌گیرد. مدت‌زمان معلوم است ولی `readyState` روی ۱ می‌ماند و هیچ فریمی دیکود نمی‌شود. رویداد `loadeddata` هرگز نمی‌آید و چیزی برای کشیدن روی canvas نیست. این در تست شبیه‌سازی‌شده بازتولید و رفع شد.
- **اصلاح‌ها:**
  - ویدیوی بازشده‌ای که فقط متادیتا دارد، پس از ۱.۵ ثانیه (یا همان لحظه‌ی باز کردن تب دانلود) با یک **seek کوتاه** (حدود ثانیه‌ی ۱ تا ۳) مجبور به دیکود یک فریم می‌شود. فریم گرفته می‌شود و جای پخش به حالت قبل برمی‌گردند.
  - فقط برای ویدیویی انجام می‌شود که خودت بازش کرده‌ای (متادیتا یا داده دارد)، فقط یک بار برای هر ویدیو، یکی‌یکی، و هرگز وقتی ویدیو در حال پخش است. فقط داده‌ی همان ناحیه‌ی ویدیو گرفته می‌شود.
  - شرط `mozPaintedFrames` فقط برای canvas آلوده (قابل‌خواندن‌نبودن) اعمال می‌شود. canvas قابل‌خواندن بعد از کشیدن برای سیاهی بررسی می‌شود. پیش‌تر این شرط ممکن بود روی اندروید کل ساخت تامبنیل را قفل کند.
  - فریم نهایی که یک بار گرفته شد (در حافظه یا ذخیره‌شده)، با seek بازگشت یا رویدادهای بعدی عوض نمی‌شود.
  - **دکمه‌ی جدید «ساخت تامبنیل ویدیوهای باز‌شده»** در بخش «دانلود چگونه کار می‌کند»، برای یک بار تلاش دستی برای همه‌ی ویدیوهای بازشده‌ی بدون تامبنیل.
- diagnostics: `thumbs.why` آخرین دلیل‌های نشدن را نشان می‌دهد (مثلاً «readyState 1» یا «mozPaintedFrames 0») و `thumbs.seeked` و `thumbs.seekFail` شمارنده‌ی seek هستند.

### رفع اشکال ۵: تامبنیل در اندروید با پیش‌نمایش زنده‌ی محدود (فقط برای ویدیوی بازشده)
- **جمع‌بندی شواهد:** در اندروید خواندن فریم ویدیو با canvas عملاً جواب نمی‌دهد (خالی یا سیاه). گزارش «بعضی سیاه و برخی بعد از مدتی درست» مربوط به همان نسخه‌ای بود که پیش‌نمایش زنده داشت، یعنی فقط خودِ ویدیوی نمایش‌داده‌شده فریم را می‌کشید. با برداشتن آن پیش‌نمایش در اصلاح مصرف اینترنت، تنها مسیر کارکرده هم رفت.
- **اصلاح:** پیش‌نمایش زنده برگشت، ولی با قیدهای سخت (مصرف اینترنت):
  - **فقط برای ویدیویی که خودت باز کرده‌ای** (المنتش داده یا متادیتا دارد) و هنوز تامبنیل ندارد. ویدیوی بازنشده هرگز بارگذاری نمی‌شود (در تست: صفر درخواست).
  - فقط روی اندروید، یا وقتی canvas مسدود است، یا وقتی بقیه‌ی راه‌ها برای آن ردیف شکست خورده باشند. در ویندوز معمولاً فعال نمی‌شود.
  - حداکثر **۲ پیش‌نمایش هم‌زمان**، فقط ردیف‌های روی صفحه (`IntersectionObserver`)، بی‌صدا، هرگز پخش نمی‌شود.
  - به محض اینکه فریم قابل‌خواندن (CORS و نقاشی‌شده) گرفته شود، به‌عنوان **تامبنیل واقعی کش می‌شود و پیش‌نمایش رها می‌شود** (اتصالش بسته می‌شود). بعد از ریلود دیگر پیش‌نمایش لازم نیست.
  - ردیف‌های دارای poster از پیش‌نمایش استفاده نمی‌کنند.
  - تنظیم جدید «نمایش ویدیوهای بازشده به‌صورت پیش‌نمایش زنده» (`livePreview`) در بخش «دانلود چگونه کار می‌کند» برای خاموش کردن.
- diagnostics: `thumbs.live`، `thumbs.liveDead`، `thumbs.liveActive` و `thumbs.liveSaved` (تعداد پیش‌نمایش‌هایی که به تامبنیل ماندگار تبدیل شدند).

### سایر
- تنظیم `autoThumbs` و متن‌های مربوط به آن حذف شد.
- diagnostics: فیلدهای پیش‌نمایش زنده برداشته شد. `thumbs.canvasBlocked` ماند.

### محدودیت‌ها
- مدت‌زمان ویدیوهای دامنه‌ی up تا وقتی ویدیو باز نشده یا Tampermonkey به آن دامنه نرسیده، خالی می‌ماند.
- تامبنیل و فریم این دامنه فقط بعد از باز کردن ویدیو ساخته می‌شود.

## [3.6.4]

### قابلیت جدید: ذخیره‌شده‌ها (Saved)
- در هر ردیف لیست دانلود، کنار آیکون دانلود و کپی لینک، یک **آیکون نشانک (bookmark)** اضافه شد. با آن ویدیو ذخیره یا از ذخیره خارج می‌شود.
- در تب دانلود، کنار دکمه‌ی «Copy Selected Links» دکمه‌ی **Saved (n)** هست که فهرست ذخیره‌شده‌ها را باز می‌کند (میان‌بر: `Alt+Shift+B`).
- هر ویدیوی ذخیره‌شده تا وقتی ذخیره باشد این‌ها را برای همیشه نگه می‌دارد: **آدرس، نام فایل، عنوان صفحه، تاریخ ذخیره، مدت‌زمان، حجم و تامبنیل**. تامبنیل‌ها در IndexedDB (مخزن جدید `savedThumbs`، بدون انقضا) و در صورت خرابی IndexedDB در localStorage نگهداری می‌شوند.
- ردیف‌های ذخیره‌شده‌ها آیکون‌های **دانلود، کپی لینک و پخش** دارند و **قابل انتخاب‌اند**. با انتخاب چندتایی: دانلود دسته‌ای، کپی دسته‌ای و **لغو ذخیره‌ی دسته‌ای** (با تأیید دوباره).
- **پخش** ویدیو را در یک تب جدید باز می‌کند.
- حجم، مدت‌زمان و تامبنیلی که هنوز نباشد، هنگام باز بودن فهرست یکی‌یکی پیدا و ذخیره می‌شود.
- میان‌برهای جدید: `Alt+Shift+B` (باز/بستن ذخیره‌شده‌ها)، `Alt+Shift+S` (ذخیره‌ی ویدیوهای انتخاب‌شده).

### رفع اشکال: دانلود در فایرفاکس اندروید
- **ریشه:** در 3.6.3 سکوتِ دانلودر Tampermonkey «موفق» حساب می‌شد (بعد از ۲۵ ثانیه). روی اندروید که دانلودر آن معمولاً فایلی شروع نمی‌کند، همه‌چیز «شروع‌شده» گزارش می‌شد ولی چیزی دانلود نمی‌شد.
- حالا دانلودر فقط وقتی «شروع‌شده» حساب می‌شود که جواب بدهد (پایان یا گزارش پیشرفت). اگر ۲۰ ثانیه ساکت بماند، متوقف می‌شود و راه بعدی امتحان می‌شود.
- **یادگیری خودکار:** اگر دانلودر Tampermonkey روی دستگاه کار نکرد و تا آن لحظه هیچ موفقیتی نداشت، در حالت «خودکار» تا پایان نشست کنار گذاشته می‌شود. فایل‌های بعدی بدون معطلی با لینک مرورگر یا blob می‌روند.
- **تنظیم جدید «روش دانلود»** (داخل «دانلود چگونه کار می‌کند» در تب دانلود): خودکار | مرورگر | Tampermonkey.
- فاصله‌ی کلیک‌های لینک روی اندروید به ۲ ثانیه رسید تا فایرفاکس هیچ‌کدام را نیندازد.
- پیام خلاصه نشان می‌دهد هر فایل با چه راهی شروع شد، مثلاً «Tampermonkey 2، لینک مرورگر 1».
- فهرست آخرین دانلودها (راه، موفقیت، خطا) در diagnostics به نام `downloads` اضافه شد.

### رفع اشکال: تامبنیل در بخش دانلود (اندروید)
- **ساخت تصویر خودکار:** ردیف بدون تصویر در تب دانلود یک تصویر می‌گیرد (یکی‌یکی، چند صد کیلوبایت) و کش می‌شود. با تنظیم «ساخت تامبنیل‌های ناقص» قابل خاموش کردن است. ابتدا poster و در نبودش یک فریم گرفته می‌شود.
- **فریم در اندروید:** عنصر ویدیوی موقت، اگر فریم نقاشی‌نشده بود، چند ثانیه بی‌صدا پخش می‌شود و اولین فریم ارائه‌شده (`requestVideoFrameCallback`) گرفته می‌شود. فریم سیاه یا شفاف هرگز ذخیره نمی‌شود.
- تصویر cross-origin روی اندروید دیگر به‌صورت canvas سیاه نشان داده نمی‌شود، چون آن را نمی‌شود بررسی کرد.

### رفع اشکال: کش نشدن تامبنیل بعد از ریلود
- **ریشه (دامنه‌ی up):** canvas آلوده (cross-origin) قابل خروجی گرفتن نیست و فقط در حافظه می‌ماند. بازسازی از طریق Tampermonkey هم برای این دامنه بی‌پاسخ می‌ماند.
- **راه‌های جدید بدون Tampermonkey:**
  - عنصر با `crossOrigin='anonymous'` (اگر سرور CORS بدهد، تصویر خوانا و قابل ذخیره می‌شود).
  - برای poster: آدرس poster به‌عنوان تامبنیل «remote» ذخیره می‌شود و `<img>` آن را از کش مرورگر نشان می‌دهد.
  - آخرین راه: Tampermonkey، مثل قبل.
- **ذخیره‌سازی مقاوم:** نوشتن در IndexedDB اگر شکست بخورد به localStorage می‌رود (حلقه‌ی ۶۰ تایی)، و خواندن از هر دو انجام می‌شود. باز کردن IndexedDB که شکست بخورد دیگر برای همیشه شکست‌خورده نمی‌ماند. «blocked» دیگر فوراً رد نمی‌شود و ۸ ثانیه منتظر بستن تب دیگر می‌ماند.
- نسخه‌ی IndexedDB به 4 رسید (مخزن `savedThumbs`).
- diagnostics بخش `thumbs` دارد (تعداد گرفته‌شده، سیاه، آلوده، بازسازی‌شده، ناموفق و وضعیت IndexedDB).

### سایر
- تنظیمات جدید: `dlMethod` و `autoThumbs`.
- ترجمه‌ی فارسی/انگلیسی همه‌ی متن‌های جدید.

### محدودیت‌های شناخته‌شده
- روی فایرفاکس اندروید، لینک ساده (آخرین راه) ممکن است هنوز برای هر فایل از خود فایرفاکس تأیید بخواهد. فقط دانلودر Tampermonkey (اگر روی دستگاه کار کند) بی‌تأیید است.
- تامبنیل فریم برای دامنه‌ی up فقط وقتی کار می‌کند که سرور CORS بدهد، یا Tampermonkey به آن دامنه برسد (و فایل moov را ابتدای فایل داشته باشد).
- این نسخه روی jsdom تست شده است، نه روی سایت و اندروید واقعی.

## [3.6.3]

### رفع اشکال: دامنه‌ی up.shahvani.com
- **نبودن مدت‌زمان قبل از باز کردن ویدیو:** المنت موقتی که برای خواندن مدت‌زمان ساخته می‌شد توسط قفل خودِ اسکریپت با `preload='none'` قفل می‌شد و هیچ‌وقت متادیتا نمی‌گرفت. این المنت حالا از قفل مستثنا شده است.
- **نبودن سایز فایل:**
  - زمان کل زنجیره‌ی probe (HEAD ← Range ← المنت) از ۸ به ۲۴ ثانیه رسید. قبلاً یک تایمر ۸ ثانیه‌ای کل زنجیره را قطع می‌کرد (در diagnostics به شکل `Aborted`).
  - درخواست Range حالا حتی وقتی HEAD بی‌پاسخ یا مسدود است امتحان می‌شود.
  - اگر Tampermonkey برای یک دامنه دو بار پشت‌سرهم جواب نداد، آن دامنه ۵ دقیقه از مسیر Tampermonkey کنار گذاشته می‌شود تا هر ویدیو ۸ ثانیه معطل نشود.
  - وضعیت HTTP پاسخ HEAD در diagnostics ثبت می‌شود.
- **دانلود:**
  - اضافه شدن `@connect *` (برای حالتی که up.shahvani.com به دامنه‌ی دیگری ریدایرکت می‌کند). بعد از نصب، اگر Tampermonkey پنجره‌ی اجازه نشان داد، «Always allow all domains» را تأیید کنید.
  - زنجیره‌ی جدید: دانلودر Tampermonkey (با Referer) ← دوباره بدون هدر سفارشی ← blob از طریق Tampermonkey ← fetch خود صفحه.
  - اگر Tampermonkey ۲۵ ثانیه هیچ پاسخی ندهد، پیام «منتظر اجازه است؟» نشان داده می‌شود.
  - باز شدن تب خالی بعد از شکست حذف شد. به‌جای آن دلیل شکست با رنگ قرمز نمایش داده می‌شود و لینک‌ها کپی می‌شوند.

### تامبنیل‌ها
- **کش پایدار:** تامبنیل‌های cross-origin (canvas آلوده) فقط در حافظه می‌ماندند و بعد از رفرش از بین می‌رفتند. حالا از طریق Tampermonkey دوباره ساخته و در IndexedDB ذخیره می‌شوند.
  - poster: تصویر کوچک دریافت می‌شود.
  - فریم ویدیو: حدود ۳MB از ابتدای فایل گرفته می‌شود. فقط برای فایل‌هایی که اطلاعات شروعشان (moov) ابتدای فایل است کار می‌کند.
- ردیف‌های بدون تامبنیل که poster دارند، بدون نیاز به باز کردن ویدیو پر می‌شوند.
- **اندروید:** فریم سیاه یا شفاف (نقاشی‌نشده) دیگر ذخیره نمی‌شود. چند بار با تأخیر دوباره تلاش می‌شود و رویدادهای `playing` و `seeked` هم برای گرفتن فریم استفاده می‌شوند.

### انتخاب ویدیوها
- انتخاب‌ها مخصوص همان صفحه هستند (آدرس بدون hash).
- ردیف‌های «خارج از صفحه» حذف شد. انتخاب، دانلود و کپی لینک فقط برای ویدیوهای همین صفحه کار می‌کند.
- با عوض شدن صفحه (حتی بدون reload) یا حذف شدن ویدیو از صفحه، انتخاب‌های مربوطه پاک می‌شوند.

### دانلود
- **صف مستقیم، بدون تأیید:** تأیید دوباره‌ی بالای ۱۰ ویدیو برداشته شد. دانلود تکی و دسته‌ای مستقیم وارد صف می‌شود.
- چند دانلود Tampermonkey هم‌زمان اجرا می‌شود (اندروید ۲، دسکتاپ ۳). موارد اضافه‌شده در حین دانلود به همان صف می‌پیوندند.
- **اندروید:** برای همه‌ی فایل‌ها (حتی همان دامنه) از دانلودر Tampermonkey استفاده می‌شود تا فایرفاکس برای هر فایل تأیید نخواهد. لینک ساده فقط آخرین گزینه است و کلیک‌ها با فاصله ۱۲۰۰ms انجام می‌شوند.
- هر ویدیو یا «شروع‌شده» است یا «ناموفق». ناموفق‌ها با دلیل فهرست می‌شوند، لینکشان کپی می‌شود و دکمه‌ی **تلاش دوباره** دارند.
- نمایش وضعیت صف: `صف دانلود: i از n انجام شد، ناموفق: f`.

### رابط کاربری (بخش دانلود)
- نوار کنترل (انتخاب همه، لغو انتخاب، دانلود، کپی) بالای لیست ثابت می‌ماند (sticky).
- دکمه‌ها و چک‌باکس‌ها در صفحه‌ی لمسی بزرگ‌تر شدند.
- توضیح بخش دانلود در یک بخش جمع‌شونده قرار گرفت.

### میان‌برهای صفحه‌کلید (جدید)
همه Alt+Shift+کلید هستند و با `event.code` کار می‌کنند، پس با کیبورد فارسی هم جواب می‌دهند.

| کلید | عملکرد |
|---|---|
| `L` | باز و بسته کردن منو |
| `D` | باز کردن (و بستن) تب دانلود |
| `E` | روشن/خاموش کردن اسکریپت بدون باز کردن منو |
| `R` | Release |
| `U` | Unlock & Load All Videos |
| `P` | توقف همه‌ی رسانه‌ها |
| `A` | انتخاب همه‌ی ویدیوهای این صفحه |
| `N` | لغو انتخاب همه |
| `G` | دانلود انتخاب‌شده‌ها |
| `C` | کپی لینک انتخاب‌شده‌ها |
| `X` | توقف اضطراری روشن/خاموش |

- فهرست میان‌برها و سوئیچ فعال/غیرفعال کردن آن‌ها در تب **Data** است (تنظیم جدید `shortcuts`).
- `Alt+Shift+L` حتی وقتی میان‌برها خاموش باشند کار می‌کند.
- Release و Unlock & Load All با میان‌بر بدون تأیید دوم اجرا می‌شوند.
- بازنویسی مدیریت کیبورد: مستقل از ساخته شدن پنل کار می‌کند و `Escape` منو را می‌بندد.

### سایر
- `diagnostics`: ثبت مرحله‌های جدید (`gm-timeout`، `thumb`، `download`، `shortcut`).
- نسخه‌ی تنظیمات و فرمت ذخیره‌ی انتخاب (sessionStorage) تغییر کرد. فرمت قدیمی نادیده گرفته می‌شود.

### محدودیت‌های شناخته‌شده
- علت بی‌پاسخ ماندن Tampermonkey برای up.shahvani.com با اطمینان مشخص نشده است. احتمالاً پنجره‌ی اجازه یا ریدایرکت به دامنه‌ی دیگر است.
- رفتار دانلودر Tampermonkey روی فایرفاکس اندروید تست نشده است. اگر پشتیبانی نشود، به لینک ساده برمی‌گردد.
- بازسازی تامبنیل فریم فقط برای فایل‌هایی کار می‌کند که moov در ابتدای فایل دارند.

## [3.6.2]

### Added
- Selection totals (duration + size) in Download tab
- Download failure visible with error codes
- Diagnostics manager block
- Auto size/duration lookup for all rows (no button needed)
- Cache-first with retry logic (3 tries)
- up.shahvani.com downloads via GM_download/blob/fallback
- Range probe guarded by Accept-Ranges

## [3.6.1]

### Fixed
- Lock-card size fixed to 734×413 (16:9)
- Download tab live info (size/duration/thumbnail)
- Persistent cache 30 days
- Release stops all unlocked videos (playing or paused), cancels Unlock
- Unlock busy state fixed
- Cache key consistency fixed
- Update URLs point back to dist/

## [3.6.0]

### Added
- Download tab (select, copy links, native Firefox download)
- Unlock & Load All
- Theme Color (8 presets replaces Accent+Preset)
- sessionStorage selection persistence
- Migration from 3.5.x settings

## [3.5.5]

### Fixed (7 bug fixes)
- Aspect-ratio/min-height with !important
- FAB vertical drag (fabY)
- Theme preset persistence
- Inverted neumorphic option fixed
- Probe size for non-video files
- probeActive counter leak
- Resume race condition

### Minor fixes
- Resume cleanup on finish
- Resume setting respect
- Fetch URL object fix
- PiP exception
- Opacity slider debounce
- MAX_CUSTOM_AD_HOSTS constant
- Persian typo fix

## [3.5.4]

### Added
- Optional probe (off/cache/auto)
- IntersectionObserver for probe
- MP4/EBML parsing
- Stream cancellation

## [3.5.3]

### Added
- Zero-download guarantee
- Deterministic keys
- Browser guards
- IndexedDB v2 resume

## [3.5.2]

### Added
- preloadFirstNForDuration (removed in v3.5.3)

## [3.5.1]

### Added
- IndexedDB videoMetadata cache
- 4-layer detection
- hashKey
- Domain profiles removed

## [3.5.0]

### Added
- Author metadata
- Custom icon

## [3.4.6]

### Added
- Constants, JSDoc, test functions

## [3.4.5]

### Removed
- Keyboard shortcuts
- Fixed duplicate video

## [3.4.4]

### Removed
- video.load()
- Fixed numbering
- Lazy-load respect

## [3.4.3]

### Fixed
- Duration fix
- Range fallback
- data-src support

## [3.4.2]

### Fixed
- Duration immediate
- Metadata on release
- Dual badges

## [3.4.1]

### Added
- videoIndexMap
- Metadata display
- Persian translations

## [3.4.0]

### Added
- Video numbering
- Metadata badges
- Inverted neumorphic

## [3.3.0]

### Added
- IndexedDB
- Resume
- Profiles
- Shortcuts
- Themes

## [3.2.0]

### Added
- v6 engine + v3 UI merge

## [3.1.0]

### Added
- Neumorphic UI
- i18n
- FAB

## [3.0.0]

### Added
- Tabbed panel
- Themes
- Compact mode
- Emergency mode
- Diagnostics
- srcdoc support
- Detached cleanup

## [2.0.0]

### Added
- Profiles
- Manual release
- Batch load

## [1.0.0]

### Added
- Initial: tap-to-load video/iframe, ad filtering, FAB panel