/*
 * gauge.ino
 *
 * Purpose:
 * Moves the needle to show the extra metres of the step-free route.
 *
 * Functionality:
 * - 0 m points at FAIR (13 degrees), MAX_GAP or more at FARE (150 degrees).
 * - The printed face is not quite even, so the needle maps in two straight
 *   pieces: FAIR to ANGLE_MID for the first half, ANGLE_MID to FARE after.
 * - While needleManual is true (set from the Serial Monitor, see
 *   serial_control.ino) moveNeedle() leaves the servo alone.
 *
 * Notes:
 * The servo runs from a separate 5 V supply (4.8 to 6 V only), ground shared
 * with the ESP32. 13 to 150 degrees matches the fitted pointer and keeps the servo off its end stops. The dial face printed
 * for the enclosure must use the same MAX_GAP.
 */

const int ANGLE_FAIR = 13;  // where the fitted pointer meets the 0 m end of the face
const int ANGLE_MID = 77;    // where the pointer meets the half-way mark (15 min) of the face
const int ANGLE_FARE = 150;  // where the fitted pointer meets the full-scale end of the face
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
  needle.write(needleAngle(gap, MAX_GAP));
}

// Servo angle for a value between 0 and full, through the half-way mark
int needleAngle(long value, long full) {
  value = constrain(value, 0, full);
  if (value * 2 <= full) {
    return map(value * 2, 0, full, ANGLE_FAIR, ANGLE_MID);
  }
  return map(value * 2 - full, 0, full, ANGLE_MID, ANGLE_FARE);
}
