#include <Arduino.h>
#include <NimBLEDevice.h>
#include <sys/time.h>
#include <time.h>
#include <vector>

const int motorPin = 25;
const int button1Pin = 26;
const int button2Pin = 27;

#define SERVICE_UUID "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHARACTERISTIC_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8"

const uint8_t MAX_SEGMENTS = 8;
const size_t MAX_SCHEDULES = 64;
const char* DURATION_CODES = "123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcde";

struct VibrationSegment {
  bool buzz;
  uint16_t durationMs;
};

struct AlertSchedule {
  int minuteOfDay;
  VibrationSegment segments[MAX_SEGMENTS];
  uint8_t segmentCount;
  int lastTriggeredDay;
};

std::vector<AlertSchedule> schedules;

bool clockSynced = false;
int timezoneOffsetMinutes = 0;

volatile bool pendingPatternReady = false;
VibrationSegment pendingSegments[MAX_SEGMENTS];
uint8_t pendingSegmentCount = 0;

int decodeDurationCode(char code) {
  for (int i = 0; i < 40; i++) {
    if (DURATION_CODES[i] == code) {
      return (i + 1) * 50;
    }
  }
  return -1;
}

bool parsePattern(
  const std::string& encoded,
  VibrationSegment* output,
  uint8_t& outputCount
) {
  outputCount = 0;

  if (encoded.empty() || encoded.length() % 2 != 0) {
    return false;
  }

  if (encoded.length() / 2 > MAX_SEGMENTS) {
    return false;
  }

  for (size_t i = 0; i < encoded.length(); i += 2) {
    char type = encoded[i];
    int duration = decodeDurationCode(encoded[i + 1]);

    if ((type != 'B' && type != 'P') || duration < 0) {
      return false;
    }

    output[outputCount].buzz = type == 'B';
    output[outputCount].durationMs = static_cast<uint16_t>(duration);
    outputCount++;
  }

  return outputCount > 0;
}

void playPattern(
  const VibrationSegment* segments,
  uint8_t count
) {
  for (uint8_t i = 0; i < count; i++) {
    if (segments[i].buzz) {
      digitalWrite(motorPin, HIGH);
      delay(segments[i].durationMs);
      digitalWrite(motorPin, LOW);
    } else {
      digitalWrite(motorPin, LOW);
      delay(segments[i].durationMs);
    }
  }

  digitalWrite(motorPin, LOW);
}

class CommandCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(
    NimBLECharacteristic* pCharacteristic,
    NimBLEConnInfo& connInfo
  ) override {
    std::string value = pCharacteristic->getValue();

    if (value.empty()) {
      return;
    }

    Serial.print("Received: ");
    Serial.println(value.c_str());

    // T<unix epoch>
    if (value[0] == 'T') {
      long epoch = atol(value.substr(1).c_str());

      if (epoch > 1000000000) {
        struct timeval tv;
        tv.tv_sec = epoch;
        tv.tv_usec = 0;
        settimeofday(&tv, nullptr);
        clockSynced = true;
        Serial.println("Clock synchronized.");
      }

      return;
    }

    // Z<timezone offset in minutes>
    if (value[0] == 'Z') {
      timezoneOffsetMinutes = atoi(value.substr(1).c_str());
      Serial.print("Timezone offset: ");
      Serial.println(timezoneOffsetMinutes);
      return;
    }

    // C = clear schedules before a fresh sync.
    if (value == "C") {
      schedules.clear();
      Serial.println("All schedules cleared.");
      return;
    }

    // P<compact pattern>
    // Example: PB4P4BG = buzz 200, pause 200, buzz 800.
    if (value[0] == 'P') {
      VibrationSegment parsed[MAX_SEGMENTS];
      uint8_t count = 0;

      if (parsePattern(value.substr(1), parsed, count)) {
        for (uint8_t i = 0; i < count; i++) {
          pendingSegments[i] = parsed[i];
        }

        pendingSegmentCount = count;
        pendingPatternReady = true;
      }

      return;
    }

    // S<3-char base36 minute-of-day><compact pattern>
    // Example: S0DCB4P4BG = 8:00 AM + custom pattern.
    if (value[0] == 'S' && value.length() >= 6) {
      std::string minuteCode = value.substr(1, 3);
      int minuteOfDay = static_cast<int>(strtol(minuteCode.c_str(), nullptr, 36));

      if (minuteOfDay < 0 || minuteOfDay >= 1440) {
        return;
      }

      if (schedules.size() >= MAX_SCHEDULES) {
        Serial.println("Schedule limit reached.");
        return;
      }

      AlertSchedule schedule;
      schedule.minuteOfDay = minuteOfDay;
      schedule.lastTriggeredDay = -1;

      if (!parsePattern(value.substr(4), schedule.segments, schedule.segmentCount)) {
        return;
      }

      schedules.push_back(schedule);

      Serial.print("Schedule added. Total: ");
      Serial.println(schedules.size());
      return;
    }
  }
};

CommandCallbacks commandCallbacks;

void checkScheduledAlerts() {
  if (!clockSynced) {
    return;
  }

  time_t now = time(nullptr);
  time_t localNow = now + timezoneOffsetMinutes * 60;
  struct tm currentTime;
  gmtime_r(&localNow, &currentTime);

  int minuteOfDay = currentTime.tm_hour * 60 + currentTime.tm_min;
  int dayKey = ((currentTime.tm_year + 1900) * 1000) + currentTime.tm_yday;

  for (auto& schedule : schedules) {
    if (
      schedule.minuteOfDay == minuteOfDay &&
      schedule.lastTriggeredDay != dayKey
    ) {
      schedule.lastTriggeredDay = dayKey;

      Serial.println("Scheduled alert triggered.");
      playPattern(schedule.segments, schedule.segmentCount);
    }
  }
}

void setup() {
  Serial.begin(115200);

  pinMode(motorPin, OUTPUT);
  pinMode(button1Pin, INPUT_PULLUP);
  pinMode(button2Pin, INPUT_PULLUP);
  digitalWrite(motorPin, LOW);

  Serial.println("Starting TactiChoice...");

  NimBLEDevice::init("TactiChoice");

  NimBLEServer* server = NimBLEDevice::createServer();
  server->advertiseOnDisconnect(true);

  NimBLEService* service = server->createService(SERVICE_UUID);

  NimBLECharacteristic* characteristic = service->createCharacteristic(
    CHARACTERISTIC_UUID,
    NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR
  );

  characteristic->setCallbacks(&commandCallbacks);
  service->start();

  NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
  advertising->setName("TactiChoice");
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->start();

  Serial.println("TactiChoice Ready");
  Serial.println("Bluetooth advertising...");
}

void loop() {
  if (digitalRead(button1Pin) == LOW) {
    const VibrationSegment pattern1[] = {
      { true, 200 },
      { false, 200 },
      { true, 200 }
    };

    Serial.println("Physical Button: Short-Short");
    playPattern(pattern1, 3);

    while (digitalRead(button1Pin) == LOW) {
      delay(10);
    }
  }

  if (digitalRead(button2Pin) == LOW) {
    const VibrationSegment pattern2[] = {
      { true, 800 }
    };

    Serial.println("Physical Button: Long");
    playPattern(pattern2, 1);

    while (digitalRead(button2Pin) == LOW) {
      delay(10);
    }
  }

  if (pendingPatternReady) {
    pendingPatternReady = false;

    Serial.println("Playing custom vibration.");
    playPattern(pendingSegments, pendingSegmentCount);
  }

  checkScheduledAlerts();
  delay(100);
}
