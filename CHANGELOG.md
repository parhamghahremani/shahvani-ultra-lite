# Changelog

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
