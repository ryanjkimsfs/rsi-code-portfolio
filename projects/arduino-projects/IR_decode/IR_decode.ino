#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2); // Commonly 0x27 or 0x3F

// --- Keypad (4x4 Matrix) ---
#include <Keypad.h>
const byte ROWS = 4; // four rows
const byte COLS = 4; // four columns
char keys[ROWS][COLS] = {
  {'1','2','3','A'},
  {'4','5','6','B'},
  {'7','8','9','C'},
  {'*','0','#','D'}
};
// UPDATED PINS: Using Digital Pins 9 down to 2, as requested.
// Rows are connected to D9, D8, D7, D6
byte rowPins[ROWS] = {9, 8, 7, 6};  
// Columns are connected to D5, D4, D3, D2
byte colPins[COLS] = {5, 4, 3, 2}; 
Keypad customKeypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);

// --- Servo Motor (Simulated) ---
// #include <Servo.h> // COMMENTED OUT: Use simulated functions instead
const int SERVO_PIN = A3;
// Servo lockServo; // COMMENTED OUT
const int UNLOCK_TIME_MS = 3000; // Door "unlocks" for 3 seconds

// --- MFRC522 RFID (Simulated) ---
// #include <SPI.h>       // COMMENTED OUT
// #include <MFRC522.h>   // COMMENTED OUT
const int RST_PIN = 8;  
const int SS_PIN = 7;   
// MFRC522 mfrc522(SS_PIN, RST_PIN); // COMMENTED OUT

// =============================================================================
// 2. CONFIGURATION AND STATE VARIABLES
// =============================================================================

// --- Security Credentials ---
const char* VALID_PIN = "1234"; // Password set to 1234
const int MAX_ATTEMPTS = 3; // Maximum allowed PIN attempts

// --- State Machine ---
enum SystemState {
  WAITING_FOR_START,
  WAITING_FOR_CARD,
  WAITING_FOR_PIN,
  ACCESS_GRANTED,
  ACCESS_DENIED,
  LOCKED_OUT // New state for too many failed attempts
};
SystemState currentState = WAITING_FOR_START;
String enteredPIN = "";
unsigned long stateTimer = 0; // Timer for momentary states (GRANTED/DENIED/LOCKED_OUT)
int pinAttempts = 0; // Counter for failed PIN attempts

// =============================================================================
// 3. UTILITY FUNCTIONS (LCD & Messaging)
// =============================================================================

/**
 * Clears LCD and displays a two-line message.
 */
void showMessage(const char* line1, const char* line2 = "") {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(line1);
  if (line2[0] != '\0') {
    lcd.setCursor(0, 1);
    lcd.print(line2);
  }
}

/**
 * Resets the system to the initial WAITING_FOR_CARD state.
 */
void resetToHome() {
  pinAttempts = 0;
  enteredPIN = "";
  currentState = WAITING_FOR_CARD;
  Serial.println("System Reset to Home Screen.");
}


// =============================================================================
// 4. ACTUATOR FUNCTIONS (Servo - Simulated)
// =============================================================================

/**
 * Simulates unlocking the servo.
 */
void unlockServo_simulated() {
  Serial.println("--- SERVO SIM: Unlocking for 3 seconds ---");
  stateTimer = millis(); 
}

/**
 * Simulates locking the servo.
 */
void lockServo_simulated() {
  Serial.println("--- SERVO SIM: Locking ---");
}

// =============================================================================
// 5. SENSOR FUNCTIONS (RFID & Keypad)
// =============================================================================

/**
 * Simulates checking for a valid RFID card.
 * Returns true if the 'A' key is pressed.
 */
bool checkRFID_simulated() {
  // Check if the 'A' key is pressed to simulate a successful card scan
  if (customKeypad.getKey() == 'A') {
    return true;
  }
  return false;
}

/**
 * Handles Keypad input for PIN entry and real-time display,
 * including the new global reset key.
 */
