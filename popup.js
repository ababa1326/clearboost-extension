const elements = {
  siteLabel: document.querySelector("#site-label"),
  proButton: document.querySelector("#pro-button"),
  dial: document.querySelector("#dial"),
  levelValue: document.querySelector("#level-value"),
  gain: document.querySelector("#gain"),
  decrease: document.querySelector("#decrease"),
  increase: document.querySelector("#increase"),
  mute: document.querySelector("#mute"),
  compressor: document.querySelector("#compressor"),
  reset: document.querySelector("#reset"),
  presets: [...document.querySelectorAll(".preset")],
  locks: [...document.querySelectorAll(".lock")],
  remember: document.querySelector("#remember"),
  status: document.querySelector("#status"),
  shortcutsLink: document.querySelector("#shortcuts-link"),
  modal: document.querySelector("#permission-modal"),
  permissionCancel: document.querySelector("#permission-cancel"),
  permissionContinue: document.querySelector("#permission-continue")
};

let tabId;
let currentState;
let currentHostname = null;
let proEnabled = false;
let siteMemoryEnabled = false;
let gainTimer;

function sendMessage(message) {
  return chrome.runtime.sendMessage(message);
}

function setStatus(message, error = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", error);
}

function reportError(error) {
  setStatus(error?.message || "ClearBoost could not complete that action.", true);
}

function renderState(state) {
  currentState = state;
  const percent = Math.round(state.gain * 100);
  elements.gain.value = String(percent);
  elements.gain.style.setProperty("--range-fill", `${percent / 6}%`);
  elements.levelValue.textContent = `${percent}%`;
  elements.dial.style.background = `conic-gradient(var(--accent) ${
    (percent / 600) * 360
  }deg, var(--line) 0deg)`;
  elements.mute.classList.toggle("active", state.muted);
  elements.mute.setAttribute("aria-pressed", String(state.muted));
  elements.compressor.classList.toggle("active", state.compressorEnabled);
  elements.compressor.setAttribute(
    "aria-pressed",
    String(state.compressorEnabled)
  );
  elements.presets.forEach((button) => {
    const selected = button.dataset.preset === state.preset;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  if (state.error) {
    setStatus(state.error, true);
  } else if (state.captured) {
    setStatus("Boosting locally. Audio never leaves your browser.");
  } else {
    setStatus("Native audio path - no capture active.");
  }
}

async function applyRequest(type, payload = {}) {
  const response = await sendMessage({ type, tabId, ...payload });
  if (!response?.ok) {
    setStatus(response?.error || "ClearBoost could not update this tab.", true);
    return false;
  }
  if (response.state) {
    renderState(response.state);
  }
  if (siteMemoryEnabled && currentHostname) {
    await sendMessage({
      type: "save-site-memory",
      tabId,
      hostname: currentHostname
    });
  }
  return true;
}

async function loadHostname() {
  const allowed = await chrome.permissions.contains({
    permissions: ["tabs"]
  });
  if (!allowed) {
    currentHostname = null;
    elements.siteLabel.textContent = "This tab";
    return false;
  }

  const tab = await chrome.tabs.get(tabId);
  try {
    currentHostname = new URL(tab.url).hostname || null;
  } catch {
    currentHostname = null;
  }
  elements.siteLabel.textContent = currentHostname || "This tab";
  return Boolean(currentHostname);
}

async function refreshSiteMemory() {
  if (!(await loadHostname())) {
    elements.remember.checked = false;
    siteMemoryEnabled = false;
    return;
  }
  const response = await sendMessage({
    type: "get-site-memory",
    hostname: currentHostname
  });
  siteMemoryEnabled = Boolean(response?.memory?.enabled);
  elements.remember.checked = siteMemoryEnabled;
}

async function enableSiteMemory() {
  if (!proEnabled) {
    await sendMessage({ type: "upgrade" });
    elements.remember.checked = false;
    return;
  }
  const allowed = await chrome.permissions.contains({
    permissions: ["tabs"]
  });
  if (!allowed) {
    elements.remember.checked = false;
    elements.modal.classList.remove("hidden");
    elements.permissionContinue.focus();
    return;
  }
  if (!(await loadHostname())) {
    elements.remember.checked = false;
    setStatus("This page does not have a site hostname to remember.", true);
    return;
  }
  const response = await sendMessage({
    type: "save-site-memory",
    tabId,
    hostname: currentHostname
  });
  siteMemoryEnabled = Boolean(response?.ok);
  elements.remember.checked = siteMemoryEnabled;
}

async function disableSiteMemory() {
  if (currentHostname) {
    await sendMessage({
      type: "disable-site-memory",
      hostname: currentHostname
    });
  }
  siteMemoryEnabled = false;
  elements.remember.checked = false;
}

async function initialize() {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true
  });
  if (!tab?.id) {
    setStatus("No active tab is available.", true);
    return;
  }
  tabId = tab.id;

  const response = await sendMessage({ type: "get-state", tabId });
  if (!response?.ok) {
    setStatus(response?.error || "ClearBoost could not read this tab.", true);
    return;
  }
  proEnabled = response.isPro;
  elements.proButton.textContent = response.paymentsEnabled
    ? proEnabled
      ? "Pro unlocked"
      : "Unlock Pro"
    : "Pro — free during launch";
  elements.locks.forEach((lock) => {
    lock.hidden = proEnabled;
  });
  renderState(response.state);
  await refreshSiteMemory();
}

