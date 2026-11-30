console.log("TactiChoice dashboard v4 loaded");

const SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
const STORAGE_KEY = "tactichoice-alerts";
const MAX_SEGMENTS = 8;
const DURATION_CODES = "123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcde";

let device = null;
let characteristic = null;
let editingId = null;
let selectedSegmentIndex = 0;
let builderPattern = [
  { type: "buzz", duration: 200 },
  { type: "pause", duration: 200 },
  { type: "buzz", duration: 200 }
];

const $ = id => document.getElementById(id);
const connectButton = $("connectButton");
const connectionDot = $("connectionDot");
const connectionText = $("connectionText");
const deviceSummary = $("deviceSummary");
const savedCount = $("savedCount");
const upcomingCount = $("upcomingCount");
const alertForm = $("alertForm");
const alertLabel = $("alertLabel");
const alertTime = $("alertTime");
const patternBuilder = $("patternBuilder");
const addShortButton = $("addShortButton");
const addLongButton = $("addLongButton");
const addPauseButton = $("addPauseButton");
const selectedSegmentPanel = $("selectedSegmentPanel");
const selectedSegmentLabel = $("selectedSegmentLabel");
const segmentDuration = $("segmentDuration");
const segmentDurationValue = $("segmentDurationValue");
const removeSelectedSegment = $("removeSelectedSegment");
const totalDuration = $("totalDuration");
const testCustomButton = $("testCustomButton");
const saveAlertButton = $("saveAlertButton");
const cancelEditButton = $("cancelEditButton");
const syncButton = $("syncButton");
const deviceMessage = $("deviceMessage");
const emptyState = $("emptyState");
const alertsList = $("alertsList");
const pattern1Button = $("pattern1Button");
const pattern2Button = $("pattern2Button");
const pageStatus = $("pageStatus");

function clampDuration(value) {
  const rounded = Math.round(Number(value) / 50) * 50;
  return Math.min(2000, Math.max(50, rounded || 50));
}

function makeLegacyPattern(alert) {
  const buzz = clampDuration(alert.buzz ?? 200);
  const pause = clampDuration(alert.pause ?? 200);
  const repeats = Math.min(4, Math.max(1, Number(alert.repeats) || 1));
  const pattern = [];
  for (let i = 0; i < repeats; i++) {
    pattern.push({ type: "buzz", duration: buzz });
    if (i < repeats - 1) pattern.push({ type: "pause", duration: pause });
  }
  return pattern.slice(0, MAX_SEGMENTS);
}

function normalizePattern(pattern) {
  if (!Array.isArray(pattern)) return [];
  return pattern.slice(0, MAX_SEGMENTS).map(segment => ({
    type: segment.type === "pause" ? "pause" : "buzz",
    duration: clampDuration(segment.duration)
  }));
}

function createId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function loadAlerts() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.map(alert => ({
      id: alert.id || createId(),
      label: String(alert.label || "Tactile reminder"),
      time: typeof alert.time === "string" ? alert.time : "08:00",
      enabled: alert.enabled !== false,
      pattern: Array.isArray(alert.pattern)
        ? normalizePattern(alert.pattern)
        : makeLegacyPattern(alert)
    }));
  } catch (error) {
    console.error("Could not load reminders:", error);
    return [];
  }
}

let alerts = loadAlerts();

function saveAlerts() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
}

function setStatus(message) {
  pageStatus.textContent = message;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function setConnectionState(connected) {
  connectionDot.classList.toggle("connected", connected);
  connectionDot.classList.toggle("disconnected", !connected);
  connectionText.textContent = connected ? "Device connected" : "Device disconnected";
  deviceSummary.textContent = connected ? "Online" : "Offline";
  connectButton.textContent = connected ? "Connected" : "Connect Device";
  deviceMessage.textContent = connected
    ? "TactiChoice is connected. Saved reminders can be synced to the device."
    : "Connect your TactiChoice device to sync reminders.";
}

connectButton.addEventListener("click", async () => {
  try {
    setStatus("Searching for TactiChoice...");
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [SERVICE_UUID]
    });
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);
    characteristic = await service.getCharacteristic(CHARACTERISTIC_UUID);
    device.addEventListener("gattserverdisconnected", handleDisconnect);
    setConnectionState(true);
    await syncAlertsToDevice();
    setStatus("Connected. Reminders synced to TactiChoice.");
  } catch (error) {
    console.error("Bluetooth connection error:", error);
    setConnectionState(false);
    setStatus("Bluetooth connection was not completed.");
  }
});

