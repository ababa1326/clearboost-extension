const graphs = new Map();

const PRESETS = {
  flat: [
    { type: "lowshelf", frequency: 180, gain: 0, Q: 0.7 },
    { type: "peaking", frequency: 1800, gain: 0, Q: 1 },
    { type: "highshelf", frequency: 5000, gain: 0, Q: 0.7 }
  ],
  bass: [
    { type: "lowshelf", frequency: 180, gain: 7, Q: 0.7 },
    { type: "peaking", frequency: 600, gain: -1.5, Q: 1 },
    { type: "highshelf", frequency: 5000, gain: 0, Q: 0.7 }
  ],
  voice: [
    { type: "lowshelf", frequency: 180, gain: -2, Q: 0.7 },
    { type: "peaking", frequency: 2200, gain: 5, Q: 1.1 },
    { type: "highshelf", frequency: 6500, gain: 1.5, Q: 0.7 }
  ],
  treble: [
    { type: "lowshelf", frequency: 180, gain: 0, Q: 0.7 },
    { type: "peaking", frequency: 2600, gain: 1.5, Q: 1 },
    { type: "highshelf", frequency: 5500, gain: 6, Q: 0.7 }
  ]
};

function setAudioParam(param, value, context) {
  param.cancelScheduledValues(context.currentTime);
  param.setTargetAtTime(value, context.currentTime, 0.015);
}

function applyPreset(graph, presetName) {
  const settings = PRESETS[presetName] || PRESETS.flat;
  graph.filters.forEach((filter, index) => {
    const setting = settings[index];
    filter.type = setting.type;
    setAudioParam(filter.frequency, setting.frequency, graph.context);
    setAudioParam(filter.gain, setting.gain, graph.context);
    setAudioParam(filter.Q, setting.Q, graph.context);
  });
}

function applyCompressor(graph, enabled) {
  const compressor = graph.compressor;
  setAudioParam(compressor.threshold, enabled ? -18 : 0, graph.context);
  setAudioParam(compressor.knee, enabled ? 24 : 0, graph.context);
  setAudioParam(compressor.ratio, enabled ? 8 : 1, graph.context);
  setAudioParam(compressor.attack, enabled ? 0.003 : 0, graph.context);
  setAudioParam(compressor.release, enabled ? 0.25 : 0.05, graph.context);
}

function configureGraph(graph, settings) {
  applyPreset(graph, settings.preset);
  applyCompressor(graph, settings.compressorEnabled);
  setAudioParam(
    graph.gain.gain,
    settings.muted ? 0 : settings.gain,
    graph.context
  );
}

async function startGraph(message) {
  await stopGraph(message.tabId);

  let stream;
  let context;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: message.streamId
        }
      },
      video: false
    });

    context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const filters = [0, 1, 2].map(() => context.createBiquadFilter());
    const compressor = context.createDynamicsCompressor();
    const gain = context.createGain();

    source.connect(filters[0]);
    filters[0].connect(filters[1]);
    filters[1].connect(filters[2]);
    filters[2].connect(compressor);
    compressor.connect(gain);
    gain.connect(context.destination);

    const graph = { context, stream, source, filters, compressor, gain };
    graphs.set(message.tabId, graph);
    configureGraph(graph, message);
    await context.resume();
  } catch (error) {
    graphs.delete(message.tabId);
    stream?.getTracks().forEach((track) => track.stop());
    if (context && context.state !== "closed") {
      await context.close();
    }
    throw error;
  }
}

async function stopGraph(tabId) {
  const graph = graphs.get(tabId);
  if (!graph) {
    return;
  }
  graphs.delete(tabId);
  graph.stream.getTracks().forEach((track) => track.stop());
  graph.source.disconnect();
  graph.filters.forEach((filter) => filter.disconnect());
  graph.compressor.disconnect();
  graph.gain.disconnect();
  await graph.context.close();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== "offscreen") {
    return undefined;
  }

  (async () => {
    if (message.type === "start") {
      await startGraph(message);
    } else if (message.type === "configure") {
      const graph = graphs.get(message.tabId);
      if (!graph) {
        throw new Error("Audio graph is not available.");
      }
      configureGraph(graph, message);
    } else if (message.type === "stop") {
      await stopGraph(message.tabId);
    } else {
      throw new Error("Unknown offscreen request.");
    }
    return { ok: true };
  })()
    .then(sendResponse)
    .catch((error) =>
      sendResponse({
        ok: false,
        error:
          error?.name === "NotAllowedError"
            ? "Chrome blocks audio capture on this page."
            : error?.message || "Chrome blocks audio capture on this page."
      })
    );
  return true;
});
