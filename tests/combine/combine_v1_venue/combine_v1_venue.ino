// combine_v1_venue.ino
// Combine test v1: the dial picks a venue, the screen names it and the
// servo needle moves to that venue's access gap. First join of three parts
// that already passed their own tests (dial_v2_count, screen_v1_hello,
// servo_v1_sweep). Gaps and MAX_GAP are placeholders; the real distances
// are in the venue table of src/fare_machine/fare_machine.ino.
// Wiring: as in tests/README.md. Servo powered from its own 5 V supply.
// Libraries: Adafruit ILI9341, Adafruit GFX Library, ESP32Servo.

#include <Arduino.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <ESP32Servo.h>

// Pins
#define TFT_DC    8
#define TFT_RST   9
#define TFT_CS    10
#define TFT_MOSI  11
#define TFT_SCK   12
#define TFT_MISO  13
#define ENC_A     4
#define ENC_B     5
#define SERVO_PIN 16  

// Needle range: stay off the servo's end stops
#define ANGLE_FAIR 20     // 0 m extra
#define ANGLE_FARE 160    // MAX_GAP or more
#define MAX_GAP    300    // metres at full scale

// Colours (RGB565)
#define NAVY   0x08A5
#define WHITE  0xFFFF
#define GREY   0xBDF7
#define TEAL   0x0534
#define ORANGE 0xFB45

// Venues and their extra metres for the step-free route (illustrative)
struct Venue { const char *name; int gap; };
const Venue venues[] = {
  {"Aquatics Centre", 0},
  {"Copper Box Arena", 136},
  {"London Stadium", 272},
};
const int VENUE_COUNT = sizeof(venues) / sizeof(venues[0]);
int venue = 0;

SPIClass tftSPI(FSPI);
Adafruit_ILI9341 tft(&tftSPI, TFT_DC, TFT_CS, TFT_RST);
Servo needle;

// Rotary encoder: quadrature table, one step per full click
uint8_t previousState;
int accumulator = 0;
const int8_t encoderTable[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};

int readEncoder() {
  uint8_t state = (digitalRead(ENC_A) << 1) | digitalRead(ENC_B);
  if (state == previousState) return 0;
  int movement = encoderTable[(previousState << 2) | state];
  previousState = state;
  if (movement == 0) { accumulator = 0; return 0; }
  accumulator += movement;
  if (accumulator >= 4)  { accumulator = 0; return 1; }
  if (accumulator <= -4) { accumulator = 0; return -1; }
  return 0;
}

// Map extra metres to a needle angle
int gapToAngle(int gap) {
  gap = constrain(gap, 0, MAX_GAP);
  return map(gap, 0, MAX_GAP, ANGLE_FAIR, ANGLE_FARE);
}

// Redraw the caption for the current venue
void drawVenue() {
  const Venue &v = venues[venue];
  bool fare = v.gap > 0;

  tft.fillScreen(NAVY);
  tft.setTextColor(GREY);
  tft.setTextSize(1);
  tft.setCursor(12, 12);
  tft.print("YOU ARE HERE: STRATFORD");

  tft.setTextColor(WHITE);
  tft.setTextSize(3);
  tft.setCursor(12, 50);
  tft.print(v.name);

  tft.fillRoundRect(12, 110, 296, 70, 8, fare ? ORANGE : TEAL);
  tft.setTextColor(WHITE);
  tft.setTextSize(4);
  tft.setCursor(28, 128);
  tft.print(fare ? "FARE" : "FAIR");
  tft.setTextSize(2);
  tft.setCursor(170, 136);
  tft.print("+");
  tft.print(v.gap);
  tft.print(" m");

  tft.setTextColor(GREY);
  tft.setTextSize(1);
  tft.setCursor(12, 222);
  tft.print("TURN TO CHOOSE A VENUE");
}

void showVenue() {
  int angle = gapToAngle(venues[venue].gap);
  needle.write(angle);
  drawVenue();
  Serial.printf("venue %d %s, gap %d m, angle %d\n", venue, venues[venue].name, venues[venue].gap, angle);
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);

  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  previousState = (digitalRead(ENC_A) << 1) | digitalRead(ENC_B);

  tftSPI.begin(TFT_SCK, TFT_MISO, TFT_MOSI, TFT_CS);
  tft.begin(4000000);
  tft.setRotation(1);
  tft.setTextWrap(false);

  needle.setPeriodHertz(50);
  needle.attach(SERVO_PIN, 500, 2400);

  showVenue();
}

void loop() {
  int movement = readEncoder();
  if (movement != 0) {
    // Wrap round, so turning past the last venue returns to the first
    venue = (venue + movement + VENUE_COUNT) % VENUE_COUNT;
    showVenue();
  }
}