function handleDisconnect() {
  characteristic = null;
  setConnectionState(false);
  setStatus("TactiChoice disconnected.");
}

async function sendCommand(command) {
  if (!characteristic) {
    setStatus("Connect TactiChoice first.");
    return false;
  }

  try {
    const bytes = new TextEncoder().encode(command);
    if (typeof characteristic.writeValueWithResponse === "function") {
      await characteristic.writeValueWithResponse(bytes);
    } else {
      await characteristic.writeValue(bytes);
    }
    console.log("Sent:", command);
    await sleep(90);
    return true;
  } catch (error) {
    console.error("BLE command failed:", command, error);
    setStatus("Could not send that command to the device.");
    return false;
  }
}

function durationCode(duration) {
  const ticks = Math.min(40, Math.max(1, Math.round(clampDuration(duration) / 50)));
  return DURATION_CODES[ticks - 1];
}

function encodePattern(pattern) {
  return normalizePattern(pattern)
    .map(segment => (segment.type === "pause" ? "P" : "B") + durationCode(segment.duration))
    .join("");
}

function encodeMinuteOfDay(minutes) {
  return Math.max(0, Math.min(1439, minutes))
    .toString(36)
    .toUpperCase()
    .padStart(3, "0");
}

async function syncClock() {
  const epoch = Math.floor(Date.now() / 1000);
  const timezoneOffset = -new Date().getTimezoneOffset();
  if (!await sendCommand("T" + epoch)) return false;
  return await sendCommand("Z" + timezoneOffset);
}

async function syncAlertsToDevice() {
  if (!characteristic) return false;
  if (!await syncClock()) return false;
  if (!await sendCommand("C")) return false;

  const enabledAlerts = alerts.filter(alert => alert.enabled && alert.pattern.length);
  for (const alert of enabledAlerts) {
    const command = "S" + encodeMinuteOfDay(timeToMinutes(alert.time)) + encodePattern(alert.pattern);
    if (!await sendCommand(command)) return false;
  }

  deviceMessage.textContent = `${enabledAlerts.length} enabled reminder${enabledAlerts.length === 1 ? "" : "s"} synced to TactiChoice.`;
  return true;
}

function addSegment(type, duration) {
  if (builderPattern.length >= MAX_SEGMENTS) {
    setStatus(`A vibration pattern can contain up to ${MAX_SEGMENTS} segments.`);
    return;
  }
  builderPattern.push({ type, duration: clampDuration(duration) });
  selectedSegmentIndex = builderPattern.length - 1;
  renderBuilder();
}

addShortButton.addEventListener("click", () => addSegment("buzz", 200));
addLongButton.addEventListener("click", () => addSegment("buzz", 800));
addPauseButton.addEventListener("click", () => addSegment("pause", 250));

function getSegmentName(segment) {
  if (segment.type === "pause") return "Pause";
  if (segment.duration <= 350) return "Short";
  if (segment.duration >= 650) return "Long";
  return "Buzz";
}

function renderBuilder() {
  patternBuilder.innerHTML = "";

  if (!builderPattern.length) {
    selectedSegmentIndex = -1;
    const empty = document.createElement("div");
    empty.className = "pattern-empty";
    empty.textContent = "Add a short buzz, long buzz, or pause to begin.";
    patternBuilder.appendChild(empty);
    selectedSegmentPanel.hidden = true;
    totalDuration.textContent = "0.00 s";
    return;
  }

  if (selectedSegmentIndex < 0 || selectedSegmentIndex >= builderPattern.length) {
    selectedSegmentIndex = 0;
  }

  builderPattern.forEach((segment, index) => {
    const wrapper = document.createElement("div");
    const name = getSegmentName(segment);
    wrapper.className = "pattern-segment " +
      (segment.type === "pause" ? "pause" : name === "Long" ? "long" : "buzz") +
      (index === selectedSegmentIndex ? " selected" : "");
    wrapper.style.width = `${Math.max(58, Math.min(132, 50 + segment.duration / 12))}px`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "segment-select";
    button.dataset.segmentIndex = String(index);
    button.setAttribute("aria-label", `${name} segment, ${segment.duration} milliseconds. Select to edit.`);

    const title = document.createElement("strong");
    title.textContent = name;
    const duration = document.createElement("small");
    duration.textContent = `${segment.duration} ms`;
    button.append(title, duration);
    wrapper.appendChild(button);
    patternBuilder.appendChild(wrapper);
  });

  const selected = builderPattern[selectedSegmentIndex];
  selectedSegmentPanel.hidden = false;
  selectedSegmentLabel.textContent = `${getSegmentName(selected)} ${selected.type === "pause" ? "" : "vibration"}`.trim();
  segmentDuration.value = String(selected.duration);
  segmentDurationValue.textContent = `${selected.duration} ms`;
  const total = builderPattern.reduce((sum, segment) => sum + segment.duration, 0);
  totalDuration.textContent = `${(total / 1000).toFixed(2)} s`;
}

