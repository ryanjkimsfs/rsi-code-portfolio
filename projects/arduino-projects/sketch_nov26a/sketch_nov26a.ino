#define IN1 2
#define IN2 3
#define IN3 4
#define IN4 5

#define PI_SIGNAL A5

// Raspberry Pi HIGH = around 3.3V
// On Arduino Uno analogRead, 3.3V is usually around 650~700
#define SIGNAL_THRESHOLD 500

void setup() {
  Serial.begin(9600);

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  fanA(false);
  fanB(false);

  Serial.println("Fan control started.");
}

void fanA(bool on) {
  digitalWrite(IN1, on ? HIGH : LOW);
  digitalWrite(IN2, LOW);
}

void fanB(bool on) {
  digitalWrite(IN3, on ? HIGH : LOW);
  digitalWrite(IN4, LOW);
}

void loop() {
  int piSignal = analogRead(PI_SIGNAL);

  Serial.print("A5 value: ");
  Serial.println(piSignal);

  if (piSignal > SIGNAL_THRESHOLD) {
    fanA(true);
    fanB(true);
    Serial.println("Pi signal HIGH: Fans ON");
  } else {
    fanA(false);
    fanB(false);
    Serial.println("Pi signal LOW: Fans OFF");
  }

  delay(500);
}

