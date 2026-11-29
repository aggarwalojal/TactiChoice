#include <Arduino.h>
#include <NimBLEDevice.h>
#include <sys/time.h>
#include <time.h>

const int motorPin = 25;
const int button1Pin = 26;
const int button2Pin = 27;

#define SERVICE_UUID "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHARACTERISTIC_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8"


// -------------------------
// BLUETOOTH COMMAND
// -------------------------

volatile char bluetoothCommand = '\0';


// -------------------------
// CLOCK / SCHEDULE
// -------------------------

bool clockSynced = false;
bool scheduleEnabled = false;

int scheduleHour = 0;
int scheduleMinute = 0;

char schedulePattern = 'A';

// Example:
// Eastern Standard Time = -300
// Eastern Daylight Time = -240
int timezoneOffsetMinutes = 0;

// Prevents the alert from buzzing
// repeatedly during the same minute
int lastTriggeredDay = -1;


// =========================
// PATTERN 1
// Short - Short
// =========================

void playPattern1() {

  digitalWrite(motorPin, HIGH);
  delay(200);

  digitalWrite(motorPin, LOW);
  delay(200);

  digitalWrite(motorPin, HIGH);
  delay(200);

  digitalWrite(motorPin, LOW);
}


// =========================
// PATTERN 2
// Long
// =========================

void playPattern2() {

  digitalWrite(motorPin, HIGH);
  delay(800);

  digitalWrite(motorPin, LOW);
}


// =========================
// PLAY SELECTED PATTERN
// =========================

void playPattern(char pattern) {

  if (pattern == 'A') {
    playPattern1();
  }

  else if (pattern == 'B') {
    playPattern2();
  }
}


// =========================
// BLUETOOTH CALLBACK
// =========================

class CommandCallbacks :
  public NimBLECharacteristicCallbacks {

  void onWrite(
    NimBLECharacteristic* pCharacteristic,
    NimBLEConnInfo& connInfo
  ) override {

    std::string value =
      pCharacteristic->getValue();


    if (value.empty()) {
      return;
    }


    Serial.print("Received: ");
    Serial.println(value.c_str());


    // ---------------------
    // MANUAL PATTERN 1
    // ---------------------

    if (value == "A") {

      bluetoothCommand = 'A';

      return;
    }


    // ---------------------
    // MANUAL PATTERN 2
    // ---------------------

    if (value == "B") {

      bluetoothCommand = 'B';

      return;
    }


    // ---------------------
    // CLOCK SYNC
    //
    // Website sends:
    //
    // T1795993200
    //
    // T = time
    // number = Unix time
    // ---------------------

    if (value[0] == 'T') {

      long epoch =
        atol(
          value.substr(1).c_str()
        );


      if (epoch > 1000000000) {

        struct timeval tv;

        tv.tv_sec = epoch;
        tv.tv_usec = 0;

        settimeofday(
          &tv,
          nullptr
        );


        clockSynced = true;


        Serial.println(
          "Clock synchronized!"
        );

        Serial.print(
          "Epoch time: "
        );

        Serial.println(epoch);
      }

      return;
    }


    // ---------------------
    // SET SCHEDULE
    //
    // Example:
    //
    // S1830A-300
    //
    // S     = schedule
    // 18    = hour
    // 30    = minute
    // A     = Pattern 1
    // -300  = timezone offset
    // ---------------------

    if (
      value[0] == 'S' &&
      value.length() >= 7
    ) {

      int hour =
        atoi(
          value.substr(
            1,
            2
          ).c_str()
        );


      int minute =
        atoi(
          value.substr(
            3,
            2
          ).c_str()
        );


      char pattern =
        value[5];


      int offset =
        atoi(
          value.substr(
            6
          ).c_str()
        );


      // Validate values
      if (
        hour >= 0 &&
        hour <= 23 &&
        minute >= 0 &&
        minute <= 59 &&
        (
          pattern == 'A' ||
          pattern == 'B'
        )
      ) {

        scheduleHour =
          hour;

        scheduleMinute =
          minute;

        schedulePattern =
          pattern;

        timezoneOffsetMinutes =
          offset;

        scheduleEnabled =
          true;

        lastTriggeredDay =
          -1;


        Serial.println(
          "Daily schedule saved!"
        );


        Serial.print(
          "Time: "
        );

        if (scheduleHour < 10) {
          Serial.print("0");
        }

        Serial.print(
          scheduleHour
        );

        Serial.print(":");

        if (scheduleMinute < 10) {
          Serial.print("0");
        }

        Serial.println(
          scheduleMinute
        );


        Serial.print(
          "Pattern: "
        );

        Serial.println(
          schedulePattern
        );


        Serial.print(
          "Timezone offset: "
        );

        Serial.println(
          timezoneOffsetMinutes
        );
      }


      return;
    }


    // ---------------------
    // CLEAR SCHEDULE
    // ---------------------

    if (value == "X") {

      scheduleEnabled =
        false;

      Serial.println(
        "Daily alert cleared."
      );

      return;
    }
  }
};


