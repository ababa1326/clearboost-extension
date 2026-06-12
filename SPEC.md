# ClearBoost — Volume Booster (Chrome MV3 extension)

## Positioning (informs every copy/UI decision)
The SAFE volume booster, launched into the June-2026 trust crisis: the most-installed
"Volume Booster" (20M installs) ships affiliate-injection adware by default, and 1.5M
devices were hit by sleeper-agent booster extensions. ClearBoost is: **no ads ever, no
affiliate injection, no tracking, no remote code, minimal permissions, open source,
free core + $2.99 one-time Pro.** Every screen reinforces this.

## Tech constraints
- Manifest V3, vanilla JS/HTML/CSS, no build step, no framework.
- Vendored only: `vendor/extpay.js` (ExtensionPay client, dist file from
  https://github.com/Glench/ExtPay).
- ZERO network calls except ExtPay's own API when payments are enabled.
- No analytics, no telemetry, no external fonts.

## Manifest / permissions (minimal — this is the marketing)
- `"permissions": ["tabCapture", "storage", "offscreen"]`
- `"optional_permissions": ["tabs"]` — runtime-requested ONLY when the user enables
  Pro per-site memory (needed to read tab hostnames). Explain why in the prompt modal.
- `"commands"`: `boost-up`, `boost-down`, `toggle-mute` (suggested: Ctrl+Shift+Up/
  Down/M), handled in the service worker.
- Action popup. No content scripts at all.

## Architecture (standard MV3 booster pattern)
- `background.js` (service worker): owns state map `tabId → {gain, muted, preset}`,
  badge updates, command handling, ExtPay init, creates/talks to offscreen doc.
- `offscreen.html/js`: holds the audio graph per boosted tab. On first boost of a tab:
  service worker calls `chrome.tabCapture.getMediaStreamId({targetTabId})`, passes the
  streamId to the offscreen doc, which does
  `navigator.mediaDevices.getUserMedia({audio: {mandatory: {chromeMediaSource: 'tab',
  chromeMediaSourceId: streamId}}})` → `AudioContext` →
  `MediaStreamSource → BiquadFilter chain (EQ) → DynamicsCompressor (optional) →
  GainNode (0–6.0) → destination`.
- IMPORTANT: when gain returns to exactly 100% with no EQ preset and no mute, STOP the
  capture and tear down the graph (restores native audio path + removes Chrome's
  capture indicator). State per tab cleaned up on tab close (`tabs.onRemoved` — note:
  this event works without the "tabs" permission).
- Badge: show current boost on the active boosted tab ("250%"), default color
  indigo; muted shows "MUTE".

## Popup UI — must look premium; this is the differentiator
- Compact (320×420). Header: ClearBoost mark + current site favicon-less hostname
  (only if tabs permission granted; otherwise "This tab") + Pro badge / unlock link.
- Big central circular dial display of current level ("175%") with a smooth horizontal
  slider 0–600%, tick at 100%, fine-step −/+ 10% buttons, double-click slider = reset
  to 100%.
- Buttons row: Mute toggle · "Prevent distortion" compressor toggle (on by default
  above 200%) · Reset.
- EQ presets row (Pro): Flat · Bass Boost · Voice Clarity · Treble — implemented as
  fixed BiquadFilter configurations; show a small lock on them when not Pro.
- Per-site memory (Pro): toggle "Remember level for this site" — requests optional
  `tabs` permission on first enable; thereafter auto-applies the saved level whenever
  a tab on that hostname becomes audible (`tabs.onUpdated` audible flag).
- Trust footer, always visible: "No ads · no tracking · no funny business · open
  source" (last two words link to the GitHub repo).
- Edge states (designed, not broken): DRM/protected pages where capture fails
  ("Chrome blocks audio capture on this page"), chrome:// pages, silent tabs (works
  fine — boost applies when audio starts).
- Dark mode via `prefers-color-scheme`.

## Pro / payments
- Pro: EQ presets, per-site memory, keyboard shortcuts beyond defaults (shortcut
  *customization* hint points at chrome://extensions/shortcuts which is free anyway —
  so Pro = EQ + per-site memory; keep shortcuts free).
- `PAYMENTS_ENABLED = false` at launch: `isPro()` returns true, Pro UI shows
  "Pro — free during launch" pill. When true: ExtPay one-time $2.99, extension id
  placeholder `clearboost`.
- Upgrade copy: "ClearBoost Pro — $2.99 once. No subscription. EQ presets + per-site
  volume memory."

## Icons & store assets
- `icons/icon.svg`: rounded square, white speaker-with-up-arrow glyph on emerald
  (#059669); dark variant. Generate 16/32/48/128 PNGs via `tools/rasterize.ps1`
  (headless Chrome --screenshot technique); commit PNGs.
- `store/LISTING.md`: paste-ready title "ClearBoost — Volume Booster", 132-char
  summary leading with "up to 600% — no ads, no tracking", full description that
  NAMES the category's problem (adware boosters, affiliate injection) without naming
  competitors, then the trust list, then features; permission justifications
  (tabCapture/storage/offscreen/optional tabs); privacy disclosure: no data collected;
  single-purpose statement.

## Repo hygiene
- `git init`; repo-local identity user.name `ababa1326`, user.email
  `ababa1326@users.noreply.github.com`. Do NOT push. MIT LICENSE. README leads with
  the trust positioning + a permissions table. Initial commit when done.

## QA checklist (self-review against this before finishing; fix all failures)
- [ ] Loads unpacked, zero manifest warnings, no console errors in worker/offscreen/popup.
- [ ] YouTube tab: slider to 300% audibly boosts (graph created), badge shows 300%,
      back to 100% → capture STOPS (Chrome capture indicator disappears).
- [ ] Two tabs boosted independently; closing one cleans its state (verify via
      service worker console state dump helper `dumpState()`).
- [ ] Mute works and persists while popup closed; badge "MUTE".
- [ ] Compressor toggle audibly tames clipping at 600% (test with music).
- [ ] EQ presets switch live without audio gaps (with PAYMENTS_ENABLED=false).
- [ ] Per-site memory: enable → optional tabs permission prompt → set 250% on a
      hostname → new tab same site auto-applies on audio.
- [ ] Keyboard commands work with popup closed.
- [ ] DRM page (e.g., Netflix login-wall page is fine to simulate failure) shows the
      designed error state, no uncaught errors.
- [ ] Dark mode correct. `grep`: zero network calls outside vendored ExtPay.