patternBuilder.addEventListener("click", event => {
  const button = event.target.closest("[data-segment-index]");
  if (!button) return;
  selectedSegmentIndex = Number(button.dataset.segmentIndex);
  renderBuilder();
});

segmentDuration.addEventListener("input", () => {
  if (selectedSegmentIndex < 0 || selectedSegmentIndex >= builderPattern.length) return;
  builderPattern[selectedSegmentIndex].duration = clampDuration(segmentDuration.value);
  renderBuilder();
});

removeSelectedSegment.addEventListener("click", () => {
  if (selectedSegmentIndex < 0 || selectedSegmentIndex >= builderPattern.length) return;
  builderPattern.splice(selectedSegmentIndex, 1);
  selectedSegmentIndex = Math.min(selectedSegmentIndex, builderPattern.length - 1);
  renderBuilder();
});

testCustomButton.addEventListener("click", async () => {
  if (!builderPattern.length) {
    setStatus("Add at least one vibration segment first.");
    return;
  }
  const success = await sendCommand("P" + encodePattern(builderPattern));
  if (success) setStatus("Testing your custom vibration.");
});

pattern1Button.addEventListener("click", async () => {
  await sendCommand("PB4P4B4");
});

pattern2Button.addEventListener("click", async () => {
  await sendCommand("PBG");
});

alertForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!alertTime.value) {
    setStatus("Choose a reminder time.");
    return;
  }
  if (!builderPattern.length) {
    setStatus("Build a vibration pattern before saving.");
    return;
  }

  const wasEditing = editingId !== null;
  const reminder = {
    id: editingId || createId(),
    label: alertLabel.value.trim() || "Tactile reminder",
    time: alertTime.value,
    enabled: true,
    pattern: builderPattern.map(segment => ({ ...segment }))
  };

  if (wasEditing) {
    const index = alerts.findIndex(alert => alert.id === editingId);
    if (index !== -1) {
      reminder.enabled = alerts[index].enabled;
      alerts[index] = reminder;
    }
  } else {
    alerts.push(reminder);
  }

  saveAlerts();
  resetForm();
  renderAlerts();
  if (characteristic) await syncAlertsToDevice();
  setStatus(wasEditing ? "Reminder updated." : "Reminder saved.");
});

cancelEditButton.addEventListener("click", () => {
  resetForm();
  setStatus("Edit cancelled.");
});

function resetForm() {
  editingId = null;
  alertLabel.value = "";
  alertTime.value = "";
  builderPattern = [
    { type: "buzz", duration: 200 },
    { type: "pause", duration: 200 },
    { type: "buzz", duration: 200 }
  ];
  selectedSegmentIndex = 0;
  saveAlertButton.textContent = "Save Reminder";
  cancelEditButton.hidden = true;
  renderBuilder();
}

alertsList.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const alert = alerts.find(item => item.id === button.dataset.id);
  if (!alert) return;

  if (button.dataset.action === "test") {
    const success = await sendCommand("P" + encodePattern(alert.pattern));
    if (success) setStatus(`Testing “${alert.label}”.`);
    return;
  }

  if (button.dataset.action === "edit") {
    editingId = alert.id;
    alertLabel.value = alert.label;
    alertTime.value = alert.time;
    builderPattern = alert.pattern.map(segment => ({ ...segment }));
    selectedSegmentIndex = builderPattern.length ? 0 : -1;
    saveAlertButton.textContent = "Save Changes";
    cancelEditButton.hidden = false;
    renderBuilder();
    document.querySelector(".create-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    setStatus(`Editing “${alert.label}”.`);
    return;
  }

  if (button.dataset.action === "delete") {
    alerts = alerts.filter(item => item.id !== alert.id);
    saveAlerts();
    renderAlerts();
    if (characteristic) await syncAlertsToDevice();
    setStatus("Reminder deleted.");
  }
});

