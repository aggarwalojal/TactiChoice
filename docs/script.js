console.log(
  "TactiChoice Dashboard loaded"
);

const SERVICE_UUID =
  "4fafc201-1fb5-459e-8fcc-c5c9c331914b";

const CHARACTERISTIC_UUID =
  "beb5483e-36e1-4688-b7f5-ea07361b26a8";


let device = null;
let characteristic = null;
let editingId = null;


// ===========================
// ELEMENTS
// ===========================

const connectButton =
  document.getElementById(
    "connectButton"
  );

const connectionText =
  document.getElementById(
    "connectionText"
  );

const connectionDot =
  document.getElementById(
    "connectionDot"
  );

const alertForm =
  document.getElementById(
    "alertForm"
  );

const alertLabel =
  document.getElementById(
    "alertLabel"
  );

const alertTime =
  document.getElementById(
    "alertTime"
  );

const buzzDuration =
  document.getElementById(
    "buzzDuration"
  );

const pauseDuration =
  document.getElementById(
    "pauseDuration"
  );

const repeatCount =
  document.getElementById(
    "repeatCount"
  );

const buzzDurationValue =
  document.getElementById(
    "buzzDurationValue"
  );

const pauseDurationValue =
  document.getElementById(
    "pauseDurationValue"
  );

const repeatCountValue =
  document.getElementById(
    "repeatCountValue"
  );

const vibrationPreview =
  document.getElementById(
    "vibrationPreview"
  );

const testCustomButton =
  document.getElementById(
    "testCustomButton"
  );

const saveAlertButton =
  document.getElementById(
    "saveAlertButton"
  );

const cancelEditButton =
  document.getElementById(
    "cancelEditButton"
  );

const alertsList =
  document.getElementById(
    "alertsList"
  );

const emptyState =
  document.getElementById(
    "emptyState"
  );

const alertCount =
  document.getElementById(
    "alertCount"
  );

const syncButton =
  document.getElementById(
    "syncButton"
  );

const deviceMessage =
  document.getElementById(
    "deviceMessage"
  );

const pageStatus =
  document.getElementById(
    "pageStatus"
  );

const pattern1Button =
  document.getElementById(
    "pattern1Button"
  );

const pattern2Button =
  document.getElementById(
    "pattern2Button"
  );


// ===========================
// LOAD SAVED ALERTS
// ===========================

let alerts = [];

try {

  const saved =
    JSON.parse(
      localStorage.getItem(
        "tactichoice-alerts"
      )
    );

  if (Array.isArray(saved)) {
    alerts = saved;
  }

} catch (error) {

  console.error(
    "Could not load alerts:",
    error
  );
}


// ===========================
// BLUETOOTH
// ===========================

connectButton.addEventListener(
  "click",
  async () => {

    try {

      setStatus(
        "Searching for TactiChoice..."
      );


      device =
        await navigator.bluetooth
          .requestDevice({

            acceptAllDevices: true,

            optionalServices: [
              SERVICE_UUID
            ]

          });


      const server =
        await device.gatt.connect();


      const service =
        await server
          .getPrimaryService(
            SERVICE_UUID
          );


      characteristic =
        await service
          .getCharacteristic(
            CHARACTERISTIC_UUID
          );


      device.addEventListener(
        "gattserverdisconnected",
        handleDisconnect
      );


      connectionText.textContent =
        "Connected";

      connectionDot.classList.add(
        "connected"
      );

      connectButton.textContent =
        "Connected to TactiChoice";


      deviceMessage.textContent =
        "Device connected. Alerts are synced.";


      await syncClock();

      await syncAlertsToDevice();


      setStatus(
        "TactiChoice connected and synced."
      );

    }

    catch (error) {

      console.error(
        "Bluetooth error:",
        error
      );

      setStatus(
        "Bluetooth connection failed."
      );
    }
  }
);


function handleDisconnect() {

  characteristic = null;

  connectionText.textContent =
    "Not connected";

  connectionDot.classList.remove(
    "connected"
  );

  connectButton.textContent =
    "Connect TactiChoice";

  deviceMessage.textContent =
    "Reconnect to sync alerts.";

  setStatus(
    "TactiChoice disconnected."
  );
}


// ===========================
// SEND BLE COMMAND
// ===========================

async function sendCommand(command) {

  if (!characteristic) {

    setStatus(
      "Connect TactiChoice first."
    );

    return false;
  }


  const bytes =
    new TextEncoder().encode(
      command
    );


  try {

    await characteristic
      .writeValueWithResponse(
        bytes
      );


    console.log(
      "Sent:",
      command
    );


    await sleep(90);

    return true;

  }

  catch (error) {

    console.error(
      "Command failed:",
      command,
      error
    );

    setStatus(
      "Could not send command."
    );

    return false;
  }
}


function sleep(ms) {

  return new Promise(
    resolve =>
      setTimeout(resolve, ms)
  );
}


// ===========================
// CLOCK
// ===========================

