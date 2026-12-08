// screen_v1_hello.ino
// Screen test v1: fills the 2.8" ILI9341 TFT with colours, then writes text.
// Needs two libraries (Library Manager): "Adafruit ILI9341" and "Adafruit GFX Library".
// Wiring (change the numbers below if your screen is soldered elsewhere):
//   VCC -> 3V3, GND -> GND, LED -> 3V3
//   SCK -> GPIO 12, SDI(MOSI) -> GPIO 11, SDO(MISO) -> GPIO 13,
//   CS -> GPIO 10, DC -> GPIO 8, RESET -> GPIO 9. The T_ touch pins are not used.

#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

const int TFT_SCK  = 12;
const int TFT_MOSI = 11;
const int TFT_MISO = 13;
const int TFT_CS   = 10;
const int TFT_DC   = 8;
const int TFT_RST  = 9;

Adafruit_ILI9341 tft(&SPI, TFT_DC, TFT_CS, TFT_RST);

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);
  SPI.begin(TFT_SCK, TFT_MISO, TFT_MOSI, TFT_CS);
  tft.begin();
  tft.setRotation(1);                        // landscape, 320 x 240
  Serial.println("screen started");
}

void loop() {
  tft.fillScreen(ILI9341_RED);   Serial.println("red");   delay(700);
  tft.fillScreen(ILI9341_GREEN); Serial.println("green"); delay(700);
  tft.fillScreen(ILI9341_BLUE);  Serial.println("blue");  delay(700);

  tft.fillScreen(ILI9341_BLACK);
  tft.setTextColor(ILI9341_WHITE);
  tft.setTextSize(4);
  tft.setCursor(20, 90);
  tft.println("FARE / FAIR");
  Serial.println("text");
  delay(2000);
}
