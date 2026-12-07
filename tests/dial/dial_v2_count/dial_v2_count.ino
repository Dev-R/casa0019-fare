// dial_v2_count.ino
// Dial test v2: counts encoder clicks with direction, ignoring switch bounce.
// Clockwise = +1, anticlockwise = -1. Prints the count on every full click.
// Wiring: encoder A to GPIO 4, middle pin (C) to GND, encoder B to GPIO 5.

const int PIN_A = 4;
const int PIN_B = 5;

// Each row/column is (previous AB, new AB). +1 = one quarter-step clockwise,
// -1 = one quarter-step anticlockwise, 0 = no move or an impossible jump.
const int8_t STEP[16] = {0, -1, 1, 0,  1, 0, 0, -1,  -1, 0, 0, 1,  0, 1, -1, 0};

int lastAB = 3;   // 3 = binary 11, the resting position between clicks
int steps = 0;    // quarter-steps since the last rest
long count = 0;   // full clicks

int readAB() {
  return (digitalRead(PIN_A) << 1) | digitalRead(PIN_B);  // A is the high bit
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);
  pinMode(PIN_A, INPUT_PULLUP);
  pinMode(PIN_B, INPUT_PULLUP);
  lastAB = readAB();
  Serial.println("count");
}

void loop() {
  int ab = readAB();
  if (ab == lastAB) return;           // nothing changed

  steps += STEP[(lastAB << 2) | ab];  // a bounce adds +1 then -1, so it cancels
  lastAB = ab;

  if (ab == 3) {                      // back at rest: was it a full click?
    if (steps >= 4)  count++;         // four quarter-steps one way = one click
    if (steps <= -4) count--;
    if (steps >= 4 || steps <= -4) Serial.println(count);
    steps = 0;                        // anything less was bounce, so drop it
  }
}