async function syncClock() {

  const epoch =
    Math.floor(
      Date.now() / 1000
    );


  const timezoneOffset =
    -new Date()
      .getTimezoneOffset();


  await sendCommand(
    "T" + epoch
  );


  await sendCommand(
    "Z" + timezoneOffset
  );
}


// ===========================
// SYNC ALL ALERTS
// ===========================

async function syncAlertsToDevice() {

  if (!characteristic) {
    return;
  }


  await syncClock();


  // Clear ESP32 schedule first
  await sendCommand("C");


  const enabledAlerts =
    alerts.filter(
      alert =>
        alert.enabled !== false
    );


  for (
    const alert
    of enabledAlerts
  ) {

    const command =
      makeScheduleCommand(
        alert
      );


    await sendCommand(
      command
    );
  }


  deviceMessage.textContent =
    `${enabledAlerts.length} enabled alert(s) synced.`;
}


function makeScheduleCommand(
  alert
) {

  const parts =
    alert.time.split(":");


  const hour =
    Number(parts[0]);

  const minute =
    Number(parts[1]);


  return (
    "S" +
    hour +
    "," +
    minute +
    "," +
    alert.buzz +
    "," +
    alert.pause +
    "," +
    alert.repeats
  );
}


// ===========================
// SLIDERS
// ===========================

function updateBuilder() {

  buzzDurationValue.textContent =
    buzzDuration.value +
    " ms";


  pauseDurationValue.textContent =
    pauseDuration.value +
    " ms";


  repeatCountValue.textContent =
    repeatCount.value;


  renderVibrationPreview();
}


buzzDuration.addEventListener(
  "input",
  updateBuilder
);

pauseDuration.addEventListener(
  "input",
  updateBuilder
);

repeatCount.addEventListener(
  "input",
  updateBuilder
);


// ===========================
// VISUAL PREVIEW
// ===========================

function renderVibrationPreview() {

  vibrationPreview.innerHTML =
    "";


  const repeats =
    Number(
      repeatCount.value
    );


  const buzz =
    Number(
      buzzDuration.value
    );


  const width =
    Math.max(
      15,
      Math.min(
        75,
        buzz / 15
      )
    );


  for (
    let i = 0;
    i < repeats;
    i++
  ) {

    const buzzBar =
      document.createElement(
        "div"
      );


    buzzBar.className =
      "preview-buzz";


    buzzBar.style.width =
      width + "px";


    vibrationPreview.appendChild(
      buzzBar
    );


    if (
      i < repeats - 1
    ) {

      const pause =
        document.createElement(
          "div"
        );

      pause.className =
        "preview-pause";


      vibrationPreview.appendChild(
        pause
      );
    }
  }
}


// ===========================
// TEST CUSTOM VIBRATION
// ===========================

testCustomButton.addEventListener(
  "click",
  async () => {

    const command =
      "P" +
      buzzDuration.value +
      "," +
      pauseDuration.value +
      "," +
      repeatCount.value;


    const success =
      await sendCommand(
        command
      );


    if (success) {

      setStatus(
        "Testing custom vibration."
      );
    }
  }
);


// ===========================
// QUICK PATTERNS
// ===========================

pattern1Button.addEventListener(
  "click",
  async () => {

    await sendCommand(
      "P200,200,2"
    );

  }
);


pattern2Button.addEventListener(
  "click",
  async () => {

    await sendCommand(
      "P800,0,1"
    );

  }
);


// ===========================
// ADD / EDIT ALERT
// ===========================

alertForm.addEventListener(
  "submit",
  async event => {

    event.preventDefault();


    if (!alertTime.value) {

      setStatus(
        "Choose an alert time."
      );

      return;
    }


    const alertData = {

      id:
        editingId ||
        createId(),

      label:
        alertLabel.value.trim()
        || "Tactile Alert",

      time:
        alertTime.value,

      buzz:
        Number(
          buzzDuration.value
        ),

      pause:
        Number(
          pauseDuration.value
        ),

      repeats:
        Number(
          repeatCount.value
        ),

      enabled: true

    };


    if (editingId) {

      const index =
        alerts.findIndex(
          item =>
            item.id ===
            editingId
        );


      if (index !== -1) {

        alertData.enabled =
          alerts[index]
            .enabled;


        alerts[index] =
          alertData;
      }

    }

    else {

      alerts.push(
        alertData
      );
    }


    saveAlerts();

    resetForm();

    renderAlerts();


    if (characteristic) {

      await syncAlertsToDevice();
    }


    setStatus(
      editingId
        ? "Alert updated."
        : "Alert added."
    );
  }
);


function createId() {

  if (
    crypto &&
    crypto.randomUUID
  ) {

    return crypto.randomUUID();
  }


  return (
    Date.now().toString()
    +
    Math.random()
      .toString(16)
      .slice(2)
  );
}


// ===========================
// CANCEL EDIT
// ===========================

cancelEditButton.addEventListener(
  "click",
  () => {

    resetForm();

    setStatus(
      "Edit cancelled."
    );
  }
);


