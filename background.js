importScripts("vendor/extpay.js");

const PAYMENTS_ENABLED = false;
const EXTPAY_EXTENSION_ID = "clearboost";
const SESSION_KEY = "clearboostTabState";
const SITE_MEMORY_KEY = "siteMemory";
const OFFSCREEN_PATH = "offscreen.html";
const BADGE_COLOR = "#4f46e5";

const tabStates = new Map();
const tabOperations = new Map();
let hydrated = false;

if (PAYMENTS_ENABLED) {
  ExtPay(EXTPAY_EXTENSION_ID).startBackground();
}

function defaultState() {
  return {
    gain: 1,
    muted: false,
    preset: "flat",
    compressorOverride: null,
    captured: false,
    error: null
  };
}

function publicState(state) {
  return {
    ...state,
    compressorEnabled:
      !isNativePlayback(state) &&
      (state.compressorOverride === null
        ? state.gain > 2
        : state.compressorOverride)
  };
}

async function hydrateState() {
  if (hydrated) {
    return;
  }
  const stored = await chrome.storage.session.get(SESSION_KEY);
  const entries = stored[SESSION_KEY] || {};
  for (const [tabId, state] of Object.entries(entries)) {
    tabStates.set(Number(tabId), { ...defaultState(), ...state, captured: false });
  }
  hydrated = true;
}

async function persistState() {
  const serialized = {};
  for (const [tabId, state] of tabStates) {
    serialized[tabId] = { ...state, captured: false };
  }
  await chrome.storage.session.set({ [SESSION_KEY]: serialized });
}

function isNativePlayback(state) {
  return state.gain === 1 && !state.muted && state.preset === "flat";
}

async function hasOffscreenDocument() {
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [offscreenUrl]
  });
  return contexts.length > 0;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) {
    return;
  }
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ["USER_MEDIA"],
    justification: "Process captured tab audio locally for user-controlled volume and EQ."
  });
}

async function sendToOffscreen(message) {
  await ensureOffscreenDocument();
  return chrome.runtime.sendMessage({ target: "offscreen", ...message });
}

function queueTabOperation(tabId, operation) {
  const previous = tabOperations.get(tabId) || Promise.resolve();
  const next = previous.catch(() => {}).then(operation);
  tabOperations.set(tabId, next);
  const cleanup = () => {
    if (tabOperations.get(tabId) === next) {
      tabOperations.delete(tabId);
    }
  };
  next.then(cleanup, cleanup);
  return next;
}

async function updateBadge(tabId, state) {
  let text = "";
  if (state.error) {
    text = "!";
  } else if (state.muted) {
    text = "MUTE";
  } else if (!isNativePlayback(state)) {
    text = `${Math.round(state.gain * 100)}%`;
  }
  await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
  await chrome.action.setBadgeText({ tabId, text });
}

async function configureGraph(tabId, state) {
  const response = await sendToOffscreen({
    type: "configure",
    tabId,
    gain: state.gain,
    muted: state.muted,
    preset: state.preset,
    compressorEnabled:
      state.compressorOverride === null
        ? state.gain > 2
        : state.compressorOverride
  });
  if (!response?.ok) {
    throw new Error(response?.error || "Unable to configure captured audio.");
  }
}

async function startCapture(tabId, state) {
  await ensureOffscreenDocument();
  const streamId = await chrome.tabCapture.getMediaStreamId({
    targetTabId: tabId
  });
  const response = await chrome.runtime.sendMessage({
    target: "offscreen",
    type: "start",
    tabId,
    streamId,
    gain: state.gain,
    muted: state.muted,
    preset: state.preset,
    compressorEnabled:
      state.compressorOverride === null
        ? state.gain > 2
        : state.compressorOverride
  });
  if (!response?.ok) {
    throw new Error(response?.error || "Chrome blocks audio capture on this page.");
  }
  state.captured = true;
}

async function stopCapture(tabId, state) {
  if (await hasOffscreenDocument()) {
    await chrome.runtime.sendMessage({
      target: "offscreen",
      type: "stop",
      tabId
    });
  }
  state.captured = false;
}

async function applyState(tabId, patch) {
  await hydrateState();
  return queueTabOperation(tabId, async () => {
    const state = tabStates.get(tabId) || defaultState();
    Object.assign(state, patch);
    state.gain = Math.min(6, Math.max(0, Number(state.gain)));
    state.error = null;
    tabStates.set(tabId, state);

    try {
      if (isNativePlayback(state)) {
        if (state.captured) {
          await stopCapture(tabId, state);
        }
      } else if (state.captured) {
        await configureGraph(tabId, state);
      } else {
        await startCapture(tabId, state);
      }
    } catch (error) {
      state.captured = false;
      state.error =
        error?.message || "Chrome blocks audio capture on this page.";
    }

    await updateBadge(tabId, state);
    await persistState();
    return publicState(state);
  });
}

async function getTabState(tabId) {
  await hydrateState();
  return publicState(tabStates.get(tabId) || defaultState());
}