void handleKeypad() {
  char key = customKeypad.getKey();
  
  if (key) {
    Serial.print("Key Pressed: ");
    Serial.println(key);
    
    // --- GLOBAL RESET ('D' Key) ---
    if (key == 'D' && currentState != LOCKED_OUT) {
        resetToHome();
        return; // Exit after reset
    }

    // --- FEATURE: Display Keypress Feedback on LCD when NOT entering PIN ---
    if (currentState == WAITING_FOR_CARD) {
      // Show key pressed on the second line, clearing previous text
      lcd.setCursor(0, 1);
      lcd.print("Key Pressed: ");
      lcd.print(key);
      // Ensure the rest of the line is cleared
      for (int i = 0; i < 16 - 13 - 1; i++) { 
        lcd.print(" ");
      }
    }
    // ---------------------------------------------------------------------

    // If the state is WAITING_FOR_PIN, process digits
    if (currentState == WAITING_FOR_PIN) {
      if (key >= '0' && key <= '9') {
        if (enteredPIN.length() < 4) {
          enteredPIN += key;
          // Display masked PIN on LCD
          lcd.setCursor(9 + enteredPIN.length() - 1, 1);
          lcd.print('*');
        }
      } else if (key == '#') { // Enter/Submit key
        if (enteredPIN.length() == 4) {
          if (enteredPIN.equals(VALID_PIN)) {
            currentState = ACCESS_GRANTED;
            pinAttempts = 0; // SUCCESS: Reset attempts
          } else {
            // FAILURE
            pinAttempts++; // Increment attempt counter
            stateTimer = millis(); // Start timer for display/lockout duration
            Serial.print("Failed PIN attempt: ");
            Serial.println(pinAttempts);

            if (pinAttempts >= MAX_ATTEMPTS) {
              currentState = LOCKED_OUT;
            } else {
              currentState = ACCESS_DENIED;
            }
          }
          enteredPIN = ""; // Clear PIN regardless
        } else {
          // Ignore, or provide feedback for too few digits
        }
      } else if (key == '*') { // Clear/Reset key
        enteredPIN = "";
        showMessage("Enter PIN:", "____");
      }
    }
  }
}

// =============================================================================
// 6. SETUP AND MAIN LOOP
// =============================================================================

void setup() {
  Serial.begin(9600);
  
  // --- LCD Setup ---
  lcd.begin(); 
  lcd.backlight();
  
  // --- Servo Setup (Simulated) ---
  lockServo_simulated(); // Ensure it starts "locked"
  
  // --- RFID Setup (Simulated) ---
  Serial.println("System initialized in SIMULATION mode.");

  currentState = WAITING_FOR_START;
  showMessage("  Lock Box V1.0  ", "System Initialized");
  delay(1500);
}

void loop() {
  
  handleKeypad(); // Always check for keypad input
  
  switch (currentState) {
    case WAITING_FOR_START:
      // Initial state transition
      showMessage("Scan card or", "enter PIN"); 
      currentState = WAITING_FOR_CARD; // Start the main loop
      break;

    case WAITING_FOR_CARD:
      showMessage("  1. Scan Card  ", "Press 'A' for OK");
      
      // Use the simulated RFID function
      if (checkRFID_simulated()) {
        Serial.println("RFID Card Authenticated (Simulated).");
        showMessage("Card Accepted", "Proceed to step 2...");
        delay(1000); // Brief pause
        currentState = WAITING_FOR_PIN;
      }
      break;

    case WAITING_FOR_PIN:
      // Display current PIN prompt (only updates on state entry)
      if (enteredPIN.length() == 0) {
          showMessage("  2. Enter PIN  ", "PIN: ____");
      }
      // handleKeypad() is continuously processing the input and displaying '*'
      break;

    case ACCESS_GRANTED:
      showMessage("  ACCESS GRANTED  ", "Welcome!");
      unlockServo_simulated();
      
      // Wait for the unlock time to elapse
      if (millis() - stateTimer >= UNLOCK_TIME_MS) {
        lockServo_simulated();
        currentState = WAITING_FOR_CARD; // Reset to step 1
      }
      break;

    case ACCESS_DENIED:
      // Show remaining attempts
      {
        String attemptsMsg = "Attempts left: ";
        attemptsMsg += (MAX_ATTEMPTS - pinAttempts);
        showMessage(" ACCESS DENIED! ", attemptsMsg.c_str());
      }
      
      lockServo_simulated(); 
      
      // Show "Access Denied" for 2 seconds before resetting
      if (millis() - stateTimer >= 2000) {
        // Reset to WAITING_FOR_CARD for a fresh attempt cycle (Step 1)
        currentState = WAITING_FOR_CARD;
      }
      break;
      
    case LOCKED_OUT:
      showMessage("--- LOCKED OUT ---", "Retry in 10s");
      lockServo_simulated(); 
      
      // Lockout for 10 seconds (10000ms)
      if (millis() - stateTimer >= 10000) { 
        pinAttempts = 0; // Reset attempts after the lockout delay
        currentState = WAITING_FOR_CARD; // Go back to start
      }
      break;
  }
}