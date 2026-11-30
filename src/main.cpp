#include <Arduino.h>
#include <NimBLEDevice.h>
#include <sys/time.h>
#include <time.h>
#include <vector>


const int motorPin = 25;

const int button1Pin = 26;
const int button2Pin = 27;


#define SERVICE_UUID \
  "4fafc201-1fb5-459e-8fcc-c5c9c331914b"

#define CHARACTERISTIC_UUID \
  "beb5483e-36e1-4688-b7f5-ea07361b26a8"


// ============================
// ALERT STRUCTURE
// ============================

struct AlertSchedule {

  int hour;

  int minute;

  int buzzDuration;

  int pauseDuration;

  int repeats;

  int lastTriggeredDay;
};


std::vector<AlertSchedule>
  schedules;


// ============================
// CLOCK
// ============================

bool clockSynced = false;

int timezoneOffsetMinutes = 0;


// ============================
// PENDING TEST VIBRATION
// ============================

volatile bool
  pendingVibration = false;

int pendingBuzz = 0;

int pendingPause = 0;

int pendingRepeats = 0;


// ============================
// PLAY CUSTOM VIBRATION
// ============================

void playVibration(
  int buzzDuration,
  int pauseDuration,
  int repeats
) {

  buzzDuration =
    constrain(
      buzzDuration,
      50,
      1200
    );


  pauseDuration =
    constrain(
      pauseDuration,
      0,
      1200
    );


  repeats =
    constrain(
      repeats,
      1,
      8
    );


  for (
    int i = 0;
    i < repeats;
    i++
  ) {

    digitalWrite(
      motorPin,
      HIGH
    );


    delay(
      buzzDuration
    );


    digitalWrite(
      motorPin,
      LOW
    );


    if (
      i <
      repeats - 1
    ) {

      delay(
        pauseDuration
      );
    }
  }
}


// ============================
// BLE CALLBACK
// ============================

class CommandCallbacks :
  public NimBLECharacteristicCallbacks {

  void onWrite(
    NimBLECharacteristic*
      characteristic,

    NimBLEConnInfo&
      connInfo
  ) override {

    std::string value =
      characteristic
        ->getValue();


    if (value.empty()) {
      return;
    }


    Serial.print(
      "Received: "
    );

    Serial.println(
      value.c_str()
    );


    // ========================
    // TIME
    //
    // T1795993200
    // ========================

    if (
      value[0] == 'T'
    ) {

      long epoch =
        atol(
          value
            .substr(1)
            .c_str()
        );


      if (
        epoch >
        1000000000
      ) {

        struct timeval tv;

        tv.tv_sec =
          epoch;

        tv.tv_usec =
          0;


        settimeofday(
          &tv,
          nullptr
        );


        clockSynced =
          true;


        Serial.println(
          "Clock synchronized."
        );
      }


      return;
    }


    // ========================
    // TIMEZONE
    //
    // Z-300
    // ========================

    if (
      value[0] == 'Z'
    ) {

      timezoneOffsetMinutes =
        atoi(
          value
            .substr(1)
            .c_str()
        );


      Serial.print(
        "Timezone offset: "
      );

      Serial.println(
        timezoneOffsetMinutes
      );


      return;
    }


    // ========================
    // CLEAR ALL SCHEDULES
    //
    // C
    // ========================

    if (
      value == "C"
    ) {

      schedules.clear();


      Serial.println(
        "All schedules cleared."
      );


      return;
    }


    // ========================
    // ADD SCHEDULE
    //
    // S8,30,200,200,2
    //
    // hour
    // minute
    // buzz
    // pause
    // repeats
    // ========================

    if (
      value[0] == 'S'
    ) {

      int hour;
      int minute;

      int buzz;

      int pause;

      int repeats;


      int parsed =
        sscanf(
          value.c_str(),
          "S%d,%d,%d,%d,%d",

          &hour,
          &minute,
          &buzz,
          &pause,
          &repeats
        );


      if (
        parsed == 5
        &&
        hour >= 0
        &&
        hour <= 23
        &&
        minute >= 0
        &&
        minute <= 59
      ) {

        AlertSchedule alert;


        alert.hour =
          hour;

        alert.minute =
          minute;


        alert.buzzDuration =
          constrain(
            buzz,
            50,
            1200
          );


        alert.pauseDuration =
          constrain(
            pause,
            0,
            1200
          );


        alert.repeats =
          constrain(
            repeats,
            1,
            8
          );


        alert.lastTriggeredDay =
          -1;


        schedules.push_back(
          alert
        );


        Serial.print(
          "Schedule added: "
        );

        Serial.print(
          hour
        );

        Serial.print(":");

        if (
          minute < 10
        ) {

          Serial.print("0");
        }

        Serial.println(
          minute
        );


        Serial.print(
          "Total schedules: "
        );

        Serial.println(
          schedules.size()
        );
      }


      return;
    }


    // ========================
    // PLAY CUSTOM VIBRATION
    //
    // P200,200,2
    // ========================

    if (
      value[0] == 'P'
    ) {

      int buzz;

      int pause;

      int repeats;


      int parsed =
        sscanf(
          value.c_str(),
          "P%d,%d,%d",

          &buzz,
          &pause,
          &repeats
        );


      if (
        parsed == 3
      ) {

        pendingBuzz =
          constrain(
            buzz,
            50,
            1200
          );


        pendingPause =
          constrain(
            pause,
            0,
            1200
          );


        pendingRepeats =
          constrain(
            repeats,
            1,
            8
          );


        pendingVibration =
          true;
      }


      return;
    }
  }
};


