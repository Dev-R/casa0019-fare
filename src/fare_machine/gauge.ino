/*
 * gauge.ino
 *
 * Purpose:
 * Moves the needle to show the extra walking time of the step-free route.
 *
 * Functionality:
 * - The dial face is printed in minutes, 0 to MAX_MINUTES. Route gaps are in
 *   metres, so they are turned into minutes at WALK_M_PER_MIN.
 * - 0 min points at FAIR (ANGLE_FAIR), MAX_MINUTES or more at FARE (ANGLE_FARE).
 * - The printed face is not quite even, so the needle maps in two straight
 *   pieces: FAIR to ANGLE_MID for the first half, ANGLE_MID to FARE after.
 * - While needleManual is true (set from the Serial Monitor, see
 *   serial_control.ino) moveNeedle() leaves the servo alone.
 *
 * Notes:
 * - The servo runs from a separate 5 V supply (4.8 to 6 V only), ground
 *   shared with the ESP32. 13 to 150 degrees matches the fitted pointer and
 *   keeps the servo off its end stops.
 * - 60 m a minute (3.6 km/h) is a slower pace than the usual 80 m, to allow
 *   for wheelchair users and people who walk slowly.
 */

const int ANGLE_FAIR = 13;   // where the fitted pointer meets 0 min on the face
const int ANGLE_MID = 77;    // where the pointer meets the half-way mark (15 min)
const int ANGLE_FARE = 150;  // where the pointer meets the full-scale end (30 min)
const int MAX_MINUTES = 30;  // minutes at full scale on the printed face
const int WALK_M_PER_MIN = 60;  // walking pace used to turn metres into minutes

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
  needle.write(needleAngle(gap, MAX_MINUTES * WALK_M_PER_MIN));
}

// Servo angle for a value between 0 and full, through the half-way mark
int needleAngle(long value, long full) {
  value = constrain(value, 0, full);
  if (value * 2 <= full) {
    return map(value * 2, 0, full, ANGLE_FAIR, ANGLE_MID);
  }
  return map(value * 2 - full, 0, full, ANGLE_MID, ANGLE_FARE);
}

// Extra metres as whole minutes, rounded up so any detour shows at least 1
int gapMinutes(int gap) {
  return gap <= 0 ? 0 : (gap + WALK_M_PER_MIN - 1) / WALK_M_PER_MIN;
}
