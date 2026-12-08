/*
 * screen.ino
 *
 * Purpose:
 * Draws the venue, the FAIR / FARE result and the live status on the TFT.
 *
 * Functionality:
 * - Top bar: start point and data status (LIVE, DEMO or OFFLINE).
 * - Venue name, a large FAIR (teal) or FARE (orange) box with the extra metres.
 * - The lift fault behind a FARE, or "Step-free route open".
 * - Controls hint at the bottom.
 *
 * Notes:
 * Colours keep white text above 4.5:1 contrast on both result boxes.
 */

#define NAVY 0x08A5
#define WHITE 0xFFFF
#define GREY 0xBDF7
#define TEAL 0x0534
#define ORANGE 0xFB45

void setupScreen() {
  tftSPI.begin(PIN_TFT_SCK, PIN_TFT_MISO, PIN_TFT_MOSI, PIN_TFT_CS);
  tft.begin(4000000);
  tft.setRotation(1);
  tft.setTextWrap(false);
  tft.fillScreen(NAVY);
}

void drawVenue() {
  const Venue& v = venues[venue];
  bool fare = isFare();
  LiftStatus status = liftStatus();

  tft.fillScreen(NAVY);

  // Top bar
  tft.setTextSize(1);
  tft.setTextColor(GREY);
  tft.setCursor(12, 12);
  tft.print("FROM STRATFORD");
  uint16_t statusColour = status == STATUS_LIVE ? TEAL : (status == STATUS_DEMO ? ORANGE : GREY);
  tft.fillRoundRect(240, 6, 70, 18, 4, statusColour);
  tft.setTextColor(status == STATUS_OFFLINE ? NAVY : WHITE);
  tft.setCursor(250, 11);
  tft.print(statusName(status));

  // Venue
  tft.setTextColor(WHITE);
  tft.setTextSize(3);
  tft.setCursor(12, 44);
  tft.print(v.name);

  // Result box
  tft.fillRoundRect(12, 88, 296, 70, 8, fare ? ORANGE : TEAL);
  tft.setTextSize(4);
  tft.setCursor(28, 106);
  tft.print(fare ? "FARE" : "FAIR");
  tft.setTextSize(2);
  tft.setCursor(170, 114);
  tft.printf("+%d m", currentGap());

  // Why
  tft.setTextSize(1);
  tft.setCursor(12, 172);
  if (routeAffected()) {
    tft.setTextColor(ORANGE);
    tft.print("LIFT OUT: ");
    tft.setTextColor(WHITE);
    tft.print(demoMode ? "Stratford (demo)" : liftMessage);
  } else if (status == STATUS_OFFLINE) {
    tft.setTextColor(GREY);
    tft.print("No live lift data: showing usual routes");
  } else {
    tft.setTextColor(WHITE);
    tft.print("Step-free route open");
  }

  // Controls
  tft.setTextColor(GREY);
  tft.setCursor(12, 222);
  tft.print("TURN: VENUE   PRESS: TICKET   HOLD: DEMO");
}