elements.gain.addEventListener("input", () => {
  const percent = Number(elements.gain.value);
  const preview = { ...currentState, gain: percent / 100 };
  preview.compressorEnabled =
    currentState.compressorOverride === null
      ? preview.gain > 2
      : currentState.compressorOverride;
  renderState(preview);
  clearTimeout(gainTimer);
  gainTimer = setTimeout(() => {
    applyRequest("set-gain", { gain: percent / 100 }).catch(reportError);
  }, 35);
});

elements.gain.addEventListener("dblclick", () => {
  applyRequest("reset").catch(reportError);
});

elements.decrease.addEventListener("click", () => {
  applyRequest("set-gain", {
    gain: Math.max(0, currentState.gain - 0.1)
  }).catch(reportError);
});

elements.increase.addEventListener("click", () => {
  applyRequest("set-gain", {
    gain: Math.min(6, currentState.gain + 0.1)
  }).catch(reportError);
});

elements.mute.addEventListener("click", () => {
  applyRequest("set-muted", { muted: !currentState.muted }).catch(reportError);
});

elements.compressor.addEventListener("click", () => {
  applyRequest("set-compressor", {
    enabled: !currentState.compressorEnabled
  }).catch(reportError);
});

elements.reset.addEventListener("click", () => {
  applyRequest("reset").catch(reportError);
});

elements.presets.forEach((button) => {
  button.addEventListener("click", () => {
    (async () => {
      if (!proEnabled) {
        await sendMessage({ type: "upgrade" });
        return;
      }
      await applyRequest("set-preset", { preset: button.dataset.preset });
    })().catch(reportError);
  });
});

elements.remember.addEventListener("change", () => {
  if (elements.remember.checked) {
    enableSiteMemory().catch(reportError);
  } else {
    disableSiteMemory().catch(reportError);
  }
});

elements.permissionCancel.addEventListener("click", () => {
  elements.modal.classList.add("hidden");
  elements.remember.checked = false;
});

elements.permissionContinue.addEventListener("click", () => {
  (async () => {
    const granted = await chrome.permissions.request({
      permissions: ["tabs"]
    });
    elements.modal.classList.add("hidden");
    if (!granted) {
      elements.remember.checked = false;
      setStatus("Site memory stays off without the optional permission.");
      return;
    }
    await enableSiteMemory();
  })().catch(reportError);
});

elements.proButton.addEventListener("click", () => {
  if (!proEnabled) {
    sendMessage({ type: "upgrade" }).catch(reportError);
  }
});

elements.shortcutsLink.addEventListener("click", () => {
  chrome.tabs
    .create({ url: "chrome://extensions/shortcuts" })
    .catch(reportError);
});

initialize().catch((error) => {
  setStatus(error?.message || "ClearBoost could not open.", true);
});
