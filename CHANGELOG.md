# Shahvani Ultra Lite — Changelog

## 3.8.3 — Auto Thumbnail Probe (locked videos)

### Added
- **Auto thumbnail probe** (`thumbnailProbe: 'auto'`) — mirrors the `videoProbe` infrastructure for automatic first-frame extraction from locked videos without downloading the full file.
  - IntersectionObserver watches lock cards in viewport (200px margin).
  - Range requests: HEAD + first 24 KB (ftyp/moov) + moov tail 16 KB (when moov behind mdat).
  - Combined blob decoded via `blobVideoToCanvas()` → first frame → JPEG data URL (quality 0.85).
  - Stored in IndexedDB `thumbnails` (30-day TTL) + `savedThumbs` (permanent) — dual versions: original aspect ratio + `_card` crop (734×413).
  - Concurrency: 2 simultaneous, session max 80 per page load.
  - Deduplication per video URL per page session.
- **User-selectable settings**:
  - `thumbnailProbe` segment: ['off', 'cache', 'auto'] — user chooses mode.
  - `showThumbOnLockCard` checkbox: toggle cached thumbnail display on lock cards.
- **Diagnostics**: `thumbProbe` section in `diagnosticsText()` with mode, requests, bytesRead.
- **UI in Look tab**: Shows selectable controls for both settings.

### Fixed
- **Race condition**: Cards already in viewport at observer creation now get synchronous viewport check and are queued immediately.
- **Cache state reset**: When switching from `thumbnailProbe: 'off'` to `'cache'` or `'auto'`, all entry cache states are reset so lookups re-run (v3.8.2 bug: cached `thumbCacheState=2` from 'off' mode prevented re-lookup).
- **Firefox split-view**: Added `window.addEventListener('focus', thumbProbePump)` because `document.hidden` incorrectly returns `true` in split-view.

### Changed
- `refreshProbeMode()` extended to fully handle thumbnail probe mode transitions (off/cache/auto).
- `commitVideoDefer()` now calls `startThumbCacheLookup()` alongside `startCacheLookup()`.

### Retained
- All v3.8.2 bug fixes and features (menu z-index, thumbnail display on refresh, video locking, cached page activation).

## 3.8.1 — Menu polish

### Changed
- **Removed "Expand all / Collapse all"** above the sections of a tab. The sections still remember whether they are open or closed (3.8.0); only the extra strip is gone.
- **Overview, Quick Actions**
  - The shortcut is no longer written inside the *Pause All* button (it pushed the label off-center). No button shows a key badge any more; the shortcut of an action is still available as the button's tooltip.
  - The four buttons are now **one column, all the same size as Pause All**, in this order: **Pause All, Release, Unlock & Load All Videos, Reload page**. The empty gap under *Unlock & Load All Videos* is gone.
- The setting *Show key hints on buttons* was removed (nothing is drawn inside buttons now). A leftover value in an old settings file is ignored.

### Checked
- Layout audit again (320x568 and 412x860, English and Persian, small and medium text, 7 themes x dark / light, every tab with all sections expanded): nothing overflows, clips or is too small to tap.
- Shortcuts, memory of sections / tab / scroll, Overview, presets, theme code, backup import, scrollbar: all still pass. The file is still 100% ASCII and lint is clean.

---

## خلاصهٔ فارسی (۳٫۸٫۱)
- «باز کردن همه / بستن همه» از منو حذف شد (حافظهٔ باز/بسته بودن کادرها سر جایش است).
- در Overview، راهنمای کلید داخل دکمه‌ها نمایش داده نمی‌شود؛ فقط به‌صورت tooltip می‌ماند. گزینهٔ «نمایش راهنمای کلید روی دکمه‌ها» هم برداشته شد.
- چهار دکمهٔ «عملیات سریع» حالا زیر هم و همه هم‌اندازهٔ Pause All هستند، به ترتیب: Pause All، Release، Unlock & Load All Videos، Reload page؛ و فضای خالی زیر دکمهٔ سوم از بین رفت.

---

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
    reads an unlabeled script file it guesses the encoding from the phone's language. On a Persian-locale Firefox for Android
    the guess can be an Arabic-script legacy encoding (windows-1256), so every non-ASCII character was decoded wrongly:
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
- مشکل «حروف و آیکون‌های ناخوانا» روی بعضی گوشی‌ها رفع شد: فایل اسکریپت متن خام UTF-8 داشت و فایرفاکس اندروید با زبان فارسی گاهی رمزگذاری را اشتباه (ویندوز-۱۲۵۶) حدس می‌زد؛ در نتیجه ⚡ و فارسی به حروف بی‌معنی تبدیل می‌شد.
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
