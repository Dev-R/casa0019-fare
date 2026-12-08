/*
 * dial.ino
 *
 * Purpose:
 * Reads the rotary encoder (venue choice) and the PRINT button.
 *
 * Functionality:
 * - Encoder: pin-change interrupts feed a quadrature table, so no click is
 *   lost while the screen redraws, a tune plays or a ticket prints.
 * - PRINT: a short press prints; holding it for 3 s toggles DEMO.
 *
 * Notes:
 * Both use INPUT_PULLUP, so a pressed button or closed contact reads LOW.
 * One click of the EC11 is 4 valid transitions, ending with both pins HIGH.
 */

const unsigned long DEBOUNCE_MS = 40;
const unsigned long LONG_PRESS_MS = 3000;

portMUX_TYPE encoderMux = portMUX_INITIALIZER_UNLOCKED;
volatile int encoderSteps = 0;  // whole clicks waiting to be read
volatile uint8_t encoderState = 3;
volatile int8_t encoderQuarter = 0;

// +1 or -1 for a valid quarter step, 0 for no move or contact bounce.
// Kept in RAM (not const) so the interrupt never has to read flash.
DRAM_ATTR int8_t ENCODER_TABLE[16] = { 0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0 };

void IRAM_ATTR onEncoderChange() {
  uint8_t state = (digitalRead(PIN_ENC_A) << 1) | digitalRead(PIN_ENC_B);
  portENTER_CRITICAL_ISR(&encoderMux);
  encoderQuarter += ENCODER_TABLE[(encoderState << 2) | state];
  encoderState = state;
  if (state == 3) {
    // Back at rest: count a click only if all 4 quarters went the same way
    if (encoderQuarter >= 4) encoderSteps = encoderSteps + 1;
    if (encoderQuarter <= -4) encoderSteps = encoderSteps - 1;
    encoderQuarter = 0;
  }
  portEXIT_CRITICAL_ISR(&encoderMux);
}

void setupDial() {
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_ENC_A, INPUT_PULLUP);
  pinMode(PIN_ENC_B, INPUT_PULLUP);
  encoderState = (digitalRead(PIN_ENC_A) << 1) | digitalRead(PIN_ENC_B);
  attachInterrupt(digitalPinToInterrupt(PIN_ENC_A), onEncoderChange, CHANGE);
  attachInterrupt(digitalPinToInterrupt(PIN_ENC_B), onEncoderChange, CHANGE);
}

// Clicks since the last call: positive one way, negative the other
int takeEncoderSteps() {
  portENTER_CRITICAL(&encoderMux);
  int steps = encoderSteps;
  encoderSteps = 0;
  portEXIT_CRITICAL(&encoderMux);
  return steps;
}

// Debounced button: PRESS_SHORT on release, PRESS_LONG once while held
int readPrintButton() {
  static bool lastRaw = HIGH, stable = HIGH, longSent = false;
  static unsigned long changeTime = 0, downTime = 0;

  bool raw = digitalRead(PIN_BUTTON);
  if (raw != lastRaw) {
    changeTime = millis();
    lastRaw = raw;
  }
  if (millis() - changeTime < DEBOUNCE_MS) {
    return PRESS_NONE;
  }

  if (raw != stable) {
    stable = raw;
    if (stable == LOW) {
      downTime = millis();
      longSent = false;
    } else if (!longSent) {
      return PRESS_SHORT;
    }
  }
  if (stable == LOW && !longSent && millis() - downTime >= LONG_PRESS_MS) {
    longSent = true;
    return PRESS_LONG;
  }
  return PRESS_NONE;
}