CommandCallbacks commandCallbacks;


// =========================
// CHECK CURRENT TIME
// =========================

void checkScheduledAlert() {

  if (!clockSynced) {
    return;
  }


  if (!scheduleEnabled) {
    return;
  }


  // Get current Unix time
  time_t now =
    time(nullptr);


  // Convert UTC to user's
  // local time
  time_t localNow =
    now +
    (
      timezoneOffsetMinutes
      * 60
    );


  struct tm currentTime;


  gmtime_r(
    &localNow,
    &currentTime
  );


  // Unique number representing today
  int dayKey =
    (
      (
        currentTime.tm_year
        + 1900
      )
      * 1000
    )
    +
    currentTime.tm_yday;


  // Is it the scheduled time?
  if (
    currentTime.tm_hour
      == scheduleHour
    &&
    currentTime.tm_min
      == scheduleMinute
    &&
    lastTriggeredDay
      != dayKey
  ) {

    // Mark today as already triggered
    lastTriggeredDay =
      dayKey;


    Serial.println(
      "SCHEDULED ALERT!"
    );


    Serial.print(
      "Playing Pattern "
    );

    Serial.println(
      schedulePattern
    );


    playPattern(
      schedulePattern
    );
  }
}


// =========================
// SETUP
// =========================

void setup() {

  Serial.begin(115200);


  pinMode(
    motorPin,
    OUTPUT
  );


  pinMode(
    button1Pin,
    INPUT_PULLUP
  );


  pinMode(
    button2Pin,
    INPUT_PULLUP
  );


  digitalWrite(
    motorPin,
    LOW
  );


  Serial.println(
    "Starting TactiChoice..."
  );


  // -------------------------
  // START BLUETOOTH
  // -------------------------

  NimBLEDevice::init(
    "TactiChoice"
  );


  NimBLEServer* server =
    NimBLEDevice::createServer();


  NimBLEService* service =
    server->createService(
      SERVICE_UUID
    );


  NimBLECharacteristic*
    characteristic =
      service->createCharacteristic(
        CHARACTERISTIC_UUID,

        NIMBLE_PROPERTY::WRITE |
        NIMBLE_PROPERTY::WRITE_NR
      );


  characteristic->setCallbacks(
    &commandCallbacks
  );


  service->start();


  NimBLEAdvertising*
    advertising =
      NimBLEDevice::getAdvertising();


  advertising->setName(
    "TactiChoice"
  );


  advertising->addServiceUUID(
    SERVICE_UUID
  );


  advertising->start();


  Serial.println(
    "TactiChoice Ready"
  );

  Serial.println(
    "Bluetooth advertising..."
  );
}


// =========================
// MAIN LOOP
// =========================

void loop() {


  // -------------------------
  // PHYSICAL BUTTON 1
  // -------------------------

  if (
    digitalRead(button1Pin)
      == LOW
  ) {

    Serial.println(
      "Physical Button: Pattern 1"
    );


    playPattern1();


    while (
      digitalRead(button1Pin)
        == LOW
    ) {

      delay(10);
    }
  }


  // -------------------------
  // PHYSICAL BUTTON 2
  // -------------------------

  if (
    digitalRead(button2Pin)
      == LOW
  ) {

    Serial.println(
      "Physical Button: Pattern 2"
    );


    playPattern2();


    while (
      digitalRead(button2Pin)
        == LOW
    ) {

      delay(10);
    }
  }


  // -------------------------
  // BLUETOOTH PATTERN 1
  // -------------------------

  if (
    bluetoothCommand
      == 'A'
  ) {

    bluetoothCommand =
      '\0';


    Serial.println(
      "Bluetooth: Pattern 1"
    );


    playPattern1();
  }


  // -------------------------
  // BLUETOOTH PATTERN 2
  // -------------------------

  if (
    bluetoothCommand
      == 'B'
  ) {

    bluetoothCommand =
      '\0';


    Serial.println(
      "Bluetooth: Pattern 2"
    );


    playPattern2();
  }


  // -------------------------
  // CHECK AUTOMATIC ALERT
  // -------------------------

  checkScheduledAlert();


  delay(100);
}