function resetForm() {

  editingId = null;

  alertForm.reset();


  buzzDuration.value =
    200;

  pauseDuration.value =
    200;

  repeatCount.value =
    2;


  saveAlertButton.textContent =
    "+ Add Alert";


  cancelEditButton.hidden =
    true;


  updateBuilder();
}


// ===========================
// ALERT CARD BUTTONS
// ===========================

alertsList.addEventListener(
  "click",
  async event => {

    const button =
      event.target.closest(
        "[data-action]"
      );


    if (!button) {
      return;
    }


    const id =
      button.dataset.id;


    const alert =
      alerts.find(
        item =>
          item.id === id
      );


    if (!alert) {
      return;
    }


    const action =
      button.dataset.action;


    // TEST
    if (action === "test") {

      await sendCommand(
        "P" +
        alert.buzz +
        "," +
        alert.pause +
        "," +
        alert.repeats
      );

    }


    // EDIT
    if (action === "edit") {

      editingId =
        alert.id;


      alertLabel.value =
        alert.label;


      alertTime.value =
        alert.time;


      buzzDuration.value =
        alert.buzz;


      pauseDuration.value =
        alert.pause;


      repeatCount.value =
        alert.repeats;


      saveAlertButton.textContent =
        "Save Changes";


      cancelEditButton.hidden =
        false;


      updateBuilder();


      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });

    }


    // DELETE
    if (action === "delete") {

      alerts =
        alerts.filter(
          item =>
            item.id !== id
        );


      saveAlerts();

      renderAlerts();


      if (characteristic) {

        await syncAlertsToDevice();
      }


      setStatus(
        "Alert deleted."
      );
    }

  }
);


// ===========================
// ENABLE / DISABLE
// ===========================

alertsList.addEventListener(
  "change",
  async event => {

    if (
      !event.target.matches(
        "[data-toggle]"
      )
    ) {

      return;
    }


    const id =
      event.target.dataset.toggle;


    const alert =
      alerts.find(
        item =>
          item.id === id
      );


    if (!alert) {
      return;
    }


    alert.enabled =
      event.target.checked;


    saveAlerts();

    renderAlerts();


    if (characteristic) {

      await syncAlertsToDevice();
    }
  }
);


// ===========================
// RENDER ALERT LIST
// ===========================

function renderAlerts() {

  alertsList.innerHTML =
    "";


  alertCount.textContent =
    alerts.length;


  emptyState.style.display =
    alerts.length
      ? "none"
      : "block";


  const sorted =
    [...alerts].sort(
      (a, b) =>
        a.time.localeCompare(
          b.time
        )
    );


  for (
    const alert
    of sorted
  ) {

    const card =
      document.createElement(
        "article"
      );


    card.className =
      "alert-card" +
      (
        alert.enabled === false
          ? " disabled"
          : ""
      );


    card.innerHTML = `

      <div class="alert-main">

        <div>

          <p class="alert-time">
            ${formatTime(alert.time)}
          </p>

          <p class="alert-name">
            ${escapeHtml(alert.label)}
          </p>

          <div class="alert-details">

            <span class="chip">
              ${alert.buzz} ms buzz
            </span>

            <span class="chip">
              ${alert.pause} ms pause
            </span>

            <span class="chip">
              ${alert.repeats} buzz${alert.repeats === 1 ? "" : "es"}
            </span>

          </div>

        </div>


        <label class="toggle">

          <input
            type="checkbox"
            data-toggle="${alert.id}"
            ${alert.enabled !== false ? "checked" : ""}
            aria-label="Enable ${escapeHtml(alert.label)}"
          >

          <span class="toggle-slider"></span>

        </label>

      </div>


      <div class="alert-actions">

        <button
          class="alert-action"
          data-action="test"
          data-id="${alert.id}"
        >
          Test
        </button>

        <button
          class="alert-action"
          data-action="edit"
          data-id="${alert.id}"
        >
          Edit
        </button>

        <button
          class="alert-action delete"
          data-action="delete"
          data-id="${alert.id}"
        >
          Delete
        </button>

      </div>
    `;


    alertsList.appendChild(
      card
    );
  }
}


// ===========================
// SAVE LOCAL DATA
// ===========================

function saveAlerts() {

  localStorage.setItem(
    "tactichoice-alerts",
    JSON.stringify(alerts)
  );
}


// ===========================
// MANUAL SYNC
// ===========================

syncButton.addEventListener(
  "click",
  async () => {

    if (!characteristic) {

      setStatus(
        "Connect TactiChoice first."
      );

      return;
    }


    await syncAlertsToDevice();


    setStatus(
      "Alerts synced."
    );
  }
);


// ===========================
// HELPERS
// ===========================

function formatTime(time) {

  const [hour, minute] =
    time
      .split(":")
      .map(Number);


  return new Date(
    2000,
    0,
    1,
    hour,
    minute
  )
  .toLocaleTimeString(
    [],
    {
      hour: "numeric",
      minute: "2-digit"
    }
  );
}


function escapeHtml(value) {

  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


function setStatus(message) {

  pageStatus.textContent =
    message;
}


// ===========================
// INITIAL RENDER
// ===========================

updateBuilder();
renderAlerts();