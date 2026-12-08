/*
 * dial.ino
 *
 * Purpose:
 * Reads the rotary encoder (venue choice) and the PRINT button.
 *
 * Functionality:
 * - Quadrature lookup table, one step per full click of the EC11.
 * - PRINT: a short press prints; holding it for 1 s toggles DEMO.
 *
 * Notes:
 * Both use INPUT_PULLUP, so a pressed button or closed contact reads LOW.
 */

const unsigned long LONG_PRESS_MS = 1000;

uint8_t previousState;
int accumulator = 0;
const int8_t encoderTable[16] = { 0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0 };

void setupDial() {
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_ENC_A, INPUT_PULLUP);
  pinMode(PIN_ENC_B, INPUT_PULLUP);
  previousState = (digitalRead(PIN_ENC_A) << 1) | digitalRead(PIN_ENC_B);
}

int readEncoder() {
  uint8_t state = (digitalRead(PIN_ENC_A) << 1) | digitalRead(PIN_ENC_B);
  if (state == previousState) {
    return 0;
  }
  int movement = encoderTable[(previousState << 2) | state];
  previousState = state;
  if (movement == 0) {
    accumulator = 0;
    return 0;
  }
  accumulator += movement;
  if (accumulator >= 4) {
    accumulator = 0;
    return 1;
  }
  if (accumulator <= -4) {
    accumulator = 0;
    return -1;
  }
  return 0;
}

// Debounced button: returns PRESS_SHORT on release, PRESS_LONG once while held
int readPrintButton() {
  static bool lastRaw = HIGH, stable = HIGH, longSent = false;
  static unsigned long changeTime = 0, downTime = 0;

  bool raw = digitalRead(PIN_BUTTON);
  if (raw != lastRaw) {
    changeTime = millis();
    lastRaw = raw;
  }
  if (millis() - changeTime < 40) {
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
