console.log("NEW BLUETOOTH SCRIPT LOADED");

const SERVICE_UUID =
  "4fafc201-1fb5-459e-8fcc-c5c9c331914b";

const CHARACTERISTIC_UUID =
  "beb5483e-36e1-4688-b7f5-ea07361b26a8";

let device;
let characteristic;

const connectButton =
  document.getElementById("connectButton");

const pattern1Button =
  document.getElementById("pattern1Button");

const pattern2Button =
  document.getElementById("pattern2Button");


connectButton.addEventListener("click", async () => {
  console.log("1. Connect button clicked");

  try {
    console.log(
      "Bluetooth available:",
      await navigator.bluetooth.getAvailability()
    );

    console.log("2. Opening Bluetooth chooser");

    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [SERVICE_UUID]
    });

    console.log(
      "3. Device selected:",
      device.name
    );

    console.log("4. Connecting to ESP32");

    const server = await device.gatt.connect();

    console.log("5. Connected");

    const service =
      await server.getPrimaryService(SERVICE_UUID);

    console.log("6. Found service");

    characteristic =
      await service.getCharacteristic(
        CHARACTERISTIC_UUID
      );

    console.log("7. Found characteristic");

    connectButton.textContent =
      "Connected to " + (device.name || "TactiChoice");

  } catch (error) {
    console.error("Bluetooth error:", error);

    alert(
      error.name + ": " + error.message
    );
  }
});


async function sendCommand(command) {
  if (!characteristic) {
    alert("Connect to TactiChoice first.");
    return;
  }

  console.log("Sending:", command);

  const data =
    new TextEncoder().encode(command);

  await characteristic.writeValueWithResponse(data);

  console.log("Sent:", command);
}


pattern1Button.addEventListener("click", async () => {
  await sendCommand("A");
});


pattern2Button.addEventListener("click", async () => {
  await sendCommand("B");
});