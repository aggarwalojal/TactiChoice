const int motorPin = 25;
const int button1Pin = 26;
const int button2Pin = 27;

void setup() {
  Serial.begin(115200);

  pinMode(motorPin, OUTPUT);
  pinMode(button1Pin, INPUT_PULLUP);
  pinMode(button2Pin, INPUT_PULLUP);

  digitalWrite(motorPin, LOW);

  Serial.println("TactiChoice Ready");
}

void loop() {

  // Pattern 1: short-short
  if (digitalRead(button1Pin) == LOW) {

    Serial.println("Pattern 1");

    digitalWrite(motorPin, HIGH);
    delay(200);

    digitalWrite(motorPin, LOW);
    delay(200);

    digitalWrite(motorPin, HIGH);
    delay(200);

    digitalWrite(motorPin, LOW);

    while (digitalRead(button1Pin) == LOW) {
      delay(10);
    }
  }

  // Pattern 2: long
  if (digitalRead(button2Pin) == LOW) {

    Serial.println("Pattern 2");

    digitalWrite(motorPin, HIGH);
    delay(800);

    digitalWrite(motorPin, LOW);

    while (digitalRead(button2Pin) == LOW) {
      delay(10);
    }
  }
}