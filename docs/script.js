console.log("TactiChoice Bluetooth + Scheduling loaded");

const SERVICE_UUID =
  "4fafc201-1fb5-459e-8fcc-c5c9c331914b";

const CHARACTERISTIC_UUID =
  "beb5483e-36e1-4688-b7f5-ea07361b26a8";

let device = null;
let characteristic = null;


// -------------------------
// GET WEBSITE ELEMENTS
// -------------------------

const connectButton =
  document.getElementById("connectButton");

const pattern1Button =
  document.getElementById("pattern1Button");

const pattern2Button =
  document.getElementById("pattern2Button");

const pattern1Label =
  document.getElementById("pattern1Label");

const pattern2Label =
  document.getElementById("pattern2Label");

const alertTime =
  document.getElementById("alertTime");

const schedulePattern =
  document.getElementById("schedulePattern");

const setScheduleButton =
  document.getElementById("setScheduleButton");

const clearScheduleButton =
  document.getElementById("clearScheduleButton");

const scheduleStatus =
  document.getElementById("scheduleStatus");


// -------------------------
// CONNECT TO ESP32
// -------------------------

connectButton.addEventListener("click", async () => {

  try {

    console.log("Searching for TactiChoice...");

    device =
      await navigator.bluetooth.requestDevice({
        filters: [
          {
            name: "TactiChoice"
          }
        ],

        optionalServices: [
          SERVICE_UUID
        ]
      });


    console.log(
      "Selected:",
      device.name
    );


    const server =
      await device.gatt.connect();


    console.log("Connected to ESP32");


    const service =
      await server.getPrimaryService(
        SERVICE_UUID
      );


    characteristic =
      await service.getCharacteristic(
        CHARACTERISTIC_UUID
      );


    console.log(
      "TactiChoice characteristic found"
    );


    connectButton.textContent =
      "Connected to TactiChoice";


    device.addEventListener(
      "gattserverdisconnected",
      handleDisconnect
    );

  }

  catch (error) {

    console.error(
      "Bluetooth connection error:",
      error
    );

    alert(
      "Could not connect to TactiChoice."
    );
  }

});


// -------------------------
// DISCONNECT HANDLER
// -------------------------

function handleDisconnect() {

  characteristic = null;

  connectButton.textContent =
    "Connect TactiChoice";

  console.log(
    "TactiChoice disconnected"
  );
}


// -------------------------
// SEND COMMAND
// -------------------------

async function sendCommand(command) {

  if (!characteristic) {

    alert(
      "Connect to TactiChoice first."
    );

    return false;
  }


  try {

    const data =
      new TextEncoder().encode(command);


    await characteristic
      .writeValueWithResponse(data);


    console.log(
      "Sent:",
      command
    );


    return true;

  }

  catch (error) {

    console.error(
      "Failed to send command:",
      error
    );


    alert(
      "Could not send command to TactiChoice."
    );


    return false;
  }
}


// -------------------------
// MANUAL PATTERN 1
// -------------------------

pattern1Button.addEventListener(
  "click",
  async () => {

    await sendCommand("A");

  }
);


// -------------------------
// MANUAL PATTERN 2
// -------------------------

pattern2Button.addEventListener(
  "click",
  async () => {

    await sendCommand("B");

  }
);


// -------------------------
// SET DAILY ALERT
// -------------------------

setScheduleButton.addEventListener(
  "click",
  async () => {

    if (!characteristic) {

      alert(
        "Connect to TactiChoice first."
      );

      return;
    }


    if (!alertTime.value) {

      alert(
        "Choose an alert time first."
      );

      return;
    }


    const [hour, minute] =
      alertTime.value.split(":");


    const pattern =
      schedulePattern.value;


    // Current Unix time in seconds
    const currentEpoch =
      Math.floor(
        Date.now() / 1000
      );


    // Local timezone offset in minutes
    //
    // Eastern Standard Time:
    // -300
    //
    // Eastern Daylight Time:
    // -240
    const timezoneOffset =
      -new Date()
        .getTimezoneOffset();


    // -------------------------
    // SYNC ESP32 CLOCK
    // -------------------------

    const timeCommand =
      "T" + currentEpoch;


    const timeSent =
      await sendCommand(
        timeCommand
      );


    if (!timeSent) {
      return;
    }


    // Small delay so ESP32 can
    // process first BLE message
    await new Promise(
      resolve =>
        setTimeout(
          resolve,
          200
        )
    );


    // -------------------------
    // SEND SCHEDULE
    //
    // Example:
    // S0830A-300
    //
    // S = schedule
    // 08 = hour
    // 30 = minute
    // A = vibration pattern
    // -300 = timezone offset
    // -------------------------

    const scheduleCommand =
      "S" +
      hour.padStart(2, "0") +
      minute.padStart(2, "0") +
      pattern +
      timezoneOffset;


    const scheduleSent =
      await sendCommand(
        scheduleCommand
      );


    if (!scheduleSent) {
      return;
    }


    // -------------------------
    // DISPLAY FRIENDLY TIME
    // -------------------------

    const displayTime =
      new Date(
        2000,
        0,
        1,
        Number(hour),
        Number(minute)
      )
      .toLocaleTimeString(
        [],
        {
          hour: "numeric",
          minute: "2-digit"
        }
      );


    const selectedLabel =
      pattern === "A"
        ? (
            pattern1Label.value.trim()
            || "Pattern 1"
          )
        : (
            pattern2Label.value.trim()
            || "Pattern 2"
          );


    scheduleStatus.textContent =
      `Daily alert set for ${displayTime} — ${selectedLabel}.`;


    console.log(
      "Schedule successfully set:",
      scheduleCommand
    );

  }
);


// -------------------------
// CLEAR DAILY ALERT
// -------------------------

clearScheduleButton.addEventListener(
  "click",
  async () => {

    const success =
      await sendCommand("X");


    if (success) {

      scheduleStatus.textContent =
        "No alert scheduled.";

      console.log(
        "Schedule cleared"
      );
    }

  }
);