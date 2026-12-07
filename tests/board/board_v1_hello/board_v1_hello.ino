// board_v1_hello.ino
// Board test v1: prints a tick once a second to prove upload and Serial work.
// Wiring: none. USB-C cable only.

int count = 0;  // goes up once a second so we can see the board is alive

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);  // wait up to 3 s for the USB link
  Serial.println("FARE / FAIR: board is alive");
}

void loop() {
  Serial.print("tick ");
  Serial.println(count);
  count++;
  delay(1000);
}
