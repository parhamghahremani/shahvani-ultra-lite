// ==UserScript==
// @name         Shahvani Ultra Lite
// @namespace    local.shahvani.ultralite
// @version      3.8.7
// @description  Shahvani Ultra Lite 3.8.7 - videos stay locked until you open them; size, duration and thumbnails are looked up one by one from the first video to the last; bilingual menu, Download tab, Saved list. Details: changelog.md
// @icon         data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbD0iIzAwZDRhYSIgZD0iTTEyIDIgNCA1LjJ2Ni4yYzAgNC44IDMuNCA4LjYgOCAxMC42IDQuNi0yIDgtNS44IDgtMTAuNlY1LjJMMTIgMnoiLz48cGF0aCBmaWxsPSIjMGExYTE4IiBkPSJNMTMuNCA2LjIgOCAxMy40aDMuNGwtLjkgNC40IDUuNS03LjJoLTMuNWwuOS00LjR6Ii8+PC9zdmc+
// @author       parham
// @homepageURL  https://github.com/parhamghahremani
// @match        *://shahvani.com/*
// @match        *://*.shahvani.com/*
// @run-at       document-start
// @sandbox      raw
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM.download
// @grant        GM.xmlHttpRequest
// @connect      up.shahvani.com
// @connect      shahvani.com
// ==/UserScript==

/*
 * ENCODING NOTE (v3.7.3): this file is deliberately 100% ASCII. Every non-ASCII character (Persian text, icons such as the
 * lightning bolt, check marks, arrows) is written as a \uXXXX escape. Browsers pick the encoding of an unlabeled script file
 * from the phone's language, so a file with raw UTF-8 text can show up as garbled letters on some phones (seen on a Persian-locale
 * Firefox for Android). Escapes survive any decoding. When editing, keep it that way: write new non-ASCII text as \uXXXX
 * (or run the escape step of the build) and never paste raw Persian or emoji into this file.
 */

/*
 * CHANGELOG 3.8.7 (from 3.8.6) - full list and the older entries: changelog.md
 *  NEW    Auto size / duration / thumbnails now run ONE BY ONE from the first video of the page to the last, without scrolling.
 *  FIXED  Import refuses a file that holds no known setting (it used to reset everything to defaults and say "imported").
 *  NEW    Backup file / box now also holds the Saved list (and, in the file, its thumbnails); import merges it, nothing is deleted.
 *  FIXED  Memory downloads: one at a time, with a percentage, and a warning if the tab is closed meanwhile.
 *  FIXED  A video released before its metadata arrived no longer loses its resume position.
 *  FIXED  Failed downloads list "open link" buttons (a tab opened without a tap was blocked by the browser).
 *  SAFER  "@connect *" removed; a redirect to a private address is refused as well.
 */

(() => {
  'use strict';

  const VERSION = '3.8.7';

  // v3.6.1: a video / audio / image opened on its own (e.g. a direct up.shahvani.com link in a tab) is the browser's own
  // viewer, not a page: nothing to lock, nothing to patch.
  try { if (/^(video|audio|image)\//i.test(document.contentType || '')) return; } catch (_) {}
  const KEY = 'shvUltraLite.settings.v3';
  const LEGACY_KEYS = ['shvUltraLite.settings.v2'];
  const IDB_NAME = 'shvUltraLiteDB';
  const IDB_VERSION = 4; // v3.5.3: v2 adds the videoMetadata store; v3.6.1: v3 adds the thumbnails store; v3.6.4: v4 adds savedThumbs
  const SITE = 'shahvani.com';
  const MEDIA_DELAY_MS = 60;
  const VISUAL_BATCH_MS = 160;
  const UI_UPDATE_MS = 120;
  const AUTO_RELEASE_INTERVAL_MS = 15000;
  const PLACEHOLDER_MIN_HEIGHT = 140;
  const PLACEHOLDER_MAX_HEIGHT = 320;
  // v3.6.1: every video lock card has exactly this size, whatever the real video measures: 733.97 x 412.85 -> 734 x 413 (16:9)
  const CARD_W = 734;
  const CARD_H = 413;
  const ASPECT_RATIO_MIN = 0.4;
  const ASPECT_RATIO_MAX = 3.5;
  const ASPECT_RATIO_DEFAULT = 16 / 9;
  const GESTURE_WINDOW_MS = 5000;
  const TOAST_DURATION_MS = 2200;
  // v3.5.4: size/duration probe (only used when videoProbe === 'auto')
  const PROBE_HEAD_BYTES = 16384;       // request 1: ftyp + moov header + mvhd fit easily
  const PROBE_TAIL_BYTES = 8192;        // request 2: starts exactly at the moov box (when it is behind mdat)
  const PROBE_CONCURRENCY = 2;          // gentle on mobile
  const PROBE_TIMEOUT_MS = 8000;        // one request of the manager / fetch
  const PROBE_TOTAL_MS = 24000;         // v3.6.3: whole chain of one video (HEAD + Range + element) - the old single 8 s limit cut it short
  const PROBE_SESSION_MAX = 1000;       // v3.8.7: cap per page load (was 120): the lookup now walks the whole page, worst case ~25 MB in total
  const PROBE_VISIBLE_MARGIN = '200px 0px';
  const Z_INDEX_FAB = 2147483646;
  const Z_INDEX_SCRIM = 2147483645;
  const Z_INDEX_PANEL = 2147483647;
  const Z_INDEX_TOAST = 2147483647;
  const IS_ANDROID = /Android/i.test(navigator.userAgent);
  const IS_TOP = (() => { try { return window.top === window; } catch (_) { return false; } })();

  // v3.5.3: Deterministic 64-bit-ish hash (two FNV-1a passes). The 3.5.2 version appended
  // Date.now(), so every call produced a new key and cache / resume lookups never matched.
  function hashKey(str) {
    str = String(str);
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ str.length;
    let h3 = 0x9e3779b9, h4 = 0xc2b2ae35 ^ (str.length >>> 1);
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x85ebca6b) ^ (h2 >>> 13);
      h3 = Math.imul(h3 ^ c, 0x45d9f3b) ^ (h3 >>> 11);
      h4 = Math.imul(h4 ^ c, 0x27d4eb2d) ^ (h4 >>> 17);
    }
    return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + (h3 >>> 0).toString(36) + (h4 >>> 0).toString(36);
  }

  // Stable identity for a video URL: origin + path (query tokens and hash change between visits).
  function videoKeyUrl(raw) {
    try {
      const u = new URL(raw, document.baseURI);
      return /\.(mp4|webm|m4v|mov|ogv|ogg|mkv)$/i.test(u.pathname) ? u.origin + u.pathname : u.origin + u.pathname + u.search;
    } catch (_) { return String(raw); }
  }

  /* ======================================================================
   * 1. Settings
   * ==================================================================== */

  const DEFAULTS = Object.freeze({
    enabled: true,

    lockVideo: true,
    instantLock: true,
    showPoster: true,
    noAutoplay: true,
    autoPause: true,
    singlePlayback: true,
    resumePosition: true,
    pauseHidden: false,
    lockAudio: false,
    autoRelease: false,
    autoReleaseMin: 5,

    lockFrames: true,
    lockSameSite: true,

    blockPopups: true,

    lazyImages: true,
    asyncDecode: true,
    smartCards: false,
    calmMotion: true,
    flatEffects: false,

    lang: 'en',
    theme: 'system',
    skin: 'classic',   // v3.7.0: theme id from the skin registry (replaces themeColor; old values are migrated)
    scale: 'm',
    compact: false,
    calmMenu: false,
    accentOverride: '',   // v3.7.2: '' = the theme's own accent, otherwise a #rrggbb color
    themedScroll: true,   // v3.7.1: draw the menu's own themed scrollbar (off = the browser's scrollbar)
    shortcutPrefix: 'alt-shift',   // v3.8.0: start of the default shortcuts
    shortcutMap: {},               // v3.8.0: the user's changes: { actionId: { k: 'Alt+Shift+KeyD' | '', on: bool } }
    showHelp: true,                // v3.8.0: option descriptions in the menu
    side: 'left',
    fabY: 1,   // v3.5.5: vertical position of the button: 0 = top ... 1 = bottom (default: bottom corner)
    idle: 0.9,

    // v3.3.0 features
    showFabStats: true,

    // v3.4.0 features
    showVideoIndex: true,
    showVideoInfo: true,
    invertedNeumorphic: true,

    // v3.5.4: size/duration lookup: 'off' (nothing at all) | 'cache' (local cache only) | 'auto' (Range probe of cards in view)
    videoProbe: 'off',

    // v3.8.2: thumbnail lookup: 'off' (nothing at all) | 'cache' (local cache only) | 'auto' (Range probe of cards in view)
    thumbnailProbe: 'off',

    // v3.6.3: keyboard shortcuts (Alt+Shift+key)
    shortcuts: true,

  });

  const ENUMS = {
    lang: ['en', 'fa'],
    theme: ['system', 'dark', 'light'],
    scale: ['s', 'm', 'l'],
    side: ['left', 'right'],
    autoReleaseMin: [1, 3, 5, 10, 30],
    videoProbe: ['off', 'cache', 'auto'],
    thumbnailProbe: ['off', 'cache', 'auto'],
    shortcutPrefix: ['alt-shift', 'ctrl-alt', 'ctrl-shift']
  };

  let scDirty = true;   // v3.8.0: the shortcut table must be rebuilt

  /* ---- v3.8.0: keyboard shortcut basics (needed while the settings are read, so they live before everything else) ---- */

  const SC_MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
  const SC_PREFIX = { 'alt-shift': 'Alt+Shift', 'ctrl-alt': 'Ctrl+Alt', 'ctrl-shift': 'Ctrl+Shift' };
  const SC_IDS = ['menu', 'download', 'script', 'release', 'loadall', 'pause', 'selall', 'selnone', 'dlsel', 'save', 'saved', 'copy', 'emergency',
    'help', 'tabhome', 'tabvideo', 'tabpage', 'tablook', 'tabtheme', 'tabdata', 'mode', 'nextskin'];
  const SC_CODE_OK = /^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2])|Slash|Period|Comma|Semicolon|Quote|BracketLeft|BracketRight|Minus|Equal|Backquote|Backslash|Arrow(?:Left|Right|Up|Down)|Home|End|PageUp|PageDown|Insert|Delete|Enter|Space)$/;

  /** 'Alt+Shift+KeyD' -> { mods: ['Alt','Shift'], code: 'KeyD' }, or null when it is not a well-formed combo. */
  function comboParse(str) {
    if (typeof str !== 'string' || str.length > 40) return null;
    const parts = str.split('+');
    const code = parts.pop();
    if (!SC_CODE_OK.test(code)) return null;
    const mods = [];
    for (const part of parts) {
      if (!SC_MODS.includes(part) || mods.includes(part)) return null;
      mods.push(part);
    }
    return { mods, code };
  }

  /** Canonical spelling (modifiers in the order Ctrl, Alt, Shift, Meta), or '' when malformed. */
  function comboNormalize(str) {
    const c = comboParse(str);
    return c ? SC_MODS.filter(m => c.mods.includes(m)).concat(c.code).join('+') : '';
  }

  /** A usable shortcut needs Ctrl, Alt or Meta (Shift alone would break normal typing). */
  function comboValid(str) {
    const n = comboNormalize(str);
    return !!n && comboParse(n).mods.some(m => m === 'Ctrl' || m === 'Alt' || m === 'Meta');
  }

  /** settings.shortcutMap: only known actions, only valid combos ('' = deliberately not set), only booleans for `on`. */
  function sanitizeShortcutMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const id of SC_IDS) {
      const entry = raw[id];
      if (!entry || typeof entry !== 'object') continue;
      const item = {};
      if (typeof entry.k === 'string') {
        if (entry.k === '') item.k = '';
        else if (comboValid(entry.k)) item.k = comboNormalize(entry.k);
      }
      if (typeof entry.on === 'boolean') item.on = entry.on;
      if ('k' in item || 'on' in item) out[id] = item;
    }
    return out;
  }


  /* ======================================================================
   * 2b. SKIN REGISTRY (v3.7.0) - the whole theme system lives in this section.
   *
   * HOW TO ADD A THEME: copy one registerSkin({...}) block below and edit it. Nothing else changes:
   * the Theme tab box, its preview, the settings check and the lock-card colors on the site are all
   * generated from the registry.
   *
   *   id       unique key kept in settings (a-z, 0-9, '-')
   *   group    'special' (big themes) | 'classic' (colored variants of the stock look)
   *   name     { en, fa }
   *   modes    optional: ['dark'] | ['light'] | ['dark', 'light'] (default: both; a one-mode theme locks the Light/Dark switch)
   *   accent   main color (floating button, site cards, preview); accent2 = optional 2nd color for gradients
   *   tokens   menu variables --bg --bg2 --fg --mut --bd --card --on (flat = all modes, or { dark: {}, light: {} } for a dark and a light version).
   *            Any extra variable (for example --act = accent used as text, --ink, --paper) can be defined here and used in css.
   *            --ac / --ac2 / --on come from accent / accent2 automatically. Every variable is optional.
   *   page     optional per-mode colors of the lock cards on the site: { dark: { '--shv-bg': '#...' } } (see PAGE_VARS)
   *   tint     optional { dark, light } surface tint of the site cards (the classic colors use this)
   *   css      optional extra menu CSS in flat form. Selectors are scoped to this theme automatically:
   *            '.tab{...}' = inside this theme's menu, '&{...}' = the menu root, '&.calm .sheet{...}' = root + modifier,
   *            @media / @keyframes work. No comments inside, no nesting.
   *   pv       optional extra CSS for the small preview square (.pv .pvl .pvbar .pvsw .pvtab .pvcard .pvsb)
   *   logo     optional logo variant of the floating button / header: shield (default), glass, term, brut, tile, sun, clay, bp, ink, petal
   *   sb       optional CSS of the menu scrollbar (v3.7.1): style .vsb-rail (track) and .vsb-thumb (handle), e.g.
   *            '.vsb-rail,.vsb-thumb{width:8px}' - without it a theme gets a round thumb in its accent gradient
   * ==================================================================== */

  const SKINS = {};

  const PAGE_VARS = ['--shv-bg', '--shv-surface', '--shv-surface-2', '--shv-surface-3', '--shv-text', '--shv-muted', '--shv-border',
    '--shv-accent', '--shv-accent-text', '--shv-shadow-dark', '--shv-shadow-light'];

  const MENU_BASE = {
    dark: { '--bg': '#1e1e2e', '--bg2': '#252536', '--fg': '#e8e8f0', '--mut': '#9aa0b0', '--bd': 'rgba(148,163,184,.22)', '--card': 'rgba(255,255,255,.05)' },
    light: { '--bg': '#f0f2f5', '--bg2': '#f8f9fc', '--fg': '#1a1d24', '--mut': '#596070', '--bd': 'rgba(19,24,41,.16)', '--card': 'rgba(19,24,41,.05)' }
  };

  const PAGE_BASE = {
    dark: { '--shv-bg': '#1e1e2e', '--shv-surface': '#252536', '--shv-surface-2': '#2d2d44', '--shv-surface-3': '#353550', '--shv-text': '#e8e8f0',
      '--shv-muted': '#9aa0b0', '--shv-border': '#3d3d5c', '--shv-accent': '#00d4aa', '--shv-accent-text': '#0a1a18',
      '--shv-shadow-dark': '#14141e', '--shv-shadow-light': '#2c2c44' },
    light: { '--shv-bg': '#f0f2f5', '--shv-surface': '#f8f9fc', '--shv-surface-2': '#eef1f5', '--shv-surface-3': '#e4e8ee', '--shv-text': '#1a1d24',
      '--shv-muted': '#6b7280', '--shv-border': '#d1d5db', '--shv-accent': '#00a88a', '--shv-accent-text': '#ffffff',
      '--shv-shadow-dark': '#c8ccd4', '--shv-shadow-light': '#ffffff' }
  };

  /** Validates and stores a theme. Returns the theme, or null when it is malformed (it is then simply not offered). */
  function registerSkin(def) {
    if (!def || typeof def.id !== 'string' || !/^[a-z0-9-]+$/.test(def.id) || !/^#[0-9a-f]{6}$/i.test(def.accent || '')) return null;
    def.group = def.group === 'classic' ? 'classic' : 'special';
    const modes = Array.isArray(def.modes) ? def.modes.filter(m => m === 'dark' || m === 'light') : [];
    def.modes = modes.length ? modes : ['dark', 'light'];
    def.name = def.name || { en: def.id, fa: def.id };
    SKINS[def.id] = def;
    return def;
  }

  function currentSkin() { return SKINS[settings.skin] || SKINS.classic; }
  function skinMode(sk, wanted) { return sk.modes.includes(wanted) ? wanted : sk.modes[0]; }
  function modeTokens(sk, mode) { const tk = sk.tokens || {}; return (tk.dark || tk.light) ? (tk[mode] || {}) : tk; }

  /** Menu variables of a theme in one mode (used by the preview squares). */
  function skinTokens(sk, mode) {
    return Object.assign({}, MENU_BASE[mode], { '--ac': sk.accent, '--ac2': sk.accent2 || sk.accent, '--on': accentText(sk.accent) }, modeTokens(sk, mode));
  }

  /** --shv-* variables for the lock cards on the site: stock set of the mode, then the tint, then the theme's own values. */
  function pageVars(sk, mode, override) {
    const isLight = mode === 'light';
    const v = Object.assign({}, PAGE_BASE[isLight ? 'light' : 'dark']);
    const presetBg = sk.tint ? (isLight ? sk.tint.light : sk.tint.dark) : null;
    if (presetBg) {
      const mix = (pct, other) => 'color-mix(in srgb, ' + presetBg + ' ' + pct + '%, ' + other + ')';
      v['--shv-bg'] = presetBg;
      v['--shv-surface'] = mix(isLight ? 65 : 88, '#fff');
      v['--shv-border'] = mix(isLight ? 80 : 72, isLight ? '#000' : '#fff');
      v['--shv-shadow-dark'] = mix(isLight ? 78 : 55, '#000');
      v['--shv-shadow-light'] = mix(isLight ? 50 : 82, '#fff');
    }
    if (sk.page && sk.page[mode]) for (const key of PAGE_VARS) if (sk.page[mode][key]) v[key] = sk.page[mode][key];
    v['--shv-accent'] = override || sk.accent;
    if (override) v['--shv-accent-text'] = accentText(override);
    return v;
  }

  /** Prefixes every rule of a flat stylesheet with `scope` ('&' = the scope itself). Recurses into @media / @supports. */
  function scopeCss(css, scope) {
    css = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
    let out = '';
    let i = 0;
    const n = css.length;
    while (i < n) {
      const open = css.indexOf('{', i);
      if (open < 0) break;
      const prelude = css.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < n && depth) { const c = css[j]; if (c === '{') depth++; else if (c === '}') depth--; j++; }
      const body = css.slice(open + 1, j - 1);
      if (prelude[0] === '@') {
        out += prelude + '{' + (/^@(media|supports)/i.test(prelude) ? scopeCss(body, scope) : body) + '}';
      } else {
        const sels = [];
        let cur = '';
        let d = 0;
        for (const c of prelude) {
          if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--;
          if (c === ',' && !d) { sels.push(cur); cur = ''; } else cur += c;
        }
        sels.push(cur);
        out += sels.map(s => { s = s.trim(); return s[0] === '&' ? scope + s.slice(1) : scope + ' ' + s; }).join(',') + '{' + body + '}';
      }
      i = j;
    }
    return out;
  }

  /** The complete CSS of one theme: variables per mode + its own rules, all scoped to `.root[data-skin="id"]`.
   *  `override` (#rrggbb) replaces the theme's accent: --ac, --ac2 (mixed with the theme's 2nd color), --on and --act follow it. */
  function skinCss(sk, override) {
    let raw = '';
    for (const mode of sk.modes) {
      const tk = Object.assign({ '--ac': sk.accent, '--ac2': sk.accent2 || sk.accent, '--on': accentText(sk.accent) }, modeTokens(sk, mode));
      if (override) {
        tk['--ac'] = override;
        tk['--ac2'] = 'color-mix(in srgb,' + override + ' 72%,' + (sk.accent2 || sk.accent) + ')';
        tk['--on'] = accentText(override);
        if ('--act' in tk) tk['--act'] = mode === 'light' ? 'color-mix(in srgb,' + override + ' 55%,#000)' : override;
      }
      raw += '&[data-theme="' + mode + '"]{' + Object.keys(tk).map(k => k + ':' + tk[k]).join(';') + '}';
    }
    return scopeCss(raw + (sk.css || '') + (sk.sb || ''), '.root[data-skin="' + sk.id + '"]');
  }

  /** CSS of every preview square (small, always loaded). */
  function skinPreviewCss() {
    return Object.keys(SKINS).map(id => SKINS[id].pv ? scopeCss(SKINS[id].pv, '.tbox[data-skin="' + id + '"]') : '').join('');
  }

  /* ---- special themes (every one has a dark and a light version) ---- */

  const mixA = (v, p) => 'color-mix(in srgb,var(' + v + ') ' + p + '%,transparent)';
  const STAR = 'polygon(50% 0,61% 20%,85% 15%,80% 39%,100% 50%,80% 61%,85% 85%,61% 80%,50% 100%,39% 80%,15% 85%,20% 61%,0 50%,20% 39%,15% 15%,39% 20%)';

  registerSkin({
    id: 'aurora', group: 'special', logo: 'glass', name: { en: 'Aurora Glass', fa: '\u0634\u0641\u0642 \u0634\u06cc\u0634\u0647\u200c\u0627\u06cc' },
    accent: '#a78bfa', accent2: '#22d3ee',
    tokens: {
      dark: { '--on': '#0a0c1f', '--bg': '#0f1226', '--bg2': '#171a3a', '--fg': '#f1f2ff', '--mut': '#adb3dd', '--bd': 'rgba(255,255,255,.17)', '--card': 'rgba(255,255,255,.08)' },
      light: { '--on': '#1b1240', '--bg': '#f3f0ff', '--bg2': '#ffffff', '--fg': '#241a4d', '--mut': '#575089', '--bd': 'rgba(90,70,170,.2)', '--card': 'rgba(255,255,255,.6)' }
    },
    page: {
      dark: { '--shv-bg': '#0f1226', '--shv-surface': '#1a1d44', '--shv-surface-2': '#22265a', '--shv-surface-3': '#2b3070', '--shv-text': '#f1f2ff', '--shv-muted': '#adb3dd', '--shv-border': '#3a3f78', '--shv-accent-text': '#0a0c1f', '--shv-shadow-dark': '#0a0c1f', '--shv-shadow-light': '#2a2f66' },
      light: { '--shv-bg': '#f3f0ff', '--shv-surface': '#ffffff', '--shv-surface-2': '#ede9fe', '--shv-surface-3': '#ddd6fe', '--shv-text': '#241a4d', '--shv-muted': '#575089', '--shv-border': '#cfc6f5', '--shv-accent-text': '#1b1240', '--shv-shadow-dark': '#c9c0ef', '--shv-shadow-light': '#ffffff' }
    },
    css: `
      .sheet{-webkit-backdrop-filter:blur(24px) saturate(170%);backdrop-filter:blur(24px) saturate(170%)}
      &[data-theme="dark"] .sheet{background:radial-gradient(60% 34% at 12% 0,${mixA('--ac', 55)},transparent),radial-gradient(50% 30% at 100% 28%,${mixA('--ac2', 38)},transparent),radial-gradient(60% 40% at 30% 100%,rgba(236,72,153,.32),transparent),rgba(16,18,46,.6);border-color:rgba(255,255,255,.24);box-shadow:0 -14px 60px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.3)}
      &[data-theme="light"] .sheet{background:radial-gradient(60% 34% at 12% 0,${mixA('--ac', 34)},transparent),radial-gradient(50% 30% at 100% 28%,${mixA('--ac2', 28)},transparent),radial-gradient(60% 40% at 30% 100%,rgba(244,114,182,.22),transparent),rgba(255,255,255,.66);border-color:rgba(255,255,255,.95);box-shadow:0 -14px 50px rgba(90,70,170,.28),inset 0 1px 0 #fff}
      .fab{background:linear-gradient(135deg,var(--ac),var(--ac2));box-shadow:0 8px 26px ${mixA('--ac', 55)},0 0 0 3px rgba(255,255,255,.18)}
      .logo,.tab[aria-selected="true"],.btn.p,.seg button[aria-pressed="true"],.sw[data-on="1"],.cb[data-on="1"]{background:linear-gradient(135deg,var(--ac),var(--ac2));color:var(--on);border-color:transparent}
      .master{background:linear-gradient(135deg,${mixA('--ac', 38)},${mixA('--ac2', 20)})}
      &[data-theme="dark"] .st b{background:linear-gradient(135deg,color-mix(in srgb,var(--ac) 65%,#fff),color-mix(in srgb,var(--ac2) 65%,#fff));-webkit-background-clip:text;background-clip:text;color:transparent}
      &[data-theme="light"] .st b{background:linear-gradient(135deg,color-mix(in srgb,var(--ac) 65%,#000),color-mix(in srgb,var(--ac2) 60%,#000));-webkit-background-clip:text;background-clip:text;color:transparent}
      .dlbar,.toast{-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
      &[data-theme="dark"] .dlbar{background:rgba(20,22,56,.72)}
      &[data-theme="dark"] .toast{background:rgba(20,22,56,.82);border-color:rgba(255,255,255,.28)}
      &[data-theme="light"] .dlbar{background:rgba(255,255,255,.75)}
      &[data-theme="light"] .toast{background:rgba(255,255,255,.92);color:var(--fg);border-color:var(--bd)}
      &.calm[data-theme="dark"] .sheet{background:#171a3a}
      &.calm[data-theme="dark"] .dlbar,&.calm[data-theme="dark"] .toast{background:#1b1e48}
      &.calm[data-theme="light"] .sheet{background:#f6f3ff}
      &.calm[data-theme="light"] .dlbar,&.calm[data-theme="light"] .toast{background:#ffffff}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:8px;inset-inline-end:3px}
      &[data-theme="dark"] .vsb-rail{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14)}
      &[data-theme="light"] .vsb-rail{background:rgba(90,70,170,.1);border:1px solid rgba(90,70,170,.18)}
      .vsb-thumb{background:linear-gradient(180deg,var(--ac),var(--ac2));box-shadow:0 0 12px ${mixA('--ac', 70)},inset 0 1px 0 rgba(255,255,255,.5)}
      &.calm .vsb-thumb{box-shadow:inset 0 1px 0 rgba(255,255,255,.4)}`,
    pv: `
      &[data-mode="dark"] .pv{background:radial-gradient(70% 50% at 10% 0,${mixA('--ac', 75)},transparent),radial-gradient(60% 50% at 100% 60%,${mixA('--ac2', 55)},transparent),#12143a}
      &[data-mode="light"] .pv{background:radial-gradient(70% 50% at 10% 0,${mixA('--ac', 45)},transparent),radial-gradient(60% 50% at 100% 60%,${mixA('--ac2', 35)},transparent),#ffffff}
      .pvl,.pvtab.on,.pvsw,.pvsb{background:linear-gradient(135deg,var(--ac),var(--ac2))}`
  });

  registerSkin({
    id: 'terminal', group: 'special', logo: 'term', name: { en: 'Neon Terminal', fa: '\u062a\u0631\u0645\u06cc\u0646\u0627\u0644 \u0646\u0626\u0648\u0646' },
    accent: '#39ff14', accent2: '#39ff14',
    tokens: {
      dark: { '--on': '#021a02', '--bg': '#030703', '--bg2': '#091409', '--fg': '#b6ffa8', '--mut': '#58a853', '--bd': '#1d4d1d', '--card': 'rgba(57,255,20,.06)', '--act': '#39ff14' },
      light: { '--on': '#03200a', '--bg': '#f2efe0', '--bg2': '#faf8ee', '--fg': '#0c3a12', '--mut': '#4b6b4f', '--bd': '#8fb08f', '--card': 'rgba(10,90,30,.07)', '--act': '#0a6b1c' }
    },
    page: {
      dark: { '--shv-bg': '#030703', '--shv-surface': '#0a140a', '--shv-surface-2': '#0f1d0f', '--shv-surface-3': '#142814', '--shv-text': '#b6ffa8', '--shv-muted': '#58a853', '--shv-border': '#1d4d1d', '--shv-accent-text': '#021a02', '--shv-shadow-dark': '#010301', '--shv-shadow-light': '#0f220f' },
      light: { '--shv-bg': '#f2efe0', '--shv-surface': '#faf8ee', '--shv-surface-2': '#ece8d4', '--shv-surface-3': '#e2dec8', '--shv-text': '#0c3a12', '--shv-muted': '#4b6b4f', '--shv-border': '#8fb08f', '--shv-accent-text': '#03200a', '--shv-shadow-dark': '#cfcbb6', '--shv-shadow-light': '#ffffff' }
    },
    css: `
      &{font-family:ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace}
      .sheet,.fab,.logo,.x,.tab,.master,.st,details.sec,.btn,.seg,.seg button,.cb,.sw,.dlbar,.dlbox,.dlrow,.dlth,.dlchip,.ib,details.dlnote,.toast,textarea,.kbrow kbd{border-radius:2px}
      .sheet{border-color:var(--act)}
      &[data-theme="dark"] .sheet{box-shadow:0 0 0 3px #010301,0 0 0 4px var(--bd),0 0 36px ${mixA('--ac', 22)}}
      &[data-theme="light"] .sheet{box-shadow:0 0 0 3px var(--bg),0 0 0 4px var(--bd),0 8px 26px rgba(10,90,30,.25)}
      .sheet::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:5}
      &[data-theme="dark"] .sheet::after{background:repeating-linear-gradient(0deg,rgba(0,0,0,.26) 0 1px,transparent 1px 3px)}
      &[data-theme="light"] .sheet::after{background:repeating-linear-gradient(0deg,rgba(10,90,30,.07) 0 1px,transparent 1px 3px)}
      .fab{background:var(--bg);color:var(--act);border:1px solid var(--act);box-shadow:0 0 18px ${mixA('--ac', 45)}}
      .ttl{letter-spacing:1px}
      .ttl small::after{content:"\\258C";margin-inline-start:6px;color:var(--act);animation:shv-blink 1s steps(2) infinite}
      .logo{background:transparent;color:var(--act);border:1px solid var(--act);text-shadow:0 0 10px ${mixA('--ac', 70)}}
      .fab,.logo{--lg1:var(--act);--lg2:var(--act);--lg3:var(--bg)}
      .ttl small{letter-spacing:0}
      .sckey,.chipbtn,.nrow,.emerg,.sced,.scask,.scsel,.codein,.errs{border-radius:2px}
      .tab{background:transparent;border:1px solid var(--bd)}
      .tab::before{content:"[ "}
      .tab::after{content:" ]"}
      .tab[aria-selected="true"]{background:var(--ac);color:var(--on);box-shadow:0 0 14px ${mixA('--ac', 50)}}
      details.sec>summary::before{content:">";color:var(--act)}
      .st b{color:var(--act);text-shadow:0 0 12px ${mixA('--ac', 60)}}
      &[data-theme="light"] .st b,&[data-theme="light"] .logo{text-shadow:none}
      .sw{background:transparent;border:1px solid var(--mut)}
      .sw::after{background:var(--mut);box-shadow:none;border-radius:1px}
      .sw[data-on="1"]{border-color:var(--act);background:${mixA('--ac', 15)}}
      .sw[data-on="1"]::after{background:var(--act)}
      .btn.p,.seg button[aria-pressed="true"]{box-shadow:0 0 12px ${mixA('--ac', 40)}}
      .toast{background:var(--bg);color:var(--act);border-color:var(--act)}
      @keyframes shv-blink{50%{opacity:0}}
      &.calm .sheet::after{display:none}
      &.calm .ttl small::after{animation:none}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:10px;border-radius:0;inset-inline-end:2px}
      .vsb-rail{background:repeating-linear-gradient(180deg,var(--bd) 0 2px,transparent 2px 6px);border-inline:1px solid var(--bd)}
      .vsb-thumb{background:repeating-linear-gradient(180deg,var(--ac) 0 6px,transparent 6px 8px);box-shadow:0 0 8px ${mixA('--ac', 60)}}
      &.calm .vsb-thumb,&[data-theme="light"] .vsb-thumb{box-shadow:none}`,
    pv: `
      .pv{border-color:var(--ac);--pr:2px}
      .pvl,.pvtab,.pvcard,.pvsw{border-radius:1px}
      .pvsb{border-radius:0;background:repeating-linear-gradient(180deg,var(--ac) 0 3px,transparent 3px 4px)}
      .pv::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(0,0,0,.3) 0 1px,transparent 1px 3px)}
      &[data-mode="light"] .pv::after{background:repeating-linear-gradient(0deg,rgba(10,90,30,.08) 0 1px,transparent 1px 3px)}`
  });

  registerSkin({
    id: 'brutal', group: 'special', logo: 'brut', name: { en: 'Neo-Brutal Pop', fa: '\u0628\u0631\u0648\u062a\u0627\u0644\u06cc\u0633\u062a \u0631\u0646\u06af\u06cc' },
    accent: '#ffd400', accent2: '#ff6b6b',
    tokens: {
      dark: { '--ink': '#f4f4f4', '--paper': '#1f1f27', '--on': '#111111', '--bg': '#15151a', '--bg2': '#15151a', '--fg': '#f4f4f4', '--mut': '#c4c4d0', '--bd': '#f4f4f4', '--card': '#1f1f27', '--b1': '#0f4a3a', '--b2': '#4a1d3a', '--b3': '#4c3f8f' },
      light: { '--ink': '#111111', '--paper': '#ffffff', '--on': '#111111', '--bg': '#fff6dc', '--bg2': '#fff6dc', '--fg': '#111111', '--mut': '#4a4a4a', '--bd': '#111111', '--card': '#ffffff', '--b1': '#a7f3d0', '--b2': '#fbcfe8', '--b3': '#c4b5fd' }
    },
    page: {
      dark: { '--shv-bg': '#15151a', '--shv-surface': '#1f1f27', '--shv-surface-2': '#15151a', '--shv-surface-3': '#2a2a35', '--shv-text': '#f4f4f4', '--shv-muted': '#c4c4d0', '--shv-border': '#f4f4f4', '--shv-accent-text': '#111111', '--shv-shadow-dark': '#000000', '--shv-shadow-light': '#2c2c38' },
      light: { '--shv-bg': '#fff6dc', '--shv-surface': '#ffffff', '--shv-surface-2': '#fff6dc', '--shv-surface-3': '#ffe9a8', '--shv-text': '#111111', '--shv-muted': '#4a4a4a', '--shv-border': '#111111', '--shv-accent-text': '#111111', '--shv-shadow-dark': '#111111', '--shv-shadow-light': '#ffffff' }
    },
    css: `
      &{font-weight:700}
      .sheet{background:var(--bg);border:3px solid var(--ink);border-bottom:0;border-radius:16px 16px 0 0;box-shadow:6px 6px 0 var(--ink)}
      @media (min-width:700px){.sheet{border-bottom:3px solid var(--ink);border-radius:16px}}
      .ttl{font-weight:900}
      .fab{background:var(--ac2);color:#111;border:3px solid #111;box-shadow:0 0 0 2px #fff,4px 4px 0 2px #111}
      .fab:active{transform:translate(3px,3px);box-shadow:0 0 0 2px #fff,1px 1px 0 2px #111}
      .logo{background:var(--ac2);color:#111;border:3px solid var(--ink);border-radius:10px;box-shadow:3px 3px 0 var(--ink)}
      .fab,.logo{--lg1:#111;--lg2:var(--ac);--lg3:#111}
      .sckey,.chipbtn,.nrow{border:2px solid var(--ink);border-radius:8px}
      .sw.sm[data-on="1"]::after{inset-inline-start:19px}
      .x,.tab,.btn,.seg,.ib,.dlchip,.kbrow kbd{background:var(--paper);color:var(--ink);border:2.5px solid var(--ink);border-radius:10px;box-shadow:3px 3px 0 var(--ink)}
      .dlchip,.kbrow kbd{box-shadow:none;border-width:2px}
      .dlchip{white-space:nowrap;padding:0 6px;border-radius:999px;font-weight:700}
      .ib{box-shadow:2px 2px 0 var(--ink)}
      .tab[aria-selected="true"]{background:var(--ac);color:#111;transform:translate(2px,2px);box-shadow:1px 1px 0 var(--ink)}
      .master,.st,details.sec,.dlbar,.dlbox,details.dlnote{background:var(--paper);border:2.5px solid var(--ink);border-radius:12px;box-shadow:4px 4px 0 var(--ink)}
      .master{background:var(--b1)}
      .st:nth-child(2){background:var(--b2)}
      .btn.p{background:var(--ac);color:#111}
      .btn.d,.dlerr{color:#c2255c}
      &[data-theme="dark"] .btn.d,&[data-theme="dark"] .dlerr{color:#ff7aa8}
      .btn:active,.ib:active{transform:translate(3px,3px);box-shadow:none}
      .seg button{color:var(--ink)}
      .seg button[aria-pressed="true"]{background:var(--ink);color:var(--ac)}
      &[data-theme="dark"] .seg button[aria-pressed="true"]{background:var(--ac);color:#111}
      .cb{border:2.5px solid var(--ink);border-radius:6px;background:var(--paper)}
      .cb[data-on="1"]{background:var(--ink);color:var(--ac)}
      &[data-theme="dark"] .cb[data-on="1"]{background:var(--ac);color:#111}
      .sw{background:var(--paper);border:3px solid var(--ink)}
      .sw::after{background:var(--ink);box-shadow:none;top:1px;inset-inline-start:1px}
      .sw[data-on="1"]{background:var(--ac)}
      .sw[data-on="1"]::after{inset-inline-start:25px}
      .row,.dlrow{border-top:2px dashed var(--ink)}
      .foot{border-top:3px solid var(--ink);color:var(--ink)}
      .dlth{border:2px solid var(--ink);background:var(--b3)}
      .dlq,.ib.on{color:var(--ink)}
      .toast{background:var(--ink);color:var(--paper);border:2px solid var(--ink)}
      textarea{background:var(--paper);color:var(--ink);border:2.5px solid var(--ink);border-radius:10px}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:12px;border-radius:5px;inset-inline-end:2px;border:2.5px solid var(--ink)}
      .vsb-rail{background:var(--paper)}
      .vsb-thumb{background:var(--ac);box-shadow:2px 2px 0 var(--ink)}`,
    pv: `
      .pv{border:2px solid var(--bd);box-shadow:2px 2px 0 var(--bd);--pr:6px}
      .pvcard,.pvtab{border:1.5px solid var(--bd)}
      .pvsb{border:1px solid var(--bd);width:5px;background:var(--ac)}`
  });

  registerSkin({
    id: 'tile', group: 'special', logo: 'tile', name: { en: 'Lapis & Gold', fa: '\u06a9\u0627\u0634\u06cc \u0644\u0627\u062c\u0648\u0631\u062f \u0648 \u0632\u0631' },
    accent: '#e9b949', accent2: '#40e0d0',
    tokens: {
      dark: { '--on': '#0a2744', '--bg': '#0a2744', '--bg2': '#12406b', '--fg': '#fbf3dc', '--mut': '#a8cde0', '--bd': 'rgba(233,185,73,.4)', '--card': 'rgba(64,224,208,.1)', '--act': '#f3cf6f', '--tab': '#cfe6f0', '--dlb': 'rgba(10,39,68,.92)', '--rail': '#061d36' },
      light: { '--on': '#0a2744', '--bg': '#fbf3df', '--bg2': '#fffaf0', '--fg': '#0a2744', '--mut': '#4a6a82', '--bd': 'rgba(160,115,20,.5)', '--card': 'rgba(10,39,68,.06)', '--act': '#8a5a00', '--tab': '#0a2744', '--dlb': 'rgba(255,250,240,.95)', '--rail': '#efe2c0' }
    },
    page: {
      dark: { '--shv-bg': '#0a2744', '--shv-surface': '#12406b', '--shv-surface-2': '#0f3558', '--shv-surface-3': '#164a7a', '--shv-text': '#fbf3dc', '--shv-muted': '#a8cde0', '--shv-border': '#8f7a3b', '--shv-accent-text': '#0a2744', '--shv-shadow-dark': '#061a30', '--shv-shadow-light': '#1a4f82' },
      light: { '--shv-bg': '#fbf3df', '--shv-surface': '#fffaf0', '--shv-surface-2': '#f6ecd2', '--shv-surface-3': '#efe2c0', '--shv-text': '#0a2744', '--shv-muted': '#4a6a82', '--shv-border': '#c9a24a', '--shv-accent-text': '#0a2744', '--shv-shadow-dark': '#dccfae', '--shv-shadow-light': '#ffffff' }
    },
    css: `
      &{font-family:"Noto Naskh Arabic",Vazirmatn,Tahoma,serif}
      .sheet{background:radial-gradient(circle at 0 0,transparent 0 10px,${mixA('--ac2', 20)} 10px 11px,transparent 11px) 0 0/34px 34px,radial-gradient(circle at 100% 100%,transparent 0 10px,${mixA('--ac', 16)} 10px 11px,transparent 11px) 0 0/34px 34px,linear-gradient(180deg,var(--bg2),var(--bg));border:2px solid var(--ac);border-bottom:0;border-radius:46px 46px 0 0}
      &[data-theme="dark"] .sheet{box-shadow:0 -14px 50px rgba(0,0,0,.55)}
      &[data-theme="light"] .sheet{box-shadow:0 -14px 40px rgba(120,85,10,.3)}
      @media (min-width:700px){.sheet{border-bottom:2px solid var(--ac);border-radius:46px 46px 22px 22px}}
      .sheet::before{content:"";position:absolute;inset:7px 7px 0;border:1px solid ${mixA('--ac', 50)};border-bottom:0;border-radius:40px 40px 0 0;pointer-events:none;z-index:5}
      .head{padding-top:24px}
      .fab{background:linear-gradient(135deg,var(--ac2),var(--ac));color:var(--on);border:2px solid color-mix(in srgb,var(--ac) 70%,#fff)}
      .logo{width:44px;height:44px;border-radius:0;background:none;--lg1:var(--ac);--lg2:var(--on);--lg3:var(--ac)}
      .logo .ic{width:38px;height:38px}
      .tab{background:transparent;border:1px solid var(--bd);color:var(--tab)}
      .tab[aria-selected="true"],.btn.p{background:linear-gradient(color-mix(in srgb,var(--ac) 75%,#fff),color-mix(in srgb,var(--ac) 85%,#000));color:var(--on);border-color:color-mix(in srgb,var(--ac) 70%,#fff)}
      details.sec>summary::before{content:"\\2726";color:var(--act)}
      .st b{color:var(--act)}
      .master{background:linear-gradient(135deg,${mixA('--ac2', 28)},${mixA('--ac', 15)});border-color:${mixA('--ac', 55)}}
      .cb[data-on="1"],.sw[data-on="1"],.seg button[aria-pressed="true"]{background:var(--ac2);border-color:var(--ac2);color:#0a2744}
      .st,details.sec,.dlbar,.dlrow,.dlbox{border-color:${mixA('--ac', 45)}}
      .dlbar{background:var(--dlb)}
      .toast{background:var(--bg);color:var(--fg);border-color:var(--ac)}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:12px;inset-inline-end:2px}
      .vsb-rail{background:var(--rail);border:1px solid ${mixA('--ac', 55)}}
      .vsb-thumb{background:linear-gradient(90deg,color-mix(in srgb,var(--ac) 75%,#fff),color-mix(in srgb,var(--ac) 85%,#000));border:1px solid color-mix(in srgb,var(--ac) 70%,#fff)}
      .vsb-thumb::after{content:"\\2726";position:absolute;inset:0;display:grid;place-items:center;font-size:9px;line-height:1;color:#0a2744}`,
    pv: `
      .pv{--pr:20px 20px 6px 6px;border-color:var(--ac)}
      .pvl{border-radius:0;clip-path:${STAR}}
      .pvsb{background:linear-gradient(90deg,var(--ac),color-mix(in srgb,var(--ac) 80%,#000))}`
  });

  registerSkin({
    id: 'synth', group: 'special', logo: 'sun', name: { en: 'Synthwave', fa: '\u0633\u06cc\u0646\u062a\u200c\u0648\u06cc\u0648 \u063a\u0631\u0648\u0628' },
    accent: '#ff3cac', accent2: '#ff9a3c',
    tokens: {
      dark: { '--on': '#1b0036', '--bg': '#150030', '--bg2': '#2a0a55', '--fg': '#fff0fb', '--mut': '#cba2ee', '--bd': 'rgba(255,60,172,.38)', '--card': 'rgba(124,58,237,.16)', '--act': '#ffe14d', '--hi': '#ffe14d' },
      light: { '--on': '#2a0840', '--bg': '#fff1f8', '--bg2': '#ffe3f1', '--fg': '#3a0a4f', '--mut': '#7a4a96', '--bd': 'rgba(214,40,140,.35)', '--card': 'rgba(255,255,255,.6)', '--act': '#c0157f', '--hi': '#ffb02e' }
    },
    page: {
      dark: { '--shv-bg': '#150030', '--shv-surface': '#2a0a55', '--shv-surface-2': '#240848', '--shv-surface-3': '#34106a', '--shv-text': '#fff0fb', '--shv-muted': '#cba2ee', '--shv-border': '#7a2a8a', '--shv-accent-text': '#1b0036', '--shv-shadow-dark': '#0b0020', '--shv-shadow-light': '#3d1280' },
      light: { '--shv-bg': '#fff1f8', '--shv-surface': '#ffffff', '--shv-surface-2': '#ffe9f4', '--shv-surface-3': '#ffd9ec', '--shv-text': '#3a0a4f', '--shv-muted': '#7a4a96', '--shv-border': '#f0a6d2', '--shv-accent-text': '#2a0840', '--shv-shadow-dark': '#efc2dc', '--shv-shadow-light': '#ffffff' }
    },
    css: `
      .sheet{border-color:var(--ac)}
      &[data-theme="dark"] .sheet{background:linear-gradient(180deg,${mixA('--ac', 16)},transparent 22%),linear-gradient(180deg,var(--bg2),var(--bg));box-shadow:0 0 0 1px var(--ac),0 0 28px ${mixA('--ac', 55)},0 0 90px rgba(124,58,237,.5)}
      &[data-theme="light"] .sheet{background:linear-gradient(180deg,${mixA('--ac2', 24)},transparent 26%),linear-gradient(180deg,var(--bg2),var(--bg));box-shadow:0 0 0 1px var(--ac),0 0 18px ${mixA('--ac', 35)}}
      .fab{background:linear-gradient(135deg,var(--ac),var(--ac2));box-shadow:0 0 22px ${mixA('--ac', 80)},0 0 0 3px rgba(255,255,255,.14)}
      .logo{background:none}
      .fab,.logo{--lg1:var(--hi);--lg2:var(--ac);--lg3:var(--on)}
      .ttl{font-weight:900;background:linear-gradient(90deg,var(--hi),var(--ac),#a78bfa);-webkit-background-clip:text;background-clip:text;color:transparent}
      .tab[aria-selected="true"],.btn.p,.seg button[aria-pressed="true"]{background:linear-gradient(90deg,var(--ac),var(--ac2));color:var(--on);box-shadow:0 0 16px ${mixA('--ac', 60)}}
      .sw[data-on="1"],.cb[data-on="1"]{background:var(--ac);border-color:var(--ac);box-shadow:0 0 14px var(--ac)}
      .st b{color:var(--act);text-shadow:0 0 14px ${mixA('--ac', 70)}}
      &[data-theme="light"] .st b{text-shadow:none}
      .master{background:linear-gradient(135deg,${mixA('--ac', 35)},rgba(124,58,237,.3))}
      &[data-theme="light"] .master{background:linear-gradient(135deg,${mixA('--ac', 25)},rgba(124,58,237,.16))}
      .toast{background:var(--bg);color:var(--act);border-color:var(--ac);box-shadow:0 0 18px ${mixA('--ac', 50)}}
      &[data-theme="light"] .toast{color:var(--fg);box-shadow:none}
      &.calm .sheet{box-shadow:0 0 0 1px var(--ac)}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:7px;inset-inline-end:4px}
      .vsb-rail{background:${mixA('--ac', 16)}}
      .vsb-thumb{background:linear-gradient(180deg,var(--hi),var(--ac),#a78bfa);box-shadow:0 0 10px var(--ac),0 0 22px ${mixA('--ac', 45)}}
      &.calm .vsb-thumb,&[data-theme="light"] .vsb-thumb{box-shadow:none}`,
    pv: `
      .pv{border-color:var(--ac);box-shadow:0 0 10px ${mixA('--ac', 70)}}
      .pvtab.on,.pvsw,.pvsb{background:linear-gradient(90deg,var(--ac),var(--ac2))}`
  });

  registerSkin({
    id: 'clay', group: 'special', logo: 'clay', name: { en: 'Candy Clay', fa: '\u062e\u0645\u06cc\u0631 \u0646\u0631\u0645' },
    accent: '#6f77f0', accent2: '#565ee6',
    tokens: {
      light: { '--on': '#ffffff', '--bg': '#e9ecff', '--bg2': '#f4f5ff', '--fg': '#2b2f55', '--mut': '#5a5f8c', '--bd': 'transparent', '--card': '#eceeff',
        '--cl-sheet': '#f1f2ff', '--cl-top': 'rgba(110,118,190,.35)', '--cl-well': '#e3e6fb', '--cl-line': 'rgba(120,128,200,.18)', '--cl-m1': '#ffe3ef', '--cl-m2': '#e0e6ff', '--cl-p1': '#d81b60', '--cl-p2': '#00897b',
        '--cl-out': '5px 5px 12px rgba(120,128,200,.28),-4px -4px 10px rgba(255,255,255,.95),inset -2px -2px 5px rgba(120,128,200,.1),inset 2px 2px 5px rgba(255,255,255,.9)',
        '--cl-in': 'inset 3px 3px 7px rgba(120,128,200,.35),inset -3px -3px 7px #fff' },
      dark: { '--on': '#ffffff', '--bg': '#1b1d33', '--bg2': '#23253f', '--fg': '#e8eaff', '--mut': '#a9aedb', '--bd': 'transparent', '--card': '#272a47',
        '--cl-sheet': '#202240', '--cl-top': 'rgba(0,0,0,.5)', '--cl-well': '#171930', '--cl-line': 'rgba(255,255,255,.08)', '--cl-m1': '#3a2a4a', '--cl-m2': '#243060', '--cl-p1': '#f48fb1', '--cl-p2': '#4db6ac',
        '--cl-out': '5px 5px 12px rgba(0,0,0,.45),-4px -4px 10px rgba(255,255,255,.04),inset -2px -2px 5px rgba(0,0,0,.25),inset 2px 2px 5px rgba(255,255,255,.05)',
        '--cl-in': 'inset 3px 3px 7px rgba(0,0,0,.5),inset -3px -3px 7px rgba(255,255,255,.05)' }
    },
    page: {
      light: { '--shv-bg': '#e9ecff', '--shv-surface': '#f4f5ff', '--shv-surface-2': '#eceeff', '--shv-surface-3': '#e0e4ff', '--shv-text': '#2b2f55', '--shv-muted': '#5a5f8c', '--shv-border': '#d3d7f3', '--shv-accent-text': '#ffffff', '--shv-shadow-dark': '#c3c8ee', '--shv-shadow-light': '#ffffff' },
      dark: { '--shv-bg': '#1b1d33', '--shv-surface': '#23253f', '--shv-surface-2': '#1f2138', '--shv-surface-3': '#2b2e50', '--shv-text': '#e8eaff', '--shv-muted': '#a9aedb', '--shv-border': '#33365a', '--shv-accent-text': '#ffffff', '--shv-shadow-dark': '#12132a', '--shv-shadow-light': '#2c2f52' }
    },
    css: `
      .sheet{background:var(--cl-sheet);border:0;border-radius:36px 36px 0 0;box-shadow:0 -10px 34px var(--cl-top)}
      @media (min-width:700px){.sheet{border-radius:36px}}
      .fab{background:linear-gradient(145deg,var(--ac),var(--ac2));box-shadow:6px 6px 14px ${mixA('--ac2', 40)},-4px -4px 10px rgba(255,255,255,.2),inset 2px 2px 4px rgba(255,255,255,.4)}
      .logo,.x,.tab,.st,details.sec,.master,.btn,.dlbar,.dlbox,.seg,.ib,details.dlnote,.dlchip{border:0;box-shadow:var(--cl-out)}
      .logo,.x,.st,details.sec,.master,.btn,.dlbar,.dlbox,.seg,details.dlnote{border-radius:22px}
      .dlrow{border:0;border-top:1px solid var(--cl-line);box-shadow:none;background:transparent}
      .dlth{border:0;background:var(--cl-well);box-shadow:var(--cl-in)}
      .tab,.dlchip,.chipbtn{border-radius:999px}
      .sckey,.nrow,.scsel{border:0;border-radius:10px;box-shadow:var(--cl-in)}
      .ib{border-radius:14px}
      .logo,.tab[aria-selected="true"],.btn.p,.seg button[aria-pressed="true"],.sw[data-on="1"],.cb[data-on="1"]{background:linear-gradient(145deg,var(--ac),var(--ac2));color:#fff}
      .master{background:linear-gradient(145deg,var(--cl-m1),var(--cl-m2))}
      .st:nth-child(1) b{color:var(--cl-p1)}
      .st:nth-child(2) b{color:var(--cl-p2)}
      .sw{background:var(--cl-well);box-shadow:var(--cl-in)}
      .cb{border:0;background:var(--cl-well);border-radius:9px;box-shadow:var(--cl-in)}
      .row,.foot{border-top-color:var(--cl-line)}
      .dlbar{background:var(--cl-sheet)}
      .btn.d,.dlerr{color:#c2255c}
      &[data-theme="dark"] .btn.d,&[data-theme="dark"] .dlerr{color:#ff8fb3}
      .toast{background:var(--fg);color:var(--bg2);border-color:transparent}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:11px;inset-inline-end:2px}
      .vsb-rail{background:var(--cl-well);box-shadow:var(--cl-in)}
      .vsb-thumb{background:linear-gradient(145deg,var(--ac),var(--ac2));box-shadow:2px 2px 5px ${mixA('--ac2', 45)},-1px -1px 3px rgba(255,255,255,.35),inset 1px 1px 2px rgba(255,255,255,.4)}`,
    pv: `
      .pv{border:0;--pr:18px}
      &[data-mode="light"] .pv{box-shadow:3px 3px 7px rgba(120,128,200,.35),-2px -2px 6px #fff}
      &[data-mode="dark"] .pv{box-shadow:3px 3px 7px rgba(0,0,0,.5),-2px -2px 6px rgba(255,255,255,.05)}
      .pvcard{border:0;box-shadow:inset 1px 1px 3px rgba(0,0,0,.18)}
      .pvl,.pvtab.on,.pvsw,.pvsb{background:linear-gradient(145deg,var(--ac),var(--ac2))}`
  });

  /* ---- three more special themes: Blueprint, Paper & Ink, Sakura (each with a dark and a light version) ---- */

  registerSkin({
    id: 'blueprint', group: 'special', logo: 'bp', name: { en: 'Blueprint', fa: '\u0646\u0642\u0634\u0647\u0654 \u0641\u0646\u06cc' },
    accent: '#2b8cff', accent2: '#ffd166',
    tokens: {
      dark: { '--on': '#031a33', '--bg': '#0a2540', '--bg2': '#0d3158', '--fg': '#e8f3ff', '--mut': '#8fb4d8', '--bd': 'rgba(160,210,255,.35)', '--card': 'rgba(255,255,255,.05)', '--act': '#5cc8ff', '--grid': 'rgba(120,190,255,.10)', '--note': '#ffd166' },
      light: { '--on': '#031a33', '--bg': '#f3f8ff', '--bg2': '#ffffff', '--fg': '#0c2d57', '--mut': '#4f6f94', '--bd': 'rgba(12,45,87,.30)', '--card': 'rgba(43,140,255,.07)', '--act': '#0b63c9', '--grid': 'rgba(43,140,255,.12)', '--note': '#b45309' }
    },
    page: {
      dark: { '--shv-bg': '#0a2540', '--shv-surface': '#0d3158', '--shv-surface-2': '#0b2a4a', '--shv-surface-3': '#124072', '--shv-text': '#e8f3ff', '--shv-muted': '#8fb4d8', '--shv-border': '#2d5f94', '--shv-accent-text': '#031a33', '--shv-shadow-dark': '#061a30', '--shv-shadow-light': '#123e6e' },
      light: { '--shv-bg': '#f3f8ff', '--shv-surface': '#ffffff', '--shv-surface-2': '#e9f1fc', '--shv-surface-3': '#dbe8f8', '--shv-text': '#0c2d57', '--shv-muted': '#4f6f94', '--shv-border': '#b9cfe9', '--shv-accent-text': '#031a33', '--shv-shadow-dark': '#c5d6ec', '--shv-shadow-light': '#ffffff' }
    },
    css: `
      .sheet{background:linear-gradient(var(--grid) 1px,transparent 1px) 0 0/20px 20px,linear-gradient(90deg,var(--grid) 1px,transparent 1px) 0 0/20px 20px,linear-gradient(180deg,var(--bg2),var(--bg));border:1px solid var(--bd);border-bottom:0;border-radius:12px 12px 0 0;box-shadow:0 -12px 40px rgba(0,0,0,.35)}
      @media (min-width:700px){.sheet{border-bottom:1px solid var(--bd);border-radius:12px}}
      &[data-theme="light"] .sheet{box-shadow:0 -10px 30px rgba(12,45,87,.18)}
      .sheet::before{content:"";position:absolute;inset:6px 6px 0;border:1px dashed var(--bd);border-bottom:0;border-radius:8px 8px 0 0;pointer-events:none;z-index:5}
      .fab{background:var(--bg2);color:var(--act);border:1.5px solid var(--ac);border-radius:14px;box-shadow:0 0 0 3px ${mixA('--ac', 22)},0 8px 22px rgba(0,0,0,.3)}
      .fab,.logo{--lg1:var(--act);--lg2:var(--act);--lg3:var(--ac)}
      .logo{background:transparent;border:1.5px solid var(--ac);border-radius:10px}
      .x{border:1px dashed var(--bd);border-radius:8px;background:transparent}
      .tab{background:transparent;border:1px dashed var(--bd);border-radius:6px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:max(11px,.84em);text-transform:uppercase;letter-spacing:.5px}
      .tab[aria-selected="true"]{background:${mixA('--ac', 22)};border:1px solid var(--ac);color:var(--act)}
      .master,.st,details.sec,.dlbar,.dlbox,details.dlnote,.nrow{border-radius:6px;border-style:dashed}
      .master{background:linear-gradient(135deg,${mixA('--ac', 16)},transparent)}
      details.sec>summary{font-family:ui-monospace,Menlo,Consolas,monospace}
      details.sec>summary::before{content:"//";color:var(--note);margin-inline-end:2px;font-weight:800}
      .st b{font-family:ui-monospace,Menlo,Consolas,monospace;color:var(--act)}
      .btn{background:transparent;border:1px solid var(--ac);color:var(--act);border-radius:6px}
      .btn.p{background:var(--ac);color:var(--on)}
      .btn.d{border-color:#ef4444}
      .seg{border:1px dashed var(--bd);border-radius:8px;background:transparent}
      .seg button{border-radius:5px}
      .seg button[aria-pressed="true"],.chipbtn[aria-pressed="true"]{background:var(--ac);color:var(--on)}
      .cb{border-radius:3px;border-color:var(--act)}
      .cb[data-on="1"]{background:var(--ac);border-color:var(--ac);color:var(--on)}
      .sw{border-radius:7px;background:transparent;border:1.5px solid var(--act)}
      .sw::after{border-radius:4px;background:var(--act);box-shadow:none;width:22px;height:22px;top:4px}
      .sw[data-on="1"]{background:${mixA('--ac', 30)}}
      .sw[data-on="1"]::after{background:var(--ac)}
      .sw.sm::after{width:18px;height:18px;top:4px}
      .foot{border-top:1px dashed var(--bd);font-family:ui-monospace,Menlo,Consolas,monospace}
      .toast{background:var(--bg2);color:var(--act);border:1px solid var(--ac);border-radius:6px}
      .dlth,.dlchip,.sckey,.chipbtn,.scsel,.codein,.errs,.ib{border-radius:6px}
      .sckey{border:1px solid var(--ac);color:var(--act)}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:8px;border-radius:2px;inset-inline-end:3px}
      .vsb-rail{background:repeating-linear-gradient(180deg,var(--bd) 0 4px,transparent 4px 8px)}
      .vsb-thumb{background:${mixA('--ac', 40)};border:1px solid var(--ac);box-sizing:border-box}`,
    pv: `
      .pv{border:1px dashed var(--bd);--pr:6px;background:linear-gradient(var(--grid) 1px,transparent 1px) 0 0/8px 8px,linear-gradient(90deg,var(--grid) 1px,transparent 1px) 0 0/8px 8px,linear-gradient(180deg,var(--bg2),var(--bg))}
      .pvl,.pvtab,.pvcard,.pvsw,.pvsb{border-radius:2px}`
  });

  registerSkin({
    id: 'ink', group: 'special', logo: 'ink', name: { en: 'Paper & Ink', fa: '\u06a9\u0627\u063a\u0630 \u0648 \u0645\u0631\u06a9\u0628' },
    accent: '#c63d22', accent2: '#2b4a8b',
    tokens: {
      light: { '--on': '#fffaf0', '--bg': '#faf6ec', '--bg2': '#fffdf7', '--fg': '#1d1b16', '--mut': '#6b6455', '--bd': 'rgba(29,27,22,.22)', '--card': 'rgba(29,27,22,.045)', '--act': '#b3361d', '--rule': 'rgba(43,74,139,.12)', '--edge': 'rgba(29,27,22,.55)' },
      dark: { '--on': '#fffaf0', '--bg': '#1b1a17', '--bg2': '#24221e', '--fg': '#f1ead9', '--mut': '#b0a68f', '--bd': 'rgba(241,234,217,.2)', '--card': 'rgba(241,234,217,.05)', '--act': '#ff8a6b', '--rule': 'rgba(241,234,217,.05)', '--edge': 'rgba(241,234,217,.55)' }
    },
    page: {
      light: { '--shv-bg': '#faf6ec', '--shv-surface': '#fffdf7', '--shv-surface-2': '#f3eee0', '--shv-surface-3': '#ebe4d0', '--shv-text': '#1d1b16', '--shv-muted': '#6b6455', '--shv-border': '#cfc6ae', '--shv-accent-text': '#fffaf0', '--shv-shadow-dark': '#d8d0ba', '--shv-shadow-light': '#ffffff' },
      dark: { '--shv-bg': '#1b1a17', '--shv-surface': '#24221e', '--shv-surface-2': '#1f1e1a', '--shv-surface-3': '#2d2a25', '--shv-text': '#f1ead9', '--shv-muted': '#b0a68f', '--shv-border': '#443f36', '--shv-accent-text': '#fffaf0', '--shv-shadow-dark': '#0f0e0c', '--shv-shadow-light': '#2f2c26' }
    },
    css: `
      &{font-family:Georgia,"Noto Naskh Arabic","Times New Roman",serif}
      .sheet{background:repeating-linear-gradient(180deg,transparent 0 27px,var(--rule) 27px 28px),linear-gradient(180deg,var(--bg2),var(--bg));border:1px solid var(--edge);border-bottom:0;border-radius:6px 6px 0 0;box-shadow:0 -8px 28px rgba(0,0,0,.28)}
      @media (min-width:700px){.sheet{border-bottom:1px solid var(--edge);border-radius:6px}}
      .sheet::before{content:"";position:absolute;top:0;bottom:0;inset-inline-start:34px;width:1px;background:${mixA('--ac', 35)};pointer-events:none;z-index:5}
      .fab{background:var(--bg2);color:var(--fg);border:1.5px solid var(--edge);box-shadow:3px 3px 0 var(--edge)}
      .fab,.logo{--lg1:var(--fg);--lg2:var(--fg);--lg3:var(--ac)}
      .logo{background:transparent;border:1.5px solid var(--edge);border-radius:8px}
      .x{border:1px solid var(--edge);background:transparent;border-radius:6px}
      .tab{background:transparent;border-radius:3px;color:var(--mut)}
      .tab[aria-selected="true"]{color:var(--fg);box-shadow:inset 0 -3px 0 var(--ac)}
      .master,.st,details.sec,.dlbar,.dlbox,details.dlnote,.nrow{border:1px solid var(--edge);border-radius:4px;box-shadow:2px 2px 0 var(--bd);background:color-mix(in srgb,var(--fg) 3%,var(--bg2))}
      .master{background:color-mix(in srgb,var(--ac) 10%,var(--bg2))}
      .st b{color:var(--act)}
      details.sec>summary{text-transform:none;letter-spacing:0;font-size:max(12px,.92em);font-style:italic}
      .btn{background:transparent;border:1px solid var(--edge);color:var(--fg);border-radius:4px;box-shadow:2px 2px 0 var(--bd)}
      .btn:active{transform:translate(1px,1px);box-shadow:none}
      .btn.p{background:var(--fg);color:var(--bg2);border-color:var(--fg)}
      .seg{background:transparent;border:1px solid var(--edge);border-radius:6px}
      .seg button{border-radius:3px}
      .seg button[aria-pressed="true"],.chipbtn[aria-pressed="true"]{background:var(--fg);color:var(--bg2)}
      .cb{border-color:var(--edge);border-radius:3px}
      .cb[data-on="1"]{background:var(--ac);border-color:var(--ac);color:var(--on)}
      .sw{background:transparent;border:1.5px solid var(--edge)}
      .sw::after{background:var(--edge);box-shadow:none;width:22px;height:22px}
      .sw[data-on="1"]{background:${mixA('--ac', 22)};border-color:var(--ac)}
      .sw[data-on="1"]::after{background:var(--ac)}
      .sw.sm::after{width:18px;height:18px;top:4px}
      .foot{border-top:1px solid var(--edge)}
      .toast{background:var(--fg);color:var(--bg2);border-radius:4px}
      .sckey,.chipbtn,.scsel,.codein,.errs,.dlchip{border-radius:3px;border-color:var(--edge)}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:6px;inset-inline-end:3px;border-radius:3px}
      .vsb-rail{background:var(--bd)}
      .vsb-thumb{background:var(--fg);box-shadow:inset 0 7px 0 var(--ac)}`,
    pv: `
      .pv{border:1px solid var(--fg);--pr:4px;box-shadow:2px 2px 0 var(--bd);background:repeating-linear-gradient(180deg,transparent 0 5px,var(--rule) 5px 6px),var(--bg2)}
      .pvl,.pvtab,.pvcard,.pvsw,.pvsb{border-radius:2px}`
  });

  registerSkin({
    id: 'sakura', group: 'special', logo: 'petal', name: { en: 'Sakura', fa: '\u0634\u06a9\u0648\u0641\u0647\u0654 \u06af\u06cc\u0644\u0627\u0633' },
    accent: '#d63a73', accent2: '#ff9fbd',
    tokens: {
      light: { '--on': '#fffafc', '--bg': '#fff1f5', '--bg2': '#ffffff', '--fg': '#4a2335', '--mut': '#855569', '--bd': 'rgba(214,58,115,.26)', '--card': 'rgba(255,255,255,.78)', '--act': '#b8285e', '--petal': 'rgba(255,159,189,.35)' },
      dark: { '--on': '#fffafc', '--bg': '#1e1420', '--bg2': '#291b2c', '--fg': '#ffe8f0', '--mut': '#d9aebf', '--bd': 'rgba(255,159,189,.28)', '--card': 'rgba(255,255,255,.06)', '--act': '#ff8fb8', '--petal': 'rgba(255,159,189,.16)' }
    },
    page: {
      light: { '--shv-bg': '#fff1f5', '--shv-surface': '#ffffff', '--shv-surface-2': '#ffe7ee', '--shv-surface-3': '#ffd9e5', '--shv-text': '#4a2335', '--shv-muted': '#855569', '--shv-border': '#f3bfd1', '--shv-accent-text': '#fffafc', '--shv-shadow-dark': '#f0c9d6', '--shv-shadow-light': '#ffffff' },
      dark: { '--shv-bg': '#1e1420', '--shv-surface': '#291b2c', '--shv-surface-2': '#241829', '--shv-surface-3': '#332237', '--shv-text': '#ffe8f0', '--shv-muted': '#d9aebf', '--shv-border': '#4d3350', '--shv-accent-text': '#fffafc', '--shv-shadow-dark': '#120a14', '--shv-shadow-light': '#33233a' }
    },
    css: `
      .sheet{background:radial-gradient(12px 12px at 12% 8%,var(--petal),transparent 70%),radial-gradient(18px 18px at 86% 14%,var(--petal),transparent 70%),radial-gradient(10px 10px at 70% 62%,var(--petal),transparent 70%),radial-gradient(60% 30% at 50% 0,${mixA('--ac2', 40)},transparent),linear-gradient(180deg,var(--bg2),var(--bg));border:0;border-radius:30px 30px 0 0;box-shadow:0 -12px 40px ${mixA('--ac', 22)}}
      @media (min-width:700px){.sheet{border-radius:30px}}
      .fab{background:linear-gradient(135deg,var(--ac2),var(--ac));box-shadow:0 8px 22px ${mixA('--ac', 45)},0 0 0 3px rgba(255,255,255,.35)}
      .fab,.logo{--lg1:var(--on);--lg2:color-mix(in srgb,var(--on) 70%,transparent);--lg3:var(--ac)}
      .logo{background:linear-gradient(135deg,var(--ac2),var(--ac));border-radius:14px}
      .x{background:var(--card);box-shadow:0 2px 8px ${mixA('--ac', 20)}}
      .tab{background:var(--card);border:1px solid var(--bd)}
      .tab[aria-selected="true"],.btn.p,.seg button[aria-pressed="true"],.cb[data-on="1"],.chipbtn[aria-pressed="true"]{background:linear-gradient(135deg,var(--ac2),var(--ac));color:var(--on);border-color:transparent}
      .master,.st,details.sec,.dlbar,.dlbox,details.dlnote,.nrow{border:1px solid var(--bd);border-radius:20px;box-shadow:0 6px 18px ${mixA('--ac', 12)}}
      .master{background:linear-gradient(135deg,${mixA('--ac2', 34)},var(--card))}
      .st b{color:var(--act)}
      .btn{border-radius:16px;border:1px solid var(--bd);background:var(--card)}
      .sw{background:${mixA('--ac', 14)}}
      .sw[data-on="1"]{background:linear-gradient(90deg,var(--ac2),var(--ac))}
      .cb{border-color:var(--act);border-radius:50%}
      .toast{background:var(--fg);color:var(--bg2);border-radius:18px}
      .sckey,.chipbtn,.dlchip{border-radius:999px;border-color:var(--bd)}
      .scsel,.codein,.errs{border-radius:14px}`,
    sb: `
      .vsb-rail,.vsb-thumb{width:8px;inset-inline-end:3px}
      .vsb-rail{background:${mixA('--ac', 14)}}
      .vsb-thumb{background:linear-gradient(180deg,var(--ac2),var(--ac));box-shadow:inset 0 0 0 1px rgba(255,255,255,.4),0 2px 6px ${mixA('--ac', 40)}}`,
    pv: `
      .pv{--pr:16px;border:1px solid var(--bd);background:radial-gradient(8px 8px at 20% 18%,var(--petal),transparent 70%),linear-gradient(180deg,var(--bg2),var(--bg))}
      .pvl,.pvtab.on,.pvsw,.pvsb{background:linear-gradient(135deg,var(--ac2),var(--ac))}`
  });

  /* ---- classic colors: the stock look with another accent (+ optional surface tint for the site cards). Token-only themes. ---- */
  // id, EN, FA, accent, dark tint, light tint
  [
    ['classic', 'Classic', '\u06a9\u0644\u0627\u0633\u06cc\u06a9', '#00d4aa', null, null],
    ['midnight', 'Midnight', '\u0646\u06cc\u0645\u0647\u200c\u0634\u0628', '#818cf8', '#0f172a', '#e0e7ff'],
    ['forest', 'Forest', '\u062c\u0646\u06af\u0644', '#34d399', '#064e3b', '#d1fae5'],
    ['sunset', 'Sunset', '\u063a\u0631\u0648\u0628', '#fbbf24', '#7c2d12', '#fef3c7'],
    ['monochrome', 'Monochrome', '\u062a\u06a9\u200c\u0631\u0646\u06af', '#9ca3af', '#111827', '#f3f4f6'],
    ['ocean', 'Ocean', '\u0627\u0642\u06cc\u0627\u0646\u0648\u0633', '#22d3ee', '#083344', '#cffafe'],
    ['coral', 'Coral', '\u0645\u0631\u062c\u0627\u0646\u06cc', '#f87171', '#450a0a', '#fee2e2'],
    ['rose', 'Rose', '\u0631\u0632', '#f472b6', '#500724', '#fce7f3']
  ].forEach(([id, en, fa, accent, dark, light]) => registerSkin({
    id, group: 'classic', name: { en, fa }, accent, tint: dark ? { dark, light } : null
  }));

  ENUMS.skin = Object.keys(SKINS);

  /**
   * v3.5.x / v3.6.x -> v3.7.0: the old Theme Color (or accent + preset) becomes a classic-colors theme.
   * The old 'default' color is now 'classic'; every other color kept its id.
   */
  function migrateThemeColor(input) {
    const asSkin = id => (id === 'default' ? 'classic' : id);
    const isClassic = id => !!(SKINS[id] && SKINS[id].group === 'classic');
    const p = typeof input.themePreset === 'string' ? asSkin(input.themePreset) : '';
    if (p && p !== 'custom' && isClassic(p)) return p;
    const hex = typeof input.accent === 'string' && /^#[0-9a-f]{6}$/i.test(input.accent) ? input.accent.toLowerCase() : '';
    if (!hex) return 'classic';
    const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const a = rgb(hex);
    let best = 'classic';
    let bestDist = Infinity;
    for (const sk of Object.values(SKINS)) {
      if (sk.group !== 'classic') continue;
      const b = rgb(sk.accent);
      const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
      if (d < bestDist) { best = sk.id; bestDist = d; }
    }
    return best;
  }

  /**
   * Sanitize and validate settings input against DEFAULTS.
   * Handles special validation for fabY, idle and enum keys.
   * @param {Object} input - Raw settings object to sanitize
   * @param {Object} base - Base settings object (typically DEFAULTS)
   * @returns {Object} Sanitized settings object
   */
  function sanitize(input, base) {
    const out = { ...base };
    if (!input || typeof input !== 'object') return out;

    for (const key of Object.keys(DEFAULTS)) {
      if (!(key in input)) continue;
      const def = DEFAULTS[key];
      const val = input[key];

      if (key === 'fabY') {
        if (typeof val === 'number' && val >= 0 && val <= 1) out[key] = val;
      } else if (key === 'idle') {
        if (typeof val === 'number' && val >= 0.3 && val <= 1) out[key] = val;
      } else if (ENUMS[key]) {
        if (ENUMS[key].includes(val)) out[key] = val;
      } else if (typeof val === typeof def) {
        out[key] = val;
      }
    }
    if (typeof out.accentOverride !== 'string' || !/^(#[0-9a-f]{6})?$/i.test(out.accentOverride)) out.accentOverride = '';
    out.accentOverride = out.accentOverride.toLowerCase();
    out.shortcutMap = sanitizeShortcutMap(out.shortcutMap);
    // v3.7.0: settings saved by 3.6.x carry themeColor, those of 3.5.x accent / themePreset: both become a theme id
    if (!ENUMS.skin.includes(input.skin)) {
      let id = null;
      if (typeof input.themeColor === 'string') id = input.themeColor === 'default' ? 'classic' : input.themeColor;
      else if ('accent' in input || 'themePreset' in input) id = migrateThemeColor(input);
      if (id && SKINS[id]) out.skin = id;
    }
    return out;
  }

  let settingsFromLocalStorage = false;

  function loadSettings() {
    const base = { ...DEFAULTS };

    // Settings are read synchronously from localStorage so the lock can start at document-start.
    // IndexedDB only keeps a backup copy and is consulted later (see start()).
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { settingsFromLocalStorage = true; return sanitize(JSON.parse(raw), base); }

      for (const legacyKey of LEGACY_KEYS) {
        const legacyRaw = localStorage.getItem(legacyKey);
        if (!legacyRaw) continue;
        const old = JSON.parse(legacyRaw);
        if (!old || typeof old !== 'object') continue;

        const migrated = sanitize(old, base);
        if (old.profile) {
          migrated.lazyImages = old.profile !== 'compatible';
          migrated.calmMotion = old.profile !== 'compatible';
          migrated.smartCards = old.profile === 'ultra';
        }
        return migrated;
      }
    } catch (_) {}

    // If IndexedDB has settings but localStorage doesn't, use IndexedDB
    // This is handled asynchronously, so we return base for now
    // and update once IndexedDB loads
    return base;
  }

  function saveSettings() {
    scDirty = true;
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch (_) {}
    // Also save to IndexedDB for larger quota and private browsing support
    idbSaveSettings(settings);
  }

  // ======================================================================
  // IndexedDB Storage Layer (v3.3.0)
  // ====================================================================

  let idbDb = null;
  let idbInitPromise = null;

  /**
   * Initialize IndexedDB database with object stores for settings, resume positions,
   * blocked requests logging, and domain profiles.
   * @returns {Promise<IDBDatabase>} Resolves with the database instance
   */
  let idbHealth = 'not used yet';

  function idbInit() {
    if (idbDb) return Promise.resolve(idbDb);
    if (idbInitPromise) return idbInitPromise;

    idbInitPromise = new Promise((resolve, reject) => {
      try {
        const request = indexedDB.open(IDB_NAME, IDB_VERSION);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          idbHealth = 'ok';
          idbDb = request.result;
          idbDb.onversionchange = () => { try { idbDb.close(); } catch (_) {} idbDb = null; idbInitPromise = null; };
          resolve(idbDb);
        };
        // v3.6.4: 'blocked' only means another tab still holds the old version: wait for it (it closes itself), do not give up
        request.onblocked = () => { idbHealth = 'blocked by another tab'; window.setTimeout(() => reject(new Error('IndexedDB blocked')), 8000); };
        request.onupgradeneeded = event => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings');
          }
          if (!db.objectStoreNames.contains('resumePositions')) {
            const store = db.createObjectStore('resumePositions', { keyPath: 'id' });
            store.createIndex('url', 'url', { unique: false });
            store.createIndex('timestamp', 'timestamp', { unique: false });
          }
          // v3.5.1: Video metadata cache store (Layer 0)
          if (!db.objectStoreNames.contains('videoMetadata')) {
            const store = db.createObjectStore('videoMetadata', { keyPath: 'id' });
            store.createIndex('videoSrc', 'videoSrc', { unique: false });
            store.createIndex('timestamp', 'timestamp', { unique: false });
          }
          // v3.6.1: persistent thumbnails of the Download tab (small JPEG data URLs, 30 days)
          if (!db.objectStoreNames.contains('thumbnails')) {
            const store = db.createObjectStore('thumbnails', { keyPath: 'id' });
            store.createIndex('timestamp', 'timestamp', { unique: false });
          }
          // v3.6.4: thumbnails of saved videos: kept as long as the video stays saved (no expiry)
          if (!db.objectStoreNames.contains('savedThumbs')) {
            db.createObjectStore('savedThumbs', { keyPath: 'id' });
          }
        };
      } catch (_) {
        reject(new Error('IndexedDB not available'));
      }
    });
    // v3.6.4: a failed open is not remembered forever - the next call tries again
    idbInitPromise.catch(err => { idbHealth = 'failed: ' + ((err && (err.name || err.message)) || 'unknown'); idbInitPromise = null; });
    return idbInitPromise;
  }

  /**
   * Save settings to IndexedDB.
   * @param {Object} cfg - Settings object to save
   * @returns {Promise<void>} Resolves when saved (errors silently caught)
   */
  function idbSaveSettings(cfg) {
    idbInit().then(db => {
      const tx = db.transaction('settings', 'readwrite');
      tx.objectStore('settings').put(cfg, 'main');
    }).catch(() => {});
  }

  /**
   * Load settings from IndexedDB.
   * @returns {Promise<Object|null>} Resolves with settings object or null if not found
   */
  function idbLoadSettings() {
    return idbInit().then(db => {
      return new Promise(resolve => {
        const tx = db.transaction('settings', 'readonly');
        const req = tx.objectStore('settings').get('main');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    }).catch(() => Promise.resolve(null));
  }

  /**
   * Save video resume position to IndexedDB.
   * @param {string} videoSrc - Video source URL
   * @param {string} pageUrl - Page URL where video was playing
   * @param {number} currentTime - Current playback time in seconds
   * @param {number} duration - Video duration in seconds
   * @returns {Promise<void>} Resolves when saved (errors silently caught)
   */
  function idbSaveResumePosition(videoSrc, pageUrl, currentTime, duration) {
    if (!Number.isFinite(currentTime) || currentTime <= 0) return;
    idbInit().then(db => {
      const tx = db.transaction('resumePositions', 'readwrite');
      const id = hashKey(videoKeyUrl(videoSrc));
      let pageOnly = '';
      try { const pu = new URL(pageUrl, document.baseURI); pageOnly = pu.origin + pu.pathname; } catch (_) {}
      tx.objectStore('resumePositions').put({
        id,
        videoSrc: videoKeyUrl(videoSrc),
        url: pageOnly,
        currentTime,
        duration: Number.isFinite(duration) ? duration : 0,
        timestamp: Date.now()
      });
    }).catch(() => {});
  }

  /**
   * Get video resume position from IndexedDB.
   * @param {string} videoSrc - Video source URL
   * @param {string} pageUrl - Page URL where video was playing
   * @returns {Promise<Object|null>} Resolves with resume data or null
   */
  function idbGetResumePosition(videoSrc, pageUrl) {
    return idbInit().then(db => {
      return new Promise(resolve => {
        const tx = db.transaction('resumePositions', 'readonly');
        const id = hashKey(videoKeyUrl(videoSrc));
        const req = tx.objectStore('resumePositions').get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    }).catch(() => Promise.resolve(null));
  }

  /**
   * v3.5.5: Remove the saved resume position of a video (finished videos must start over next time).
   * @param {string} videoSrc - Video source URL
   * @returns {void}
   */
  function idbDeleteResumePosition(videoSrc) {
    if (!videoSrc) return;
    idbInit().then(db => {
      const tx = db.transaction('resumePositions', 'readwrite');
      tx.objectStore('resumePositions').delete(hashKey(videoKeyUrl(videoSrc)));
    }).catch(() => {});
  }

  /**
   * v3.5.1: Check video metadata cache in IndexedDB (Layer 0).
   * @param {Object} entry - Video entry
   * @returns {Promise<Object|null>} Cached metadata or null
   */
  function checkVideoCache(entry) {
    if (!entry.videoSrc) return Promise.resolve(null);
    const cacheKey = 'videoMeta_' + hashKey(videoKeyUrl(entry.videoSrc));
    return idbInit().then(db => {
      return new Promise(resolve => {
        if (!db.objectStoreNames.contains('videoMetadata')) { resolve(null); return; }
        const tx = db.transaction('videoMetadata', 'readonly');
        const req = tx.objectStore('videoMetadata').get(cacheKey);
        req.onsuccess = () => {
          const result = req.result;
          if (result && Date.now() - result.timestamp < 7 * 24 * 60 * 60 * 1000) { // 7 days TTL
            resolve({ duration: result.duration, size: result.size, aspectRatio: result.aspectRatio, probed: !!result.probed });
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
    }).catch(() => Promise.resolve(null));
  }

  /**
   * v3.5.1: Save video metadata to IndexedDB cache.
   * @param {Object} entry - Video entry with metadata
   * @returns {Promise<void>}
   */
  function saveVideoCache(entry) {
    if (!entry.videoSrc || (!entry.videoDuration && !entry.videoSize && !entry.probed)) return;
    const cacheKey = 'videoMeta_' + hashKey(videoKeyUrl(entry.videoSrc));
    idbInit().then(db => {
      if (!db.objectStoreNames.contains('videoMetadata')) return;
      const tx = db.transaction('videoMetadata', 'readwrite');
      const store = tx.objectStore('videoMetadata');
      const getReq = store.get(cacheKey);
      // v3.5.4: merge with what is already stored, so a value learned in 'off' mode never erases one learned earlier.
      getReq.onsuccess = () => {
        const old = getReq.result || {};
        store.put({
          id: cacheKey,
          videoSrc: videoKeyUrl(entry.videoSrc),
          duration: entry.videoDuration || old.duration || 0,
          size: entry.videoSize || old.size || 0,
          aspectRatio: entry.aspectRatio || old.aspectRatio,
          probed: !!(entry.probed || old.probed),
          timestamp: Date.now()
        });
      };
    }).catch(() => {});
  }

  /* ---- v3.6.1: thumbnail + video-info cache helpers for the Download tab (local only, no network) ---- */

  const THUMB_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const THUMB_DB_MAX = 400;

  /**
   * v3.6.4: a small ring of records in localStorage - the fallback when IndexedDB is unusable (private window, blocked,
   * storage policy). { put, get, del }; the oldest record goes first, a quota error drops half of them.
   */
  function makeLsRing(storageKey, max, maxLen) {
    // v3.8.3: kept in memory, written in one batch (no full JSON re-parse / re-write for every picture)
    let mem = null;
    let timer = 0;
    const load = () => {
      if (mem) return mem;
      try {
        const o = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (o && Array.isArray(o.o) && o.m && typeof o.m === 'object') { mem = o; return mem; }
      } catch (_) {}
      mem = { o: [], m: {} };
      return mem;
    };
    const write = d => { try { localStorage.setItem(storageKey, JSON.stringify(d)); return true; } catch (_) { return false; } };
    const flush = () => {
      window.clearTimeout(timer);
      timer = 0;
      if (!mem) return;
      if (!write(mem)) { mem.o.splice(0, Math.ceil(mem.o.length / 2)).forEach(k => { delete mem.m[k]; }); write(mem); }
    };
    const later = () => { if (!timer) timer = window.setTimeout(flush, 500); };
    window.addEventListener('pagehide', () => { if (timer) flush(); });
    window.addEventListener('storage', e => { if (e.key === storageKey && !timer) mem = null; });
    return {
      put(key, rec) {
        if (!key || !rec || !rec.u || (rec.u.length > maxLen && !rec.r)) return;
        const d = load();
        if (!d.m[key]) d.o.push(key);
        rec.t = Date.now();
        d.m[key] = rec;
        while (d.o.length > max) delete d.m[d.o.shift()];
        later();
      },
      get(keys, ttl) {
        const d = load();
        const out = new Map();
        const limit = ttl ? Date.now() - ttl : 0;
        for (const k of keys) { const r = d.m[k]; if (r && r.t > limit) out.set(k, r); }
        return out;
      },
      del(key) {
        const d = load();
        if (!d.m[key]) return;
        delete d.m[key];
        d.o = d.o.filter(k => k !== key);
        later();
      }
    };
  }
  const lsThumbs = makeLsRing('shvUltraLite.thumbs.v1', 20, 24000);
  const lsSavedThumbs = makeLsRing('shvUltraLite.savedth.v1', 30, 24000);

  /**
   * v3.6.6: pictures stored by older versions may be BLANK (black frames of Firefox for Android were saved as black JPEGs and then
   * shown, and kept, for 30 days). Each stored picture is looked at once; a blank one is deleted and is made again the next time its
   * video is opened. A picture that has been looked at (or was made by this version, which refuses blank frames) is remembered.
   */
  const THUMB_CHECKED_KEY = 'shvUltraLite.thumbsChecked.v1';
  const thumbChecked = (() => {
    try { const a = JSON.parse(localStorage.getItem(THUMB_CHECKED_KEY) || '[]'); if (Array.isArray(a)) return new Set(a.slice(-1500)); } catch (_) {}
    return new Set();
  })();
  let thumbCheckedTimer = 0;
  function markThumbChecked(key) {
    if (thumbChecked.has(key)) return;
    thumbChecked.add(key);
    window.clearTimeout(thumbCheckedTimer);
    thumbCheckedTimer = window.setTimeout(() => {
      try { localStorage.setItem(THUMB_CHECKED_KEY, JSON.stringify(Array.from(thumbChecked).slice(-1500))); } catch (_) {}
    }, 800);
  }

  function thumbLooksBlank(url) {
    return new Promise(resolve => {
      const img = new Image();
      const timer = window.setTimeout(() => resolve(false), 4000);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const c = document.createElement('canvas');
          c.width = 24; c.height = 24;
          c.getContext('2d').drawImage(img, 0, 0, 24, 24);
          resolve(canvasState(c) === 'blank');
        } catch (_) { resolve(false); }
      };
      img.onerror = () => { window.clearTimeout(timer); resolve(true); };       // a picture that does not even decode is useless
      img.src = url;
    });
  }

  /** @returns {Promise<Map>} the given thumbnails without the blank ones (those are deleted through `remove`). */
  async function verifyStoredThumbs(map, remove) {
    if (!map.size || thumbsBlocked()) return map;     // when pixels cannot be read, nothing can be judged: keep everything
    const out = new Map();
    const toCheck = [];
    for (const [key, th] of map) {
      if (th.remote || !/^data:image\//.test(th.url) || thumbChecked.has(key)) { out.set(key, th); continue; }
      toCheck.push([key, th]);
    }
    // v3.6.7: Parallelize with Promise.allSettled instead of sequential await (4s timeout each)
    const results = await Promise.allSettled(
      toCheck.map(([key, th]) => thumbLooksBlank(th.url).then(isBlank => ({ key, th, isBlank })))
    );
    for (const result of results) {
      if (result.status === 'fulfilled') {
        const { key, th, isBlank } = result.value;
        if (isBlank) { remove(key); thumbStats.purged++; continue; }
        markThumbChecked(key);
        out.set(key, th);
      } else {
        // On error, keep the thumbnail to be safe
        const { key, th } = toCheck[results.indexOf(result)] || { key: '', th: null };
        if (th) out.set(key, th);
      }
    }
    return out;
  }

  function idbDeleteThumb(key) {
    lsThumbs.del(key);
    idbInit().then(db => {
      if (!db.objectStoreNames.contains('thumbnails')) return;
      db.transaction('thumbnails', 'readwrite').objectStore('thumbnails').delete(key);
    }).catch(() => {});
  }

  /**
   * Keeps a stored poster thumbnail: a later frame-based one never replaces it. `remote` = the url is the poster's own
   * address (a cross-origin poster whose pixels cannot be read), shown straight from the browser's cache.
   * v3.6.4: a failed IndexedDB write falls back to localStorage.
   */
  function idbSaveThumb(key, url, kind, remote) {
    if (!key || !url) return;
    idbInit().then(db => new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('thumbnails')) { reject(new Error('no thumbnails store')); return; }
      const tx = db.transaction('thumbnails', 'readwrite');
      const store = tx.objectStore('thumbnails');
      const req = store.get(key);
      req.onsuccess = () => {
        const old = req.result;
        if (old && old.kind === 'poster' && !old.remote && kind !== 'poster') return;
        store.put({ id: key, url, kind, remote: !!remote, timestamp: Date.now() });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('transaction failed'));
    })).catch(err => {
      diagNote('idb', 'thumbnails', err);
      lsThumbs.put(key, { u: url, k: kind, r: remote ? 1 : 0 });
    });
  }

  /** @returns {Promise<Map<string, {url: string, kind: string, remote: boolean}>>} the thumbnails found for `keys` (fresh ones only). */
  function idbGetThumbs(keys) {
    const fromLs = lsThumbs.get(keys, THUMB_TTL_MS);
    const fromIdb = idbInit().then(db => new Promise(resolve => {
      const out = new Map();
      if (!keys.length || !db.objectStoreNames.contains('thumbnails')) { resolve(out); return; }
      const tx = db.transaction('thumbnails', 'readonly');
      const store = tx.objectStore('thumbnails');
      const limit = Date.now() - THUMB_TTL_MS;
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => {
          const r = req.result;
          if (r && typeof r.url === 'string' && r.timestamp > limit) out.set(key, { url: r.url, kind: r.kind === 'poster' ? 'poster' : 'frame', remote: !!r.remote });
        };
      }
      tx.oncomplete = () => resolve(out);
      tx.onerror = tx.onabort = () => resolve(out);
    })).catch(err => { diagNote('idb', 'read', err); return new Map(); });
    return fromIdb.then(out => {
      for (const [k, r] of fromLs) if (!out.has(k)) out.set(k, { url: r.u, kind: r.k === 'poster' ? 'poster' : 'frame', remote: !!r.r });
      return out;
    });
  }

  /** @returns {Promise<{url: string, kind: string, remote: boolean} | null>} a single thumbnail from IndexedDB (fresh only). */
  function getThumbFromDB(key) {
    return getThumbFromIdb(key).then(r => {
      if (r) return r;
      const hit = lsThumbs.get([key], THUMB_TTL_MS).get(key);   // v3.8.3: the localStorage fallback is consulted too
      return hit ? { url: hit.u, kind: hit.k === 'poster' ? 'poster' : 'frame', remote: !!hit.r } : null;
    });
  }

  function getThumbFromIdb(key) {
    return idbInit().then(db => new Promise(resolve => {
      if (!db.objectStoreNames.contains('thumbnails')) { resolve(null); return; }
      const tx = db.transaction('thumbnails', 'readonly');
      const store = tx.objectStore('thumbnails');
      const req = store.get(key);
      req.onsuccess = () => {
        const r = req.result;
        const limit = Date.now() - THUMB_TTL_MS;
        if (r && typeof r.url === 'string' && r.timestamp > limit) {
          resolve({ url: r.url, kind: r.kind === 'poster' ? 'poster' : 'frame', remote: !!r.remote });
        } else {
          resolve(null);
        }
      };
      req.onerror = req.onabort = () => resolve(null);
    })).catch(() => null);
  }

  /** @returns {Promise<Map<string, {duration: number, size: number}>>} cached duration / size (videoMetadata store, 7 days). */
  function idbGetVideoMetaMany(keys) {
    return idbInit().then(db => new Promise(resolve => {
      const out = new Map();
      if (!keys.length || !db.objectStoreNames.contains('videoMetadata')) { resolve(out); return; }
      const tx = db.transaction('videoMetadata', 'readonly');
      const store = tx.objectStore('videoMetadata');
      const limit = Date.now() - 7 * 24 * 60 * 60 * 1000;
      for (const key of keys) {
        const req = store.get('videoMeta_' + key);
        req.onsuccess = () => {
          const r = req.result;
          if (r && r.timestamp > limit && (r.duration > 0 || r.size > 0)) out.set(key, { duration: r.duration || 0, size: r.size || 0 });
        };
      }
      tx.oncomplete = () => resolve(out);
      tx.onerror = tx.onabort = () => resolve(out);
    })).catch(() => new Map());
  }

  /** v3.8.3: drops expired records of one store (index 'timestamp') and keeps it under maxCount (oldest first). */
  function idbPruneStore(name, maxAge, maxCount) {
    idbInit().then(db => {
      if (!db.objectStoreNames.contains(name)) return;
      const tx = db.transaction(name, 'readwrite');
      const store = tx.objectStore(name);
      const old = store.index('timestamp').openCursor(IDBKeyRange.upperBound(Date.now() - maxAge));
      old.onsuccess = () => { const c = old.result; if (c) { c.delete(); c.continue(); } };
      tx.oncomplete = () => {
        idbInit().then(db2 => {
          const tx2 = db2.transaction(name, 'readwrite');
          const store2 = tx2.objectStore(name);
          const countReq = store2.count();
          countReq.onsuccess = () => {
            let extra = countReq.result - maxCount;
            if (extra <= 0) return;
            const cur = store2.index('timestamp').openCursor();
            cur.onsuccess = () => { const c = cur.result; if (c && extra-- > 0) { c.delete(); c.continue(); } };
          };
        }).catch(() => {});
      };
    }).catch(() => {});
  }

  /** Runs once, a few seconds after start: thumbnails (30 days / 400), video metadata (14 days / 1000), resume positions (90 days / 500). */
  function idbPruneThumbs() {
    idbPruneStore('thumbnails', THUMB_TTL_MS, THUMB_DB_MAX);
    idbPruneStore('videoMetadata', 14 * 24 * 60 * 60 * 1000, 1000);
    idbPruneStore('resumePositions', 90 * 24 * 60 * 60 * 1000, 500);
  }

  /* ======================================================================
   * 2. Translations (v3.1.0 i18n + v6.0.0 comprehensive keys)
   * ==================================================================== */

  const T = {
    en: {
      subtitle: `v${VERSION} \u00b7 Performance Control`,
      close: 'Close panel',
      open: 'Open Ultra Lite panel',

      // Tabs (v6: 7 tabs -> v3: 3 tabs with sections)
      tabHome: 'Overview',
      tabVideo: 'Video',
      tabPage: 'Page & Frames',
      tabLook: 'Look',
      tabTheme: 'Theme',
      tabData: 'Data',

      // Overview sections
      statActiveVideos: 'Active Videos',
      statActiveFrames: 'Active Frames',
      emergencyDesc: 'In emergency mode, HTML videos pause and deferred player activation is blocked until disabled.',

      // Media sections
      secTap: 'Tap-to-Load',
      lockVideo: 'Lock videos until tapped',
      lockVideoD: 'A video never loads until you tap its placeholder. Locked again on every page load.',
      instantLock: 'Instant lock',
      instantLockD: 'Locks the moment a video appears instead of after a short delay. Fewer early downloads. Turn off if a player misbehaves.',
      showPoster: 'Show poster on placeholder',
      showPosterD: 'Shows the poster image on the placeholder. The browser may still fetch the poster by itself; it is an image, never video data.',
      secPlayback: 'Playback Control',
      noAutoplay: 'Block autoplay and preload',
      noAutoplayD: 'Removes autoplay and sets preload to none on every video.',
      autoPause: 'Pause playback you did not start',
      autoPauseD: 'A video that starts without a recent tap or key press is paused.',
      singlePlayback: 'One video at a time',
      singlePlaybackD: 'Starting a video pauses the others.',
      resumePosition: 'Resume position after release',
      resumePositionD: 'A released video continues from where it stopped.',
      pauseHidden: 'Pause when the tab is hidden',
      pauseHiddenD: 'Pauses media when you switch tabs or lock the screen.',
      secAudio: 'Audio',
      lockAudio: 'Lock audio players until tapped',
      lockAudioD: 'Only players with visible controls. Silent sound effects are never touched.',
      secMemory: 'Memory',
      autoRelease: 'Auto-release idle videos',
      autoReleaseD: 'Frees paused videos that are completely off screen.',
      afterMin: 'Release after',
      min: '{n} min',

      // Frames
      secFrames: 'Embedded Frames',
      lockFrames: 'Lock frames until tapped',
      lockFramesD: 'Players and embeds load only when you tap them.',
      lockSameSite: 'Also lock same-site frames',
      lockSameSiteD: 'Turn off to keep frames from shahvani.com (chat, login) running normally.',

      secShield: 'Shield',
      blockPopups: 'Block popups without a tap',
      blockPopupsD: 'window.open is refused unless you just touched the page.',

      // Page
      secImages: 'Images',
      lazyImages: 'Lazy-load off-screen images',
      lazyImagesD: 'Images outside the screen load later with low priority.',
      asyncDecode: 'Decode images asynchronously',
      asyncDecodeD: 'Keeps scrolling smooth while images decode.',
      secMotion: 'Motion and effects',
      calmMotion: 'Calm animations',
      calmMotionD: 'Shortens CSS animations and transitions to save battery.',
      flatEffects: 'Remove blur effects',
      flatEffectsD: 'Disables backdrop blur, which is expensive on phones.',
      secRender: 'Rendering',
      smartCards: 'Skip rendering of off-screen cards',
      smartCardsD: 'Speeds up long lists of repeated cards. May shift scroll length slightly.',

      // Look
      secLang: 'Language',
      lang: 'Language',
      theme: 'Mode',
      tSys: 'System',
      tDark: 'Dark',
      tLight: 'Light',
      scale: 'Text size',
      sS: 'Small',
      sM: 'Medium',
      sL: 'Large',
      side: 'Button side',
      left: 'Left',
      right: 'Right',
      idle: 'Idle button opacity',
      compact: 'Compact layout',
      calmMenu: 'Reduce menu motion',
      themedScroll: 'Themed scrollbar',
      themedScrollD: 'A scrollbar that matches the theme. Off = the browser scrollbar.',

      // Data
      secBackup: 'Backup',
      exportB: 'Export',
      importB: 'Import',
      jsonHint: 'Paste settings JSON here',
      copyDiag: 'Copy diagnostics',
      diagCopied: 'Diagnostics copied.',
      resetB: 'Reset all settings',
      resetConfirm: 'Tap again to reset',
      secAbout: 'About',
      aboutText: 'Runs on the proven v3 media engine: delayed or instant scan, blob and stream videos left alone, tap to unlock and play, gesture-based playback guard.',

      // v3.3.0 additions

      // Placeholders
      phEmergency: 'Emergency lock is on. Turn it off to unlock.',
      phReleased: 'Resources were released. Tap to load again.',
      phVideo: 'Tap to load and play the video.',
      phAudio: 'Tap to load the audio.',
      phFrame: 'Tap to load the player or embedded frame.',
      phFrameTitle: 'Tap to load this frame ({t}).',

      // Status messages
      stReady: 'Ultra Lite is active.',
      stOffNow: 'Ultra Lite is off.',
      stVideoOn: 'Video unlocked.',
      stAudioOn: 'Audio unlocked.',
      stFrameOn: 'Frame unlocked.',
      stPlayHint: 'Source loaded. Tap the player\'s own play button if needed.',
      stEmergencyOn: 'Emergency lock on. Unlocking is blocked.',
      stEmergencyOff: 'Emergency lock off. Tap to unlock players.',
      stEmergencyBlocked: 'Emergency lock is on. Turn it off first.',
      stPaused: 'Paused {n} item(s). Players inside external frames cannot be controlled.',
      stNoRelease: 'Nothing to release. Locked videos and visible frames stay as they are.',
      stReleased: 'Released. Videos: {v}, frames: {f}.',
      stAutoReleased: 'Auto-released {n} idle video(s).',

      // v3.4.0 additions
      secVideoMeta: 'Video Metadata',
      showVideoIndex: 'Show video number',
      showVideoIndexD: 'Display sequential video number on each placeholder (top-left).',
      showVideoInfo: 'Show size & duration',
      showVideoInfoD: 'Display video file size and duration on placeholder (bottom-right) when available.',
      probeMode: 'Size & duration lookup',
      probeModeD: 'Off: nothing is requested and the cache is not read. Cache only: shows size/duration remembered from videos you opened before (no network). Auto: one by one from the first video of the page to the last (no scrolling needed), for each video the cache does not know, only the first few KB of the file are requested (a Range request) to read size and duration; the video itself is never downloaded. Needs \u201cShow size & duration\u201d.',
      probeOff: 'Off',
      probeCache: 'Cache only',
      probeAuto: 'Auto',
      thumbProbeMode: 'Thumbnail lookup',
      thumbProbeModeD: 'Off: thumbnails are shown only for videos you opened. Cache only: shows thumbnails remembered from videos you opened before (no network). Auto: every lock card of the page (one by one, first to last, no scrolling needed) and every Saved row in view that has no thumbnail gets one - only the small index of the file (a few KB) and ONE key frame (usually 30-300 KB) are requested, never the whole video. The picture is cached for good.',
      thumbProbeOff: 'Off',
      thumbProbeCache: 'Cache only',
      thumbProbeAuto: 'Auto',
      invertedNeumorphic: 'Inverted neumorphic effect',
      invertedNeumorphicD: 'Flat base, raised on hover/touch. Toggle to use classic raised neumorphic.',
      stReset: 'Settings reset.',
      stImported: 'Settings imported.',
      stBadJson: 'Invalid settings JSON.',
      stPopup: 'Popup blocked.',

      // v3.4.1 additions - missing English keys for Overview tab
      // v3.5.3: keys that were referenced by the UI but missing (raw key names were shown)
      emergency: 'Emergency lock',
      reload: 'Reload page',
      popupsBlocked: 'Blocked popups',
      resources: 'Loaded resources',
      cleaned: 'Cleaned entries',
      detached: 'Detached entries',
      probeTraffic: 'Probe requests \u00b7 data',
      thumbTraffic: 'Auto thumbnails (done/tried) \u00b7 data',
      master: 'Script',
      masterOn: 'On',
      masterOff: 'Off',
      secQuick: 'Quick Actions',
      pauseAll: 'Pause All',
      releaseBtn: 'Release',
      releaseConfirm: 'Confirm release? Videos: {v}, Frames: {f}',
      // v3.6.0: Download tab, Unlock & Load All
      tabDownload: 'Download',
      // v3.7.0: Theme tab
      secSkinMode: 'Light / Dark',
      secSkinSpecial: 'Special themes',
      secSkinClassic: 'Classic colors',
      skinOnlyDark: 'This theme only has a dark version.',
      skinOnlyLight: 'This theme only has a light version.',
      skinNote: 'Tap a square to apply it at once. Every theme has a dark and a light version. A theme also colors the lock cards on the site.',
      skinReset: 'Back to Classic',
      secAccent: 'Accent color',
      accentAuto: 'Auto (the theme color)',
      accentCustom: 'Custom color',
      dlSelectedCount: 'Selected: {n} of {m}',
      dlTotals: 'Total: {dur} \u00b7 {size}',
      dlTotalsUnknown: ' (+{u} incomplete)',
      stDlGmStart: 'Large file {i} of {n}: Tampermonkey downloader: {name}',
      stDlGmRunning: 'Tampermonkey is still downloading {name} (no progress reports).',
      stDlBlob: 'Fetching {name} through Tampermonkey, the browser saves it...',
      stDlPct: 'Fetching {name}: {p}% (kept in memory - keep this tab open)...',
      dlOpenLink: 'Open link {i} in a new tab',
      stImportedPack: 'Settings and {n} new saved videos imported.',
      stDlSentFailed: 'Started {n}{v}; {f} failed (reason in red, links listed in the box below; use Retry failed). Skipped: {m}.',
      dlSelectAll: 'Select all',
      dlDeselectAll: 'Deselect all',
      dlDownload: 'Download Selected ({n})',
      dlCopy: 'Copy Selected Links ({n})',
      dlEmpty: 'No videos found on this page.',
      dlNote: 'Nothing is downloaded by itself: thumbnails come from videos you opened (cached for good) or, when Thumbnail lookup is Auto, from one tiny key-frame request per video (never the whole video), and size / duration come from a few KB of the file header. Downloads go straight into the queue - this script asks for no confirmation, one video or many; the browser saves every file (Firefox for Android asks once per file: that prompt belongs to Firefox). Files of up.shahvani.com are fetched through Tampermonkey as a blob (allow its permission prompt once: Always allow all domains); files too big for memory use the Tampermonkey downloader. Several run at once; a failed one is listed in red with its reason and can be retried. Only videos of THIS page are listed - use the bookmark icon to keep one for later.',
      dlOffPage: 'Not on this page',
      dlStream: 'Stream playlist: no direct file',
      dlNoLink: 'No usable link',
      dlNoDirect: 'Other site: opens in a new tab (save it from there) or use Copy',
      dlViaTm: 'Other site: downloaded through Tampermonkey',
      dlTipSelect: 'Select this video',
      dlTipDownload: 'Download this video',
      dlTipCopy: 'Copy this video link',
      stDlNone: 'Nothing selected.',
      stDlSent: 'Started {n} download(s){v}. Skipped: {m}.',
      stDlUnavailable: 'None of these can be downloaded here ({m}). Use Copy link.',
      stDlBusy: 'Downloads are still being sent.',
      stDlLimit: 'Selection limit reached ({n}).',
      stCopyDone: 'Copied {n} link(s). Without a link: {m}.',
      stCopyNone: 'No usable links to copy. Without a link: {m}.',
      stCopyManual: 'Clipboard blocked. The links are shown below: copy them manually.',
      loadAllBtn: 'Unlock & Load All Videos',
      loadAllConfirm: 'Load {n} video(s)? Tap again',
      loadAllConfirmMany: 'Load {n} videos? Each one loads only its header and first frame. Tap again',
      stNoLocked: 'No locked videos to load.',
      stLoadAllStart: 'Loading {n} video(s)...',
      stLoadAllDone: 'Unlocked and started loading {n} video(s).',
      dlChipDuration: 'Duration',
      dlChipSize: 'File size',
      stLoadAllBusy: 'Unlock & Load is still running.',
      stLoadAllStopped: 'Playback started: the rest of Unlock & Load was stopped so the video gets the whole connection.',
      // v3.6.3
      dlRetry: 'Retry failed ({n})',
      dlNoteTitle: 'How downloads work',
      stDlQueue: 'Download queue: {i} of {n} handled, failed: {f}',
      secShortcuts: 'Keyboard shortcuts',
      scEnable: 'Enable keyboard shortcuts',
      scEnableD: 'Alt+Shift+L (open / close the menu) always works, even when this is off.',
      scNote: 'Shortcuts need a physical keyboard. They use the physical key, so they also work with the Persian layout. Esc always closes the menu and the floating button always works.',
      scMenu: 'Open / close the menu',
      scDownloadTab: 'Open the Download tab',
      scToggleScript: 'Turn the script On / Off',
      scRelease: 'Release',
      scLoadAll: 'Unlock & Load All Videos',
      scPause: 'Pause all media',
      scSelectAll: 'Select all videos of this page',
      scDeselectAll: 'Deselect all',
      scDownload: 'Download the selected videos',
      scCopy: 'Copy the selected links',
      scEmergency: 'Emergency stop On / Off',
      scNowOn: 'Shahvani Ultra Lite: On',
      scNowOff: 'Shahvani Ultra Lite: Off',
      scSelected: 'Selected {n} video(s).',
      scDeselected: 'Selection cleared.',
      // v3.6.4
      svOpen: 'Saved ({n})',
      svCount: 'Saved: {n} \u00b7 selected: {m}',
      svBack: 'Back to this page',
      svEmpty: 'Nothing saved yet. Use the bookmark icon on a video row of the Download list.',
      svNote: 'Saved videos keep their address, name, duration, size and thumbnail until you remove them - on any page. Play opens the video in a new tab.',
      svRemove: 'Remove from saved ({n})',
      svRemoveSure: 'Tap again to remove {n}',
      svTipPlay: 'Play in a new tab',
      dlTipSave: 'Save this video',
      dlTipSaved: 'Saved - tap to remove',
      stSaved: '{n} video(s) saved.',
      stUnsaved: '{n} video(s) removed from the saved list.',
      stSavedFull: 'The saved list is full ({n}).',
      stSvNone: 'Tick some saved videos first.',
      viaTm: 'Tampermonkey',
      viaLink: 'browser link',
      viaBlob: 'Tampermonkey memory',
      viaFetch: 'page',
      scSave: 'Save the selected videos',
      scSaved: 'Open / close the saved list',
      secDetails: 'Details',
      secNow: 'Loaded videos',
      secPreset: 'Preset',
      secFab: 'Floating button',
      secMenu: 'Menu',
      secSpace: 'Space and memory',
      secCards: 'Lock card style',
      secThemeCode: 'Theme code',
      kpiVideos: 'Locked videos',
      kpiFrames: 'Locked frames',
      kpiSaved: 'Kept from loading (estimate)',
      savedUnknown: '+{n} of unknown size',
      savedNeedProbe: 'Turn on the size lookup (Look tab) to estimate the data you save.',
      activeLine: 'Loaded now: {v} videos, {f} frames',
      nowEmpty: 'No video is loaded right now.',
      nowPlaying: 'playing',
      nowPaused: 'paused',
      nowPause: 'Pause',
      nowLock: 'Lock again',
      nowMore: '+{n} more',
      emergBanner: 'Emergency lock is ON: nothing new will load.',
      emergOff: 'Turn off',
      stPreset: 'Preset applied: {name}',
      preset_gentle: 'Gentle',
      preset_balanced: 'Balanced',
      preset_max: 'Max saving',
      presetD_gentle: 'Locks videos but lets the page behave almost normally.',
      presetD_balanced: 'The recommended mix of saving and comfort.',
      presetD_max: 'Locks everything it can, audio too, and frees idle videos after 3 minutes.',
      presetCustom: 'Custom: your own mix of options.',
      fabNote: 'Drag the floating button to move it.',
      showFabStatsD: 'Shows the number of locked items on the floating button.',
      showHelp: 'Show option descriptions',
      showHelpD: 'Off = a shorter menu (handy on a small screen).',
      themeCodeCopy: 'Copy code',
      themeCodeApply: 'Apply code',
      themeCodeBad: 'This is not a valid theme code.',
      themeCodeApplied: 'Theme applied.',
      themeCodeNote: 'The code holds the theme, the mode and the accent color. Paste a code from another device to get the same look.',
      saveFile: 'Save as file',
      loadFile: 'Load from file',
      stFileSaved: 'Settings file saved.',
      spThumbs: 'Thumbnail cache',
      spMeta: 'Video info cache',
      spResume: 'Resume positions',
      spClear: 'Clear',
      spClearConfirm: 'Tap again to clear',
      spCleared: 'Cleared.',
      spSaved: 'Saved videos: {n} (they are kept)',
      resetLayout: 'Reset menu layout',
      resetLayoutConfirm: 'Tap again to reset',
      layoutReset: 'Menu layout reset.',
      whatsNew: 'What is new in 3.8',
      wn1: 'Menu sections remember whether they are open or closed.',
      wn2: 'Keyboard shortcuts can be changed or switched off one by one, and clashes are caught.',
      wn3: 'A new logo and icons instead of emoji.',
      wn4: 'A new Overview with the estimated data you save and the videos that are loaded.',
      wn5: 'Frames moved into the Page tab, video presets, Backup first in Data with file backup.',
      wn6: 'Faster on pages that add many videos; the menu is built only when it is opened.',
      wn7: 'Three more themes: Blueprint, Paper & Ink and Sakura (each with a dark and a light version).',
      wn8: 'Auto size, duration and thumbnails now run one by one from the first video of the page to the last - no scrolling needed. The backup now also holds your Saved list.',
      recentErrors: 'Recent errors',
      noErrors: 'No errors recorded.',
      scNotSet: 'Not set',
      scPress: 'Press the keys',
      scPressing: 'Press the keys now (Esc = cancel)...',
      scBadKey: 'This key cannot be used.',
      scNeedMod: 'A shortcut needs Alt, Ctrl or Meta (Shift alone is not enough).',
      scApply: 'Apply',
      scClear: 'Clear',
      scResetOne: 'Back to default',
      scNew: 'New shortcut',
      scKey: 'Key',
      scClash: '{k} is already used by "{a}". What now?',
      scSwap: 'Swap: "{a}" gets the old shortcut',
      scReplace: 'Replace: "{a}" loses its shortcut',
      scCancel: 'Cancel',
      scClashNow: 'Clashes with "{a}": this one will not run until one of them is changed.',
      scReservedWarn: 'Saved. The browser may use this combination itself.',
      scAltGrWarn: 'Saved. Ctrl+Alt acts as AltGr on some keyboard layouts.',
      scPrefix: 'Default shortcuts start with',
      scNoteAltShift: 'On Windows, Alt+Shift also switches the keyboard language; pick another start if that gets in the way.',
      scNoteCtrlAlt: 'Ctrl+Alt is AltGr on some layouts (such presses are ignored).',
      scNoteCtrlShift: 'The browser keeps several Ctrl+Shift keys for itself (private window, reopen tab...).',
      scRestore: 'Restore all defaults',
      scRestoreConfirm: 'Tap again to restore',
      scRestored: 'Shortcuts restored.',
      scCopyList: 'Copy the list',
      scCopied: 'Copied.',
      scOff: 'off',
      scHelp: 'Show this shortcut list',
      scTabHome: 'Open the Overview tab',
      scTabVideo: 'Open the Video tab',
      scTabPage: 'Open the Page tab',
      scTabLook: 'Open the Look tab',
      scTabTheme: 'Open the Theme tab',
      scTabData: 'Open the Data tab',
      scToggleMode: 'Switch light / dark',
      scNextSkin: 'Next theme',
      scNowDark: 'Dark',
      scNowLight: 'Light',
      showFabStats: 'Count badge'
    },
    fa: {
      subtitle: `v${VERSION} \u00b7 \u06a9\u0646\u062a\u0631\u0644 \u0639\u0645\u0644\u06a9\u0631\u062f`,
      close: '\u0628\u0633\u062a\u0646 \u067e\u0646\u0644',
      open: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0645\u0646\u0648\u06cc \u0627\u0648\u0644\u062a\u0631\u0627 \u0644\u0627\u06cc\u062a',

      // Tabs
      tabHome: '\u0646\u0645\u0627\u06cc \u06a9\u0644\u06cc',
      tabVideo: '\u0648\u06cc\u062f\u06cc\u0648',
      tabPage: '\u0635\u0641\u062d\u0647 \u0648 \u0641\u0631\u06cc\u0645\u200c\u0647\u0627',
      tabLook: '\u0638\u0627\u0647\u0631',
      tabTheme: '\u062a\u0645',
      tabData: '\u062f\u0627\u062f\u0647',

      // Overview
      statActiveVideos: '\u0648\u06cc\u062f\u06cc\u0648\u06cc \u0641\u0639\u0627\u0644',
      statActiveFrames: '\u0641\u0631\u06cc\u0645 \u0641\u0639\u0627\u0644',
      emergencyDesc: '\u062f\u0631 \u062d\u0627\u0644\u062a \u0627\u0636\u0637\u0631\u0627\u0631\u06cc\u060c \u0648\u06cc\u062f\u0626\u0648\u0647\u0627\u06cc HTML \u0645\u06a9\u062b \u0645\u06cc\u200c\u0634\u0648\u0646\u062f \u0648 \u0641\u0639\u0627\u0644\u200c\u06a9\u0631\u062f\u0646 \u067e\u0644\u06cc\u0631\u0647\u0627\u06cc \u0645\u0639\u0648\u0642 \u062a\u0627 \u0632\u0645\u0627\u0646 \u062e\u0627\u0645\u0648\u0634\u200c\u06a9\u0631\u062f\u0646 \u0627\u06cc\u0646 \u062d\u0627\u0644\u062a \u0645\u062a\u0648\u0642\u0641 \u0645\u06cc\u200c\u0645\u0627\u0646\u062f.',

      // Media
      secTap: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0628\u0627 \u0644\u0645\u0633',
      lockVideo: '\u0642\u0641\u0644 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627 \u062a\u0627 \u0644\u0645\u0633',
      lockVideoD: '\u0648\u06cc\u062f\u06cc\u0648 \u062a\u0627 \u0644\u0645\u0633 \u06a9\u0627\u062f\u0631\u0634 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0646\u0645\u06cc\u200c\u0634\u0648\u062f \u0648 \u0628\u0627 \u0647\u0631 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0635\u0641\u062d\u0647 \u062f\u0648\u0628\u0627\u0631\u0647 \u0642\u0641\u0644 \u0645\u06cc\u200c\u0634\u0648\u062f.',
      instantLock: '\u0642\u0641\u0644 \u0641\u0648\u0631\u06cc',
      instantLockD: '\u0648\u06cc\u062f\u06cc\u0648 \u0647\u0645\u0627\u0646 \u0644\u062d\u0638\u0647\u0654 \u0638\u0627\u0647\u0631 \u0634\u062f\u0646 \u0642\u0641\u0644 \u0645\u06cc\u200c\u0634\u0648\u062f\u060c \u0646\u0647 \u0628\u0639\u062f \u0627\u0632 \u062a\u0623\u062e\u06cc\u0631 \u06a9\u0648\u062a\u0627\u0647. \u062f\u0627\u0646\u0644\u0648\u062f \u0632\u0648\u062f\u0647\u0646\u06af\u0627\u0645 \u06a9\u0645\u062a\u0631. \u0627\u06af\u0631 \u067e\u0644\u06cc\u0631\u06cc \u062f\u0631\u0633\u062a \u06a9\u0627\u0631 \u0646\u06a9\u0631\u062f \u062e\u0627\u0645\u0648\u0634 \u06a9\u0646\u06cc\u062f.',
      showPoster: '\u0646\u0645\u0627\u06cc\u0634 \u067e\u0648\u0633\u062a\u0631 \u0631\u0648\u06cc \u06a9\u0627\u062f\u0631',
      showPosterD: '\u067e\u0648\u0633\u062a\u0631 \u0631\u0627 \u0631\u0648\u06cc \u06a9\u0627\u062f\u0631 \u0646\u0634\u0627\u0646 \u0645\u06cc\u200c\u062f\u0647\u062f. \u062e\u0648\u062f \u0645\u0631\u0648\u0631\u06af\u0631 \u0645\u0645\u06a9\u0646 \u0627\u0633\u062a \u067e\u0648\u0633\u062a\u0631 \u0631\u0627 \u0645\u0633\u062a\u0642\u0644 \u062f\u0631\u06cc\u0627\u0641\u062a \u06a9\u0646\u062f\u061b \u0627\u06cc\u0646 \u0641\u0642\u0637 \u062a\u0635\u0648\u06cc\u0631 \u0627\u0633\u062a\u060c \u0646\u0647 \u062f\u0627\u062f\u0647\u200c\u06cc \u0648\u06cc\u062f\u06cc\u0648.',
      secPlayback: '\u06a9\u0646\u062a\u0631\u0644 \u067e\u062e\u0634',
      noAutoplay: '\u0645\u0633\u062f\u0648\u062f\u0633\u0627\u0632\u06cc \u067e\u062e\u0634 \u062e\u0648\u062f\u06a9\u0627\u0631 \u0648 \u067e\u06cc\u0634\u200c\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc',
      noAutoplayD: 'autoplay \u062d\u0630\u0641 \u0648 preload \u0631\u0648\u06cc none \u062a\u0646\u0638\u06cc\u0645 \u0645\u06cc\u200c\u0634\u0648\u062f.',
      autoPause: '\u0645\u06a9\u062b \u067e\u062e\u0634\u06cc \u06a9\u0647 \u0634\u0645\u0627 \u0634\u0631\u0648\u0639 \u0646\u06a9\u0631\u062f\u0647\u200c\u0627\u06cc\u062f',
      autoPauseD: '\u0648\u06cc\u062f\u06cc\u0648\u06cc\u06cc \u06a9\u0647 \u0628\u062f\u0648\u0646 \u0644\u0645\u0633 \u06cc\u0627 \u0641\u0634\u0631\u062f\u0646 \u06a9\u0644\u06cc\u062f \u0627\u062e\u06cc\u0631 \u0634\u0631\u0648\u0639 \u0634\u0648\u062f \u0645\u06a9\u062b \u0645\u06cc\u200c\u0634\u0648\u062f.',
      singlePlayback: '\u0641\u0642\u0637 \u06cc\u06a9 \u0648\u06cc\u062f\u06cc\u0648 \u062f\u0631 \u0647\u0631 \u0644\u062d\u0638\u0647',
      singlePlaybackD: '\u0628\u0627 \u0634\u0631\u0648\u0639 \u06cc\u06a9 \u0648\u06cc\u062f\u06cc\u0648 \u0628\u0642\u06cc\u0647 \u0645\u06a9\u062b \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      resumePosition: '\u0627\u062f\u0627\u0645\u0647 \u0627\u0632 \u062c\u0627\u06cc \u0642\u0628\u0644\u06cc \u0628\u0639\u062f \u0627\u0632 \u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc',
      resumePositionD: '\u0648\u06cc\u062f\u06cc\u0648\u06cc \u0622\u0632\u0627\u062f\u0634\u062f\u0647 \u0627\u0632 \u0647\u0645\u0627\u0646 \u0646\u0642\u0637\u0647 \u0627\u062f\u0627\u0645\u0647 \u0645\u06cc\u200c\u06cc\u0627\u0628\u062f.',
      pauseHidden: '\u0645\u06a9\u062b \u0647\u0646\u06af\u0627\u0645 \u067e\u0646\u0647\u0627\u0646\u200c\u0634\u062f\u0646 \u062a\u0628',
      pauseHiddenD: '\u0628\u0627 \u062a\u0639\u0648\u06cc\u0636 \u062a\u0628 \u06cc\u0627 \u0642\u0641\u0644 \u0635\u0641\u062d\u0647\u060c \u0631\u0633\u0627\u0646\u0647\u200c\u0647\u0627 \u0645\u06a9\u062b \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      secAudio: '\u0635\u062f\u0627',
      lockAudio: '\u0642\u0641\u0644 \u067e\u0644\u06cc\u0631\u0647\u0627\u06cc \u0635\u0648\u062a\u06cc \u062a\u0627 \u0644\u0645\u0633',
      lockAudioD: '\u0641\u0642\u0637 \u067e\u0644\u06cc\u0631\u0647\u0627\u06cc \u062f\u0627\u0631\u0627\u06cc \u06a9\u0646\u062a\u0631\u0644 \u0642\u0627\u0628\u0644\u200c\u0645\u0634\u0627\u0647\u062f\u0647. \u0627\u0641\u06a9\u062a\u200c\u0647\u0627\u06cc \u0635\u0648\u062a\u06cc \u0628\u06cc\u200c\u0635\u062f\u0627 \u0647\u0631\u06af\u0632 \u062f\u0633\u062a \u0646\u0645\u06cc\u200c\u062e\u0648\u0631\u0646\u062f.',
      secMemory: '\u062d\u0627\u0641\u0638\u0647',
      autoRelease: '\u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc \u062e\u0648\u062f\u06a9\u0627\u0631 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0628\u06cc\u200c\u06a9\u0627\u0631',
      autoReleaseD: '\u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0645\u06a9\u062b\u200c\u0634\u062f\u0647\u200c\u0627\u06cc \u06a9\u0647 \u06a9\u0627\u0645\u0644\u0627\u064b \u0628\u06cc\u0631\u0648\u0646 \u0627\u0632 \u0635\u0641\u062d\u0647\u200c\u0627\u0646\u062f \u0622\u0632\u0627\u062f \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      afterMin: '\u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc \u0628\u0639\u062f \u0627\u0632',
      min: '{n} \u062f\u0642\u06cc\u0642\u0647',

      // Frames
      secFrames: '\u0641\u0631\u06cc\u0645\u200c\u0647\u0627\u06cc \u062c\u0627\u0633\u0627\u0632\u06cc\u200c\u0634\u062f\u0647',
      lockFrames: '\u0642\u0641\u0644 \u0641\u0631\u06cc\u0645\u200c\u0647\u0627 \u062a\u0627 \u0644\u0645\u0633',
      lockFramesD: '\u067e\u0644\u06cc\u0631\u0647\u0627 \u0648 \u062c\u0627\u0633\u0627\u0632\u06cc\u200c\u0647\u0627 \u0641\u0642\u0637 \u0628\u0627 \u0644\u0645\u0633 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      lockSameSite: '\u0642\u0641\u0644 \u0641\u0631\u06cc\u0645\u200c\u0647\u0627\u06cc \u0647\u0645\u06cc\u0646 \u0633\u0627\u06cc\u062a \u0647\u0645',
      lockSameSiteD: '\u062e\u0627\u0645\u0648\u0634 \u06a9\u0646\u06cc\u062f \u062a\u0627 \u0641\u0631\u06cc\u0645\u200c\u0647\u0627\u06cc shahvani.com (\u0686\u062a\u060c \u0648\u0631\u0648\u062f) \u0639\u0627\u062f\u06cc \u06a9\u0627\u0631 \u06a9\u0646\u0646\u062f.',

      secShield: '\u0633\u067e\u0631',
      blockPopups: '\u0645\u0633\u062f\u0648\u062f\u0633\u0627\u0632\u06cc \u067e\u0627\u067e\u200c\u0622\u067e \u0628\u062f\u0648\u0646 \u0644\u0645\u0633',
      blockPopupsD: '\u062a\u0627 \u0648\u0642\u062a\u06cc \u062a\u0627\u0632\u0647 \u0635\u0641\u062d\u0647 \u0631\u0627 \u0644\u0645\u0633 \u0646\u06a9\u0631\u062f\u0647\u200c\u0627\u06cc\u062f\u060c window.open \u0631\u062f \u0645\u06cc\u200c\u0634\u0648\u062f.',

      // Page
      secImages: '\u062a\u0635\u0627\u0648\u06cc\u0631',
      lazyImages: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u062a\u0646\u0628\u0644 \u062a\u0635\u0627\u0648\u06cc\u0631 \u0628\u06cc\u0631\u0648\u0646 \u0627\u0632 \u0635\u0641\u062d\u0647',
      lazyImagesD: '\u062a\u0635\u0627\u0648\u06cc\u0631 \u0628\u06cc\u0631\u0648\u0646 \u0627\u0632 \u0635\u0641\u062d\u0647 \u062f\u06cc\u0631\u062a\u0631 \u0648 \u0628\u0627 \u0627\u0648\u0644\u0648\u06cc\u062a \u06a9\u0645 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      asyncDecode: '\u0631\u0645\u0632\u06af\u0634\u0627\u06cc\u06cc \u0646\u0627\u0647\u0645\u0632\u0645\u0627\u0646 \u062a\u0635\u0627\u0648\u06cc\u0631',
      asyncDecodeD: '\u0627\u0633\u06a9\u0631\u0648\u0644 \u0647\u0646\u06af\u0627\u0645 \u0631\u0645\u0632\u06af\u0634\u0627\u06cc\u06cc \u062a\u0635\u0627\u0648\u06cc\u0631 \u0631\u0648\u0627\u0646 \u0645\u06cc\u200c\u0645\u0627\u0646\u062f.',
      secMotion: '\u062d\u0631\u06a9\u062a \u0648 \u062c\u0644\u0648\u0647\u200c\u0647\u0627',
      calmMotion: '\u0627\u0646\u06cc\u0645\u06cc\u0634\u0646 \u0622\u0631\u0627\u0645',
      calmMotionD: '\u0627\u0646\u06cc\u0645\u06cc\u0634\u0646 \u0648 \u06af\u0630\u0627\u0631\u0647\u0627\u06cc CSS \u0628\u0631\u0627\u06cc \u0635\u0631\u0641\u0647\u200c\u062c\u0648\u06cc\u06cc \u0628\u0627\u062a\u0631\u06cc \u06a9\u0648\u062a\u0627\u0647 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      flatEffects: '\u062d\u0630\u0641 \u062c\u0644\u0648\u0647\u0654 \u0645\u062d\u0648\u0634\u062f\u06af\u06cc',
      flatEffectsD: '\u0645\u062d\u0648\u06a9\u0646\u0646\u062f\u0647\u0654 \u067e\u0633\u200c\u0632\u0645\u06cc\u0646\u0647 \u0631\u0627 \u06a9\u0647 \u0631\u0648\u06cc \u06af\u0648\u0634\u06cc \u0633\u0646\u06af\u06cc\u0646 \u0627\u0633\u062a \u063a\u06cc\u0631\u0641\u0639\u0627\u0644 \u0645\u06cc\u200c\u06a9\u0646\u062f.',
      secRender: '\u0631\u0646\u062f\u0631',
      smartCards: '\u0631\u0646\u062f\u0631 \u0646\u06a9\u0631\u062f\u0646 \u06a9\u0627\u0631\u062a\u200c\u0647\u0627\u06cc \u0628\u06cc\u0631\u0648\u0646 \u0627\u0632 \u0635\u0641\u062d\u0647',
      smartCardsD: '\u0644\u06cc\u0633\u062a\u200c\u0647\u0627\u06cc \u0628\u0644\u0646\u062f \u0628\u0627 \u06a9\u0627\u0631\u062a\u200c\u0647\u0627\u06cc \u062a\u06a9\u0631\u0627\u0631\u06cc \u0631\u0627 \u0633\u0631\u06cc\u0639\u200c\u062a\u0631 \u0645\u06cc\u200c\u06a9\u0646\u062f. \u0645\u0645\u06a9\u0646 \u0627\u0633\u062a \u0637\u0648\u0644 \u0627\u0633\u06a9\u0631\u0648\u0644 \u06a9\u0645\u06cc \u062c\u0627\u0628\u0647\u200c\u062c\u0627 \u0634\u0648\u062f.',

      // Look
      secLang: '\u0632\u0628\u0627\u0646',
      lang: '\u0632\u0628\u0627\u0646',
      theme: '\u062d\u0627\u0644\u062a',
      tSys: '\u0633\u06cc\u0633\u062a\u0645',
      tDark: '\u062a\u06cc\u0631\u0647',
      tLight: '\u0631\u0648\u0634\u0646',
      scale: '\u0627\u0646\u062f\u0627\u0632\u0647\u0654 \u0645\u062a\u0646',
      sS: '\u06a9\u0648\u0686\u06a9',
      sM: '\u0645\u062a\u0648\u0633\u0637',
      sL: '\u0628\u0632\u0631\u06af',
      side: '\u0633\u0645\u062a \u062f\u06a9\u0645\u0647',
      left: '\u0686\u067e',
      right: '\u0631\u0627\u0633\u062a',
      idle: '\u0634\u0641\u0627\u0641\u06cc\u062a \u062f\u06a9\u0645\u0647 \u062f\u0631 \u062d\u0627\u0644\u062a \u0628\u06cc\u06a9\u0627\u0631\u06cc',
      compact: '\u0686\u06cc\u062f\u0645\u0627\u0646 \u0641\u0634\u0631\u062f\u0647',
      calmMenu: '\u06a9\u0627\u0647\u0634 \u062d\u0631\u06a9\u062a \u0645\u0646\u0648',
      themedScroll: '\u0646\u0648\u0627\u0631 \u0627\u0633\u06a9\u0631\u0648\u0644 \u062a\u0645\u200c\u062f\u0627\u0631',
      themedScrollD: '\u0646\u0648\u0627\u0631 \u0627\u0633\u06a9\u0631\u0648\u0644\u06cc \u0647\u0645\u0627\u0647\u0646\u06af \u0628\u0627 \u062a\u0645. \u062e\u0627\u0645\u0648\u0634 = \u0646\u0648\u0627\u0631 \u0627\u0633\u06a9\u0631\u0648\u0644 \u0645\u0631\u0648\u0631\u06af\u0631.',

      // Data
      secBackup: '\u067e\u0634\u062a\u06cc\u0628\u0627\u0646',
      exportB: '\u062e\u0631\u0648\u062c\u06cc',
      importB: '\u0648\u0631\u0648\u062f\u06cc',
      jsonHint: 'JSON \u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0631\u0627 \u0627\u06cc\u0646\u062c\u0627 \u0628\u0686\u0633\u0628\u0627\u0646\u06cc\u062f',
      copyDiag: '\u06a9\u067e\u06cc \u0627\u0637\u0644\u0627\u0639\u0627\u062a \u0639\u06cc\u0628\u200c\u06cc\u0627\u0628\u06cc',
      diagCopied: '\u0627\u0637\u0644\u0627\u0639\u0627\u062a \u0639\u06cc\u0628\u200c\u06cc\u0627\u0628\u06cc \u06a9\u067e\u06cc \u0634\u062f.',
      resetB: '\u0628\u0627\u0632\u0646\u0634\u0627\u0646\u06cc \u0647\u0645\u0647\u0654 \u062a\u0646\u0638\u06cc\u0645\u0627\u062a',
      resetConfirm: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0632\u0646\u0634\u0627\u0646\u06cc \u062f\u0648\u0628\u0627\u0631\u0647 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f',
      secAbout: '\u062f\u0631\u0628\u0627\u0631\u0647',
      aboutText: '\u0628\u0631 \u067e\u0627\u06cc\u0647\u0654 \u0645\u0648\u062a\u0648\u0631 \u0631\u0633\u0627\u0646\u0647\u0654 \u0627\u062b\u0628\u0627\u062a\u200c\u0634\u062f\u0647\u0654 \u0646\u0633\u062e\u0647\u0654 \u06f3: \u0627\u0633\u06a9\u0646 \u0628\u0627 \u062a\u0623\u062e\u06cc\u0631 \u06cc\u0627 \u0641\u0648\u0631\u06cc\u060c \u0631\u0647\u0627 \u06a9\u0631\u062f\u0646 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc blob \u0648 \u0627\u0633\u062a\u0631\u06cc\u0645\u060c \u0628\u0627\u0632\u06a9\u0631\u062f\u0646 \u0648 \u067e\u062e\u0634 \u0628\u0627 \u0644\u0645\u0633 \u0648 \u0646\u06af\u0647\u0628\u0627\u0646 \u067e\u062e\u0634 \u0628\u0631 \u0627\u0633\u0627\u0633 \u0644\u0645\u0633.',

      // v3.3.0 additions

      // Placeholders
      phEmergency: '\u0642\u0641\u0644 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc \u0631\u0648\u0634\u0646 \u0627\u0633\u062a. \u0628\u0631\u0627\u06cc \u0628\u0627\u0632\u06a9\u0631\u062f\u0646\u060c \u0627\u0628\u062a\u062f\u0627 \u062e\u0627\u0645\u0648\u0634\u0634 \u06a9\u0646\u06cc\u062f.',
      phReleased: '\u0645\u0646\u0627\u0628\u0639 \u0622\u0632\u0627\u062f \u0634\u062f\u0647\u200c\u0627\u0646\u062f. \u0628\u0631\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u062f\u0648\u0628\u0627\u0631\u0647 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f.',
      phVideo: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0648 \u067e\u062e\u0634 \u0648\u06cc\u062f\u06cc\u0648 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f.',
      phAudio: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0635\u062f\u0627 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f.',
      phFrame: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u067e\u0644\u06cc\u0631 \u06cc\u0627 \u0641\u0631\u06cc\u0645 \u062c\u0627\u0633\u0627\u0632\u06cc\u200c\u0634\u062f\u0647 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f.',
      phFrameTitle: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0627\u06cc\u0646 \u0641\u0631\u06cc\u0645 ({t}) \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f.',

      // Status messages
      stReady: '\u0627\u0648\u0644\u062a\u0631\u0627 \u0644\u0627\u06cc\u062a \u0641\u0639\u0627\u0644 \u0627\u0633\u062a.',
      stOffNow: '\u0627\u0648\u0644\u062a\u0631\u0627 \u0644\u0627\u06cc\u062a \u062e\u0627\u0645\u0648\u0634 \u0627\u0633\u062a.',
      stVideoOn: '\u0648\u06cc\u062f\u06cc\u0648 \u0628\u0627\u0632 \u0634\u062f.',
      stAudioOn: '\u0635\u062f\u0627 \u0628\u0627\u0632 \u0634\u062f.',
      stFrameOn: '\u0641\u0631\u06cc\u0645 \u0628\u0627\u0632 \u0634\u062f.',
      stPlayHint: '\u0645\u0646\u0628\u0639 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0634\u062f. \u062f\u0631 \u0635\u0648\u0631\u062a \u0646\u06cc\u0627\u0632 \u062f\u06a9\u0645\u0647\u0654 \u067e\u062e\u0634 \u062e\u0648\u062f \u067e\u0644\u06cc\u0631 \u0631\u0627 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f.',
      stEmergencyOn: '\u0642\u0641\u0644 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc \u0631\u0648\u0634\u0646 \u0634\u062f. \u0628\u0627\u0632\u06a9\u0631\u062f\u0646 \u0645\u0633\u062f\u0648\u062f \u0627\u0633\u062a.',
      stEmergencyOff: '\u0642\u0641\u0644 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc \u062e\u0627\u0645\u0648\u0634 \u0634\u062f. \u067e\u0644\u06cc\u0631\u0647\u0627 \u0628\u0627 \u0644\u0645\u0633 \u0628\u0627\u0632 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f.',
      stEmergencyBlocked: '\u0642\u0641\u0644 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc \u0631\u0648\u0634\u0646 \u0627\u0633\u062a. \u0627\u0628\u062a\u062f\u0627 \u062e\u0627\u0645\u0648\u0634\u0634 \u06a9\u0646\u06cc\u062f.',
      stPaused: '{n} \u0645\u0648\u0631\u062f \u0645\u06a9\u062b \u0634\u062f. \u067e\u0644\u06cc\u0631\u0647\u0627\u06cc \u062f\u0627\u062e\u0644 \u0641\u0631\u06cc\u0645\u200c\u0647\u0627\u06cc \u062e\u0627\u0631\u062c\u06cc \u0642\u0627\u0628\u0644 \u06a9\u0646\u062a\u0631\u0644 \u0646\u06cc\u0633\u062a\u0646\u062f.',
      stNoRelease: '\u0645\u0648\u0631\u062f\u06cc \u0628\u0631\u0627\u06cc \u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc \u0646\u06cc\u0633\u062a. \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0642\u0641\u0644 \u0648 \u0641\u0631\u06cc\u0645\u200c\u0647\u0627\u06cc \u0642\u0627\u0628\u0644\u200c\u0645\u0634\u0627\u0647\u062f\u0647 \u0628\u062f\u0648\u0646 \u062a\u063a\u06cc\u06cc\u0631 \u0645\u06cc\u200c\u0645\u0627\u0646\u0646\u062f.',
      stReleased: '\u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc \u0634\u062f. \u0648\u06cc\u062f\u06cc\u0648: {v}\u060c \u0641\u0631\u06cc\u0645: {f}.',
      stAutoReleased: '{n} \u0648\u06cc\u062f\u06cc\u0648\u06cc \u0628\u06cc\u200c\u06a9\u0627\u0631 \u062e\u0648\u062f\u06a9\u0627\u0631 \u0622\u0632\u0627\u062f \u0634\u062f.',
      stReset: '\u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0628\u0627\u0632\u0646\u0634\u0627\u0646\u06cc \u0634\u062f.',
      stImported: '\u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0648\u0627\u0631\u062f \u0634\u062f.',
      stBadJson: 'JSON \u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0646\u0627\u0645\u0639\u062a\u0628\u0631 \u0627\u0633\u062a.',
      stPopup: '\u067e\u0627\u067e\u200c\u0622\u067e \u0645\u0633\u062f\u0648\u062f \u0634\u062f.',

      // v3.4.0 additions
      secVideoMeta: '\u0627\u0637\u0644\u0627\u0639\u0627\u062a \u0648\u06cc\u062f\u06cc\u0648',
      showVideoIndex: '\u0646\u0645\u0627\u06cc\u0634 \u0634\u0645\u0627\u0631\u0647 \u0648\u06cc\u062f\u06cc\u0648',
      showVideoIndexD: '\u0646\u0645\u0627\u06cc\u0634 \u0634\u0645\u0627\u0631\u0647 \u062a\u0631\u062a\u06cc\u0628\u06cc \u0648\u06cc\u062f\u06cc\u0648 \u0631\u0648\u06cc \u0647\u0631 \u06a9\u0627\u062f\u0631 (\u06af\u0648\u0634\u0647 \u0686\u067e \u0628\u0627\u0644\u0627).',
      showVideoInfo: '\u0646\u0645\u0627\u06cc\u0634 \u0633\u0627\u06cc\u0632 \u0648 \u0645\u062f\u062a',
      showVideoInfoD: '\u0646\u0645\u0627\u06cc\u0634 \u062d\u062c\u0645 \u0641\u0627\u06cc\u0644 \u0648 \u0645\u062f\u062a \u0632\u0645\u0627\u0646 \u0648\u06cc\u062f\u06cc\u0648 \u0631\u0648\u06cc \u06a9\u0627\u062f\u0631 (\u06af\u0648\u0634\u0647 \u0631\u0627\u0633\u062a \u067e\u0627\u06cc\u06cc\u0646) \u0648\u0642\u062a\u06cc \u062f\u0631 \u062f\u0633\u062a\u0631\u0633 \u0628\u0627\u0634\u062f.',
      probeMode: '\u062f\u0631\u06cc\u0627\u0641\u062a \u0633\u0627\u06cc\u0632 \u0648 \u0645\u062f\u062a',
      probeModeD: '\u062e\u0627\u0645\u0648\u0634: \u0647\u06cc\u0686 \u062f\u0631\u062e\u0648\u0627\u0633\u062a\u06cc \u0627\u0631\u0633\u0627\u0644 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f \u0648 \u06a9\u0634 \u0647\u0645 \u062e\u0648\u0627\u0646\u062f\u0647 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f. \u0641\u0642\u0637 \u06a9\u0634: \u0633\u0627\u06cc\u0632 \u0648 \u0645\u062f\u062a\u0650 \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647 \u0627\u0632 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc\u06cc \u06a9\u0647 \u0642\u0628\u0644\u0627\u064b \u0628\u0627\u0632 \u06a9\u0631\u062f\u0647\u200c\u0627\u06cc\u062f \u0646\u0645\u0627\u06cc\u0634 \u062f\u0627\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f (\u0628\u062f\u0648\u0646 \u0634\u0628\u06a9\u0647). \u062e\u0648\u062f\u06a9\u0627\u0631: \u06cc\u06a9\u06cc\u200c\u06cc\u06a9\u06cc \u0627\u0632 \u0648\u06cc\u062f\u06cc\u0648\u06cc \u0627\u0648\u0644 \u0635\u0641\u062d\u0647 \u062a\u0627 \u0622\u062e\u0631 (\u0628\u062f\u0648\u0646 \u0646\u06cc\u0627\u0632 \u0628\u0647 \u0627\u0633\u06a9\u0631\u0648\u0644)\u060c \u0628\u0631\u0627\u06cc \u0647\u0631 \u0648\u06cc\u062f\u06cc\u0648\u06cc\u06cc \u06a9\u0647 \u062f\u0631 \u06a9\u0634 \u0646\u06cc\u0633\u062a \u0641\u0642\u0637 \u0686\u0646\u062f \u06a9\u06cc\u0644\u0648\u0628\u0627\u06cc\u062a\u0650 \u0627\u0648\u0644 \u0641\u0627\u06cc\u0644 (\u062f\u0631\u062e\u0648\u0627\u0633\u062a Range) \u06af\u0631\u0641\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f \u062a\u0627 \u0633\u0627\u06cc\u0632 \u0648 \u0645\u062f\u062a \u062e\u0648\u0627\u0646\u062f\u0647 \u0634\u0648\u062f\u061b \u062e\u0648\u062f \u0648\u06cc\u062f\u06cc\u0648 \u0647\u0631\u06af\u0632 \u062f\u0627\u0646\u0644\u0648\u062f \u0646\u0645\u06cc\u200c\u0634\u0648\u062f. \u0646\u06cc\u0627\u0632\u0645\u0646\u062f \u0641\u0639\u0627\u0644 \u0628\u0648\u062f\u0646 \u00ab\u0646\u0645\u0627\u06cc\u0634 \u0633\u0627\u06cc\u0632 \u0648 \u0645\u062f\u062a\u00bb \u0627\u0633\u062a.',
      probeOff: '\u062e\u0627\u0645\u0648\u0634',
      probeCache: '\u0641\u0642\u0637 \u06a9\u0634',
      probeAuto: '\u062e\u0648\u062f\u06a9\u0627\u0631',
      thumbProbeMode: '\u062f\u0631\u06cc\u0627\u0641\u062a \u062a\u0627\u0645\u0628\u0646\u06cc\u0644',
      thumbProbeModeD: '\u062e\u0627\u0645\u0648\u0634: \u062a\u0627\u0645\u0628\u0646\u06cc\u0644 \u0641\u0642\u0637 \u0628\u0631\u0627\u06cc \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc\u06cc \u06a9\u0647 \u0628\u0627\u0632 \u06a9\u0631\u062f\u0647\u200c\u0627\u06cc\u062f \u0646\u0634\u0627\u0646 \u062f\u0627\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f. \u0641\u0642\u0637 \u06a9\u0634: \u062a\u0627\u0645\u0628\u0646\u06cc\u0644\u200c\u0647\u0627\u06cc \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647 \u0627\u0632 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0628\u0627\u0632\u0634\u062f\u0647\u0654 \u0642\u0628\u0644\u06cc \u0631\u0627 \u0646\u0634\u0627\u0646 \u0645\u06cc\u200c\u062f\u0647\u062f (\u0628\u062f\u0648\u0646 \u0634\u0628\u06a9\u0647). \u062e\u0648\u062f\u06a9\u0627\u0631: \u0628\u0631\u0627\u06cc \u0647\u0631 \u06a9\u0627\u0631\u062a \u0642\u0641\u0644 \u0635\u0641\u062d\u0647 (\u06cc\u06a9\u06cc\u200c\u06cc\u06a9\u06cc \u0627\u0632 \u0627\u0648\u0644 \u062a\u0627 \u0622\u062e\u0631\u060c \u0628\u062f\u0648\u0646 \u0646\u06cc\u0627\u0632 \u0628\u0647 \u0627\u0633\u06a9\u0631\u0648\u0644) \u0648 \u0647\u0631 \u0631\u062f\u06cc\u0641 \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u200c\u0627\u06cc \u06a9\u0647 \u062f\u0631 \u062f\u06cc\u062f \u0627\u0633\u062a \u0648 \u062a\u0627\u0645\u0628\u0646\u06cc\u0644 \u0646\u062f\u0627\u0631\u062f\u060c \u06cc\u06a9 \u062a\u0635\u0648\u06cc\u0631 \u0633\u0627\u062e\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f\u061b \u0641\u0642\u0637 \u0641\u0647\u0631\u0633\u062a \u06a9\u0648\u0686\u06a9 \u0641\u0627\u06cc\u0644 (\u0686\u0646\u062f \u06a9\u06cc\u0644\u0648\u0628\u0627\u06cc\u062a) \u0648 \u0641\u0642\u0637 \u06cc\u06a9 \u06a9\u06cc\u200c\u0641\u0631\u06cc\u0645 (\u0645\u0639\u0645\u0648\u0644\u0627\u064b \u06f3\u06f0 \u062a\u0627 \u06f3\u06f0\u06f0 \u06a9\u06cc\u0644\u0648\u0628\u0627\u06cc\u062a) \u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0645\u06cc\u200c\u0634\u0648\u062f \u0648 \u0647\u0631\u06af\u0632 \u06a9\u0644 \u0648\u06cc\u062f\u06cc\u0648 \u062f\u0627\u0646\u0644\u0648\u062f \u0646\u0645\u06cc\u200c\u0634\u0648\u062f. \u062a\u0635\u0648\u06cc\u0631 \u0628\u0631\u0627\u06cc \u0647\u0645\u06cc\u0634\u0647 \u06a9\u0634 \u0645\u06cc\u200c\u0634\u0648\u062f.',
      thumbProbeOff: '\u062e\u0627\u0645\u0648\u0634',
      thumbProbeCache: '\u0641\u0642\u0637 \u06a9\u0634',
      thumbProbeAuto: '\u062e\u0648\u062f\u06a9\u0627\u0631',
      invertedNeumorphic: '\u0627\u0641\u06a9\u062a \u0646\u0648\u0645\u0648\u0631\u0641\u06cc\u06a9 \u0645\u0639\u06a9\u0648\u0633',
      invertedNeumorphicD: '\u067e\u0627\u06cc\u0647 \u0635\u0627\u0641\u060c \u067e\u0631\u0622\u0645\u062f\u0647 \u062f\u0631 \u0647\u0627\u0648\u0631/\u0644\u0645\u0633. \u0628\u0631\u0627\u06cc \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0627\u0632 \u0646\u0648\u0645\u0648\u0631\u0641\u06cc\u06a9 \u06a9\u0644\u0627\u0633\u06cc\u06a9 \u062e\u0627\u0645\u0648\u0634 \u06a9\u0646\u06cc\u062f.',

      // v3.4.1 additions - missing Persian translations for Overview tab
      emergency: '\u0642\u0641\u0644 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc',
      reload: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0645\u062c\u062f\u062f \u0635\u0641\u062d\u0647',
      popupsBlocked: '\u067e\u0627\u067e\u200c\u0622\u067e\u200c\u0647\u0627\u06cc \u0645\u0633\u062f\u0648\u062f\u0634\u062f\u0647',
      resources: '\u0645\u0646\u0627\u0628\u0639 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc\u200c\u0634\u062f\u0647',
      cleaned: '\u0648\u0631\u0648\u062f\u06cc\u200c\u0647\u0627\u06cc \u067e\u0627\u06a9\u200c\u0634\u062f\u0647',
      detached: '\u0648\u0631\u0648\u062f\u06cc\u200c\u0647\u0627\u06cc \u062c\u062f\u0627\u0634\u062f\u0647',
      probeTraffic: '\u062f\u0631\u062e\u0648\u0627\u0633\u062a\u200c\u0647\u0627\u06cc \u067e\u0631\u0648\u0628 \u00b7 \u062d\u062c\u0645',
      thumbTraffic: '\u062a\u0627\u0645\u0628\u0646\u06cc\u0644 \u062e\u0648\u062f\u06a9\u0627\u0631 (\u0633\u0627\u062e\u062a\u0647\u200c\u0634\u062f\u0647/\u062a\u0644\u0627\u0634\u200c\u0634\u062f\u0647) \u00b7 \u062d\u062c\u0645',
      master: '\u0648\u0636\u0639\u06cc\u062a \u0627\u0633\u06a9\u0631\u06cc\u067e\u062a',
      masterOn: '\u0631\u0648\u0634\u0646',
      masterOff: '\u062e\u0627\u0645\u0648\u0634',
      secQuick: '\u0639\u0645\u0644\u06cc\u0627\u062a \u0633\u0631\u06cc\u0639',
      pauseAll: '\u0645\u06a9\u062b \u0647\u0645\u0647',
      releaseBtn: '\u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc',
      releaseConfirm: '\u0622\u06cc\u0627 \u0645\u0637\u0645\u0626\u0646\u06cc\u062f\u061f \u0648\u06cc\u062f\u06cc\u0648: {v}\u060c \u0641\u0631\u06cc\u0645: {f}',
      // v3.6.0: Download tab, Unlock & Load All
      tabDownload: '\u062f\u0627\u0646\u0644\u0648\u062f',
      // v3.7.0: Theme tab
      secSkinMode: '\u0631\u0648\u0634\u0646 / \u062a\u06cc\u0631\u0647',
      secSkinSpecial: '\u062a\u0645\u200c\u0647\u0627\u06cc \u0648\u06cc\u0698\u0647',
      secSkinClassic: '\u06a9\u0644\u0627\u0633\u06cc\u06a9 \u0631\u0646\u06af\u06cc',
      skinOnlyDark: '\u0627\u06cc\u0646 \u062a\u0645 \u0641\u0642\u0637 \u0646\u0633\u062e\u0647\u0654 \u062a\u06cc\u0631\u0647 \u062f\u0627\u0631\u062f.',
      skinOnlyLight: '\u0627\u06cc\u0646 \u062a\u0645 \u0641\u0642\u0637 \u0646\u0633\u062e\u0647\u0654 \u0631\u0648\u0634\u0646 \u062f\u0627\u0631\u062f.',
      skinNote: '\u0631\u0648\u06cc \u0647\u0631 \u0645\u0631\u0628\u0639 \u0628\u0632\u0646 \u062a\u0627 \u0641\u0648\u0631\u0627\u064b \u0627\u0639\u0645\u0627\u0644 \u0634\u0648\u062f. \u0647\u0631 \u062a\u0645 \u0646\u0633\u062e\u0647\u0654 \u062a\u06cc\u0631\u0647 \u0648 \u0631\u0648\u0634\u0646 \u062f\u0627\u0631\u062f \u0648 \u0631\u0646\u06af \u06a9\u0627\u0631\u062a\u200c\u0647\u0627\u06cc \u0642\u0641\u0644 \u0631\u0648\u06cc \u0633\u0627\u06cc\u062a \u0631\u0627 \u0647\u0645 \u062a\u063a\u06cc\u06cc\u0631 \u0645\u06cc\u200c\u062f\u0647\u062f.',
      skinReset: '\u0628\u0627\u0632\u06af\u0634\u062a \u0628\u0647 \u06a9\u0644\u0627\u0633\u06cc\u06a9',
      secAccent: '\u0631\u0646\u06af \u062a\u0623\u06a9\u06cc\u062f',
      accentAuto: '\u062e\u0648\u062f\u06a9\u0627\u0631 (\u0631\u0646\u06af \u062a\u0645)',
      accentCustom: '\u0631\u0646\u06af \u062f\u0644\u062e\u0648\u0627\u0647',
      dlSelectedCount: '\u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647: {n} \u0627\u0632 {m}',
      dlTotals: '\u062c\u0645\u0639: {dur} \u00b7 {size}',
      dlTotalsUnknown: ' (+{u} \u0646\u0627\u0642\u0635)',
      stDlGmStart: '\u0641\u0627\u06cc\u0644 \u0628\u0632\u0631\u06af {i} \u0627\u0632 {n}: \u062f\u0627\u0646\u0644\u0648\u062f\u0631 Tampermonkey: {name}',
      stDlGmRunning: 'Tampermonkey \u0647\u0646\u0648\u0632 \u062f\u0631 \u062d\u0627\u0644 \u062f\u0627\u0646\u0644\u0648\u062f {name} \u0627\u0633\u062a (\u06af\u0632\u0627\u0631\u0634 \u067e\u06cc\u0634\u0631\u0641\u062a \u0646\u0645\u06cc\u200c\u062f\u0647\u062f).',
      stDlBlob: '\u062f\u0631 \u062d\u0627\u0644 \u06af\u0631\u0641\u062a\u0646 {name} \u0628\u0627 Tampermonkey\u061b \u0645\u0631\u0648\u0631\u06af\u0631 \u0622\u0646 \u0631\u0627 \u0630\u062e\u06cc\u0631\u0647 \u0645\u06cc\u200c\u06a9\u0646\u062f...',
      stDlPct: '\u062f\u0631 \u062d\u0627\u0644 \u06af\u0631\u0641\u062a\u0646 {name}: {p}% (\u062f\u0631 \u062d\u0627\u0641\u0638\u0647 \u0646\u06af\u0647 \u062f\u0627\u0634\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f\u061b \u0627\u06cc\u0646 \u062a\u0628 \u0631\u0627 \u0628\u0627\u0632 \u0646\u06af\u0647 \u062f\u0627\u0631)...',
      dlOpenLink: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0644\u06cc\u0646\u06a9 {i} \u062f\u0631 \u062a\u0628 \u062c\u062f\u06cc\u062f',
      stImportedPack: '\u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0648 {n} \u0648\u06cc\u062f\u06cc\u0648\u06cc \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u0654 \u062c\u062f\u06cc\u062f \u0648\u0627\u0631\u062f \u0634\u062f.',
      stDlSentFailed: '{n} \u062f\u0627\u0646\u0644\u0648\u062f \u0634\u0631\u0648\u0639 \u0634\u062f{v}\u061b {f} \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062f (\u062f\u0644\u06cc\u0644 \u0628\u0627 \u0631\u0646\u06af \u0642\u0631\u0645\u0632\u060c \u0644\u06cc\u0646\u06a9\u200c\u0647\u0627 \u062f\u0631 \u06a9\u0627\u062f\u0631 \u067e\u0627\u06cc\u06cc\u0646 \u0641\u0647\u0631\u0633\u062a \u0634\u062f\u0647\u200c\u0627\u0646\u062f\u061b \u0627\u0632 \u00ab\u062a\u0644\u0627\u0634 \u062f\u0648\u0628\u0627\u0631\u0647\u00bb \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u06a9\u0646\u06cc\u062f). \u0631\u062f\u0634\u062f\u0647: {m}.',
      dlSelectAll: '\u0627\u0646\u062a\u062e\u0627\u0628 \u0647\u0645\u0647',
      dlDeselectAll: '\u0644\u063a\u0648 \u0627\u0646\u062a\u062e\u0627\u0628 \u0647\u0645\u0647',
      dlDownload: '\u062f\u0627\u0646\u0644\u0648\u062f \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647\u200c\u0647\u0627 ({n})',
      dlCopy: '\u06a9\u067e\u06cc \u0644\u06cc\u0646\u06a9 \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647\u200c\u0647\u0627 ({n})',
      dlEmpty: '\u0648\u06cc\u062f\u06cc\u0648\u06cc\u06cc \u062f\u0631 \u0627\u06cc\u0646 \u0635\u0641\u062d\u0647 \u067e\u06cc\u062f\u0627 \u0646\u0634\u062f.',
      dlNote: '\u0647\u06cc\u0686 \u0686\u06cc\u0632 \u062e\u0648\u062f\u06a9\u0627\u0631 \u062f\u0627\u0646\u0644\u0648\u062f \u0646\u0645\u06cc\u200c\u0634\u0648\u062f: \u062a\u0627\u0645\u0628\u0646\u06cc\u0644 \u0627\u0632 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0628\u0627\u0632\u0634\u062f\u0647 (\u06a9\u0634 \u062f\u0627\u0626\u0645\u06cc) \u06cc\u0627\u060c \u062f\u0631 \u062d\u0627\u0644\u062a \u062e\u0648\u062f\u06a9\u0627\u0631\u0650 \u062f\u0631\u06cc\u0627\u0641\u062a \u062a\u0627\u0645\u0628\u0646\u06cc\u0644\u060c \u0627\u0632 \u06cc\u06a9 \u062f\u0631\u062e\u0648\u0627\u0633\u062a \u06a9\u0648\u0686\u06a9\u0650 \u06cc\u06a9 \u06a9\u06cc\u200c\u0641\u0631\u06cc\u0645 \u0628\u0631\u0627\u06cc \u0647\u0631 \u0648\u06cc\u062f\u06cc\u0648 \u0633\u0627\u062e\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f (\u0647\u0631\u06af\u0632 \u06a9\u0644 \u0648\u06cc\u062f\u06cc\u0648) \u0648 \u062d\u062c\u0645 \u0648 \u0645\u062f\u062a\u200c\u0632\u0645\u0627\u0646 \u0627\u0632 \u0686\u0646\u062f \u06a9\u06cc\u0644\u0648\u0628\u0627\u06cc\u062a \u0627\u0628\u062a\u062f\u0627\u06cc \u0641\u0627\u06cc\u0644 \u062e\u0648\u0627\u0646\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f. \u062f\u0627\u0646\u0644\u0648\u062f\u0647\u0627 \u0645\u0633\u062a\u0642\u06cc\u0645 \u0648\u0627\u0631\u062f \u0635\u0641 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f \u0648 \u0627\u06cc\u0646 \u0627\u0633\u06a9\u0631\u06cc\u067e\u062a \u062a\u0623\u06cc\u06cc\u062f \u0646\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u062f\u060c \u0686\u0647 \u06cc\u06a9 \u0648\u06cc\u062f\u06cc\u0648 \u0686\u0647 \u0686\u0646\u062f\u062a\u0627\u061b \u0630\u062e\u06cc\u0631\u0647\u200c\u06cc \u0647\u0631 \u0641\u0627\u06cc\u0644 \u0628\u0627 \u0645\u0631\u0648\u0631\u06af\u0631 \u0627\u0633\u062a (\u0641\u0627\u06cc\u0631\u0641\u0627\u06a9\u0633 \u0627\u0646\u062f\u0631\u0648\u06cc\u062f \u0628\u0631\u0627\u06cc \u0647\u0631 \u0641\u0627\u06cc\u0644 \u06cc\u06a9\u200c\u0628\u0627\u0631 \u0645\u06cc\u200c\u067e\u0631\u0633\u062f: \u0622\u0646 \u067e\u0631\u0633\u0634 \u0645\u0627\u0644 \u0641\u0627\u06cc\u0631\u0641\u0627\u06a9\u0633 \u0627\u0633\u062a). \u0641\u0627\u06cc\u0644\u200c\u0647\u0627\u06cc up.shahvani.com \u0627\u0632 \u0637\u0631\u06cc\u0642 Tampermonkey \u0628\u0647\u200c\u0635\u0648\u0631\u062a blob \u06af\u0631\u0641\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f (\u067e\u0646\u062c\u0631\u0647\u200c\u06cc \u0627\u062c\u0627\u0632\u0647\u200c\u06cc \u0622\u0646 \u0631\u0627 \u06cc\u06a9\u200c\u0628\u0627\u0631 \u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u062f: Always allow all domains)\u061b \u0641\u0627\u06cc\u0644\u200c\u0647\u0627\u06cc \u0628\u0632\u0631\u06af\u200c\u062a\u0631 \u0627\u0632 \u062d\u0627\u0641\u0638\u0647 \u0628\u0627 \u062f\u0627\u0646\u0644\u0648\u062f\u0631 Tampermonkey \u062f\u0627\u0646\u0644\u0648\u062f \u0645\u06cc\u200c\u0634\u0648\u0646\u062f. \u0686\u0646\u062f \u062f\u0627\u0646\u0644\u0648\u062f \u0647\u0645\u200c\u0632\u0645\u0627\u0646 \u0627\u062c\u0631\u0627 \u0645\u06cc\u200c\u0634\u0648\u062f \u0648 \u062f\u0627\u0646\u0644\u0648\u062f \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0627 \u062f\u0644\u06cc\u0644\u0634 \u0642\u0631\u0645\u0632 \u0646\u0645\u0627\u06cc\u0634 \u062f\u0627\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f \u0648 \u0642\u0627\u0628\u0644 \u062a\u0644\u0627\u0634 \u062f\u0648\u0628\u0627\u0631\u0647 \u0627\u0633\u062a. \u0641\u0642\u0637 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0647\u0645\u06cc\u0646 \u0635\u0641\u062d\u0647 \u0641\u0647\u0631\u0633\u062a \u0645\u06cc\u200c\u0634\u0648\u0646\u062f - \u0628\u0627 \u0622\u06cc\u06a9\u0648\u0646 \u0646\u0634\u0627\u0646\u06a9 \u06cc\u06a9\u06cc \u0631\u0627 \u0628\u0631\u0627\u06cc \u0628\u0639\u062f \u0646\u06af\u0647 \u062f\u0627\u0631\u06cc\u062f.',
      dlOffPage: '\u062f\u0631 \u0627\u06cc\u0646 \u0635\u0641\u062d\u0647 \u0646\u06cc\u0633\u062a',
      dlStream: '\u067e\u0644\u06cc\u200c\u0644\u06cc\u0633\u062a \u0627\u0633\u062a\u0631\u06cc\u0645: \u0641\u0627\u06cc\u0644 \u0645\u0633\u062a\u0642\u06cc\u0645 \u0646\u062f\u0627\u0631\u062f',
      dlNoLink: '\u0644\u06cc\u0646\u06a9 \u0642\u0627\u0628\u0644\u200c\u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0646\u062f\u0627\u0631\u062f',
      dlNoDirect: '\u0633\u0627\u06cc\u062a \u062f\u06cc\u06af\u0631: \u062f\u0631 \u062a\u0628 \u062c\u062f\u06cc\u062f \u0628\u0627\u0632 \u0645\u06cc\u200c\u0634\u0648\u062f (\u0627\u0632 \u0622\u0646\u062c\u0627 \u0630\u062e\u06cc\u0631\u0647 \u06a9\u0646\u06cc\u062f) \u06cc\u0627 \u06a9\u067e\u06cc \u06a9\u0646\u06cc\u062f',
      dlViaTm: '\u0633\u0627\u06cc\u062a \u062f\u06cc\u06af\u0631: \u0628\u0627 \u062f\u0627\u0646\u0644\u0648\u062f Tampermonkey \u062f\u0627\u0646\u0644\u0648\u062f \u0645\u06cc\u200c\u0634\u0648\u062f',
      dlTipSelect: '\u0627\u0646\u062a\u062e\u0627\u0628 \u0627\u06cc\u0646 \u0648\u06cc\u062f\u06cc\u0648',
      dlTipDownload: '\u062f\u0627\u0646\u0644\u0648\u062f \u0627\u06cc\u0646 \u0648\u06cc\u062f\u06cc\u0648',
      dlTipCopy: '\u06a9\u067e\u06cc \u0644\u06cc\u0646\u06a9 \u0627\u06cc\u0646 \u0648\u06cc\u062f\u06cc\u0648',
      stDlNone: '\u0686\u06cc\u0632\u06cc \u0627\u0646\u062a\u062e\u0627\u0628 \u0646\u0634\u062f\u0647.',
      stDlSent: '{n} \u062f\u0627\u0646\u0644\u0648\u062f \u0634\u0631\u0648\u0639 \u0634\u062f{v}. \u0631\u062f\u0634\u062f\u0647: {m}.',
      stDlUnavailable: '\u0647\u06cc\u0686\u200c\u06a9\u062f\u0627\u0645 \u0627\u06cc\u0646\u062c\u0627 \u0642\u0627\u0628\u0644 \u062f\u0627\u0646\u0644\u0648\u062f \u0646\u06cc\u0633\u062a\u0646\u062f ({m}). \u0627\u0632 \u06a9\u067e\u06cc \u0644\u06cc\u0646\u06a9 \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u06a9\u0646\u06cc\u062f.',
      stDlBusy: '\u0627\u0631\u0633\u0627\u0644 \u062f\u0627\u0646\u0644\u0648\u062f\u0647\u0627 \u0647\u0646\u0648\u0632 \u0627\u062f\u0627\u0645\u0647 \u062f\u0627\u0631\u062f.',
      stDlLimit: '\u0628\u0647 \u0633\u0642\u0641 \u0627\u0646\u062a\u062e\u0627\u0628 \u0631\u0633\u06cc\u062f\u06cc\u062f ({n}).',
      stCopyDone: '{n} \u0644\u06cc\u0646\u06a9 \u06a9\u067e\u06cc \u0634\u062f. \u0628\u062f\u0648\u0646 \u0644\u06cc\u0646\u06a9: {m}.',
      stCopyNone: '\u0644\u06cc\u0646\u06a9 \u0642\u0627\u0628\u0644\u200c\u0627\u0633\u062a\u0641\u0627\u062f\u0647\u200c\u0627\u06cc \u0628\u0631\u0627\u06cc \u06a9\u067e\u06cc \u0646\u06cc\u0633\u062a. \u0628\u062f\u0648\u0646 \u0644\u06cc\u0646\u06a9: {m}.',
      stCopyManual: '\u06a9\u0644\u06cc\u067e\u200c\u0628\u0648\u0631\u062f \u0645\u0633\u062f\u0648\u062f \u0627\u0633\u062a. \u0644\u06cc\u0646\u06a9\u200c\u0647\u0627 \u067e\u0627\u06cc\u06cc\u0646 \u0646\u0634\u0627\u0646 \u062f\u0627\u062f\u0647 \u0634\u062f\u0647\u200c\u0627\u0646\u062f: \u062f\u0633\u062a\u06cc \u06a9\u067e\u06cc \u06a9\u0646\u06cc\u062f.',
      loadAllBtn: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0648 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0647\u0645\u0647 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627',
      loadAllConfirm: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc {n} \u0648\u06cc\u062f\u06cc\u0648\u061f \u062f\u0648\u0628\u0627\u0631\u0647 \u0644\u0645\u0633 \u06a9\u0646\u06cc\u062f',
      loadAllConfirmMany: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc {n} \u0648\u06cc\u062f\u06cc\u0648\u061f \u0647\u0631 \u0648\u06cc\u062f\u06cc\u0648 \u0641\u0642\u0637 \u0633\u0631\u0622\u06cc\u0646\u062f \u0648 \u0627\u0648\u0644\u06cc\u0646 \u0641\u0631\u06cc\u0645\u0634 \u0631\u0627 \u0645\u06cc\u200c\u06af\u06cc\u0631\u062f. \u062f\u0648\u0628\u0627\u0631\u0647 \u0628\u0632\u0646\u06cc\u062f',
      stNoLocked: '\u0648\u06cc\u062f\u06cc\u0648\u06cc \u0642\u0641\u0644\u06cc \u0628\u0631\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0646\u06cc\u0633\u062a.',
      stLoadAllStart: '\u062f\u0631 \u062d\u0627\u0644 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc {n} \u0648\u06cc\u062f\u06cc\u0648...',
      stLoadAllDone: '{n} \u0648\u06cc\u062f\u06cc\u0648 \u0628\u0627\u0632 \u0634\u062f \u0648 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0622\u063a\u0627\u0632 \u0634\u062f.',
      dlChipDuration: '\u0645\u062f\u062a \u0632\u0645\u0627\u0646',
      dlChipSize: '\u062d\u062c\u0645 \u0641\u0627\u06cc\u0644',
      stLoadAllBusy: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0647\u0646\u0648\u0632 \u0627\u062f\u0627\u0645\u0647 \u062f\u0627\u0631\u062f.',
      stLoadAllStopped: '\u067e\u062e\u0634 \u0634\u0631\u0648\u0639 \u0634\u062f: \u0628\u0642\u06cc\u0647\u200c\u06cc \u00ab\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0648 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc\u00bb \u0645\u062a\u0648\u0642\u0641 \u0634\u062f \u062a\u0627 \u0648\u06cc\u062f\u06cc\u0648 \u062a\u0645\u0627\u0645 \u0627\u062a\u0635\u0627\u0644 \u0631\u0627 \u062f\u0627\u0634\u062a\u0647 \u0628\u0627\u0634\u062f.',
      // v3.6.3
      dlRetry: '\u062a\u0644\u0627\u0634 \u062f\u0648\u0628\u0627\u0631\u0647 \u0628\u0631\u0627\u06cc \u0646\u0627\u0645\u0648\u0641\u0642\u200c\u0647\u0627 ({n})',
      dlNoteTitle: '\u062f\u0627\u0646\u0644\u0648\u062f \u0686\u06af\u0648\u0646\u0647 \u06a9\u0627\u0631 \u0645\u06cc\u200c\u06a9\u0646\u062f',
      stDlQueue: '\u0635\u0641 \u062f\u0627\u0646\u0644\u0648\u062f: {i} \u0627\u0632 {n} \u0627\u0646\u062c\u0627\u0645 \u0634\u062f\u060c \u0646\u0627\u0645\u0648\u0641\u0642: {f}',
      secShortcuts: '\u0645\u06cc\u0627\u0646\u200c\u0628\u0631\u0647\u0627\u06cc \u0635\u0641\u062d\u0647\u200c\u06a9\u0644\u06cc\u062f',
      scEnable: '\u0641\u0639\u0627\u0644 \u0628\u0648\u062f\u0646 \u0645\u06cc\u0627\u0646\u200c\u0628\u0631\u0647\u0627',
      scEnableD: '\u0645\u06cc\u0627\u0646\u200c\u0628\u0631 Alt+Shift+L (\u0628\u0627\u0632 \u0648 \u0628\u0633\u062a\u0647 \u06a9\u0631\u062f\u0646 \u0645\u0646\u0648) \u0647\u0645\u06cc\u0634\u0647 \u06a9\u0627\u0631 \u0645\u06cc\u200c\u06a9\u0646\u062f\u060c \u062d\u062a\u06cc \u0648\u0642\u062a\u06cc \u0627\u06cc\u0646 \u06af\u0632\u06cc\u0646\u0647 \u062e\u0627\u0645\u0648\u0634 \u0627\u0633\u062a.',
      scNote: '\u0645\u06cc\u0627\u0646\u0628\u0631\u0647\u0627 \u0635\u0641\u062d\u0647\u200c\u06a9\u0644\u06cc\u062f \u0641\u06cc\u0632\u06cc\u06a9\u06cc \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0646\u062f. \u0627\u0632 \u06a9\u0644\u06cc\u062f \u0641\u06cc\u0632\u06cc\u06a9\u06cc \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0645\u06cc\u200c\u06a9\u0646\u0646\u062f\u060c \u067e\u0633 \u0628\u0627 \u0686\u06cc\u062f\u0645\u0627\u0646 \u0641\u0627\u0631\u0633\u06cc \u0647\u0645 \u06a9\u0627\u0631 \u0645\u06cc\u200c\u06a9\u0646\u0646\u062f. Esc \u0647\u0645\u06cc\u0634\u0647 \u0645\u0646\u0648 \u0631\u0627 \u0645\u06cc\u200c\u0628\u0646\u062f\u062f \u0648 \u062f\u06a9\u0645\u0647\u0654 \u0634\u0646\u0627\u0648\u0631 \u0647\u0645\u06cc\u0634\u0647 \u06a9\u0627\u0631 \u0645\u06cc\u200c\u06a9\u0646\u062f.',
      scMenu: '\u0628\u0627\u0632 / \u0628\u0633\u062a\u0646 \u0645\u0646\u0648',
      scDownloadTab: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0628\u062e\u0634 \u062f\u0627\u0646\u0644\u0648\u062f',
      scToggleScript: '\u0631\u0648\u0634\u0646 / \u062e\u0627\u0645\u0648\u0634 \u06a9\u0631\u062f\u0646 \u0627\u0633\u06a9\u0631\u06cc\u067e\u062a',
      scRelease: '\u0622\u0632\u0627\u062f\u0633\u0627\u0632\u06cc',
      scLoadAll: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0648 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0647\u0645\u0647 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627',
      scPause: '\u062a\u0648\u0642\u0641 \u0647\u0645\u0647 \u0631\u0633\u0627\u0646\u0647\u200c\u0647\u0627',
      scSelectAll: '\u0627\u0646\u062a\u062e\u0627\u0628 \u0647\u0645\u0647 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0627\u06cc\u0646 \u0635\u0641\u062d\u0647',
      scDeselectAll: '\u0644\u063a\u0648 \u0627\u0646\u062a\u062e\u0627\u0628 \u0647\u0645\u0647',
      scDownload: '\u062f\u0627\u0646\u0644\u0648\u062f \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647',
      scCopy: '\u06a9\u067e\u06cc \u0644\u06cc\u0646\u06a9 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647',
      scEmergency: '\u062a\u0648\u0642\u0641 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc \u0631\u0648\u0634\u0646 / \u062e\u0627\u0645\u0648\u0634',
      scNowOn: '\u0627\u0648\u0644\u062a\u0631\u0627 \u0644\u0627\u06cc\u062a \u0634\u0647\u0648\u0627\u0646\u06cc: \u0631\u0648\u0634\u0646',
      scNowOff: '\u0627\u0648\u0644\u062a\u0631\u0627 \u0644\u0627\u06cc\u062a \u0634\u0647\u0648\u0627\u0646\u06cc: \u062e\u0627\u0645\u0648\u0634',
      scSelected: '{n} \u0648\u06cc\u062f\u06cc\u0648 \u0627\u0646\u062a\u062e\u0627\u0628 \u0634\u062f.',
      scDeselected: '\u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0647\u0627 \u067e\u0627\u06a9 \u0634\u062f.',
      // v3.6.4
      svOpen: '\u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u200c\u0647\u0627 ({n})',
      svCount: '\u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647: {n} \u00b7 \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647: {m}',
      svBack: '\u0628\u0627\u0632\u06af\u0634\u062a \u0628\u0647 \u0627\u06cc\u0646 \u0635\u0641\u062d\u0647',
      svEmpty: '\u0647\u0646\u0648\u0632 \u0686\u06cc\u0632\u06cc \u0630\u062e\u06cc\u0631\u0647 \u0646\u0634\u062f\u0647. \u0627\u0632 \u0622\u06cc\u06a9\u0648\u0646 \u0646\u0634\u0627\u0646\u06a9 \u0631\u0648\u06cc \u0631\u062f\u06cc\u0641 \u0648\u06cc\u062f\u06cc\u0648 \u062f\u0631 \u0644\u06cc\u0633\u062a \u062f\u0627\u0646\u0644\u0648\u062f \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u06a9\u0646\u06cc\u062f.',
      svNote: '\u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647 \u062a\u0627 \u0648\u0642\u062a\u06cc \u062d\u0630\u0641\u0634\u0627\u0646 \u0646\u06a9\u0646\u06cc\u062f \u0622\u062f\u0631\u0633\u060c \u0646\u0627\u0645\u060c \u0645\u062f\u062a\u200c\u0632\u0645\u0627\u0646\u060c \u062d\u062c\u0645 \u0648 \u062a\u0627\u0645\u0628\u0646\u06cc\u0644\u0634\u0627\u0646 \u062f\u0631 \u0647\u0631 \u0635\u0641\u062d\u0647\u200c\u0627\u06cc \u0646\u06af\u0647 \u062f\u0627\u0634\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f. \u062f\u06a9\u0645\u0647\u200c\u06cc \u067e\u062e\u0634 \u0648\u06cc\u062f\u06cc\u0648 \u0631\u0627 \u062f\u0631 \u062a\u0628 \u062c\u062f\u06cc\u062f \u0628\u0627\u0632 \u0645\u06cc\u200c\u06a9\u0646\u062f.',
      svRemove: '\u0644\u063a\u0648 \u0630\u062e\u06cc\u0631\u0647 ({n})',
      svRemoveSure: '\u0628\u0631\u0627\u06cc \u062d\u0630\u0641 {n} \u0645\u0648\u0631\u062f \u062f\u0648\u0628\u0627\u0631\u0647 \u0628\u0632\u0646\u06cc\u062f',
      svTipPlay: '\u067e\u062e\u0634 \u062f\u0631 \u062a\u0628 \u062c\u062f\u06cc\u062f',
      dlTipSave: '\u0630\u062e\u06cc\u0631\u0647\u200c\u06cc \u0627\u06cc\u0646 \u0648\u06cc\u062f\u06cc\u0648',
      dlTipSaved: '\u0630\u062e\u06cc\u0631\u0647 \u0634\u062f\u0647 - \u0628\u0631\u0627\u06cc \u062d\u0630\u0641 \u0628\u0632\u0646\u06cc\u062f',
      stSaved: '{n} \u0648\u06cc\u062f\u06cc\u0648 \u0630\u062e\u06cc\u0631\u0647 \u0634\u062f.',
      stUnsaved: '{n} \u0648\u06cc\u062f\u06cc\u0648 \u0627\u0632 \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u200c\u0647\u0627 \u062d\u0630\u0641 \u0634\u062f.',
      stSavedFull: '\u0641\u0647\u0631\u0633\u062a \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u200c\u0647\u0627 \u067e\u0631 \u0627\u0633\u062a ({n}).',
      stSvNone: '\u0627\u0648\u0644 \u0686\u0646\u062f \u0648\u06cc\u062f\u06cc\u0648\u06cc \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647 \u0631\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f.',
      viaTm: 'Tampermonkey',
      viaLink: '\u0644\u06cc\u0646\u06a9 \u0645\u0631\u0648\u0631\u06af\u0631',
      viaBlob: '\u062d\u0627\u0641\u0638\u0647\u200c\u06cc Tampermonkey',
      viaFetch: '\u0635\u0641\u062d\u0647',
      scSave: '\u0630\u062e\u06cc\u0631\u0647\u200c\u06cc \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647',
      scSaved: '\u0628\u0627\u0632 / \u0628\u0633\u062a\u0646 \u0641\u0647\u0631\u0633\u062a \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u200c\u0647\u0627',
      secDetails: '\u062c\u0632\u0626\u06cc\u0627\u062a',
      secNow: '\u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc\u200c\u0634\u062f\u0647',
      secPreset: '\u067e\u06cc\u0634\u200c\u062a\u0646\u0638\u06cc\u0645',
      secFab: '\u062f\u06a9\u0645\u0647\u0654 \u0634\u0646\u0627\u0648\u0631',
      secMenu: '\u0645\u0646\u0648',
      secSpace: '\u0641\u0636\u0627 \u0648 \u062d\u0627\u0641\u0638\u0647',
      secCards: '\u0633\u0628\u06a9 \u06a9\u0627\u0631\u062a\u200c\u0647\u0627\u06cc \u0642\u0641\u0644',
      secThemeCode: '\u06a9\u062f \u062a\u0645',
      kpiVideos: '\u0648\u06cc\u062f\u06cc\u0648\u06cc \u0642\u0641\u0644\u200c\u0634\u062f\u0647',
      kpiFrames: '\u0641\u0631\u06cc\u0645 \u0642\u0641\u0644\u200c\u0634\u062f\u0647',
      kpiSaved: '\u062c\u0644\u0648\u06af\u06cc\u0631\u06cc\u200c\u0634\u062f\u0647 \u0627\u0632 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc (\u062a\u062e\u0645\u06cc\u0646\u06cc)',
      savedUnknown: '+{n} \u0645\u0648\u0631\u062f \u0628\u0627 \u062d\u062c\u0645 \u0646\u0627\u0645\u0639\u0644\u0648\u0645',
      savedNeedProbe: '\u0628\u0631\u0627\u06cc \u062a\u062e\u0645\u06cc\u0646 \u062f\u0627\u062f\u0647\u200c\u0627\u06cc \u06a9\u0647 \u0635\u0631\u0641\u0647\u200c\u062c\u0648\u06cc\u06cc \u0645\u06cc\u200c\u0634\u0648\u062f\u060c \u00ab\u0628\u0631\u0631\u0633\u06cc \u062d\u062c\u0645\u00bb \u0631\u0627 \u062f\u0631 \u062a\u0628 \u0638\u0627\u0647\u0631 \u0631\u0648\u0634\u0646 \u06a9\u0646.',
      activeLine: '\u0647\u0645\u200c\u0627\u06a9\u0646\u0648\u0646 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc\u200c\u0634\u062f\u0647: {v} \u0648\u06cc\u062f\u06cc\u0648\u060c {f} \u0641\u0631\u06cc\u0645',
      nowEmpty: '\u0627\u0644\u0627\u0646 \u0647\u06cc\u0686 \u0648\u06cc\u062f\u06cc\u0648\u06cc\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0646\u0634\u062f\u0647 \u0627\u0633\u062a.',
      nowPlaying: '\u062f\u0631 \u062d\u0627\u0644 \u067e\u062e\u0634',
      nowPaused: '\u0645\u062a\u0648\u0642\u0641',
      nowPause: '\u062a\u0648\u0642\u0641',
      nowLock: '\u0642\u0641\u0644 \u062f\u0648\u0628\u0627\u0631\u0647',
      nowMore: '+{n} \u0645\u0648\u0631\u062f \u062f\u06cc\u06af\u0631',
      emergBanner: '\u0642\u0641\u0644 \u0627\u0636\u0637\u0631\u0627\u0631\u06cc \u0631\u0648\u0634\u0646 \u0627\u0633\u062a: \u0686\u06cc\u0632 \u062a\u0627\u0632\u0647\u200c\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0646\u0645\u06cc\u200c\u0634\u0648\u062f.',
      emergOff: '\u062e\u0627\u0645\u0648\u0634 \u06a9\u0646',
      stPreset: '\u067e\u06cc\u0634\u200c\u062a\u0646\u0638\u06cc\u0645 \u0627\u0639\u0645\u0627\u0644 \u0634\u062f: {name}',
      preset_gentle: '\u0645\u0644\u0627\u06cc\u0645',
      preset_balanced: '\u0645\u062a\u0639\u0627\u062f\u0644',
      preset_max: '\u0628\u06cc\u0634\u062a\u0631\u06cc\u0646 \u0635\u0631\u0641\u0647\u200c\u062c\u0648\u06cc\u06cc',
      presetD_gentle: '\u0648\u06cc\u062f\u06cc\u0648\u0647\u0627 \u0631\u0627 \u0642\u0641\u0644 \u0645\u06cc\u200c\u06a9\u0646\u062f \u0648\u0644\u06cc \u0635\u0641\u062d\u0647 \u062a\u0642\u0631\u06cc\u0628\u0627\u064b \u0639\u0627\u062f\u06cc \u0631\u0641\u062a\u0627\u0631 \u0645\u06cc\u200c\u06a9\u0646\u062f.',
      presetD_balanced: '\u062a\u0631\u06a9\u06cc\u0628 \u067e\u06cc\u0634\u0646\u0647\u0627\u062f\u06cc \u0635\u0631\u0641\u0647\u200c\u062c\u0648\u06cc\u06cc \u0648 \u0631\u0627\u062d\u062a\u06cc.',
      presetD_max: '\u0647\u0631 \u0686\u0647 \u0628\u062a\u0648\u0627\u0646\u062f \u0642\u0641\u0644 \u0645\u06cc\u200c\u06a9\u0646\u062f\u060c \u0635\u062f\u0627 \u0647\u0645\u060c \u0648 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0628\u06cc\u06a9\u0627\u0631 \u0631\u0627 \u0628\u0639\u062f \u0627\u0632 \u06f3 \u062f\u0642\u06cc\u0642\u0647 \u0622\u0632\u0627\u062f \u0645\u06cc\u200c\u06a9\u0646\u062f.',
      presetCustom: '\u0633\u0641\u0627\u0631\u0634\u06cc: \u062a\u0631\u06a9\u06cc\u0628 \u062f\u0644\u062e\u0648\u0627\u0647 \u062e\u0648\u062f\u062a \u0627\u0632 \u06af\u0632\u06cc\u0646\u0647\u200c\u0647\u0627.',
      fabNote: '\u0628\u0631\u0627\u06cc \u062c\u0627\u0628\u0647\u200c\u062c\u0627\u06cc\u06cc\u060c \u062f\u06a9\u0645\u0647\u0654 \u0634\u0646\u0627\u0648\u0631 \u0631\u0627 \u0628\u06a9\u0634.',
      showFabStatsD: '\u062a\u0639\u062f\u0627\u062f \u0645\u0648\u0627\u0631\u062f \u0642\u0641\u0644\u200c\u0634\u062f\u0647 \u0631\u0627 \u0631\u0648\u06cc \u062f\u06a9\u0645\u0647\u0654 \u0634\u0646\u0627\u0648\u0631 \u0646\u0634\u0627\u0646 \u0645\u06cc\u200c\u062f\u0647\u062f.',
      showHelp: '\u0646\u0645\u0627\u06cc\u0634 \u062a\u0648\u0636\u06cc\u062d \u06af\u0632\u06cc\u0646\u0647\u200c\u0647\u0627',
      showHelpD: '\u062e\u0627\u0645\u0648\u0634 = \u0645\u0646\u0648\u06cc \u06a9\u0648\u062a\u0627\u0647\u200c\u062a\u0631 (\u0628\u0631\u0627\u06cc \u0635\u0641\u062d\u0647\u0654 \u06a9\u0648\u0686\u06a9 \u0645\u0641\u06cc\u062f \u0627\u0633\u062a).',
      themeCodeCopy: '\u06a9\u067e\u06cc \u06a9\u062f',
      themeCodeApply: '\u0627\u0639\u0645\u0627\u0644 \u06a9\u062f',
      themeCodeBad: '\u0627\u06cc\u0646 \u06a9\u062f \u062a\u0645 \u0645\u0639\u062a\u0628\u0631 \u0646\u06cc\u0633\u062a.',
      themeCodeApplied: '\u062a\u0645 \u0627\u0639\u0645\u0627\u0644 \u0634\u062f.',
      themeCodeNote: '\u06a9\u062f \u0634\u0627\u0645\u0644 \u062a\u0645\u060c \u062d\u0627\u0644\u062a \u0631\u0648\u0634\u0646/\u062a\u06cc\u0631\u0647 \u0648 \u0631\u0646\u06af \u062a\u0623\u06a9\u06cc\u062f \u0627\u0633\u062a. \u06a9\u062f \u062f\u0633\u062a\u06af\u0627\u0647 \u062f\u06cc\u06af\u0631 \u0631\u0627 \u0628\u0686\u0633\u0628\u0627\u0646 \u062a\u0627 \u0647\u0645\u0627\u0646 \u0638\u0627\u0647\u0631 \u0631\u0627 \u0628\u06af\u06cc\u0631\u06cc.',
      saveFile: '\u0630\u062e\u06cc\u0631\u0647 \u062f\u0631 \u0641\u0627\u06cc\u0644',
      loadFile: '\u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc \u0627\u0632 \u0641\u0627\u06cc\u0644',
      stFileSaved: '\u0641\u0627\u06cc\u0644 \u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0630\u062e\u06cc\u0631\u0647 \u0634\u062f.',
      spThumbs: '\u062d\u0627\u0641\u0638\u0647\u0654 \u062a\u0635\u0627\u0648\u06cc\u0631 \u0628\u0646\u062f\u0627\u0646\u06af\u0634\u062a\u06cc',
      spMeta: '\u062d\u0627\u0641\u0638\u0647\u0654 \u0627\u0637\u0644\u0627\u0639\u0627\u062a \u0648\u06cc\u062f\u06cc\u0648',
      spResume: '\u0646\u0642\u0637\u0647\u0654 \u0627\u062f\u0627\u0645\u0647\u0654 \u067e\u062e\u0634',
      spClear: '\u067e\u0627\u06a9 \u06a9\u0646',
      spClearConfirm: '\u0628\u0631\u0627\u06cc \u067e\u0627\u06a9\u200c\u06a9\u0631\u062f\u0646 \u062f\u0648\u0628\u0627\u0631\u0647 \u0644\u0645\u0633 \u06a9\u0646',
      spCleared: '\u067e\u0627\u06a9 \u0634\u062f.',
      spSaved: '\u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647: {n} (\u0646\u06af\u0647 \u062f\u0627\u0634\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f)',
      resetLayout: '\u0628\u0627\u0632\u0646\u0634\u0627\u0646\u06cc \u0686\u06cc\u062f\u0645\u0627\u0646 \u0645\u0646\u0648',
      resetLayoutConfirm: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0632\u0646\u0634\u0627\u0646\u06cc \u062f\u0648\u0628\u0627\u0631\u0647 \u0644\u0645\u0633 \u06a9\u0646',
      layoutReset: '\u0686\u06cc\u062f\u0645\u0627\u0646 \u0645\u0646\u0648 \u0628\u0627\u0632\u0646\u0634\u0627\u0646\u06cc \u0634\u062f.',
      whatsNew: '\u062a\u0627\u0632\u0647\u200c\u0647\u0627\u06cc \u06f3\u066b\u06f8',
      wn1: '\u06a9\u0627\u062f\u0631\u0647\u0627\u06cc \u0645\u0646\u0648 \u0628\u0647 \u06cc\u0627\u062f \u0645\u06cc\u200c\u0622\u0648\u0631\u0646\u062f \u06a9\u0647 \u0628\u0627\u0632 \u0628\u0648\u062f\u0646\u062f \u06cc\u0627 \u0628\u0633\u062a\u0647.',
      wn2: '\u0645\u06cc\u0627\u0646\u0628\u0631\u0647\u0627\u06cc \u0635\u0641\u062d\u0647\u200c\u06a9\u0644\u06cc\u062f \u0642\u0627\u0628\u0644 \u062a\u063a\u06cc\u06cc\u0631 \u0648 \u062e\u0627\u0645\u0648\u0634\u200c\u06a9\u0631\u062f\u0646 \u062a\u06a9\u200c\u0628\u0647\u200c\u062a\u06a9\u200c\u0627\u0646\u062f \u0648 \u062a\u062f\u0627\u062e\u0644\u200c\u0647\u0627 \u06af\u0631\u0641\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f.',
      wn3: '\u0644\u0648\u06af\u0648 \u0648 \u0622\u06cc\u06a9\u0648\u0646\u200c\u0647\u0627\u06cc \u062a\u0627\u0632\u0647 \u0628\u0647\u200c\u062c\u0627\u06cc \u0627\u06cc\u0645\u0648\u062c\u06cc.',
      wn4: '\u0646\u0645\u0627\u06cc \u06a9\u0644\u06cc \u062a\u0627\u0632\u0647 \u0628\u0627 \u062f\u0627\u062f\u0647\u200c\u0627\u06cc \u06a9\u0647 \u0635\u0631\u0641\u0647\u200c\u062c\u0648\u06cc\u06cc \u0645\u06cc\u200c\u0634\u0648\u062f \u0648 \u0648\u06cc\u062f\u06cc\u0648\u0647\u0627\u06cc \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc\u200c\u0634\u062f\u0647.',
      wn5: '\u0641\u0631\u06cc\u0645\u200c\u0647\u0627 \u0628\u0647 \u062a\u0628 \u0635\u0641\u062d\u0647 \u0631\u0641\u062a\u0646\u062f\u060c \u067e\u06cc\u0634\u200c\u062a\u0646\u0638\u06cc\u0645\u200c\u0647\u0627\u06cc \u0648\u06cc\u062f\u06cc\u0648\u060c \u0648 \u067e\u0634\u062a\u06cc\u0628\u0627\u0646\u200c\u06af\u06cc\u0631\u06cc \u0628\u0627 \u0641\u0627\u06cc\u0644 \u062f\u0631 \u0627\u0628\u062a\u062f\u0627\u06cc \u062a\u0628 \u062f\u0627\u062f\u0647.',
      wn6: '\u0633\u0631\u06cc\u0639\u200c\u062a\u0631 \u0631\u0648\u06cc \u0635\u0641\u062d\u0647\u200c\u0647\u0627\u06cc\u06cc \u06a9\u0647 \u0648\u06cc\u062f\u06cc\u0648\u06cc \u0632\u06cc\u0627\u062f \u0627\u0636\u0627\u0641\u0647 \u0645\u06cc\u200c\u06a9\u0646\u0646\u062f\u061b \u0645\u0646\u0648 \u0641\u0642\u0637 \u0647\u0646\u06af\u0627\u0645 \u0628\u0627\u0632\u0634\u062f\u0646 \u0633\u0627\u062e\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f.',
      wn7: '\u0633\u0647 \u062a\u0645 \u062a\u0627\u0632\u0647: \u0646\u0642\u0634\u0647\u0654 \u0641\u0646\u06cc\u060c \u06a9\u0627\u063a\u0630 \u0648 \u0645\u0631\u06a9\u0628 \u0648 \u0634\u06a9\u0648\u0641\u0647\u0654 \u06af\u06cc\u0644\u0627\u0633 (\u0647\u0631 \u06a9\u062f\u0627\u0645 \u0628\u0627 \u0646\u0633\u062e\u0647\u0654 \u062a\u06cc\u0631\u0647 \u0648 \u0631\u0648\u0634\u0646).',
      wn8: '\u062f\u0631\u06cc\u0627\u0641\u062a \u062e\u0648\u062f\u06a9\u0627\u0631 \u0633\u0627\u06cc\u0632\u060c \u0645\u062f\u062a \u0648 \u062a\u0627\u0645\u0628\u0646\u06cc\u0644 \u062d\u0627\u0644\u0627 \u06cc\u06a9\u06cc\u200c\u06cc\u06a9\u06cc \u0627\u0632 \u0648\u06cc\u062f\u06cc\u0648\u06cc \u0627\u0648\u0644 \u0635\u0641\u062d\u0647 \u062a\u0627 \u0622\u062e\u0631 \u0627\u0646\u062c\u0627\u0645 \u0645\u06cc\u200c\u0634\u0648\u062f\u061b \u0628\u062f\u0648\u0646 \u0646\u06cc\u0627\u0632 \u0628\u0647 \u0627\u0633\u06a9\u0631\u0648\u0644. \u0646\u0633\u062e\u0647\u0654 \u067e\u0634\u062a\u06cc\u0628\u0627\u0646 \u0647\u0645 \u062d\u0627\u0644\u0627 \u0644\u06cc\u0633\u062a \u0630\u062e\u06cc\u0631\u0647\u200c\u0634\u062f\u0647\u200c\u0647\u0627 \u0631\u0627 \u062f\u0627\u0631\u062f.',
      recentErrors: '\u0622\u062e\u0631\u06cc\u0646 \u062e\u0637\u0627\u0647\u0627',
      noErrors: '\u062e\u0637\u0627\u06cc\u06cc \u062b\u0628\u062a \u0646\u0634\u062f\u0647 \u0627\u0633\u062a.',
      scNotSet: '\u062a\u0639\u06cc\u06cc\u0646 \u0646\u0634\u062f\u0647',
      scPress: '\u06a9\u0644\u06cc\u062f\u0647\u0627 \u0631\u0627 \u0628\u0632\u0646',
      scPressing: '\u0647\u0645\u06cc\u0646 \u062d\u0627\u0644\u0627 \u06a9\u0644\u06cc\u062f\u0647\u0627 \u0631\u0627 \u0628\u0632\u0646 (Esc = \u0644\u063a\u0648)...',
      scBadKey: '\u0627\u06cc\u0646 \u06a9\u0644\u06cc\u062f \u0642\u0627\u0628\u0644 \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0646\u06cc\u0633\u062a.',
      scNeedMod: '\u0645\u06cc\u0627\u0646\u0628\u0631 \u0628\u0627\u06cc\u062f Alt \u06cc\u0627 Ctrl \u06cc\u0627 Meta \u062f\u0627\u0634\u062a\u0647 \u0628\u0627\u0634\u062f (Shift \u0628\u0647\u200c\u062a\u0646\u0647\u0627\u06cc\u06cc \u06a9\u0627\u0641\u06cc \u0646\u06cc\u0633\u062a).',
      scApply: '\u0627\u0639\u0645\u0627\u0644',
      scClear: '\u067e\u0627\u06a9 \u06a9\u0631\u062f\u0646',
      scResetOne: '\u0628\u0627\u0632\u06af\u0634\u062a \u0628\u0647 \u067e\u06cc\u0634\u200c\u0641\u0631\u0636',
      scNew: '\u0645\u06cc\u0627\u0646\u0628\u0631 \u062a\u0627\u0632\u0647',
      scKey: '\u06a9\u0644\u06cc\u062f',
      scClash: '{k} \u0642\u0628\u0644\u0627\u064b \u0628\u0631\u0627\u06cc \u00ab{a}\u00bb \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0634\u062f\u0647. \u0686\u0647 \u06a9\u0646\u0645\u061f',
      scSwap: '\u062c\u0627\u0628\u0647\u200c\u062c\u0627\u06cc\u06cc: \u00ab{a}\u00bb \u0645\u06cc\u0627\u0646\u0628\u0631 \u0642\u0628\u0644\u06cc \u0631\u0627 \u0645\u06cc\u200c\u06af\u06cc\u0631\u062f',
      scReplace: '\u062c\u0627\u06cc\u06af\u0632\u06cc\u0646\u06cc: \u00ab{a}\u00bb \u0645\u06cc\u0627\u0646\u0628\u0631\u0634 \u0631\u0627 \u0627\u0632 \u062f\u0633\u062a \u0645\u06cc\u200c\u062f\u0647\u062f',
      scCancel: '\u0627\u0646\u0635\u0631\u0627\u0641',
      scClashNow: '\u0628\u0627 \u00ab{a}\u00bb \u062a\u062f\u0627\u062e\u0644 \u062f\u0627\u0631\u062f: \u062a\u0627 \u06cc\u06a9\u06cc \u0627\u0632 \u0622\u0646\u200c\u0647\u0627 \u0639\u0648\u0636 \u0646\u0634\u0648\u062f \u0627\u06cc\u0646 \u06cc\u06a9\u06cc \u0627\u062c\u0631\u0627 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f.',
      scReservedWarn: '\u0630\u062e\u06cc\u0631\u0647 \u0634\u062f. \u0645\u0645\u06a9\u0646 \u0627\u0633\u062a \u0645\u0631\u0648\u0631\u06af\u0631 \u062e\u0648\u062f\u0634 \u0627\u0632 \u0627\u06cc\u0646 \u062a\u0631\u06a9\u06cc\u0628 \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u06a9\u0646\u062f.',
      scAltGrWarn: '\u0630\u062e\u06cc\u0631\u0647 \u0634\u062f. Ctrl+Alt \u0631\u0648\u06cc \u0628\u0639\u0636\u06cc \u0686\u06cc\u062f\u0645\u0627\u0646\u200c\u0647\u0627 \u0647\u0645\u0627\u0646 AltGr \u0627\u0633\u062a.',
      scPrefix: '\u0645\u06cc\u0627\u0646\u0628\u0631\u0647\u0627\u06cc \u067e\u06cc\u0634\u200c\u0641\u0631\u0636 \u0634\u0631\u0648\u0639 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f \u0628\u0627',
      scNoteAltShift: '\u062f\u0631 \u0648\u06cc\u0646\u062f\u0648\u0632 Alt+Shift \u0632\u0628\u0627\u0646 \u0635\u0641\u062d\u0647\u200c\u06a9\u0644\u06cc\u062f \u0631\u0627 \u0647\u0645 \u0639\u0648\u0636 \u0645\u06cc\u200c\u06a9\u0646\u062f\u061b \u0627\u06af\u0631 \u0645\u0632\u0627\u062d\u0645 \u0634\u062f \u0634\u0631\u0648\u0639 \u062f\u06cc\u06af\u0631\u06cc \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646.',
      scNoteCtrlAlt: 'Ctrl+Alt \u0631\u0648\u06cc \u0628\u0639\u0636\u06cc \u0686\u06cc\u062f\u0645\u0627\u0646\u200c\u0647\u0627 \u0647\u0645\u0627\u0646 AltGr \u0627\u0633\u062a (\u0686\u0646\u06cc\u0646 \u0641\u0634\u0627\u0631\u0647\u0627\u06cc\u06cc \u0646\u0627\u062f\u06cc\u062f\u0647 \u06af\u0631\u0641\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f).',
      scNoteCtrlShift: '\u0645\u0631\u0648\u0631\u06af\u0631 \u0686\u0646\u062f \u062a\u0631\u06a9\u06cc\u0628 Ctrl+Shift \u0631\u0627 \u0628\u0631\u0627\u06cc \u062e\u0648\u062f\u0634 \u0646\u06af\u0647 \u0645\u06cc\u200c\u062f\u0627\u0631\u062f (\u067e\u0646\u062c\u0631\u0647\u0654 \u062e\u0635\u0648\u0635\u06cc\u060c \u0628\u0627\u0632\u06a9\u0631\u062f\u0646 \u062a\u0628 \u0628\u0633\u062a\u0647\u200c\u0634\u062f\u0647 \u0648...).',
      scRestore: '\u0628\u0627\u0632\u06af\u0634\u062a \u0647\u0645\u0647 \u0628\u0647 \u067e\u06cc\u0634\u200c\u0641\u0631\u0636',
      scRestoreConfirm: '\u0628\u0631\u0627\u06cc \u0628\u0627\u0632\u06af\u0631\u062f\u0627\u0646\u06cc \u062f\u0648\u0628\u0627\u0631\u0647 \u0644\u0645\u0633 \u06a9\u0646',
      scRestored: '\u0645\u06cc\u0627\u0646\u0628\u0631\u0647\u0627 \u0628\u0627\u0632\u06af\u0631\u062f\u0627\u0646\u062f\u0647 \u0634\u062f.',
      scCopyList: '\u06a9\u067e\u06cc \u0641\u0647\u0631\u0633\u062a',
      scCopied: '\u06a9\u067e\u06cc \u0634\u062f.',
      scOff: '\u062e\u0627\u0645\u0648\u0634',
      scHelp: '\u0646\u0645\u0627\u06cc\u0634 \u0647\u0645\u06cc\u0646 \u0641\u0647\u0631\u0633\u062a \u0645\u06cc\u0627\u0646\u0628\u0631\u0647\u0627',
      scTabHome: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u062a\u0628 \u0646\u0645\u0627\u06cc \u06a9\u0644\u06cc',
      scTabVideo: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u062a\u0628 \u0648\u06cc\u062f\u06cc\u0648',
      scTabPage: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u062a\u0628 \u0635\u0641\u062d\u0647',
      scTabLook: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u062a\u0628 \u0638\u0627\u0647\u0631',
      scTabTheme: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u062a\u0628 \u062a\u0645',
      scTabData: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u062a\u0628 \u062f\u0627\u062f\u0647',
      scToggleMode: '\u062a\u0639\u0648\u06cc\u0636 \u0631\u0648\u0634\u0646 / \u062a\u06cc\u0631\u0647',
      scNextSkin: '\u062a\u0645 \u0628\u0639\u062f\u06cc',
      scNowDark: '\u062a\u06cc\u0631\u0647',
      scNowLight: '\u0631\u0648\u0634\u0646',
      showFabStats: '\u0646\u0634\u0627\u0646 \u0639\u062f\u062f\u06cc \u062f\u06a9\u0645\u0647'
    }
  };

  function t(key, vars) {
    let s = (T[settings.lang] && T[settings.lang][key]) || T.en[key] || key;
    if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  }

  /* ======================================================================
   * 3. State
   * ==================================================================== */

  const state = {
    initialized: false,
    emergency: false,
    observer: null,
    cleanedEntries: 0,
    popupsBlocked: 0,
    mediaEntries: new Set(),
    pendingVisualRoots: new Set(),
    pendingCardParents: new Set(),
    repeatedCards: new Set(),
    visualTimer: 0,
    cleanupTimer: 0,
    uiTimer: 0,
    lastGesture: 0,
    lastPageGesture: 0,   // v3.6.1: last tap / key on the PAGE (taps on our own panel do not count)
    status: { key: 'stReady', vars: null },
    activeTab: 'home',
    savedView: false,        // v3.6.4: the Download tab shows the saved-videos list instead of this page's list
    open: false,
    ui: null,
    videoIndex: 0,
    renumberTimer: 0,
    // v3.5.4: size/duration probe
    probeApplied: '',
    probeObserver: null,
    probeQueue: [],
    probeActive: 0,
    probeCount: 0,
    probeBytes: 0,
    probeControllers: new Set(),
    thumbBytes: 0,        // v3.8.4: bytes read by the Auto thumbnail lookup
    thumbRequests: 0
  };

  const settings = loadSettings();

  const videoStates = new WeakMap();
  const frameStates = new WeakMap();
  const imageStates = new WeakMap();
  const scheduledVideos = new WeakSet();
  const unsafeVideos = new WeakSet();
  const pendingRemovedRoots = new Set();
  const probeSession = new Map();       // videoKey -> { size, duration } | null (failed); lives until page reload

  // Native references captured before any patching (used by our own code paths).
  const NATIVE = {
    load: HTMLMediaElement.prototype.load,
    play: HTMLMediaElement.prototype.play,
    fetch: typeof window.fetch === 'function' ? window.fetch.bind(window) : null,
    setAttribute: Element.prototype.setAttribute
  };

  /**
   * v3.6.1: Tampermonkey helpers for the second upload host (up.shahvani.com). The script still runs in the page
   * context (@sandbox raw), so everything else is unchanged. Both are OPTIONAL: when the manager does not provide
   * them (other managers, grants refused) every path below falls back to something that needs no grant.
   */
  /**
   * v3.8.6: the manager ignores CORS (@connect *), and video / poster addresses come from the page. A request to a private,
   * loopback or link-local address is therefore refused (a literal host name or IP only: DNS names that resolve to a private
   * address cannot be seen from here). The page's own host is always allowed.
   */
  function isPrivateTarget(raw) {
    let u;
    try { u = new URL(raw, document.baseURI); } catch (_) { return true; }
    if (!/^https?:$/.test(u.protocol)) return true;
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
    if (host === location.hostname.toLowerCase()) return false;
    if (host === 'localhost' || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)) return true;
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (v4) {
      const a = +v4[1], b = +v4[2];
      return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
    }
    if (host.indexOf(':') >= 0) {
      const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(host);
      if (mapped) return isPrivateTarget('http://' + mapped[1] + '/');
      const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);   // the URL parser writes ::ffff:a.b.c.d in this form
      if (hex) { const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16); return isPrivateTarget('http://' + (hi >> 8) + '.' + (hi & 255) + '.' + (lo >> 8) + '.' + (lo & 255) + '/'); }
      return host === '::' || host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
    }
    return false;
  }

  /**
   * Wraps a manager function: a refused address ends in the request's own onerror (same path as a network error).
   * v3.8.7: a redirect that ends on a private address is refused too (the answer is dropped and the request aborted).
   */
  function gmGuarded(fn) {
    if (!fn) return null;
    return d => {
      const fail = () => { try { if (d && typeof d.onerror === 'function') d.onerror({ error: 'blocked: private address' }); } catch (_) {} };
      if (d && isPrivateTarget(d.url)) {
        window.setTimeout(fail, 0);
        return { abort() {} };
      }
      let handle = null;
      let refused = false;
      const wrap = name => {
        const cb = d && d[name];
        if (typeof cb !== 'function') return cb;
        return r => {
          if (refused) return;
          if (r && r.finalUrl && isPrivateTarget(r.finalUrl)) {
            refused = true;
            try { if (handle && typeof handle.abort === 'function') handle.abort(); } catch (_) {}
            fail();
            return;
          }
          cb(r);
        };
      };
      const d2 = d ? Object.assign({}, d, { onload: wrap('onload'), onprogress: wrap('onprogress'), onreadystatechange: wrap('onreadystatechange') }) : d;
      handle = fn(d2);
      return handle;
    };
  }

  const GM_FN = {
    download: gmGuarded((() => {
      try {
        if (typeof GM_download === 'function') return GM_download;
        if (typeof GM !== 'undefined' && GM && typeof GM.download === 'function') return d => GM.download(d);
      } catch (_) {}
      return null;
    })()),
    request: gmGuarded((() => {
      try {
        if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
        if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') return d => GM.xmlHttpRequest(d);
      } catch (_) {}
      return null;
    })())
  };

  /** v3.6.2: what the manager offers + the last problems of every lookup / download (shown in Diagnostics). */
  function gmMode() {
    try { if (typeof GM_info !== 'undefined' && GM_info && GM_info.downloadMode) return String(GM_info.downloadMode); } catch (_) {}
    return '';
  }

  function gmHandler() {
    try { if (typeof GM_info !== 'undefined' && GM_info) return String(GM_info.scriptHandler || '') + ' ' + String(GM_info.version || ''); } catch (_) {}
    return '';
  }

  const diagLog = [];
  function diagNote(stage, url, err) {
    let host = '';
    try { host = new URL(url, location.href).host; } catch (_) {}
    const text = err && err.message ? err.message : String(err == null ? '' : err);
    diagLog.push({ t: new Date().toISOString().slice(11, 19), stage, host, err: text.slice(0, 160) });
    while (diagLog.length > 30) diagLog.shift();
  }

  /** The page's own media requests carry this Referer; hosts with hot-link protection need it for the manager's requests too.
   */
  function refererHeader(url) {
    // v3.8.3: only the origin of the page (never the full address with its query) goes to another host, as the browser's own
    // default referrer policy does; hosts with hot-link protection only look at the origin.
    return { Referer: location.origin + '/' };
  }

  function isCrossOrigin(url) {
    try { return new URL(url, document.baseURI).origin !== location.origin; } catch (_) { return false; }
  }

  function setStatus(key, vars, withToast) {
    state.status = { key, vars: vars || null };
    if (withToast) toast(t(key, vars));
    scheduleUIUpdate();
  }

  /* ======================================================================
   * 4. Page styles (neumorphic placeholders + v6 dynamic styles)
   * ==================================================================== */

  function buildPageCss() {
    return `
    html.shv-ultralite .shv-suspended-video,
    html.shv-ultralite .shv-suspended-frame { display: none !important; }

    html.shv-lite-effects *, html.shv-lite-effects *::before, html.shv-lite-effects *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
      scroll-behavior: auto !important;
    }

    html.shv-flat *, html.shv-flat *::before, html.shv-flat *::after {
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }

    @supports (content-visibility: auto) {
      html.shv-ultra-mode .shv-repeated-card {
        content-visibility: auto !important;
        contain-intrinsic-size: auto 380px !important;
      }
    }

    /* ===== Inverted Neumorphic Video Placeholder (v3.4.0) ===== */
    /* Base: flat, no shadows. Hover/Touch: raised neumorphic */
    .shv-media-placeholder {
      all: initial !important;
      box-sizing: border-box !important;
      position: relative !important;
      display: flex !important;
      flex-direction: column !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 12px !important;
      width: 100% !important;
      max-width: 100% !important;
      min-height: ${PLACEHOLDER_MIN_HEIGHT}px !important;
      overflow: hidden !important;
      padding: 16px !important;
      border-radius: 16px !important;
      text-align: center !important;
      font: 14px/1.5 system-ui, sans-serif !important;
      direction: rtl !important;
      white-space: normal !important;
      cursor: pointer !important;
      user-select: none !important;
      z-index: 2 !important;
      /* Flat base - no shadows, just subtle border */
      background: var(--shv-surface) !important;
      color: var(--shv-text) !important;
      border: 1px solid var(--shv-border) !important;
      box-shadow: none !important;
      transition: box-shadow 0.2s ease, transform 0.15s ease, border-color 0.2s ease !important;
    }

    .shv-media-placeholder:hover {
      /* Raised on hover - inverted neumorphic */
      box-shadow:
        6px 6px 12px var(--shv-shadow-dark),
        -6px -6px 12px var(--shv-shadow-light) !important;
      transform: translateY(-2px) !important;
      border-color: var(--shv-accent) !important;
    }

    .shv-media-placeholder:active {
      /* Pressed in */
      box-shadow:
        inset 4px 4px 8px var(--shv-shadow-dark),
        inset -4px -4px 8px var(--shv-shadow-light) !important;
      transform: translateY(0) !important;
    }

    .shv-media-placeholder:focus-visible {
      outline: 3px solid var(--shv-accent) !important;
      outline-offset: 3px !important;
    }

    /* v3.6.1: fixed lock-card size. On a screen narrower than ${CARD_W}px the card shrinks with the SAME ratio. */
    .shv-video-placeholder {
      width: min(100%, ${CARD_W}px) !important;
      max-width: 100% !important;
      height: auto !important;
      min-height: 0 !important;
      aspect-ratio: ${CARD_W} / ${CARD_H} !important;
      margin-inline: auto !important;
    }
    .shv-audio-placeholder { aspect-ratio: auto !important; min-height: 64px !important; flex-direction: row !important; padding: 10px 14px !important; }

    /* v3.8.4: a lock card that shows a thumbnail: dark veil + light text so the play icon and the label stay readable */
    .shv-media-placeholder.shv-has-thumb::before {
      content: "" !important; position: absolute !important; inset: 0 !important; z-index: 1 !important;
      background: linear-gradient(180deg, rgba(0,0,0,.18), rgba(0,0,0,.55)) !important; pointer-events: none !important;
    }
    .shv-media-placeholder.shv-has-thumb .shv-placeholder-icon { color: #fff !important; text-shadow: 0 2px 10px rgba(0,0,0,.65) !important; }
    .shv-media-placeholder.shv-has-thumb .shv-placeholder-label { color: #fff !important; text-shadow: 0 1px 6px rgba(0,0,0,.75) !important; }

    .shv-media-placeholder .shv-placeholder-icon {
      position: relative !important; z-index: 3 !important;
      color: var(--shv-accent) !important;
      font: 36px/1 system-ui, sans-serif !important;
      /* Animated play button */
      animation: shv-play-pulse 2s ease-in-out infinite !important;
    }

    @keyframes shv-play-pulse {
      0%, 100% { transform: scale(1); opacity: 0.9; }
      50% { transform: scale(1.1); opacity: 1; }
    }

    .shv-media-placeholder .shv-placeholder-label {
      position: relative !important; z-index: 3 !important;
      color: var(--shv-text) !important;
      font: 13px/1.55 system-ui, sans-serif !important;
      max-width: 90% !important;
    }

    /* Video index badge - top-left */
    .shv-video-index {
      position: absolute !important;
      top: 10px !important;
      left: 10px !important;
      z-index: 4 !important;
      min-width: 28px !important;
      height: 28px !important;
      padding: 0 8px !important;
      border-radius: 14px !important;
      background: var(--shv-accent) !important;
      color: var(--shv-surface) !important;
      font: 600 13px/28px system-ui, sans-serif !important;
      text-align: center !important;
      box-shadow: 2px 2px 4px var(--shv-shadow-dark) !important;
    }

    /* Video info badge - bottom-right (duration) */
    .shv-video-info {
      position: absolute !important;
      bottom: 10px !important;
      right: 10px !important;
      z-index: 4 !important;
      padding: 4px 10px !important;
      border-radius: 12px !important;
      background: rgba(0, 0, 0, 0.5) !important;
      color: #fff !important;
      font: 500 11px/1.4 system-ui, sans-serif !important;
      white-space: nowrap !important;
      backdrop-filter: blur(4px) !important;
      -webkit-backdrop-filter: blur(4px) !important;
    }

    /* Video size badge - bottom-left */
    .shv-video-size {
      position: absolute !important;
      bottom: 10px !important;
      left: 10px !important;
      z-index: 4 !important;
      padding: 4px 10px !important;
      border-radius: 12px !important;
      background: rgba(0, 0, 0, 0.5) !important;
      color: #fff !important;
      font: 500 11px/1.4 system-ui, sans-serif !important;
      white-space: nowrap !important;
      backdrop-filter: blur(4px) !important;
      -webkit-backdrop-filter: blur(4px) !important;
    }

    .shv-media-placeholder .shv-poster {
      position: absolute !important; inset: 0 !important; z-index: 1 !important;
      width: 100% !important; height: 100% !important;
      object-fit: cover !important; opacity: 0.35 !important;
      pointer-events: none !important; border-radius: 16px !important;
    }

    /* Gradient overlay on poster for depth */
    .shv-media-placeholder::before {
      content: '' !important;
      position: absolute !important; inset: 0 !important; z-index: 2 !important;
      border-radius: 16px !important;
      background: linear-gradient(135deg, var(--shv-surface) 0%, transparent 50%, var(--shv-surface) 100%) !important;
      opacity: 0.6 !important;
      pointer-events: none !important;
    }

    /* v3.4.0: Inverted Neumorphic - flat base, raised on hover/touch */
    .shv-media-placeholder.shv-inverted-neumorphic {
      box-shadow: none !important;
      border: 1px solid var(--shv-border) !important;
    }

    .shv-media-placeholder.shv-inverted-neumorphic:hover {
      box-shadow:
        6px 6px 12px var(--shv-shadow-dark),
        -6px -6px 12px var(--shv-shadow-light) !important;
      transform: translateY(-2px) !important;
      border-color: var(--shv-accent) !important;
    }

    .shv-media-placeholder.shv-inverted-neumorphic:active {
      box-shadow:
        inset 4px 4px 8px var(--shv-shadow-dark),
        inset -4px -4px 8px var(--shv-shadow-light) !important;
      transform: translateY(0) !important;
    }

    /* v3.5.5: classic raised neumorphic look when "Inverted neumorphic" is off */
    .shv-media-placeholder:not(.shv-inverted-neumorphic) {
      box-shadow:
        6px 6px 12px var(--shv-shadow-dark),
        -6px -6px 12px var(--shv-shadow-light) !important;
      border-color: transparent !important;
    }

    .shv-media-placeholder:not(.shv-inverted-neumorphic):hover {
      box-shadow:
        8px 8px 16px var(--shv-shadow-dark),
        -8px -8px 16px var(--shv-shadow-light) !important;
      transform: translateY(-1px) !important;
      border-color: var(--shv-accent) !important;
    }

    .shv-media-placeholder:not(.shv-inverted-neumorphic):active {
      box-shadow:
        inset 4px 4px 8px var(--shv-shadow-dark),
        inset -4px -4px 8px var(--shv-shadow-light) !important;
      transform: translateY(0) !important;
    }
    `;
  }

  function addStyle() {
    if (!document.documentElement || document.getElementById('shv-ultralite-style')) return;
    const style = document.createElement('style');
    style.id = 'shv-ultralite-style';
    style.textContent = buildPageCss();
    document.documentElement.appendChild(style);
  }

  function updateDynamicStyle() {
    if (!document.documentElement) return;
    let style = document.getElementById('shv-ultralite-dyn');
    if (!style) {
      style = document.createElement('style');
      style.id = 'shv-ultralite-dyn';
      document.documentElement.appendChild(style);
    }
    style.textContent = ':root{--shv-accent:' + effectiveAccent() + '}';
  }

  /* ======================================================================
   * 5. Helpers
   * ==================================================================== */

  function setOrRemoveAttribute(el, name, value) {
    if (value === null || value === undefined) el.removeAttribute(name);
    else el.setAttribute(name, value);
  }

  function getURL(raw) {
    try { return new URL(raw, document.baseURI); } catch (_) { return null; }
  }

  /**
   * Check if a URL string is usable (not empty, not about:blank, not javascript:).
   * @param {string} raw - Raw URL string
   * @returns {boolean} True if URL is usable
   */
  function isUsableURL(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return false;
    const value = raw.trim();
    return !/^about:blank(?:#.*)?$/i.test(value) && !/^javascript:/i.test(value);
  }

  function isBlobURL(raw) {
    return typeof raw === 'string' && /^blob:/i.test(raw.trim());
  }

  function isSameSiteURL(raw) {
    if (!isUsableURL(raw)) return false;
    const url = getURL(raw);
    if (!url) return false;
    const host = url.hostname.toLowerCase();
    return host === SITE || host.endsWith('.' + SITE);
  }

  function isOnScreen(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 &&
      rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth;
  }

  function isFullyOffScreen(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    return rect.bottom <= 0 || rect.top >= window.innerHeight ||
      rect.right <= 0 || rect.left >= window.innerWidth;
  }

  /** Set preload=none only when needed: re-writing the same value still queues a mutation record. */
  function forceNoPreload(media) {
    if (media.getAttribute('preload') !== 'none') media.preload = 'none';
  }

  function safePause(media) {
    try { media.pause(); } catch (_) {}
  }

  const isAudioEl = el => el instanceof HTMLAudioElement;

  function isLockableMedia(el) {
    if (el instanceof HTMLVideoElement) return true;
    return isAudioEl(el) && settings.lockAudio && el.hasAttribute('controls');
  }

  const lockEnabledFor = el => (isAudioEl(el) ? settings.lockAudio : settings.lockVideo);

  /* ======================================================================
   * 6. Images and repeated cards
   * ==================================================================== */

  function clearRepeatedCards(root) {
    if (root && root.querySelectorAll) {
      if (root instanceof Element && root.classList.contains('shv-repeated-card')) {
        root.classList.remove('shv-repeated-card');
        state.repeatedCards.delete(root);
      }
      root.querySelectorAll('.shv-repeated-card').forEach(el => {
        el.classList.remove('shv-repeated-card');
        state.repeatedCards.delete(el);
      });
      return;
    }

    for (const el of state.repeatedCards) {
      if (el && el.isConnected) el.classList.remove('shv-repeated-card');
    }
    state.repeatedCards.clear();
  }

  function optimizeImage(img) {
    if (!(img instanceof HTMLImageElement) || !settings.enabled) return;
    if (!settings.lazyImages && !settings.asyncDecode) return;

    if (!imageStates.has(img)) {
      imageStates.set(img, {
        loading: img.getAttribute('loading'),
        fetchpriority: img.getAttribute('fetchpriority'),
        decoding: img.getAttribute('decoding')
      });
    }

    if (settings.asyncDecode && !img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');

    if (!settings.lazyImages || isOnScreen(img)) return;

    img.setAttribute('loading', 'lazy');
    try { img.setAttribute('fetchpriority', 'low'); } catch (_) {}
  }

  function restoreImage(img) {
    const original = imageStates.get(img);
    if (!original) return;
    setOrRemoveAttribute(img, 'loading', original.loading);
    setOrRemoveAttribute(img, 'fetchpriority', original.fetchpriority);
    setOrRemoveAttribute(img, 'decoding', original.decoding);
    imageStates.delete(img);
  }

  function optimizeAllImages() {
    if (!document.images) return;
    for (const img of document.images) optimizeImage(img);
  }

  function restoreAllImages() {
    if (!document.images) return;
    for (const img of document.images) restoreImage(img);
  }

  function cardSignature(el) {
    const classes = typeof el.className === 'string'
      ? el.className.trim().split(/\s+/).filter(Boolean).sort().slice(0, 5).join('.')
      : '';
    return el.tagName + '|' + classes;
  }

  function optimizeRepeatedCards(root) {
    if (!settings.enabled || !settings.smartCards || !root || !root.querySelectorAll) return;

    const selectors = 'main, section, article, ul, ol, [role="list"], [role="feed"]';
    const candidates = [];
    if (root instanceof Element && root.matches(selectors)) candidates.push(root);
    for (const node of root.querySelectorAll(selectors)) candidates.push(node);

    for (const parent of candidates) {
      if (!parent.isConnected || parent.children.length < 10) continue;

      const counts = new Map();
      for (const child of parent.children) {
        const key = cardSignature(child);
        counts.set(key, (counts.get(key) || 0) + 1);
      }

      let bestKey = '';
      let bestCount = 0;
      for (const [key, count] of counts) {
        if (count > bestCount) { bestKey = key; bestCount = count; }
      }

      if (!bestKey || bestCount < 7 || bestCount / parent.children.length < 0.72) continue;

      for (const child of parent.children) {
        if (cardSignature(child) === bestKey && !child.matches('nav, header, footer, form, button, input, video, iframe')) {
          child.classList.add('shv-repeated-card');
          state.repeatedCards.add(child);
        }
      }
    }
  }

  /* ======================================================================
   * 7. Placeholders
   * ==================================================================== */

  function placeholderText(entry) {
    if (state.emergency) return t('phEmergency');
    if (entry.kind === 'video') {
      if (entry.released) return t('phReleased');
      return entry.audio ? t('phAudio') : t('phVideo');
    }
    return entry.title ? t('phFrameTitle', { t: entry.title.slice(0, 60) }) : t('phFrame');
  }

  function applyPlaceholderLook(entry, button) {
    if (!button) return;
    const label = button.querySelector('.shv-placeholder-label');
    if (label) label.textContent = placeholderText(entry);
    button.style.setProperty('direction', settings.lang === 'fa' ? 'rtl' : 'ltr', 'important');
  }

  function refreshPlaceholder(entry) {
    if (entry && entry.placeholder && entry.placeholder.isConnected) {
      applyPlaceholderLook(entry, entry.placeholder);
      // v3.4.1: Also refresh video info badge visibility
      if (entry.kind === 'video' && !entry.audio) refreshVideoInfoBadge(entry);
    }
  }

  function refreshAllPlaceholders() {
    for (const entry of state.mediaEntries) refreshPlaceholder(entry);
  }

  function makePlaceholder(entry) {
    const button = document.createElement('button');
    button.type = 'button';
    const kindClass = entry.kind === 'video' ? (entry.audio ? 'audio' : 'video') : 'frame';
    button.className = 'shv-media-placeholder shv-' + kindClass + '-placeholder';
    button.setAttribute('data-shv-placeholder', entry.kind);

    // v3.4.0: Inverted neumorphic - flat base, raised on hover
    if (settings.invertedNeumorphic) {
      button.classList.add('shv-inverted-neumorphic');
    }

    if (!entry.audio && entry.kind !== 'video') {   // v3.6.1: video cards get their size from the stylesheet only
      const ratio = Number.isFinite(entry.aspectRatio) ? entry.aspectRatio : ASPECT_RATIO_DEFAULT;
      // v3.5.5: must be !important - the stylesheet rules above are !important too and would beat a plain inline value.
      button.style.setProperty('aspect-ratio', String(ratio), 'important');
      button.style.setProperty('min-height', Math.max(PLACEHOLDER_MIN_HEIGHT, Math.min(PLACEHOLDER_MAX_HEIGHT, entry.height || PLACEHOLDER_MIN_HEIGHT)) + 'px', 'important');
    }

    // Video index badge (top-left) - v3.4.0
    if (settings.showVideoIndex && entry.kind === 'video' && !entry.audio && entry.videoIndex) {
      const indexBadge = document.createElement('span');
      indexBadge.className = 'shv-video-index';
      indexBadge.textContent = entry.videoIndex;
      button.append(indexBadge);
    }

    const icon = document.createElement('span');
    icon.className = 'shv-placeholder-icon';
    icon.textContent = entry.kind === 'video' ? (entry.audio ? '\u266a' : '\u25b6') : '\u2197';

    const label = document.createElement('span');
    label.className = 'shv-placeholder-label';
    button.append(icon, label);

    // Size badge (bottom-left) - v3.4.2
    if (settings.showVideoInfo && entry.kind === 'video' && !entry.audio) {
      const sizeBadge = document.createElement('span');
      sizeBadge.className = 'shv-video-size';
      sizeBadge.textContent = '';
      sizeBadge.style.display = 'none';   // v3.5.4: no empty pill until there is something to show
      button.append(sizeBadge);
    }

    // Duration badge (bottom-right) - v3.4.2
    if (settings.showVideoInfo && entry.kind === 'video' && !entry.audio) {
      const infoBadge = document.createElement('span');
      infoBadge.className = 'shv-video-info';
      infoBadge.textContent = '';
      infoBadge.style.display = 'none';
      button.append(infoBadge);
    }

    if (entry.kind === 'video' && !entry.audio && settings.showPoster && entry.poster && isUsableURL(entry.poster)) {
      const poster = document.createElement('img');
      poster.className = 'shv-poster';
      poster.alt = '';
      poster.loading = 'lazy';
      poster.decoding = 'async';
      poster.addEventListener('load', () => storeThumb(thumbKey(entry), poster, poster.naturalWidth, poster.naturalHeight, 'poster', poster.currentSrc || poster.src));
      poster.src = entry.poster;
      button.prepend(poster);
    }

    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();

      if (state.emergency) {
        setStatus('stEmergencyBlocked', null, true);
        refreshPlaceholder(entry);
        return;
      }
      if (entry.loaded) return;

      if (entry.kind === 'video') activateVideo(entry, true);
      else activateFrame(entry);
    });

    applyPlaceholderLook(entry, button);
    return button;
  }

  function insertPlaceholder(entry) {
    if (!entry.element || !entry.element.parentNode) return;
    if (entry.placeholder && entry.placeholder.isConnected) return;
    entry.placeholder = makePlaceholder(entry);
    entry._thumbAsked = false; entry._thumbShown = ''; entry._thumbAuto = false;
    entry.element.parentNode.insertBefore(entry.placeholder, entry.element);
    if (entry.kind === 'video' && !entry.audio) {
      // v3.8.3: guarded - a failure while decorating the card must never stop the lock that follows
      try { updatePlaceholderInfo(entry); } catch (err) { diagNote('card', '', err); }   // v3.5.4: a re-created placeholder shows what the entry already knows
      probeObserve(entry);
    }
  }

  /* ======================================================================
   * 8. HTML video and audio (v3 engine from v6)
   * ==================================================================== */

  function getVideoSources(video) {
    return Array.from(video.querySelectorAll('source')).map(node => ({ node, src: node.getAttribute('src') }));
  }

  function hasBlobOrMediaStream(video, sources) {
    if (video.srcObject || isBlobURL(video.currentSrc) || isBlobURL(video.getAttribute('src'))) return true;
    return sources.some(item => isBlobURL(item.src));
  }

  function hasUsableVideoSource(video) {
    if (isUsableURL(video.getAttribute('src'))) return true;
    // v3.4.3: Check lazy-load attributes for detection (but don't preemptively set src)
    if (isUsableURL(video.getAttribute('data-src'))) return true;
    if (isUsableURL(video.getAttribute('data-lazy-src'))) return true;
    return Array.from(video.querySelectorAll('source')).some(source => isUsableURL(source.getAttribute('src')));
  }

  function videoGeometry(video) {
    const rect = video.getBoundingClientRect();
    let ratio = ASPECT_RATIO_DEFAULT;

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      ratio = video.videoWidth / video.videoHeight;
    } else {
      const width = Number(video.getAttribute('width'));
      const height = Number(video.getAttribute('height'));
      if (width > 0 && height > 0) ratio = width / height;
      // v3.5.5: an un-loaded <video> is 300x150 by default: that is not a real ratio, so it is ignored.
      else if (rect.width > 0 && rect.height > 0 && !(Math.round(rect.width) === 300 && Math.round(rect.height) === 150)) ratio = rect.width / rect.height;
    }

    if (!Number.isFinite(ratio) || ratio < ASPECT_RATIO_MIN || ratio > ASPECT_RATIO_MAX) ratio = ASPECT_RATIO_DEFAULT;

    return { aspectRatio: ratio, height: rect.height > 0 ? rect.height : PLACEHOLDER_MIN_HEIGHT, poster: video.getAttribute('poster') };
  }

  /**
   * Source info of a video: `directSrc` is what belongs on <video src>, `videoSrc` is the best URL
   * we know for cache / resume keys (falls back to the first <source>).
   */
  function readSourceInfo(video, sources) {
    let direct = video.getAttribute('src');
    if (!isUsableURL(direct)) direct = video.getAttribute('data-src');
    if (!isUsableURL(direct)) direct = video.getAttribute('data-lazy-src');
    direct = isUsableURL(direct) ? direct : null;
    const first = sources.map(item => item.src).find(isUsableURL) || null;
    return { directSrc: direct, videoSrc: direct || first };
  }

  /**
   * Commit video deferral: create the entry, insert the placeholder and fully detach the media
   * resource. Nothing is requested for a locked video: no preload=metadata, no HEAD. The only exception is
   * videoProbe === 'auto' (v3.5.4), where a card in view may get one or two tiny Range requests (see the
   * probe section). 'off' (default) requests nothing and does not read the cache; 'cache' only reads it.
   */
  /** v3.8.0: all the size / position reads of a burst of new videos happen first, then all the writes (no layout thrash). */
  const geomCache = new WeakMap();
  function prefetchGeometry(videos) {
    if (!settings.instantLock || videos.length < 2) return;
    for (const video of videos) {
      if (video.isConnected && !videoStates.has(video) && !geomCache.has(video)) {
        try { geomCache.set(video, videoGeometry(video)); } catch (_) {}
      }
    }
  }

  function commitVideoDefer(video) {
    if (!settings.enabled || !lockEnabledFor(video)) return;
    if (!video.isConnected || videoStates.has(video) || unsafeVideos.has(video)) return;

    const sources = getVideoSources(video);
    if (hasBlobOrMediaStream(video, sources)) {
      unsafeVideos.add(video);
      video.removeAttribute('autoplay');
      forceNoPreload(video);
      safePause(video);
      return;
    }

    if (!hasUsableVideoSource(video)) return;

    const info = readSourceInfo(video, sources);
    const entry = {
      kind: 'video',
      audio: isAudioEl(video),
      element: video,
      loaded: false,
      released: false,
      placeholder: null,
      videoSrc: info.videoSrc,
      directSrc: info.directSrc,
      sources,
      originalPreload: video.getAttribute('preload'),
      resumeTime: 0,
      pausedAt: 0,
      videoIndex: 0,
      videoDuration: 0,
      videoSize: 0,
      metadataLoaded: false,
      sizeRequested: false,
      cacheState: 0,        // 0 = not looked up, 1 = looking up, 2 = done
      probeState: '',       // '' | queued | running | done | failed
      probed: false,        // a probe (or cached probe) already ran for this video
      inView: false,
      holdUntil: 0,         // v3.6.1: after "Unlock & Load All" playback is held until the user touches the page
      unlockedAt: 0,
      ...(geomCache.get(video) || videoGeometry(video))
    };

    geomCache.delete(video);
    videoStates.set(video, entry);
    state.mediaEntries.add(entry);
    try { insertPlaceholder(entry); } catch (err) { diagNote('lock', '', err); }

    // Hide first, then cut the network: removing src alone does not abort a load that already began,
    // so detachVideoSources() also calls the native load() on the now source-less element.
    video.classList.add('shv-suspended-video');
    detachVideoSources(entry);
    scheduleRenumber();

    // v3.5.4: 'off' does nothing at all; 'cache' / 'auto' read the local cache first (no network).
    if (probeMode() !== 'off') startCacheLookup(entry);

    scheduleUIUpdate();
  }

  /**
   * Size / duration lookup of a video that has just been opened (tap or Unlock & Load All) - never of a locked
   * one - through the same chain as the Download rows (HEAD, then a tiny Range, then the browser's own demuxer),
   * so another origin (up.shahvani.com) gets its size too. The result is cached for the next visit.
   */
  function fetchVideoSize(entry) {
    if (probeMode() !== 'auto') return;   // v3.8.3: a request of ours only in 'auto' ('off' and 'cache' never use the network)
    if (entry.sizeRequested || (entry.videoSize > 0 && entry.videoDuration > 0)) return;
    const url = probeURL(entry);
    if (!url) return;
    entry.sizeRequested = true;
    const key = hashKey(videoKeyUrl(entry.videoSrc));
    const known = probeSession.get(key);
    if (known) { applyProbeResult(entry, known); return; }
    probeVideo(url).then(result => {
      if (!(result.size > 0 || result.duration > 0)) return;
      probeSession.set(key, result);
      applyProbeResult(entry, result);
    }, () => {});
  }

  /* ----------------------------------------------------------------------
   * Size & duration lookup (v3.5.4)
   *   off   - nothing is requested and the local cache is not even read (default: the "nothing" rule)
   *   cache - only what the local cache already knows is shown; no network
   *   auto  - a card in view that the cache does not know gets one or two tiny Range requests:
   *           1) bytes 0-16383: size from Content-Range + duration from the mvhd box (when moov is first)
   *           2) only if moov sits after mdat: ~8 KB exactly at the moov box (offset known from step 1)
   *           The video itself is never downloaded: the body stream is cancelled once the cap is read.
   * -------------------------------------------------------------------- */

  function probeMode() {
    return settings.enabled && settings.showVideoInfo ? settings.videoProbe : 'off';
  }

  function formatSize(bytes) {
    if (!(bytes > 0)) return '';
    const mb = bytes / 1048576;
    if (mb >= 1024) return (mb / 1024).toFixed(2) + ' GB';
    if (mb >= 1) return mb.toFixed(1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function formatDuration(sec) {
    if (!(sec > 0)) return '';
    const s = Math.floor(sec);
    const hr = Math.floor(s / 3600);
    const mi = Math.floor((s % 3600) / 60);
    const se = s % 60;
    const two = n => String(n).padStart(2, '0');
    return hr > 0 ? `${hr}:${two(mi)}:${two(se)}` : `${mi}:${two(se)}`;
  }

  // <probe-core>
  function fourcc(buf, at) {
    return String.fromCharCode(buf[at], buf[at + 1], buf[at + 2], buf[at + 3]);
  }

  /** Container by magic bytes (the URL extension is not trusted). */
  function sniffContainer(b) {
    if (b.length >= 12 && fourcc(b, 4) === 'ftyp') return 'mp4';
    if (b.length >= 4 && b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'ebml';
    if (b.length >= 8) {
      const t = fourcc(b, 4);
      if (t === 'moov' || t === 'mdat' || t === 'free' || t === 'wide' || t === 'skip') return 'mp4';
    }
    return '';
  }

  /** Seconds from the first mvhd box found in buf[start, end); 0 when unknown (e.g. fragmented MP4). */
  function mvhdDuration(buf, dv, start, end) {
    let pos = start;
    end = Math.min(end, buf.length);
    while (pos + 8 <= end) {
      const size = dv.getUint32(pos);
      if (fourcc(buf, pos + 4) === 'mvhd') {
        let scale = 0;
        let dur = 0;
        if (buf[pos + 8] === 1) {                       // version 1: 64-bit times
          if (pos + 40 > buf.length) return 0;
          scale = dv.getUint32(pos + 28);
          const hi = dv.getUint32(pos + 32);
          const lo = dv.getUint32(pos + 36);
          if (hi === 0xFFFFFFFF && lo === 0xFFFFFFFF) return 0;
          dur = hi * 4294967296 + lo;
        } else {                                        // version 0: 32-bit times
          if (pos + 28 > buf.length) return 0;
          scale = dv.getUint32(pos + 20);
          dur = dv.getUint32(pos + 24);
          if (dur === 0xFFFFFFFF) return 0;
        }
        const seconds = scale > 0 ? dur / scale : 0;
        return seconds > 0 && seconds < 1e6 ? seconds : 0;
      }
      if (size < 8) break;
      pos += size;
    }
    return 0;
  }

  /**
   * Walks the top-level MP4 boxes inside `buf` (which starts at file offset `base`).
   * Returns { duration } when moov is found, otherwise { next } = absolute offset of the first box
   * that starts after the buffer (where moov will be, when it sits behind a big mdat), or 0 on garbage.
   */
  function scanMp4(buf, base) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const len = buf.length;
    let pos = 0;
    while (pos + 8 <= len) {
      let size = dv.getUint32(pos);
      const type = fourcc(buf, pos + 4);
      let header = 8;
      if (size === 1) {                                 // 64-bit box size
        if (pos + 16 > len) break;
        size = dv.getUint32(pos + 8) * 4294967296 + dv.getUint32(pos + 12);
        header = 16;
      } else if (size === 0) {                          // "to end of file": only sane for the last box
        if (type !== 'moov') return { duration: 0, next: 0 };
        size = len - pos;
      }
      if (size < header) return { duration: 0, next: 0 };
      if (type === 'moov') return { duration: mvhdDuration(buf, dv, pos + header, Math.min(len, pos + size)), next: 0 };
      pos += size;
    }
    return { duration: 0, next: base + pos };
  }

  /** Minimal EBML (WebM / MKV) reader: Segment > Info > TimecodeScale + Duration. Seconds, 0 if absent. */
  function scanEbml(b) {
    let pos = 0;
    const end = b.length;
    const readId = () => {                              // keeps the length marker bits
      if (pos >= end) return -1;
      const first = b[pos];
      let n = 1;
      let mask = 0x80;
      while (n <= 4 && !(first & mask)) { n++; mask >>= 1; }
      if (n > 4 || pos + n > end) return -1;
      let id = 0;
      for (let i = 0; i < n; i++) id = id * 256 + b[pos + i];
      pos += n;
      return id;
    };
    const readSize = () => {                            // strips the marker; -1 = error, -2 = unknown size
      if (pos >= end) return -1;
      const first = b[pos];
      let n = 1;
      let mask = 0x80;
      while (n <= 8 && !(first & mask)) { n++; mask >>= 1; }
      if (n > 8 || pos + n > end) return -1;
      let val = first & (mask - 1);
      let allOnes = val === mask - 1;
      for (let i = 1; i < n; i++) {
        val = val * 256 + b[pos + i];
        if (b[pos + i] !== 0xFF) allOnes = false;
      }
      pos += n;
      return allOnes ? -2 : val;
    };

    let timecodeScale = 1000000;
    let duration = 0;
    for (let guard = 0; pos < end && guard < 200; guard++) {
      const id = readId();
      if (id < 0) break;
      const size = readSize();
      if (size === -1) break;
      if (id === 0x18538067) continue;                  // Segment: descend (its size may be "unknown")
      if (id === 0x1F43B675) break;                     // Cluster: Info always comes before it
      if (id === 0x1549A966) {                          // Info: read its children
        const infoEnd = size < 0 ? end : Math.min(end, pos + size);
        while (pos < infoEnd) {
          const cid = readId();
          if (cid < 0) break;
          const csize = readSize();
          if (csize < 0 || pos + csize > end) break;
          if (cid === 0x2AD7B1) {
            let v = 0;
            for (let i = 0; i < csize; i++) v = v * 256 + b[pos + i];
            if (v > 0) timecodeScale = v;
          } else if (cid === 0x4489 && (csize === 4 || csize === 8)) {
            const dv = new DataView(b.buffer, b.byteOffset + pos, csize);
            duration = csize === 4 ? dv.getFloat32(0) : dv.getFloat64(0);
          }
          pos += csize;
        }
        break;
      }
      if (size < 0) break;                              // unknown size on anything else: cannot skip it
      pos += size;                                      // EBML header, SeekHead, Void, Tracks, ...
    }
    const seconds = duration * timecodeScale / 1e9;
    return seconds > 0 && seconds < 1e6 ? seconds : 0;
  }

  /** Reads at most `cap` bytes of the body, then cancels the stream so the rest is never pulled. */
  async function readCapped(res, cap) {
    if (!res.body || !res.body.getReader) return new Uint8Array(0);
    const reader = res.body.getReader();
    const out = new Uint8Array(cap);
    let n = 0;
    try {
      while (n < cap) {
        const { done, value } = await reader.read();
        if (done) break;
        const take = Math.min(value.length, cap - n);
        out.set(value.subarray(0, take), n);
        n += take;
      }
    } finally {
      try { const p = reader.cancel(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    }
    state.probeBytes += n;
    return out.subarray(0, n);
  }

  /** Raw response header value from GM_xmlhttpRequest's header string. */
  function rawHeader(raw, name) {
    const m = new RegExp('^' + name + ':[ \\t]*(.+)$', 'im').exec(raw || '');
    return m ? m[1].trim() : '';
  }

  /** A HEAD answer: { ok, size, ranges, type }. A HEAD has no body, so nothing can be pulled by accident. */
  function parseHead(status, header) {
    const length = parseInt(header('content-length') || '0', 10);
    return {
      ok: status >= 200 && status < 300,
      status,
      size: length > 0 ? length : 0,
      ranges: /bytes/i.test(header('accept-ranges') || ''),
      type: (header('content-type') || '').toLowerCase()
    };
  }

  /** Cancels a manager request when the signal fires. Returns the detach function. */
  function gmAbortable(signal, cancel, onAbort) {
    if (!signal) return () => {};
    const handler = () => { cancel(); onAbort(); };
    if (signal.aborted) { handler(); return () => {}; }
    signal.addEventListener('abort', handler, { once: true });
    return () => signal.removeEventListener('abort', handler);
  }

  /**
   * v3.6.3: a manager request that never answers (permission prompt waiting, host not allowed, hot-link filter) must not
   * cost 8 s per video: after two timeouts in a row the manager is skipped for that host for 5 minutes
   * (the page's own fetch / the browser's demuxer are still tried).
   */
  const gmHostHealth = new Map();   // host -> { n: timeouts in a row, at: time of the last one }
  function hostOf(url) { try { return new URL(url, document.baseURI).host; } catch (_) { return ''; } }
  function gmNoteTimeout(url) {
    const host = hostOf(url);
    const rec = gmHostHealth.get(host) || { n: 0, at: 0 };
    rec.n++; rec.at = Date.now();
    gmHostHealth.set(host, rec);
    diagNote('gm-timeout', url, 'no answer from the manager (' + rec.n + ')');
  }
  function gmNoteOk(url) { gmHostHealth.delete(hostOf(url)); }
  function gmHostBlocked(url) {
    const rec = gmHostHealth.get(hostOf(url));
    return !!(rec && rec.n >= 2 && Date.now() - rec.at < 300000);
  }

  function gmHead(url, signal) {
    return new Promise((resolve, reject) => {
      let req = null;
      let settled = false;
      let detach = () => {};
      const finish = (fn, value) => { if (settled) return; settled = true; detach(); fn(value); };
      const cancel = () => { try { if (req && typeof req.abort === 'function') req.abort(); } catch (_) {} };
      detach = gmAbortable(signal, cancel, () => finish(reject, new DOMException('Aborted', 'AbortError')));
      if (settled) return;
      // Check if already aborted before starting
      if (signal?.aborted) { finish(reject, new DOMException('Aborted', 'AbortError')); return; }
      try {
        req = GM_FN.request({
          method: 'HEAD',
          url,
          headers: refererHeader(url),
          timeout: PROBE_TIMEOUT_MS,
          onload: r => { gmNoteOk(url); finish(resolve, parseHead(r.status, name => rawHeader(r.responseHeaders, name))); },
          onerror: () => finish(reject, new Error('HEAD request failed')),
          ontimeout: () => { gmNoteTimeout(url); finish(reject, new Error('HEAD timeout')); },
          onabort: () => finish(reject, new DOMException('Aborted', 'AbortError'))
        });
      } catch (err) { finish(reject, err); }
    });
  }

  async function fetchHead(url, signal) {
    if (!NATIVE.fetch) throw new Error('no fetch');
    const res = await NATIVE.fetch(url, { method: 'HEAD', credentials: 'same-origin', signal });
    return parseHead(res.status, name => res.headers.get(name));
  }

  /**
   * Size (Content-Length) and Range support of a file: HEAD through the manager for another origin (no CORS limit),
   * through fetch for the same origin; each is the fallback of the other. null = nobody could tell.
   */
  async function headInfo(url, signal) {
    const useGm = !!GM_FN.request && !gmHostBlocked(url);
    const order = useGm ? (isCrossOrigin(url) ? [gmHead, fetchHead] : [fetchHead, gmHead]) : [fetchHead];
    for (const attempt of order) {
      try {
        const info = await attempt(url, signal);
        if (info.ok) return info;
        diagNote('head', url, 'HEAD answered HTTP ' + info.status);
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        diagNote('head', url, err);
      }
    }
    return null;
  }

  /**
   * One Range request through the manager. Only used when a HEAD already said "Accept-Ranges: bytes": a server that
   * ignores Range would otherwise send the whole file (an arraybuffer answer is only delivered on load).
   */
  function gmRange(url, start, length, signal) {
    return new Promise((resolve, reject) => {
      let req = null;
      let settled = false;
      let detach = () => {};
      const finish = (fn, value) => { if (settled) return; settled = true; detach(); fn(value); };
      const cancel = () => { try { if (req && typeof req.abort === 'function') req.abort(); } catch (_) {} };
      detach = gmAbortable(signal, cancel, () => finish(reject, new DOMException('Aborted', 'AbortError')));
      if (settled) return;
      // Check if already aborted before starting
      if (signal?.aborted) { finish(reject, new DOMException('Aborted', 'AbortError')); return; }
      const info = r => {
        const contentRange = rawHeader(r.responseHeaders, 'content-range');
        const contentLength = parseInt(rawHeader(r.responseHeaders, 'content-length') || '0', 10);
        let total = 0;
        const m = /\/(\d+)\s*$/.exec(contentRange);
        if (m) total = parseInt(m[1], 10);
        else if (r.status === 200 && contentLength > 0) total = contentLength;
        return { total, type: rawHeader(r.responseHeaders, 'content-type').toLowerCase() };
      };
      try {
        req = GM_FN.request({
          method: 'GET',
          url,
          headers: { ...refererHeader(url), Range: 'bytes=' + start + '-' + (start + length - 1) },
          responseType: 'arraybuffer',
          timeout: PROBE_TIMEOUT_MS + (length > 131072 ? Math.min(22000, Math.ceil(length / 65536) * 700) : 0),   // v3.8.4: bigger reads get more time
          onreadystatechange: r => {
            if (settled || r.readyState !== 2 || r.status !== 200) return;
            gmNoteOk(url);
            const head = info(r);                              // Range ignored: keep the headers, drop the body
            cancel();
            finish(resolve, { bytes: new Uint8Array(0), total: head.total, partial: false, type: head.type });
          },
          onload: r => {
            gmNoteOk(url);
            if (r.status === 416) { finish(resolve, { bytes: new Uint8Array(0), total: info(r).total, partial: false, type: '' }); return; }
            if (r.status < 200 || r.status >= 300) { finish(reject, new Error('HTTP ' + r.status)); return; }
            const head = info(r);
            let bytes = new Uint8Array(0);
            if (r.response && typeof r.response.byteLength === 'number') bytes = new Uint8Array(r.response).subarray(0, length);
            state.probeBytes += bytes.length;
            finish(resolve, { bytes, total: head.total, partial: r.status === 206, type: head.type });
          },
          onerror: () => finish(reject, new Error('request failed')),
          ontimeout: () => { gmNoteTimeout(url); finish(reject, new Error('timeout')); },
          onabort: () => finish(reject, new DOMException('Aborted', 'AbortError'))
        });
      } catch (err) {
        finish(reject, err);
      }
    });
  }

  async function fetchRange(url, start, length, signal) {
    if (!NATIVE.fetch) throw new Error('no fetch');
    const res = await NATIVE.fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=' + start + '-' + (start + length - 1) },
      credentials: 'same-origin',
      signal
    });
    const contentRange = res.headers.get('content-range');
    const contentLength = parseInt(res.headers.get('content-length') || '0', 10);
    let total = 0;
    if (contentRange) {
      const m = /\/(\d+)\s*$/.exec(contentRange);
      if (m) total = parseInt(m[1], 10);
    } else if (res.status === 200 && contentLength > 0) {
      total = contentLength;
    }
    if (!res.ok) {
      try { if (res.body) { const p = res.body.cancel(); if (p && p.catch) p.catch(() => {}); } } catch (_) {}
      if (res.status === 416) return { bytes: new Uint8Array(0), total, partial: false, type: '' };
      throw new Error('HTTP ' + res.status);
    }
    const bytes = await readCapped(res, length);
    return { bytes, total, partial: res.status === 206, type: (res.headers.get('content-type') || '').toLowerCase() };
  }

  /**
   * One Range request. total = full file size (Content-Range, or Content-Length if Range was ignored).
   * The manager is tried first for another origin (allowGm), the page's fetch is always the other option.
   */
  async function probeRange(url, start, length, signal, allowGm) {
    const useGm = !!GM_FN.request && allowGm !== false && !gmHostBlocked(url);
    const order = useGm ? (isCrossOrigin(url) ? [gmRange, fetchRange] : [fetchRange, gmRange]) : [fetchRange];
    let lastError = null;
    for (const attempt of order) {
      try {
        return await attempt(url, start, length, signal);
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        lastError = err;
      }
    }
    throw lastError || new Error('probe failed');
  }

  /**
   * Size + duration of one video URL. Chain (each step only when the one before did not answer):
   *   1. HEAD (no body)         -> size, and whether Range is supported
   *   2. tiny Range request     -> duration from the container header (and size if HEAD was blocked); another
   *                                origin through the manager ONLY after HEAD confirmed "Accept-Ranges: bytes"
   *   (a detached <video> step used to follow: it could make the browser read the whole file, so it is gone)
   * Never throws for "nobody could tell": the result is then { size: 0, duration: 0 }. A stop (script Off) throws AbortError.
   */
  async function probeVideo(url) {
    const ctl = new AbortController();
    state.probeControllers.add(ctl);
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; ctl.abort(); }, PROBE_TOTAL_MS);
    const result = { size: 0, duration: 0 };
    let stopped = false;
    try {
      const head = await headInfo(url, ctl.signal);
      if (head) {
        result.size = head.size;
        if (/^(text\/|application\/(vnd\.apple\.mpegurl|x-mpegurl|dash))/.test(head.type)) result.size = 0;   // a playlist is not a video file
      }
      // Fast abort check after HEAD
      if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError');

      const allowGm = true;   // v3.6.3: gmRange drops the body itself when the server ignores Range, so a blocked HEAD no longer blocks the size lookup
      try {
        const first = await probeRange(url, 0, PROBE_HEAD_BYTES, ctl.signal, allowGm);
        if (first.total > 0) result.size = first.total;
        const kind = sniffContainer(first.bytes);
        // v3.5.5: a playlist (.m3u8 / .mpd) or an error page is not a video file: its length is not a video size.
        if (kind === '' && first.bytes.length && !/^video\//.test(first.type || '')) result.size = 0;

        if (kind === 'mp4') {
          const a = scanMp4(first.bytes, 0);
          result.duration = a.duration;
          // moov sits behind a big mdat: ask for exactly that box (only possible when Range works).
          if (!a.duration && a.next > 0 && first.partial && (!first.total || a.next < first.total)) {
            // Fast abort check before second Range request
            if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const second = await probeRange(url, a.next, PROBE_TAIL_BYTES, ctl.signal, allowGm);
            if (second.partial && second.bytes.length >= 8) result.duration = scanMp4(second.bytes, a.next).duration;
            if (!result.size && second.total) result.size = second.total;
          }
        } else if (kind === 'ebml') {
          result.duration = scanEbml(first.bytes);
        }
      } catch (err) {
        if (err && err.name === 'AbortError' && !timedOut) throw err;
        diagNote('range', url, err);
      }
    } catch (err) {
      if (err && err.name === 'AbortError' && !timedOut) stopped = true;
      else diagNote('probe', url, err);
    } finally {
      window.clearTimeout(timer);
      state.probeControllers.delete(ctl);
    }
    if (stopped) throw new DOMException('Aborted', 'AbortError');

    // v3.6.5: NO detached <video> any more. It pointed the browser at the real file, and a host without Range support (or
    // Firefox for Android, which ignores preload) then read the whole video - again at every retry. Only header reads
    // (16 KB + 8 KB) are made by themselves; a duration that stays unknown is filled in when the video is opened.
    if (!(result.size > 0) && !(result.duration > 0)) diagNote('probe', url, 'nothing could be read');
    return result;
  }
  // </probe-core>

  function probeURL(entry) {
    if (!entry.videoSrc || !isUsableURL(entry.videoSrc)) return null;
    try {
      const u = new URL(entry.videoSrc, document.baseURI);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch (_) { return null; }
  }

  /** Local cache lookup (IndexedDB, no network). Runs in 'cache' and 'auto' only. */
  function startCacheLookup(entry) {
    if (entry.cacheState || entry.kind !== 'video' || entry.audio || !entry.videoSrc) return;
    entry.cacheState = 1;
    checkVideoCache(entry).then(cached => {
      if (probeMode() === 'off') { entry.cacheState = 0; return; }   // switched off meanwhile: retry later
      entry.cacheState = 2;
      if (cached && entry.element) {
        entry.videoDuration = cached.duration || entry.videoDuration;
        entry.videoSize = cached.size || entry.videoSize;
        if (cached.probed) entry.probed = true;
        if (cached.aspectRatio) entry.aspectRatio = cached.aspectRatio;   // v3.6.1: data only, the card size is fixed
        updatePlaceholderInfo(entry);
      }
      probeConsider(entry);
    });
  }

  // v3.8.7: both names now just wake the sequencer (see seqRun below); nothing waits for a card to scroll into view any more.
  function probeObserve() { seqKick(); }
  function probeConsider() { seqKick(); }

  function applyProbeResult(entry, r) {
    entry.probeState = 'done';
    entry.probed = true;                                               // remembered, so a file we cannot parse is not probed again
    if (r && r.size > 0 && !(entry.videoSize > 0)) entry.videoSize = r.size;
    if (r && r.duration > 0 && !(entry.videoDuration > 0)) entry.videoDuration = r.duration;
    saveVideoCache(entry);
    updatePlaceholderInfo(entry);
    scheduleUIUpdate();
  }

  /* ----------------------------------------------------------------------
   * v3.8.7 - Sequencer: "Auto" size / duration and "Auto" thumbnails walk the page's videos ONE BY ONE in document order
   * (first video first, last video last). Nothing depends on what is on screen, so no scrolling is needed. For each video:
   * size + duration (a HEAD and one or two tiny Range reads) first, then its thumbnail (index + one key frame). The next
   * video starts only when the previous one is finished. The video itself is never downloaded.
   * Pauses while the tab is hidden and continues by itself; videos that appear later are picked up in their place.
   * -------------------------------------------------------------------- */

  const seq = { running: false, timer: 0 };

  function seqWanted() {
    if (!settings.enabled || document.hidden) return false;
    return probeMode() === 'auto' || settings.thumbnailProbe === 'auto';
  }

  function seqKick() {
    if (seq.running || seq.timer || !seqWanted()) return;
    seq.timer = window.setTimeout(() => {
      seq.timer = 0;
      seqRun().catch(err => diagNote('sequence', '', err));
    }, 250);
  }

  /** The first video in document order that still needs something. */
  function seqNext() {
    const wantInfo = probeMode() === 'auto';
    const wantThumb = settings.thumbnailProbe === 'auto';
    let best = null;
    for (const e of state.mediaEntries) {
      if (e.kind !== 'video' || e.audio || !e.element || !e.element.isConnected || !probeURL(e)) continue;
      const need = (wantInfo && !e._seqInfo && !e.loaded) || (wantThumb && !e._seqThumb);
      if (!need) continue;
      if (!best || (best.element.compareDocumentPosition(e.element) & Node.DOCUMENT_POSITION_PRECEDING)) best = e;
    }
    return best;
  }

  async function seqInfo(e) {
    if (probeMode() !== 'auto' || e._seqInfo || e.loaded) return;
    startCacheLookup(e);
    for (let i = 0; i < 50 && e.cacheState === 1; i++) await sleepMs(60);   // the local cache is asked first (no network)
    if (probeMode() !== 'auto' || e.probed || (e.videoSize > 0 && e.videoDuration > 0)) return;
    const key = hashKey(videoKeyUrl(e.videoSrc));
    if (probeSession.has(key)) {
      const known = probeSession.get(key);
      if (known) applyProbeResult(e, known); else e.probeState = 'failed';
      return;
    }
    if (state.probeCount >= PROBE_SESSION_MAX) { e.probeState = 'failed'; return; }
    const url = probeURL(e);
    if (!url) { e.probeState = 'failed'; return; }
    e.probeState = 'running';
    state.probeActive++;
    state.probeCount++;
    try {
      const result = await probeVideo(url);
      if (!(result.size > 0 || result.duration > 0)) { e.probeState = 'failed'; probeSession.set(key, null); return; }
      probeSession.set(key, result);
      applyProbeResult(e, result);
    } catch (err) {
      if (err && err.name === 'AbortError') { if (e.probeState === 'running') e.probeState = ''; return; }
      e.probeState = 'failed';                                         // CORS / network / HTTP error: not retried this page
      probeSession.set(key, null);
    } finally {
      state.probeActive--;
    }
  }

  async function seqThumb(e) {
    if (settings.thumbnailProbe !== 'auto' || e._seqThumb) return;
    const key = thumbKey(e), url = probeURL(e);
    if (!key || !url) return;
    const hit = await taLocalHit(key);
    if (hit) { paintCardThumbs(key, hit.url); queueRowUpdate(); return; }
    thumbAutoAsk(key, url, () => settings.thumbnailProbe === 'auto' && state.mediaEntries.has(e), 0);
    const item = ta.items.get(key);
    for (let i = 0; item && i < 400 && ta.items.get(key) === item && (item.state === 'queued' || item.state === 'running') && seqWanted(); i++) await sleepMs(250);
  }

  async function seqRun() {
    if (seq.running) return;
    seq.running = true;
    try {
      for (let guard = 0; guard < 5000 && seqWanted(); guard++) {
        const e = seqNext();
        if (!e) break;
        await seqInfo(e);
        if (!seqWanted()) break;                                       // hidden / switched off in between: this video is done later
        e._seqInfo = true;
        await seqThumb(e);
        if (!seqWanted()) break;
        e._seqThumb = true;
        await sleepMs(120);
      }
    } finally {
      seq.running = false;
    }
    if (seqWanted() && seqNext()) seqKick();                           // something arrived while the last video was finishing
  }

  function stopProbing() {
    for (const ctl of state.probeControllers) { try { ctl.abort(); } catch (_) {} }
    state.probeControllers.clear();
    for (const e of state.probeQueue) e.probeState = '';
    state.probeQueue.length = 0;
    if (state.probeObserver) { try { state.probeObserver.disconnect(); } catch (_) {} state.probeObserver = null; }
  }

  /** Idempotent: brings the cache lookups / observer / requests in line with the current mode. */
  function refreshProbeMode() {
    const mode = probeMode();
    if (mode === state.probeApplied) return;
    state.probeApplied = mode;
    for (const e of state.mediaEntries) e._seqInfo = false;   // v3.8.7: the sequencer looks at every video again under the new mode

    if (mode === 'off') {
      stopProbing();
      for (const entry of state.mediaEntries) {
        if (entry.kind !== 'video' || entry.audio) continue;
        entry.cacheState = 0;
        entry.probeState = '';
        entry.inView = false;
        updatePlaceholderInfo(entry);                                  // hides the badges
      }
      return;
    }

    if (mode === 'cache') stopProbing();                               // auto -> cache: network off, cache stays
    for (const entry of state.mediaEntries) {
      if (entry.kind !== 'video' || entry.audio || entry.loaded) continue;
      startCacheLookup(entry);
      updatePlaceholderInfo(entry);
      if (mode === 'auto') probeObserve(entry);
    }
    seqKick();
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) seqKick(); });

  function updatePlaceholderInfo(entry) {
    dlInfoChanged(entry);   // v3.6.1: keep the open Download tab in sync (size / duration just became known)
    if (!entry.placeholder || !entry.placeholder.isConnected) return;
    try { cardThumbLookup(entry); } catch (err) { diagNote('card', '', err); }   // v3.8.4: before the badge code: it no longer depends on the size / duration badges

    // Size badge (bottom-left)
    let sizeEl = entry.placeholder.querySelector('.shv-video-size');
    if (!sizeEl && settings.showVideoInfo && entry.kind === 'video' && !entry.audio) {
      sizeEl = document.createElement('span');
      sizeEl.className = 'shv-video-size';
      sizeEl.textContent = '';
      entry.placeholder.append(sizeEl);
    }

    // Duration badge (bottom-right)
    let infoEl = entry.placeholder.querySelector('.shv-video-info');
    if (!infoEl && settings.showVideoInfo && entry.kind === 'video' && !entry.audio) {
      infoEl = document.createElement('span');
      infoEl.className = 'shv-video-info';
      infoEl.textContent = '';
      entry.placeholder.append(infoEl);
    }

    if (!sizeEl && !infoEl) return;

    // v3.5.4: badges are shown only while a lookup mode is active ('off' shows nothing)
    const infoOn = probeMode() !== 'off';

    if (sizeEl) {
      sizeEl.textContent = entry.videoSize > 0 ? formatSize(entry.videoSize) : '';
      sizeEl.style.display = (infoOn && entry.videoSize > 0) ? '' : 'none';
    }

    if (infoEl) {
      infoEl.textContent = entry.videoDuration > 0 ? formatDuration(entry.videoDuration) : '';
      infoEl.style.display = (infoOn && entry.videoDuration > 0) ? '' : 'none';
    }
  }

  /** v3.8.3: a data-URL thumbnail as the background of a lock card (!important: the card stylesheet is !important too). */
  function applyCardThumb(entry, url) {
    const ph = entry.placeholder;
    if (!ph || !ph.isConnected || typeof url !== 'string' || !/^data:image\//i.test(url)) return;
    const safe = url.replace(/["\\\n\r]/g, c => encodeURIComponent(c));
    ph.style.setProperty('background-image', 'url("' + safe + '")', 'important');
    ph.style.setProperty('background-size', 'contain', 'important');
    ph.style.setProperty('background-repeat', 'no-repeat', 'important');
    ph.style.setProperty('background-position', 'center', 'important');
    ph.classList.add('shv-has-thumb');
    entry._thumbShown = url;
  }

  function clearCardThumb(entry) {
    const ph = entry.placeholder;
    if (ph) {
      for (const p of ['background-image', 'background-size', 'background-repeat', 'background-position']) ph.style.removeProperty(p);
      ph.classList.remove('shv-has-thumb');
    }
    entry._thumbShown = '';
  }

  /** v3.8.3: called by commitThumb - a thumbnail that just became available appears on its lock card. */
  function paintCardThumbs(key, url) {
    if (!url || settings.thumbnailProbe === 'off') return;
    for (const entry of state.mediaEntries) {
      if (entry.kind === 'video' && !entry.audio && entry.placeholder && entry.placeholder.isConnected && thumbKey(entry) === key) applyCardThumb(entry, url);
    }
  }

  /**
   * v3.8.4: thumbnail of a lock card, once per placeholder. cache / auto: the local cache first (no network); auto: a card in view
   * that the cache does not know is handed to the Auto engine (index + one key frame, see 15d).
   */
  function cardThumbLookup(entry) {
    if (settings.thumbnailProbe === 'off' || entry.kind !== 'video' || entry.audio || entry._thumbAsked) return;
    const tk = thumbKey(entry);
    if (!tk) return;
    entry._thumbAsked = true;
    const mem = thumbCache.get(tk);
    if (mem && mem.url && !mem.remote) { applyCardThumb(entry, mem.url); return; }
    getThumbFromDB(tk).then(th => {
      if (!entry.placeholder || !entry.placeholder.isConnected) { entry._thumbAsked = false; return; }
      if (th && th.url && !th.remote) {
        if (!thumbCache.has(tk)) thumbCache.set(tk, { url: th.url, canvas: null, kind: th.kind, remote: false });
        applyCardThumb(entry, th.url);
      } else cardAutoWatch(entry);
    }).catch(() => { cardAutoWatch(entry); });
  }

  // v3.4.1: Ensure video info badge visibility matches settings
  function refreshVideoInfoBadge(entry) {
    if (!entry.placeholder || !entry.placeholder.isConnected) return;
    if (settings.showVideoInfo && entry.kind === 'video' && !entry.audio) {
      // Size badge
      let sizeEl = entry.placeholder.querySelector('.shv-video-size');
      if (!sizeEl) {
        sizeEl = document.createElement('span');
        sizeEl.className = 'shv-video-size';
        sizeEl.textContent = '';
        entry.placeholder.append(sizeEl);
      }
      // Duration badge
      let infoEl = entry.placeholder.querySelector('.shv-video-info');
      if (!infoEl) {
        infoEl = document.createElement('span');
        infoEl.className = 'shv-video-info';
        infoEl.textContent = '';
        entry.placeholder.append(infoEl);
      }
      updatePlaceholderInfo(entry);
    } else {
      // Hide both badges if setting disabled
      const sizeEl = entry.placeholder.querySelector('.shv-video-size');
      const infoEl = entry.placeholder.querySelector('.shv-video-info');
      if (sizeEl) sizeEl.style.display = 'none';
      if (infoEl) infoEl.style.display = 'none';
    }
  }

  function deferVideo(video) {
    if (!settings.enabled) return;
    if (!(video instanceof HTMLMediaElement) || !isLockableMedia(video)) return;
    if (videoStates.has(video) || unsafeVideos.has(video)) return;

    const lock = lockEnabledFor(video);

    if (lock || (settings.noAutoplay && !isAudioEl(video))) {
      video.removeAttribute('autoplay');
      forceNoPreload(video);
      safePause(video);
    }

    if (!lock) return;

    if (settings.instantLock) {
      commitVideoDefer(video);
      return;
    }

    if (scheduledVideos.has(video)) return;
    scheduledVideos.add(video);
    window.setTimeout(() => {
      scheduledVideos.delete(video);
      commitVideoDefer(video);
    }, MEDIA_DELAY_MS);
  }

  /**
   * Detach every media resource of a locked video. Per the HTML spec, removing the src attribute does
   * NOT stop an in-flight load or free the resource - invoking load() on the source-less element does.
   */
  function detachVideoSources(entry) {
    const video = entry.element;
    if (!video) return;

    safePause(video);
    let changed = false;

    const direct = video.getAttribute('src');
    if (direct !== null) {
      if (isUsableURL(direct)) { entry.videoSrc = direct; entry.directSrc = direct; }
      video.removeAttribute('src');
      changed = true;
    }
    // data-src / data-lazy-src are only attributes - they cause no request and stay for the site.

    for (const item of entry.sources) {
      if (item.node && item.node.hasAttribute('src')) {
        item.src = item.node.getAttribute('src');
        item.node.removeAttribute('src');
        changed = true;
      }
    }

    // The poster is an image the browser would fetch by itself; the placeholder shows it (if enabled).
    if (video.hasAttribute('poster')) {
      if (entry.poster === null || entry.poster === undefined) entry.poster = video.getAttribute('poster');
      video.removeAttribute('poster');
    }

    video.removeAttribute('autoplay');
    forceNoPreload(video);
    if (changed || video.networkState !== 0) {
      try { NATIVE.load.call(video); } catch (_) {}
    }
  }

  /**
   * Restore the sources of a video the user just opened (entry.loaded is already true here).
   */
  function restoreVideoSources(entry) {
    const video = entry.element;
    if (!video) return;

    if (entry.poster && !video.hasAttribute('poster')) video.setAttribute('poster', entry.poster);

    let restoredSources = 0;
    for (const item of entry.sources) {
      if (item.node && item.node.isConnected && item.src !== null && item.node.getAttribute('src') === null) {
        item.node.setAttribute('src', item.src);
        restoredSources++;
      }
    }

    let restoredDirect = false;
    if (video.getAttribute('src') === null && entry.directSrc) {
      video.setAttribute('src', entry.directSrc);
      restoredDirect = true;
    }

    video.removeAttribute('autoplay');
    video.preload = 'metadata';       // header + first frame, then the browser suspends the download until the video is played
    // Setting src starts the load by itself; restored <source> attributes do not, so load() is needed.
    if (!restoredDirect && restoredSources) {
      try { NATIVE.load.call(video); } catch (_) {}
    }
  }

  /**
   * v3.5.5: Seek to `time` as soon as the metadata is there. When the metadata already arrived
   * (cached video) no event will fire any more, so readyState is checked first.
   */
  const pendingSeek = new WeakMap();   // v3.8.7: video -> its waiting 'loadedmetadata' listener (one at most)
  function cancelPendingSeek(video) {
    const old = pendingSeek.get(video);
    if (old) { try { video.removeEventListener('loadedmetadata', old); } catch (_) {} pendingSeek.delete(video); }
  }

  function seekWhenReady(video, time, skipIfMoved) {
    cancelPendingSeek(video);
    const seek = () => {
      try {
        if (skipIfMoved && video.currentTime > 1) return;   // the user already seeked / started: do not jump
        if (Number.isFinite(video.duration) && video.duration > 0) {
          video.currentTime = Math.min(time, Math.max(0, video.duration - 0.5));
        }
      } catch (_) {}
    };
    if (video.readyState >= 1) seek();
    else {
      const fn = () => { pendingSeek.delete(video); seek(); };
      pendingSeek.set(video, fn);
      video.addEventListener('loadedmetadata', fn, { once: true });
    }
  }

  /**
   * Activate a deferred video: remove placeholder, restore sources, optionally play.
   * Handles resume position from IndexedDB and emergency mode checks.
   * @param {Object} entry - Video entry from videoStates WeakMap
   * @param {boolean} playNow - Whether to attempt playback immediately
   * @param {boolean} force - Bypass emergency mode check
   * @returns {void}
   */
  function activateVideo(entry, playNow, force) {
    const video = entry.element;
    if (!video || entry.loaded) return;

    if (state.emergency && !force) {
      setStatus('stEmergencyBlocked', null, true);
      return;
    }

    entry.loaded = true;
    entry.released = false;
    entry.pausedAt = 0;
    entry.holdUntil = 0;

    if (entry.placeholder && entry.placeholder.isConnected) entry.placeholder.remove();
    entry.placeholder = null;
    video.classList.remove('shv-suspended-video');

    restoreVideoSources(entry);
    fetchVideoSize(entry); // v3.6.2: every video that is opened (tap or Unlock & Load All), never a locked one

    // v3.3.0 / v3.5.5: resume position (IndexedDB for a fresh open, memory for a released video).
    // Both paths honour the "Resume position" setting.
    const resumeTime = entry.resumeTime;
    if (settings.resumePosition && resumeTime <= 0) {
      idbGetResumePosition(entry.videoSrc || video.currentSrc, location.href).then(saved => {
        if (saved && Number.isFinite(saved.currentTime) && saved.currentTime > 0) seekWhenReady(video, saved.currentTime, true);
      });
    } else if (settings.resumePosition && resumeTime > 0) {
      seekWhenReady(video, resumeTime, false);
    }

    // v3.5.1: Layer 3 - Video element fallback for duration when user activates
    // Capture duration and save to cache when metadata loads
    video.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(video.duration)) {
        entry.videoDuration = video.duration;
        entry.aspectRatio = video.videoWidth > 0 && video.videoHeight > 0
          ? video.videoWidth / video.videoHeight
          : entry.aspectRatio;
        entry.metadataLoaded = true;
        saveVideoCache(entry);
        updatePlaceholderInfo(entry);
      }
    }, { once: true });

    video.addEventListener('loadeddata', () => captureFrame(entry), { once: true });

    // v3.4.3: Don't call video.load() - browser loads automatically when src is set

    if (playNow) {
      video.dataset.shvAllowedPlayUntil = String(Date.now() + GESTURE_WINDOW_MS);
      try {
        const result = video.play();
        if (result && typeof result.catch === 'function') result.catch(() => setStatus('stPlayHint', null, true));
      } catch (_) {
        setStatus('stPlayHint', null, true);
      }
    }

    if (!force) setStatus(entry.audio ? 'stAudioOn' : 'stVideoOn', null, true);
    scheduleUIUpdate();
  }

  function handleSourceElement(source) {
    if (!(source instanceof HTMLSourceElement) || !settings.enabled) return;
    const video = source.closest('video, audio');
    if (!(video instanceof HTMLMediaElement)) return;

    const entry = videoStates.get(video);
    if (!entry) {
      if (source.hasAttribute('src')) deferVideo(video);
      return;
    }

    if (entry.loaded || !source.hasAttribute('src')) return;

    const src = source.getAttribute('src');
    if (isBlobURL(src)) {
      unsafeVideos.add(video);
      activateVideo(entry, false, true);
      return;
    }

    const saved = entry.sources.find(item => item.node === source);
    if (saved) saved.src = src;
    else entry.sources.push({ node: source, src });
    if (!entry.videoSrc && isUsableURL(src)) { entry.videoSrc = src; if (probeMode() !== 'off') startCacheLookup(entry); }
    source.removeAttribute('src');
    if (video.networkState !== 0) { try { NATIVE.load.call(video); } catch (_) {} }
  }

  /* ======================================================================
   * 9. Iframes (v6 with srcdoc support)
   * ==================================================================== */

  function frameDescriptor(frame) {
    const originalSrc = frame.getAttribute('src');
    const srcdocPresent = frame.hasAttribute('srcdoc');
    const srcdoc = srcdocPresent ? frame.getAttribute('srcdoc') : null;

    if (srcdocPresent) {
      return { src: isUsableURL(originalSrc) ? originalSrc : null, originalSrc, srcdoc, srcdocPresent, sourceAttr: 'srcdoc' };
    }

    if (isUsableURL(originalSrc)) {
      return { src: originalSrc, originalSrc, srcdoc: null, srcdocPresent: false, sourceAttr: 'src' };
    }

    for (const attr of ['data-src', 'data-lazy-src']) {
      const value = frame.getAttribute(attr);
      if (isUsableURL(value)) return { src: value, originalSrc, srcdoc: null, srcdocPresent: false, sourceAttr: attr };
    }

    return null;
  }

  function frameGeometry(frame) {
    const rect = frame.getBoundingClientRect();
    let ratio = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : ASPECT_RATIO_DEFAULT;
    if (!Number.isFinite(ratio) || ratio < ASPECT_RATIO_MIN || ratio > ASPECT_RATIO_MAX) ratio = ASPECT_RATIO_DEFAULT;
    return { aspectRatio: ratio, height: rect.height > 0 ? rect.height : PLACEHOLDER_MIN_HEIGHT };
  }

  function frameNeedsLock(src) {
    if (!settings.lockFrames) return false;
    if (!settings.lockSameSite && isSameSiteURL(src)) return false;
    return true;
  }

  function deferFrame(frame) {
    if (!settings.enabled) return;
    if (!(frame instanceof HTMLIFrameElement) || frameStates.has(frame)) return;

    const descriptor = frameDescriptor(frame);
    if (!descriptor || !frameNeedsLock(descriptor.src)) return;

    const entry = {
      kind: 'frame',
      element: frame,
      loaded: false,
      released: false,
      placeholder: null,
      src: descriptor.src,
      originalSrc: descriptor.originalSrc,
      srcdoc: descriptor.srcdoc,
      srcdocPresent: descriptor.srcdocPresent,
      sourceAttr: descriptor.sourceAttr,
      title: (frame.getAttribute('title') || '').trim(),
      originalLoading: frame.getAttribute('loading'),
      ...frameGeometry(frame)
    };

    frameStates.set(frame, entry);
    state.mediaEntries.add(entry);
    frame.classList.add('shv-suspended-frame');
    insertPlaceholder(entry);

    frame.removeAttribute('srcdoc');
    if (frame.hasAttribute('src')) frame.removeAttribute('src');
    frame.loading = 'lazy';

    scheduleUIUpdate();
  }

  function activateFrame(entry, force) {
    const frame = entry.element;
    if (!frame || entry.loaded) return;

    if (state.emergency && !force) {
      setStatus('stEmergencyBlocked', null, true);
      return;
    }

    entry.loaded = true;
    entry.released = false;

    if (entry.placeholder && entry.placeholder.isConnected) entry.placeholder.remove();
    entry.placeholder = null;
    frame.classList.remove('shv-suspended-frame');
    frame.loading = 'eager';

    if (entry.srcdocPresent) {
      if (entry.srcdoc !== null) frame.setAttribute('srcdoc', entry.srcdoc);
      if (entry.originalSrc !== null) frame.setAttribute('src', entry.originalSrc);
    } else if (entry.src) {
      frame.setAttribute('src', entry.src);
    }

    if (!force) setStatus('stFrameOn', null, true);
    scheduleUIUpdate();
  }

  function deferLoadedFrame(entry) {
    const frame = entry.element;
    if (!frame || !frame.isConnected || !entry.loaded) return;

    const currentSrc = frame.getAttribute('src');
    if (isUsableURL(currentSrc)) entry.src = currentSrc;

    if (frame.hasAttribute('srcdoc')) {
      entry.srcdocPresent = true;
      entry.srcdoc = frame.getAttribute('srcdoc');
    }

    entry.loaded = false;
    entry.released = true;
    frame.classList.add('shv-suspended-frame');
    insertPlaceholder(entry);
    frame.removeAttribute('srcdoc');
    if (frame.hasAttribute('src')) frame.removeAttribute('src');
    frame.loading = 'lazy';
  }

  /* ======================================================================
   * 10. Resource release
   * ==================================================================== */

  function snapshotVideoSources(entry) {
    const video = entry.element;
    if (!video || video.srcObject || isBlobURL(video.currentSrc) || isBlobURL(video.getAttribute('src'))) return false;

    const sourceNodes = Array.from(video.querySelectorAll('source'));
    if (sourceNodes.some(node => isBlobURL(node.getAttribute('src')))) return false;

    const direct = video.getAttribute('src');
    if (isUsableURL(direct)) { entry.videoSrc = direct; entry.directSrc = direct; }

    for (const node of sourceNodes) {
      const src = node.getAttribute('src');
      if (!isUsableURL(src)) continue;
      const old = entry.sources.find(item => item.node === node);
      if (old) old.src = src;
      else entry.sources.push({ node, src });
    }

    return isUsableURL(entry.videoSrc) || entry.sources.some(item => isUsableURL(item.src));
  }

  /**
   * Re-lock a loaded video and free its resource. Without `force` (auto-release) only a paused, unfinished video
   * qualifies. With `force` (the Release button, v3.6.1) a playing video is stopped first, so Release works
   * whatever the state of the video is.
   */
  function releaseVideoEntry(entry, force) {
    const video = entry.element;
    if (!video || !entry.loaded || !snapshotVideoSources(entry)) return false;
    if (!force && (!video.paused || video.ended)) return false;

    if (force) {
      // do not leave a hidden element in Picture-in-Picture / fullscreen
      try { if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {}); } catch (_) {}
      try {
        const fs = document.fullscreenElement;
        if (fs && (fs === video || fs.contains(video))) document.exitFullscreen().catch(() => {});
      } catch (_) {}
      safePause(video);
    }

    // a thumbnail of what the user was looking at (frame already decoded: no network)
    captureFrame(entry);

    // v3.8.7: released before its metadata arrived: currentTime is still 0 and would wipe the position we already know
    cancelPendingSeek(video);
    const metaReady = video.readyState >= 1;
    const finished = !!video.ended;
    if (metaReady) {
      try {
        entry.resumeTime = !finished && Number.isFinite(video.currentTime) ? video.currentTime : 0;
      } catch (_) {
        entry.resumeTime = 0;
      }
    }

    // v3.3.0: Save resume position to IndexedDB (a finished video starts over next time)
    if (settings.resumePosition && metaReady && entry.resumeTime > 0) {
      idbSaveResumePosition(entry.videoSrc || video.currentSrc, location.href, entry.resumeTime, video.duration);
    } else if (finished && entry.videoSrc) {
      idbDeleteResumePosition(entry.videoSrc);
    }

    // v3.5.1: Save metadata to cache before releasing
    saveVideoCache(entry);

    entry.loaded = false;
    entry.released = true;
    entry.holdUntil = 0;
    entry.pausedAt = 0;
    video.classList.add('shv-suspended-video');
    insertPlaceholder(entry);
    // v3.4.2: Update placeholder with preserved metadata (duration, size) immediately
    updatePlaceholderInfo(entry);
    detachVideoSources(entry);
    return true;
  }

  function releaseFrameEntry(entry) {
    const frame = entry.element;
    if (!entry.loaded || !frame || !isFullyOffScreen(frame)) return false;
    deferLoadedFrame(entry);
    return true;
  }

  /** v3.6.1: every loaded video (playing or not) + loaded frames that are completely off screen. */
  function releaseCandidates() {
    const candidates = [];
    for (const entry of state.mediaEntries) {
      if (!entry.loaded || !entry.element || !entry.element.isConnected) continue;
      if (entry.kind === 'video') candidates.push(entry);
      else if (entry.kind === 'frame' && isFullyOffScreen(entry.element)) candidates.push(entry);
    }
    return candidates;
  }

  function releaseInactiveNow(withToast) {
    if (withToast === true && !releaseCandidates().length) { setStatus('stNoRelease', null, true); return; }
    loadAllRun++;          // a running "Unlock & Load All" stops here, so the two never fight each other
    loadAllBusy = false;
    let videosReleased = 0;
    let framesReleased = 0;

    for (const entry of releaseCandidates()) {
      if (entry.kind === 'video' && releaseVideoEntry(entry, true)) videosReleased++;
      else if (entry.kind === 'frame' && releaseFrameEntry(entry)) framesReleased++;
    }

    setStatus('stReleased', { v: videosReleased, f: framesReleased }, withToast === true);
    scheduleUIUpdate();
  }

  function autoReleaseTick() {
    if (!settings.enabled || !settings.autoRelease) return;
    const limit = settings.autoReleaseMin * 60000;
    let released = 0;

    for (const entry of state.mediaEntries) {
      if (entry.kind !== 'video' || !entry.loaded || !entry.element || !entry.element.isConnected) continue;
      if (!entry.pausedAt || Date.now() - entry.pausedAt < limit) continue;
      if (!isFullyOffScreen(entry.element)) continue;
      if (releaseVideoEntry(entry)) released++;
    }

    if (released) setStatus('stAutoReleased', { n: released });
  }

  /* ======================================================================
   * 11. Controls
   * ==================================================================== */

  function pauseAllMedia() {
    let count = 0;
    document.querySelectorAll('video, audio').forEach(media => {
      if (!media.paused) { safePause(media); count++; }
    });
    setStatus('stPaused', { n: count });
  }

  function setEmergency(on) {
    state.emergency = on;
    if (on) pauseAllMedia();
    refreshAllPlaceholders();
    setStatus(on ? 'stEmergencyOn' : 'stEmergencyOff', null, true);
    scheduleUIUpdate();
  }

  /* ======================================================================
   * 12. Applying settings (idempotent)
   * ==================================================================== */

  function teardown() {
    const root = document.documentElement;
    if (root) root.classList.remove('shv-ultralite', 'shv-lite-effects', 'shv-ultra-mode', 'shv-flat');

    for (const entry of Array.from(state.mediaEntries)) {
      if (entry.element && !entry.loaded) {
        if (entry.kind === 'video') activateVideo(entry, false, true);
        else activateFrame(entry, true);
      }
      forgetEntry(entry);
    }

    restoreAllImages();
    clearRepeatedCards();
  }

  /** v3.8.0: the 15 s tick only runs while "free idle videos" is on. */
  let autoReleaseTimer = 0;
  function syncAutoReleaseTimer() {
    const want = !!(settings.enabled && settings.autoRelease);
    if (want && !autoReleaseTimer) autoReleaseTimer = window.setInterval(autoReleaseTick, AUTO_RELEASE_INTERVAL_MS);
    else if (!want && autoReleaseTimer) { clearInterval(autoReleaseTimer); autoReleaseTimer = 0; }
  }

  function applyAll() {
    syncAutoReleaseTimer();
    const root = document.documentElement;
    if (!root) return;

    updateDynamicStyle();
    applyPageTheme();

    if (!settings.enabled) {
      refreshProbeMode();   // v3.5.4: master off -> abort probes before the entries are torn down
      teardown();
      applyUITheme();
      renderAll();
      setStatus('stOffNow');
      return;
    }

    root.classList.add('shv-ultralite');
    root.classList.toggle('shv-lite-effects', settings.calmMotion);
    root.classList.toggle('shv-ultra-mode', settings.smartCards);
    root.classList.toggle('shv-flat', settings.flatEffects);

    for (const entry of Array.from(state.mediaEntries)) {
      if (!entry.element) continue;

      if (entry.kind === 'video') {
        if (!lockEnabledFor(entry.element) && !entry.loaded) activateVideo(entry, false, true);
      } else {
        if (!entry.loaded && !frameNeedsLock(entry.src)) activateFrame(entry, true);
      }
    }

    restoreAllImages();
    if (settings.lazyImages || settings.asyncDecode) optimizeAllImages();

    if (settings.smartCards) optimizeRepeatedCards(document);
    else clearRepeatedCards();

    scanMedia(document);
    refreshAllPlaceholders();
    refreshProbeMode();   // v3.5.4
    applyUITheme();
    renderAll();
    scheduleUIUpdate();
  }

  function setOpt(key, value) {
    settings[key] = value;
    saveSettings();

    // v3.6.7: Granular updates for trivial setting changes - avoid full applyAll() rebuild
    const TRIVIAL_KEYS = new Set([
      'showVideoIndex', 'showVideoInfo', 'invertedNeumorphic', 'showPoster',
      'lang', 'skin', 'theme', 'scale', 'side', 'compact', 'videoProbe',
      'shortcuts', 'blockPopups', 'lazyImages', 'asyncDecode',
      'calmMotion', 'flatEffects', 'smartCards', 'autoReleaseMin', 'thumbnailProbe', 'themedScroll', 'accentOverride', 'shortcutMap', 'shortcutPrefix', 'showHelp', 'showFabStats'
    ]);

    if (TRIVIAL_KEYS.has(key)) {
      // Handle specific trivial keys with targeted updates
      if (key === 'showPoster') {
        for (const entry of state.mediaEntries) {
          if (entry.placeholder && entry.placeholder.isConnected) {
            entry.placeholder.remove();
            entry.placeholder = null;
            if (!entry.loaded) insertPlaceholder(entry);
          }
        }
      } else if (key === 'showVideoIndex' || key === 'showVideoInfo' || key === 'invertedNeumorphic') {
        for (const entry of state.mediaEntries) {
          if (entry.placeholder && entry.placeholder.isConnected && entry.kind === 'video' && !entry.audio) {
            if (key === 'showVideoIndex') {
              let indexBadge = entry.placeholder.querySelector('.shv-video-index');
              if (value && entry.videoIndex && !indexBadge) {
                indexBadge = document.createElement('span');
                indexBadge.className = 'shv-video-index';
                indexBadge.textContent = entry.videoIndex;
                entry.placeholder.prepend(indexBadge);
              } else if (!value && indexBadge) {
                indexBadge.remove();
              }
            } else if (key === 'showVideoInfo') {
              refreshVideoInfoBadge(entry);
            } else if (key === 'invertedNeumorphic') {
              entry.placeholder.classList.toggle('shv-inverted-neumorphic', value);
            }
          }
        }
        if (key === 'showVideoInfo') refreshProbeMode();   // v3.8.6: probeMode() depends on this option
      } else if (key === 'calmMotion' || key === 'flatEffects') {
        const rootEl = document.documentElement;   // v3.8.3: applied at once (was only applied by applyAll / after a reload)
        if (rootEl && settings.enabled) {
          rootEl.classList.toggle('shv-lite-effects', settings.calmMotion);
          rootEl.classList.toggle('shv-flat', settings.flatEffects);
        }
      } else if (key === 'thumbnailProbe') {
        if (value !== 'auto') taStop();   // v3.8.4: requests stop at once, the queue is emptied
        for (const e of state.mediaEntries) e._seqThumb = false;   // v3.8.7: the sequencer visits every video again
        for (const entry of state.mediaEntries) {   // v3.8.3: the new mode applies to the cards that are already there
          if (entry.kind !== 'video' || entry.audio || !entry.placeholder || !entry.placeholder.isConnected) continue;
          entry._thumbAsked = false;
          entry._thumbAuto = false;
          entry._thumbSeen = false;
          if (value === 'off') clearCardThumb(entry); else updatePlaceholderInfo(entry);
        }
        if (value === 'auto') { queueRowUpdate(); paintSavedRows(); seqKick(); }   // open Download / Saved rows pick the new mode up now
      } else if (key === 'lang' || key === 'skin' || key === 'accentOverride' || key === 'theme' || key === 'scale') {
        if (key === 'skin' || key === 'accentOverride') updateDynamicStyle();
        if (key === 'lang') refreshAllPlaceholders();   // v3.8.6: label and direction of the lock cards already on the page
        applyUITheme();
        renderAll();
      } else if (key === 'videoProbe') {
        refreshProbeMode();
      } else if (key === 'smartCards') {
        if (value) optimizeRepeatedCards(document);
        else clearRepeatedCards();
      } else if (key === 'lazyImages' || key === 'asyncDecode') {
        if (value) optimizeAllImages();
        else restoreAllImages();
      }
      // For other trivial keys (side, compact, shortcuts, blockPopups, autoReleaseMin)
      // just refresh UI if panel is open
      if (state.ui) {
        applyUITheme();
        renderAll();
      }
      return;
    }

    // For non-trivial keys (enabled, profile, etc.), do full rebuild
    applyAll();
  }

  /* ======================================================================
   * 13. DOM tracking and cleanup
   * ==================================================================== */

  /** Video numbers follow DOM order (stable even for <source>-only videos and re-rendered cards). */
  function scheduleRenumber() {
    if (state.renumberTimer) return;
    state.renumberTimer = window.setTimeout(() => { state.renumberTimer = 0; renumberVideos(); }, 50);
  }

  function renumberVideos() {
    let n = 0;
    for (const el of document.querySelectorAll('video')) {
      const entry = videoStates.get(el);
      if (!entry || entry.audio || entry.kind !== 'video') continue;
      entry.videoIndex = ++n;
      const ph = entry.placeholder;
      if (!ph || !ph.isConnected) continue;
      let badge = ph.querySelector('.shv-video-index');
      if (!settings.showVideoIndex) { if (badge) badge.remove(); continue; }
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'shv-video-index';
        ph.append(badge);
      }
      badge.textContent = String(n);
    }
  }

  function forgetEntry(entry) {
    state.mediaEntries.delete(entry);
    state.cleanedEntries++;
    scheduleRenumber();

    if (entry.element) {
      if (entry.kind === 'video') videoStates.delete(entry.element);
      else frameStates.delete(entry.element);
    }

    if (entry.placeholder && entry.placeholder.isConnected) entry.placeholder.remove();

    if (entry.element && entry.element.classList) {
      entry.element.classList.remove('shv-suspended-video', 'shv-suspended-frame');
    }

    entry.placeholder = null;
    entry.element = null;
    if (entry.sources) entry.sources.length = 0;
  }

  function cleanupDetachedTree(root) {
    if (!(root instanceof Element) || root.isConnected) return;

    const nodes = [];
    if (root.matches('video, audio, iframe, source, .shv-repeated-card')) nodes.push(root);
    if (root.querySelectorAll) nodes.push(...root.querySelectorAll('video, audio, iframe, source, .shv-repeated-card'));

    const removedMedia = new Set();

    for (const node of nodes) {
      if (node.isConnected) continue;

      if (node instanceof HTMLMediaElement) {
        const entry = videoStates.get(node);
        if (entry) removedMedia.add(entry);
        unsafeVideos.delete(node);
      } else if (node instanceof HTMLIFrameElement) {
        const entry = frameStates.get(node);
        if (entry) removedMedia.add(entry);
      } else if (node instanceof HTMLSourceElement) {
        for (const entry of state.mediaEntries) {
          if (entry.kind === 'video' && entry.sources) entry.sources = entry.sources.filter(item => item.node !== node);
        }
      } else if (node.classList && node.classList.contains('shv-repeated-card')) {
        node.classList.remove('shv-repeated-card');
        state.repeatedCards.delete(node);
      }
    }

    for (const entry of removedMedia) forgetEntry(entry);
    scheduleUIUpdate();
  }

  function queueCleanup(roots) {
    for (const root of roots) if (root instanceof Element) pendingRemovedRoots.add(root);
    if (state.cleanupTimer) return;

    state.cleanupTimer = window.setTimeout(() => {
      state.cleanupTimer = 0;
      const rootsNow = Array.from(pendingRemovedRoots);
      pendingRemovedRoots.clear();
      for (const root of rootsNow) if (!root.isConnected) cleanupDetachedTree(root);
    }, 0);
  }

  function collapseRoots(roots) {
    const list = Array.from(roots).filter(root => root instanceof Element && root.isConnected);
    return list.filter(root => !list.some(other => other !== root && other.contains(root)));
  }

  /**
   * Scan a DOM root for media elements (video, audio, iframe, source) and defer them.
   * @param {Element|Document} root - Root element to scan
   * @returns {void}
   */
  function scanMedia(root) {
    if (!root || !settings.enabled) return;

    if (root instanceof HTMLMediaElement) deferVideo(root);
    else if (root instanceof HTMLIFrameElement) deferFrame(root);
    else if (root instanceof HTMLSourceElement) handleSourceElement(root);

    if (!root.querySelectorAll) return;
    const vids = root.querySelectorAll(settings.lockAudio ? 'video, audio' : 'video');
    prefetchGeometry(vids);
    const guard = fn => node => { try { fn(node); } catch (err) { diagNote('lock', '', err); } };   // v3.8.3: one failing element never skips the rest
    vids.forEach(guard(deferVideo));
    root.querySelectorAll('iframe').forEach(guard(deferFrame));
    root.querySelectorAll('source').forEach(guard(handleSourceElement));
  }

  function scanVisuals(root) {
    if (!root || !settings.enabled) return;
    if (root instanceof HTMLImageElement) optimizeImage(root);
    if ((settings.lazyImages || settings.asyncDecode) && root.querySelectorAll) root.querySelectorAll('img').forEach(optimizeImage);
    if (settings.smartCards) optimizeRepeatedCards(root);
  }

  function queueVisualScan(root) {
    if (!(root instanceof Element)) return;
    state.pendingVisualRoots.add(root);

    const parent = root.parentElement;
    if (parent && parent.matches('main, section, article, ul, ol, [role="list"], [role="feed"]')) {
      state.pendingCardParents.add(parent);
    }

    if (state.visualTimer) return;
    state.visualTimer = window.setTimeout(() => {
      state.visualTimer = 0;
      const roots = collapseRoots(state.pendingVisualRoots);
      const parents = Array.from(state.pendingCardParents).filter(el => el.isConnected);
      state.pendingVisualRoots.clear();
      state.pendingCardParents.clear();

      for (const node of roots) scanVisuals(node);
      if (settings.smartCards) for (const parentNode of parents) optimizeRepeatedCards(parentNode);
    }, VISUAL_BATCH_MS);
  }

  /**
   * Handle attribute changes on media elements (video, iframe, source).
   * Only defers on 'src' and 'autoplay' for videos; ignores data-src/data-lazy-src for site's lazy-loading.
   * @param {Element} target - Element with changed attribute
   * @param {string} attributeName - Name of changed attribute
   * @returns {void}
   */
  function handleAttributeChange(target, attributeName) {
    if (target instanceof HTMLIFrameElement) {
      const entry = frameStates.get(target);

      if (entry) {
        if (entry.loaded) {
          if (attributeName === 'src' && isUsableURL(target.getAttribute('src'))) {
            entry.src = target.getAttribute('src');
          } else if (attributeName === 'srcdoc' && target.hasAttribute('srcdoc')) {
            entry.srcdocPresent = true;
            entry.srcdoc = target.getAttribute('srcdoc');
          }
        } else if (attributeName === 'src' && isUsableURL(target.getAttribute('src'))) {
          entry.src = target.getAttribute('src');
          target.removeAttribute('src');
        } else if (attributeName === 'srcdoc' && target.hasAttribute('srcdoc')) {
          entry.srcdocPresent = true;
          entry.srcdoc = target.getAttribute('srcdoc');
          target.removeAttribute('srcdoc');
        }
        return;
      }

      if (attributeName === 'src' || attributeName === 'srcdoc') deferFrame(target);
      return;
    }

    if (target instanceof HTMLMediaElement) {
      if (!isLockableMedia(target)) return;

      if (attributeName === 'autoplay' && (settings.noAutoplay || lockEnabledFor(target))) {
        target.removeAttribute('autoplay');
        safePause(target);
      }

      const entry = videoStates.get(target);
      if (entry && attributeName === 'preload') {
        // A locked video must never be allowed to preload (site scripts like to set preload=auto).
        if (!entry.loaded) forceNoPreload(target);
        return;
      }
      if (entry) {
        // v3.4.3: Only handle 'src' attribute for loaded videos - preserve data-src/data-lazy-src
        if (!entry.loaded && attributeName === 'src' && isUsableURL(target.getAttribute('src'))) {
          const value = target.getAttribute('src');
          if (isBlobURL(value)) {
            unsafeVideos.add(target);
            activateVideo(entry, false, true);
          } else {
            entry.videoSrc = value;
            entry.directSrc = value;
            target.removeAttribute('src');
            try { NATIVE.load.call(target); } catch (_) {}
          }
        } else if (entry.loaded && attributeName === 'src' && isUsableURL(target.getAttribute('src'))) {
          entry.videoSrc = target.getAttribute('src');
        }
        // v3.4.3: Ignore data-src/data-lazy-src changes - let site handle them
        return;
      }

      // v3.4.3: Only defer on 'src' and 'autoplay' changes, not on data-src/data-lazy-src
      if (attributeName === 'src' || attributeName === 'autoplay' || attributeName === 'preload') deferVideo(target);
      return;
    }

    if (target instanceof HTMLSourceElement && attributeName === 'src') handleSourceElement(target);
  }

  /**
   * MutationObserver callback: processes added/removed nodes and attribute changes.
   * Batches scans using collapseRoots to avoid duplicate work.
   * @param {MutationRecord[]} records - Array of mutation records
   * @returns {void}
   */
  function onMutations(records) {
    if (!settings.enabled) return;

    const added = new Set();
    const removed = [];

    for (const record of records) {
      if (record.type === 'childList') {
        for (const node of record.addedNodes) if (node instanceof Element) added.add(node);
        for (const node of record.removedNodes) if (node instanceof Element) removed.push(node);
      } else if (record.type === 'attributes') {
        handleAttributeChange(record.target, record.attributeName);
      }
    }

    const roots = Array.from(collapseRoots(added));
    if (settings.instantLock && roots.length > 1) {
      const all = [];
      for (const node of roots) {
        if (node instanceof HTMLMediaElement) all.push(node);
        if (node.querySelectorAll) for (const v of node.querySelectorAll(settings.lockAudio ? 'video, audio' : 'video')) all.push(v);
      }
      prefetchGeometry(all);
    }
    for (const node of roots) {
      scanMedia(node);
      queueVisualScan(node);
    }

    if (removed.length) queueCleanup(removed);
  }

  /* ======================================================================
   * 14. Diagnostics
   * ==================================================================== */

  function resourceCount() {
    try { return performance.getEntriesByType('resource').length; } catch (_) { return null; }
  }

  function collectStats() {
    let pendingVideos = 0, activeVideos = 0, pendingFrames = 0, activeFrames = 0, detachedEntries = 0;

    for (const entry of state.mediaEntries) {
      if (!entry.element || !entry.element.isConnected) { detachedEntries++; continue; }

      if (entry.kind === 'video') {
        if (entry.loaded) activeVideos++; else pendingVideos++;
      } else if (entry.loaded) {
        activeFrames++;
      } else {
        pendingFrames++;
      }
    }

    return {
      pendingVideos, activeVideos, pendingFrames, activeFrames, detachedEntries,
      cleanedEntries: state.cleanedEntries,
      resources: resourceCount()
    };
  }

  function diagnosticsText() {
    const safeSettings = {};
    for (const [k, v] of Object.entries(settings)) {
      try { safeSettings[k] = JSON.parse(JSON.stringify(v)); } catch (_) { safeSettings[k] = String(v); }
    }
    const safeThumbWhy = thumbWhy.slice();   // v3.8.3: it is a list
    return JSON.stringify({
      version: VERSION,
      url: location.origin + location.pathname,
      userAgent: navigator.userAgent,
      stats: { ...collectStats(), popups: state.popupsBlocked },
      probe: { mode: probeMode(), requests: state.probeCount, bytesRead: state.probeBytes },
      manager: { handler: gmHandler(), download: !!GM_FN.download, request: !!GM_FN.request, downloadMode: gmMode(), recent: diagLog },
      downloads: dlLog,
      thumbs: { ...thumbStats, cached: thumbCache.size, rescueQueued: rescueCount, idb: idbHealth, canvasBlocked: thumbsBlocked(), why: safeThumbWhy, live: liveThumbs.size, liveDead: liveDead.size, liveActive },
      thumbAuto: taDiag(),
      saved: { count: saved.size },
      selfCheck: selfCheck(),
      layout: uiState,
      settings: safeSettings
    }, null, 1);
  }

  /* ======================================================================
   * 15. Safeguards: gestures, playback guard, popups
   * ==================================================================== */

  function noteUserGesture(event) {
    state.lastGesture = Date.now();
    // v3.6.1: a tap on our own panel (closed shadow root -> retargeted to its host) is not a gesture on the page
    if (!(state.ui && event && event.target === state.ui.host)) state.lastPageGesture = state.lastGesture;
  }

  function userActive() {
    try { if (navigator.userActivation && navigator.userActivation.isActive) return true; } catch (_) {}
    return Date.now() - state.lastGesture < 1200;
  }

  document.addEventListener('pointerdown', noteUserGesture, true);
  document.addEventListener('touchstart', noteUserGesture, { capture: true, passive: true });
  document.addEventListener('keydown', noteUserGesture, true);
  // v3.6.7 fix: click on <video> controls (which doesn't bubble as pointerdown in Firefox) should also release Unlock hold
  document.addEventListener('click', noteUserGesture, true);

  document.addEventListener('pause', event => {
    const media = event.target;
    if (!(media instanceof HTMLMediaElement)) return;
    const entry = videoStates.get(media);
    if (entry && entry.loaded) { entry.pausedAt = Date.now(); saveResumeNow(entry); captureFrame(entry); }
  }, true);

  // Resume position is saved on pause and when the page is hidden/closed (not only on "release").
  function saveResumeNow(entry) {
    const video = entry && entry.element;
    if (!video || !settings.enabled || !settings.resumePosition || !entry.videoSrc) return;
    try {
      const t = video.currentTime, d = video.duration;
      if (Number.isFinite(t) && t > 3 && (!Number.isFinite(d) || d - t > 3)) {
        idbSaveResumePosition(entry.videoSrc, location.href, t, d);
      } else if (Number.isFinite(t) && Number.isFinite(d) && d > 0 && d - t <= 3) {
        idbDeleteResumePosition(entry.videoSrc);   // v3.5.5: watched to the end: next time starts over
      }
    } catch (_) {}
  }
  window.addEventListener('pagehide', () => {
    for (const entry of state.mediaEntries) if (entry.kind === 'video' && entry.loaded) saveResumeNow(entry);
  });

  document.addEventListener('ended', event => {
    const media = event.target;
    const entry = media instanceof HTMLMediaElement ? videoStates.get(media) : null;
    if (entry && entry.loaded) {
      entry.resumeTime = 0;
      if (entry.videoSrc) idbDeleteResumePosition(entry.videoSrc);
    }
  }, true);

  document.addEventListener('play', event => {
    const video = event.target;
    if (!(video instanceof HTMLMediaElement) || !settings.enabled) return;

    const entry = videoStates.get(video);
    if (entry) entry.pausedAt = 0;

    if (entry && !entry.loaded) {
      safePause(video);
      return;
    }

    // v3.6.1: "Unlock & Load All" only unlocks: anything the site starts by itself afterwards is paused
    if (holdBlocksPlay(video)) {
      safePause(video);
      return;
    }

    if (!(video instanceof HTMLVideoElement)) return;

    if (settings.autoPause) {
      const permission = Number(video.dataset.shvAllowedPlayUntil || 0) > Date.now();
      let recentGesture = Date.now() - state.lastGesture < 2500;
      try { if (navigator.userActivation && navigator.userActivation.isActive) recentGesture = true; } catch (_) {}

      if (!recentGesture && !permission) {
        safePause(video);
        return;
      }
    }

    if (state.emergency) {
      safePause(video);
      return;
    }

    if (settings.singlePlayback) {
      document.querySelectorAll('video').forEach(other => {
        if (other !== video && !other.paused) safePause(other);
      });
    }
    stopLoadAll();
  }, true);

  document.addEventListener('visibilitychange', () => {
    if (!settings.enabled || !settings.pauseHidden || !document.hidden) return;
    document.querySelectorAll('video, audio').forEach(media => {
      if (media === document.pictureInPictureElement) return;   // v3.5.5: Picture-in-Picture keeps playing
      if (!media.paused) safePause(media);
    });
  });


  /* ----------------------------------------------------------------------
   * Media guards (v3.5.3)
   * A MutationObserver only sees elements after the fact. These guards close the remaining gaps:
   * videos created / driven by site JS (document.createElement('video'), preload='auto', load(),
   * play(), autoplay) can no longer start a download while the video is still locked.
   * -------------------------------------------------------------------- */

  /** v3.6.1: a video just unlocked by "Unlock & Load All" (autoplay is refused while this holds). */
  function isHeld(el) {
    const entry = el instanceof HTMLMediaElement ? videoStates.get(el) : null;
    return !!(entry && entry.loaded && entry.holdUntil > Date.now());
  }

  /** The hold ends for good at the first tap / key on the page after the unlock (or after LOAD_ALL_HOLD_MS).
   * v3.6.7 fix: also check navigator.userActivation.isActive so clicking native video controls (which fires play()
   * in the same event before our capture listener updates lastPageGesture) releases the hold immediately. */
  function holdBlocksPlay(el) {
    const entry = el instanceof HTMLMediaElement ? videoStates.get(el) : null;
    if (!entry || !entry.loaded || entry.holdUntil <= Date.now()) return false;
    // User gesture after unlock releases hold
    if (state.lastPageGesture > entry.unlockedAt) return false;
    // Native video controls fire play() in same click event before capture listener updates lastPageGesture.
    // navigator.userActivation.isActive is true during that interaction window.
    if (navigator.userActivation?.isActive) return false;
    return true;
  }

  /** True while a media element must not touch the network (locked, or an unseen video). */
  function isLockedMedia(el) {
    if (!settings.enabled || !(el instanceof HTMLMediaElement) || unsafeVideos.has(el)) return false;
    const entry = videoStates.get(el);
    if (entry) return !entry.loaded;
    if (el instanceof HTMLVideoElement && settings.lockVideo) {
      // MediaSource / blob players are driven by the site and are left alone.
      return !(el.srcObject || isBlobURL(el.getAttribute('src')));
    }
    return false;
  }

  try {
    const mp = HTMLMediaElement.prototype;

    mp.load = function () {
      if (isLockedMedia(this)) return;
      return NATIVE.load.apply(this, arguments);
    };

    mp.play = function () {
      if (isLockedMedia(this)) {
        return Promise.reject(new DOMException('Video is locked by Shahvani Ultra Lite', 'NotAllowedError'));
      }
      if (holdBlocksPlay(this)) {
        return Promise.reject(new DOMException('Playback is held after Unlock & Load All', 'NotAllowedError'));
      }
      return NATIVE.play.apply(this, arguments);
    };

    for (const [prop, locked] of [['preload', 'none'], ['autoplay', false]]) {
      const desc = Object.getOwnPropertyDescriptor(mp, prop);
      if (!desc || !desc.set || !desc.get) continue;
      Object.defineProperty(mp, prop, {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set(value) { desc.set.call(this, (isLockedMedia(this) || (prop === 'autoplay' && isHeld(this))) ? locked : value); }
      });
    }

    mp.setAttribute = function (name, value) {
      if (typeof name === 'string' && name.toLowerCase() === 'autoplay' && isHeld(this)) return;
      if (typeof name === 'string' && isLockedMedia(this)) {
        const key = name.toLowerCase();
        if (key === 'autoplay') return;
        if (key === 'preload') value = 'none';
      }
      return NATIVE.setAttribute.call(this, name, value);
    };

    // Elements created by script start life with preload="none".
    const nativeCreateElement = Document.prototype.createElement;
    Document.prototype.createElement = function () {
      const el = nativeCreateElement.apply(this, arguments);
      try {
        if (el instanceof HTMLVideoElement && settings.enabled && settings.lockVideo) NATIVE.setAttribute.call(el, 'preload', 'none');
      } catch (_) {}
      return el;
    };
  } catch (_) {}

  try {
    const nativeWindowOpen = window.open;
    window.open = function () {
      if (settings.enabled && settings.blockPopups && !userActive()) {
        state.popupsBlocked++;
        setStatus('stPopup', null, true);
        return null;
      }
      return nativeWindowOpen.apply(this, arguments);
    };
  } catch (_) {}

  /* ======================================================================
   * 15b. Download tab and "Unlock & Load All" (v3.6.0, live rows + persistent thumbnails v3.6.1)
   *   - The Download list is read straight from the page DOM, so it works while the script is Off.
   *   - Nothing here requests anything by itself: a download / copy happens only on a tap, thumbnails are
   *     drawn from images / frames the page already has, links come from data the page already holds.
   *     The only request of ours is the optional "Get size & duration" (a few KB per video, user-started,
   *     or automatic when the "Video info" mode is already set to auto).
   *   - Rows update in place the moment a thumbnail / duration / size becomes known (no menu re-open), and
   *     thumbnails + sizes + durations are kept in IndexedDB, so they come back after a reload.
   *   - Downloads use a plain <a download> click: Firefox's own download manager does the rest.
   * ==================================================================== */

  const SEL_KEY = 'shvUltraLite.selection.v1';
  const MAX_SELECTION = 300;
  const DOWNLOAD_GAP_MS = 500;        // gap between two download clicks (Firefox owns the queue)
  const LOAD_ALL_PARALLEL = 3;               // v3.6.6: videos buffering at the same time during "Unlock & Load All" (25 at once starved playback)
  const LOAD_ALL_STEP_TIMEOUT_MS = 10000;    // a video that shows no first frame in this time does not hold the queue back
  const LOAD_ALL_WARN_OVER = 20;
  const LOAD_ALL_HOLD_MS = 30000;     // v3.6.1: after Unlock & Load All the site cannot start playback for this long (or until the first tap on the page)
  const THUMB_MAX_SIDE = 240;         // longest side of a stored thumbnail (the whole picture, never cropped)
  const THUMB_MAX = 150;
  const THUMB_VIDEO_BYTES = 1572864;         // v3.6.3: first bytes of a cross-origin video, used once to re-make an exportable thumbnail
  const THUMB_JPEG_QUALITY = 0.72;
  const ROW_FLUSH_MS = 120;           // rows are repainted at most this often
  const ROW_POLL_MS = 1500;           // while the Download tab is open: pick up new videos / decoded frames
  const INFO_CONCURRENCY = 2;
  const INFO_MAX_FAILS = 3;           // automatic tries per video (15 s, 30 s apart)
  const INFO_RETRY_MS = 15000;
  const DL_STALL_MS = 180000;         // a manager download that reports nothing for this long is assumed to be running
  const BLOB_MAX = /Android/i.test(navigator.userAgent) ? 200 * 1048576 : 800 * 1048576;   // memory fallback limit
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_DOWNLOAD = 'M12 4v11M7 11l5 5 5-5M5 20h14';
  const ICON_COPY = 'M8 8h12v12H8zM16 8V4H4v12h4';

  const selection = new Map();   // key -> { k, u, i, d, s }  (key, url, number, duration, size) - survives DOM changes
  const thumbCache = new Map();  // key -> { url?: data URL, canvas?: HTMLCanvasElement (tainted: memory only), kind: 'poster' | 'frame' }
  const dlInfo = new Map();      // key -> { duration, size, state: '' | 'run' | 'done' | 'fail', fails, retryAt }  (our own lookup + its retries)
  const dlUI = { box: null, rows: new Map(), count: null, total: null, err: null, btnDl: null, btnCopy: null, area: null, empty: null, queue: null, btnRetry: null, btnSaved: null };
  const dlHydrated = new Set();  // keys whose IndexedDB lookup was started on this page
  const dlHydrateDone = new Set(); // ... and finished: the cache is always asked before the network
  const dlMetaSaved = new Set();
  let dlRowTimer = 0;
  let dlPollTimer = 0;
  let dlInfoBusy = false;
  let loadAllBusy = false;
  let loadAllRun = 0;            // bumped by Release: a running "Unlock & Load All" notices and stops

  /** v3.6.3: the selection belongs to ONE page (address without #hash). Another page starts with an empty selection. */
  function pageKey() {
    try { return location.origin + location.pathname + location.search; } catch (_) { return ''; }
  }
  let selectionPage = pageKey();

  function loadSelection() {
    try {
      const raw = sessionStorage.getItem(SEL_KEY);
      const saved = raw ? JSON.parse(raw) : null;
      if (!saved || Array.isArray(saved) || saved.p !== pageKey() || !Array.isArray(saved.list)) return;   // old format / another page: dropped
      const list = saved.list;
      for (const item of list.slice(0, MAX_SELECTION)) {
        if (!item || typeof item.k !== 'string' || typeof item.u !== 'string' || !/^https?:/i.test(item.u)) continue;
        selection.set(item.k, { k: item.k, u: item.u, i: Number(item.i) || 0, d: Number(item.d) || 0, s: Number(item.s) || 0 });
      }
    } catch (_) {}
  }

  function saveSelection() {
    try { sessionStorage.setItem(SEL_KEY, JSON.stringify({ p: selectionPage, list: Array.from(selection.values()) })); } catch (_) {}
  }

  loadSelection();
  window.addEventListener('pagehide', saveSelection);

  /** Best known direct URL of a <video> ('' for blob / MediaSource / no source). Never opens or loads anything. */
  function videoURLOf(video, entry) {
    let raw = '';
    const cur = video.currentSrc;
    if (cur && /^https?:/i.test(cur)) raw = cur;
    else if (entry && isUsableURL(entry.videoSrc) && !isBlobURL(entry.videoSrc)) raw = entry.videoSrc;
    else if (!video.srcObject) raw = readSourceInfo(video, getVideoSources(video)).videoSrc || '';
    if (!isUsableURL(raw) || isBlobURL(raw)) return '';
    try { return new URL(raw, document.baseURI).href; } catch (_) { return ''; }
  }

  function keyOfVideo(video, entry) {
    const url = video ? videoURLOf(video, entry) : '';
    return url ? hashKey(videoKeyUrl(url)) : '';
  }

  function thumbKey(entry) {
    return entry && entry.element ? keyOfVideo(entry.element, entry) : '';
  }

  /* ---- thumbnails ---- */

  /** The picture shrunk so that its longest side fits THUMB_MAX_SIDE (whole picture, never cropped). */
  function scaledCanvas(source, sw, sh) {
    const scale = Math.min(1, THUMB_MAX_SIDE / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /**
   * v3.6.3: 'blank' = (nearly) transparent or black, 'ok', 'unknown' = tainted canvas (pixels cannot be read).
   * A frame that is not painted yet (Firefox for Android hands out an empty surface) used to be saved as a black picture.
   * v3.6.7: Full-frame scan (up to 64x64) + 24x24 downsample to catch small black regions the downsample misses.
   * v3.6.7 fix: Android hardware-decoded frames often use limited range (16-235), appearing darker.
   * Relaxed thresholds for Android: mean < 40 (was 26), darkRatio > 0.25 (was 0.15).
   */
  function canvasState(canvas) {
    try {
      // First: quick full-frame check at up to 64x64 (caps at canvas size)
      const maxDim = 64;
      const w = Math.min(canvas.width, maxDim);
      const h = Math.min(canvas.height, maxDim);
      const probe = document.createElement('canvas');
      probe.width = w; probe.height = h;
      const c = probe.getContext('2d', { willReadFrequently: true });
      c.drawImage(canvas, 0, 0, w, h);
      const d = c.getImageData(0, 0, w, h).data;
      let alpha = 0, sum = 0, sumSq = 0, darkPixels = 0;
      const pxCount = w * h;
      for (let i = 0; i < d.length; i += 4) {
        alpha += d[i + 3];
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        sum += l; sumSq += l * l;
        if (l < 26) darkPixels++;
      }
      const mean = sum / pxCount;
      const std = Math.sqrt(Math.max(0, sumSq / pxCount - mean * mean));
      const darkRatio = darkPixels / pxCount;
      // v3.6.5: transparent, or flat and dark (a black / not-yet-painted frame, also the "limited range" black of a decoder), or flat white
      // v3.6.7: also catch small black regions via darkRatio (>15% dark pixels means likely blank/black frame)
      // v3.6.7 fix: Android hardware-decoded frames use limited range (16-235), relax thresholds
      const isAndroid = IS_ANDROID;
      const alphaThresh = 40;
      const meanThresh = isAndroid ? 40 : 26;     // limited range black is ~16, so mean ~40-50 for actual content
      const stdThresh = isAndroid ? 15 : 10;
      if (alpha / pxCount < alphaThresh) return 'blank';
      if (mean < meanThresh && std < stdThresh) return 'blank';
      if (mean > 245 && std < 4) return 'blank';
      // v3.8.3: only a NEARLY fully black frame counts here. The old 15% / 25% rule rejected every dark scene, letterboxed video and
      // dark poster (and verifyStoredThumbs then purged the stored ones).
      if (darkRatio > 0.92) return 'blank';
      return 'ok';
    } catch (_) { return 'unknown'; }
  }

  const thumbStats = { captured: 0, blank: 0, tainted: 0, rescued: 0, failed: 0, unpainted: 0, liveSaved: 0, purged: 0 };
  
  /**
   * v3.6.5: can pixels be read back from a canvas at all? (Firefox for Android: hardware-decoded video frames come out blank,
   * and "resist fingerprinting" returns blank canvases.) When not, no canvas route is tried and a live preview is used.
   */
  let canvasBlockedCache = null;
  function thumbsBlocked() {
    if (canvasBlockedCache !== null) return canvasBlockedCache;
    let blocked = true;
    try {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 4;
      const x = c.getContext('2d');
      x.fillStyle = '#ff0000';
      x.fillRect(0, 0, 4, 4);
      const d = x.getImageData(0, 0, 4, 4).data;
      blocked = !(d[0] > 200 && d[1] < 60 && d[2] < 60 && d[3] > 200);
    } catch (_) { blocked = true; }
    canvasBlockedCache = blocked;
    return blocked;
  }

  /* ---- live preview of an OPENED video - the browser paints the frame itself (no canvas read of a hidden video) ----
   * Firefox for Android cannot read the frames of a video back through a canvas (blank / black) unless the video is really on
   * screen, and a video of another origin without CORS headers can never be read back at all. So a row whose video you opened
   * but that has no thumbnail shows the video itself (first frame, muted, never played) and tries three stages:
   *   cors  - the address with CORS: readable when the host allows it (and always for the same origin);
   *   blob  - the host sends no CORS: Tampermonkey reads the first THUMB_VIDEO_BYTES (one Range request) and the video is
   *           played from that same-origin blob, so the painted frame IS readable and is cached for good;
   *   plain - last resort: shown from the address, display only (cannot be cached).
   * Only videos that already hold data are used (rows of videos you never opened stay empty), at most 2 loading at a time, only
   * rows on screen, at most LIVE_MAX_KEPT at once. A readable painted frame is cached for good and the preview is dropped
   * (connection released); leaving the Download tab drops all of them. */
  const thumbFailed = new Set();     // keys for which no canvas route gave a picture
  const liveThumbs = new Map();      // key -> { key, url, box, video, stage, blobUrl, began, slot, dead, captured, timer }
  const liveDead = new Set();
  const liveWait = [];
  const liveHost = new WeakMap();
  const LIVE_MAX_ACTIVE = 2;
  const LIVE_MAX_KEPT = 40;
  let liveActive = 0;
  let liveIO = null;

  /** `decoded` false = the video holds only its metadata (no frame to draw): the live route is needed on every platform. */
  function wantLive(key, url, poster, opened, decoded) {
    return state.open && (!!opened || liveForce.has(key)) && !poster && !liveDead.has(key) && !thumbCache.has(key) && linkInfo(url).ok
      && (IS_ANDROID || thumbsBlocked() || thumbFailed.has(key) || decoded === false)
      && (liveThumbs.has(key) || liveThumbs.size < LIVE_MAX_KEPT);
  }

  const liveReadable = rec => rec.stage === 'cors' || rec.stage === 'blob';
  const liveBlobUsable = url => !!GM_FN.request && isCrossOrigin(url) && !gmHostBlocked(url);

  function liveRevoke(rec) {
    if (rec.blobUrl) { try { URL.revokeObjectURL(rec.blobUrl); } catch (_) {} rec.blobUrl = ''; }
  }

  function liveSlotFree(rec) {
    window.clearTimeout(rec.timer);
    if (rec.slot) { rec.slot = false; liveActive--; }
    while (liveActive < LIVE_MAX_ACTIVE && liveWait.length) liveBegin(liveWait.shift());
  }

  function liveSrc(rec) {
    const base = rec.stage === 'blob' && rec.blobUrl ? rec.blobUrl : rec.url;
    rec.video.src = base + (base.indexOf('#') < 0 ? '#t=0.5' : '');
  }

  function livePlain(rec) {
    rec.stage = 'plain';
    liveRevoke(rec);
    rec.video.removeAttribute('crossorigin');
    liveSrc(rec);
  }

  function liveBlobStart(rec) {
    rec.stage = 'blob';
    // v3.8.4: a file with its index at the end is rebuilt into a small playable blob first (taPlayable); the old first-bytes read is the fallback
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 25000);
    taPlayable(rec.url, ctl.signal).catch(() => gmGetBlob(rec.url, THUMB_VIDEO_BYTES)).then(blob => {
      window.clearTimeout(timer);
      if (rec.dead || liveThumbs.get(rec.key) !== rec) return;
      const type = /^video\//.test(blob.type || '') ? blob.type : mimeOfVideo(rec.url);
      rec.blobUrl = URL.createObjectURL(new Blob([blob], { type }));
      rec.video.removeAttribute('crossorigin');           // a blob of our own origin is readable without CORS
      liveSrc(rec);
    }).catch(err => {
      window.clearTimeout(timer);
      if (rec.dead || liveThumbs.get(rec.key) !== rec) return;
      diagNote('thumb', rec.url, 'blob preview: ' + errCode(err));
      livePlain(rec);
    });
  }

  function liveBegin(rec) {
    if (rec.began || rec.dead) return;
    if (liveActive >= LIVE_MAX_ACTIVE) { liveWait.push(rec); return; }
    rec.began = true;
    rec.slot = true;
    liveActive++;
    rec.timer = window.setTimeout(() => liveSlotFree(rec), 25000);
    if (rec.blob1st) { liveBlobStart(rec); return; }   // v3.8.4: Auto found no canvas route: the video of a not-yet-opened row is shown from a tiny blob only
    rec.stage = 'cors';
    liveSrc(rec);
  }

  function liveObserve(rec, host) {
    if (rec.began) return;
    if (typeof IntersectionObserver !== 'function') { liveBegin(rec); return; }
    if (!liveIO) {
      liveIO = new IntersectionObserver(entries => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const r = liveHost.get(e.target);
          if (r) { liveIO.unobserve(e.target); liveBegin(r); }
        }
      }, { rootMargin: '100px' });
    }
    liveHost.set(host, rec);
    liveIO.observe(host);
  }

  function liveRelease(rec) {
    try { rec.video.removeAttribute('src'); NATIVE.load.call(rec.video); } catch (_) {}
    liveRevoke(rec);
    liveSlotFree(rec);
    const i = liveWait.indexOf(rec);
    if (i >= 0) liveWait.splice(i, 1);
    liveThumbs.delete(rec.key);
    queueRowUpdate();
  }

  /** Leaving the Download tab: every preview lets go of its connection and its decoder. */
  function liveReleaseAll() {
    if (!liveThumbs.size) return;
    for (const rec of Array.from(liveThumbs.values())) {
      try { rec.video.removeAttribute('src'); NATIVE.load.call(rec.video); } catch (_) {}
      liveRevoke(rec);
      window.clearTimeout(rec.timer);
    }
    liveThumbs.clear();
    liveWait.length = 0;
    liveActive = 0;
  }

  /** A readable preview that has painted is saved as a real thumbnail (it then survives a reload) and released. */
  function liveTryCapture(rec, attempt) {
    if (rec.dead || rec.captured || !liveReadable(rec) || !(rec.video.videoWidth > 0)) return;
    // v3.6.7 fix: on Android with thumbsBlocked(), still attempt capture.
    // The video IS on-screen and paints frames; if canvas readback fails, rescueJob (GM blob) will persist.
    // v3.6.7: mozPaintedFrames is Firefox-only; guard with typeof check
    if (typeof rec.video.mozPaintedFrames === 'number' && rec.video.mozPaintedFrames < 1) {
      if ((attempt || 0) < 6) window.setTimeout(() => liveTryCapture(rec, (attempt || 0) + 1), 600);
      return;
    }
    storeThumb(rec.key, rec.video, rec.video.videoWidth, rec.video.videoHeight, 'frame', '', 1);
    const got = thumbCache.get(rec.key);
    if (got && got.url) { rec.captured = true; thumbStats.liveSaved++; liveRelease(rec); }
    else if ((attempt || 0) < 4) window.setTimeout(() => liveTryCapture(rec, (attempt || 0) + 1), 800);
  }

  /** The box shows \u25b6 until the browser has a frame to show (a waiting or failing row is never an empty box). */
  function liveThumbNode(key, url, host) {
    let rec = liveThumbs.get(key);
    if (!rec) {
      const video = document.createElement('video');
      unsafeVideos.add(video);        // our own lock must not touch it
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'metadata';
      video.crossOrigin = 'anonymous';
      const glyph = h('span', { class: 'lvg', text: '\u25b6', 'aria-hidden': 'true' });
      const box = h('div', { class: 'lvbox' }, glyph, video);
      rec = { key, url, box, video, stage: 'cors', blob1st: liveForce.has(key), blobUrl: '', began: false, slot: false, dead: false, captured: false, timer: 0 };
      liveThumbs.set(key, rec);
      video.addEventListener('loadedmetadata', () => { if (video.videoWidth > 0) box.style.aspectRatio = video.videoWidth + ' / ' + video.videoHeight; });
      const painted = () => {
        box.classList.add('ready');
        liveSlotFree(rec);
        if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(() => liveTryCapture(rec, 0));
        window.setTimeout(() => liveTryCapture(rec, 0), 500);
      };
      video.addEventListener('loadeddata', painted);
      video.addEventListener('seeked', painted);
      video.addEventListener('error', () => {
        if (rec.stage === 'cors') {      // the host sends no CORS headers
          if (liveBlobUsable(url)) liveBlobStart(rec); else livePlain(rec);
          return;
        }
        if (rec.stage === 'blob') { livePlain(rec); return; }     // e.g. the header is at the end of the file: not in the first bytes
        rec.dead = true;
        liveDead.add(key);
        liveRevoke(rec);
        liveSlotFree(rec);
        liveThumbs.delete(key);
        thumbStats.failed++;
        diagNote('thumb', url, 'live preview failed');
        queueRowUpdate();
      });
    }
    liveObserve(rec, host);
    return rec.box;
  }

  function commitThumb(key, url, canvas, kind, remote, early) {
    thumbCache.delete(key);
    thumbCache.set(key, { url, canvas: url ? null : canvas, kind, remote: !!remote, early: !!early });
    while (thumbCache.size > THUMB_MAX) thumbCache.delete(thumbCache.keys().next().value);
    if (url) { idbSaveThumb(key, url, kind, remote); savedNoteThumb(key, url, remote); if (!remote) markThumbChecked(key); }
    queueRowUpdate();
    if (url && !remote) paintCardThumbs(key, url);
  }

  /**
   * Draws an already-loaded image / video frame into a small canvas: no network. The result is kept as a small JPEG
   * (memory + IndexedDB / localStorage). A blank / black result is refused (returns false, the caller tries again later).
   * v3.6.4: a canvas tainted by a cross-origin picture (up.shahvani.com) cannot be exported:
   *   - a poster is remembered by its address (an <img> shows it from the browser cache);
   *   - a frame is shown from memory on desktop (on Android such a frame is often black and cannot be checked, so it waits);
   *   - either one is re-made in a readable way by the rescue queue (CORS element, then the manager) and cached for good.
   * A poster thumbnail is never replaced by a frame.
   * @returns {boolean} true when nothing more is to be tried for this capture
   */
  function storeThumb(key, source, sw, sh, kind, origin, pos) {
    if (!key || !(sw > 0 && sh > 0)) return false;
    const old = thumbCache.get(key);
    if (old && old.kind === 'poster' && !old.remote && kind !== 'poster') return true;
    if (old && old.kind === 'poster' && !old.remote && old.url && kind === 'poster') return true;
    if (thumbsBlocked()) {                       // v3.6.5: no pixel can be read here - a poster is kept by its address, a frame is shown live
      if (kind === 'poster' && origin && !(old && old.url)) commitThumb(key, origin, null, 'poster', true);
      // v3.6.7 fix: on Android, queue rescue for frames so GM blob route can fetch readable bytes
      // and persist to savedThumbs (IndexedDB), surviving refresh.
      if (IS_ANDROID && kind === 'frame' && origin && !(old && old.url && !old.remote)) {
        queueRescue(key, kind, origin, '');
      }
      return true;
    }
    try {
      const canvas = scaledCanvas(source, sw, sh);
      const cState = canvasState(canvas);
      if (cState === 'blank') {
        // v3.6.7 fix: on Android, hardware-decoded frames often appear blank on canvas even when video is playing.
        // Don't reject immediately - queue for rescue (blob route) which fetches readable bytes via GM.
        if (IS_ANDROID && kind === 'frame') {
          thumbStats.blank++;
          if (origin && !(old && old.url && !old.remote)) queueRescue(key, kind, origin, '');
          return true; // "we'll handle it via rescue"
        }
        thumbStats.blank++;
        return false;
      }
      let url = '';
      try { url = canvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY); } catch (_) { url = ''; }
      if (url && !/^data:image\//.test(url)) url = '';
      const early = kind === 'frame' && !(pos >= 1);        // a frame from the first second is replaced by a later one (the opening is often black)
      if (url) { thumbStats.captured++; commitThumb(key, url, canvas, kind, false, early); return true; }
      thumbStats.tainted++;
      if (kind === 'poster' && origin && !(old && old.url)) commitThumb(key, origin, null, 'poster', true);
      // v3.6.7 fix: on Android, also queue rescue for tainted frames so they can be persisted via manager
      // (the live route shows it while open, but rescue makes it survive refresh)
      else if (kind !== 'poster' && !IS_ANDROID) commitThumb(key, '', canvas, kind, false, early);
      if (origin && !(old && old.url && !old.remote)) queueRescue(key, kind, origin, '');
      return true;
    } catch (_) { return false; }
  }

  /* ---- v3.6.4: readable thumbnails for cross-origin pictures (a tainted canvas cannot be exported) ---- */

  const rescueTried = new Set();
  const rescueQueue = [];
  const RESCUE_CAP = 40;               // pictures per page load
  let rescueCount = 0;
  let rescueBusy = false;

  function mimeOfVideo(url) {
    const m = /\.([a-z0-9]{2,4})(?:$|\?)/i.exec(String(url));
    const ext = m ? m[1].toLowerCase() : 'mp4';
    return ({ webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg', ogg: 'video/ogg', mkv: 'video/x-matroska' })[ext] || 'video/mp4';
  }

  /** Bytes through the manager (no CORS limit). `bytes` > 0 = only the first bytes (Range); a server that ignores Range is dropped. */
  function gmGetBlob(url, bytes) {
    return new Promise((resolve, reject) => {
      if (!GM_FN.request) { reject(new Error('no request API')); return; }
      let req = null;
      let settled = false;
      let timer = 0;
      const finish = (fn, value) => { if (settled) return; settled = true; window.clearTimeout(timer); fn(value); };
      const abort = () => { try { if (req && typeof req.abort === 'function') req.abort(); } catch (_) {} };
      timer = window.setTimeout(() => { abort(); gmNoteTimeout(url); finish(reject, new Error('timeout')); }, 20000);
      const headers = refererHeader(url);
      if (bytes > 0) headers.Range = 'bytes=0-' + (bytes - 1);
      try {
        req = GM_FN.request({
          method: 'GET',
          url,
          headers,
          responseType: 'blob',
          timeout: 20000,
          onreadystatechange: r => {
            if (settled || r.readyState !== 2 || !(bytes > 0) || r.status !== 200) return;
            const len = parseInt(rawHeader(r.responseHeaders, 'content-length') || '0', 10);
            if (!(len > 0 && len <= bytes * 1.2)) { abort(); finish(reject, new Error('Range ignored')); }
          },
          onload: r => {
            gmNoteOk(url);
            if (r.status < 200 || r.status >= 300) { finish(reject, new Error('HTTP ' + r.status)); return; }
            if (!r.response || !r.response.size) { finish(reject, new Error('empty answer')); return; }
            finish(resolve, r.response);
          },
          onerror: () => finish(reject, new Error('request failed')),
          ontimeout: () => { gmNoteTimeout(url); finish(reject, new Error('timeout')); },
          onabort: () => finish(reject, new Error('aborted'))
        });
      } catch (err) { finish(reject, err); }
    });
  }

  async function fetchBlobSimple(url) {
    if (!NATIVE.fetch) throw new Error('no fetch');
    const res = await NATIVE.fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.blob();
  }

  async function blobImageToCanvas(blob) {
    let bmp = null;
    try { bmp = await createImageBitmap(blob); } catch (_) { bmp = null; }
    if (bmp) {
      const c = scaledCanvas(bmp, bmp.width, bmp.height);
      try { bmp.close(); } catch (_) {}
      return c;
    }
    return new Promise(resolve => {
      let href = '';
      try { href = URL.createObjectURL(blob); } catch (_) { resolve(null); return; }
      const img = new Image();
      img.onload = () => { let c = null; try { c = scaledCanvas(img, img.naturalWidth, img.naturalHeight); } catch (_) {} try { URL.revokeObjectURL(href); } catch (_) {} resolve(c); };
      img.onerror = () => { try { URL.revokeObjectURL(href); } catch (_) {} resolve(null); };
      img.src = href;
    });
  }

  /** The picture loaded with CORS ("anonymous"): readable when the other host sends Access-Control-Allow-Origin, an error otherwise. */
  function corsImageToCanvas(url) {
    return new Promise(resolve => {
      let done = false;
      const img = new Image();
      const finish = c => { if (done) return; done = true; window.clearTimeout(timer); resolve(c); };
      const timer = window.setTimeout(() => finish(null), 10000);
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        let c = null;
        try { c = scaledCanvas(img, img.naturalWidth, img.naturalHeight); if (canvasState(c) === 'unknown') c = null; } catch (_) { c = null; }
        finish(c);
      };
      img.onerror = () => finish(null);
      img.src = url;
    });
  }

  /**
   * A frame a little into the video, drawn from a detached element of our own (never the page's video). `cors` loads the
   * address with CORS so the canvas stays readable; otherwise the source is a same-origin blob. The frame is taken after the
   * seek; when the browser has not painted it (Firefox for Android hands out an empty surface) the element is played muted
   * for a moment and the first presented frame is taken (requestVideoFrameCallback where it exists).
   */
  function videoToCanvas(src, opts) {
    return new Promise(resolve => {
      let video = null;
      let done = false;
      let timer = 0;
      let tries = 0;
      let playing = false;
      const finish = canvas => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        try { video.pause(); } catch (_) {}
        try { video.removeAttribute('src'); NATIVE.load.call(video); } catch (_) {}
        if (opts.revoke) { try { opts.revoke(); } catch (_) {} }
        resolve(canvas);
      };
      try {
        video = document.createElement('video');
        unsafeVideos.add(video);          // our own lock must not touch this element
        if (opts.cors) video.crossOrigin = 'anonymous';
        video.muted = true;
        video.defaultMuted = true;
        video.playsInline = true;
        // v3.8.3: preload='metadata' everywhere (desktop used 'auto' and could read a large part of the file)
        video.preload = 'metadata';
        const grab = () => {
          if (done || !(video.videoWidth > 0)) return false;
          let c = null;
          try { c = scaledCanvas(video, video.videoWidth, video.videoHeight); } catch (_) { return false; }
          const st = canvasState(c);
          if (st === 'blank' || st === 'unknown') return false;
          finish(c);
          return true;
        };
        const watchFrames = () => {
          if (done) return;
          const tick = () => { if (!done && !grab()) schedule(); };
          const schedule = () => { if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tick); else window.setTimeout(tick, 250); };
          schedule();
        };
        const viaPlay = () => {
          if (playing) return false;
          playing = true;
          try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch (_) { return false; }
          watchFrames();
          return true;
        };
        video.addEventListener('loadeddata', () => {
          const d = Number.isFinite(video.duration) ? video.duration : 0;
          try { video.currentTime = Math.max(0.2, Math.min(1.5, d * 0.05)); } catch (_) { if (!grab() && !viaPlay()) finish(null); }
        }, { once: true });
        video.addEventListener('seeked', () => {
          if (grab()) return;
          if (viaPlay()) return;
          if (++tries > 3) { finish(null); return; }
          try { video.currentTime = video.currentTime + 1; } catch (_) { finish(null); }
        });
        video.addEventListener('error', () => finish(null), { once: true });
        timer = window.setTimeout(() => finish(null), opts.timeout || 15000);
        video.src = src;
      } catch (_) { finish(null); }
    });
  }

  /** The first bytes held in a same-origin blob (readable canvas). Faststart (moov first) files only. */
  function blobVideoToCanvas(blob, origin) {
    let href = '';
    try {
      const type = /^video\//.test(blob.type || '') ? blob.type : mimeOfVideo(origin);
      href = URL.createObjectURL(new Blob([blob], { type }));
    } catch (_) { return Promise.resolve(null); }
    return videoToCanvas(href, { revoke: () => URL.revokeObjectURL(href), timeout: 15000 });
  }

  async function rescueJob(job) {   // v3.8.4: the automatic lock-card lookup has its own engine (15d); this one serves opened videos
    const old = thumbCache.get(job.key);
    if (old && old.url && !old.remote) return;                                   // a persistent one exists already
    if (old && old.kind === 'poster' && !old.remote && job.kind !== 'poster') return;
    const why = [];
    let canvas = null;
    if (job.kind === 'poster') {
      canvas = await corsImageToCanvas(job.origin);
      if (!canvas && !isCrossOrigin(job.origin)) { try { canvas = await blobImageToCanvas(await fetchBlobSimple(job.origin)); } catch (e) { why.push('fetch: ' + errCode(e)); } }
      if (!canvas && GM_FN.request && !gmHostBlocked(job.origin)) { try { canvas = await blobImageToCanvas(await gmGetBlob(job.origin, 0)); } catch (e) { why.push('manager: ' + errCode(e)); } }
    } else {
      // v3.8.5: the Auto engine first (index + one key frame, decoded without the <video> element): works where video frames come out blank
      if (!thumbsBlocked() && /^https?:/i.test(job.origin)) {
        const ctl = new AbortController();
        const timer = window.setTimeout(() => ctl.abort(), TA_TOTAL_MS);
        try { canvas = (await taJob(job.origin, ctl.signal)).canvas; } catch (e) { why.push('engine: ' + errCode(e)); } finally { window.clearTimeout(timer); }
      }
      // v3.6.7 fix: three-stage fallback for frame rescue (matching live preview: cors -> blob -> plain)
      // 1. CORS video (crossOrigin=anonymous) - works when host allows it
      if (!canvas) { try { canvas = await videoToCanvas(job.origin, { cors: true, timeout: 10000 }); } catch (e) { why.push('cors: ' + errCode(e)); } }
      // 2. GM blob video - works cross-origin via Tampermonkey
      if (!canvas && GM_FN.request && !gmHostBlocked(job.origin)) {
        try { canvas = await blobVideoToCanvas(await gmGetBlob(job.origin, THUMB_VIDEO_BYTES), job.origin); } catch (e) { why.push('manager: ' + errCode(e)); }
      }
      // 3. Plain video (no CORS) - last resort, canvas will be tainted but live preview can still show it
      if (!canvas) {
        try { canvas = await videoToCanvas(job.origin, { cors: false, timeout: 10000 }); } catch (e) { why.push('plain: ' + errCode(e)); }
      }
    }
    if (canvas && canvasState(canvas) !== 'blank') {
      let url = '';
      try { url = canvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY); } catch (_) { url = ''; }
      if (url && /^data:image\//.test(url)) {
        const current = thumbCache.get(job.key);
        if (!(current && current.url && !current.remote) && !(current && current.kind === 'poster' && !current.remote && job.kind !== 'poster')) {
          commitThumb(job.key, url, null, job.kind, false);
          thumbStats.rescued++;
        }
        return;
      }
    }
    thumbStats.failed++;
    thumbFailed.add(job.key);
    diagNote('thumb', job.origin, why.join(' | ') || 'no usable picture');
    if (job.kind === 'poster' && !thumbCache.has(job.key)) commitThumb(job.key, job.origin, null, 'poster', true);   // a poster is shown by address at least
    else queueRowUpdate();
  }

  function pumpRescue() {
    if (rescueBusy || !rescueQueue.length) return;
    const job = rescueQueue.shift();
    rescueBusy = true;
    rescueJob(job).catch(err => diagNote('thumb', job.origin, err)).then(() => {
      rescueBusy = false;
      window.setTimeout(pumpRescue, 250);
    });
  }

  function queueRescue(key, kind, origin, fallback) {
    if (!key || !origin || !/^https?:/i.test(origin)) return;
    if (kind === 'poster' && thumbsBlocked()) { if (!thumbCache.has(key)) commitThumb(key, origin, null, 'poster', true); return; }
    // v3.6.7 fix: allow frame rescues on Android even when thumbsBlocked() - the GM blob route
    // can fetch readable bytes cross-origin and persist to savedThumbs (IndexedDB), surviving refresh.
    // Only block poster rescues when thumbsBlocked (poster is shown by address).
    // The old check `if (kind === 'frame' && thumbsBlocked()) return;` incorrectly prevented Android frame rescues.
    const tag = kind + ':' + key;
    if (rescueTried.has(tag) || rescueCount >= RESCUE_CAP) return;
    rescueTried.add(tag);
    rescueCount++;
    rescueQueue.push({ key, kind, origin, fallback: fallback || '' });
    pumpRescue();
  }

  const H264_CT = {
    ctl: [1,0,0,0,6,2,0,0,8,6,3,0,9,8,7,5,10,9,8,6,11,10,9,7,13,11,10,8,13,13,11,9,13,13,13,10,14,14,13,11,14,14,14,13,15,15,14,14,15,15,15,14,16,15,15,15,16,16,16,15,16,16,16,16,16,16,16,16,2,0,0,0,6,2,0,0,6,5,3,0,7,6,6,4,8,6,6,4,8,7,7,5,9,8,8,6,11,9,9,6,11,11,11,7,12,11,11,9,12,12,12,11,12,12,12,11,13,13,13,12,13,13,13,13,13,14,13,13,14,14,14,13,14,14,14,14,4,0,0,0,6,4,0,0,6,5,4,0,6,5,5,4,7,5,5,4,7,5,5,4,7,6,6,4,7,6,6,4,8,7,7,5,8,8,7,6,9,8,8,7,9,9,8,8,9,9,9,8,10,9,9,9,10,10,10,10,10,10,10,10,10,10,10,10,6,0,0,0,6,6,0,0,6,6,6,0,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6], ctb: [1,0,0,0,5,1,0,0,7,4,1,0,7,6,5,3,7,6,5,3,7,6,5,4,15,6,5,4,11,14,5,4,8,10,13,4,15,14,9,4,11,10,13,12,15,14,9,12,11,10,13,8,15,1,9,12,11,14,13,8,7,10,9,12,4,6,5,8,3,0,0,0,11,2,0,0,7,7,3,0,7,10,9,5,7,6,5,4,4,6,5,6,7,6,5,8,15,6,5,4,11,14,13,4,15,10,9,4,11,14,13,12,8,10,9,8,15,14,13,12,11,10,9,12,7,11,6,8,9,8,10,1,7,6,5,4,15,0,0,0,15,14,0,0,11,15,13,0,8,12,14,12,15,10,11,11,11,8,9,10,9,14,13,9,8,10,9,8,15,14,13,13,11,14,10,12,15,10,13,12,11,14,9,12,8,10,13,8,13,7,9,12,9,12,11,10,5,8,7,6,1,4,3,2,3,0,0,0,0,1,0,0,4,5,6,0,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63], cdl: [2,0,0,0,6,1,0,0,6,6,3,0,6,7,7,6,6,8,8,7], cdb: [1,0,0,0,7,1,0,0,4,6,1,0,3,3,2,5,2,3,2,0],
    tzl: [1,3,3,4,4,5,5,6,6,7,7,8,8,9,9,9,3,3,3,3,3,4,4,4,4,5,5,6,6,6,6,4,3,3,3,4,4,3,3,4,5,5,6,5,6,5,3,4,4,3,3,3,4,3,4,5,5,5,4,4,4,3,3,3,3,3,4,5,4,5,6,5,3,3,3,3,3,3,4,3,6,6,5,3,3,3,2,3,4,3,6,6,4,5,3,2,2,3,3,6,6,6,4,2,2,3,2,5,5,5,3,2,2,2,4,4,4,3,3,1,3,4,4,2,1,3,3,3,1,2,2,2,1,1,1], tzb: [1,3,2,3,2,3,2,3,2,3,2,3,2,3,2,1,7,6,5,4,3,5,4,3,2,3,2,3,2,1,0,5,7,6,5,4,3,4,3,2,3,2,1,1,0,3,7,5,4,6,5,4,3,3,2,2,1,0,5,4,3,7,6,5,4,3,2,1,1,0,1,1,7,6,5,4,3,2,1,1,0,1,1,5,4,3,3,2,1,1,0,1,1,1,3,3,2,2,1,0,1,0,1,3,2,1,1,1,1,0,1,3,2,1,1,0,1,1,2,1,3,0,1,1,1,1,0,1,1,1,0,1,1,0,1], cdzl: [1,2,3,3,1,2,2,0,1,1,0,0], cdzb: [1,1,1,0,1,1,0,0,1,0,0,0], rl: [1,1,1,2,2,2,2,2,2,2,2,2,3,3,2,2,3,3,3,3,2,3,3,3,3,3,3,3,3,3,3,3,3,3,4,5,6,7,8,9,10,11], rb: [1,0,1,1,0,3,2,1,0,3,2,1,1,0,3,2,3,2,1,0,3,0,1,3,2,5,4,7,6,5,4,3,2,1,1,1,1,1,1,1,1,1],
    lps: [128,176,208,240,128,167,197,227,128,158,187,216,123,150,178,205,116,142,169,195,111,135,160,185,105,128,152,175,100,122,144,166,95,116,137,158,90,110,130,150,85,104,123,142,81,99,117,135,77,94,111,128,73,89,105,122,69,85,100,116,66,80,95,110,62,76,90,104,59,72,86,99,56,69,81,94,53,65,77,89,51,62,73,85,48,59,69,80,46,56,66,76,43,53,63,72,41,50,59,69,39,48,56,65,37,45,54,62,35,43,51,59,33,41,48,56,32,39,46,53,30,37,43,50,29,35,41,48,27,33,39,45,26,31,37,43,24,30,35,41,23,28,33,39,22,27,32,37,21,26,30,35,20,24,29,33,19,23,27,31,18,22,26,30,17,21,25,28,16,20,23,27,15,19,22,25,14,18,21,24,14,17,20,23,13,16,19,22,12,15,18,21,12,14,17,20,11,14,16,19,11,13,15,18,10,12,15,17,10,12,14,16,9,11,13,15,9,11,12,14,8,10,12,14,8,9,11,13,7,9,11,12,7,9,10,12,7,8,10,11,6,8,9,11,6,7,9,10,6,7,8,9,2,2,2,2],
    init: [20,-15,2,54,3,74,20,-15,2,54,3,74,-28,127,-23,104,-6,53,-1,54,7,51,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,41,0,63,0,63,0,63,-9,83,4,86,0,97,-7,72,13,41,3,62,0,11,1,55,0,69,-17,127,-13,102,0,82,-7,74,-21,107,-27,127,-31,127,-24,127,-18,95,-27,127,-21,114,-30,127,-17,123,-12,115,-16,122,-11,115,-12,63,-2,68,-15,84,-13,104,-3,70,-8,93,-10,90,-30,127,-1,74,-6,97,-7,91,-20,127,-4,56,-5,82,-7,76,-22,125,-7,93,-11,87,-3,77,-5,71,-4,63,-4,68,-12,84,-7,62,-7,65,8,61,5,56,-2,66,1,64,0,61,-2,78,1,50,7,52,10,35,0,44,11,38,1,45,0,46,5,44,31,17,1,51,7,50,28,19,16,33,14,62,-13,108,-15,100,-13,101,-13,91,-12,94,-10,88,-16,84,-10,86,-7,83,-13,87,-19,94,1,70,0,72,-5,74,18,59,-8,102,-15,100,0,95,-4,75,2,72,-11,75,-3,71,15,46,-13,69,0,62,0,65,21,37,-15,72,9,57,16,54,0,62,12,72,24,0,15,9,8,25,13,18,15,9,13,19,10,37,12,18,6,29,20,33,15,30,4,45,1,58,0,62,7,61,12,38,11,45,15,39,11,42,13,44,16,45,12,41,10,49,30,34,18,42,10,55,17,51,17,46,0,89,26,-19,22,-17,26,-17,30,-25,28,-20,33,-23,37,-27,33,-23,40,-28,38,-17,33,-11,40,-15,41,-6,38,1,41,17,30,-6,27,3,26,22,37,-16,35,-4,38,-8,38,-3,37,3,38,5,42,0,35,16,39,22,14,48,27,37,21,60,12,68,2,97,-3,71,-6,42,-5,50,-3,54,-2,62,0,58,1,63,-2,72,-1,74,-9,91,-5,67,-5,27,-3,39,-2,44,0,46,-16,64,-8,68,-10,78,-6,77,-10,86,-12,92,-15,55,-10,60,-6,62,-4,65,-12,73,-8,76,-7,80,-9,88,-17,110,-11,97,-20,84,-11,79,-6,73,-4,74,-13,86,-13,96,-11,97,-19,117,-8,78,-5,33,-4,48,-2,53,-3,62,-13,71,-10,79,-12,86,-13,90,-14,97,0,0,-6,93,-6,84,-8,79,0,66,-1,71,0,62,-2,60,-2,59,-5,75,-3,62,-4,58,-9,66,-1,79,0,71,3,68,10,44,-7,62,15,36,14,40,16,27,12,29,1,44,20,36,18,32,5,42,1,48,10,62,17,46,9,64,-12,104,-11,97,-16,96,-7,88,-8,85,-7,85,-9,85,-13,88,4,66,-3,77,-3,76,-6,76,10,58,-1,76,-1,83,-7,99,-14,95,2,95,0,76,-5,74,0,70,-11,75,1,68,0,65,-14,73,3,62,4,62,-1,68,-13,75,11,55,5,64,12,70,15,6,6,19,7,16,12,14,18,13,13,11,13,15,15,16,12,23,13,23,15,20,14,26,14,44,17,40,17,47,24,17,21,21,25,22,31,27,22,29,19,35,14,50,10,57,7,63,-2,77,-4,82,-3,94,9,69,-12,109,36,-35,36,-34,32,-26,37,-30,44,-32,34,-18,34,-15,40,-15,33,-7,35,-5,33,0,38,2,33,13,23,35,13,58,29,-3,26,0,22,30,31,-7,35,-15,34,-3,34,3,36,-1,34,5,32,11,35,5,34,12,39,11,30,29,34,26,29,39,19,66,31,21,31,31,25,50,-17,120,-20,112,-18,114,-11,85,-15,92,-14,89,-26,71,-15,81,-14,80,0,68,-14,70,-24,56,-23,68,-24,50,-11,74,23,-13,26,-13,40,-15,49,-14,44,3,45,6,44,34,33,54,19,82,-3,75,-1,23,1,34,1,43,0,54,-2,55,0,61,1,64,0,68,-9,92,-14,106,-13,97,-15,90,-12,90,-18,88,-10,73,-9,79,-14,86,-10,73,-10,70,-10,69,-5,66,-9,64,-5,58,2,59,21,-10,24,-11,28,-8,28,-1,29,3,29,9,35,20,29,36,14,67,-17,123,-12,115,-16,122,-11,115,-12,63,-2,68,-15,84,-13,104,-3,70,-8,93,-10,90,-30,127,-17,123,-12,115,-16,122,-11,115,-12,63,-2,68,-15,84,-13,104,-3,70,-8,93,-10,90,-30,127,-7,93,-11,87,-3,77,-5,71,-4,63,-4,68,-12,84,-7,62,-7,65,8,61,5,56,-2,66,1,64,0,61,-2,78,1,50,7,52,10,35,0,44,11,38,1,45,0,46,5,44,31,17,1,51,7,50,28,19,16,33,14,62,-13,108,-15,100,-13,101,-13,91,-12,94,-10,88,-16,84,-10,86,-7,83,-13,87,-19,94,1,70,0,72,-5,74,18,59,-7,93,-11,87,-3,77,-5,71,-4,63,-4,68,-12,84,-7,62,-7,65,8,61,5,56,-2,66,1,64,0,61,-2,78,1,50,7,52,10,35,0,44,11,38,1,45,0,46,5,44,31,17,1,51,7,50,28,19,16,33,14,62,-13,108,-15,100,-13,101,-13,91,-12,94,-10,88,-16,84,-10,86,-7,83,-13,87,-19,94,1,70,0,72,-5,74,18,59,24,0,15,9,8,25,13,18,15,9,13,19,10,37,12,18,6,29,20,33,15,30,4,45,1,58,0,62,7,61,12,38,11,45,15,39,11,42,13,44,16,45,12,41,10,49,30,34,18,42,10,55,17,51,17,46,0,89,26,-19,22,-17,26,-17,30,-25,28,-20,33,-23,37,-27,33,-23,40,-28,38,-17,33,-11,40,-15,41,-6,38,1,41,17,24,0,15,9,8,25,13,18,15,9,13,19,10,37,12,18,6,29,20,33,15,30,4,45,1,58,0,62,7,61,12,38,11,45,15,39,11,42,13,44,16,45,12,41,10,49,30,34,18,42,10,55,17,51,17,46,0,89,26,-19,22,-17,26,-17,30,-25,28,-20,33,-23,37,-27,33,-23,40,-28,38,-17,33,-11,40,-15,41,-6,38,1,41,17,-17,120,-20,112,-18,114,-11,85,-15,92,-14,89,-26,71,-15,81,-14,80,0,68,-14,70,-24,56,-23,68,-24,50,-11,74,-14,106,-13,97,-15,90,-12,90,-18,88,-10,73,-9,79,-14,86,-10,73,-10,70,-10,69,-5,66,-9,64,-5,58,2,59,23,-13,26,-13,40,-15,49,-14,44,3,45,6,44,34,33,54,19,82,21,-10,24,-11,28,-8,28,-1,29,3,29,9,35,20,29,36,14,67,-3,75,-1,23,1,34,1,43,0,54,-2,55,0,61,1,64,0,68,-9,92,-17,120,-20,112,-18,114,-11,85,-15,92,-14,89,-26,71,-15,81,-14,80,0,68,-14,70,-24,56,-23,68,-24,50,-11,74,-14,106,-13,97,-15,90,-12,90,-18,88,-10,73,-9,79,-14,86,-10,73,-10,70,-10,69,-5,66,-9,64,-5,58,2,59,23,-13,26,-13,40,-15,49,-14,44,3,45,6,44,34,33,54,19,82,21,-10,24,-11,28,-8,28,-1,29,3,29,9,35,20,29,36,14,67,-3,75,-1,23,1,34,1,43,0,54,-2,55,0,61,1,64,0,68,-9,92,-6,93,-6,84,-8,79,0,66,-1,71,0,62,-2,60,-2,59,-5,75,-3,62,-4,58,-9,66,-1,79,0,71,3,68,10,44,-7,62,15,36,14,40,16,27,12,29,1,44,20,36,18,32,5,42,1,48,10,62,17,46,9,64,-12,104,-11,97,-16,96,-7,88,-8,85,-7,85,-9,85,-13,88,4,66,-3,77,-3,76,-6,76,10,58,-1,76,-1,83,-6,93,-6,84,-8,79,0,66,-1,71,0,62,-2,60,-2,59,-5,75,-3,62,-4,58,-9,66,-1,79,0,71,3,68,10,44,-7,62,15,36,14,40,16,27,12,29,1,44,20,36,18,32,5,42,1,48,10,62,17,46,9,64,-12,104,-11,97,-16,96,-7,88,-8,85,-7,85,-9,85,-13,88,4,66,-3,77,-3,76,-6,76,10,58,-1,76,-1,83,15,6,6,19,7,16,12,14,18,13,13,11,13,15,15,16,12,23,13,23,15,20,14,26,14,44,17,40,17,47,24,17,21,21,25,22,31,27,22,29,19,35,14,50,10,57,7,63,-2,77,-4,82,-3,94,9,69,-12,109,36,-35,36,-34,32,-26,37,-30,44,-32,34,-18,34,-15,40,-15,33,-7,35,-5,33,0,38,2,33,13,23,35,13,58,15,6,6,19,7,16,12,14,18,13,13,11,13,15,15,16,12,23,13,23,15,20,14,26,14,44,17,40,17,47,24,17,21,21,25,22,31,27,22,29,19,35,14,50,10,57,7,63,-2,77,-4,82,-3,94,9,69,-12,109,36,-35,36,-34,32,-26,37,-30,44,-32,34,-18,34,-15,40,-15,33,-7,35,-5,33,0,38,2,33,13,23,35,13,58,-3,71,-6,42,-5,50,-3,54,-2,62,0,58,1,63,-2,72,-1,74,-9,91,-5,67,-5,27,-3,39,-2,44,0,46,-16,64,-8,68,-10,78,-6,77,-10,86,-12,92,-15,55,-10,60,-6,62,-4,65,-12,73,-8,76,-7,80,-9,88,-17,110,-3,71,-6,42,-5,50,-3,54,-2,62,0,58,1,63,-2,72,-1,74,-9,91,-5,67,-5,27,-3,39,-2,44,0,46,-16,64,-8,68,-10,78,-6,77,-10,86,-12,92,-15,55,-10,60,-6,62,-4,65,-12,73,-8,76,-7,80,-9,88,-17,110,-3,70,-8,93,-10,90,-30,127,-3,70,-8,93,-10,90,-30,127,-3,70,-8,93,-10,90,-30,127],
    last8: [0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,5,5,5,5,6,6,6,6,7,7,7,7,8,8,8], sig8: [0,1,2,3,4,5,5,4,4,3,3,4,4,4,5,5,4,4,4,4,3,3,6,7,7,7,8,9,10,9,8,7,7,6,11,12,13,11,6,7,8,9,14,10,9,8,6,11,12,13,11,6,9,14,10,9,11,12,13,11,14,10,12]
  };

  /* ======================================================================
   * 15e. Software H.264 decoder for ONE intra picture (v3.8.5)
   *   For browsers that can neither decode a key frame with WebCodecs nor hand a video frame to a canvas (Firefox for Android:
   *   no WebCodecs, hardware-decoded <video> frames come out blank). The key frame is decoded in plain JavaScript, so it does not
   *   depend on the browser's video stack at all.
   *   Supported: baseline / main / high, CAVLC and CABAC, I slices (I4x4, I8x8, I16x16, I_PCM), 8 bit 4:2:0, progressive, several slices.
   *   Not supported (-> next route): interlaced, 4:2:2 / 4:4:4, > 8 bit, scaling matrices, slice groups, lossless.
   *   The in-loop deblocking filter is skipped on purpose: the picture ends up as a ~240 px thumbnail where it cannot be seen.
   * ==================================================================== */

  function h264Vlc(lens, bits, from, count) {
    const m = new Map();
    for (let i = 0; i < count; i++) if (lens[from + i] > 0) m.set(lens[from + i] * 65536 + bits[from + i], i);
    return m;
  }
  const h264Tab = (() => {
    const C = H264_CT, t = {};
    t.coeff = [0, 1, 2, 3].map(k => h264Vlc(C.ctl, C.ctb, k * 68, 68));       // value = totalCoeff * 4 + trailingOnes
    t.cdc = h264Vlc(C.cdl, C.cdb, 0, 20);
    t.tz = []; let off = 0;
    for (let r = 0; r < 15; r++) { t.tz.push(h264Vlc(C.tzl, C.tzb, off, 16 - r)); off += 16 - r; }
    t.cdtz = [0, 1, 2].map(r => h264Vlc(C.cdzl, C.cdzb, r * 4, 4));
    t.run = []; off = 0;
    for (let r = 0; r < 7; r++) { const n = r < 6 ? r + 2 : 15; t.run.push(h264Vlc(C.rl, C.rb, off, n)); off += n; }
    return t;
  })();

  const H264_ZZ4 = [0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15];
  const H264_ZZ8 = (() => {
    const out = [];
    for (let s = 0; s < 15; s++) {
      if (s % 2) for (let y = Math.max(0, s - 7); y <= Math.min(s, 7); y++) out.push(y * 8 + (s - y));
      else for (let x = Math.max(0, s - 7); x <= Math.min(s, 7); x++) out.push((s - x) * 8 + x);
    }
    return out;
  })();
  const H264_V4 = [[10, 16, 13], [11, 18, 14], [13, 20, 16], [14, 23, 18], [16, 25, 20], [18, 29, 23]];
  const H264_V8 = [[20, 18, 32, 19, 25, 24], [22, 19, 35, 21, 28, 26], [26, 23, 42, 24, 33, 31], [28, 25, 45, 26, 35, 33], [32, 28, 51, 30, 40, 38], [36, 32, 58, 34, 46, 43]];
  const H264_QPC = [29, 30, 31, 32, 32, 33, 34, 34, 35, 35, 36, 36, 37, 37, 37, 38, 38, 38, 39, 39, 39, 39];
  const H264_CBP_INTRA = [47, 31, 15, 0, 23, 27, 29, 30, 7, 11, 13, 14, 39, 43, 45, 46, 16, 3, 5, 10, 12, 19, 21, 26, 28, 35, 37, 42, 44, 1, 2, 4, 8, 17, 18, 20, 24, 6, 9, 22, 25, 32, 33, 34, 36, 40, 38, 41];
  const H264_TLPS = [0, 0, 1, 2, 2, 4, 4, 5, 6, 7, 8, 9, 9, 11, 11, 12, 13, 13, 15, 15, 16, 16, 18, 18, 19, 19, 21, 21, 22, 22, 23, 24, 24, 25, 26, 26, 27, 27, 28, 29, 29, 30, 30, 30, 31, 32, 32, 33, 33, 33, 34, 34, 35, 35, 35, 36, 36, 36, 37, 37, 37, 38, 38, 63];
  const H264_BLK_X = [0, 1, 0, 1, 2, 3, 2, 3, 0, 1, 0, 1, 2, 3, 2, 3];       // 4x4 block index -> column / row (in 4x4 units)
  const H264_BLK_Y = [0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3];
  const H264_BLK_AT = (() => { const a = new Array(16); for (let i = 0; i < 16; i++) a[H264_BLK_Y[i] * 4 + H264_BLK_X[i]] = i; return a; })();

  function h264Fail(text) { const e = new Error(text); e.h264 = true; return e; }

  /** NAL payload without the emulation prevention bytes (00 00 03 -> 00 00). */
  function h264Unescape(src, start, end) {
    const out = new Uint8Array(end - start);
    let n = 0, zeros = 0;
    for (let i = start; i < end; i++) {
      const b = src[i];
      if (zeros >= 2 && b === 3) { zeros = 0; continue; }
      out[n++] = b;
      zeros = b === 0 ? zeros + 1 : 0;
    }
    return out.subarray(0, n);
  }

  class H264Bits {
    constructor(data) { this.d = data; this.p = 0; this.n = data.length * 8; }
    bit() { const p = this.p++; return p < this.n ? (this.d[p >> 3] >> (7 - (p & 7))) & 1 : 0; }
    bits(k) { let v = 0; for (let i = 0; i < k; i++) v = v * 2 + this.bit(); return v; }
    ue() { let z = 0; while (!this.bit()) { if (++z > 32 || this.p >= this.n) throw h264Fail('bad exp-golomb'); } return z ? (Math.pow(2, z) - 1 + this.bits(z)) : 0; }
    se() { const k = this.ue(); return k & 1 ? (k + 1) / 2 : -(k / 2); }
    more() {                                                    // more_rbsp_data()
      let last = this.n - 1;
      while (last >= 0 && !((this.d[last >> 3] >> (7 - (last & 7))) & 1)) last--;
      return this.p < last;
    }
    align() { this.p = (this.p + 7) & ~7; }
  }

  function h264ParseSps(rbsp) {
    const r = new H264Bits(rbsp);
    const s = {};
    s.profile = r.bits(8); r.bits(8); s.level = r.bits(8);
    r.ue();                                                  // sps id
    s.chroma = 1;
    if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(s.profile)) {
      s.chroma = r.ue();
      if (s.chroma === 3) { if (r.bit()) throw h264Fail('separate colour planes'); }
      if (r.ue() !== 0 || r.ue() !== 0) throw h264Fail('bit depth > 8');
      if (r.bit()) throw h264Fail('lossless transform bypass');
      if (r.bit()) throw h264Fail('scaling matrices');
    }
    if (s.chroma !== 1) throw h264Fail('chroma format ' + s.chroma);
    s.log2MaxFrameNum = r.ue() + 4;
    s.pocType = r.ue();
    if (s.pocType === 0) s.log2MaxPocLsb = r.ue() + 4;
    else if (s.pocType === 1) {
      s.deltaPicOrderAlwaysZero = r.bit(); r.se(); r.se();
      const n = r.ue(); for (let i = 0; i < n; i++) r.se();
    }
    r.ue(); r.bit();                                         // max ref frames, gaps
    s.mbW = r.ue() + 1;
    s.mbH = r.ue() + 1;
    s.frameMbsOnly = r.bit();
    if (!s.frameMbsOnly) throw h264Fail('interlaced');
    r.bit();                                                 // direct_8x8_inference
    s.crop = [0, 0, 0, 0];
    if (r.bit()) s.crop = [r.ue(), r.ue(), r.ue(), r.ue()];  // left right top bottom (units of 2 samples)
    return s;
  }

  function h264ParsePps(rbsp) {
    const r = new H264Bits(rbsp);
    const p = {};
    p.id = r.ue(); p.spsId = r.ue();
    p.cabac = r.bit();
    p.bottomFieldPicOrder = r.bit();
    if (r.ue() > 0) throw h264Fail('slice groups');
    r.ue(); r.ue(); r.bit(); r.bits(2);
    p.initQp = 26 + r.se();
    r.se();
    p.chromaQpOffset = r.se();
    p.deblockCtl = r.bit();
    p.constrainedIntra = r.bit();
    p.redundantPic = r.bit();
    p.t8x8 = 0;
    p.chromaQpOffset2 = p.chromaQpOffset;
    if (r.more()) {
      p.t8x8 = r.bit();
      if (r.bit()) throw h264Fail('picture scaling matrices');
      p.chromaQpOffset2 = r.se();
    }
    return p;
  }

  /** The decoder. `nals` = [{ type, ref, data(rbsp) }] of ONE picture, sps / pps parsed. Returns { w, h, y, u, v, strideY, strideC, crop }. */
  async function h264DecodeIntra(sps, ppsMap, slices, onProgress) {
    const mbW = sps.mbW, mbH = sps.mbH, nMb = mbW * mbH;
    if (mbW * mbH > 9000) throw h264Fail('picture too large for the software decoder');
    const sY = mbW * 16, sC = mbW * 8;
    const Y = new Uint8Array(sY * mbH * 16).fill(128), U = new Uint8Array(sC * mbH * 8).fill(128), V = new Uint8Array(sC * mbH * 8).fill(128);

    // per macroblock state
    const sliceOf = new Int32Array(nMb).fill(-1);
    const mbCls = new Uint8Array(nMb);            // 0 I_NxN, 1 I16x16, 2 I_PCM
    const t8 = new Uint8Array(nMb);
    const cpm = new Uint8Array(nMb);              // intra chroma pred mode
    const cbpA = new Uint8Array(nMb);             // luma bits 0-3, chroma bits 4-5
    const dcf = new Uint8Array(nMb);              // cabac DC flags: bit0 luma DC, bit1 Cb DC, bit2 Cr DC
    const modes = new Int8Array(nMb * 16);        // intra 4x4 / 8x8 pred modes (per 4x4 block)
    const nzY = new Uint8Array(nMb * 16);         // coefficients per luma 4x4 block (raster inside the MB: y*4+x)
    const nzC = new Uint8Array(nMb * 8);          // chroma AC: [cb 4][cr 4], raster 2x2

    const coef = new Int32Array(64), dcY = new Int32Array(16), tmp = new Int32Array(64);
    const top = new Int32Array(17), left = new Int32Array(9);
    let sliceNo = 0;

    for (const sl of slices) {
      const pps = ppsMap.get(sl.ppsId);
      if (!pps) throw h264Fail('slice without pps');
      const r = sl.r;
      const cabacOn = !!pps.cabac;
      const qpOffC = [pps.chromaQpOffset, pps.chromaQpOffset2];
      let mbAddr = sl.firstMb;
      let qp = sl.qp, lastDqp = 0;
      sliceNo++;

      // ---- CABAC engine (bit exact, 9 bit offset register) ----
      let cr = 0, co = 0;
      const cst = new Uint8Array(1024), cmp = new Uint8Array(1024);
      const rb = () => r.bit();
      const cabacInit = () => {
        cr = 510; co = 0;
        for (let i = 0; i < 9; i++) co = (co << 1) | r.bit();
      };
      const decide = ctx => {
        const st = cst[ctx];
        const rlps = H264_CT.lps[st * 4 + ((cr >> 6) & 3)];
        cr -= rlps;
        let b;
        if (co >= cr) {
          b = cmp[ctx] ^ 1; co -= cr; cr = rlps;
          if (st === 0) cmp[ctx] ^= 1;
          cst[ctx] = H264_TLPS[st];
        } else {
          b = cmp[ctx];
          if (st < 62) cst[ctx] = st + 1;
        }
        while (cr < 256) { cr <<= 1; co = (co << 1) | rb(); }
        return b;
      };
      const bypass = () => { co = (co << 1) | rb(); if (co >= cr) { co -= cr; return 1; } return 0; };
      const terminate = () => {
        cr -= 2;
        if (co >= cr) return 1;
        while (cr < 256) { cr <<= 1; co = (co << 1) | rb(); }
        return 0;
      };
      if (cabacOn) {
        r.align();                                    // cabac_alignment_one_bit
        const q = Math.max(0, Math.min(51, sl.qp));
        for (let i = 0; i < 1024; i++) {
          const m = H264_CT.init[2 * i], n = H264_CT.init[2 * i + 1];
          const pre = Math.max(1, Math.min(126, ((m * q) >> 4) + n));
          if (pre <= 63) { cst[i] = 63 - pre; cmp[i] = 0; } else { cst[i] = pre - 64; cmp[i] = 1; }
        }
        cabacInit();
      }

      // ---- helpers bound to this slice ----
      const avail = a => a >= 0 && a < nMb && sliceOf[a] === sliceNo;

      for (;;) {
        if (mbAddr >= nMb) break;
        const mbX = mbAddr % mbW, mbY = (mbAddr / mbW) | 0;
        const addrA = mbX > 0 ? mbAddr - 1 : -1, addrB = mbY > 0 ? mbAddr - mbW : -1;
        const addrC = mbY > 0 && mbX < mbW - 1 ? mbAddr - mbW + 1 : -1, addrD = mbY > 0 && mbX > 0 ? mbAddr - mbW - 1 : -1;
        const aA = avail(addrA), aB = avail(addrB), aC = avail(addrC), aD = avail(addrD);
        sliceOf[mbAddr] = sliceNo;

        // ---- mb_type ----
        let cls = 0, i16 = 0, cbpL = 0, cbpC = 0, pcm = false;
        if (cabacOn) {
          let ctx = 3 + (aA && mbCls[addrA] !== 0 ? 1 : 0) + (aB && mbCls[addrB] !== 0 ? 1 : 0);
          if (decide(ctx) === 0) cls = 0;
          else if (terminate()) { pcm = true; cls = 2; }
          else {
            let t = 1;
            t += 12 * decide(6);
            if (decide(7)) t += 4 + 4 * decide(8);
            t += 2 * decide(9);
            t += decide(10);
            cls = 1; i16 = t;
          }
        } else {
          const t = r.ue();
          if (t === 0) cls = 0;
          else if (t === 25) { pcm = true; cls = 2; }
          else if (t >= 1 && t <= 24) { cls = 1; i16 = t; }
          else throw h264Fail('mb_type ' + t + ' in an I slice');
        }
        mbCls[mbAddr] = cls;
        if (cls === 1) { cbpL = i16 >= 13 ? 15 : 0; cbpC = ((i16 - 1) >> 2) % 3; }

        const px = mbX * 16, py = mbY * 16;

        if (pcm) {
          r.align();
          for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) Y[(py + y) * sY + px + x] = r.bits(8);
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) U[(mbY * 8 + y) * sC + mbX * 8 + x] = r.bits(8);
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) V[(mbY * 8 + y) * sC + mbX * 8 + x] = r.bits(8);
          nzY.fill(16, mbAddr * 16, mbAddr * 16 + 16); nzC.fill(16, mbAddr * 8, mbAddr * 8 + 8);
          cbpA[mbAddr] = 0x2f; dcf[mbAddr] = 7; cpm[mbAddr] = 0; t8[mbAddr] = 0;
          modes.fill(2, mbAddr * 16, mbAddr * 16 + 16);
          lastDqp = 0;
          if (cabacOn) cabacInit();
        } else {
          // ---- transform size / prediction modes ----
          let use8 = 0;
          if (cls === 0 && pps.t8x8) {
            if (cabacOn) use8 = decide(399 + (aA && t8[addrA] ? 1 : 0) + (aB && t8[addrB] ? 1 : 0));
            else use8 = r.bit();
          }
          t8[mbAddr] = use8;
          const mb4 = mbAddr * 16;
          if (cls === 0) {
            const nBlk = use8 ? 4 : 16;
            for (let b = 0; b < nBlk; b++) {
              const bx = use8 ? (b & 1) * 2 : H264_BLK_X[b], by = use8 ? (b >> 1) * 2 : H264_BLK_Y[b];
              // neighbouring modes
              let mA = 2, mB = 2, dcPred = false;
              if (bx > 0) mA = modes[mb4 + by * 4 + bx - 1];
              else if (aA) mA = mbCls[addrA] === 0 ? modes[addrA * 16 + by * 4 + 3] : 2; else dcPred = true;
              if (by > 0) mB = modes[mb4 + (by - 1) * 4 + bx];
              else if (aB) mB = mbCls[addrB] === 0 ? modes[addrB * 16 + 12 + bx] : 2; else dcPred = true;
              const pred = dcPred ? 2 : Math.min(mA, mB);
              let mode;
              if (cabacOn) {
                if (decide(68)) mode = pred;
                else {
                  let m = decide(69); m += 2 * decide(69); m += 4 * decide(69);
                  mode = m + (m >= pred ? 1 : 0);
                }
              } else {
                if (r.bit()) mode = pred;
                else { const m = r.bits(3); mode = m + (m >= pred ? 1 : 0); }
              }
              if (use8) { modes[mb4 + by * 4 + bx] = mode; modes[mb4 + by * 4 + bx + 1] = mode; modes[mb4 + (by + 1) * 4 + bx] = mode; modes[mb4 + (by + 1) * 4 + bx + 1] = mode; }
              else modes[mb4 + by * 4 + bx] = mode;
            }
          } else modes.fill(2, mb4, mb4 + 16);

          // chroma pred mode
          let cpmode;
          if (cabacOn) {
            const ctx = 64 + (aA && cpm[addrA] ? 1 : 0) + (aB && cpm[addrB] ? 1 : 0);
            if (!decide(ctx)) cpmode = 0; else if (!decide(67)) cpmode = 1; else if (!decide(67)) cpmode = 2; else cpmode = 3;
          } else cpmode = r.ue();
          if (cpmode > 3) throw h264Fail('chroma pred mode');
          cpm[mbAddr] = cpmode;

          // coded block pattern
          if (cls === 0) {
            if (cabacOn) {
              const la = aA ? cbpA[addrA] : 0x0f, lb = aB ? cbpA[addrB] : 0x0f;
              let c = 0, ctx;
              // b8 0: A = left MB bit 1, B = top MB bit 2
              ctx = (((la >> 1) & 1) ? 0 : 1) + 2 * (((lb >> 2) & 1) ? 0 : 1); c += decide(73 + ctx);
              ctx = ((c & 1) ? 0 : 1) + 2 * (((lb >> 3) & 1) ? 0 : 1); c += decide(73 + ctx) << 1;
              ctx = (((la >> 3) & 1) ? 0 : 1) + 2 * ((c & 1) ? 0 : 1); c += decide(73 + ctx) << 2;
              ctx = ((c & 4) ? 0 : 1) + 2 * ((c & 2) ? 0 : 1); c += decide(73 + ctx) << 3;
              cbpL = c;
              const ca = aA ? (cbpA[addrA] >> 4) & 3 : 0, cb = aB ? (cbpA[addrB] >> 4) & 3 : 0;
              ctx = (ca > 0 ? 1 : 0) + (cb > 0 ? 2 : 0);
              if (!decide(77 + ctx)) cbpC = 0;
              else { ctx = 4 + (ca === 2 ? 1 : 0) + (cb === 2 ? 2 : 0); cbpC = 1 + decide(77 + ctx); }
            } else {
              const k = r.ue();
              if (k > 47) throw h264Fail('cbp');
              const c = H264_CBP_INTRA[k];
              cbpL = c & 15; cbpC = c >> 4;
            }
          }
          cbpA[mbAddr] = cbpL | (cbpC << 4);
          dcf[mbAddr] = 0;
          nzY.fill(0, mbAddr * 16, mbAddr * 16 + 16); nzC.fill(0, mbAddr * 8, mbAddr * 8 + 8);

          // qp delta
          if (cbpL > 0 || cbpC > 0 || cls === 1) {
            let d = 0;
            if (cabacOn) {
              if (decide(60 + (lastDqp !== 0 ? 1 : 0))) {
                let v = 1, ctx = 2;
                while (decide(60 + ctx)) { ctx = 3; if (++v > 104) throw h264Fail('qp delta'); }
                d = v & 1 ? (v + 1) >> 1 : -((v + 1) >> 1);
              }
            } else d = r.se();
            lastDqp = d;
            qp = (qp + d + 52) % 52;
          } else lastDqp = 0;

          // ---- residual + reconstruction ----
          const qpc = [0, 1].map(i => { const q = Math.max(0, Math.min(51, qp + qpOffC[i])); return q < 30 ? q : H264_QPC[q - 30]; });
          h264Mb({ r, cabacOn, decide, bypass, cst, cmp }, {
            Y, U, V, sY, sC, mbAddr, mbX, mbY, cls, i16, cbpL, cbpC, use8, cpmode, qp, qpc, aA, aB, aC, aD, addrA, addrB,
            modes, nzY, nzC, dcf, cbpA, mbCls, coef, dcY, tmp, top, left
          });
        }

        mbAddr++;
        if (mbAddr % mbW === 0 && onProgress) await onProgress(mbAddr / mbW);
        if (cabacOn) { if (terminate()) break; }
        else if (!r.more()) break;
      }
    }

    const cx = sps.crop;
    const w = mbW * 16 - 2 * (cx[0] + cx[1]), h = mbH * 16 - 2 * (cx[2] + cx[3]);
    return { w, h, y: Y, u: U, v: V, sY, sC, x0: 2 * cx[0], y0: 2 * cx[2] };
  }

  /** CAVLC residual block (9.2): fills out[0..maxNum-1] in scan order, returns total_coeff. nC -1 = chroma DC. */
  function h264Cavlc(r, out, maxNum, nC) {
    for (let i = 0; i < maxNum; i++) out[i] = 0;
    const find = (map, maxLen) => {
      let code = 0;
      for (let len = 1; len <= maxLen; len++) {
        code = (code << 1) | r.bit();
        const v = map.get(len * 65536 + code);
        if (v !== undefined) return v;
      }
      throw h264Fail('bad vlc code');
    };
    const tok = nC === -1 ? find(h264Tab.cdc, 8) : find(h264Tab.coeff[nC >= 8 ? 3 : nC >= 4 ? 2 : nC >= 2 ? 1 : 0], 16);
    const tc = tok >> 2, t1 = tok & 3;
    if (tc === 0) return 0;
    if (tc > maxNum) throw h264Fail('too many coefficients');
    const level = new Array(tc);
    let suffixLength = tc > 10 && t1 < 3 ? 1 : 0;
    for (let i = 0; i < tc; i++) {
      if (i < t1) { level[i] = 1 - 2 * r.bit(); continue; }
      let prefix = 0;
      while (!r.bit()) { if (++prefix > 31) throw h264Fail('bad level prefix'); }
      let levelCode = Math.min(15, prefix) << suffixLength;
      if (suffixLength > 0 || prefix >= 14) {
        const size = prefix === 14 && suffixLength === 0 ? 4 : prefix >= 15 ? prefix - 3 : suffixLength;
        if (size > 0) levelCode += r.bits(size);
      }
      if (prefix >= 15 && suffixLength === 0) levelCode += 15;
      if (prefix >= 16) levelCode += (1 << (prefix - 3)) - 4096;
      if (i === t1 && t1 < 3) levelCode += 2;
      level[i] = levelCode % 2 === 0 ? (levelCode + 2) >> 1 : (-levelCode - 1) >> 1;
      if (suffixLength === 0) suffixLength = 1;
      if (Math.abs(level[i]) > (3 << (suffixLength - 1)) && suffixLength < 6) suffixLength++;
    }
    let zerosLeft = 0;
    if (tc < maxNum) zerosLeft = find(maxNum === 4 ? h264Tab.cdtz[tc - 1] : h264Tab.tz[tc - 1], 9);
    const run = new Array(tc).fill(0);
    for (let i = 0; i < tc - 1; i++) {
      if (zerosLeft > 0) { run[i] = find(h264Tab.run[Math.min(zerosLeft, 7) - 1], 11); zerosLeft -= run[i]; if (zerosLeft < 0) throw h264Fail('bad run'); }
    }
    run[tc - 1] = zerosLeft;
    let pos = -1;
    for (let i = tc - 1; i >= 0; i--) { pos += run[i] + 1; if (pos >= maxNum) throw h264Fail('coefficient out of range'); out[pos] = level[i]; }
    return tc;
  }

  const H264_SIG = [105, 105 + 15, 105 + 29, 105 + 44, 105 + 47, 402];
  const H264_LAST = [166, 166 + 15, 166 + 29, 166 + 44, 166 + 47, 417];
  const H264_ABS = [227, 227 + 10, 227 + 20, 227 + 30, 227 + 39, 426];
  const H264_CBF = [85, 89, 93, 97, 101, 1012];

  /** CABAC residual block (9.3): cat 0..5. cbfInc < 0: no coded_block_flag (8x8). Returns the number of coefficients (0 = cbf was 0). */
  function h264Cabac(E, out, cat, maxNum, cbfInc) {
    const { decide, bypass } = E;
    for (let i = 0; i < maxNum; i++) out[i] = 0;
    if (cbfInc >= 0 && !decide(H264_CBF[cat] + cbfInc)) return 0;
    const idx = [];
    const is8 = cat === 5;
    const sigB = H264_SIG[cat], lastB = H264_LAST[cat];
    let i = 0;
    for (; i < maxNum - 1; i++) {
      const sc = is8 ? sigB + H264_CT.sig8[i] : sigB + (cat === 3 ? Math.min(i, 2) : i);
      if (decide(sc)) {
        idx.push(i);
        const lc = is8 ? lastB + H264_CT.last8[i] : lastB + (cat === 3 ? Math.min(i, 2) : i);
        if (decide(lc)) { i = maxNum; break; }
      }
    }
    if (i === maxNum - 1) idx.push(maxNum - 1);
    const absB = H264_ABS[cat];
    let eq1 = 0, gt1 = 0;
    for (let k = idx.length - 1; k >= 0; k--) {
      let abs;
      if (!decide(absB + (gt1 > 0 ? 0 : Math.min(4, 1 + eq1)))) { abs = 1; eq1++; }
      else {
        const ctx = absB + 5 + Math.min(4 - (cat === 3 ? 1 : 0), gt1);
        abs = 2;
        while (abs < 15 && decide(ctx)) abs++;
        if (abs >= 15) {
          let j = 0;
          while (bypass() && j < 23) j++;
          abs = 1;
          while (j-- > 0) abs += abs + bypass();
          abs += 14;
        }
        gt1++;
      }
      out[idx[k]] = bypass() ? -abs : abs;
    }
    return idx.length;
  }

  function h264Clip(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

  /** Inverse 4x4 transform of d (raster 16, already scaled) added onto the picture. */
  function h264Idct4Add(P, stride, x0, y0, d, t) {
    for (let i = 0; i < 4; i++) {
      const a = d[i * 4], b = d[i * 4 + 1], c = d[i * 4 + 2], e = d[i * 4 + 3];
      const e0 = a + c, e1 = a - c, e2 = (b >> 1) - e, e3 = b + (e >> 1);
      t[i * 4] = e0 + e3; t[i * 4 + 1] = e1 + e2; t[i * 4 + 2] = e1 - e2; t[i * 4 + 3] = e0 - e3;
    }
    for (let j = 0; j < 4; j++) {
      const a = t[j], b = t[4 + j], c = t[8 + j], e = t[12 + j];
      const e0 = a + c, e1 = a - c, e2 = (b >> 1) - e, e3 = b + (e >> 1);
      const o = (y0) * stride + x0 + j;
      P[o] = h264Clip(P[o] + ((e0 + e3 + 32) >> 6));
      P[o + stride] = h264Clip(P[o + stride] + ((e1 + e2 + 32) >> 6));
      P[o + 2 * stride] = h264Clip(P[o + 2 * stride] + ((e1 - e2 + 32) >> 6));
      P[o + 3 * stride] = h264Clip(P[o + 3 * stride] + ((e0 - e3 + 32) >> 6));
    }
  }

  function h264Idct8Add(P, stride, x0, y0, d, t) {
    const one = (s0, s1, s2, s3, s4, s5, s6, s7, o, so) => {
      const a0 = s0 + s4, a4 = s0 - s4, a2 = (s2 >> 1) - s6, a6 = s2 + (s6 >> 1);
      const b0 = a0 + a6, b2 = a4 + a2, b4 = a4 - a2, b6 = a0 - a6;
      const a1 = -s3 + s5 - s7 - (s7 >> 1), a3 = s1 + s7 - s3 - (s3 >> 1), a5 = -s1 + s7 + s5 + (s5 >> 1), a7 = s3 + s5 + s1 + (s1 >> 1);
      const b1 = a1 + (a7 >> 2), b7 = a7 - (a1 >> 2), b3 = a3 + (a5 >> 2), b5 = (a3 >> 2) - a5;
      t[o] = b0 + b7; t[o + so] = b2 + b5; t[o + 2 * so] = b4 + b3; t[o + 3 * so] = b6 + b1;
      t[o + 4 * so] = b6 - b1; t[o + 5 * so] = b4 - b3; t[o + 6 * so] = b2 - b5; t[o + 7 * so] = b0 - b7;
    };
    for (let i = 0; i < 8; i++) one(d[i * 8], d[i * 8 + 1], d[i * 8 + 2], d[i * 8 + 3], d[i * 8 + 4], d[i * 8 + 5], d[i * 8 + 6], d[i * 8 + 7], i * 8, 1);
    for (let j = 0; j < 8; j++) {
      one(t[j], t[8 + j], t[16 + j], t[24 + j], t[32 + j], t[40 + j], t[48 + j], t[56 + j], j, 8);
    }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const o = (y0 + y) * stride + x0 + x;
      P[o] = h264Clip(P[o] + ((t[y * 8 + x] + 32) >> 6));
    }
  }

  /** Intra N x N prediction (N 4 or 8) of one block into out[N*N]. T = 2N samples above, L = N samples left (already filtered for N 8). */
  function h264PredNxN(N, mode, T, L, tl, hasT, hasL, out) {
    const p = (x, y) => y < 0 ? (x < 0 ? tl : T[x]) : L[y];
    const sh = N === 4 ? 2 : 3;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v;
      switch (mode) {
        case 0: v = T[x]; break;
        case 1: v = L[y]; break;
        case 2: {
          let st = 0, sl = 0;
          if (hasT) for (let i = 0; i < N; i++) st += T[i];
          if (hasL) for (let i = 0; i < N; i++) sl += L[i];
          v = hasT && hasL ? (st + sl + N) >> (sh + 1) : hasT ? (st + (N >> 1)) >> sh : hasL ? (sl + (N >> 1)) >> sh : 128;
          break;
        }
        case 3: v = x === N - 1 && y === N - 1 ? (T[2 * N - 2] + 3 * T[2 * N - 1] + 2) >> 2 : (T[x + y] + 2 * T[x + y + 1] + T[x + y + 2] + 2) >> 2; break;
        case 4:
          if (x > y) v = (p(x - y - 2, -1) + 2 * p(x - y - 1, -1) + p(x - y, -1) + 2) >> 2;
          else if (x < y) v = (p(-1, y - x - 2) + 2 * p(-1, y - x - 1) + p(-1, y - x) + 2) >> 2;
          else v = (p(0, -1) + 2 * tl + p(-1, 0) + 2) >> 2;
          break;
        case 5: {
          const z = 2 * x - y;
          if (z >= 0 && !(z & 1)) v = (p(x - (y >> 1) - 1, -1) + p(x - (y >> 1), -1) + 1) >> 1;
          else if (z >= 0) v = (p(x - (y >> 1) - 2, -1) + 2 * p(x - (y >> 1) - 1, -1) + p(x - (y >> 1), -1) + 2) >> 2;
          else if (z === -1) v = (p(-1, 0) + 2 * tl + p(0, -1) + 2) >> 2;
          else v = (p(-1, y - 2 * x - 1) + 2 * p(-1, y - 2 * x - 2) + p(-1, y - 2 * x - 3) + 2) >> 2;
          break;
        }
        case 6: {
          const z = 2 * y - x;
          if (z >= 0 && !(z & 1)) v = (p(-1, y - (x >> 1) - 1) + p(-1, y - (x >> 1)) + 1) >> 1;
          else if (z >= 0) v = (p(-1, y - (x >> 1) - 2) + 2 * p(-1, y - (x >> 1) - 1) + p(-1, y - (x >> 1)) + 2) >> 2;
          else if (z === -1) v = (p(-1, 0) + 2 * tl + p(0, -1) + 2) >> 2;
          else v = (p(x - 2 * y - 1, -1) + 2 * p(x - 2 * y - 2, -1) + p(x - 2 * y - 3, -1) + 2) >> 2;
          break;
        }
        case 7:
          v = !(y & 1) ? (T[x + (y >> 1)] + T[x + (y >> 1) + 1] + 1) >> 1 : (T[x + (y >> 1)] + 2 * T[x + (y >> 1) + 1] + T[x + (y >> 1) + 2] + 2) >> 2;
          break;
        default: {
          const z = x + 2 * y, lim = 2 * N - 3;
          if (z > lim) v = L[N - 1];
          else if (z === lim) v = (L[N - 2] + 3 * L[N - 1] + 2) >> 2;
          else if (!(z & 1)) v = (L[y + (x >> 1)] + L[y + (x >> 1) + 1] + 1) >> 1;
          else v = (L[y + (x >> 1)] + 2 * L[y + (x >> 1) + 1] + L[y + (x >> 1) + 2] + 2) >> 2;
        }
      }
      out[y * N + x] = v;
    }
  }

  /** Reconstructs one macroblock: parse its residual and predict. E = entropy engine, M = macroblock context. */
  function h264Mb(E, M) {
    const { r, cabacOn } = E;
    const { Y, U, V, sY, sC, mbAddr, mbX, mbY, cls, cbpL, cbpC, use8, qp, qpc, aA, aB, addrA, addrB, modes, nzY, nzC, dcf, coef, dcY, tmp } = M;
    const px = mbX * 16, py = mbY * 16;
    const lv = new Int32Array(64);
    const nzL = (x, y) => {                                  // coefficient count of a luma 4x4 block; -1 = not available
      if (x >= 0 && y >= 0) return nzY[mbAddr * 16 + y * 4 + x];
      if (x < 0) return aA ? nzY[addrA * 16 + y * 4 + 3] : -1;
      return aB ? nzY[addrB * 16 + 12 + x] : -1;
    };
    const nzCh = (pl, x, y) => {
      if (x >= 0 && y >= 0) return nzC[mbAddr * 8 + pl * 4 + y * 2 + x];
      if (x < 0) return aA ? nzC[addrA * 8 + pl * 4 + y * 2 + 1] : -1;
      return aB ? nzC[addrB * 8 + pl * 4 + 2 + x] : -1;
    };
    const nCOf = (a, b) => a >= 0 && b >= 0 ? (a + b + 1) >> 1 : a >= 0 ? a : b >= 0 ? b : 0;
    const cond = n => n < 0 ? 1 : n > 0 ? 1 : 0;           // cabac: unavailable neighbour of an intra MB counts as 1

    const q6 = (q) => (q / 6) | 0;

    // ---- luma ----
    if (cls === 1) {
      // DC
      const dc = new Int32Array(16);
      let n;
      if (cabacOn) {
        const ca = aA ? (dcf[addrA] & 1) : 1, cb = aB ? (dcf[addrB] & 1) : 1;
        n = h264Cabac(E, dc, 0, 16, ca + 2 * cb);
        if (n) dcf[mbAddr] |= 1;
      } else n = h264Cavlc(r, dc, 16, nCOf(nzL(-1, 0), nzL(0, -1)));
      // hadamard
      const c = new Int32Array(16);
      for (let k = 0; k < 16; k++) c[H264_ZZ4[k]] = dc[k];
      const f = new Int32Array(16), g = new Int32Array(16);
      for (let i = 0; i < 4; i++) {
        const a = c[i * 4], b = c[i * 4 + 1], d2 = c[i * 4 + 2], e = c[i * 4 + 3];
        g[i * 4] = a + b + d2 + e; g[i * 4 + 1] = a + b - d2 - e; g[i * 4 + 2] = a - b - d2 + e; g[i * 4 + 3] = a - b + d2 - e;
      }
      for (let j = 0; j < 4; j++) {
        const a = g[j], b = g[4 + j], d2 = g[8 + j], e = g[12 + j];
        f[j] = a + b + d2 + e; f[4 + j] = a + b - d2 - e; f[8 + j] = a - b - d2 + e; f[12 + j] = a - b + d2 - e;
      }
      const ls = 16 * H264_V4[qp % 6][0], s6 = q6(qp);
      for (let k = 0; k < 16; k++) dcY[k] = qp >= 36 ? (f[k] * ls) << (s6 - 6) : (f[k] * ls + (1 << (5 - s6))) >> (6 - s6);
      // AC
      const accoef = new Int32Array(16 * 16);
      for (let b = 0; b < 16; b++) {
        const bx = H264_BLK_X[b], by = H264_BLK_Y[b];
        if (!(cbpL & 15)) continue;
        let cnt;
        if (cabacOn) cnt = h264Cabac(E, lv, 1, 15, cond(nzL(bx - 1, by)) + 2 * cond(nzL(bx, by - 1)));
        else cnt = h264Cavlc(r, lv, 15, nCOf(nzL(bx - 1, by), nzL(bx, by - 1)));
        nzY[mbAddr * 16 + by * 4 + bx] = cnt;
        if (cnt) h264Dq4(lv, qp, accoef.subarray(b * 16, b * 16 + 16), 15, 1);
      }
      // predict whole MB, then add the residual
      h264Pred16(M, Y, sY, px, py, M.i16 - 1 & 3);
      for (let b = 0; b < 16; b++) {
        const bx = H264_BLK_X[b], by = H264_BLK_Y[b];
        const d = coef;
        for (let k = 0; k < 16; k++) d[k] = accoef[b * 16 + k];
        d[0] = dcY[by * 4 + bx];
        h264Idct4Add(Y, sY, px + bx * 4, py + by * 4, d, tmp);
      }
    } else {
      for (let b8 = 0; b8 < 4; b8++) {
        const coded = (cbpL >> b8) & 1;
        const bx8 = (b8 & 1) * 2, by8 = (b8 >> 1) * 2;
        if (use8) {
          coef.fill(0, 0, 64);
          if (coded) {
            if (cabacOn) {
              const n = h264Cabac(E, lv, 5, 64, -1);
              for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) nzY[mbAddr * 16 + (by8 + y) * 4 + bx8 + x] = n;
              h264Dq8(lv, qp, coef, 64);
            } else {
              const lv8 = new Int32Array(64);
              for (let i4 = 0; i4 < 4; i4++) {
                const bx = bx8 + (i4 & 1), by = by8 + (i4 >> 1);
                const cnt = h264Cavlc(r, lv, 16, nCOf(nzL(bx - 1, by), nzL(bx, by - 1)));
                nzY[mbAddr * 16 + by * 4 + bx] = cnt;
                for (let k = 0; k < 16; k++) lv8[4 * k + i4] = lv[k];
              }
              h264Dq8(lv8, qp, coef, 64);
            }
          }
          h264Intra8(M, Y, sY, px + bx8 * 4, py + by8 * 4, b8, modes[mbAddr * 16 + by8 * 4 + bx8], coded ? coef : null, tmp);
        } else {
          for (let i4 = 0; i4 < 4; i4++) {
            const bx = bx8 + (i4 & 1), by = by8 + (i4 >> 1);
            coef.fill(0, 0, 16);
            if (coded) {
              let cnt;
              if (cabacOn) cnt = h264Cabac(E, lv, 2, 16, cond(nzL(bx - 1, by)) + 2 * cond(nzL(bx, by - 1)));
              else cnt = h264Cavlc(r, lv, 16, nCOf(nzL(bx - 1, by), nzL(bx, by - 1)));
              nzY[mbAddr * 16 + by * 4 + bx] = cnt;
              if (cnt) h264Dq4(lv, qp, coef, 16, 0);
            }
            h264Intra4(M, Y, sY, px + bx * 4, py + by * 4, bx, by, modes[mbAddr * 16 + by * 4 + bx], coded ? coef : null, tmp);
          }
        }
      }
    }

    // ---- chroma ----
    const cdc = [new Int32Array(4), new Int32Array(4)];
    if (cbpC > 0) {
      for (let pl = 0; pl < 2; pl++) {
        const dc = new Int32Array(4);
        let n;
        if (cabacOn) {
          const bit = 1 << (pl + 1);
          const ca = aA ? ((dcf[addrA] & bit) ? 1 : 0) : 1, cb = aB ? ((dcf[addrB] & bit) ? 1 : 0) : 1;
          n = h264Cabac(E, dc, 3, 4, ca + 2 * cb);
          if (n) dcf[mbAddr] |= bit;
        } else n = h264Cavlc(r, dc, 4, -1);
        const f0 = dc[0] + dc[1] + dc[2] + dc[3], f1 = dc[0] - dc[1] + dc[2] - dc[3], f2 = dc[0] + dc[1] - dc[2] - dc[3], f3 = dc[0] - dc[1] - dc[2] + dc[3];
        const ls = 16 * H264_V4[qpc[pl] % 6][0], s6 = q6(qpc[pl]);
        cdc[pl][0] = ((f0 * ls) << s6) >> 5; cdc[pl][1] = ((f1 * ls) << s6) >> 5; cdc[pl][2] = ((f2 * ls) << s6) >> 5; cdc[pl][3] = ((f3 * ls) << s6) >> 5;
      }
    }
    for (let pl = 0; pl < 2; pl++) {
      const P = pl ? V : U;
      const cx = mbX * 8, cy = mbY * 8;
      h264PredChroma(M, P, sC, cx, cy, M.cpmode);
      for (let b = 0; b < 4; b++) {
        const bx = b & 1, by = b >> 1;
        coef.fill(0, 0, 16);
        if (cbpC === 2) {
          let cnt;
          if (cabacOn) cnt = h264Cabac(E, lv, 4, 15, cond(nzCh(pl, bx - 1, by)) + 2 * cond(nzCh(pl, bx, by - 1)));
          else cnt = h264Cavlc(r, lv, 15, nCOf(nzCh(pl, bx - 1, by), nzCh(pl, bx, by - 1)));
          nzC[mbAddr * 8 + pl * 4 + by * 2 + bx] = cnt;
          if (cnt) h264Dq4(lv, qpc[pl], coef, 15, 1);
        }
        coef[0] = cdc[pl][b];
        h264Idct4Add(P, sC, cx + bx * 4, cy + by * 4, coef, tmp);
      }
    }
  }
  const H264_SCR = new Int32Array(64);

  /** Dequantised coefficients of a 4x4 block: lvl[0..n-1] = levels from scan position `first`; out = raster 16. */
  function h264Dq4(lvl, q, out, n, first) {
    const s6 = (q / 6) | 0, m = q % 6;
    for (let k = 0; k < n; k++) {
      if (!lvl[k]) continue;
      const pos = H264_ZZ4[k + first], x = pos & 3, y = pos >> 2;
      const cls = !(x & 1) && !(y & 1) ? 0 : (x & 1) && (y & 1) ? 1 : 2;
      out[pos] = (lvl[k] * H264_V4[m][cls]) << s6;
    }
  }

  function h264Dq8(lvl, q, out, n) {
    const s6 = (q / 6) | 0, m = q % 6;
    for (let k = 0; k < n; k++) {
      if (!lvl[k]) continue;
      const pos = H264_ZZ8[k], x = pos & 7, y = pos >> 3;
      let cls;
      if (!(x & 3) && !(y & 3)) cls = 0;
      else if ((x & 1) && (y & 1)) cls = 1;
      else if ((x & 3) === 2 && (y & 3) === 2) cls = 2;
      else if ((!(y & 3) && (x & 1)) || (!(x & 3) && (y & 1))) cls = 3;
      else if ((!(y & 3) && (x & 3) === 2) || (!(x & 3) && (y & 3) === 2)) cls = 4;
      else cls = 5;
      const ls = 16 * H264_V8[m][cls];
      out[pos] = q >= 36 ? (lvl[k] * ls) << (s6 - 6) : (lvl[k] * ls + (1 << (5 - s6))) >> (6 - s6);
    }
  }

  function h264Intra4(M, P, stride, x0, y0, bx, by, mode, coef, tmp) {
    const hasL = bx > 0 || M.aA, hasT = by > 0 || M.aB;
    const hasTL = bx > 0 && by > 0 ? true : bx === 0 && by > 0 ? M.aA : by === 0 && bx > 0 ? M.aB : M.aD;
    const hasTR = by === 0 ? (bx < 3 ? M.aB : M.aC) : bx === 3 ? false : H264_BLK_AT[(by - 1) * 4 + bx + 1] < H264_BLK_AT[by * 4 + bx];
    const T = [0, 0, 0, 0, 0, 0, 0, 0], L = [0, 0, 0, 0];
    if (hasT) { for (let i = 0; i < 4; i++) T[i] = P[(y0 - 1) * stride + x0 + i]; for (let i = 4; i < 8; i++) T[i] = hasTR ? P[(y0 - 1) * stride + x0 + i] : T[3]; }
    if (hasL) for (let i = 0; i < 4; i++) L[i] = P[(y0 + i) * stride + x0 - 1];
    const tl = hasTL ? P[(y0 - 1) * stride + x0 - 1] : 128;
    h264PredNxN(4, mode, T, L, tl, hasT, hasL, H264_SCR);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) P[(y0 + y) * stride + x0 + x] = H264_SCR[y * 4 + x];
    if (coef) h264Idct4Add(P, stride, x0, y0, coef, tmp);
  }

  function h264Intra8(M, P, stride, x0, y0, b8, mode, coef, tmp) {
    const bx8 = b8 & 1, by8 = b8 >> 1;
    const hasL = bx8 > 0 || M.aA, hasT = by8 > 0 || M.aB;
    const hasTL = bx8 && by8 ? true : !bx8 && by8 ? M.aA : bx8 && !by8 ? M.aB : M.aD;
    const hasTR = by8 === 0 ? (bx8 === 0 ? M.aB : M.aC) : bx8 === 0;
    const T = new Int32Array(16), L = new Int32Array(8);
    if (hasT) { for (let i = 0; i < 8; i++) T[i] = P[(y0 - 1) * stride + x0 + i]; for (let i = 8; i < 16; i++) T[i] = hasTR ? P[(y0 - 1) * stride + x0 + i] : T[7]; }
    if (hasL) for (let i = 0; i < 8; i++) L[i] = P[(y0 + i) * stride + x0 - 1];
    const tl = hasTL ? P[(y0 - 1) * stride + x0 - 1] : 128;
    const Tf = new Int32Array(16), Lf = new Int32Array(8);
    let tlf = tl;
    if (hasT) {
      Tf[0] = hasTL ? (tl + 2 * T[0] + T[1] + 2) >> 2 : (3 * T[0] + T[1] + 2) >> 2;
      for (let x = 1; x < 15; x++) Tf[x] = (T[x - 1] + 2 * T[x] + T[x + 1] + 2) >> 2;
      Tf[15] = (T[14] + 3 * T[15] + 2) >> 2;
    }
    if (hasTL) {
      if (!hasT || !hasL) tlf = hasT ? (3 * tl + T[0] + 2) >> 2 : hasL ? (3 * tl + L[0] + 2) >> 2 : tl;
      else tlf = (T[0] + 2 * tl + L[0] + 2) >> 2;
    }
    if (hasL) {
      Lf[0] = hasTL ? (tl + 2 * L[0] + L[1] + 2) >> 2 : (3 * L[0] + L[1] + 2) >> 2;
      for (let y = 1; y < 7; y++) Lf[y] = (L[y - 1] + 2 * L[y] + L[y + 1] + 2) >> 2;
      Lf[7] = (L[6] + 3 * L[7] + 2) >> 2;
    }
    const out = new Int32Array(64);
    h264PredNxN(8, mode, Tf, Lf, tlf, hasT, hasL, out);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) P[(y0 + y) * stride + x0 + x] = out[y * 8 + x];
    if (coef) h264Idct8Add(P, stride, x0, y0, coef, tmp);
  }

  function h264Pred16(M, P, stride, px, py, mode) {
    const hasL = M.aA, hasT = M.aB, hasTL = M.aD;
    const T = new Int32Array(16), L = new Int32Array(16);
    if (hasT) for (let i = 0; i < 16; i++) T[i] = P[(py - 1) * stride + px + i];
    if (hasL) for (let i = 0; i < 16; i++) L[i] = P[(py + i) * stride + px - 1];
    const tl = hasTL ? P[(py - 1) * stride + px - 1] : 128;
    if (mode === 3) {
      let H = 0, Vv = 0;
      for (let k = 0; k < 8; k++) {
        H += (k + 1) * (T[8 + k] - (6 - k >= 0 ? T[6 - k] : tl));
        Vv += (k + 1) * (L[8 + k] - (6 - k >= 0 ? L[6 - k] : tl));
      }
      const a = 16 * (L[15] + T[15]), b = (5 * H + 32) >> 6, c = (5 * Vv + 32) >> 6;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) P[(py + y) * stride + px + x] = h264Clip((a + b * (x - 7) + c * (y - 7) + 16) >> 5);
      return;
    }
    let dc = 128;
    if (mode === 2) {
      let st = 0, sl = 0;
      for (let i = 0; i < 16; i++) { st += T[i]; sl += L[i]; }
      dc = hasT && hasL ? (st + sl + 16) >> 5 : hasT ? (st + 8) >> 4 : hasL ? (sl + 8) >> 4 : 128;
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) P[(py + y) * stride + px + x] = mode === 0 ? T[x] : mode === 1 ? L[y] : dc;
  }

  function h264PredChroma(M, P, stride, cx, cy, mode) {
    const hasL = M.aA, hasT = M.aB, hasTL = M.aD;
    const T = new Int32Array(8), L = new Int32Array(8);
    if (hasT) for (let i = 0; i < 8; i++) T[i] = P[(cy - 1) * stride + cx + i];
    if (hasL) for (let i = 0; i < 8; i++) L[i] = P[(cy + i) * stride + cx - 1];
    const tl = hasTL ? P[(cy - 1) * stride + cx - 1] : 128;
    if (mode === 0) {
      for (let blk = 0; blk < 4; blk++) {
        const xo = (blk & 1) * 4, yo = (blk >> 1) * 4;
        let st = 0, sl = 0;
        for (let i = 0; i < 4; i++) { st += T[xo + i]; sl += L[yo + i]; }
        let v;
        if ((xo === 0 && yo === 0) || (xo > 0 && yo > 0)) v = hasT && hasL ? (st + sl + 4) >> 3 : hasL ? (sl + 2) >> 2 : hasT ? (st + 2) >> 2 : 128;
        else if (xo > 0 && yo === 0) v = hasT ? (st + 2) >> 2 : hasL ? (sl + 2) >> 2 : 128;
        else v = hasL ? (sl + 2) >> 2 : hasT ? (st + 2) >> 2 : 128;
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) P[(cy + yo + y) * stride + cx + xo + x] = v;
      }
      return;
    }
    if (mode === 3) {
      let H = 0, Vv = 0;
      for (let k = 0; k < 4; k++) {
        H += (k + 1) * (T[4 + k] - (2 - k >= 0 ? T[2 - k] : tl));
        Vv += (k + 1) * (L[4 + k] - (2 - k >= 0 ? L[2 - k] : tl));
      }
      const a = 16 * (L[7] + T[7]), b = (34 * H + 32) >> 6, c = (34 * Vv + 32) >> 6;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) P[(cy + y) * stride + cx + x] = h264Clip((a + b * (x - 3) + c * (y - 3) + 16) >> 5);
      return;
    }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) P[(cy + y) * stride + cx + x] = mode === 2 ? T[x] : L[y];
  }

  function h264ParseSlice(nal, nalType, nalRef, spsMap, ppsMap) {
    const r = new H264Bits(h264Unescape(nal, 1, nal.length));
    const firstMb = r.ue();
    const st = r.ue();
    if (st % 5 !== 2) throw h264Fail('slice type ' + st + ' is not I');
    const ppsId = r.ue();
    const pps = ppsMap.get(ppsId);
    const sps = pps && spsMap.get(pps.spsId);
    if (!pps || !sps) throw h264Fail('missing parameter set');
    r.bits(sps.log2MaxFrameNum);
    if (nalType === 5) r.ue();
    if (sps.pocType === 0) { r.bits(sps.log2MaxPocLsb); if (pps.bottomFieldPicOrder) r.se(); }
    else if (sps.pocType === 1 && !sps.deltaPicOrderAlwaysZero) { r.se(); if (pps.bottomFieldPicOrder) r.se(); }
    if (pps.redundantPic && r.ue() > 0) return null;
    if (nalRef !== 0) {
      if (nalType === 5) { r.bit(); r.bit(); }
      else if (r.bit()) {
        for (let n = 0; n < 64; n++) {
          const op = r.ue();
          if (op === 0) break;
          if (op === 1 || op === 3) r.ue();
          if (op === 2) r.ue();
          if (op === 3 || op === 6) r.ue();
          if (op === 4) r.ue();
        }
      }
    }
    const qp = pps.initQp + r.se();
    if (pps.deblockCtl && r.ue() !== 1) { r.se(); r.se(); }
    return { firstMb, ppsId, qp, r, sps };
  }

  /** @returns {Promise<{ w, h, rgba: Uint8ClampedArray }>} the key frame in `sample` (AVCC, length prefixed NAL units) decoded to RGBA. */
  async function h264DecodeSample(avcC, sample, onProgress) {
    const spsMap = new Map(), ppsMap = new Map();
    const lenSize = (avcC[4] & 3) + 1;
    let p = 5;
    const nSps = avcC[p++] & 31;
    const addSps = nal => { const s = h264ParseSps(h264Unescape(nal, 1, nal.length)); spsMap.set(0, s); spsMap.set('last', s); };
    for (let i = 0; i < nSps; i++) { const n = (avcC[p] << 8) | avcC[p + 1]; p += 2; addSps(avcC.subarray(p, p + n)); p += n; }
    const nPps = avcC[p++];
    for (let i = 0; i < nPps; i++) { const n = (avcC[p] << 8) | avcC[p + 1]; p += 2; const pp = h264ParsePps(h264Unescape(avcC.subarray(p, p + n), 1, n)); ppsMap.set(pp.id, pp); p += n; }
    const sps0 = spsMap.get('last');
    if (!sps0) throw h264Fail('no sps');
    // every pps points at sps 0 here (one sequence per file); keep the lookup simple
    for (const pp of ppsMap.values()) pp.spsId = 0;
    const slices = [];
    let q = 0;
    while (q + lenSize < sample.length) {
      let n = 0;
      for (let i = 0; i < lenSize; i++) n = n * 256 + sample[q + i];
      q += lenSize;
      if (n <= 0 || q + n > sample.length) break;
      const nal = sample.subarray(q, q + n);
      const type = nal[0] & 31, ref = (nal[0] >> 5) & 3;
      if (type === 7) addSps(nal);
      else if (type === 8) { const pp = h264ParsePps(h264Unescape(nal, 1, nal.length)); pp.spsId = 0; ppsMap.set(pp.id, pp); }
      else if (type === 1 || type === 5) { const s = h264ParseSlice(nal, type, ref, spsMap, ppsMap); if (s) slices.push(s); }
      q += n;
    }
    if (!slices.length) throw h264Fail('no slices');
    const sps = spsMap.get('last');
    const pic = await h264DecodeIntra(sps, ppsMap, slices, onProgress);
    // YUV -> RGBA (BT.709 from 720 lines up, BT.601 below; limited range)
    const { w, h } = pic;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const hd = h >= 720;
    const kr = hd ? 1.793 : 1.596, kgu = hd ? 0.213 : 0.392, kgv = hd ? 0.533 : 0.813, kb = hd ? 2.112 : 2.017;
    let o = 0;
    for (let y = 0; y < h; y++) {
      const yr = (pic.y0 + y) * pic.sY, cr = ((pic.y0 + y) >> 1) * pic.sC;
      for (let x = 0; x < w; x++) {
        const xx = pic.x0 + x;
        const Yv = 1.164 * (pic.y[yr + xx] - 16), Cb = pic.u[cr + (xx >> 1)] - 128, Cr = pic.v[cr + (xx >> 1)] - 128;
        rgba[o++] = Yv + kr * Cr; rgba[o++] = Yv - kgu * Cb - kgv * Cr; rgba[o++] = Yv + kb * Cb; rgba[o++] = 255;
      }
    }
    return { w, h, rgba };
  }


  /* ======================================================================
   * 15d. Thumbnail lookup "Auto" (v3.8.4)
   *   A lock card or a Download / Saved row that is in view and has no thumbnail gets ONE picture, without the video:
   *     1. bytes 0-64 KB: ftyp + the headers of the top-level boxes (Range request)
   *     2. the moov box (the index of the file): at the start, or - when it sits behind the big mdat - exactly where it is
   *     3. ONE key frame (a few ten KB): offset and size come from the index (stsz / stco / stss)
   *     4. the key frame is decoded with WebCodecs (H.264) and drawn small; no <video> element, so Firefox for Android's blank
   *        hardware surfaces and a moov at the end of the file are no problem
   *   When WebCodecs cannot do it (other codec, no WebCodecs) a small same-origin blob is built (with the moov moved in front
   *   of the first MB of the mdat when needed) and a <video> of our own paints the picture. Never the whole video: a server that
   *   ignores Range is detected and the body is dropped.
   * ==================================================================== */

  const TA_HEAD_BYTES = 65536;
  const TA_MOOV_MAX = 8 * 1048576;          // a bigger index (hours of video) is not worth it
  const TA_SAMPLE_MAX = 3 * 1048576;        // a key frame bigger than this is skipped
  const TA_CONCURRENCY = IS_ANDROID ? 1 : 2;
  const TA_SESSION_MAX = 1000;              // videos looked up per page load (v3.8.7: was 120)
  const TA_BUDGET_BYTES = 200 * 1048576;    // everything read for thumbnails per page load (v3.8.7: was 48 MB)
  const TA_TOTAL_MS = 30000;                // one video, first request to picture
  const TA_LATEST_S = 8;                    // key frames later than this are not used
  const TA_FAIL_TTL_MS = 6 * 3600000;       // a video that cannot work is not asked again for 6 hours
  const TA_FAIL_KEY = 'shvUltraLite.thumbFail.v1';

  const taFailMem = (() => {
    const m = new Map();
    try {
      const o = JSON.parse(localStorage.getItem(TA_FAIL_KEY) || '{}');
      const now = Date.now();
      for (const [k, v] of Object.entries(o)) if (Number(v) > 0 && now - Number(v) < TA_FAIL_TTL_MS) m.set(k, Number(v));
    } catch (_) {}
    return m;
  })();
  function taFailSave() {
    try {
      const o = {};
      for (const [k, v] of Array.from(taFailMem).slice(-200)) o[k] = v;
      localStorage.setItem(TA_FAIL_KEY, JSON.stringify(o));
    } catch (_) {}
  }

  const ta = { items: new Map(), queue: [], active: 0, started: 0, ok: 0, failed: 0, skipped: 0, viaCodec: 0, viaSoft: 0, viaElement: 0, log: [], controllers: new Set(), budgetNoted: false };
  const liveForce = new Set();      // keys whose canvas routes failed: a row shows the video itself (blob) instead

  function taFail(code, text, transient) {
    const e = new Error(text || code);
    e.taCode = code;
    e.taPerm = !transient;
    return e;
  }

  function taNote(url, text) {
    ta.log.push(new Date().toISOString().slice(11, 19) + ' ' + hostOf(url) + ' ' + String(text).slice(0, 140));
    while (ta.log.length > 12) ta.log.shift();
  }

  /** Boxes inside buf[start, end): [{ type, start, hdr, end }]. */
  function mp4Kids(buf, start, end) {
    const out = [];
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    end = Math.min(end, buf.length);
    let pos = start;
    while (pos + 8 <= end) {
      let size = dv.getUint32(pos);
      const type = fourcc(buf, pos + 4);
      let hdr = 8;
      if (size === 1) {
        if (pos + 16 > end) break;
        size = dv.getUint32(pos + 8) * 4294967296 + dv.getUint32(pos + 12);
        hdr = 16;
      } else if (size === 0) size = end - pos;
      if (size < hdr) break;
      out.push({ type, start: pos, hdr, end: Math.min(end, pos + size) });
      pos += size;
    }
    return out;
  }
  const mp4Find = (kids, type) => kids.find(k => k.type === type) || null;

  /** The video track of a moov box: everything needed to find and decode one key frame. null = not readable. */
  function taParseMoov(moov) {
    try {
      const root = mp4Kids(moov, 0, moov.length)[0];
      if (!root || root.type !== 'moov') return null;
      const dv = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
      for (const trak of mp4Kids(moov, root.start + root.hdr, root.end).filter(k => k.type === 'trak')) {
        const tk = mp4Kids(moov, trak.start + trak.hdr, trak.end);
        const mdia = mp4Find(tk, 'mdia');
        if (!mdia) continue;
        const mk = mp4Kids(moov, mdia.start + mdia.hdr, mdia.end);
        const hdlr = mp4Find(mk, 'hdlr');
        if (!hdlr || hdlr.start + hdlr.hdr + 12 > hdlr.end || fourcc(moov, hdlr.start + hdlr.hdr + 8) !== 'vide') continue;
        const mdhd = mp4Find(mk, 'mdhd');
        const minf = mp4Find(mk, 'minf');
        if (!mdhd || !minf) continue;
        const mp = mdhd.start + mdhd.hdr;
        const timescale = moov[mp] === 1 ? dv.getUint32(mp + 20) : dv.getUint32(mp + 12);
        if (!(timescale > 0)) continue;
        const stbl = mp4Find(mp4Kids(moov, minf.start + minf.hdr, minf.end), 'stbl');
        if (!stbl) continue;
        const sk = mp4Kids(moov, stbl.start + stbl.hdr, stbl.end);
        const stsd = mp4Find(sk, 'stsd'), stsz = mp4Find(sk, 'stsz'), stts = mp4Find(sk, 'stts'), stsc = mp4Find(sk, 'stsc'), stss = mp4Find(sk, 'stss');
        const stco = mp4Find(sk, 'stco') || mp4Find(sk, 'co64');
        if (!(stsd && stsz && stts && stsc && stco)) continue;

        const e = stsd.start + stsd.hdr + 8;                   // first sample entry
        if (e + 86 > stsd.end) continue;
        const entryType = fourcc(moov, e + 4);
        const width = dv.getUint16(e + 32), height = dv.getUint16(e + 34);
        const kids = mp4Kids(moov, e + 86, Math.min(stsd.end, e + dv.getUint32(e)));
        const avcC = (entryType === 'avc1' || entryType === 'avc3') ? mp4Find(kids, 'avcC') : null;

        const zp = stsz.start + stsz.hdr;
        const fixed = dv.getUint32(zp + 4), count = dv.getUint32(zp + 8);
        if (!(count > 0) || (!fixed && zp + 12 + count * 4 > stsz.end)) continue;
        const sizeOf = i => fixed || dv.getUint32(zp + 12 + i * 4);

        const tp = stts.start + stts.hdr, tn = dv.getUint32(tp + 4);
        if (tp + 8 + tn * 8 > stts.end) continue;
        const timeOf = i => {
          let t = 0, s = 0;
          for (let k = 0; k < tn; k++) {
            const c = dv.getUint32(tp + 8 + k * 8), d = dv.getUint32(tp + 12 + k * 8);
            if (i < s + c) return (t + (i - s) * d) / timescale;
            t += c * d; s += c;
          }
          return t / timescale;
        };

        const cp = stsc.start + stsc.hdr, cn = dv.getUint32(cp + 4);
        const wide = stco.type === 'co64';
        const op = stco.start + stco.hdr, chunks = dv.getUint32(op + 4);
        if (cp + 8 + cn * 12 > stsc.end || op + 8 + chunks * (wide ? 8 : 4) > stco.end || !(cn > 0 && chunks > 0)) continue;
        const chunkOff = c => wide ? dv.getUint32(op + 8 + c * 8) * 4294967296 + dv.getUint32(op + 12 + c * 8) : dv.getUint32(op + 8 + c * 4);
        const offsetOf = i => {
          let before = 0;
          for (let r = 0; r < cn; r++) {
            const first = dv.getUint32(cp + 8 + r * 12), per = dv.getUint32(cp + 12 + r * 12);
            const nextFirst = r + 1 < cn ? dv.getUint32(cp + 8 + (r + 1) * 12) : chunks + 1;
            const inRun = (nextFirst - first) * per;
            if (per > 0 && i < before + inRun) {
              const k = Math.floor((i - before) / per);
              if (first - 1 + k >= chunks) return -1;
              let off = chunkOff(first - 1 + k);
              for (let s = before + k * per; s < i; s++) off += sizeOf(s);
              return off;
            }
            before += inRun;
          }
          return -1;
        };

        let syncs = null;
        if (stss) {
          const sp = stss.start + stss.hdr, sn = dv.getUint32(sp + 4);
          if (sp + 8 + sn * 4 <= stss.end) syncs = (maxS) => {
            const list = [];
            for (let k = 0; k < sn && list.length < 24; k++) {
              const i = dv.getUint32(sp + 8 + k * 4) - 1;
              if (i < 0 || i >= count) continue;
              const t = timeOf(i);
              if (t > maxS) break;
              list.push({ i, t });
            }
            return list;
          };
        }

        let rotation = 0;
        const tkhd = mp4Find(tk, 'tkhd');
        if (tkhd) {
          const p = tkhd.start + tkhd.hdr, m = p + (moov[p] === 1 ? 52 : 40);
          if (m + 20 <= tkhd.end) {
            const a = dv.getInt32(m) / 65536, b = dv.getInt32(m + 4) / 65536;
            rotation = ((Math.round(Math.atan2(b, a) * 180 / Math.PI) % 360) + 360) % 360;
            if (rotation % 90) rotation = 0;
          }
        }
        return {
          codec: avcC ? 'avc' : entryType, cfg: avcC ? moov.slice(avcC.start + avcC.hdr, avcC.end) : null,
          width, height, rotation, count, sizeOf, offsetOf, timeOf,
          syncs: syncs || (() => [{ i: 0, t: 0 }])
        };
      }
    } catch (_) {}
    return null;
  }

  /** Which key frames to try, best first: the first one after ~1 s (the opening is often black), the next one, then the very first. */
  function taPickSamples(track) {
    const list = track.syncs(TA_LATEST_S);
    if (!list.length) return [{ i: 0, t: 0 }];
    let k = list.findIndex(c => c.t >= 1);
    if (k < 0) k = list.length - 1;
    const order = [k];
    if (k + 1 < list.length) order.push(k + 1);
    if (!order.includes(0)) order.push(0);
    return order.slice(0, 3).map(j => list[j]);
  }

  /** Range read that is counted as thumbnail traffic (not as size / duration probe traffic). */
  async function taRange(url, start, length, signal) {
    const r = await probeRange(url, start, length, signal, true);
    const n = r.bytes.length;
    state.probeBytes -= n;
    state.thumbBytes += n;
    state.thumbRequests++;
    return r;
  }

  /**
   * Finds the index of the file with as few bytes as possible. Returns { kind, moov, moovStart, mdat, ftyp, total, win } for mp4,
   * { kind: 'ebml', win } for webm / mkv. `win` = every window read so far ({ base, bytes }).
   */
  async function taLocate(url, signal) {
    const win = [];
    const read = async (start, len) => {
      const r = await taRange(url, start, len, signal);
      if (!r.partial || !r.bytes.length) throw taFail('norange', 'the server does not answer Range requests');
      win.push({ base: start, bytes: r.bytes });
      return r;
    };
    const first = await read(0, TA_HEAD_BYTES);
    const kind = sniffContainer(first.bytes);
    if (kind === 'ebml') return { kind, win, total: first.total };
    if (kind !== 'mp4') throw taFail('container', 'not an mp4 / webm file');
    const total = first.total || 0;
    let buf = first.bytes, base = 0, pos = 0, ftyp = null, mdat = null;
    for (let hop = 0; hop < 12; hop++) {
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      while (pos + 8 <= buf.length) {
        let size = dv.getUint32(pos);
        const type = fourcc(buf, pos + 4);
        let hdr = 8;
        if (size === 1) {
          if (pos + 16 > buf.length) break;
          size = dv.getUint32(pos + 8) * 4294967296 + dv.getUint32(pos + 12);
          hdr = 16;
        } else if (size === 0) size = total ? total - (base + pos) : 0;
        if (!(size >= hdr)) throw taFail('mp4', 'broken box header');
        const abs = base + pos;
        if (type === 'ftyp' && abs === 0 && size <= buf.length) ftyp = buf.slice(0, size);
        if (type === 'mdat' && (!mdat || size > mdat.size)) mdat = { start: abs, hdr, size };
        if (type === 'moov') {
          if (size > TA_MOOV_MAX) throw taFail('big', 'the index of the file is too large (' + formatSize(size) + ')');
          const moov = pos + size <= buf.length ? buf.subarray(pos, pos + size) : (await read(abs, size)).bytes;
          if (moov.length < size) throw taFail('short', 'index cut short', true);
          return { kind: 'mp4', moov, moovStart: abs, moovFirst: !mdat || abs < mdat.start, mdat, ftyp, total, win };
        }
        pos += size;
      }
      const next = base + pos;
      if (total && next >= total) break;
      const r = await read(next, TA_HEAD_BYTES);
      buf = r.bytes; base = next; pos = 0;
    }
    throw taFail('nomoov', 'no moov box found');
  }

  /** The bytes of one sample: from a window already read, or one exact Range request. */
  async function taSample(url, layout, off, size, signal) {
    if (!(size > 0 && size <= TA_SAMPLE_MAX)) throw taFail('sample', 'key frame size ' + size + ' not usable');
    if (layout.total && off + size > layout.total) throw taFail('sample', 'key frame outside the file');
    for (const w of layout.win) if (off >= w.base && off + size <= w.base + w.bytes.length) return w.bytes.subarray(off - w.base, off - w.base + size);
    const r = await taRange(url, off, size, signal);
    if (!r.partial || r.bytes.length < size) throw taFail('short', 'key frame cut short', true);
    return r.bytes.subarray(0, size);
  }

  /** Rotation from the track header, applied to the finished picture (WebCodecs frames are not rotated by the browser). */
  function taRotate(canvas, deg) {
    if (!deg) return canvas;
    const w = canvas.width, h = canvas.height, swap = deg === 90 || deg === 270;
    const c = document.createElement('canvas');
    c.width = swap ? h : w;
    c.height = swap ? w : h;
    const x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2);
    x.rotate(deg * Math.PI / 180);
    x.drawImage(canvas, -w / 2, -h / 2);
    return c;
  }

  /** Decodes one H.264 key frame (AVCC format, exactly as it sits in the mp4) with WebCodecs. */
  async function taDecodeAvc(track, sample, signal) {
    if (typeof VideoDecoder !== 'function' || typeof EncodedVideoChunk !== 'function') throw taFail('webcodecs', 'WebCodecs is not available');
    const c = track.cfg;
    if (!c || c.length < 7) throw taFail('codec', 'no avcC');
    const hex = n => (n < 16 ? '0' : '') + n.toString(16);
    const config = { codec: 'avc1.' + hex(c[1]) + hex(c[2]) + hex(c[3]), description: c.slice(), codedWidth: track.width, codedHeight: track.height, optimizeForLatency: true };
    let support = null;
    try { support = await VideoDecoder.isConfigSupported(config); } catch (_) { support = null; }
    if (!support || !support.supported) throw taFail('codec', 'the decoder does not support ' + config.codec);
    return new Promise((resolve, reject) => {
      let canvas = null, finished = false, decoder = null, timer = 0;
      const end = err => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        try { if (decoder && decoder.state !== 'closed') decoder.close(); } catch (_) {}
        if (err) reject(err); else if (canvas) resolve(canvas); else reject(taFail('decode', 'the decoder gave no picture'));
      };
      const onAbort = () => end(taFail('abort', 'stopped', true));
      if (signal) { if (signal.aborted) { onAbort(); return; } signal.addEventListener('abort', onAbort, { once: true }); }
      timer = window.setTimeout(() => end(taFail('decode', 'decoder timeout', true)), 8000);
      try {
        decoder = new VideoDecoder({
          output: frame => {
            try { if (!canvas) canvas = scaledCanvas(frame, frame.displayWidth || frame.codedWidth, frame.displayHeight || frame.codedHeight); } catch (_) {}
            try { frame.close(); } catch (_) {}
          },
          error: e => end(taFail('decode', (e && e.message) || 'decoder error'))
        });
        decoder.configure(support.config || config);
        decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: 0, data: sample }));
        decoder.flush().then(() => end(null), e => end(taFail('decode', (e && e.message) || 'flush failed')));
      } catch (e) { end(taFail('decode', (e && e.message) || 'decoder failed')); }
    });
  }

  async function taViaCodec(url, layout, track, signal, why) {
    if (!track || track.codec !== 'avc') throw taFail('codec', 'codec ' + (track ? track.codec : '?') + ' is left to the video element');
    let blanks = 0;
    for (const c of taPickSamples(track)) {
      const off = track.offsetOf(c.i), size = track.sizeOf(c.i);
      if (!(off > 0)) continue;
      const bytes = await taSample(url, layout, off, size, signal);
      const canvas = taRotate(await taDecodeAvc(track, bytes, signal), track.rotation);
      if (canvasState(canvas) === 'ok') return { canvas, at: c.t };
      blanks++;
      why.push('frame at ' + c.t.toFixed(1) + 's was black');
    }
    throw taFail(blanks ? 'blank' : 'sample', blanks ? 'only black pictures' : 'no key frame');
  }

  /** Adds `delta` to every chunk offset of a moov copy (stco / co64). */
  function taShiftOffsets(moov, delta) {
    const dv = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
    const walk = (start, end) => {
      for (const k of mp4Kids(moov, start, end)) {
        if (k.type === 'trak' || k.type === 'mdia' || k.type === 'minf' || k.type === 'stbl') walk(k.start + k.hdr, k.end);
        else if (k.type === 'stco') {
          const p = k.start + k.hdr, n = dv.getUint32(p + 4);
          for (let i = 0; i < n && p + 12 + i * 4 <= k.end; i++) dv.setUint32(p + 8 + i * 4, (dv.getUint32(p + 8 + i * 4) + delta) >>> 0);
        } else if (k.type === 'co64') {
          const p = k.start + k.hdr, n = dv.getUint32(p + 4);
          for (let i = 0; i < n && p + 16 + i * 8 <= k.end; i++) {
            const v = dv.getUint32(p + 8 + i * 8) * 4294967296 + dv.getUint32(p + 12 + i * 8) + delta;
            dv.setUint32(p + 8 + i * 8, Math.floor(v / 4294967296));
            dv.setUint32(p + 12 + i * 8, v >>> 0);
          }
        }
      }
    };
    const root = mp4Kids(moov, 0, moov.length)[0];
    if (root) walk(root.start + root.hdr, root.end);
  }

  /** A small playable blob: the start of the file, or ftyp + moov + the first MB of the mdat (moov moved in front). */
  async function taBlobFrom(url, layout, signal) {
    if (layout.kind === 'ebml' || layout.moovFirst) {
      const r = await taRange(url, 0, THUMB_VIDEO_BYTES, signal);
      if (!r.partial || !r.bytes.length) throw taFail('norange', 'the server does not answer Range requests');
      return new Blob([r.bytes], { type: layout.kind === 'ebml' ? 'video/webm' : 'video/mp4' });
    }
    if (!layout.ftyp || !layout.mdat) throw taFail('mp4', 'cannot rebuild the file');
    const payloadStart = layout.mdat.start + layout.mdat.hdr;
    const r = await taRange(url, payloadStart, THUMB_VIDEO_BYTES, signal);
    if (!r.partial || !r.bytes.length) throw taFail('norange', 'the server does not answer Range requests');
    const moov = layout.moov.slice();
    taShiftOffsets(moov, layout.ftyp.length + moov.length + 8 - payloadStart);
    const head = new Uint8Array(8);
    new DataView(head.buffer).setUint32(0, 8 + r.bytes.length);
    head.set([0x6d, 0x64, 0x61, 0x74], 4);
    return new Blob([layout.ftyp, moov, head, r.bytes], { type: 'video/mp4' });
  }

  async function taViaElement(url, layout, signal) {
    const blob = await taBlobFrom(url, layout, signal);
    const href = URL.createObjectURL(blob);
    const canvas = await videoToCanvas(href, { revoke: () => { try { URL.revokeObjectURL(href); } catch (_) {} }, timeout: 15000 });
    if (!canvas || canvasState(canvas) !== 'ok') throw taFail('blank', 'the video element gave no usable picture');
    return canvas;
  }

  /** v3.8.5: the key frame decoded in plain JavaScript (see 15e): the route for browsers without WebCodecs and with blank <video> frames. */
  async function taViaSoftware(url, layout, track, signal, why) {
    if (!track || track.codec !== 'avc' || !track.cfg) throw taFail('codec', 'not H.264: left to the video element');
    if (track.width * track.height > 2048 * 1152) throw taFail('codec', 'picture too large for the software decoder');
    let blanks = 0;
    for (const c of taPickSamples(track)) {
      const off = track.offsetOf(c.i), size = track.sizeOf(c.i);
      if (!(off > 0)) continue;
      const bytes = await taSample(url, layout, off, size, signal);
      let pic;
      try {
        pic = await h264DecodeSample(track.cfg, bytes, async row => {
          if (signal && signal.aborted) throw taFail('abort', 'stopped', true);
          if (row % 6 === 0) await new Promise(res => window.setTimeout(res, 0));      // let the page breathe
        });
      } catch (e) {
        if (e && e.taCode) throw e;
        throw taFail('soft', 'software decoder: ' + ((e && e.message) || 'failed'));
      }
      const cv = document.createElement('canvas');
      cv.width = pic.w; cv.height = pic.h;
      cv.getContext('2d').putImageData(new ImageData(pic.rgba, pic.w, pic.h), 0, 0);
      const canvas = taRotate(scaledCanvas(cv, pic.w, pic.h), track.rotation);
      if (canvasState(canvas) === 'ok') return { canvas, at: c.t };
      blanks++;
      why.push('frame at ' + c.t.toFixed(1) + 's was black');
    }
    throw taFail(blanks ? 'blank' : 'sample', blanks ? 'only black pictures' : 'no key frame');
  }

  /** @returns {Promise<{ canvas, route }>} route: codec (WebCodecs) | soft (JavaScript decoder) | element (<video>) */
  async function taJob(url, signal) {
    const why = [];
    const layout = await taLocate(url, signal);
    const track = layout.kind === 'mp4' ? taParseMoov(layout.moov) : null;
    if (layout.kind === 'mp4' && !track) why.push('index not readable');
    if (track && track.codec === 'avc' && typeof VideoDecoder === 'function') {
      try { const r = await taViaCodec(url, layout, track, signal, why); return { canvas: r.canvas, route: 'codec' }; }
      catch (e) { if (e && e.taCode === 'abort') throw e; why.push('codec: ' + ((e && e.message) || 'failed')); }
    } else why.push('codec: WebCodecs not available');
    if (track && track.codec === 'avc') {
      try { const r = await taViaSoftware(url, layout, track, signal, why); return { canvas: r.canvas, route: 'soft' }; }
      catch (e) { if (e && e.taCode === 'abort') throw e; why.push('soft: ' + ((e && e.message) || 'failed')); }
    }
    if (IS_ANDROID) why.push('element: skipped on Android (its video frames come out blank)');
    else {
      try { return { canvas: await taViaElement(url, layout, signal), route: 'element' }; }
      catch (e) { if (e && e.taCode === 'abort') throw e; why.push('element: ' + ((e && e.message) || 'failed')); }
    }
    throw taFail('nopicture', why.join(' | '));
  }

  /* ---- queue ---- */

  function taNext() {
    while (ta.queue.length) {
      let best = 0;
      for (let i = 1; i < ta.queue.length; i++) if (ta.queue[i].prio < ta.queue[best].prio) best = i;
      const item = ta.queue.splice(best, 1)[0];
      item.wants = item.wants.filter(fn => { try { return fn(); } catch (_) { return false; } });
      if (!item.wants.length) { ta.items.delete(item.key); continue; }       // nobody looks at it any more: asked again when it returns to view
      if (ta.started >= TA_SESSION_MAX || state.thumbBytes >= TA_BUDGET_BYTES) {
        item.state = 'skipped'; ta.skipped++;
        if (!ta.budgetNoted) { ta.budgetNoted = true; taNote(item.url, 'limit of this page reached (' + ta.started + ' videos, ' + formatSize(state.thumbBytes) + ')'); }
        continue;
      }
      return item;
    }
    return null;
  }

  function taPump() {
    if (settings.thumbnailProbe !== 'auto') return;
    while (ta.active < TA_CONCURRENCY && ta.queue.length) {
      if (document.hidden) return;
      const item = taNext();
      if (!item) return;
      ta.active++;
      item.state = 'running';
      taRun(item).catch(err => diagNote('thumb-auto', item.url, err)).then(() => { ta.active--; window.setTimeout(taPump, 150); });
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) taPump(); });

  function taLocalHit(key) {
    const mem = thumbCache.get(key);
    if (mem && mem.url && !mem.remote) return Promise.resolve(mem);
    return getThumbFromDB(key).then(th => {
      if (th && th.url && !th.remote) { thumbCache.set(key, { url: th.url, canvas: null, kind: th.kind, remote: false }); return th; }
      return null;
    }).catch(() => null);
  }

  async function taRun(item) {
    const { key, url } = item;
    const hit = await taLocalHit(key);
    if (hit) { item.state = 'done'; paintCardThumbs(key, hit.url); queueRowUpdate(); return; }        // the cache is always asked before the network
    if (settings.thumbnailProbe !== 'auto') { item.state = ''; ta.items.delete(key); return; }
    if (taFailMem.has(key)) { item.state = 'fail'; if (liveForce.has(key)) queueRowUpdate(); return; }
    if (thumbsBlocked()) {                                                                            // no pixel can be read: a row shows the video itself
      item.state = 'fail'; liveForce.add(key); thumbFailed.add(key); queueRowUpdate(); return;
    }
    ta.started++;
    const ctl = new AbortController();
    ta.controllers.add(ctl);
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; ctl.abort(); }, TA_TOTAL_MS);
    try {
      const res = await taJob(url, ctl.signal);
      let dataUrl = '';
      try { dataUrl = res.canvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY); } catch (_) { dataUrl = ''; }
      if (!/^data:image\/jpeg/.test(dataUrl)) throw taFail('export', 'the picture could not be exported');
      const cur = thumbCache.get(key);
      if (!(cur && cur.url && !cur.remote)) commitThumb(key, dataUrl, null, 'frame', false);
      item.state = 'done';
      ta.ok++;
      if (res.route === 'codec') ta.viaCodec++; else if (res.route === 'soft') ta.viaSoft++; else ta.viaElement++;
      thumbStats.rescued++;
    } catch (err) {
      const stopped = err && err.taCode === 'abort' && !timedOut;
      if (stopped) { item.state = ''; ta.items.delete(key); return; }
      const code = timedOut ? 'timeout' : ((err && err.taCode) || 'net');
      taNote(url, code + ': ' + ((err && err.message) || 'failed'));
      const permanent = !timedOut && (!!(err && err.taCode && err.taPerm) || /HTTP 4\d\d/.test((err && err.message) || ''));   // 404 / 403 will not change in 15 s
      if (!permanent && ++item.tries < 2) {                                                           // network trouble: one more try later
        item.state = 'queued';
        window.setTimeout(() => { if (settings.thumbnailProbe === 'auto') { ta.queue.push(item); taPump(); } }, 15000);
        return;
      }
      item.state = 'fail';
      ta.failed++;
      thumbStats.failed++;
      if (permanent) { taFailMem.set(key, Date.now()); taFailSave(); }
      if (code === 'nopicture' || code === 'blank' || code === 'decode') { liveForce.add(key); thumbFailed.add(key); }   // rows: show the video itself
      queueRowUpdate();
    } finally {
      window.clearTimeout(timer);
      ta.controllers.delete(ctl);
    }
  }

  /** The one entry point: `alive()` says whether anybody still looks at the place where the picture goes. */
  function thumbAutoAsk(key, url, alive, prio) {
    if (settings.thumbnailProbe !== 'auto' || !key || !url || !/^https?:/i.test(url)) return;
    try { if (navigator.connection && navigator.connection.saveData) return; } catch (_) {}       // data saver: no requests of ours
    let item = ta.items.get(key);
    if (item && item.state === 'done' && !thumbCache.has(key)) { ta.items.delete(key); item = null; }
    if (item) {
      if (item.state === 'queued') { if (item.wants.length < 8) item.wants.push(alive); item.prio = Math.min(item.prio, prio); }
      return;
    }
    item = { key, url, prio, wants: [alive], state: 'queued', tries: 0 };
    ta.items.set(key, item);
    ta.queue.push(item);
    taPump();
  }

  /* ---- who is in view ---- */

  let taIO = null;
  const taWatchMap = new WeakMap();
  function taWatch(el, onChange) {
    if (!el) return;
    if (typeof IntersectionObserver !== 'function') { onChange(true); return; }
    if (!taIO) {
      taIO = new IntersectionObserver(records => {
        for (const rec of records) {
          const fn = taWatchMap.get(rec.target);
          if (!fn) continue;
          if (!rec.target.isConnected) { try { taIO.unobserve(rec.target); } catch (_) {} taWatchMap.delete(rec.target); continue; }
          fn(rec.isIntersecting);
        }
      }, { rootMargin: '240px 0px', threshold: 0.01 });
    }
    taWatchMap.set(el, onChange);
    taIO.observe(el);
  }

  /** A lock card: asked while it is in view. */
  function cardAutoWatch(entry) {
    if (settings.thumbnailProbe === 'auto') seqKick();   // v3.8.7: the sequencer does the asking, in page order (not by what is in view)
  }

  /** A Download / Saved row: asked while it is in view and the list is open. kind 'row' | 'saved'. */
  function rowAutoWatch(ref, kind) {
    if (settings.thumbnailProbe !== 'auto' || ref.taWatch || !ref.thumb) return;
    if (kind === 'row' && settings.lockVideo) { seqKick(); return; }   // v3.8.7: videos of this page are done by the sequencer
    ref.taWatch = true;
    const keyOf = () => kind === 'row' ? ref.rec.key : ref.item.k;
    const urlOf = () => kind === 'row' ? ref.rec.url : ref.item.u;
    const alive = () => settings.thumbnailProbe === 'auto' && ref.seen && !!ref.row && ref.row.isConnected
      && (kind === 'row' ? dlActive() : svActive()) && !thumbCache.has(keyOf());
    taWatch(ref.thumb, visible => {
      ref.seen = visible;
      if (visible && !thumbCache.has(keyOf())) thumbAutoAsk(keyOf(), urlOf(), alive, kind === 'row' ? 1 : 2);
    });
  }

  function taResetRows() {
    for (const ref of dlUI.rows.values()) { ref.taWatch = false; ref.seen = false; }
    for (const ref of svUI.rows.values()) { ref.taWatch = false; ref.seen = false; }
  }

  /** Mode left "Auto" (or the page is going away): requests stop, the queue is emptied, watchers are dropped. */
  function taStop() {
    for (const c of ta.controllers) { try { c.abort(); } catch (_) {} }
    ta.controllers.clear();
    ta.queue.length = 0;
    for (const [k, item] of Array.from(ta.items)) if (item.state === 'queued' || item.state === 'running') ta.items.delete(k);
    if (taIO) { try { taIO.disconnect(); } catch (_) {} taIO = null; }
    taResetRows();
  }

  function taDiag() {
    return {
      mode: settings.thumbnailProbe, webcodecs: typeof VideoDecoder === 'function', started: ta.started, ok: ta.ok, failed: ta.failed, skipped: ta.skipped,
      viaCodec: ta.viaCodec, viaSoft: ta.viaSoft, viaElement: ta.viaElement, queued: ta.queue.length, active: ta.active, requests: state.thumbRequests,
      bytes: state.thumbBytes, failMemory: taFailMem.size, liveForced: liveForce.size, recent: ta.log.slice()
    };
  }

  /** A small playable blob of a video (also for a moov at the end): used by the live preview of a row. */
  async function taPlayable(url, signal) {
    return taBlobFrom(url, await taLocate(url, signal), signal);
  }

  const thumbWhy = [];
  function noteWhy(text) {
    if (thumbWhy.length && thumbWhy[thumbWhy.length - 1].endsWith(text)) return;
    thumbWhy.push(new Date().toISOString().slice(11, 19) + ' ' + text);
    while (thumbWhy.length > 10) thumbWhy.shift();
  }

  /** true when the canvas would be tainted by this video (cross-origin without CORS): its pixels cannot be read back */
  function isTaintedSource(video) {
    try {
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      const x = c.getContext('2d');
      x.drawImage(video, 0, 0, 1, 1);
      x.getImageData(0, 0, 1, 1);
      return false;
    } catch (_) { return true; }
  }

  /** A decoded frame of any <video> of the page (locked-and-opened, opened by the site, or the script is Off). */
  const blankTries = new WeakMap();
  const goodFrame = new WeakSet();     // videos whose thumbnail was taken after the first second
  function captureAny(video, entry) {
    if (!(video instanceof HTMLVideoElement)) return false;
    if (video.readyState < 2 || !(video.videoWidth > 0)) {
      noteWhy('no decoded frame yet (readyState ' + video.readyState + ')');
      return false;
    }
    const key = keyOfVideo(video, entry || videoStates.get(video));
    if (!key) return false;
    const old = thumbCache.get(key);
    if (old && old.kind === 'poster' && !old.remote) return true;
    if (old && old.kind === 'frame' && !old.early) return true;     // a finished picture exists (saved or in memory): nothing more to do
    const pos = video.currentTime || 0;
    // a tainted canvas cannot be checked for black: do not draw it before Firefox has really painted a frame
    // (an element that is not on screen paints nothing). A readable canvas is checked for black after drawing instead.
    const painted = typeof video.mozPaintedFrames === 'number' ? video.mozPaintedFrames : -1;
    // v3.6.7: mozPaintedFrames is Firefox-only; other browsers get -1 and skip this check
    if (painted === 0 && isTaintedSource(video)) {
      thumbStats.unpainted++;
      noteWhy('cross-origin frame not painted yet (mozPaintedFrames 0)');
      const n = (blankTries.get(video) || 0) + 1;
      blankTries.set(video, n);
      if (n <= 12) window.setTimeout(() => captureAny(video, entry), 500 * Math.min(n, 6));
      return false;
    }
    const ok = storeThumb(key, video, video.videoWidth, video.videoHeight, 'frame', videoURLOf(video, entry || videoStates.get(video)), pos);
    if (ok && pos >= 1) goodFrame.add(video);
    if (!ok) {                                   // blank (Android): look again when a frame is presented, and a little later
      noteWhy('frame looked blank / black');
      const n = (blankTries.get(video) || 0) + 1;
      blankTries.set(video, n);
      if (n <= 8) {
        if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(() => captureAny(video, entry));
        window.setTimeout(() => captureAny(video, entry), 600 * n);
      }
    }
    return ok;
  }

  function captureFrame(entry) {
    if (entry && entry.element) captureAny(entry.element, entry);
  }

  /** Remember a duration the browser itself reported (the video element knows it: no request of ours). */
  function noteVideoDuration(video) {
    if (!(video instanceof HTMLVideoElement) || !(Number.isFinite(video.duration) && video.duration > 0)) return;
    const entry = videoStates.get(video);
    const key = keyOfVideo(video, entry);
    if (!key) return;
    learnInfo(key, video.duration, 0);
    const url = videoURLOf(video, entry);
    const tag = key + ':' + Math.round(video.duration);
    if (url && !dlMetaSaved.has(tag)) {
      dlMetaSaved.add(tag);
      saveVideoCache({ videoSrc: url, videoDuration: video.duration, videoSize: 0, probed: false });
    }
    queueRowUpdate();
  }

  function onMediaEvent(event) {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement)) return;
    if (event.type === 'loadeddata') captureAny(video);
    else if (event.type === 'timeupdate') {                              // v3.6.5: the frame after the first second (the opening is often black)
      if (video.currentTime < 1.2 || goodFrame.has(video)) return;
      captureAny(video);
      return;
    } else if (event.type === 'playing' || event.type === 'seeked' || event.type === 'pause') {   // a frame that was blank earlier is caught here
      const key = keyOfVideo(video, videoStates.get(video));
      const cur = key ? thumbCache.get(key) : null;
      if (key && (!cur || cur.early || (!cur.url && cur.kind === 'frame'))) captureAny(video);
      return;
    }
    noteVideoDuration(video);
  }
  for (const type of ['loadeddata', 'loadedmetadata', 'durationchange', 'playing', 'seeked', 'pause', 'timeupdate']) document.addEventListener(type, onMediaEvent, true);

  /** Frames / durations of videos that were already decoded before we looked (the page opened them, or the script is Off). */
  function sweepVideos() {
    for (const video of document.querySelectorAll('video')) {
      if (video.readyState < 1) continue;
      noteVideoDuration(video);
      if (video.readyState >= 2) captureAny(video);
    }
  }

  /* ---- duration / size knowledge ---- */

  function learnInfo(key, duration, size) {
    if (!key) return false;
    savedTouch(key, duration, size);
    let info = dlInfo.get(key);
    if (!info) { info = { duration: 0, size: 0, state: '', fails: 0, retryAt: 0 }; dlInfo.set(key, info); }
    let changed = false;
    if (duration > 0 && !(info.duration > 0)) { info.duration = duration; changed = true; }
    if (size > 0 && !(info.size > 0)) { info.size = size; changed = true; }
    return changed;
  }

  /** Called by updatePlaceholderInfo: an entry just learned (or re-showed) its duration / size. */
  function dlInfoChanged(entry) {
    if (!entry || entry.kind !== 'video' || entry.audio) return;
    if (!(entry.videoDuration > 0 || entry.videoSize > 0)) return;
    const key = thumbKey(entry);
    if (!key) return;
    learnInfo(key, entry.videoDuration, entry.videoSize);
    queueRowUpdate();
  }

  /** IndexedDB (no network): thumbnails + durations + sizes remembered from earlier visits, for rows not hydrated yet. */
  function hydrateRows(rows) {
    const need = [];
    for (const rec of rows) {
      if (rec.live && !dlHydrated.has(rec.key)) { dlHydrated.add(rec.key); need.push(rec.key); }
    }
    if (!need.length) return Promise.resolve();
    return Promise.all([idbGetThumbs(need).then(m => verifyStoredThumbs(m, idbDeleteThumb)), idbGetVideoMetaMany(need)]).then(([thumbs, metas]) => {
      for (const [key, th] of thumbs) if (!thumbCache.has(key)) thumbCache.set(key, { url: th.url, canvas: null, kind: th.kind, remote: !!th.remote });
      for (const [key, m] of metas) learnInfo(key, m.duration, m.size);
    }).catch(() => {}).then(() => {
      for (const key of need) dlHydrateDone.add(key);   // only now may a lookup (network) be considered for these videos
      queueRowUpdate();
      if (dlActive()) autoRowInfo();
    });
  }

  /** { ok, url, sameOrigin } or { ok: false, reason: 'stream' | 'bad' } - a fake link is never produced. */
  function linkInfo(raw) {
    let u;
    try { u = new URL(raw, document.baseURI); } catch (_) { return { ok: false, reason: 'bad' }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false, reason: 'bad' };
    if (/\.(m3u8|mpd)$/i.test(u.pathname)) return { ok: false, reason: 'stream' };
    const sameOrigin = u.origin === location.origin;
    // native: <a download> (same origin) | gm: manager download (another origin, up.shahvani.com) | tab: no manager -> new tab
    return { ok: true, url: u.href, sameOrigin, mode: sameOrigin ? 'native' : (GM_FN.download ? 'gm' : 'tab') };
  }

  /** File name for a manager download: the last path segment of the URL (always with an extension). */
  function fileNameOf(url) {
    let name = '';
    try { name = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || ''); } catch (_) {}
    name = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
    if (!name) name = 'video';
    if (!/\.[A-Za-z0-9]{2,5}$/.test(name)) name += '.mp4';
    return name;
  }

  /** Rows of the Download list: videos of this page (DOM order, same numbering as the cards) + selected ones that left the page. */
  function downloadRows() {
    const rows = [];
    const live = new Set();
    let n = 0;
    for (const el of document.querySelectorAll('video')) {
      const entry = videoStates.get(el);
      const url = videoURLOf(el, entry);
      if (!url) continue;
      n++;
      const key = hashKey(videoKeyUrl(url));
      if (live.has(key)) continue;
      live.add(key);
      const snap = selection.get(key);
      const known = dlInfo.get(key);
      const duration = (entry && entry.videoDuration > 0 ? entry.videoDuration : 0)
        || (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0)
        || (known ? known.duration : 0) || (snap ? snap.d : 0);
      const size = (entry && entry.videoSize > 0 ? entry.videoSize : 0) || (known ? known.size : 0) || (snap ? snap.s : 0);
      let poster = '';
      try {
        const raw = (entry && entry.poster) || el.getAttribute('poster') || '';
        if (raw && isUsableURL(raw) && !isBlobURL(raw)) poster = new URL(raw, document.baseURI).href;
      } catch (_) {}
      rows.push({ key, url, index: n, duration, size, live: true, poster, opened: el.readyState >= 1, decoded: el.readyState >= 2 });
    }
    // v3.6.3: only videos of THIS page are listed, selectable, downloadable and copyable (no rows left over from other pages)
    return rows;
  }

  /** Drops selected videos that are not on this page (page changed, video removed). Waits until the page is parsed. */
  function pruneSelection() {
    const here = pageKey();
    if (here !== selectionPage) { selectionPage = here; if (selection.size) { selection.clear(); saveSelection(); } dlHydrated.clear(); return; }
    if (!selection.size || document.readyState === 'loading') return;
    const live = new Set(downloadRows().map(rec => rec.key));
    let changed = false;
    for (const key of Array.from(selection.keys())) {
      if (!live.has(key)) { selection.delete(key); changed = true; }
    }
    if (changed) saveSelection();
  }

  function selectedRecs() {
    pruneSelection();
    return downloadRows().filter(rec => selection.has(rec.key));
  }

  function selectRec(rec, on, noSave) {
    if (on) {
      if (!selection.has(rec.key) && selection.size >= MAX_SELECTION) { setStatus('stDlLimit', { n: MAX_SELECTION }, true); return false; }
      selection.set(rec.key, { k: rec.key, u: rec.url, i: rec.index, d: rec.duration, s: rec.size });
    } else {
      selection.delete(rec.key);
    }
    if (!noSave) saveSelection();
    return true;
  }

  function tabLabel(id, key) {
    if (id === 'download') pruneSelection();
    return id === 'download' && selection.size ? t(key) + ' (' + selection.size + ')' : t(key);
  }

  /** The Download list is live only while the menu is OPEN (a closed menu keeps its DOM: nothing may refresh, probe or preview then). */
  function dlActive() {
    return !!(dlUI.box && dlUI.box.isConnected && state.open);
  }

  function svActive() {
    return !!(svUI.box && svUI.box.isConnected && state.open);
  }

  /** A video whose size or duration is still unknown and whose lookup is not running / out of tries. */
  function infoEligible(rec) {
    if (!rec.live || !dlHydrateDone.has(rec.key) || !linkInfo(rec.url).ok || (rec.duration > 0 && rec.size > 0)) return false;
    const known = dlInfo.get(rec.key);
    if (!known || !known.state) return true;
    return known.state === 'fail' && known.fails < INFO_MAX_FAILS && Date.now() >= known.retryAt;
  }

  function missingInfoRecs() {
    return downloadRows().filter(infoEligible);
  }

  /** Sum of the selected videos: only what is known is counted; `unknown` = selected videos without size or duration. */
  function selectionTotals() {
    let size = 0;
    let duration = 0;
    let unknown = 0;
    for (const item of selection.values()) {
      if (item.s > 0) size += item.s;
      if (item.d > 0) duration += item.d;
      if (!(item.s > 0 && item.d > 0)) unknown++;
    }
    return { size, duration, unknown };
  }

  function refreshDownloadUI() {
    pruneSelection();
    const ui = state.ui;
    if (ui) {
      const tab = ui.tabs.querySelector('[data-tab="download"]');
      if (tab) tab.textContent = tabLabel('download', 'tabDownload');
    }
    if (dlUI.count && dlUI.count.isConnected) {
      dlUI.count.textContent = t('dlSelectedCount', { n: selection.size, m: dlUI.rows.size });
      if (dlUI.total) {
        const sum = selectionTotals();
        dlUI.total.textContent = t('dlTotals', { dur: formatDuration(sum.duration) || '0:00', size: formatSize(sum.size) || '0 MB' })
          + (sum.unknown ? t('dlTotalsUnknown', { u: sum.unknown }) : '');
      }
      if (dlUI.btnDl) dlUI.btnDl.refresh();
      if (dlUI.btnCopy) dlUI.btnCopy.refresh();
      if (dlUI.btnSaved) dlUI.btnSaved.textContent = t('svOpen', { n: saved.size });
      if (dlUI.queue) {
        const line = dlStatusLine();
        dlUI.queue.textContent = line;
        dlUI.queue.style.display = line ? '' : 'none';
      }
      if (dlUI.btnRetry) {
        const n = dlQ.failed.length;
        const show = n > 0 && !dlQ.running && !dlQ.pending.length;
        dlUI.btnRetry.style.display = show ? '' : 'none';
        if (show) dlUI.btnRetry.textContent = t('dlRetry', { n });
      }
    }
    refreshSavedUI();
  }

  /** Brings every row checkbox in line with the selection (in place - no list rebuild). */
  function syncDownloadRows() {
    for (const [key, ref] of Array.from(dlUI.rows)) {
      const on = selection.has(key);
      ref.cb.setAttribute('data-on', on ? '1' : '0');
      ref.cb.setAttribute('aria-checked', String(on));
      if (!on && !ref.rec.live) { ref.row.remove(); dlUI.rows.delete(key); }   // selected video that left the page
    }
    refreshDownloadUI();
  }

  function toggleRow(rec) {
    if (!selectRec(rec, !selection.has(rec.key))) return;
    syncDownloadRows();
  }

  function setAllSelected(on) {
    pruneSelection();
    if (on) {
      for (const rec of downloadRows()) if (!selectRec(rec, true, true)) break;
    } else {
      selection.clear();
    }
    saveSelection();
    syncDownloadRows();
  }

  function clickAnchor(url, attrs) {
    try {
      const a = document.createElement('a');
      a.href = url;
      for (const [name, value] of Object.entries(attrs)) a.setAttribute(name, value);
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      (state.ui ? state.ui.root : (document.body || document.documentElement)).appendChild(a);
      a.click();
      window.setTimeout(() => a.remove(), 1000);
      return true;
    } catch (_) { return false; }
  }

  /** One plain <a download> click (same origin). Inside our shadow root, so the page's own click handlers never see it. */
  function triggerDownload(url) {
    return clickAnchor(url, { download: '' });
  }

  /** Last resort for another origin without a manager: the video opens in a new tab and can be saved from there. */
  const sleepMs = ms => new Promise(resolve => window.setTimeout(resolve, ms));

  /** The last download problem stays on screen (a toast is gone before it can be read). */
  function dlReport(text) {
    if (text) diagNote('download', '', text);
    for (const el of [dlUI.err, svUI.err]) {
      if (el && el.isConnected) {
        el.textContent = text || '';
        el.style.display = text ? '' : 'none';
        if (text && dlQ.openList.length) {   // v3.8.7: a tab opened without a tap is blocked by the browser: tappable links instead
          dlQ.openList.slice(0, 6).forEach((u, i) => {
            const a = document.createElement('a');
            a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.referrerPolicy = 'origin';
            a.textContent = t('dlOpenLink', { i: i + 1 });
            a.style.display = 'block';
            el.append(a);
          });
        }
      }
    }
  }

  function errCode(e) {
    if (!e) return 'error';
    let detail = '';
    if (e.details) detail = typeof e.details === 'string' ? e.details : (e.details.current || e.details.error || '');
    return String(e.error || e.message || 'error') + (detail ? ' (' + String(detail).slice(0, 80) + ')' : '');
  }


  const DL_CONCURRENCY = IS_ANDROID ? 2 : 3;   // manager downloads running at the same time (the browser keeps its own queue)
  const DL_FIRST_ANSWER_MS = 20000;            // v3.6.4: a manager downloader that says NOTHING for this long has not started (it used to count as 'running')
  const dlQ = { pending: [], running: 0, total: 0, done: 0, skipped: 0, failed: [], active: new Set(), tabLinks: [], openList: [], anchor: Promise.resolve(), via: {} };
  const dlLog = [];   // v3.6.4: how each recent download was started (diagnostics)
  function dlLogAdd(name, via, ok, err) {
    dlLog.push({ t: new Date().toISOString().slice(11, 19), name: String(name).slice(0, 40), via, ok: !!ok, err: String(err || '').slice(0, 140) });
    while (dlLog.length > 14) dlLog.shift();
  }

  /**
   * Stage 1: the manager's own downloader. { ok } | { ok: false, err, silent? }.
   * v3.6.4 (strict): it counts as started only after an answer - finished, or a progress report. A downloader that stays
   * silent is aborted and reported as failed so the next way is tried (before: silence counted as success, nothing downloaded).
   */
  function gmDownloadStage(url, name, withHeaders, strict) {
    return new Promise(resolve => {
      let settled = false;
      let watchdog = 0;
      let got = false;
      let handle = null;
      const done = result => { if (settled) return; settled = true; window.clearTimeout(watchdog); resolve(result); };
      const arm = () => {
        window.clearTimeout(watchdog);
        watchdog = window.setTimeout(() => {
          if (got || !strict) { done({ ok: true, running: true }); return; }
          try { if (handle && typeof handle.abort === 'function') handle.abort(); } catch (_) {}
          done({ ok: false, err: 'no answer from the downloader (' + gmHandler() + ')', silent: true });
        }, got ? DL_STALL_MS : DL_FIRST_ANSWER_MS);
      };
      try {
        arm();
        const details = {
          url,
          name,
          saveAs: false,
          conflictAction: 'uniquify',
          onload: () => done({ ok: true }),
          onerror: e => done({ ok: false, err: errCode(e) }),
          ontimeout: () => done({ ok: false, err: 'timeout' }),
          onprogress: () => { got = true; arm(); }
        };
        if (withHeaders) details.headers = refererHeader(url);
        handle = GM_FN.download(details);
        if (handle && typeof handle.then === 'function') handle.then(() => done({ ok: true }), e => done({ ok: false, err: errCode(e) }));
      } catch (err) {
        done({ ok: false, err: errCode(err) });
      }
    });
  }

  /**
   * Stage 2 (the manager's downloader failed): the manager fetches the file as a blob and the browser saves it from a
   * same-origin blob link. The whole file is held in memory meanwhile, so it is skipped above BLOB_MAX.
   */
  /* v3.8.7: the memory routes hold a whole file in RAM, so they run ONE AT A TIME, show a percentage, and the browser is asked to
   * warn before the tab is closed while one is running. */
  let memLane = Promise.resolve();
  let memActive = 0;
  const memLeaveGuard = e => { e.preventDefault(); e.returnValue = ''; return ''; };
  function inMemoryLane(task) {
    const run = memLane.then(async () => {
      if (++memActive === 1) window.addEventListener('beforeunload', memLeaveGuard);
      try { return await task(); } finally { if (--memActive === 0) window.removeEventListener('beforeunload', memLeaveGuard); }
    });
    memLane = run.catch(() => {});
    return run;
  }
  let dlPctAt = 0, dlPctLast = -1;
  function dlPct(name, loaded, total) {
    if (!(loaded > 0) || !(total > 0)) return;
    const p = Math.min(99, Math.floor(loaded * 100 / total));
    const now = Date.now();
    if (p === dlPctLast || now - dlPctAt < 500) return;
    dlPctLast = p; dlPctAt = now;
    setStatus('stDlPct', { name, p });
  }
  function gmBlobStage(url, name, size) { return inMemoryLane(() => gmBlobStageRaw(url, name, size)); }
  function fetchBlobStage(url, name, size) { return inMemoryLane(() => fetchBlobStageRaw(url, name, size)); }

  function gmBlobStageRaw(url, name, size) {
    dlPctLast = -1;
    return new Promise(resolve => {
      if (!GM_FN.request) { resolve({ ok: false, err: 'no request API' }); return; }
      if (size > BLOB_MAX) { resolve({ ok: false, err: 'too big for the memory fallback (' + formatSize(size) + ')' }); return; }
      let settled = false;
      let watchdog = 0;
      let handle = null;
      let got = false;
      const done = result => { if (settled) return; settled = true; window.clearTimeout(watchdog); resolve(result); };
      const arm = () => {
        window.clearTimeout(watchdog);
        watchdog = window.setTimeout(() => {
          try { if (handle && handle.abort) handle.abort(); } catch (_) {}
          if (!got) gmNoteTimeout(url);
          done({ ok: false, err: got ? 'no progress' : 'no answer (is Tampermonkey waiting for a permission?)' });
        }, got ? DL_STALL_MS : DL_FIRST_ANSWER_MS);
      };
      try {
        arm();
        handle = GM_FN.request({
          method: 'GET',
          url,
          headers: refererHeader(url),
          responseType: 'blob',
          onreadystatechange: () => { got = true; arm(); },
          onprogress: p => {
            got = true; arm();
            // v3.8.3: the memory route has a hard limit even when the size was unknown
            if (p && p.loaded > BLOB_MAX) { try { if (handle && handle.abort) handle.abort(); } catch (_) {} done({ ok: false, err: 'too big for the memory fallback' }); return; }
            if (p) dlPct(name, p.loaded, p.total > 0 ? p.total : size);
          },
          onload: r => {
            const blob = r.response;
            if (r.status < 200 || r.status >= 300) { done({ ok: false, err: 'HTTP ' + r.status }); return; }
            if (!blob || typeof blob.size !== 'number' || !blob.size) { done({ ok: false, err: 'empty answer' }); return; }
            if (/^text\/|json|html/i.test(blob.type || '')) { done({ ok: false, err: 'not a video (' + blob.type + ')' }); return; }
            let href = '';
            try { href = URL.createObjectURL(blob); } catch (e) { done({ ok: false, err: errCode(e) }); return; }
            clickAnchor(href, { download: name });
            window.setTimeout(() => { try { URL.revokeObjectURL(href); } catch (_) {} }, 120000);
            done({ ok: true });
          },
          onerror: () => done({ ok: false, err: 'request failed' }),
          ontimeout: () => done({ ok: false, err: 'timeout' }),
          onabort: () => done({ ok: false, err: 'aborted' })
        });
      } catch (err) {
        done({ ok: false, err: errCode(err) });
      }
    });
  }

  /** Stage 3 (v3.6.3): the page's own fetch - only works when the other host sends CORS headers. */
  async function fetchBlobStageRaw(url, name, size) {
    dlPctLast = -1;
    if (!NATIVE.fetch) return { ok: false, err: 'no fetch' };
    if (size > BLOB_MAX) return { ok: false, err: 'too big for the memory fallback (' + formatSize(size) + ')' };
    try {
      const res = await NATIVE.fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return { ok: false, err: 'page fetch: HTTP ' + res.status };
      let blob;
      const declared = parseInt(res.headers.get('content-length') || '0', 10);
      if (declared > BLOB_MAX) { try { res.body && res.body.cancel(); } catch (_) {} return { ok: false, err: 'too big for the memory fallback (' + formatSize(declared) + ')' }; }
      if (res.body && res.body.getReader) {   // v3.8.3: read with a hard memory limit
        const reader = res.body.getReader();
        const chunks = [];
        let got = 0;
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          got += part.value.length;
          if (got > BLOB_MAX) { try { reader.cancel(); } catch (_) {} return { ok: false, err: 'too big for the memory fallback' }; }
          chunks.push(part.value);
          dlPct(name, got, declared > 0 ? declared : size);
        }
        blob = new Blob(chunks, { type: res.headers.get('content-type') || '' });
      } else blob = await res.blob();
      if (!blob.size) return { ok: false, err: 'page fetch: empty answer' };
      if (/^text\/|json|html/i.test(blob.type || '')) return { ok: false, err: 'page fetch: not a video (' + blob.type + ')' };
      const href = URL.createObjectURL(blob);
      clickAnchor(href, { download: name });
      window.setTimeout(() => { try { URL.revokeObjectURL(href); } catch (_) {} }, 120000);
      return { ok: true };
    } catch (err) {
      return { ok: false, err: 'page fetch: ' + errCode(err) };
    }
  }

  /** One plain <a download> click, serialised: clicks are spaced out so the browser (Firefox for Android in particular) does not drop any. */
  function nativeClick(url) {
    const gap = IS_ANDROID ? 2000 : DOWNLOAD_GAP_MS;
    const run = dlQ.anchor.then(() => { triggerDownload(url); return sleepMs(gap); });
    dlQ.anchor = run.catch(() => {});
    return run;
  }

  /**
   * One job - the browser saves every file (v3.6.6: the "Download method" choice is gone):
   *   same origin   -> a plain link (Firefox's own download; Android asks once per file, nothing a page can change).
   *   another origin -> the manager fetches the bytes as a blob (the browser may not read them itself) and the browser saves
   *                     that blob; then the page's own fetch (when the host sends CORS headers).
   *   last resort    -> the manager's own downloader (streams to disk). Only reached when a file is too big to be held in memory
   *                     or both routes above failed; it must answer within 20 s, otherwise the file counts as failed.
   * Whatever starts a file reports how ('via'): it is shown in the summary and in the diagnostics.
   */
  async function runDownloadJob(job) {
    const name = fileNameOf(job.url);
    const notes = [];
    const started = via => { dlLogAdd(name, via, true, ''); return { ok: true, name, via }; };
    if (job.mode === 'tab') { dlQ.tabLinks.push(job.url); dlLogAdd(name, 'tab', false, 'no Tampermonkey download'); return { ok: false, name, err: 'no Tampermonkey download (link listed below)' }; }
    if (job.mode === 'native') { await nativeClick(job.url); return started('link'); }

    let size = (dlInfo.get(job.key) && dlInfo.get(job.key).size) || (selection.get(job.key) && selection.get(job.key).s) || (saved.get(job.key) && saved.get(job.key).s) || 0;
    if (!(size > 0)) {   // v3.8.3: an unknown size is looked up first (a HEAD, no body), so the memory limit can be applied
      try { const hi = await headInfo(job.url); if (hi && hi.size > 0) size = hi.size; } catch (_) {}
    }
    const streamOk = !!GM_FN.download && gmMode() !== 'disabled';
    const memoryOk = size > 0 && size <= BLOB_MAX;
    const stream = async () => {
      setStatus('stDlGmStart', { i: dlQ.done + dlQ.failed.length + 1, n: dlQ.total, name });
      let last = await gmDownloadStage(job.url, name, true, true);
      if (!last.ok && !last.silent) last = await gmDownloadStage(job.url, name, false, true);
      if (last.ok) { if (last.running) setStatus('stDlGmRunning', { name }); return started('tm'); }
      notes.push('Tampermonkey downloader: ' + last.err);
      return null;
    };
    if (streamOk && !memoryOk) { const r = await stream(); if (r) return r; }   // big or unknown size: stream to disk first
    if (GM_FN.request) {
      setStatus('stDlBlob', { name });
      const second = await gmBlobStage(job.url, name, size);
      if (second.ok) return started('tm-blob');
      notes.push('manager blob: ' + second.err);
    } else {
      notes.push('no Tampermonkey request API');
    }
    const third = await fetchBlobStage(job.url, name, size);
    if (third.ok) return started('page-fetch');
    notes.push(third.err);
    if (streamOk && memoryOk) { const r = await stream(); if (r) return r; }
    const err = notes.join(' | ');
    dlLogAdd(name, 'failed', false, err);
    return { ok: false, name, err };
  }

  function dlStatusLine() {
    return dlQ.total ? t('stDlQueue', { i: dlQ.done + dlQ.failed.length, n: dlQ.total, f: dlQ.failed.length }) : '';
  }

  function dlFinish() {
    const failed = dlQ.failed.slice();
    const done = dlQ.done;
    const skipped = dlQ.skipped;
    const viaKeys = { tm: 'viaTm', link: 'viaLink', 'tm-blob': 'viaBlob', 'page-fetch': 'viaFetch' };
    const via = Object.keys(dlQ.via).length ? ' (' + Object.keys(dlQ.via).map(k => t(viaKeys[k] || 'viaLink') + ' ' + dlQ.via[k]).join(', ') + ')' : '';
    if (failed.length) {
      const links = failed.map(item => item.job.url);
      try { showManualCopy(links.join('\n')); } catch (_) {}   // v3.8.3: listed in the box, the clipboard is not touched
      dlQ.openList = dlQ.tabLinks.slice();   // v3.8.7: shown as links under the error text (see dlReport)
      dlReport(failed.slice(0, 4).map(item => item.name + ' - ' + item.err).join('\n') + (failed.length > 4 ? '\n+' + (failed.length - 4) : ''));
      setStatus('stDlSentFailed', { n: done, f: failed.length, m: skipped, v: via }, true);
    } else {
      setStatus('stDlSent', { n: done, m: skipped, v: via }, true);
    }
    dlQ.total = 0; dlQ.done = 0; dlQ.skipped = 0; dlQ.tabLinks = []; dlQ.via = {};
    refreshDownloadUI();
  }

  function dlPump() {
    while (dlQ.running < DL_CONCURRENCY && dlQ.pending.length) {
      const job = dlQ.pending.shift();
      dlQ.running++;
      runDownloadJob(job).catch(err => ({ ok: false, name: fileNameOf(job.url), err: errCode(err) })).then(res => {
        dlQ.running--;
        dlQ.active.delete(job.url);
        if (res.ok) { dlQ.done++; dlQ.via[res.via] = (dlQ.via[res.via] || 0) + 1; }
        else { dlQ.failed.push({ job, name: res.name, err: res.err }); diagNote('download', job.url, res.err); }
        if (dlQ.running === 0 && !dlQ.pending.length) dlFinish();
        else { setStatus('stDlQueue', { i: dlQ.done + dlQ.failed.length, n: dlQ.total, f: dlQ.failed.length }); dlPump(); }
      });
    }
  }

  /**
   * v3.6.3: straight into the queue - no confirmation, one video or many. Several manager downloads run at once
   * (DL_CONCURRENCY); anything added while a batch is running joins that batch. Every video ends as started or failed:
   * failures are listed, their links shown in the box, and "Retry failed" runs them again.
   */
  function downloadRecs(recs) {
    const jobs = [];
    let skipped = 0;
    for (const rec of recs) {
      const info = linkInfo(rec.url);
      if (!info.ok) skipped++;
      else if (!dlQ.active.has(info.url) && !jobs.some(job => job.url === info.url)) jobs.push({ url: info.url, mode: info.mode, key: rec.key });
    }
    if (!jobs.length) { setStatus(recs.length && !skipped ? 'stDlBusy' : 'stDlUnavailable', { m: skipped }, true); return; }

    if (!dlQ.running && !dlQ.pending.length) { dlQ.failed = []; dlReport(''); }
    dlQ.skipped += skipped;
    dlQ.total += jobs.length;
    for (const job of jobs) { dlQ.active.add(job.url); dlQ.pending.push(job); }
    setStatus('stDlQueue', { i: dlQ.done + dlQ.failed.length, n: dlQ.total, f: dlQ.failed.length });
    dlPump();
    refreshDownloadUI();
  }

  function retryFailed() {
    if (dlQ.running || dlQ.pending.length || !dlQ.failed.length) return;
    const recs = dlQ.failed.map(item => ({ key: item.job.key, url: item.job.url }));
    dlQ.failed = [];
    downloadRecs(recs);
  }

  /* ======================================================================
   * Saved videos (v3.6.4)
   * A video can be saved from its row in the Download list (bookmark icon). The address, name, duration, size and
   * thumbnail are kept for good (no expiry) until it is un-saved: meta in localStorage, thumbnails in IndexedDB
   * (localStorage fallback). The saved list is opened with the "Saved" button of the Download tab (Alt+Shift+B).
   * ==================================================================== */

  const SAVED_KEY = 'shvUltraLite.saved.v1';
  const SAVED_MAX = 500;
  const ICON_BOOKMARK = 'M6 3h12v18l-6-4-6 4z';
  const ICON_PLAY = 'M8 5v14l11-7z';
  const saved = new Map();          // key -> { k, u: address, n: file name, t: page title, p: page, a: saved at, d: duration, s: size }
  const savedThumbs = new Map();    // key -> { url, remote }
  const savedSel = new Set();       // keys ticked in the saved list
  const svUI = { box: null, rows: new Map(), count: null, queue: null, btnRetry: null, btnDl: null, btnCopy: null, btnRemove: null, err: null, empty: null };
  let savedPersistTimer = 0;
  let savedThumbsReady = null;
  let svPollTimer = 0;
  const savedInfoTried = new Set();
  let savedProbeBusy = false;

  const savedDeleted = new Set();     // keys un-saved in THIS tab since the last write (so a merge does not bring them back)
  const SAVED_LOCK_KEY = 'shvUltraLite.saved.lock';
  const SAVED_LOCK_TTL = 500;       // ms after which a stale lock is ignored

  /** Try to acquire a localStorage mutex; returns true on success. */
  const TAB_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
  function savedTryLock() {
    const now = Date.now();
    try {
      const raw = localStorage.getItem(SAVED_LOCK_KEY);
      if (raw) {
        const lock = JSON.parse(raw);
        if (lock && lock.tab !== TAB_ID && now - lock.ts < SAVED_LOCK_TTL) return false; // another tab holds it
      }
      localStorage.setItem(SAVED_LOCK_KEY, JSON.stringify({ ts: now, tab: TAB_ID }));
      // Verify we still hold it (another tab might have raced): the owner id, not the clock, decides
      const check = JSON.parse(localStorage.getItem(SAVED_LOCK_KEY) || 'null');
      return !!(check && check.tab === TAB_ID);
    } catch (_) { return true; } // on error, proceed optimistically
  }

  /** Release the mutex only if this tab owns it. */
  function savedUnlock() {
    try {
      const raw = localStorage.getItem(SAVED_LOCK_KEY);
      if (raw) {
        const lock = JSON.parse(raw);
        if (lock && lock.tab === TAB_ID) localStorage.removeItem(SAVED_LOCK_KEY);
      }
    } catch (_) {}
  }

  function savedParse(raw) {
    const out = new Map();
    try {
      const list = JSON.parse(raw || '[]');
      if (!Array.isArray(list)) return out;
      for (const r of list.slice(0, SAVED_MAX)) {
        if (r && typeof r.k === 'string' && typeof r.u === 'string' && /^https?:/i.test(r.u)) {
          out.set(r.k, { k: r.k, u: r.u, n: String(r.n || ''), t: String(r.t || ''), p: String(r.p || ''), a: +r.a || 0, d: +r.d || 0, s: +r.s || 0 });
        }
      }
    } catch (_) {}
    return out;
  }

  function savedReadStorage() {
    try { return savedParse(localStorage.getItem(SAVED_KEY)); } catch (_) { return new Map(); }
  }

  function savedLoad() {
    for (const [k, r] of savedReadStorage()) saved.set(k, r);
  }
  savedLoad();

  /**
   * v3.6.7: several tabs share one list. A write first acquires a localStorage mutex (short TTL),
   * then merges what is in storage (another tab may have saved something meanwhile): storage entries
   * stay unless THIS tab removed them, this tab's entries win. Before, each tab wrote its own whole
   * list and silently dropped what another tab had saved. Mutex prevents read-merge-write races.
   */
  function savedFlush() {
    window.clearTimeout(savedPersistTimer);
    savedPersistTimer = 0;
    if (!savedTryLock()) {
      // Another tab is writing; schedule a retry instead of losing our changes
      savedPersistTimer = window.setTimeout(savedFlush, 50);
      return;
    }
    try {
      const merged = savedReadStorage();
      for (const key of savedDeleted) merged.delete(key);
      for (const [key, rec] of saved) merged.set(key, rec);
      const list = Array.from(merged.values()).sort((x, y) => y.a - x.a).slice(0, SAVED_MAX);
      saved.clear();
      for (const rec of list) saved.set(rec.k, rec);
      localStorage.setItem(SAVED_KEY, JSON.stringify(list));
      savedDeleted.clear();
    } catch (err) { diagNote('saved', '', err); }
    finally { savedUnlock(); }
  }
  function savedPersist() {
    window.clearTimeout(savedPersistTimer);
    savedPersistTimer = window.setTimeout(savedFlush, 150);
  }
  window.addEventListener('pagehide', () => { if (savedPersistTimer) savedFlush(); });

  /** Another tab changed the list: adopt it (minus what this tab is about to remove) and refresh what is on screen. */
  window.addEventListener('storage', event => {
    if (event.key !== SAVED_KEY) return;
    const stored = savedParse(event.newValue);
    for (const key of savedDeleted) stored.delete(key);
    for (const [key, rec] of saved) if (!stored.has(key) && savedPersistTimer) stored.set(key, rec);   // an unsaved local addition stays
    saved.clear();
    for (const [key, rec] of stored) saved.set(key, rec);
    for (const key of Array.from(savedSel)) if (!saved.has(key)) savedSel.delete(key);
    savedThumbsReady = null;
    if (state.ui) { syncSavedUI(); if (state.open && state.savedView) renderAll(); }
  });

  function savedList() {
    return Array.from(saved.values()).sort((x, y) => y.a - x.a);
  }

  /** Duration / size learned later (a lookup, the cache, a video that was opened) are written into the saved record. */
  function savedTouch(key, duration, size) {
    const r = saved.get(key);
    if (!r) return;
    let changed = false;
    if (duration > 0 && !(r.d > 0)) { r.d = duration; changed = true; }
    if (size > 0 && !(r.s > 0)) { r.s = size; changed = true; }
    if (changed) savedPersist();
  }

  /* thumbnails of saved videos: permanent while saved */
  function savedThumbPut(key, url, remote) {
    if (!key || !url) return;
    savedThumbs.set(key, { url, remote: !!remote });
    if (!remote) markThumbChecked(key);
    idbInit().then(db => new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('savedThumbs')) { reject(new Error('no savedThumbs store')); return; }
      const tx = db.transaction('savedThumbs', 'readwrite');
      tx.objectStore('savedThumbs').put({ id: key, url, remote: !!remote, timestamp: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('transaction failed'));
    })).catch(err => {
      diagNote('idb', 'savedThumbs', err);
      lsSavedThumbs.put(key, { u: url, r: remote ? 1 : 0 });
    });
  }

  function savedThumbDelete(key) {
    savedThumbs.delete(key);
    lsSavedThumbs.del(key);
    idbInit().then(db => {
      if (!db.objectStoreNames.contains('savedThumbs')) return;
      db.transaction('savedThumbs', 'readwrite').objectStore('savedThumbs').delete(key);
    }).catch(() => {});
  }

  function savedThumbsLoad() {
    if (savedThumbsReady) return savedThumbsReady;
    const keys = Array.from(saved.keys());
    for (const [k, r] of lsSavedThumbs.get(keys, 0)) savedThumbs.set(k, { url: r.u, remote: !!r.r });
    savedThumbsReady = idbInit().then(db => new Promise(resolve => {
      if (!keys.length || !db.objectStoreNames.contains('savedThumbs')) { resolve(); return; }
      const tx = db.transaction('savedThumbs', 'readonly');
      const store = tx.objectStore('savedThumbs');
      for (const k of keys) {
        const req = store.get(k);
        req.onsuccess = () => { const r = req.result; if (r && typeof r.url === 'string') savedThumbs.set(k, { url: r.url, remote: !!r.remote }); };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => resolve();
    })).catch(err => { diagNote('idb', 'savedThumbs read', err); }).then(async () => {
      const mine = new Map();
      for (const k of keys) if (savedThumbs.has(k)) mine.set(k, savedThumbs.get(k));
      const good = await verifyStoredThumbs(mine, savedThumbDelete);
      for (const k of mine.keys()) if (!good.has(k)) savedThumbs.delete(k);
    });
    return savedThumbsReady;
  }

  /** commitThumb calls this: a thumbnail made for a saved video is kept with it (a picture is never downgraded to an address). */
  function savedNoteThumb(key, url, remote) {
    if (!saved.has(key) || !url) return;
    const cur = savedThumbs.get(key);
    if (cur && !cur.remote && remote) return;
    savedThumbPut(key, url, remote);
  }

  function saveRec(rec) {
    const info = linkInfo(rec.url);
    if (!info.ok) return false;
    if (saved.has(rec.key)) return true;
    if (saved.size >= SAVED_MAX) { setStatus('stSavedFull', { n: SAVED_MAX }, true); return false; }
    savedDeleted.delete(rec.key);
    const known = dlInfo.get(rec.key);
    saved.set(rec.key, {
      k: rec.key,
      u: info.url,
      n: fileNameOf(info.url),
      t: String(document.title || '').replace(/\s+/g, ' ').trim().slice(0, 90),
      p: location.origin + location.pathname + location.search,
      a: Date.now(),
      d: rec.duration || (known && known.duration) || 0,
      s: rec.size || (known && known.size) || 0
    });
    const th = thumbCache.get(rec.key);
    if (th && th.url) savedThumbPut(rec.key, th.url, th.remote);
    savedPersist();
    return true;
  }

  function unsaveKey(key) {
    if (!saved.delete(key)) return;
    savedDeleted.add(key);
    savedSel.delete(key);
    savedThumbDelete(key);
    savedPersist();
  }

  function toggleSaved(rec) {
    if (saved.has(rec.key)) { unsaveKey(rec.key); setStatus('stUnsaved', { n: 1 }, true); }
    else if (saveRec(rec)) setStatus('stSaved', { n: 1 }, true);
    syncSavedUI();
  }

  function setSaveBtn(btn, on) {
    const tip = t(on ? 'dlTipSaved' : 'dlTipSave');
    btn.classList.toggle('on', on);
    btn.title = tip;
    btn.setAttribute('aria-label', tip);
    btn.setAttribute('aria-pressed', String(on));
  }

  /** Brings every bookmark icon / counter in line with the saved list (in place). */
  function syncSavedUI() {
    for (const ref of dlUI.rows.values()) if (ref.saveBtn) setSaveBtn(ref.saveBtn, saved.has(ref.rec.key));
    if (dlUI.btnSaved && dlUI.btnSaved.isConnected) dlUI.btnSaved.textContent = t('svOpen', { n: saved.size });
    refreshSavedUI();
  }

  function openVideoTab(url) {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.referrerPolicy = 'origin';         // the video host sees where it is linked from (hot-link filters), not the page address
      a.style.display = 'none';
      (state.ui ? state.ui.root : (document.body || document.documentElement)).appendChild(a);
      a.click();
      window.setTimeout(() => a.remove(), 1000);
    } catch (err) { diagNote('play', url, err); }
  }

  const savedRec = item => ({ key: item.k, url: item.u, duration: item.d, size: item.s });
  const savedSelRecs = () => savedList().filter(item => savedSel.has(item.k)).map(savedRec);

  function rowAction(path, tip, fn, disabled) {
    const button = h('button', { class: 'ib', type: 'button', title: tip, 'aria-label': tip });
    button.append(svgIcon(path));
    if (disabled) button.setAttribute('disabled', '');
    button.addEventListener('click', event => { event.stopPropagation(); fn(); });
    return button;
  }

  /** The page's videos that hold data, by key (refreshed at most once a second): a saved video that is open HERE may show a live preview. */
  let savedOpenedCache = { t: 0, map: new Map() };
  function savedOpenedInfo(key) {
    if (Date.now() - savedOpenedCache.t > 1000) {
      savedOpenedCache = { t: Date.now(), map: new Map(downloadRows().filter(r => r.opened).map(r => [r.key, r])) };
    }
    return savedOpenedCache.map.get(key) || null;
  }

  function paintSavedRow(ref) {
    const item = saved.get(ref.item.k) || ref.item;
    ref.item = item;
    const cached = thumbCache.get(item.k) || savedThumbs.get(item.k) || null;
    const open = cached ? null : savedOpenedInfo(item.k);
    const live = !cached && wantLive(item.k, item.u, '', !!open, open ? open.decoded : true);
    const sig = cached ? cached.url || cached.canvas : (live ? 'live' : null);
    const liveRec = live ? liveThumbs.get(item.k) : null;
    if (ref.thumbOf !== sig || (liveRec && liveRec.box.parentNode !== ref.thumb) || (!cached && !live && ref.thumbOf === undefined)) {
      ref.thumbOf = sig;
      ref.thumb.textContent = '';
      const node = cached ? thumbNode(cached) : (live ? liveThumbNode(item.k, item.u, ref.thumb) : null);
      if (node) ref.thumb.append(node); else ref.thumb.textContent = '\u25b6';
      ref.thumb.classList.toggle('has', !!node);
    }

    // v3.8.2: show cached thumbnail from IndexedDB in Saved tab if thumbnailProbe is not 'off'
    if (settings.thumbnailProbe !== 'off' && !cached && !live && item.k && !ref.dbAsked) {
      ref.dbAsked = true;
      getThumbFromDB(item.k).then(th => {
        if (th && th.url && ref.thumb && ref.thumb.isConnected && !ref.thumb.querySelector('img, canvas')) {
          ref.thumb.textContent = '';
          const img = document.createElement('img');
          img.alt = '';
          img.decoding = 'sync';
          img.draggable = false;
          img.src = th.url;
          ref.thumb.append(img);
          ref.thumb.classList.add('has');
        }
      }).catch(() => {});
    }
    if (!cached && !live) rowAutoWatch(ref, 'saved');   // v3.8.4: thumbnail lookup "Auto"

    const known = dlInfo.get(item.k);
    const d = item.d > 0 ? item.d : (known ? known.duration : 0);
    const sz = item.s > 0 ? item.s : (known ? known.size : 0);
    const set = (chip, text, empty) => { const v = text || empty; if (chip.textContent !== v) chip.textContent = v; chip.classList.toggle('unk', !text); };
    set(ref.dur, formatDuration(d), '--:--');
    set(ref.size, formatSize(sz), '-- MB');
  }

  function paintSavedRows() {
    if (!svActive()) return;
    for (const ref of svUI.rows.values()) paintSavedRow(ref);
  }

  function savedRow(item, n) {
    const info = linkInfo(item.u);
    const on = savedSel.has(item.k);
    const cb = h('span', { class: 'cb', role: 'checkbox', tabindex: '0', 'aria-label': t('dlTipSelect'), 'aria-checked': String(on), 'data-on': on ? '1' : '0', text: '\u2713' });
    const thumb = h('div', { class: 'dlth', 'aria-hidden': 'true' });
    const dur = h('span', { class: 'dlchip unk', title: t('dlChipDuration'), text: '--:--' });
    const size = h('span', { class: 'dlchip unk', title: t('dlChipSize'), text: '-- MB' });
    let when = '';
    try { when = new Date(item.a).toLocaleDateString(settings.lang === 'fa' ? 'fa-IR' : undefined); } catch (_) { when = ''; }
    const notes = [];
    if (!info.ok) notes.push(t(info.reason === 'stream' ? 'dlStream' : 'dlNoLink'));
    const infoBox = h('div', { class: 'dlinfo' }, h('b', { text: '#' + n }), h('div', { class: 'dlmeta' }, dur, size),
      item.t ? h('small', { class: 'svtitle', text: item.t }) : null, h('small', { text: when }), ...notes.map(text => h('small', { text })));
    const ref = { row: null, cb, thumb, dur, size, item, thumbOf: undefined };
    const actions = h('div', { class: 'dlact' },
      rowAction(ICON_DOWNLOAD, t('dlTipDownload'), () => downloadRecs([savedRec(ref.item)]), !info.ok),
      rowAction(ICON_COPY, t('dlTipCopy'), () => copyRecs([savedRec(ref.item)]), !info.ok),
      rowAction(ICON_PLAY, t('svTipPlay'), () => openVideoTab(ref.item.u), !info.ok));
    ref.row = h('div', { class: 'dlrow' }, cb, thumb, infoBox, actions);
    activate(cb, () => toggleSavedRow(ref.item.k));
    infoBox.addEventListener('click', () => toggleSavedRow(ref.item.k));
    thumb.addEventListener('click', () => toggleSavedRow(ref.item.k));
    paintSavedRow(ref);
    return ref;
  }

  function toggleSavedRow(key) {
    if (savedSel.has(key)) savedSel.delete(key); else savedSel.add(key);
    const ref = svUI.rows.get(key);
    if (ref) { const on = savedSel.has(key); ref.cb.setAttribute('data-on', on ? '1' : '0'); ref.cb.setAttribute('aria-checked', String(on)); }
    refreshSavedUI();
  }

  function setAllSavedSelected(on) {
    savedSel.clear();
    if (on) for (const item of savedList()) savedSel.add(item.k);
    for (const [key, ref] of svUI.rows) { const v = savedSel.has(key); ref.cb.setAttribute('data-on', v ? '1' : '0'); ref.cb.setAttribute('aria-checked', String(v)); }
    refreshSavedUI();
  }

  function refreshSavedUI() {
    if (!svActive()) return;
    svUI.count.textContent = t('svCount', { n: saved.size, m: savedSel.size });
    for (const btn of [svUI.btnDl, svUI.btnCopy, svUI.btnRemove]) if (btn) btn.refresh();
    if (svUI.empty) svUI.empty.style.display = saved.size ? 'none' : '';
    const line = dlStatusLine();
    svUI.queue.textContent = line;
    svUI.queue.style.display = line ? '' : 'none';
    const n = dlQ.failed.length;
    const show = n > 0 && !dlQ.running && !dlQ.pending.length;
    svUI.btnRetry.style.display = show ? '' : 'none';
    if (show) svUI.btnRetry.textContent = t('dlRetry', { n });
  }

  function removeSavedSelected() {
    const keys = Array.from(savedSel);
    for (const key of keys) unsaveKey(key);
    setStatus('stUnsaved', { n: keys.length }, true);
    if (state.open && state.savedView) renderAll();
    syncSavedUI();
  }

  function openSaved() {
    if (!state.ui) return;
    state.activeTab = 'download';
    state.savedView = true;
    if (state.open) { renderAll(); state.ui.body.scrollTop = 0; } else toggleSheet(true);
  }

  function closeSaved() {
    state.savedView = false;
    if (state.ui) { renderAll(); state.ui.body.scrollTop = 0; }
  }

  /** Sizes / durations / pictures that a saved video still lacks are looked up one at a time while the list is open. */
  function savedProbeNext() {
    if (savedProbeBusy || document.hidden || !svActive() || probeMode() !== 'auto') return;   // v3.8.3: honors the lookup mode
    const item = savedList().find(i => !(i.d > 0 && i.s > 0) && !savedInfoTried.has(i.k) && linkInfo(i.u).ok);
    if (!item) return;
    savedInfoTried.add(item.k);
    savedProbeBusy = true;
    const cached = probeSession.get(item.k);
    if (!cached) state.probeCount++;
    (cached ? Promise.resolve(cached) : probeVideo(item.u)).then(res => {
      if (res && (res.size > 0 || res.duration > 0)) {
        probeSession.set(item.k, res);
        learnInfo(item.k, res.duration, res.size);
        saveVideoCache({ videoSrc: item.u, videoDuration: res.duration, videoSize: res.size, probed: true });
      }
    }).catch(() => {}).then(() => {
      savedProbeBusy = false;
      paintSavedRows();
      window.setTimeout(savedProbeNext, 300);
    });
  }

  function savedWarm() {
    const recs = savedList().map(item => ({ key: item.k, live: true }));
    Promise.all([savedThumbsLoad(), hydrateRows(recs)]).then(() => {
      paintSavedRows();
      savedProbeNext();
    });
  }

  function startSavedPoll() {
    if (svPollTimer) return;
    svPollTimer = window.setInterval(() => {
      if (!svActive()) { window.clearInterval(svPollTimer); svPollTimer = 0; return; }
      paintSavedRows();
      savedProbeNext();
    }, 1500);
  }

  function buildSaved() {
    const f = document.createDocumentFragment();
    for (const key of Array.from(savedSel)) if (!saved.has(key)) savedSel.delete(key);
    svUI.rows = new Map();
    svUI.count = h('b', { class: 'dlcount' });
    svUI.queue = h('div', { class: 'dlsum dlq' });
    svUI.queue.style.display = 'none';
    svUI.err = h('div', { class: 'note dlerr', role: 'alert' });
    svUI.err.style.display = 'none';
    const needOne = () => { if (!savedSel.size) { setStatus('stSvNone', null, true); return null; } return undefined; };
    svUI.btnDl = confirmButton(() => t('dlDownload', { n: savedSel.size }), () => (needOne() === null ? null : false), () => downloadRecs(savedSelRecs()), 'p');
    svUI.btnCopy = confirmButton(() => t('dlCopy', { n: savedSel.size }), () => (needOne() === null ? null : false), () => copyRecs(savedSelRecs()));
    svUI.btnRemove = confirmButton(() => t('svRemove', { n: savedSel.size }), () => (needOne() === null ? null : t('svRemoveSure', { n: savedSel.size })), removeSavedSelected);
    svUI.btnRetry = h('button', { class: 'btn', type: 'button', text: t('dlRetry', { n: 0 }), onclick: retryFailed });
    svUI.btnRetry.style.display = 'none';

    f.append(h('div', { class: 'dlbar' },
      h('div', { class: 'svtop' }, h('button', { class: 'btn', type: 'button', text: '\u2190 ' + t('svBack'), onclick: closeSaved }), svUI.count),
      h('div', { class: 'dlbtns' },
        h('button', { class: 'btn', type: 'button', text: t('dlSelectAll'), onclick: () => setAllSavedSelected(true) }),
        h('button', { class: 'btn', type: 'button', text: t('dlDeselectAll'), onclick: () => setAllSavedSelected(false) }),
        svUI.btnDl, svUI.btnCopy, svUI.btnRemove),
      svUI.queue, svUI.btnRetry, svUI.err));
    f.append(h('div', { class: 'note', text: t('svNote') }));

    svUI.box = h('div', { class: 'dlbox' });
    svUI.empty = h('div', { class: 'note', text: t('svEmpty') });
    svUI.box.append(svUI.empty);
    let n = 0;
    for (const item of savedList()) {
      const ref = savedRow(item, ++n);
      svUI.rows.set(item.k, ref);
      svUI.box.append(ref.row);
    }
    f.append(svUI.box);
    window.setTimeout(() => { refreshSavedUI(); savedWarm(); startSavedPoll(); }, 0);
    return f;
  }

  function showManualCopy(text) {
    const area = dlUI.area;
    if (area && area.isConnected) {
      area.value = text;
      area.removeAttribute('hidden');
      try { area.focus(); area.select(); } catch (_) {}
    }
    setStatus('stCopyManual', null, true);
  }

  /** One link per line (what external download managers expect). Only real links; nothing is opened. */
  function copyRecs(recs) {
    const links = [];
    let missing = 0;
    for (const rec of recs) {
      const info = linkInfo(rec.url);
      if (!info.ok) missing++;
      else if (!links.includes(info.url)) links.push(info.url);
    }
    if (!links.length) { setStatus('stCopyNone', { m: missing }, true); return; }
    const text = links.join('\n');
    copyText(text).then(() => {
      if (dlUI.area && dlUI.area.isConnected) dlUI.area.setAttribute('hidden', '');
      setStatus('stCopyDone', { n: links.length, m: missing }, true);
    }, () => showManualCopy(text));
  }

  /* ---- size & duration lookup for the Download rows (automatic, v3.6.2) ---- */

  /** Gives a live entry what the lookup learned, so its lock card shows the same numbers. */
  function giveEntryInfo(key, duration, size) {
    for (const entry of state.mediaEntries) {
      if (entry.kind !== 'video' || entry.audio || thumbKey(entry) !== key) continue;
      let changed = false;
      if (duration > 0 && !(entry.videoDuration > 0)) { entry.videoDuration = duration; changed = true; }
      if (size > 0 && !(entry.videoSize > 0)) { entry.videoSize = size; changed = true; }
      entry.probed = true;
      if (changed) updatePlaceholderInfo(entry);
    }
  }

  /**
   * Looks the videos up with the chain of probeVideo (HEAD -> tiny Range -> the browser's own demuxer): no body is
   * ever downloaded. At most INFO_CONCURRENCY at a time. A video that did not answer completely is tried again
   * (INFO_MAX_FAILS tries in total, INFO_RETRY_MS apart).
   * @returns {Promise<number>} how many videos got something new
   */
  function fetchRowInfo(recs) {
    const todo = [];
    for (const rec of recs) {
      if (!infoEligible(rec) || todo.some(item => item.key === rec.key)) continue;
      todo.push(rec);
    }
    if (!todo.length) return Promise.resolve(0);

    for (const rec of todo) {
      learnInfo(rec.key, 0, 0);
      dlInfo.get(rec.key).state = 'run';
    }
    queueRowUpdate();

    let got = 0;
    let i = 0;
    const worker = async () => {
      while (i < todo.length) {
        const rec = todo[i++];
        const info = dlInfo.get(rec.key);
        let result = null;
        try {
          const cached = probeSession.get(rec.key);
          if (cached) {
            result = cached;
          } else {
            state.probeCount++;
            result = await probeVideo(rec.url);
          }
        } catch (err) {
          if (err && err.name === 'AbortError') { info.state = ''; queueRowUpdate(); continue; }   // stopped (script Off): may be retried
          result = null;
        }
        if (result && (result.size > 0 || result.duration > 0)) {
          probeSession.set(rec.key, result);
          if (learnInfo(rec.key, result.duration, result.size)) got++;
          saveVideoCache({ videoSrc: rec.url, videoDuration: result.duration, videoSize: result.size, probed: true });
          giveEntryInfo(rec.key, result.duration, result.size);
        }
        // complete = both known; anything less is tried again later (a server that blocks HEAD may answer next time)
        if (info.duration > 0 && info.size > 0) {
          info.state = 'done';
        } else {
          info.state = 'fail';
          info.fails++;
          info.retryAt = Date.now() + INFO_RETRY_MS * info.fails;
        }
        queueRowUpdate();
      }
    };
    return Promise.all(Array.from({ length: Math.min(INFO_CONCURRENCY, todo.length) }, worker)).then(() => got);
  }

  /** Every poll tick of the open Download tab: videos with missing size / duration are looked up by themselves. */
  function autoRowInfo() {
    if (dlInfoBusy || document.hidden || probeMode() !== 'auto' || seq.running) return;   // v3.8.7: while the sequencer walks the page it fills these rows itself   // v3.8.3: honors the Size & duration lookup mode
    const recs = missingInfoRecs();
    if (!recs.length) return;
    dlInfoBusy = true;
    fetchRowInfo(recs).catch(() => {}).then(() => { dlInfoBusy = false; });
  }

  /* ---- Unlock & Load All / locked list ---- */

  function lockedVideoEntries() {
    const list = [];
    for (const entry of state.mediaEntries) {
      if (entry.kind === 'video' && !entry.audio && !entry.loaded && entry.element && entry.element.isConnected) list.push(entry);
    }
    return list;
  }

  /**
   * Unlock one video WITHOUT starting it: the normal activation path with playNow = false, the source restored
   * with preload=metadata (header + first frame, then the browser suspends the download), and playback held (see holdBlocksPlay) so nothing the site does
   * afterwards can start it either. The hold ends at the first tap on the page, or after LOAD_ALL_HOLD_MS.
   */
  function unlockEntry(entry) {
    if (!state.mediaEntries.has(entry) || entry.loaded || !entry.element || !entry.element.isConnected) return false;
    activateVideo(entry, false, true);
    if (!entry.loaded) return false;
    const now = Date.now();
    entry.unlockedAt = now;
    entry.holdUntil = now + LOAD_ALL_HOLD_MS;
    safePause(entry.element);
    return true;
  }

  /**
   * "Unlock & Load All Videos": every locked video gets its source back with preload=metadata: the browser reads the header and
   * the first frame (duration, size, thumbnail) and then SUSPENDS the download. v3.6.6 used preload=auto, so every video kept
   * buffering ~a minute ahead and, with many videos, they all held the connection while the one you wanted to play waited.
   * Only LOAD_ALL_PARALLEL start at the same time; the next one starts when the previous has its header (or after
   * LOAD_ALL_STEP_TIMEOUT_MS). Starting to play any video stops the rest of the queue (stopLoadAll).
   * Safe to repeat and to mix with Release (Release bumps loadAllRun, which stops a run that is still going).
   */
  function loadAllVideos() {
    if (state.emergency) { setStatus('stEmergencyBlocked', null, true); return; }
    if (!settings.enabled) return;
    if (loadAllBusy) { setStatus('stLoadAllBusy', null, true); return; }
    const list = lockedVideoEntries();
    if (!list.length) { setStatus('stNoLocked', null, true); return; }

    const run = ++loadAllRun;
    loadAllBusy = true;
    setStatus('stLoadAllStart', { n: list.length }, true);
    let index = 0;
    let done = 0;
    let active = 0;
    const finish = () => {
      if (run !== loadAllRun) return;     // Release (or a started playback) took over
      loadAllBusy = false;
      setStatus('stLoadAllDone', { n: done }, true);
      scheduleUIUpdate();
    };
    const launch = () => {
      if (run !== loadAllRun) return;
      while (active < LOAD_ALL_PARALLEL && index < list.length) {
        if (!settings.enabled || state.emergency) { index = list.length; break; }
        const entry = list[index++];
        if (!unlockEntry(entry)) continue;
        done++;
        active++;
        const video = entry.element;
        let settled = false;
        let timer = 0;
        const next = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          if (video) { video.removeEventListener('loadedmetadata', next); video.removeEventListener('loadeddata', next); video.removeEventListener('error', next); }
          active--;
          launch();
        };
        timer = window.setTimeout(next, LOAD_ALL_STEP_TIMEOUT_MS);
        if (!video) { window.setTimeout(next, 0); continue; }
        // the header is what the queue waits for (first frame comes with it or later): a browser that shows no first frame for
        // preload=metadata must not make the queue crawl
        // v3.6.7: attach error handler first to ensure active counter decrements on error
        const handleError = () => next();
        video.addEventListener('error', handleError, { once: true });
        if (video.readyState >= 1) {
          video.removeEventListener('error', handleError);
          window.setTimeout(next, 0);
        } else { video.addEventListener('loadedmetadata', next); video.addEventListener('loadeddata', next); }
      }
      if (index >= list.length && active === 0) finish();
    };
    launch();
  }

  /** The person started to play something: the rest of an "Unlock & Load All" queue is not started (bandwidth goes to playback). */
  function stopLoadAll() {
    if (!loadAllBusy) return;
    loadAllRun++;
    loadAllBusy = false;
    setStatus('stLoadAllStopped', null, true);
    scheduleUIUpdate();
  }

  /* ---- rows ---- */

  function svgIcon(path) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', path);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.append(p);
    return svg;
  }

  function thumbNode(cached) {
    if (cached.url) {
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'sync';       // v3.6.5: 'async' left the black frame of the box visible while Android decoded the picture
      img.draggable = false;
      img.src = cached.url;
      return img;
    }
    return cached.canvas;
  }

  /** Writes the current thumbnail / duration / size of a row into its elements (only what changed). */
  function paintRow(ref) {
    const rec = ref.rec;
    const cached = thumbCache.get(rec.key) || null;
    const live = !cached && wantLive(rec.key, rec.url, rec.poster, rec.opened, rec.decoded);
    const sig = cached || (live ? 'live' : null);
    const liveRec = live ? liveThumbs.get(rec.key) : null;
    if (ref.thumbOf !== sig || (liveRec && liveRec.box.parentNode !== ref.thumb)) {
      ref.thumbOf = sig;
      ref.thumb.textContent = '';
      const node = cached ? thumbNode(cached) : (live ? liveThumbNode(rec.key, rec.url, ref.thumb) : null);
      if (node) ref.thumb.append(node); else ref.thumb.textContent = '\u25b6';
      ref.thumb.classList.toggle('has', !!node);    // a real thumbnail decides its own height (full picture, real ratio)
    }

    // v3.8.2: show cached thumbnail from IndexedDB in Download tab if thumbnailProbe is not 'off'
    if (settings.thumbnailProbe !== 'off' && !cached && !live && rec.key && !ref.dbAsked) {
      ref.dbAsked = true;
      getThumbFromDB(rec.key).then(th => {
        if (th && th.url && ref.thumb && ref.thumb.isConnected && !ref.thumb.querySelector('img, canvas')) {
          ref.thumb.textContent = '';
          const img = document.createElement('img');
          img.alt = '';
          img.decoding = 'sync';
          img.draggable = false;
          img.src = th.url;
          ref.thumb.append(img);
          ref.thumb.classList.add('has');
        }
      }).catch(() => {});
    }
    if (rec.live && !cached && !live) rowAutoWatch(ref, 'row');   // v3.8.4: thumbnail lookup "Auto"

    const known = dlInfo.get(rec.key);
    const running = !!(known && known.state === 'run');
    const setChip = (chip, text, empty) => {
      const value = text || (running ? '\u2026' : empty);
      if (chip.textContent !== value) chip.textContent = value;
      chip.classList.toggle('unk', !text);
    };
    setChip(ref.dur, formatDuration(rec.duration), '--:--');
    setChip(ref.size, formatSize(rec.size), '-- MB');
  }

  function downloadRow(rec) {
    const info = linkInfo(rec.url);
    const canDownload = info.ok;
    const on = selection.has(rec.key);

    const cb = h('span', { class: 'cb', role: 'checkbox', tabindex: '0', 'aria-label': t('dlTipSelect'),
      'aria-checked': String(on), 'data-on': on ? '1' : '0', text: '\u2713' });

    const thumb = h('div', { class: 'dlth', 'aria-hidden': 'true' });
    // duration + size are ALWAYS part of the row: a dash placeholder until the real value is known
    const dur = h('span', { class: 'dlchip unk', title: t('dlChipDuration'), text: '--:--' });
    const size = h('span', { class: 'dlchip unk', title: t('dlChipSize'), text: '-- MB' });

    const notes = [];
    if (!rec.live) notes.push(t('dlOffPage'));
    if (!info.ok) notes.push(t(info.reason === 'stream' ? 'dlStream' : 'dlNoLink'));
    else if (info.mode === 'gm') notes.push(t('dlViaTm'));
    else if (info.mode === 'tab') notes.push(t('dlNoDirect'));
    const infoBox = h('div', { class: 'dlinfo' }, h('b', { text: '#' + (rec.index || '-') }),
      h('div', { class: 'dlmeta' }, dur, size), ...notes.map(text => h('small', { text })));

    const action = (path, tip, fn, disabled) => {
      const button = h('button', { class: 'ib', type: 'button', title: tip, 'aria-label': tip });
      button.append(svgIcon(path));
      if (disabled) button.setAttribute('disabled', '');
      button.addEventListener('click', event => { event.stopPropagation(); fn(); });
      return button;
    };
    const ref = { row: null, cb, thumb, dur, size, rec, thumbOf: undefined };
    const saveBtn = action(ICON_BOOKMARK, t('dlTipSave'), () => toggleSaved(ref.rec), !info.ok);
    ref.saveBtn = saveBtn;
    setSaveBtn(saveBtn, saved.has(rec.key));
    const actions = h('div', { class: 'dlact' },
      action(ICON_DOWNLOAD, t('dlTipDownload'), () => downloadRecs([ref.rec]), !canDownload),
      action(ICON_COPY, t('dlTipCopy'), () => copyRecs([ref.rec]), !info.ok),
      saveBtn);

    ref.row = h('div', { class: 'dlrow' + (rec.live ? '' : ' off') }, cb, thumb, infoBox, actions);
    activate(cb, () => toggleRow(ref.rec));
    infoBox.addEventListener('click', () => toggleRow(ref.rec));
    thumb.addEventListener('click', () => toggleRow(ref.rec));
    paintRow(ref);
    return ref;
  }

  const rowOrder = rec => (rec.live ? 0 : 100000) + (rec.index || 0);

  function insertRow(rec) {
    const ref = downloadRow(rec);
    let before = null;
    for (const other of dlUI.rows.values()) {
      if (rowOrder(other.rec) > rowOrder(rec) && (!before || rowOrder(other.rec) < rowOrder(before.rec))) before = other;
    }
    if (before && before.row.parentNode === dlUI.box) dlUI.box.insertBefore(ref.row, before.row); else dlUI.box.append(ref.row);
    dlUI.rows.set(rec.key, ref);
    return ref;
  }

  /** Repaints the open list in place: new thumbnails / durations / sizes, videos that appeared or left. */
  function refreshRows() {
    if (!dlActive()) return;
    pruneSelection();
    const rows = downloadRows();
    hydrateRows(rows);
    const seen = new Set();
    for (const rec of rows) {
      seen.add(rec.key);
      // v3.6.5 / v3.8.4: a row never fetches a picture by itself unless "Auto" thumbnail lookup is on (rowAutoWatch). Otherwise
      // thumbnails come only from pictures the page has already loaded (a poster) or from a video the person opened; they are then cached for good.
      const ref = dlUI.rows.get(rec.key);
      if (!ref) { insertRow(rec); continue; }
      if (ref.rec.live !== rec.live || ref.rec.url !== rec.url) {      // left the page / source changed: rebuild this row only
        ref.row.remove();
        dlUI.rows.delete(rec.key);
        insertRow(rec);
        continue;
      }
      ref.rec = rec;
      const snap = selection.get(rec.key);
      if (snap) { snap.d = rec.duration || snap.d; snap.s = rec.size || snap.s; }   // the saved selection keeps the newest numbers
      paintRow(ref);
    }
    for (const [key, ref] of Array.from(dlUI.rows)) {
      if (!seen.has(key)) { ref.row.remove(); dlUI.rows.delete(key); }
    }
    if (dlUI.empty) dlUI.empty.style.display = dlUI.rows.size > 0 ? 'none' : '';
    refreshDownloadUI();
  }

  function queueRowUpdate() {
    if (dlRowTimer || !dlActive()) return;
    dlRowTimer = window.setTimeout(() => { dlRowTimer = 0; refreshRows(); }, ROW_FLUSH_MS);
  }

  /** While the tab is open: catches videos the page adds / decodes without any event of ours (also when the script is Off). */
  function startRowPoll() {
    if (dlPollTimer) return;
    dlPollTimer = window.setInterval(() => {
      if (!dlActive() || document.hidden) { if (!dlActive()) { window.clearInterval(dlPollTimer); dlPollTimer = 0; } return; }
      sweepVideos();
      refreshRows();
      autoRowInfo();
    }, ROW_POLL_MS);
  }

  /** Download tab: independent of the script's On/Off state (no dim(), no entries needed). */
  function buildDownload() {
    if (state.savedView) return buildSaved();
    const f = document.createDocumentFragment();
    sweepVideos();
    pruneSelection();
    const rows = downloadRows();
    dlUI.rows = new Map();
    for (const rec of rows) if (selection.has(rec.key)) selectRec(rec, true, true);   // refresh snapshots (duration / size)

    dlUI.count = h('b', { class: 'dlcount', text: t('dlSelectedCount', { n: selection.size, m: rows.length }) });
    dlUI.total = h('div', { class: 'dlsum' });
    dlUI.queue = h('div', { class: 'dlsum dlq' });
    dlUI.queue.style.display = 'none';
    dlUI.err = h('div', { class: 'note dlerr', role: 'alert' });
    dlUI.err.style.display = 'none';
    dlUI.btnDl = confirmButton(() => t('dlDownload', { n: selection.size }), () => {
      if (!selection.size) { setStatus('stDlNone', null, true); return null; }
      return false;                                  // v3.6.3: no second tap - straight into the download queue
    }, () => downloadRecs(selectedRecs()), 'p');
    dlUI.btnCopy = confirmButton(() => t('dlCopy', { n: selection.size }), () => {
      if (!selection.size) { setStatus('stDlNone', null, true); return null; }
      return false;
    }, () => copyRecs(selectedRecs()));
    dlUI.btnRetry = h('button', { class: 'btn', type: 'button', text: t('dlRetry', { n: 0 }), onclick: retryFailed });
    dlUI.btnRetry.style.display = 'none';
    dlUI.btnSaved = h('button', { class: 'btn', type: 'button', text: t('svOpen', { n: saved.size }), onclick: openSaved });
    dlUI.area = h('textarea', { dir: 'ltr', spellcheck: 'false', readonly: '', hidden: '' });

    // v3.6.3: the controls stay at the top while the list scrolls (phones: no scrolling back up to reach Download)
    f.append(h('div', { class: 'dlbar' },
      h('div', { class: 'dlhead' }, dlUI.count, dlUI.total, dlUI.queue),
      h('div', { class: 'dlbtns' },
        h('button', { class: 'btn', type: 'button', text: t('dlSelectAll'), onclick: () => setAllSelected(true) }),
        h('button', { class: 'btn', type: 'button', text: t('dlDeselectAll'), onclick: () => setAllSelected(false) }),
        dlUI.btnDl, dlUI.btnCopy, dlUI.btnSaved),
      dlUI.btnRetry, dlUI.err, dlUI.area));
    f.append(h('details', { class: 'dlnote' }, h('summary', { text: t('dlNoteTitle') }), h('div', { class: 'note', text: t('dlNote') })));

    dlUI.box = h('div', { class: 'dlbox' });
    dlUI.empty = h('div', { class: 'note', text: t('dlEmpty') });
    dlUI.empty.style.display = rows.length > 0 ? 'none' : '';
    dlUI.box.append(dlUI.empty);
    for (const rec of rows) {
      const ref = downloadRow(rec);
      dlUI.rows.set(rec.key, ref);
      dlUI.box.append(ref.row);
    }
    f.append(dlUI.box);

    // the box is not in the document yet: the first lookup / poll runs right after the panel attached it
    window.setTimeout(() => { hydrateRows(rows); refreshRows(); startRowPoll(); refreshDownloadUI(); }, 0);
    return f;
  }


  /* ======================================================================
   * 16. Menu (v3.1.0 neumorphic slide-over drawer + v6 7 tabs)
   * ==================================================================== */

  function h(tag, props, ...kids) {
    const node = document.createElement(tag);
    if (props) {
      for (const key of Object.keys(props)) {
        const val = props[key];
        if (key === 'class') node.className = val;
        else if (key === 'text') node.textContent = val;
        else if (key.startsWith('on')) node.addEventListener(key.slice(2), val);
        else node.setAttribute(key, val);
      }
    }
    for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
    return node;
  }

  const UI_CSS = `
    :host { all: initial; }
    *, *::before, *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    .root {
      --ac: #00d4aa; --on: #0a1a18; --bg: #1e1e2e; --bg2: #252536; --fg: #e8e8f0; --mut: #9aa0b0;
      --bd: rgba(148,163,184,.22); --card: rgba(255,255,255,.05); --fs: 14px; --act: var(--ac);
      font: var(--fs)/1.55 system-ui, -apple-system, "Segoe UI", Roboto, "Vazirmatn", Tahoma, sans-serif;
      color: var(--fg);
    }
    .root[data-s="s"] { --fs: 12.5px; }
    .root[data-s="l"] { --fs: 16px; }
    .root[data-theme="light"] { --bg: #f0f2f5; --bg2: #f8f9fc; --fg: #1a1d24; --mut: #596070; --bd: rgba(19,24,41,.16); --card: rgba(19,24,41,.05); --on: #ffffff; --act: color-mix(in srgb, var(--ac) 58%, #000); }

    .fab {
      position: fixed; z-index: ${Z_INDEX_FAB}; width: 54px; height: 54px; border-radius: 28px; border: 0; padding: 0;
      cursor: pointer; color: var(--on); font-size: 20px; background: var(--ac);
      box-shadow: 0 8px 24px rgba(0,0,0,.4), 0 0 0 3px rgba(255,255,255,.12);
      display: grid; place-items: center; gap: 6px; touch-action: none; opacity: var(--idle, .9);
      transition: opacity .2s, transform .2s; bottom: calc(16px + (1 - var(--fab-y, 1)) * (100% - 86px)); transform: translateY(0);
    }
    .fab.l { left: 16px; } .fab.r { right: 16px; }
    .fab:active { transform: scale(.93); }
    .fab:hover, .fab.open { opacity: 1; }
    .fab.off { filter: grayscale(1); opacity: .6; }
    .badge { position: absolute; top: -4px; inset-inline-end: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px;
      background: #ef4444; color: #fff; font: 700 11px/20px system-ui; text-align: center; }
    .badge:empty { display: none; }

    .scrim { position: fixed; inset: 0; z-index: ${Z_INDEX_SCRIM}; background: rgba(0,0,0,.5); opacity: 0; pointer-events: none;
      transition: opacity .22s; touch-action: none; }
    .scrim.on { opacity: 1; pointer-events: auto; }

    .sheet {
      position: fixed; z-index: ${Z_INDEX_PANEL}; left: 0; right: 0; bottom: 0; margin: 0 auto;
      width: min(100%, 560px); height: min(86vh, 760px); height: min(86dvh, 760px);
      display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) auto; overflow: hidden;
      background: linear-gradient(180deg, var(--bg2), var(--bg)); border: 1px solid var(--bd); border-bottom: 0;
      border-radius: 22px 22px 0 0; box-shadow: 0 -14px 50px rgba(0,0,0,.5);
      transform: translateY(105%); visibility: hidden;
      transition: transform .28s cubic-bezier(.2,.8,.2,1), visibility 0s linear .28s;
      padding-bottom: env(safe-area-inset-bottom);
    }
    .sheet.on { transform: none; visibility: visible; transition: transform .28s cubic-bezier(.2,.8,.2,1), visibility 0s; }
    .calm .sheet, .calm .sheet.on, .calm .scrim, .calm .fab { transition: none; }
    @media (min-width: 700px) { .sheet { bottom: 16px; border-radius: 22px; border-bottom: 1px solid var(--bd); height: min(80vh, 720px); } }

    .head { display: flex; align-items: center; gap: 10px; padding: 14px 16px 6px; }
    .logo { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: var(--on); font-size: 19px; background: var(--ac); flex: none; }
    .ttl { flex: 1; min-width: 0; font-weight: 800; font-size: 1.1em; }
    .ttl small { display: block; font-weight: 500; font-size: max(11px, .78em); color: var(--mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .x { all: unset; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; background: var(--card); font-size: 15px; flex: none; }
    .x:focus-visible, .tab:focus-visible, .btn:focus-visible, .seg button:focus-visible, .tbox:focus-visible .tsq { outline: 2px solid var(--ac); outline-offset: 2px; }

    .tabs { display: flex; gap: 6px; overflow-x: auto; padding: 8px 14px; scrollbar-width: none; touch-action: pan-x; }
    .tabs::-webkit-scrollbar { display: none; }
    .tab { all: unset; flex: none; padding: 8px 15px; border-radius: 999px; cursor: pointer; font-weight: 650; font-size: max(11px, .92em); color: var(--mut); background: var(--card); }
    .tab[aria-selected="true"] { background: var(--ac); color: var(--on); }

    .body { min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; touch-action: pan-y;
      -webkit-overflow-scrolling: touch; padding: 4px 14px 16px; }
    .body > * + * { margin-top: 10px; }

    /* v3.7.1: the menu's own scrollbar. The native one is hidden while .tsb is on; themes restyle .vsb-rail / .vsb-thumb */
    .bw { position: relative; min-height: 0; display: flex; flex-direction: column; }
    .bw .body { flex: 1 1 0; }
    .body { scrollbar-width: thin; scrollbar-color: var(--ac) transparent; }
    textarea { scrollbar-width: thin; scrollbar-color: var(--ac) var(--card); }
    .tsb .body { scrollbar-width: none; }
    .tsb .body::-webkit-scrollbar { display: none; }
    .vsb { position: absolute; top: 4px; bottom: 4px; inset-inline-end: 0; width: 20px; z-index: 4; pointer-events: none; opacity: 0; visibility: hidden;
      transition: opacity .25s, visibility 0s linear .25s; }
    .tsb .vsb.act.on, .tsb .vsb.act.drag, .calm.tsb .vsb.act { opacity: 1; visibility: visible; transition: opacity .15s, visibility 0s; }
    .vsb-rail, .vsb-thumb { position: absolute; inset-inline-end: var(--sb-gap, 4px); width: var(--sb-w, 6px); border-radius: var(--sb-r, 99px); pointer-events: auto; touch-action: none; }
    .vsb-rail { top: 0; bottom: 0; background: var(--sb-track, var(--card)); }
    .vsb-thumb { top: 0; height: 40px; background: var(--sb-thumb, linear-gradient(180deg, var(--ac), var(--ac2))); will-change: transform; }
    .vsb-rail::before, .vsb-thumb::before { content: ""; position: absolute; inset: 0 -6px; }
    .vsb.drag .vsb-thumb { filter: brightness(1.15); }
    .compact .body > * + * { margin-top: 6px; }
    .compact .row { padding-top: 7px; padding-bottom: 7px; }

    .foot { padding: 9px 16px 11px; font-size: max(11px, .84em); color: var(--mut); border-top: 1px solid var(--bd); min-height: 38px; }

    details.sec { background: var(--card); border: 1px solid var(--bd); border-radius: 16px; overflow: hidden; }
    details.sec > summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 12px 14px;
      font-weight: 750; font-size: max(11px, .8em); letter-spacing: .6px; text-transform: uppercase; color: var(--mut); }
    details.sec > summary::-webkit-details-marker { display: none; }
    details.sec > summary::after { content: "\\25BE"; margin-inline-start: auto; transition: transform .2s; }
    details.sec:not([open]) > summary::after { transform: rotate(90deg); }
    .sec-body { padding: 0 6px 6px; }
    .pad { padding: 8px; display: flex; flex-direction: column; gap: 8px; }

    .row { display: flex; align-items: center; gap: 12px; padding: 11px 8px; border-top: 1px solid var(--bd); cursor: pointer; border-radius: 10px; }
    .sec-body > .row:first-child { border-top: 0; }
    .row:focus-visible { outline: 2px solid var(--ac); }
    .row .tx { flex: 1; min-width: 0; }
    .row .tx b { display: block; font-weight: 650; }
    .row .tx small { display: block; color: var(--mut); font-size: max(11px, .84em); line-height: 1.4; margin-top: 1px; }
    .row.dim { opacity: .5; }
    .cb { flex: none; width: 26px; height: 26px; border-radius: 8px; border: 2px solid var(--mut); display: grid; place-items: center;
      color: transparent; font-size: 16px; font-weight: 900; transition: background .15s, border-color .15s; }
    .cb[data-on="1"] { background: var(--ac); border-color: var(--ac); color: var(--on); }

    .master { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 18px; border: 1px solid var(--bd); cursor: pointer;
      background: linear-gradient(135deg, color-mix(in srgb, var(--ac) 24%, transparent), var(--card)); }
    .master .tx { flex: 1; min-width: 0; }
    .master b { display: block; font-size: 1.15em; }
    .master small { color: var(--mut); font-size: max(11px, .833em); }
    .sw { flex: none; width: 58px; height: 34px; border-radius: 17px; background: rgba(148,163,184,.4); position: relative; transition: background .2s; }
    .sw::after { content: ""; position: absolute; top: 4px; inset-inline-start: 4px; width: 26px; height: 26px; border-radius: 50%; background: #fff;
      box-shadow: 0 2px 6px rgba(0,0,0,.35); transition: inset-inline-start .2s; }
    .sw[data-on="1"] { background: var(--ac); }
    .sw[data-on="1"]::after { inset-inline-start: 28px; }

    .stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .st { background: var(--card); border: 1px solid var(--bd); border-radius: 14px; padding: 10px; text-align: center; }
    .st b { display: block; font-size: 1.7em; font-variant-numeric: tabular-nums; line-height: 1.2; }
    .st span { font-size: max(11px, .8em); color: var(--mut); }
    .kv { display: grid; grid-template-columns: 1fr auto; gap: 5px 12px; font-size: max(11px, .9em); padding: 6px 10px 10px; }
    .kv span:nth-child(odd) { color: var(--mut); }
    .kv span:nth-child(even) { font-variant-numeric: tabular-nums; text-align: end; }

    .btn { all: unset; text-align: center; padding: 12px 14px; border-radius: 13px; cursor: pointer; font-weight: 700; background: var(--card); border: 1px solid var(--bd); }
    .btn.p { background: var(--ac); color: var(--on); border-color: transparent; }
    .btn.d { color: #f87171; }
    .btn.arm { background: #f59e0b; color: #1c1300; border-color: transparent; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

    .seg { display: flex; gap: 4px; padding: 4px; background: var(--card); border: 1px solid var(--bd); border-radius: 13px; flex-wrap: wrap; }
    .seg button { all: unset; flex: 1; min-width: max-content; text-align: center; padding: 8px 10px; border-radius: 10px; cursor: pointer;
      font-weight: 650; font-size: max(11px, .92em); color: var(--mut); }
    .seg button[aria-pressed="true"] { background: var(--ac); color: var(--on); }
    .lbl { font-size: max(11px, .8em); color: var(--mut); font-weight: 700; margin: 2px 4px; }
    .col { display: flex; flex-direction: column; gap: 8px; }
    textarea { width: 100%; min-height: 96px; resize: vertical; border-radius: 12px; border: 1px solid var(--bd); background: var(--card);
      color: var(--fg); padding: 10px; font: 12px/1.4 ui-monospace, Menlo, monospace; direction: ltr; }
    input[type="range"] { width: 100%; accent-color: var(--ac); }
    .note { font-size: max(11px, .88em); color: var(--mut); padding: 2px 4px; }

    /* v3.7.0: Theme tab (squares + their small previews; every theme only has to supply colors) */
    .tgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 14px 12px; padding: 12px 10px 10px; }
    .tgrid.sm { grid-template-columns: repeat(auto-fill, minmax(66px, 1fr)); gap: 12px 10px; }
    .tbox { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 6px; text-align: center; font-size: max(11px, .8em); font-weight: 650; color: var(--mut); min-width: 0; }
    .tbox[aria-pressed="true"] { color: var(--fg); }
    .tsq { position: relative; display: block; aspect-ratio: 1; border-radius: 16px; outline: 2px solid transparent; outline-offset: 3px; transition: outline-color .15s, transform .15s; }
    .tbox:active .tsq { transform: scale(.95); }
    .tbox[aria-pressed="true"] .tsq { outline-color: var(--fg); }
    .tck { position: absolute; z-index: 6; top: 5px; inset-inline-end: 5px; width: 20px; height: 20px; border-radius: 50%; background: var(--ac); color: var(--on);
      display: grid; place-items: center; font-size: 12px; font-weight: 900; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
    .tnm { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pv { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 5px; padding: 8px; overflow: hidden;
      background: linear-gradient(180deg, var(--bg2), var(--bg)); border: 1px solid var(--bd); border-radius: var(--pr, 14px); }
    .pvr { display: flex; align-items: center; gap: 4px; }
    .pvl { flex: none; width: 13px; height: 13px; border-radius: 4px; background: var(--ac); }
    .pvbar { flex: 1; height: 5px; border-radius: 3px; background: var(--fg); opacity: .55; }
    .pvsw { flex: none; width: 16px; height: 9px; border-radius: 5px; background: var(--ac); }
    .pvtab { flex: 1; height: 8px; border-radius: 4px; background: var(--card); border: 1px solid var(--bd); }
    .pvtab.on { background: var(--ac); border-color: transparent; }
    .pvcard { display: block; flex: 1; min-height: 8px; border-radius: 6px; background: var(--card); border: 1px solid var(--bd); }
    .pvsb { position: absolute; top: 34%; inset-inline-end: 2px; width: 3px; height: 26%; border-radius: 2px; background: linear-gradient(180deg, var(--ac), var(--ac2)); }
    .tgrid.sm .pv { padding: 6px; gap: 4px; }
    .col.off { opacity: .45; pointer-events: none; }
    .dlchip { white-space: nowrap; }
    .adots { display: flex; flex-wrap: wrap; gap: 10px; padding: 12px 10px; }
    .adot { all: unset; box-sizing: border-box; position: relative; overflow: hidden; width: 34px; height: 34px; border-radius: 50%; cursor: pointer; display: grid; place-items: center;
      border: 2px solid var(--bd); outline: 2px solid transparent; outline-offset: 2px; font-size: 14px; font-weight: 900; color: #111; text-shadow: 0 0 3px rgba(255,255,255,.7); }
    .adot[aria-pressed="true"] { outline-color: var(--fg); }
    .adot.cust { background: conic-gradient(#ff3cac, #ffd400, #34d399, #22d3ee, #a78bfa, #ff3cac); }
    .cin { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }

    /* v3.6.0: Download tab */
    .cb:focus-visible { outline: 2px solid var(--ac); outline-offset: 2px; }
    .dlcount { font-variant-numeric: tabular-nums; padding: 2px 4px; }
    .dlsum { font-size: max(11px, .88em); color: var(--mut); font-variant-numeric: tabular-nums; padding: 0 4px 2px; }
    .dlerr { color: #f87171; word-break: break-word; }
    .dlbox { background: var(--card); border: 1px solid var(--bd); border-radius: 16px; padding: 4px 6px; }
    .dlrow { display: flex; align-items: center; gap: 10px; padding: 9px 4px; border-top: 1px solid var(--bd); }
    .dlrow:first-child { border-top: 0; }
    .dlrow.off { opacity: .75; }
    .dlrow .cb { cursor: pointer; }
    /* v3.6.1: fixed width, 16:9 until a thumbnail exists; a real thumbnail keeps ITS proportions (portrait / 4:3 / 16:9)
       and is always shown whole (object-fit: contain, never cropped). Works the same on Firefox Windows and Android. */
    .dlth { flex: none; align-self: flex-start; box-sizing: border-box; width: clamp(76px, 26vw, 112px); aspect-ratio: 16 / 9;
      border-radius: 8px; overflow: hidden; display: grid; place-items: center;
      background: var(--card); border: 1px solid var(--bd); color: var(--mut); font-size: 18px; cursor: pointer; }
    .dlth.has { aspect-ratio: auto; background: var(--card); }
    .lvbox { position: relative; width: 100%; aspect-ratio: 16 / 9; max-height: 150px; display: grid; place-items: center; overflow: hidden; background: var(--card); }
    .lvbox .lvg { opacity: .55; }
    .lvbox video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: 0; pointer-events: none; }
    .lvbox.ready .lvg { display: none; }
    .lvbox.ready video { opacity: 1; }
    .dlth canvas, .dlth img { display: block; width: 100%; height: auto; max-height: 150px; object-fit: contain;
      pointer-events: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-user-drag: none; }
    @media (max-width: 380px) { .dlrow { flex-wrap: wrap; } .dlrow .dlact { flex: 1 1 100%; justify-content: flex-end; } }
    /* v3.6.3: sticky control bar + bigger touch targets */
    .dlbar { position: sticky; top: -4px; z-index: 3; display: flex; flex-direction: column; gap: 8px; padding: 8px 8px 10px; margin: 0 -2px;
      background: var(--bg2); border: 1px solid var(--bd); border-radius: 16px; box-shadow: 0 6px 16px rgba(0,0,0,.25); }
    .dlhead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
    .dlbtns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .dlbtns .btn { padding: 11px 8px; font-size: max(11px, .94em); }
    .dlbtns .btn.p { grid-column: 1 / -1; padding: 14px 8px; font-size: 1.02em; }
    .dlq { color: var(--act); }
    details.dlnote { background: var(--card); border: 1px solid var(--bd); border-radius: 14px; padding: 4px 10px; }
    details.dlnote > summary { cursor: pointer; font-weight: 700; font-size: max(11px, .84em); color: var(--mut); padding: 8px 2px; }
    .dlrow { padding: 11px 4px; }
    @media (pointer: coarse) { .ib { width: 44px; height: 44px; } .dlrow .cb { width: 30px; height: 30px; } .dlrow { gap: 12px; } }
    .svtop { display: flex; align-items: center; gap: 10px; }
    .svtop .btn { flex: none; padding: 9px 14px; }
    .svtitle { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .dlinfo { min-width: 0; }
    .ib.on { color: var(--act); }
    .ib.on svg path { fill: currentColor; }
    .ib[disabled] { opacity: .35; }
    .kbrow { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 8px; border-top: 1px solid var(--bd); }
    .kbrow:first-child { border-top: 0; }
    .kbrow kbd { font: 700 max(11px, .86em) ui-monospace, Menlo, monospace; padding: 3px 8px; border-radius: 8px; background: var(--card); border: 1px solid var(--bd); white-space: nowrap; direction: ltr; }
    .dlmeta { display: flex; gap: 6px; flex-wrap: wrap; margin: 2px 0; }
    .dlchip { font-size: max(11px, .82em); font-variant-numeric: tabular-nums; padding: 1px 8px; border-radius: 999px;
      background: var(--card); border: 1px solid var(--bd); }
    .dlchip.unk { color: var(--mut); opacity: .7; }
    .dlinfo { flex: 1; min-width: 0; cursor: pointer; }
    .dlinfo b { display: block; font-weight: 650; }
    .dlinfo small { display: block; color: var(--mut); font-size: max(11px, .82em); line-height: 1.35; }
    .dlact { flex: none; display: flex; gap: 6px; }
    .ib { all: unset; width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; cursor: pointer;
      background: var(--card); border: 1px solid var(--bd); color: var(--fg); }
    .ib svg { display: block; }
    .ib[disabled] { opacity: .35; cursor: default; }
    .ib:focus-visible { outline: 2px solid var(--ac); outline-offset: 2px; }

    .toast { position: fixed; z-index: ${Z_INDEX_TOAST}; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom)); transform: translate(-50%, 20px);
      max-width: 86vw; padding: 10px 18px; border-radius: 999px; background: rgba(14,17,30,.95); color: #fff; font-weight: 600;
      opacity: 0; pointer-events: none; transition: opacity .22s, transform .22s; border: 1px solid rgba(255,255,255,.16); }
    .toast.on { opacity: 1; transform: translate(-50%, 0); }
    /* v3.7.0: "Reduce menu motion" also switches off the heavy effects of the themes (blur, glow animation, scanlines) */
    .calm *, .calm *::before, .calm *::after { animation: none !important; transition: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
  

    /* ===== v3.8.0 ===== */
    .sprite { position: absolute; width: 0; height: 0; overflow: hidden; }
    .ic { width: 1em; height: 1em; display: block; flex: none; }
    .fab, .logo { --lg1: var(--on); --lg2: color-mix(in srgb, var(--on) 62%, transparent); --lg3: var(--ac); }
    .fab .ic { width: 30px; height: 30px; margin: auto; }
    .logo .ic { width: 27px; height: 27px; }
    .x .ic { width: 15px; height: 15px; }
    .cb .ic { width: 68%; height: 68%; }
    .fab.emerg { box-shadow: 0 0 0 3px #ef4444, 0 6px 18px rgba(239,68,68,.45); }
    .tabs.fl { -webkit-mask-image: linear-gradient(to right, transparent 0, #000 24px); mask-image: linear-gradient(to right, transparent 0, #000 24px); }
    .tabs.fr { -webkit-mask-image: linear-gradient(to left, transparent 0, #000 24px); mask-image: linear-gradient(to left, transparent 0, #000 24px); }
    .tabs.fl.fr { -webkit-mask-image: linear-gradient(to right, transparent 0, #000 24px, #000 calc(100% - 24px), transparent 100%); mask-image: linear-gradient(to right, transparent 0, #000 24px, #000 calc(100% - 24px), transparent 100%); }
    .tab:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
    .qgrid { display: grid; grid-template-columns: 1fr; gap: 8px; }
    .qgrid .btn { margin: 0; padding: 14px 8px; text-align: center; }
    .kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .kpis .st.wide { grid-column: 1 / -1; }
    .kpis .st.wide b { font-size: 1.5em; }
    .kpinote:empty { display: none; }
    .emerg { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: rgba(239,68,68,.16); border: 1px solid rgba(239,68,68,.55); }
    .emerg b { flex: 1; }
    .now { display: grid; gap: 6px; }
    .nrow { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--bd); border-radius: 12px; background: var(--card); }
    .nrow .sp { flex: 1; }
    .nrow .btn { padding: 6px 10px; margin: 0; font-size: .86em; }
    .scrow { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 8px 10px; padding: 8px; border-top: 1px solid var(--bd); }
    .scrow.dim .sclabel, .scrow.dim .sckey { opacity: .55; }
    .scrow > .note, .scrow > .sced, .scrow > .scask { grid-column: 1 / -1; }
    .sclabel { font-weight: 650; min-width: 0; }
    .sckey { all: unset; cursor: pointer; box-sizing: border-box; min-height: 32px; display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 9px; border: 1px solid var(--bd); background: var(--card); color: var(--fg);
      font: 700 max(11px, .84em) ui-monospace, Menlo, monospace; white-space: nowrap; direction: ltr; }
    .sckey.none { color: var(--mut); font-weight: 500; font-family: inherit; }
    .sckey.bad { border-color: #ef4444; color: #ef4444; }
    .sckey[aria-expanded="true"] { outline: 2px solid var(--fg); outline-offset: 1px; }
    .sw.sm { width: 50px; height: 30px; border-radius: 15px; }
    .sw.sm::after { top: 3px; width: 24px; height: 24px; inset-inline-start: 3px; }
    .sw.sm[data-on="1"]::after { inset-inline-start: 23px; }
    .sced, .scask { display: grid; gap: 8px; padding: 10px; border-radius: 14px; border: 1px dashed var(--bd); background: var(--card); }
    .scask { border-style: solid; border-color: #f59e0b; }
    .scrowx { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .scprev { font: 800 1.05em ui-monospace, Menlo, monospace; direction: ltr; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .chipbtn { all: unset; cursor: pointer; box-sizing: border-box; min-height: 34px; display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--bd); background: var(--card); font-weight: 650; font-size: max(11px, .86em); }
    .chipbtn[aria-pressed="true"] { background: var(--ac); color: var(--on); border-color: transparent; }
    .scsel { font: inherit; color: var(--fg); background: var(--card); border: 1px solid var(--bd); border-radius: 10px; padding: 5px 8px; min-height: 34px; }
    .note.warn { color: #ef4444; }
    .sprow { display: flex; align-items: center; gap: 10px; padding: 8px; border-top: 1px solid var(--bd); }
    .sprow .sptx { flex: 1; min-width: 0; }
    .sprow .cnt { font-weight: 800; min-width: 2ch; text-align: center; }
    .sprow .btn { margin: 0; padding: 6px 12px; }
    .filein { display: none; }
    .wn { margin: 6px 0; padding-inline-start: 18px; display: grid; gap: 4px; }
    .errs { max-height: 160px; overflow: auto; margin: 4px 0 0; padding: 8px; border-radius: 10px; border: 1px solid var(--bd); background: var(--card); white-space: pre-wrap; word-break: break-word; font: 500 max(11px, .8em) ui-monospace, Menlo, monospace; direction: ltr; text-align: left; }
    .codein { font: 700 .9em ui-monospace, Menlo, monospace; color: var(--fg); background: var(--card); border: 1px solid var(--bd); border-radius: 10px; padding: 8px 10px; width: 100%; box-sizing: border-box; }
`;

  let toastTimer = 0;
  function toast(message) {
    if (!state.ui) return;
    state.ui.toast.textContent = message;
    state.ui.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => state.ui && state.ui.toast.classList.remove('on'), TOAST_DURATION_MS);
  }

  /** Light or dark: the user's choice (or the system), limited to what the current theme supports. */
  function resolvedTheme() {
    let mode;
    if (settings.theme === 'dark' || settings.theme === 'light') mode = settings.theme;
    else { try { mode = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; } catch (_) { mode = 'dark'; } }
    return skinMode(currentSkin(), mode);
  }

  function accentText(hex) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? '#0a1a18' : '#ffffff';
  }

  /** v3.7.0: the accent of the chosen theme. */
  function effectiveAccent() {
    return settings.accentOverride || currentSkin().accent;
  }

  /** v3.7.0: colors of the lock cards on the site, taken from the theme (see pageVars). */
  function applyPageTheme() {
    const root = document.documentElement;
    if (!root) return;
    const vars = pageVars(currentSkin(), resolvedTheme(), settings.accentOverride);
    for (const key of Object.keys(vars)) root.style.setProperty(key, vars[key]);
  }

  function applyUITheme() {
    const ui = state.ui;
    if (!ui) return;
    const sk = currentSkin();
    ui.root.setAttribute('data-theme', resolvedTheme());
    ui.root.setAttribute('data-skin', sk.id);
    const skinKey = sk.id + '|' + (settings.accentOverride || '');
    if (ui.skinId !== skinKey) { ui.skinId = skinKey; ui.skinStyle.textContent = skinCss(sk, settings.accentOverride); }
    ui.root.setAttribute('data-s', settings.scale);
    // v3.6.7: NaN guard for --idle
    const idleVal = Number.isFinite(settings.idle) ? settings.idle : 0.9;
    ui.root.style.setProperty('--idle', String(idleVal));
    ui.root.classList.toggle('compact', settings.compact);
    ui.root.classList.toggle('calm', settings.calmMenu);
    ui.root.classList.toggle('tsb', !!settings.themedScroll);
    applyFabPosition();
    const dir = settings.lang === 'fa' ? 'rtl' : 'ltr';
    ui.sheet.setAttribute('dir', dir);
    ui.toast.setAttribute('dir', dir);
    ui.fab.setAttribute('aria-label', t('open'));
    for (const use of ui.logoUses) { const href = '#i-' + logoName(); if (use.getAttribute('href') !== href) use.setAttribute('href', href); }
    ui.close.setAttribute('aria-label', t('close'));
    applyPageTheme();
  }

  /**
   * v3.5.5: side + vertical position of the floating button. fabY 1 = bottom corner (16px from the edge),
   * 0 = top corner (16px from the top). Light enough to run on every pointermove while dragging.
   */
  function applyFabPosition() {
    const ui = state.ui;
    if (!ui) return;
    ui.root.style.setProperty('--fab-y', String(settings.fabY));
    ui.fab.className = 'fab ' + (settings.side === 'left' ? 'l' : 'r') + (state.open ? ' open' : '') + (settings.enabled ? '' : ' off') + (state.emergency ? ' emerg' : '');
  }

  /* ---- builders ---- */

  /* ======================================================================
   * 16c. Icons (v3.8.0): one SVG sprite inside the menu instead of emoji / text glyphs, which look different on every phone.
   * The logo comes in one variant per theme (see `logo` in the skin registry) and takes its colors from CSS variables.
   * ==================================================================== */

  function svgEl(tag, attrs, ...kids) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const k of Object.keys(attrs || {})) el.setAttribute(k, attrs[k]);
    if (kids.length) el.append(...kids);
    return el;
  }

  /** A shape colored by a CSS variable (set through CSSOM, so it also works on pages with a strict style policy). */
  function shape(tag, attrs, fill, extra) {
    const el = svgEl(tag, attrs);
    if (fill) el.style.setProperty('fill', fill);
    if (extra) for (const k of Object.keys(extra)) el.style.setProperty(k, extra[k]);
    return el;
  }

  const BOLT = 'M13.4 6.2 8 13.4h3.4l-.9 4.4 5.5-7.2h-3.5l.9-4.4z';
  const STAR16 = 'M12 2l1.9 4.1 4.4-.9-.9 4.4L22 12l-3.6 2.4.9 4.4-4.4-.9L12 22l-1.9-4.1-4.4.9.9-4.4L2 12l3.6-2.4-.9-4.4 4.4.9z';

  /** Logo variants: --lg1 = main shape, --lg2 = second tone, --lg3 = the bolt / detail. */
  const LOGOS = {
    shield: () => [
      shape('path', { d: 'M12 2 4 5.2v6.2c0 4.8 3.4 8.6 8 10.6 4.6-2 8-5.8 8-10.6V5.2L12 2z' }, 'var(--lg1)'),
      shape('path', { d: 'M12 2v20c4.6-2 8-5.8 8-10.6V5.2L12 2z' }, 'var(--lg2)'),
      shape('path', { d: BOLT }, 'var(--lg3)')
    ],
    term: () => [
      shape('rect', { x: '2.5', y: '3.5', width: '19', height: '17', rx: '3.2' }, 'none', { stroke: 'var(--lg1)', 'stroke-width': '1.8' }),
      shape('path', { d: 'M7 9l3.6 3L7 15' }, 'none', { stroke: 'var(--lg1)', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      shape('path', { d: 'M12.6 15.4h4.6' }, 'none', { stroke: 'var(--lg1)', 'stroke-width': '2', 'stroke-linecap': 'round' })
    ],
    tile: () => [
      shape('path', { d: STAR16 }, 'var(--lg1)'),
      shape('circle', { cx: '12', cy: '12', r: '6.2' }, 'var(--lg2)'),
      shape('path', { d: BOLT }, 'var(--lg3)')
    ],
    sun: () => [
      shape('circle', { cx: '12', cy: '12', r: '10' }, 'var(--lg1)'),
      shape('path', { d: 'M2.3 14h19.4a10 10 0 0 1-.7 3H3a10 10 0 0 1-.7-3zM4 19h16a10 10 0 0 1-2 2.4H6A10 10 0 0 1 4 19z' }, 'var(--lg2)'),
      shape('path', { d: BOLT }, 'var(--lg3)')
    ],
    brut: () => [
      shape('rect', { x: '3', y: '3', width: '18', height: '18', rx: '3.5' }, 'var(--lg2)', { stroke: 'var(--lg1)', 'stroke-width': '2.2' }),
      shape('path', { d: 'M13.9 4.8 6.6 13.6h4.7l-1 5.8 7.2-9.2h-4.6z' }, 'var(--lg1)')
    ],
    glass: () => [
      shape('circle', { cx: '9.6', cy: '12', r: '7.4' }, 'var(--lg1)', { opacity: '.85' }),
      shape('circle', { cx: '14.4', cy: '12', r: '7.4' }, 'var(--lg2)', { opacity: '.8' }),
      shape('path', { d: BOLT }, 'var(--lg3)')
    ],
    clay: () => [
      shape('rect', { x: '2.5', y: '2.5', width: '19', height: '19', rx: '8' }, 'var(--lg1)'),
      shape('ellipse', { cx: '9', cy: '7.2', rx: '4.2', ry: '2.2' }, 'var(--lg2)', { opacity: '.45' }),
      shape('path', { d: BOLT }, 'var(--lg3)')
    ],
    bp: () => [
      shape('rect', { x: '3.5', y: '3.5', width: '17', height: '17', rx: '1.5' }, 'none', { stroke: 'var(--lg1)', 'stroke-width': '1.6', 'stroke-dasharray': '2.4 1.6' }),
      shape('path', { d: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5' }, 'none', { stroke: 'var(--lg1)', 'stroke-width': '2', 'stroke-linecap': 'square' }),
      shape('path', { d: BOLT }, 'var(--lg1)')
    ],
    ink: () => [
      shape('path', { d: 'M12 2.4c3.6 4.7 6.4 7.9 6.4 11.5a6.4 6.4 0 0 1-12.8 0c0-3.6 2.8-6.8 6.4-11.5z' }, 'var(--lg1)'),
      shape('path', { d: BOLT }, 'var(--lg3)')
    ],
    petal: () => [
      ...[0, 72, 144, 216, 288].map(a => shape('ellipse', { cx: '12', cy: '6.4', rx: '3.5', ry: '4.5', transform: 'rotate(' + a + ' 12 12)' }, 'var(--lg1)')),
      shape('circle', { cx: '12', cy: '12', r: '3.6' }, 'var(--lg2)'),
      shape('path', { d: BOLT, transform: 'translate(3.6 3.6) scale(.7)' }, 'var(--lg3)')
    ]
  };

  const STROKE_ICONS = { check: 'M5 12.6l4.3 4.3L19 7.2', x: 'M6 6l12 12M18 6 6 18' };

  function buildSprite() {
    const root = svgEl('svg', { width: '0', height: '0', class: 'sprite', 'aria-hidden': 'true', focusable: 'false' });
    const sym = (id, ...kids) => root.append(svgEl('symbol', { id, viewBox: '0 0 24 24' }, ...kids));
    for (const name of Object.keys(STROKE_ICONS)) {
      sym('i-' + name, shape('path', { d: STROKE_ICONS[name] }, 'none', { stroke: 'currentColor', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    }
    for (const name of Object.keys(LOGOS)) sym('i-logo-' + name, ...LOGOS[name]());
    return root;
  }

  /** <svg><use href="#i-name"/></svg>; `.use` is kept so the logo can be swapped per theme. */
  function useIcon(name, cls) {
    const svg = svgEl('svg', { class: 'ic' + (cls ? ' ' + cls : ''), viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
    const use = svgEl('use');
    use.setAttribute('href', '#i-' + name);
    svg.append(use);
    svg.use = use;
    return svg;
  }

  function logoName() {
    const sk = currentSkin();
    return 'logo-' + (sk.logo && LOGOS[sk.logo] ? sk.logo : 'shield');
  }


  /* ======================================================================
   * 16a. Menu memory (v3.8.0): which sections are open, the last tab, the scroll position of each tab.
   * It is only about looks, so it is kept apart from the settings (it is not part of a backup).
   * ==================================================================== */

  const UI_KEY = KEY + ':ui';
  /** Sections that start closed (long or rarely needed). Everything else starts open; only deviations are stored. */
  const SEC_CLOSED_BY_DEFAULT = new Set(['home.details', 'look.meta', 'data.space', 'data.shortcuts', 'data.about', 'theme.code']);
  const TAB_IDS = ['home', 'download', 'video', 'page', 'look', 'theme', 'data'];

  const uiState = (() => {
    const base = { sec: {}, tab: 'home', scroll: {} };
    try {
      const raw = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (raw.sec && typeof raw.sec === 'object') {
          for (const id of Object.keys(raw.sec).slice(0, 80)) if (/^[a-z]+\.[a-z0-9-]+$/.test(id)) base.sec[id] = raw.sec[id] ? 1 : 0;
        }
        if (typeof raw.tab === 'string') base.tab = raw.tab === 'frames' ? 'page' : raw.tab;
        if (!TAB_IDS.includes(base.tab)) base.tab = 'home';
        if (raw.scroll && typeof raw.scroll === 'object') {
          for (const id of TAB_IDS) { const n = Number(raw.scroll[id]); if (Number.isFinite(n) && n > 0 && n < 1e6) base.scroll[id] = Math.round(n); }
        }
      }
    } catch (_) {}
    return base;
  })();

  let uiSaveTimer = 0;
  function saveUiState() {
    clearTimeout(uiSaveTimer);
    uiSaveTimer = window.setTimeout(() => {
      try { localStorage.setItem(UI_KEY, JSON.stringify(uiState)); } catch (err) { dbg('ui-state', err); }
    }, 400);
  }

  function isSecOpen(id) { return id in uiState.sec ? !!uiState.sec[id] : !SEC_CLOSED_BY_DEFAULT.has(id); }

  function setSecOpen(id, open) {
    if (open === !SEC_CLOSED_BY_DEFAULT.has(id)) delete uiState.sec[id]; else uiState.sec[id] = open ? 1 : 0;
    saveUiState();
  }

  function resetUiState() {
    uiState.sec = {};
    uiState.scroll = {};
    uiState.tab = 'home';
    saveUiState();
  }

  /** Short error log for the Diagnostics text: replaces the old silent catch blocks on the paths that matter. */
  function dbg(stage, err) { diagNote(stage, '', err); }

  /** What this browser / manager allows; part of the Diagnostics text so a bug report shows the cause at once. */
  function selfCheck() {
    const out = { charset: document.characterSet, sample: '\u0641\u0627\u0631\u0633\u06cc \u26a1 \u2713' };
    try {
      const k = KEY + ':probe';
      localStorage.setItem(k, '1');
      out.localStorage = localStorage.getItem(k) === '1' ? 'ok' : 'read failed';
      localStorage.removeItem(k);
    } catch (err) { out.localStorage = 'blocked: ' + String((err && err.name) || err); }
    out.indexedDB = idbHealth;
    out.colorMix = !!(window.CSS && CSS.supports && CSS.supports('color', 'color-mix(in srgb, red, blue)'));
    out.shadowDom = typeof Element.prototype.attachShadow === 'function';
    out.resizeObserver = typeof ResizeObserver === 'function';
    out.clipboard = !!(navigator.clipboard && navigator.clipboard.writeText);
    out.touch = (() => { try { return window.matchMedia('(pointer: coarse)').matches; } catch (_) { return false; } })();
    return out;
  }

  /**
   * A menu section. `id` is a stable key ("tab.name"), its open / closed state is remembered (see above).
   * `rows` are nodes, or ONE function returning an array of nodes: such a section is only built when it is opened.
   */
  function section(id, title, ...rows) {
    const lazy = rows.length === 1 && typeof rows[0] === 'function';
    const body = h('div', { class: 'sec-body' });
    const summary = h('summary', { text: title });
    const det = h('details', { class: 'sec', 'data-sec': id }, summary, body);
    let built = false;
    det.__build = () => {
      if (built) return;
      built = true;
      body.append(...(lazy ? rows[0]() : rows));
    };
    if (isSecOpen(id)) { det.open = true; det.__build(); } else if (!lazy) det.__build();
    summary.addEventListener('click', () => {
      const willOpen = !det.open;
      if (willOpen) det.__build();
      setSecOpen(id, willOpen);
    });
    return det;
  }

  function activate(node, fn) {
    node.addEventListener('click', fn);
    node.addEventListener('keydown', event => {
      if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); fn(); }
    });
  }

  function checkRow(key, label, desc, options) {
    const o = options || {};
    const checked = o.checked !== undefined ? o.checked : !!settings[key];
    const box = h('span', { class: 'cb', 'aria-hidden': 'true', 'data-on': checked ? '1' : '0' }, useIcon('check'));
    const row = h('div', { class: 'row' + (o.dim ? ' dim' : ''), role: 'checkbox', tabindex: '0', 'aria-checked': String(checked) },
      h('div', { class: 'tx' }, h('b', { text: label }), desc && settings.showHelp ? h('small', { text: desc }) : null), box);
    activate(row, () => (o.onToggle ? o.onToggle(!checked) : setOpt(key, !settings[key])));
    return row;
  }

  function segment(label, current, options, onPick) {
    const box = h('div', { class: 'seg' });
    for (const [value, text] of options) {
      box.append(h('button', { type: 'button', 'aria-pressed': String(current === value), text, onclick: () => onPick(value) }));
    }
    return h('div', { class: 'col' }, label ? h('div', { class: 'lbl', text: label }) : null, box);
  }

  /**
   * Two-tap button. `label` may be a function (re-read by button.refresh()). `armedLabelFn()` returns the
   * "tap again" text, null to do nothing, or (v3.6.0) false to run the action at once.
   */
  function confirmButton(label, armedLabelFn, action, cls) {
    const getLabel = typeof label === 'function' ? label : () => label;
    let armed = false;
    let timer = 0;
    const button = h('button', { class: 'btn ' + (cls || ''), type: 'button', text: getLabel() });
    const disarm = () => { armed = false; button.textContent = getLabel(); button.classList.remove('arm'); };
    button.refresh = () => { if (!armed) button.textContent = getLabel(); };

    button.addEventListener('click', () => {
      if (!armed) {
        const armedLabel = armedLabelFn();
        if (armedLabel === null) return;
        if (armedLabel === false) { action(); return; }
        armed = true;
        button.textContent = armedLabel;
        button.classList.add('arm');
        timer = window.setTimeout(disarm, 3800);
      } else {
        clearTimeout(timer);
        disarm();
        action();
      }
    });
    return button;
  }

  function masterSwitch(compact) {
    const sw = h('span', { class: 'sw', 'aria-hidden': 'true', 'data-on': settings.enabled ? '1' : '0' });
    if (compact) return sw;
    const master = h('div', { class: 'master', role: 'switch', tabindex: '0', 'aria-checked': String(settings.enabled) },
      h('div', { class: 'tx' }, h('b', { text: t('master') }), h('small', { text: settings.enabled ? t('masterOn') : t('masterOff') })), sw);
    activate(master, () => setOpt('enabled', !settings.enabled));
    return master;
  }

  /* ---- tabs: 7 tabs from v6 mapped to 3 tabs with collapsible sections ---- */

  const dim = () => ({ dim: !settings.enabled });

  /* ---- v3.8.0: Overview ---- */

  /** What the locks keep from loading right now: the sizes the lookup already knows (an estimate, never exact). */
  function savings() {
    let bytes = 0;
    let known = 0;
    let unknown = 0;
    for (const entry of state.mediaEntries) {
      if (entry.kind !== 'video' || entry.loaded || entry.audio || !entry.element || !entry.element.isConnected) continue;
      if (entry.videoSize > 0) { bytes += entry.videoSize; known++; } else unknown++;
    }
    return { bytes, known, unknown };
  }

  function loadedVideos() {
    const list = [];
    for (const entry of state.mediaEntries) {
      if (entry.kind === 'video' && entry.loaded && entry.element && entry.element.isConnected) list.push(entry);
    }
    return list;
  }

  function nowSignature() {
    return loadedVideos().slice(0, 6).map(e => e.videoIndex + (e.element.paused ? 'p' : 'r')).join(',') + '|' + loadedVideos().length;
  }

  /** The list of loaded videos with a Pause / Lock-again button each. */
  function nowList() {
    const box = h('div', { class: 'now' });
    box.sig = nowSignature();
    const list = loadedVideos();
    if (!list.length) { box.append(h('div', { class: 'note', text: t('nowEmpty') })); return box; }
    for (const entry of list.slice(0, 6)) {
      const playing = !entry.element.paused;
      box.append(h('div', { class: 'nrow' },
        h('b', { text: '#' + (entry.videoIndex || '?') }),
        h('span', { class: 'dlchip' + (playing ? '' : ' unk'), text: t(playing ? 'nowPlaying' : 'nowPaused') }),
        h('span', { class: 'sp' }),
        playing ? h('button', { class: 'btn', type: 'button', text: t('nowPause'), onclick: () => { safePause(entry.element); scheduleUIUpdate(); } }) : null,
        h('button', { class: 'btn', type: 'button', text: t('nowLock'), onclick: () => { releaseVideoEntry(entry, true); scheduleUIUpdate(); } })));
    }
    if (list.length > 6) box.append(h('div', { class: 'note', text: t('nowMore', { n: list.length - 6 }) }));
    return box;
  }

  function refreshNow() {
    const ui = state.ui;
    if (!ui || !state.open || state.activeTab !== 'home') return;
    const old = ui.body.querySelector('.now');
    if (old && old.sig !== nowSignature()) old.replaceWith(nowList());
  }

  function buildHome() {
    const f = document.createDocumentFragment();
    f.append(masterSwitch(false));

    if (state.emergency) {
      f.append(h('div', { class: 'emerg', role: 'alert' }, h('b', { text: t('emergBanner') }),
        h('button', { class: 'btn', type: 'button', text: t('emergOff'), onclick: () => { setEmergency(false); renderAll(); } })));
    }

    const kpi = (key, label, cls) => h('div', { class: 'st' + (cls ? ' ' + cls : '') }, h('b', { 'data-k': key, text: '0' }), h('span', { text: label }));
    f.append(h('div', { class: 'kpis' }, kpi('pendingVideos', t('kpiVideos')), kpi('pendingFrames', t('kpiFrames')), kpi('savedBytes', t('kpiSaved'), 'wide')));
    f.append(h('div', { class: 'note kpinote', 'data-k': 'savedNote', text: '' }));

    f.append(section('home.now', t('secNow'), h('div', { class: 'pad' }, h('div', { class: 'note', 'data-k': 'activeLine', text: '' }), nowList())));

    f.append(section('home.quick', t('secQuick'),
      h('div', { class: 'pad' },
        h('div', { class: 'qgrid' },
          withHint(h('button', { class: 'btn p', type: 'button', text: t('pauseAll'), onclick: pauseAllMedia }), 'pause'),
          withHint(confirmButton(t('releaseBtn'), () => {
            const c = releaseCandidates();
            if (!c.length) { setStatus('stNoRelease'); return null; }
            return t('releaseConfirm', { v: c.filter(e => e.kind === 'video').length, f: c.filter(e => e.kind === 'frame').length });
          }, releaseInactiveNow), 'release'),
          withHint(confirmButton(t('loadAllBtn'), () => {
            if (state.emergency) { setStatus('stEmergencyBlocked', null, true); return null; }
            const n = lockedVideoEntries().length;
            if (!n) { setStatus('stNoLocked', null, true); return null; }
            return t(n > LOAD_ALL_WARN_OVER ? 'loadAllConfirmMany' : 'loadAllConfirm', { n });
          }, loadAllVideos), 'loadall'),
          h('button', { class: 'btn', type: 'button', text: t('reload'), onclick: () => location.reload() }))),
      checkRow('emergency', t('emergency'), t('emergencyDesc'), { checked: state.emergency, onToggle: v => { setEmergency(v); renderAll(); } })));

    const kv = h('div', { class: 'kv' });
    for (const [id, label] of [['activeVideos', 'statActiveVideos'], ['activeFrames', 'statActiveFrames'], ['popups', 'popupsBlocked'], ['resources', 'resources'],
      ['cleanedEntries', 'cleaned'], ['detachedEntries', 'detached'], ['probeStat', 'probeTraffic'], ['thumbStat', 'thumbTraffic']]) {
      kv.append(h('span', { text: t(label) }), h('span', { 'data-k': id, text: '-' }));
    }
    f.append(section('home.details', t('secDetails'), kv));
    return f;
  }

  /* ---- Video presets ---- */

  const VIDEO_PRESETS = {
    gentle: { lockVideo: true, instantLock: false, showPoster: true, noAutoplay: true, autoPause: false, singlePlayback: false, resumePosition: true, pauseHidden: false, lockAudio: false, autoRelease: false },
    balanced: { lockVideo: true, instantLock: true, showPoster: true, noAutoplay: true, autoPause: true, singlePlayback: true, resumePosition: true, pauseHidden: false, lockAudio: false, autoRelease: false, autoReleaseMin: 5 },
    max: { lockVideo: true, instantLock: true, showPoster: false, noAutoplay: true, autoPause: true, singlePlayback: true, resumePosition: true, pauseHidden: true, lockAudio: true, autoRelease: true, autoReleaseMin: 3 }
  };

  function currentPreset() {
    for (const id of Object.keys(VIDEO_PRESETS)) {
      const p = VIDEO_PRESETS[id];
      if (Object.keys(p).every(k => settings[k] === p[k])) return id;
    }
    return '';
  }

  function applyPreset(id) {
    const p = VIDEO_PRESETS[id];
    if (!p) return;
    Object.assign(settings, p);
    saveSettings();
    applyAll();
    setStatus('stPreset', { name: t('preset_' + id) }, true);
  }

  function buildVideo() {
    const f = document.createDocumentFragment();
    const d = dim();
    const cur = currentPreset();
    f.append(section('video.preset', t('secPreset'), h('div', { class: 'pad' },
      segment('', cur, [['gentle', t('preset_gentle')], ['balanced', t('preset_balanced')], ['max', t('preset_max')]], v => applyPreset(v)),
      h('div', { class: 'note', text: cur ? t('presetD_' + cur) : t('presetCustom') }))));
    f.append(section('video.tap', t('secTap'),
      checkRow('lockVideo', t('lockVideo'), t('lockVideoD'), d),
      checkRow('instantLock', t('instantLock'), t('instantLockD'), d),
      checkRow('showPoster', t('showPoster'), t('showPosterD'), d)));
    f.append(section('video.playback', t('secPlayback'),
      checkRow('noAutoplay', t('noAutoplay'), t('noAutoplayD'), d),
      checkRow('autoPause', t('autoPause'), t('autoPauseD'), d),
      checkRow('singlePlayback', t('singlePlayback'), t('singlePlaybackD'), d),
      checkRow('resumePosition', t('resumePosition'), t('resumePositionD'), d),
      checkRow('pauseHidden', t('pauseHidden'), t('pauseHiddenD'), d)));
    f.append(section('video.audio', t('secAudio'), checkRow('lockAudio', t('lockAudio'), t('lockAudioD'), d)));
    const memory = [checkRow('autoRelease', t('autoRelease'), t('autoReleaseD'), d)];
    if (settings.autoRelease) {
      memory.push(h('div', { class: 'pad' }, segment(t('afterMin'), settings.autoReleaseMin,
        ENUMS.autoReleaseMin.map(n => [n, t('min', { n })]), v => setOpt('autoReleaseMin', v))));
    }
    f.append(section('video.memory', t('secMemory'), ...memory));
    return f;
  }

  /* ---- Page & Frames (the old Frames tab lives here now) ---- */

  function buildPage() {
    const f = document.createDocumentFragment();
    const d = dim();
    f.append(section('page.frames', t('secFrames'),
      checkRow('lockFrames', t('lockFrames'), t('lockFramesD'), d),
      checkRow('lockSameSite', t('lockSameSite'), t('lockSameSiteD'), d)));
    f.append(section('page.shield', t('secShield'), checkRow('blockPopups', t('blockPopups'), t('blockPopupsD'), d)));
    f.append(section('page.images', t('secImages'),
      checkRow('lazyImages', t('lazyImages'), t('lazyImagesD'), d),
      checkRow('asyncDecode', t('asyncDecode'), t('asyncDecodeD'), d)));
    f.append(section('page.motion', t('secMotion'),
      checkRow('calmMotion', t('calmMotion'), t('calmMotionD'), d),
      checkRow('flatEffects', t('flatEffects'), t('flatEffectsD'), d)));
    f.append(section('page.render', t('secRender'), checkRow('smartCards', t('smartCards'), t('smartCardsD'), d)));
    return f;
  }

  /* ---- Look ---- */

  function buildLook() {
    const f = document.createDocumentFragment();

    f.append(section('look.lang', t('secLang'), h('div', { class: 'pad' },
      segment(t('lang'), settings.lang, [['en', 'English'], ['fa', '\u0641\u0627\u0631\u0633\u06cc']], v => setOpt('lang', v)))));

    const range = h('input', { type: 'range', min: '0.3', max: '1', step: '0.05', value: String(settings.idle),
      oninput: event => { settings.idle = Number(event.target.value); applyUITheme(); },
      onchange: () => saveSettings() });
    f.append(section('look.fab', t('secFab'), h('div', { class: 'pad' },
      segment(t('side'), settings.side, [['left', t('left')], ['right', t('right')]], v => setOpt('side', v)),
      h('div', { class: 'col' }, h('div', { class: 'lbl', text: t('idle') }), range),
      checkRow('showFabStats', t('showFabStats'), t('showFabStatsD')),
      h('div', { class: 'note', text: t('fabNote') }))));

    f.append(section('look.menu', t('secMenu'), h('div', { class: 'pad' },
      segment(t('scale'), settings.scale, [['s', t('sS')], ['m', t('sM')], ['l', t('sL')]], v => setOpt('scale', v)),
      checkRow('compact', t('compact'), ''),
      checkRow('showHelp', t('showHelp'), t('showHelpD')),
      checkRow('themedScroll', t('themedScroll'), t('themedScrollD')),
      checkRow('calmMenu', t('calmMenu'), ''))));

    f.append(section('look.meta', t('secVideoMeta'), h('div', { class: 'pad' },
      checkRow('showVideoIndex', t('showVideoIndex'), t('showVideoIndexD'), dim()),
      checkRow('showVideoInfo', t('showVideoInfo'), t('showVideoInfoD'), dim()),
      segment(t('probeMode'), settings.videoProbe, [['off', t('probeOff')], ['cache', t('probeCache')], ['auto', t('probeAuto')]], v => setOpt('videoProbe', v)),
      h('div', { class: 'note', text: t('probeModeD') }),
      segment(t('thumbProbeMode'), settings.thumbnailProbe, [['off', t('thumbProbeOff')], ['cache', t('thumbProbeCache')], ['auto', t('thumbProbeAuto')]], v => setOpt('thumbnailProbe', v)),
      h('div', { class: 'note', text: t('thumbProbeModeD') }))));
    return f;
  }

  /** v3.6.0: Clipboard API first, then the old execCommand route; rejects only when both fail. */
  function copyText(text) {
    const legacy = () => new Promise((resolve, reject) => {
      let ok = false;
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
        (document.body || document.documentElement).appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
        ta.remove();
      } catch (_) {}
      if (ok) resolve(); else reject(new Error('copy failed'));
    });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(legacy);
    } catch (_) {}
    return legacy();
  }

  /* ---- Data tab (v3.8.0): Backup first, then space, shortcuts and About ---- */

  /** v3.8.7: settings + the Saved list (+ their thumbnails when asked for: they can be large, so only the file has them). */
  function backupPack(withThumbs) {
    const pack = { app: 'shahvani-ultra-lite', backup: 2, version: VERSION, settings, saved: Array.from(saved.values()) };
    if (withThumbs) {
      pack.thumbs = {};
      for (const k of saved.keys()) {
        const th = savedThumbs.get(k);
        if (th && typeof th.url === 'string' && th.url) pack.thumbs[k] = { u: th.url, r: th.remote ? 1 : 0 };
      }
    }
    return pack;
  }

  function applyImportedText(text) {
    try {
      const obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
      const isPack = obj.app === 'shahvani-ultra-lite' && obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings);
      const part = isPack ? obj.settings : obj;                       // an older backup is the settings object itself
      const known = Object.keys(part).filter(k => Object.prototype.hasOwnProperty.call(DEFAULTS, k));
      const list = isPack && Array.isArray(obj.saved) ? obj.saved : [];
      if (!known.length && !list.length) throw new Error('no known setting in this file');   // v3.8.7: used to reset everything
      let added = 0;
      if (list.length) {                                                // merge: nothing already saved is replaced or removed
        for (const [k, r] of savedParse(JSON.stringify(list))) {
          if (saved.has(k)) continue;
          if (saved.size >= SAVED_MAX) break;
          saved.set(k, r);
          savedDeleted.delete(k);
          added++;
        }
        const thumbs = obj.thumbs && typeof obj.thumbs === 'object' ? obj.thumbs : {};
        for (const k of Object.keys(thumbs)) {
          const v = thumbs[k];
          if (!saved.has(k) || savedThumbs.has(k) || !v || typeof v.u !== 'string') continue;
          const isData = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/i.test(v.u);
          if (!isData && !/^https?:\/\//i.test(v.u)) continue;
          savedThumbPut(k, v.u, !isData || !!v.r);
        }
        if (added) { savedPersist(); syncSavedUI(); }
      }
      if (known.length) {
        Object.assign(settings, sanitize(part, { ...settings }));       // a missing key keeps the CURRENT value (not the default)
        saveSettings();
        applyAll();
      }
      if (isPack) setStatus('stImportedPack', { n: added }, true); else setStatus('stImported', null, true);
      return true;
    } catch (_) { setStatus('stBadJson', null, true); return false; }
  }

  async function saveBackupFile() {
    try {
      try { await savedThumbsLoad(); } catch (_) {}
      const blob = new Blob([JSON.stringify(backupPack(true), null, 1)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'shahvani-ultra-lite-settings.json';
      (document.body || document.documentElement).appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 8000);
      setStatus('stFileSaved', null, true);
    } catch (err) { dbg('backup-file', err); setStatus('stBadJson', null, true); }
  }

  function idbCountStore(store) {
    return idbInit().then(db => new Promise(resolve => {
      if (!db || !db.objectStoreNames.contains(store)) { resolve(0); return; }
      const req = db.transaction(store).objectStore(store).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    })).catch(() => 0);
  }

  function idbClearStore(store) {
    return idbInit().then(db => new Promise((resolve, reject) => {
      if (!db || !db.objectStoreNames.contains(store)) { resolve(); return; }
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    }));
  }

  /** "Space and memory": what the script keeps on this device, with a clear button for each kind. */
  function buildSpace() {
    return section('data.space', t('secSpace'), () => {
      const rows = [];
      const add = (label, store, after) => {
        const count = h('span', { class: 'cnt', text: '...' });
        idbCountStore(store).then(n => { count.textContent = String(n); });
        rows.push(h('div', { class: 'sprow' }, h('span', { class: 'sptx', text: label }), count,
          confirmButton(t('spClear'), () => t('spClearConfirm'), () => {
            idbClearStore(store).then(() => { count.textContent = '0'; if (after) after(); setStatus('spCleared', null, true); }).catch(err => dbg('clear-' + store, err));
          }, 'd')));
      };
      add(t('spThumbs'), 'thumbnails', () => { try { thumbCache.clear(); taFailMem.clear(); taFailSave(); liveForce.clear(); } catch (_) {} });
      add(t('spMeta'), 'videoMetadata');
      add(t('spResume'), 'resumePositions');
      rows.push(h('div', { class: 'pad' },
        h('div', { class: 'note', text: t('spSaved', { n: saved.size }) }),
        confirmButton(t('resetLayout'), () => t('resetLayoutConfirm'), () => { resetUiState(); renderAll(); setStatus('layoutReset', null, true); }, 'd')));
      return rows;
    });
  }

  function recentErrorsText() {
    const lines = diagLog.slice(-8).map(e => [e.t || '', e.stage || '', e.host || '', e.err || ''].filter(Boolean).join(' | '));
    return lines.length ? lines.join('\n') : t('noErrors');
  }

  function buildData() {
    const f = document.createDocumentFragment();
    const area = h('textarea', { dir: 'ltr', spellcheck: 'false', placeholder: t('jsonHint') });
    const picker = h('input', { type: 'file', accept: '.json,application/json', class: 'filein', 'aria-label': t('loadFile'),
      onchange: () => {
        const file = picker.files && picker.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => { applyImportedText(String(reader.result || '')); picker.value = ''; };
        reader.onerror = () => setStatus('stBadJson', null, true);
        reader.readAsText(file);
      } });

    f.append(section('data.backup', t('secBackup'), h('div', { class: 'pad' }, area,
      h('div', { class: 'two' },
        h('button', { class: 'btn', type: 'button', text: t('exportB'), onclick: () => { area.value = JSON.stringify(backupPack(false), null, 1); area.select(); } }),
        h('button', { class: 'btn', type: 'button', text: t('importB'), onclick: () => applyImportedText(area.value) })),
      h('div', { class: 'two' },
        h('button', { class: 'btn', type: 'button', text: t('saveFile'), onclick: saveBackupFile }),
        h('button', { class: 'btn', type: 'button', text: t('loadFile'), onclick: () => picker.click() })),
      picker,
      h('button', { class: 'btn', type: 'button', text: t('copyDiag'), onclick: () => {
        const text = diagnosticsText();
        copyText(text).then(() => setStatus('diagCopied', null, true)).catch(() => { area.value = text; area.select(); });
      } }),
      confirmButton(t('resetB'), () => t('resetConfirm'), () => {
        Object.assign(settings, { ...DEFAULTS });
        saveSettings();
        applyAll();
        setStatus('stReset', null, true);
      }, 'd'))));

    f.append(buildSpace());
    f.append(buildShortcuts());

    f.append(section('data.about', t('secAbout'), () => [h('div', { class: 'pad' },
      h('b', { text: 'Shahvani Ultra Lite ' + VERSION }),
      h('div', { class: 'note', text: t('aboutText') }),
      h('div', { class: 'lbl', text: t('whatsNew') }),
      h('ul', { class: 'wn' }, ...['wn8', 'wn7', 'wn1', 'wn2', 'wn3', 'wn4', 'wn5', 'wn6'].map(k => h('li', { text: t(k) }))),
      h('div', { class: 'lbl', text: t('recentErrors') }),
      h('pre', { class: 'errs', text: recentErrorsText() }))]));
    return f;
  }

  /* ---- Theme tab extras (v3.8.0) ---- */

  function cardStyleSection() {
    return section('theme.cards', t('secCards'), h('div', { class: 'pad' },
      checkRow('invertedNeumorphic', t('invertedNeumorphic'), t('invertedNeumorphicD'), dim())));
  }

  /** A short text that carries the whole look: SHV1:theme:mode:accent ('-' = the theme's own accent). */
  function themeCode() { return 'SHV1:' + settings.skin + ':' + settings.theme + ':' + (settings.accentOverride || '-'); }

  function applyThemeCode(raw) {
    const m = /^SHV1:([a-z0-9-]+):(system|dark|light):(#[0-9a-fA-F]{6}|-)$/.exec(String(raw || '').trim());
    if (!m || !SKINS[m[1]]) { toast(t('themeCodeBad')); return; }
    setOpt('skin', m[1]);
    setOpt('theme', m[2]);
    setOpt('accentOverride', m[3] === '-' ? '' : m[3].toLowerCase());
    toast(t('themeCodeApplied'));
  }

  function themeCodeSection() {
    return section('theme.code', t('secThemeCode'), () => {
      const input = h('input', { type: 'text', class: 'codein', dir: 'ltr', spellcheck: 'false', value: themeCode(), 'aria-label': t('secThemeCode') });
      return [h('div', { class: 'pad' }, input,
        h('div', { class: 'two' },
          h('button', { class: 'btn', type: 'button', text: t('themeCodeCopy'), onclick: () => copyText(themeCode()).then(() => toast(t('scCopied'))).catch(() => { input.select(); }) }),
          h('button', { class: 'btn p', type: 'button', text: t('themeCodeApply'), onclick: () => applyThemeCode(input.value) })),
        h('div', { class: 'note', text: t('themeCodeNote') }))];
    });
  }

  /* ---- v3.7.0: Theme tab ---- */

  function skinBox(sk) {
    const on = settings.skin === sk.id;
    const name = sk.name[settings.lang] || sk.name.en;
    const mode = skinMode(sk, resolvedTheme());
    const tk = skinTokens(sk, mode);
    const pv = h('span', { class: 'pv' },
      h('span', { class: 'pvr' }, h('b', { class: 'pvl' }), h('i', { class: 'pvbar' }), h('u', { class: 'pvsw' })),
      h('span', { class: 'pvr' }, h('b', { class: 'pvtab on' }), h('b', { class: 'pvtab' }), h('b', { class: 'pvtab' })),
      h('i', { class: 'pvcard' }), h('i', { class: 'pvcard' }), h('i', { class: 'pvsb' }));
    for (const k of Object.keys(tk)) pv.style.setProperty(k, tk[k]);
    return h('button', { class: 'tbox', type: 'button', 'data-skin': sk.id, 'data-mode': mode, 'aria-pressed': String(on), 'aria-label': name, title: name,
      onclick: () => { if (settings.skin !== sk.id) setOpt('skin', sk.id); } },
      h('span', { class: 'tsq' }, pv, on ? h('span', { class: 'tck', text: '\u2713' }) : null),
      h('span', { class: 'tnm', text: name }));
  }

  function skinGroup(group, titleKey) {
    const boxes = Object.keys(SKINS).map(id => SKINS[id]).filter(sk => sk.group === group).map(skinBox);
    if (!boxes.length) return null;
    return section('theme.' + group, t(titleKey), h('div', { class: 'tgrid' + (group === 'classic' ? ' sm' : '') }, ...boxes));
  }

  /** v3.7.2: accent color row: Auto (the theme's own), the classic colors, and a free color picker. */
  function accentSection() {
    const cur = (settings.accentOverride || '').toLowerCase();
    const presets = Object.keys(SKINS).map(id => SKINS[id]).filter(x => x.group === 'classic').map(x => x.accent);
    const row = h('div', { class: 'adots' });
    const sk = currentSkin();
    const auto = h('button', { class: 'adot auto', type: 'button', 'aria-pressed': String(!cur), 'aria-label': t('accentAuto'), title: t('accentAuto'), text: cur ? '' : '\u2713',
      onclick: () => { if (cur) setOpt('accentOverride', ''); } });
    auto.style.setProperty('background', 'linear-gradient(135deg, ' + sk.accent + ' 50%, ' + (sk.accent2 || sk.accent) + ' 50%)');
    row.append(auto);
    for (const color of presets) {
      const on = cur === color.toLowerCase();
      const dot = h('button', { class: 'adot', type: 'button', 'aria-pressed': String(on), 'aria-label': color, title: color, text: on ? '\u2713' : '',
        onclick: () => { if (!on) setOpt('accentOverride', color); } });
      dot.style.setProperty('background', color);
      row.append(dot);
    }
    const isCustom = !!cur && !presets.some(c => c.toLowerCase() === cur);
    const input = h('input', { type: 'color', class: 'cin', 'aria-label': t('accentCustom'), value: cur || sk.accent,
      onchange: event => { const v = String(event.target.value || '').toLowerCase(); if (/^#[0-9a-f]{6}$/.test(v) && v !== cur) setOpt('accentOverride', v); } });
    const custom = h('label', { class: 'adot cust', 'aria-pressed': String(isCustom), title: t('accentCustom') }, isCustom ? '\u2713' : '+', input);
    if (isCustom) custom.style.setProperty('background', cur);
    row.append(custom);
    return section('theme.accent', t('secAccent'), row);
  }

  function buildTheme() {
    const f = document.createDocumentFragment();
    const sk = currentSkin();
    const single = sk.modes.length === 1;
    const modeSeg = segment('', settings.theme, [['system', t('tSys')], ['dark', t('tDark')], ['light', t('tLight')]], v => setOpt('theme', v));
    if (single) modeSeg.classList.add('off');
    f.append(section('theme.mode', t('secSkinMode'), h('div', { class: 'pad' }, modeSeg,
      single ? h('div', { class: 'note', text: t(sk.modes[0] === 'dark' ? 'skinOnlyDark' : 'skinOnlyLight') }) : null)));
    f.append(skinGroup('special', 'secSkinSpecial'));
    f.append(skinGroup('classic', 'secSkinClassic'));
    f.append(accentSection());
    f.append(cardStyleSection());
    f.append(themeCodeSection());
    f.append(h('div', { class: 'note', text: t('skinNote') }));
    f.append(h('button', { class: 'btn', type: 'button', text: t('skinReset'), onclick: () => { if (settings.skin !== 'classic') setOpt('skin', 'classic'); if (settings.accentOverride) setOpt('accentOverride', ''); } }));
    return f;
  }

  const TABS = [
    ['home', 'tabHome', buildHome], ['download', 'tabDownload', buildDownload], ['video', 'tabVideo', buildVideo],
    ['page', 'tabPage', buildPage], ['look', 'tabLook', buildLook], ['theme', 'tabTheme', buildTheme], ['data', 'tabData', buildData]
  ];

  function switchTab(id) {
    const ui = state.ui;
    if (!ui) return;
    uiState.scroll[state.activeTab] = Math.round(ui.body.scrollTop);
    state.activeTab = id;
    state.savedView = false;
    uiState.tab = id;
    saveUiState();
    renderAll();
    ui.body.scrollTop = uiState.scroll[id] || 0;
  }

  /** Soft edges on the tab strip tell that more tabs are hidden on that side. */
  function updateTabFade() {
    const ui = state.ui;
    if (!ui) return;
    const el = ui.tabs;
    const max = el.scrollWidth - el.clientWidth;
    let left = 0;
    let right = 0;
    if (max > 2) {
      const sl = el.scrollLeft;
      if (getComputedStyle(el).direction === 'rtl') { left = max + sl; right = -sl; } else { left = sl; right = max - sl; }
    }
    el.classList.toggle('fl', left > 2);
    el.classList.toggle('fr', right > 2);
  }

  /** The cheap part of a refresh (looks, header, badge): all that is needed while the menu is closed. */
  function renderChrome() {
    const ui = state.ui;
    if (!ui) return;
    ui.headSwitch.setAttribute('data-on', settings.enabled ? '1' : '0');
    ui.headSwitch.setAttribute('aria-checked', String(settings.enabled));
    ui.headSwitch.setAttribute('aria-label', t('master'));
    ui.subtitle.textContent = t('subtitle');
    applyUITheme();
    updatePanelNow();
  }

  /** v3.8.0: while the menu is closed only the chrome is refreshed; the content is built when it opens. */
  function renderAll() {
    const ui = state.ui;
    if (!ui) return;
    scCancelCapture();
    if (!state.open || state.activeTab !== 'download') liveReleaseAll();
    if (!state.open) { renderChrome(); return; }

    const tabsScroll = ui.tabs.scrollLeft;
    ui.tabs.textContent = '';
    for (const [id, key] of TABS) {
      const on = state.activeTab === id;
      ui.tabs.append(h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(on), tabindex: on ? '0' : '-1', text: tabLabel(id, key), 'data-tab': id,
        onclick: () => switchTab(id) }));
    }
    ui.tabs.scrollLeft = tabsScroll;
    {
      const sel = ui.tabs.querySelector('[aria-selected="true"]');
      if (sel) {
        const box = ui.tabs.getBoundingClientRect();
        const r = sel.getBoundingClientRect();
        if (box.width > 0 && (r.left < box.left || r.right > box.right)) ui.tabs.scrollBy({ left: r.left < box.left ? r.left - box.left - 12 : r.right - box.right + 12, behavior: 'auto' });
        if (state.focusTab) { state.focusTab = false; sel.focus({ preventScroll: true }); }
      }
    }
    updateTabFade();

    const scrollTop = ui.body.firstChild ? ui.body.scrollTop : (uiState.scroll[state.activeTab] || 0);
    ui.body.textContent = '';
    const tab = TABS.find(item => item[0] === state.activeTab) || TABS[0];
    ui.body.append(tab[2]());
    ui.body.scrollTop = scrollTop;
    ui.sb.refresh();
    renderChrome();
  }

  function updatePanelNow() {
    const ui = state.ui;
    if (!ui) return;

    const stats = collectStats();
    const pending = stats.pendingVideos + stats.pendingFrames;
    ui.badge.textContent = settings.showFabStats && pending ? String(Math.min(99, pending)) : '';
    ui.fab.classList.toggle('off', !settings.enabled);
    ui.fab.classList.toggle('emerg', !!state.emergency);
    ui.foot.textContent = t(state.status.key, state.status.vars);

    if (!state.open || state.activeTab !== 'home') return;

    const values = {
      pendingVideos: stats.pendingVideos, activeVideos: stats.activeVideos,
      pendingFrames: stats.pendingFrames, activeFrames: stats.activeFrames,
      popups: state.popupsBlocked, resources: stats.resources === null ? '-' : stats.resources,
      cleanedEntries: stats.cleanedEntries, detachedEntries: stats.detachedEntries,
      probeStat: state.probeCount ? `${state.probeCount} \u00b7 ${formatSize(state.probeBytes) || '0 KB'}` : '0',
      thumbStat: ta.started ? `${ta.ok}/${ta.started} \u00b7 ${formatSize(state.thumbBytes) || '0 KB'}` : '0'
    };
    const sv = savings();
    values.savedBytes = sv.bytes > 0 ? '\u2248 ' + (formatSize(sv.bytes) || '0 KB') : '-';
    values.savedNote = sv.unknown ? (sv.bytes === 0 && probeMode() === 'off' ? t('savedNeedProbe') : t('savedUnknown', { n: sv.unknown })) : '';
    values.activeLine = t('activeLine', { v: stats.activeVideos, f: stats.activeFrames });
    ui.body.querySelectorAll('[data-k]').forEach(node => {
      const value = values[node.getAttribute('data-k')];
      if (value !== undefined) node.textContent = String(value);
    });
    refreshNow();
  }

  function scheduleUIUpdate() {
    if (state.uiTimer) return;
    state.uiTimer = window.setTimeout(() => {
      state.uiTimer = 0;
      updatePanelNow();
      queueRowUpdate();   // v3.6.1: the open Download list follows entries that appeared / changed
    }, UI_UPDATE_MS);
  }

  function toggleSheet(value) {
    const ui = state.ui;
    if (!ui) return;
    state.open = typeof value === 'boolean' ? value : !state.open;
    ui.sheet.classList.toggle('on', state.open);
    ui.scrim.classList.toggle('on', state.open);
    ui.fab.classList.toggle('open', state.open);
    if (state.open) renderAll();
    else {
      liveReleaseAll();
      ui.sb.detach();
      scCancelCapture();
      uiState.scroll[state.activeTab] = Math.round(ui.body.scrollTop);
      saveUiState();
      try { const ae = ui.shadow.activeElement; if (ae && ui.sheet.contains(ae)) ui.fab.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  /**
   * v3.7.1: themed scrollbar of the menu body. The real scrolling stays native (touch, wheel, keyboard); this only draws
   * a rail + thumb in the theme's style and lets the thumb be dragged / the rail be tapped to page.
   * Cost: one passive scroll listener (rAF-throttled, transform only) and a ResizeObserver that runs only while the menu is open.
   */
  function createScrollbar(body) {
    const rail = h('i', { class: 'vsb-rail' });
    const thumb = h('i', { class: 'vsb-thumb' });
    const el = h('div', { class: 'vsb', 'aria-hidden': 'true' }, rail, thumb);
    let raf = 0;
    let hideTimer = 0;
    let thumbH = 0;
    let travel = 0;
    let range = 0;
    let drag = null;

    const show = ms => {
      el.classList.add('on');
      clearTimeout(hideTimer);
      if (!drag) hideTimer = setTimeout(() => el.classList.remove('on'), ms || 1200);
    };

    function measure() {
      raf = 0;
      const ch = body.clientHeight;
      const sh = body.scrollHeight;
      const track = el.clientHeight;
      range = sh - ch;
      const scrollable = range > 2 && track > 0;
      el.classList.toggle('act', scrollable);
      if (!scrollable) return;
      const th = Math.max(Math.min(40, track), Math.min(track, Math.round(track * ch / sh)));
      if (th !== thumbH) { thumbH = th; thumb.style.height = th + 'px'; }
      travel = Math.max(1, track - th);
      thumb.style.transform = 'translateY(' + (travel * Math.min(1, Math.max(0, body.scrollTop / range))).toFixed(1) + 'px)';
    }

    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    body.addEventListener('scroll', () => { schedule(); show(); }, { passive: true });

    thumb.addEventListener('pointerdown', event => {
      if ((event.button && event.button > 0) || !range) return;
      drag = { y: event.clientY, top: body.scrollTop };
      try { thumb.setPointerCapture(event.pointerId); } catch (_) {}
      el.classList.add('drag');
      show();
      event.preventDefault();
    });
    thumb.addEventListener('pointermove', event => {
      if (!drag) return;
      body.scrollTop = drag.top + (event.clientY - drag.y) * range / travel;
    });
    const endDrag = event => {
      if (!drag) return;
      drag = null;
      el.classList.remove('drag');
      try { thumb.releasePointerCapture(event.pointerId); } catch (_) {}
      show();
    };
    thumb.addEventListener('pointerup', endDrag);
    thumb.addEventListener('pointercancel', endDrag);
    thumb.addEventListener('lostpointercapture', endDrag);

    rail.addEventListener('pointerdown', event => {
      if ((event.button && event.button > 0) || !range) return;
      const r = thumb.getBoundingClientRect();
      const dir = event.clientY < r.top ? -1 : 1;
      body.scrollBy({ top: dir * body.clientHeight * 0.9, behavior: settings.calmMenu ? 'auto' : 'smooth' });
      show();
      event.preventDefault();
    });

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    return {
      el,
      /** Re-measures and (re)watches the body and its sections; call after the menu content was rebuilt. */
      refresh() {
        if (ro) { ro.disconnect(); ro.observe(body); for (const child of body.children) ro.observe(child); }
        schedule();
      },
      /** Stops watching while the menu is closed. */
      detach() { if (ro) ro.disconnect(); clearTimeout(hideTimer); drag = null; el.classList.remove('on', 'drag'); },
      /** Mouse users: the bar shows while the pointer is over the menu body. */
      hover(node) {
        node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(2200); });
        node.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' && !el.classList.contains('on')) show(2200); });
      }
    };
  }

  function createPanel() {
    if (state.ui || !IS_TOP || !document.documentElement) return;

    const host = document.createElement('shv-ultralite-host');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = UI_CSS;
    const pvStyle = document.createElement('style');
    pvStyle.textContent = skinPreviewCss();
    const skinStyle = document.createElement('style');

    const root = h('div', { class: 'root' });
    const badge = h('span', { class: 'badge' });
    const fabIcon = useIcon(logoName(), 'lg');
    const logoIcon = useIcon(logoName(), 'lg');
    const fab = h('button', { class: 'fab ' + (settings.side === 'left' ? 'l' : 'r'), type: 'button' }, fabIcon, badge);
    const scrim = h('div', { class: 'scrim', onclick: () => toggleSheet(false) });
    const close = h('button', { class: 'x', type: 'button', onclick: () => toggleSheet(false) }, useIcon('x'));
    const subtitle = h('small');
    const headSwitch = h('span', { class: 'sw', role: 'switch', tabindex: '0', 'data-on': '1' });
    activate(headSwitch, () => setOpt('enabled', !settings.enabled));
    const head = h('div', { class: 'head' },
      h('div', { class: 'logo' }, logoIcon),
      h('div', { class: 'ttl' }, 'Shahvani', subtitle),
      headSwitch, close);
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const body = h('div', { class: 'body' });
    const foot = h('div', { class: 'foot', role: 'status' });
    const sb = createScrollbar(body);
    const bw = h('div', { class: 'bw' }, body, sb.el);
    sb.hover(bw);
    const sheet = h('div', { class: 'sheet', role: 'dialog' }, head, tabs, bw, foot);
    const toastEl = h('div', { class: 'toast', role: 'status' });

    root.append(buildSprite(), fab, scrim, sheet, toastEl);
    shadow.append(style, pvStyle, skinStyle, root);

    state.ui = { host, root, fab, badge, scrim, sheet, tabs, body, foot, subtitle, close, headSwitch, toast: toastEl, skinStyle, skinId: '', sb, shadow, logoUses: [fabIcon.use, logoIcon.use] };

    let drag = null;
    fab.addEventListener('pointerdown', event => {
      drag = { x: event.clientX, y: event.clientY, moved: false };
      try { fab.setPointerCapture(event.pointerId); } catch (_) {}
    });
    fab.addEventListener('pointermove', event => {
      if (!drag) return;
      if (Math.abs(event.clientY - drag.y) + Math.abs(event.clientX - drag.x) > 8) drag.moved = true;
      if (drag.moved) {
        // pointer = centre of the button: 43px = 16px margin + half of the 54px button + ... mapped onto fabY 0..1
        settings.fabY = Math.min(1, Math.max(0, (event.clientY - 43) / Math.max(1, window.innerHeight - 86)));
        settings.side = event.clientX < window.innerWidth / 2 ? 'left' : 'right';
        applyFabPosition();
      }
    });
    fab.addEventListener('pointerup', () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      if (moved) saveSettings(); else toggleSheet();
    });
    fab.addEventListener('pointercancel', () => { drag = null; });
    fab.addEventListener('click', event => { if (event.detail === 0) toggleSheet(); });

    tabs.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const ids = TABS.map(item => item[0]);
      let i = ids.indexOf(state.activeTab);
      if (event.key === 'Home') i = 0;
      else if (event.key === 'End') i = ids.length - 1;
      else i = (i + ((event.key === 'ArrowRight') === (settings.lang !== 'fa') ? 1 : -1) + ids.length) % ids.length;
      event.preventDefault();
      state.focusTab = true;
      switchTab(ids[i]);
    });
    let fadeFrame = 0;
    tabs.addEventListener('scroll', () => { if (!fadeFrame) fadeFrame = requestAnimationFrame(() => { fadeFrame = 0; updateTabFade(); }); }, { passive: true });

    document.documentElement.appendChild(host);
    state.activeTab = uiState.tab;
    renderChrome();   // the content is built when the menu is opened for the first time
  }

  /* ======================================================================
   * 16b. Keyboard shortcuts (v3.6.3) - Alt+Shift+<key>. They work whether or not the menu is open
   *      and use the physical key (event.code), so they work with the Persian layout too.
   * ==================================================================== */

  function openTab(id) {
    if (!state.ui) return;
    uiState.tab = id;
    saveUiState();
    if (state.open && state.activeTab === id && !state.savedView) { toggleSheet(false); return; }
    state.activeTab = id;
    state.savedView = false;
    if (state.open) { renderAll(); state.ui.body.scrollTop = 0; } else toggleSheet(true);
  }

  function toggleScript() {
    setOpt('enabled', !settings.enabled);
    toast(t(settings.enabled ? 'scNowOn' : 'scNowOff'));
    if (state.open) renderAll(); else scheduleUIUpdate();
  }

  function shortcutSelect(on) {
    pruneSelection();
    if (!downloadRows().length) { setStatus('dlEmpty', null, true); return; }
    setAllSelected(on);
    setStatus(on ? 'scSelected' : 'scDeselected', { n: selection.size }, true);
  }

  function shortcutDownload() {
    const recs = selectedRecs();
    if (!recs.length) { setStatus('stDlNone', null, true); return; }
    downloadRecs(recs);
  }

  function shortcutCopy() {
    const recs = selectedRecs();
    if (!recs.length) { setStatus('stDlNone', null, true); return; }
    copyRecs(recs);
  }

  function shortcutSave() {
    const recs = selectedRecs();
    if (!recs.length) { setStatus('stDlNone', null, true); return; }
    let n = 0;
    for (const rec of recs) if (saveRec(rec)) n++;
    syncSavedUI();
    setStatus('stSaved', { n }, true);
  }

  function shortcutSaved() {
    if (state.open && state.activeTab === 'download' && state.savedView) { toggleSheet(false); return; }
    openSaved();
  }

  function shortcutEmergency() {
    setEmergency(!state.emergency);
    if (state.open) renderAll();
  }

  function shortcutHelp() {
    setSecOpen('data.shortcuts', true);
    state.activeTab = 'data';
    state.savedView = false;
    uiState.tab = 'data';
    if (state.open) { renderAll(); const det = state.ui.body.querySelector('[data-sec="data.shortcuts"]'); if (det) det.scrollIntoView({ block: 'start' }); } else toggleSheet(true);
  }

  function shortcutMode() {
    setOpt('theme', resolvedTheme() === 'dark' ? 'light' : 'dark');
    toast(t(resolvedTheme() === 'dark' ? 'scNowDark' : 'scNowLight'));
  }

  function shortcutNextSkin() {
    const ids = Object.keys(SKINS);
    const next = ids[(ids.indexOf(settings.skin) + 1) % ids.length];
    setOpt('skin', next);
    const sk = SKINS[next];
    toast((sk.name[settings.lang] || sk.name.en));
  }

  // [id, default physical key ('' = none), label key, action, works even while the master shortcuts switch is off]
  const SC_ACTIONS = [
    ['menu', 'KeyL', 'scMenu', () => toggleSheet(), true],
    ['download', 'KeyD', 'scDownloadTab', () => openTab('download')],
    ['script', 'KeyE', 'scToggleScript', toggleScript],
    ['release', 'KeyR', 'scRelease', () => releaseInactiveNow(true)],
    ['loadall', 'KeyU', 'scLoadAll', loadAllVideos],
    ['pause', 'KeyP', 'scPause', pauseAllMedia],
    ['selall', 'KeyA', 'scSelectAll', () => shortcutSelect(true)],
    ['selnone', 'KeyN', 'scDeselectAll', () => shortcutSelect(false)],
    ['dlsel', 'KeyG', 'scDownload', shortcutDownload],
    ['save', 'KeyS', 'scSave', shortcutSave],
    ['saved', 'KeyB', 'scSaved', shortcutSaved],
    ['copy', 'KeyC', 'scCopy', shortcutCopy],
    ['emergency', 'KeyX', 'scEmergency', shortcutEmergency],
    ['help', 'Slash', 'scHelp', shortcutHelp],
    ['tabhome', '', 'scTabHome', () => openTab('home')],
    ['tabvideo', '', 'scTabVideo', () => openTab('video')],
    ['tabpage', '', 'scTabPage', () => openTab('page')],
    ['tablook', '', 'scTabLook', () => openTab('look')],
    ['tabtheme', '', 'scTabTheme', () => openTab('theme')],
    ['tabdata', '', 'scTabData', () => openTab('data')],
    ['mode', '', 'scToggleMode', shortcutMode],
    ['nextskin', '', 'scNextSkin', shortcutNextSkin]
  ];
  const SC_BY_ID = {};
  for (const item of SC_ACTIONS) SC_BY_ID[item[0]] = item;

  /** Combos the browser or the system usually keeps for itself: allowed, but the user is warned. */
  const SC_RESERVED = new Set(['Ctrl+KeyW', 'Ctrl+KeyT', 'Ctrl+KeyN', 'Ctrl+KeyR', 'Ctrl+KeyF', 'Ctrl+KeyL', 'Ctrl+KeyD', 'Ctrl+KeyH', 'Ctrl+KeyJ', 'Ctrl+KeyK',
    'Ctrl+KeyO', 'Ctrl+KeyP', 'Ctrl+KeyS', 'Ctrl+KeyU', 'Ctrl+KeyA', 'Ctrl+KeyC', 'Ctrl+KeyV', 'Ctrl+KeyX', 'Ctrl+KeyZ', 'Ctrl+KeyY', 'Ctrl+KeyB', 'Ctrl+KeyG',
    'Ctrl+Shift+KeyN', 'Ctrl+Shift+KeyT', 'Ctrl+Shift+KeyW', 'Ctrl+Shift+KeyR', 'Ctrl+Shift+KeyP', 'Ctrl+Shift+KeyI', 'Ctrl+Shift+KeyJ', 'Ctrl+Shift+KeyK',
    'Ctrl+Shift+KeyD', 'Ctrl+Shift+KeyA', 'Ctrl+Shift+KeyB', 'Ctrl+Shift+KeyC', 'Ctrl+Shift+KeyE', 'Ctrl+Shift+KeyS', 'Ctrl+Shift+Delete',
    'Alt+F4', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+Home', 'Ctrl+F5', 'Ctrl+Shift+F5']);

  let scIndex = new Map();      // combo -> action id (enabled actions only; the first one wins)
  let scClashes = new Map();    // action id -> id of the action that already owns its combo
  let scEditing = '';           // action whose editor is open
  let scAsk = null;             // { id, combo, clash }: a conflict waiting for the user's decision
  let scCancel = null;          // stops a running "press the keys" capture

  function scPrefixCombo(code) { return code ? (SC_PREFIX[settings.shortcutPrefix] || SC_PREFIX['alt-shift']) + '+' + code : ''; }

  /** The effective setting of one action: combo ('' = not set), on / off, and whether the user changed the key. */
  function scState(id) {
    const ov = settings.shortcutMap && settings.shortcutMap[id];
    const custom = !!(ov && typeof ov.k === 'string');
    return { id, combo: custom ? ov.k : scPrefixCombo(SC_BY_ID[id][1]), on: !(ov && ov.on === false), custom };
  }

  function scRebuild() {
    scDirty = false;
    scIndex = new Map();
    scClashes = new Map();
    for (const item of SC_ACTIONS) {
      const st = scState(item[0]);
      if (!st.combo || !st.on) continue;
      const owner = scIndex.get(st.combo);
      if (owner) scClashes.set(item[0], owner); else scIndex.set(st.combo, item[0]);
    }
  }

  function comboFromEvent(e) {
    let code = e.code || '';
    if (!code && /^[a-z]$/i.test(e.key || '')) code = 'Key' + e.key.toUpperCase();
    if (!SC_CODE_OK.test(code)) return '';
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Meta');
    return mods.concat(code).join('+');
  }

  function codeLabel(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    const map = { Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`',
      Backslash: '\\', ArrowLeft: '\u2190', ArrowRight: '\u2192', ArrowUp: '\u2191', ArrowDown: '\u2193', PageUp: 'PgUp', PageDown: 'PgDn' };
    return map[code] || code;
  }

  function comboLabel(combo) {
    const c = comboParse(combo);
    return c ? c.mods.concat(codeLabel(c.code)).join('+') : '';
  }

  /** Can `combo` be given to action `id`? clash = another enabled action that already uses it. */
  function scCheck(id, combo) {
    if (!combo) return { ok: true, clash: null };
    if (!comboValid(combo)) return { ok: false, reason: 'scNeedMod' };
    let clash = null;
    for (const item of SC_ACTIONS) {
      if (item[0] === id) continue;
      const st = scState(item[0]);
      if (st.on && st.combo === combo) { clash = item[0]; break; }
    }
    const mods = comboParse(combo).mods;
    return { ok: true, clash, reserved: SC_RESERVED.has(combo), altgr: mods.includes('Ctrl') && mods.includes('Alt') && !mods.includes('Meta') };
  }

  function scWrite(map) {
    const clean = sanitizeShortcutMap(map);
    scDirty = true;
    setOpt('shortcutMap', clean);
  }

  /** Give `combo` to `id`. A clashing action either takes over the combo `id` had (mode 'swap') or becomes "not set". */
  function scAssign(id, combo, mode) {
    const map = Object.assign({}, settings.shortcutMap);
    const mine = scState(id);
    const chk = scCheck(id, combo);
    if (chk.clash) map[chk.clash] = Object.assign({}, map[chk.clash], { k: mode === 'swap' ? mine.combo : '' });
    map[id] = Object.assign({}, map[id], { k: combo });
    scWrite(map);
  }

  function scToggleOn(id) {
    const st = scState(id);
    const map = Object.assign({}, settings.shortcutMap);
    if (st.on) { map[id] = Object.assign({}, map[id], { on: false }); scWrite(map); return; }
    const clash = scCheck(id, st.combo).clash;
    if (clash) { scAsk = { id, combo: st.combo, clash, enabling: true }; scEditing = id; scRepaint(); return; }
    map[id] = Object.assign({}, map[id], { on: true });
    scWrite(map);
  }

  function scCommit(id, combo) {
    const chk = scCheck(id, combo);
    if (!chk.ok) { toast(t(chk.reason)); return; }
    if (chk.clash) { scAsk = { id, combo, clash: chk.clash }; scRepaint(); return; }
    if (chk.reserved) toast(t('scReservedWarn')); else if (chk.altgr) toast(t('scAltGrWarn'));
    scAssign(id, combo, 'replace');
    scEditing = '';
  }

  function scResolve(choice) {
    const ask = scAsk;
    scAsk = null;
    if (!ask || choice === 'cancel') { scRepaint(); return; }
    if (ask.enabling) {
      const map = Object.assign({}, settings.shortcutMap);
      map[ask.clash] = Object.assign({}, map[ask.clash], { k: '' });
      map[ask.id] = Object.assign({}, map[ask.id], { on: true });
      scWrite(map);
    } else scAssign(ask.id, ask.combo, choice);
    scEditing = '';
  }

  function scResetOne(id) {
    const map = Object.assign({}, settings.shortcutMap);
    delete map[id];
    scWrite(map);
    scEditing = '';
  }

  function scRestoreAll() {
    settings.shortcutMap = {};
    settings.shortcutPrefix = 'alt-shift';
    scDirty = true;
    saveSettings();
    scEditing = '';
    scAsk = null;
    renderAll();
    toast(t('scRestored'));
  }

  /** Listens for the next key press (for the editor's "press the keys" button). done(combo | null = cancelled | undefined = unsupported key). */
  function scBeginCapture(done) {
    scCancelCapture();
    const onKey = e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { finish(); done(null); return; }
      if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'OS'].includes(e.key)) return;
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { finish(); done(''); return; }
      const combo = comboFromEvent(e);
      finish();
      done(combo || undefined);
    };
    const finish = () => { window.removeEventListener('keydown', onKey, true); scCancel = null; };
    window.addEventListener('keydown', onKey, true);
    scCancel = finish;
  }

  function scCancelCapture() { if (scCancel) scCancel(); }

  let scRepaint = () => {};     // set by the open shortcuts section

  function installShortcuts() {
    if (!IS_TOP) return;
    scRebuild();
    window.addEventListener('keydown', event => {
      if (scCancel) return;   // the editor is waiting for a key
      if (event.key === 'Escape' && state.open) { toggleSheet(false); return; }
      if ((!event.altKey && !event.ctrlKey && !event.metaKey) || event.repeat || event.isComposing) return;
      if (event.getModifierState && event.getModifierState('AltGraph')) return;   // AltGr types characters on some layouts
      if (scDirty) scRebuild();
      const id = scIndex.get(comboFromEvent(event));
      if (!id) return;
      const item = SC_BY_ID[id];
      if (!settings.shortcuts && !item[4]) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      try { item[3](); } catch (err) { diagNote('shortcut', '', err); }
    }, true);
  }

  /** The shortcut of an action as a tooltip of its button (nothing is added inside the button). */
  function withHint(node, id) {
    const st = scState(id);
    if (st.combo && st.on) node.title = comboLabel(st.combo);
    return node;
  }

  const SC_KEY_CHOICES = (() => {
    const list = [];
    for (let i = 0; i < 26; i++) list.push('Key' + String.fromCharCode(65 + i));
    for (let i = 0; i < 10; i++) list.push('Digit' + i);
    for (let i = 1; i <= 12; i++) list.push('F' + i);
    return list.concat(['Slash', 'Period', 'Comma', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight', 'Minus', 'Equal', 'Backquote', 'Backslash',
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Enter', 'Space']);
  })();

  /** The editor of one shortcut: press the keys, or pick modifiers + key (works with an on-screen keyboard too). */
  function scEditor(id) {
    const st = scState(id);
    const cur = comboParse(st.combo) || { mods: [], code: 'KeyA' };
    let mods = cur.mods.slice();
    let code = cur.code;
    const box = h('div', { class: 'sced' });
    const preview = h('div', { class: 'scprev' });
    const modBtns = SC_MODS.map(m => h('button', { class: 'chipbtn', type: 'button', text: m, onclick: () => {
      mods = mods.includes(m) ? mods.filter(x => x !== m) : mods.concat(m);
      refresh();
    } }));
    const select = h('select', { class: 'scsel', 'aria-label': t('scKey'), onchange: () => { code = select.value; refresh(); } },
      ...SC_KEY_CHOICES.map(c => h('option', { value: c, text: codeLabel(c) })));
    select.value = SC_KEY_CHOICES.includes(code) ? code : 'KeyA';
    const draft = () => comboNormalize(SC_MODS.filter(m => mods.includes(m)).concat(code).join('+'));
    const refresh = () => {
      modBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(mods.includes(SC_MODS[i]))));
      select.value = SC_KEY_CHOICES.includes(code) ? code : select.value;
      preview.textContent = comboLabel(draft()) || '-';
    };
    const press = h('button', { class: 'btn', type: 'button', text: t('scPress'), onclick: () => {
      press.textContent = t('scPressing');
      scBeginCapture(res => {
        press.textContent = t('scPress');
        if (res === null) return;
        if (res === undefined) { toast(t('scBadKey')); return; }
        if (res === '') { scCommit(id, ''); return; }
        const c = comboParse(res);
        if (c) { mods = c.mods; code = c.code; refresh(); }
      });
    } });
    box.append(
      h('div', { class: 'scrowx' }, h('span', { class: 'lbl', text: t('scNew') }), preview),
      press,
      h('div', { class: 'chips' }, ...modBtns, select),
      h('div', { class: 'two' },
        h('button', { class: 'btn p', type: 'button', text: t('scApply'), onclick: () => scCommit(id, draft()) }),
        h('button', { class: 'btn', type: 'button', text: t('scClear'), onclick: () => scCommit(id, '') })),
      st.custom || !st.on ? h('button', { class: 'btn', type: 'button', text: t('scResetOne'), onclick: () => scResetOne(id) }) : null);
    refresh();
    return box;
  }

  function scAskBox() {
    const ask = scAsk;
    const other = t(SC_BY_ID[ask.clash][2]);
    const box = h('div', { class: 'scask', role: 'alertdialog' },
      h('div', { text: t('scClash', { k: comboLabel(ask.combo), a: other }) }));
    const btns = h('div', { class: 'two' });
    if (!ask.enabling) btns.append(h('button', { class: 'btn p', type: 'button', text: t('scSwap', { a: other }), onclick: () => scResolve('swap') }));
    btns.append(h('button', { class: ask.enabling ? 'btn p' : 'btn', type: 'button', text: t('scReplace', { a: other }), onclick: () => scResolve('replace') }),
      h('button', { class: 'btn', type: 'button', text: t('scCancel'), onclick: () => scResolve('cancel') }));
    box.append(btns);
    return box;
  }

  function scRow(item) {
    const id = item[0];
    const st = scState(id);
    const clash = scClashes.get(id);
    const chip = h('button', { class: 'sckey' + (st.combo ? '' : ' none') + (clash ? ' bad' : ''), type: 'button', 'aria-expanded': String(scEditing === id),
      text: st.combo ? comboLabel(st.combo) : t('scNotSet'),
      onclick: () => { scAsk = null; scEditing = scEditing === id ? '' : id; scRepaint(); } });
    const sw = h('span', { class: 'sw sm', role: 'switch', tabindex: '0', 'aria-label': t(item[2]), 'aria-checked': String(st.on), 'data-on': st.on ? '1' : '0' });
    activate(sw, () => scToggleOn(id));
    const row = h('div', { class: 'scrow' + (st.on ? '' : ' dim') + (scEditing === id ? ' open' : '') },
      h('span', { class: 'sclabel', text: t(item[2]) }), chip, sw);
    if (clash) row.append(h('div', { class: 'note warn', text: t('scClashNow', { a: t(SC_BY_ID[clash][2]) }) }));
    if (scEditing === id) row.append(scAsk && scAsk.id === id ? scAskBox() : scEditor(id));
    return row;
  }

  function scListText() {
    return SC_ACTIONS.map(item => { const st = scState(item[0]); return t(item[2]) + ': ' + (st.combo ? comboLabel(st.combo) : t('scNotSet')) + (st.on ? '' : ' (' + t('scOff') + ')'); }).join('\n');
  }

  function buildShortcuts() {
    return section('data.shortcuts', t('secShortcuts'), () => {
      const host = h('div', { class: 'scwrap' });
      const paint = () => {
        scRebuild();
        host.textContent = '';
        const noteKey = { 'alt-shift': 'scNoteAltShift', 'ctrl-alt': 'scNoteCtrlAlt', 'ctrl-shift': 'scNoteCtrlShift' }[settings.shortcutPrefix] || 'scNoteAltShift';
        host.append(
          checkRow('shortcuts', t('scEnable'), t('scEnableD')),
          h('div', { class: 'pad' },
            segment(t('scPrefix'), settings.shortcutPrefix, [['alt-shift', 'Alt+Shift'], ['ctrl-alt', 'Ctrl+Alt'], ['ctrl-shift', 'Ctrl+Shift']], v => setOpt('shortcutPrefix', v)),
            h('div', { class: 'note', text: t(noteKey) })),
          ...SC_ACTIONS.map(scRow),
          h('div', { class: 'pad' },
            confirmButton(t('scRestore'), () => t('scRestoreConfirm'), scRestoreAll, 'd'),
            h('button', { class: 'btn', type: 'button', text: t('scCopyList'), onclick: () => copyText(scListText()).then(() => toast(t('scCopied'))).catch(() => {}) }),
            h('div', { class: 'note', text: t('scNote') })));
      };
      scRepaint = paint;
      paint();
      return [host];
    });
  }

  /* ======================================================================
   * 17. Startup
   * ==================================================================== */

  function start() {
    if (state.initialized || !document.documentElement) return;
    state.initialized = true;

    addStyle();
    updateDynamicStyle();
    applyPageTheme();

    // v3.5.3: everything that locks media starts synchronously. Nothing waits for storage -
    // in 3.5.2 the observer was only attached after IndexedDB opened, so videos had already begun loading.
    initializeNow();
    window.setTimeout(idbPruneThumbs, 6000);   // v3.6.1
    // v3.6.7 fix: load saved thumbnails at startup so they survive refresh and show in Download tab
    savedThumbsLoad().catch(() => {});

    // IndexedDB only keeps a backup of the settings; adopt it if localStorage was empty (cleared / private).
    idbLoadSettings().then(idbSettings => {
      if (!idbSettings || settingsFromLocalStorage) return;
      Object.assign(settings, sanitize(idbSettings, { ...DEFAULTS }));
      saveSettings();
      applyAll();
    }).catch(() => {});
  }

  function initializeNow() {
    const root = document.documentElement;

    // Observer first, so nothing added after this line can slip past the initial scan.
    state.observer = new MutationObserver(onMutations);
    state.observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['src', 'srcdoc', 'autoplay', 'preload']
    });

    if (settings.enabled) {
      root.classList.add('shv-ultralite');
      root.classList.toggle('shv-lite-effects', settings.calmMotion);
      root.classList.toggle('shv-ultra-mode', settings.smartCards);
      root.classList.toggle('shv-flat', settings.flatEffects);
      scanMedia(document);
      if (settings.lazyImages || settings.asyncDecode) optimizeAllImages();
      if (settings.smartCards) optimizeRepeatedCards(document);
      scanVisuals(document);
    }

    if (document.body) createPanel();
    else document.addEventListener('DOMContentLoaded', createPanel, { once: true });
    installShortcuts();

    syncAutoReleaseTimer();

    try {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
      const onThemeChange = () => { if (settings.theme === 'system') applyUITheme(); };
      if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onThemeChange);
      else if (mediaQuery.addListener) mediaQuery.addListener(onThemeChange);
    } catch (_) {}

  }

  if (document.documentElement) {
    start();
  } else {
    // At document-start <html> may not exist yet. Wait for it with a MutationObserver (fires the moment the
    // parser creates <html>); the old readystatechange fallback only fired after the whole page was parsed,
    // by which time every video in the HTML had already started loading.
    const boot = new MutationObserver(() => {
      if (document.documentElement) { boot.disconnect(); start(); }
    });
    boot.observe(document, { childList: true });
    document.addEventListener('readystatechange', () => { if (document.documentElement) { boot.disconnect(); start(); } });
  }
})();