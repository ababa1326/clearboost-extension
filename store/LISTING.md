# ClearBoost — Volume Booster

## Summary

Boost tab volume up to 600% — no ads, no tracking. Distortion control, EQ presets, shortcuts, and per-site memory.

## Full description

Turn up quiet videos, calls, music, and streams to 600% while keeping control of distortion.

Volume booster extensions should do one job. Too many in this category have abused user trust with adware, affiliate injection, tracking, or code delivered after installation. ClearBoost takes the opposite approach: a small, auditable extension with no content scripts and no access to the pages you read unless you explicitly enable optional per-site memory.

TRUST BY DESIGN

- No ads, ever
- No affiliate injection
- No analytics or tracking
- No remote code
- No data collection
- Minimal permissions
- Open source

FEATURES

- Smooth volume control from 0% to 600%
- One-click mute and reset
- Optional distortion prevention for high boost levels
- Live EQ presets: Flat, Bass Boost, Voice Clarity, and Treble
- Remember volume settings for individual sites
- Keyboard shortcuts for boost up, boost down, and mute
- Independent settings for every tab
- Automatic capture shutdown at normal 100% playback
- Light and dark themes

ClearBoost Pro — $2.99 once, no subscription — includes the EQ presets and per-site volume memory. During launch, Pro features are free. Keyboard shortcuts are always free.

## Permission justifications

### tabCapture

Captures only the audio from the tab the user chooses to boost. Audio is processed locally in the browser and is never uploaded.

### storage

Stores extension settings, temporary per-tab state, and any per-site volume settings the user explicitly enables.

### offscreen

Keeps the local Web Audio processing graph running while the popup is closed. Capture is stopped when the tab returns to normal 100% playback with no EQ or mute.

### tabs (optional)

Requested only when the user turns on "Remember level for this site." It is used to read the current hostname and reapply that site's saved setting when it starts playing audio. ClearBoost does not collect browsing history.

## Privacy disclosure

ClearBoost collects, transmits, sells, and shares no user data. Audio processing and saved settings remain on the user's device. When payments are enabled in a future release, ExtensionPay will handle paid status through its own service.

## Single-purpose statement

ClearBoost's single purpose is to let users control and enhance the audio volume of the browser tab they choose.
