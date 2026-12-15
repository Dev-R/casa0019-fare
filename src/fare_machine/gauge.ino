/*
 * gauge.ino
 *
 * Purpose:
 * Moves the needle to show the extra metres of the step-free route.
 *
 * Functionality:
 * - 0 m points at FAIR (13 degrees), MAX_GAP or more at FARE (136 degrees).
 * - While needleManual is true (set from the Serial Monitor, see
 *   serial_control.ino) moveNeedle() leaves the servo alone.
 *
 * Notes:
 * The servo runs from a separate 5 V supply (4.8 to 6 V only), ground shared
 * with the ESP32. 13 to 136 degrees matches the fitted pointer and keeps the servo off its end stops. The dial face printed
 * for the enclosure must use the same MAX_GAP.
 */

const int ANGLE_FAIR = 13;  // where the fitted pointer meets the 0 m end of the face
const int ANGLE_FARE = 136;  // where the fitted pointer meets the full-scale end of the face
const int MAX_GAP = 500;  // metres at full scale (largest gap is +473 m)

bool needleManual = false;  // true while the Serial Monitor drives the needle

void setupGauge() {
  needle.setPeriodHertz(50);
  needle.attach(PIN_SERVO, 500, 2400);
  needle.write(ANGLE_FAIR);
}

void moveNeedle(int gap) {
  if (needleManual) {
    return;
  }
  gap = constrain(gap, 0, MAX_GAP);
  needle.write(map(gap, 0, MAX_GAP, ANGLE_FAIR, ANGLE_FARE));
}
