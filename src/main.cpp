#include <Arduino.h>
#include <NimBLEDevice.h>

const int motorPin = 25;
const int button1Pin = 26;
const int button2Pin = 27;

#define SERVICE_UUID "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHARACTERISTIC_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8"

volatile char bluetoothCommand = '\0';

void playPattern1() {
  digitalWrite(motorPin, HIGH);
  delay(200);

  digitalWrite(motorPin, LOW);
  delay(200);

  digitalWrite(motorPin, HIGH);
  delay(200);

  digitalWrite(motorPin, LOW);
}

void playPattern2() {
  digitalWrite(motorPin, HIGH);
  delay(800);

  digitalWrite(motorPin, LOW);
}

class CommandCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(
    NimBLECharacteristic* pCharacteristic,
    NimBLEConnInfo& connInfo
  ) override {

    std::string value = pCharacteristic->getValue();

    if (!value.empty()) {
      char command = value[0];

      if (command == 'A' || command == 'B') {
        bluetoothCommand = command;
      }
    }
  }
};

CommandCallbacks commandCallbacks;

void setup() {
  Serial.begin(115200);

  pinMode(motorPin, OUTPUT);
  pinMode(button1Pin, INPUT_PULLUP);
  pinMode(button2Pin, INPUT_PULLUP);

  digitalWrite(motorPin, LOW);

  Serial.println("Starting TactiChoice...");

  // Start Bluetooth
  NimBLEDevice::init("TactiChoice");

  // Create BLE server
  NimBLEServer* server = NimBLEDevice::createServer();

  // Create BLE service
  NimBLEService* service = server->createService(SERVICE_UUID);

  // Create characteristic that website can write to
  NimBLECharacteristic* characteristic =
    service->createCharacteristic(
      CHARACTERISTIC_UUID,
      NIMBLE_PROPERTY::WRITE |
      NIMBLE_PROPERTY::WRITE_NR
    );

  characteristic->setCallbacks(&commandCallbacks);

  // Start service
  service->start();

  // Start advertising
  NimBLEAdvertising* advertising =
    NimBLEDevice::getAdvertising();

  advertising->setName("TactiChoice");
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->start();

  Serial.println("TactiChoice Ready");
  Serial.println("Bluetooth advertising...");
}

void loop() {

  // Physical Button 1
  if (digitalRead(button1Pin) == LOW) {

    Serial.println("Physical Button: Pattern 1");

    playPattern1();

    while (digitalRead(button1Pin) == LOW) {
      delay(10);
    }
  }

  // Physical Button 2
  if (digitalRead(button2Pin) == LOW) {

    Serial.println("Physical Button: Pattern 2");

    playPattern2();

    while (digitalRead(button2Pin) == LOW) {
      delay(10);
    }
  }

  // Bluetooth command A
  if (bluetoothCommand == 'A') {

    bluetoothCommand = '\0';

    Serial.println("Bluetooth: Pattern 1");

    playPattern1();
  }

  // Bluetooth command B
  if (bluetoothCommand == 'B') {

    bluetoothCommand = '\0';

    Serial.println("Bluetooth: Pattern 2");

    playPattern2();
  }

  delay(10);
}