CommandCallbacks
  commandCallbacks;


// ============================
// CHECK ALL ALERTS
// ============================

void checkScheduledAlerts() {

  if (
    !clockSynced
  ) {

    return;
  }


  time_t now =
    time(nullptr);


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


  for (
    auto &alert :
    schedules
  ) {

    if (
      currentTime.tm_hour
        == alert.hour

      &&

      currentTime.tm_min
        == alert.minute

      &&

      alert.lastTriggeredDay
        != dayKey
    ) {

      alert.lastTriggeredDay =
        dayKey;


      Serial.println(
        "Scheduled alert triggered!"
      );


      playVibration(
        alert.buzzDuration,
        alert.pauseDuration,
        alert.repeats
      );
    }
  }
}


// ============================
// SETUP
// ============================

void setup() {

  Serial.begin(
    115200
  );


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


  NimBLEDevice::init(
    "TactiChoice"
  );


  NimBLEServer* server =
    NimBLEDevice::
      createServer();


  server
    ->advertiseOnDisconnect(
      true
    );


  NimBLEService* service =
    server
      ->createService(
        SERVICE_UUID
      );


  NimBLECharacteristic*
    characteristic =
      service
        ->createCharacteristic(

          CHARACTERISTIC_UUID,

          NIMBLE_PROPERTY::WRITE
          |
          NIMBLE_PROPERTY::WRITE_NR

        );


  characteristic
    ->setCallbacks(
      &commandCallbacks
    );


  service->start();


  NimBLEAdvertising*
    advertising =
      NimBLEDevice::
        getAdvertising();


  advertising->setName(
    "TactiChoice"
  );


  advertising
    ->addServiceUUID(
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


// ============================
// LOOP
// ============================

void loop() {


  // PHYSICAL BUTTON 1
  if (
    digitalRead(
      button1Pin
    )
    == LOW
  ) {

    playVibration(
      200,
      200,
      2
    );


    while (
      digitalRead(
        button1Pin
      )
      == LOW
    ) {

      delay(10);
    }
  }


  // PHYSICAL BUTTON 2
  if (
    digitalRead(
      button2Pin
    )
    == LOW
  ) {

    playVibration(
      800,
      0,
      1
    );


    while (
      digitalRead(
        button2Pin
      )
      == LOW
    ) {

      delay(10);
    }
  }


  // CUSTOM WEBSITE TEST
  if (
    pendingVibration
  ) {

    pendingVibration =
      false;


    Serial.println(
      "Playing custom vibration."
    );


    playVibration(
      pendingBuzz,
      pendingPause,
      pendingRepeats
    );
  }


  // AUTOMATIC ALERTS
  checkScheduledAlerts();


  delay(100);
}