async function isPro() {
  if (!PAYMENTS_ENABLED) {
    return true;
  }
  try {
    const user = await ExtPay(EXTPAY_EXTENSION_ID).getUser();
    return Boolean(user.paid);
  } catch {
    return false;
  }
}

async function openUpgrade() {
  if (!PAYMENTS_ENABLED) {
    return { ok: true, launchFree: true };
  }
  await ExtPay(EXTPAY_EXTENSION_ID).openPaymentPage();
  return { ok: true };
}

async function getActiveTabId() {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true
  });
  return tab?.id;
}

async function saveSiteLevel(hostname, state) {
  const stored = await chrome.storage.local.get(SITE_MEMORY_KEY);
  const siteMemory = stored[SITE_MEMORY_KEY] || {};
  siteMemory[hostname] = {
    enabled: true,
    gain: state.gain
  };
  await chrome.storage.local.set({ [SITE_MEMORY_KEY]: siteMemory });
}

async function disableSiteMemory(hostname) {
  const stored = await chrome.storage.local.get(SITE_MEMORY_KEY);
  const siteMemory = stored[SITE_MEMORY_KEY] || {};
  delete siteMemory[hostname];
  await chrome.storage.local.set({ [SITE_MEMORY_KEY]: siteMemory });
}

async function getSiteMemory(hostname) {
  const stored = await chrome.storage.local.get(SITE_MEMORY_KEY);
  return stored[SITE_MEMORY_KEY]?.[hostname] || null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target === "offscreen") {
    return undefined;
  }

  (async () => {
    switch (message.type) {
      case "get-state":
        return {
          ok: true,
          state: await getTabState(message.tabId),
          isPro: await isPro(),
          paymentsEnabled: PAYMENTS_ENABLED
        };
      case "set-gain":
        return {
          ok: true,
          state: await applyState(message.tabId, { gain: message.gain })
        };
      case "set-muted":
        return {
          ok: true,
          state: await applyState(message.tabId, { muted: message.muted })
        };
      case "set-compressor":
        return {
          ok: true,
          state: await applyState(message.tabId, {
            compressorOverride: message.enabled
          })
        };
      case "set-preset":
        if (!(await isPro())) {
          return { ok: false, error: "ClearBoost Pro is required." };
        }
        return {
          ok: true,
          state: await applyState(message.tabId, {
            preset: message.preset
          })
        };
      case "reset":
        return {
          ok: true,
          state: await applyState(message.tabId, {
            gain: 1,
            muted: false,
            preset: "flat",
            compressorOverride: null
          })
        };
      case "get-site-memory":
        return {
          ok: true,
          memory: await getSiteMemory(message.hostname)
        };
      case "save-site-memory": {
        const state = tabStates.get(message.tabId) || defaultState();
        await saveSiteLevel(message.hostname, state);
        return { ok: true };
      }
      case "disable-site-memory":
        await disableSiteMemory(message.hostname);
        return { ok: true };
      case "upgrade":
        return openUpgrade();
      default:
        return { ok: false, error: "Unknown request." };
    }
  })()
    .then(sendResponse)
    .catch((error) =>
      sendResponse({ ok: false, error: error?.message || String(error) })
    );
  return true;
});

async function handleCommand(command) {
  const tabId = await getActiveTabId();
  if (tabId === undefined) {
    return;
  }
  const state = await getTabState(tabId);
  if (command === "boost-up") {
    await applyState(tabId, { gain: Math.min(6, state.gain + 0.1) });
  } else if (command === "boost-down") {
    await applyState(tabId, { gain: Math.max(0, state.gain - 0.1) });
  } else if (command === "toggle-mute") {
    await applyState(tabId, { muted: !state.muted });
  }
}

chrome.commands.onCommand.addListener((command) => {
  handleCommand(command).catch(() => {});
});

async function handleTabUpdated(tabId, changeInfo, tab) {
  if (changeInfo.audible !== true || !tab.url) {
    return;
  }
  const hasTabsPermission = await chrome.permissions.contains({
    permissions: ["tabs"]
  });
  if (!hasTabsPermission) {
    return;
  }
  try {
    const hostname = new URL(tab.url).hostname;
    const memory = await getSiteMemory(hostname);
    if (memory?.enabled) {
      await applyState(tabId, {
        gain: memory.gain
      });
    }
  } catch {
    // Non-web URLs do not have a usable hostname.
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  handleTabUpdated(tabId, changeInfo, tab).catch(() => {});
});

async function handleTabRemoved(tabId) {
  await hydrateState();
  const state = tabStates.get(tabId);
  if (state?.captured) {
    await stopCapture(tabId, state);
  }
  tabStates.delete(tabId);
  tabOperations.delete(tabId);
  await persistState();
}

chrome.tabs.onRemoved.addListener((tabId) => {
  handleTabRemoved(tabId).catch(() => {});
});

self.dumpState = async function dumpState() {
  await hydrateState();
  const snapshot = Object.fromEntries(
    [...tabStates].map(([tabId, state]) => [tabId, publicState(state)])
  );
  console.table(snapshot);
  return snapshot;
};
