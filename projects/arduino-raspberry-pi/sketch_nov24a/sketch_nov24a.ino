
#include <SPI.h>
#include <MFRC522.h>
#include <Keypad.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>

#define RFID_SS_PIN   10    // SDA / SS
#define RFID_RST_PIN   8    // RST

// Servo
#define SERVO_PIN      9    // Servo control pin

// Keypad pins (4x4): rows and columns
#define ROWS 4
#define COLS 4
byte rowPins[ROWS] = {2, 3, 4, 5};       // R1,R2,R3,R4
byte colPins[COLS] = {6, 7, A0, A1};     // C1,C2,C3,C4

// LCD I2C address (change to 0x3F if needed)
#define LCD_ADDR 0x27
#define LCD_COLS 16
#define LCD_ROWS 2

// Servo lock/unlock positions (adjust to your hardware)
const int SERVO_LOCK_POS   = 0;    // Locked position (degrees)
const int SERVO_UNLOCK_POS = 90;   // Unlocked position (degrees)
const unsigned long UNLOCK_DURATION_MS = 5000;  // Unlock time

// -------------------- RFID Settings --------------------
MFRC522 mfrc522(RFID_SS_PIN, RFID_RST_PIN);

// Change this to match your card's UID (use a simple dump example to read it)
byte allowedUID[] = {0xDE, 0xAD, 0xBE, 0xEF};
const byte ALLOWED_UID_LENGTH = 4;

// -------------------- Keypad Settings --------------------
char keys[ROWS][COLS] = {
  {'1','2','3','A'},
  {'4','5','6','B'},
  {'7','8','9','C'},
  {'*','0','#','D'}
};
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);

// -------------------- LCD & Servo --------------------
LiquidCrystal_I2C lcd(LCD_ADDR, LCD_COLS, LCD_ROWS);
Servo doorServo;

// -------------------- Access Control Settings --------------------
const char correctPIN[] = "1234";      // 4-digit PIN
const byte PIN_LENGTH   = 4;

// State machine
enum SystemState {
  WAIT_RFID,
  WAIT_PIN,
  UNLOCKED
};

SystemState state = WAIT_RFID;
int lastState = -1;  // For tracking state changes

// -------------------- Function Prototypes --------------------
bool checkRFID();
bool checkPIN();
void unlockServo();
void lockServo();
void showStateMessage();
void resetToIdle();

// ============================================================
//                         SETUP
// ============================================================
void setup() {
  Serial.begin(9600);
  SPI.begin();
  mfrc522.PCD_Init();

  // Initialize LCD
  lcd.init();
  lcd.backlight();

  // Initialize Servo
  doorServo.attach(SERVO_PIN);
  lockServo();  // Start in locked position

  // Welcome message
  lcd.clear();
  lcd.setCursor(0,0);
  lcd.print("Lock Box Ready");
  lcd.setCursor(0,1);
  lcd.print("Scan card or PIN");
  delay(2000);

  state = WAIT_RFID;
}

// ============================================================
//                          LOOP
// ============================================================
void loop() {
  // Show appropriate message when state changes
  if ((int)state != lastState) {
    showStateMessage();
    lastState = (int)state;
  }

  switch (state) {
    case WAIT_RFID:
      if (checkRFID()) {
        // Valid RFID -> move to PIN step
        state = WAIT_PIN;
      }
      break;

    case WAIT_PIN:
      if (checkPIN()) {
        // Correct PIN after valid RFID -> unlock
        state = UNLOCKED;
        unlockServo();
        // After unlocking, system returns to idle/waiting for RFID again
        resetToIdle();
      } else {
        // Wrong PIN or timeout -> reset flow
        resetToIdle();
      }
      break;

    case UNLOCKED:
      // Unlocking handled inside unlockServo(); we immediately reset to idle after
      break;
  }
}

// ============================================================
//                      FUNCTION DEFINITIONS
// ============================================================

// Show LCD message based on current state
void showStateMessage() {
  lcd.clear();
  switch (state) {
    case WAIT_RFID:
      lcd.setCursor(0,0);
      lcd.print("Scan card...");
      lcd.setCursor(0,1);
      lcd.print("or enter PIN");
      break;

    case WAIT_PIN:
      lcd.setCursor(0,0);
      lcd.print("RFID OK");
      lcd.setCursor(0,1);
      lcd.print("Enter PIN:");
      break;

    case UNLOCKED:
      lcd.setCursor(0,0);
      lcd.print("Unlocked");
      lcd.setCursor(0,1);
      lcd.print("Welcome!");
      break;
  }
}

