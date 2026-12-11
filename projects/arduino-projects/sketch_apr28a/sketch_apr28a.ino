#define IN1 2
#define IN2 3
#define IN3 4
#define IN4 5

void setup() {
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  fanA(false);
  fanB(false);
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
  fanA(true);
  fanB(true);
  delay(3000);

  fanA(false);
  fanB(false);
  delay(3000);
}