alertsList.addEventListener("change", async event => {
  if (!event.target.matches("[data-toggle-id]")) return;
  const alert = alerts.find(item => item.id === event.target.dataset.toggleId);
  if (!alert) return;
  alert.enabled = event.target.checked;
  saveAlerts();
  renderAlerts();
  if (characteristic) await syncAlertsToDevice();
});

syncButton.addEventListener("click", async () => {
  if (!characteristic) {
    setStatus("Connect TactiChoice first.");
    return;
  }
  const success = await syncAlertsToDevice();
  if (success) setStatus("Saved reminders synced to the device.");
});

function renderAlerts() {
  alertsList.innerHTML = "";
  savedCount.textContent = String(alerts.length);
  emptyState.hidden = alerts.length > 0;

  [...alerts]
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach(alert => {
      const card = document.createElement("article");
      card.className = "reminder-card" + (alert.enabled ? "" : " disabled");

      const top = document.createElement("div");
      top.className = "reminder-top";
      const info = document.createElement("div");
      const time = document.createElement("p");
      time.className = "reminder-time";
      time.textContent = formatTime(alert.time);
      const name = document.createElement("p");
      name.className = "reminder-name";
      name.textContent = alert.label;
      const meta = document.createElement("div");
      meta.className = "reminder-meta";
      const total = alert.pattern.reduce((sum, segment) => sum + segment.duration, 0);
      meta.textContent = `${alert.pattern.length} segment${alert.pattern.length === 1 ? "" : "s"} · ${(total / 1000).toFixed(2)} s`;
      info.append(time, name, meta);

      const toggleLabel = document.createElement("label");
      toggleLabel.className = "toggle";
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = alert.enabled;
      toggle.dataset.toggleId = alert.id;
      toggle.setAttribute("aria-label", `${alert.enabled ? "Disable" : "Enable"} ${alert.label}`);
      const toggleTrack = document.createElement("span");
      toggleTrack.className = "toggle-track";
      toggleLabel.append(toggle, toggleTrack);
      top.append(info, toggleLabel);

      const preview = document.createElement("div");
      preview.className = "mini-pattern-preview";
      alert.pattern.forEach(segment => {
        const piece = document.createElement("span");
        const name = getSegmentName(segment);
        piece.className = "mini-segment " + (segment.type === "pause" ? "pause" : name === "Long" ? "long" : "buzz");
        piece.style.width = `${Math.max(7, Math.min(52, segment.duration / 22))}px`;
        piece.title = `${name}: ${segment.duration} ms`;
        preview.appendChild(piece);
      });

      const actions = document.createElement("div");
      actions.className = "reminder-actions";
      [["test", "Test"], ["edit", "Edit"], ["delete", "Delete"]].forEach(([action, label]) => {
        const actionButton = document.createElement("button");
        actionButton.type = "button";
        actionButton.className = "reminder-action" + (action === "delete" ? " danger" : "");
        actionButton.dataset.action = action;
        actionButton.dataset.id = alert.id;
        actionButton.textContent = label;
        actions.appendChild(actionButton);
      });

      card.append(top, preview, actions);
      alertsList.appendChild(card);
    });

  updateUpcomingSummary();
}

function updateUpcomingSummary() {
  const enabled = alerts.filter(alert => alert.enabled);
  if (!enabled.length) {
    upcomingCount.textContent = "None";
    return;
  }
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  let next = null;
  let smallestDelta = Infinity;
  enabled.forEach(alert => {
    const minutes = timeToMinutes(alert.time);
    let delta = minutes - currentMinutes;
    if (delta < 0) delta += 1440;
    if (delta < smallestDelta) {
      smallestDelta = delta;
      next = alert;
    }
  });
  upcomingCount.textContent = next ? formatTime(next.time) : "None";
}

function timeToMinutes(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function formatTime(time) {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

setConnectionState(false);
saveAlerts();
renderBuilder();
renderAlerts();