// Reset system to initial state (wait for new RFID)
void resetToIdle() {
  state = WAIT_RFID;
  // LCD message will be updated on next loop due to state change
}

// -------------------- RFID Checking --------------------
bool checkRFID() {
  // Look for new card
  if (!mfrc522.PICC_IsNewCardPresent()) {
    return false;
  }
  if (!mfrc522.PICC_ReadCardSerial()) {
    return false;
  }

  Serial.print("Card UID: ");
  for (byte i = 0; i < mfrc522.uid.size; i++) {
    Serial.print(mfrc522.uid.uidByte[i], HEX);
    Serial.print(" ");
  }
  Serial.println();

  // Compare UID with allowedUID
  if (mfrc522.uid.size != ALLOWED_UID_LENGTH) {
    lcd.clear();
    lcd.setCursor(0,0);
    lcd.print("Unknown card");
    delay(1200);
    mfrc522.PICC_HaltA();
    mfrc522.PCD_StopCrypto1();
    return false;
  }

  bool match = true;
  for (byte i = 0; i < ALLOWED_UID_LENGTH; i++) {
    if (mfrc522.uid.uidByte[i] != allowedUID[i]) {
      match = false;
      break;
    }
  }

  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();

  if (!match) {
    lcd.clear();
    lcd.setCursor(0,0);
    lcd.print("Access denied");
    lcd.setCursor(0,1);
    lcd.print("Bad RFID");
    delay(1500);
    return false;
  }

  // Valid RFID
  lcd.clear();
  lcd.setCursor(0,0);
  lcd.print("RFID accepted");
  lcd.setCursor(0,1);
  lcd.print("Enter PIN...");
  delay(1000);

  return true;
}

// -------------------- PIN Checking (Keypad) --------------------
bool checkPIN() {
  char enteredPIN[PIN_LENGTH + 1] = {0};
  byte index = 0;

  lcd.clear();
  lcd.setCursor(0,0);
  lcd.print("Enter PIN:");
  lcd.setCursor(0,1);

  unsigned long startTime = millis();
  const unsigned long PIN_TIMEOUT_MS = 15000;  // 15 seconds

  // Read until we get PIN_LENGTH digits or timeout
  while (millis() - startTime < PIN_TIMEOUT_MS) {
    char key = keypad.getKey();

    if (key) {
      // Basic debouncing / stable reading
      delay(50);  // small delay; plus Keypad lib debounces internally

      // Reset timeout on key press
      startTime = millis();

      if (key == '#') {
        // Clear attempt
        index = 0;
        memset(enteredPIN, 0, sizeof(enteredPIN));
        lcd.setCursor(0,1);
        lcd.print("                "); // clear line
        lcd.setCursor(0,1);
        continue;
      }

      if (key == '*') {
        // Cancel attempt, treat as failure
        lcd.clear();
        lcd.setCursor(0,0);
        lcd.print("PIN cancelled");
        delay(1200);
        return false;
      }

      if (key >= '0' && key <= '9') {
        if (index < PIN_LENGTH) {
          enteredPIN[index] = key;
          index++;
          lcd.print('*');  // Show asterisk instead of actual digit
        }

        if (index >= PIN_LENGTH) {
          break;  // We got enough digits
        }
      }
    }
  }

  if (index < PIN_LENGTH) {
    // Timeout or incomplete PIN
    lcd.clear();
    lcd.setCursor(0,0);
    lcd.print("PIN timeout");
    delay(1500);
    return false;
  }

  enteredPIN[PIN_LENGTH] = '\0';

  // Compare to correctPIN
  if (strcmp(enteredPIN, correctPIN) == 0) {
    lcd.clear();
    lcd.setCursor(0,0);
    lcd.print("Access granted");
    delay(1000);
    return true;
  } else {
    lcd.clear();
    lcd.setCursor(0,0);
    lcd.print("Access denied");
    lcd.setCursor(0,1);
    lcd.print("Wrong PIN");
    delay(1500);
    return false;
  }
}

// -------------------- Servo Control --------------------
void unlockServo() {
  // Unlock the box, wait, and then lock again
  doorServo.write(SERVO_UNLOCK_POS);
  lcd.clear();
  lcd.setCursor(0,0);
  lcd.print("Access granted");
  lcd.setCursor(0,1);
  lcd.print("Box unlocked");
  delay(UNLOCK_DURATION_MS);
  lockServo();  // Re-lock after timeout
}

void lockServo() {
  doorServo.write(SERVO_LOCK_POS);
  lcd.clear();
  lcd.setCursor(0,0);
  lcd.print("Box locked");
  delay(1000);
}
