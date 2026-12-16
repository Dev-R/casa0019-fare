/*
 * screen.ino
 *
 * Purpose:
 * Draws the venue, the FAIR / FARE result and the data status on the TFT.
 *
 * Functionality:
 * - Fixed parts (start point, controls hint) are drawn once.
 * - Until a venue is chosen, a start screen says YOU ARE HERE and asks the
 *   visitor to turn the dial.
 * - drawView() repaints only the parts whose content changed, so turning
 *   the dial does not flash the whole screen.
 * - Top right badge: LIVE, DEMO or OFFLINE.
 * - Result box: FAIR or FARE with the extra metres, then the reason in words.
 *   A station lift fault or a park closure notice takes the reason lines.
 *
 * Notes:
 * - Nothing the visitor has to read is smaller than text size 2 (12 x 16 px).
 * - Fill colours are chosen for white text: contrast 6.3:1 on the teal and
 *   5.7:1 on the orange (WCAG AA needs 4.5:1). Check again if they change.
 * - The result is never colour alone: the word, the metres, the needle and
 *   the tune all carry it.
 * - Screen is 320 x 240 in rotation 3 (rotation 1 turned 180 degrees, as
 *   the panel sits upside down in the enclosure). Size 2 text fits 24 characters
 *   between the 12 px margins.
 */

const uint16_t NAVY = 0x08A5;    // background
const uint16_t WHITE = 0xFFFF;
const uint16_t GREY = 0xBDF7;    // secondary text on navy
const uint16_t TEAL = 0x036D;    // FAIR and LIVE, rgb(0, 108, 104)
const uint16_t ORANGE = 0xB220;  // FARE and DEMO, rgb(176, 68, 0)

const int MARGIN = 12;

void setupScreen() {
  tftSPI.begin(PIN_TFT_SCK, PIN_TFT_MISO, PIN_TFT_MOSI, PIN_TFT_CS);
  tft.begin(4000000);
  tft.setRotation(3);  // panel is mounted upside down: rotation 1 turned 180 degrees
  tft.setTextWrap(false);

  // Fixed parts
  tft.fillScreen(NAVY);
  tft.setTextSize(2);
  tft.setTextColor(GREY);
  tft.setCursor(MARGIN, 8);
  tft.print("PUDDING MILL LN");
  tft.setCursor(MARGIN, 216);
  tft.print("Turn: venue");
  tft.setCursor(152, 216);
  tft.print("Press: ticket");
}

// Repaint the parts of the screen that differ between old and now
void drawView(const View& now, const View& old) {
  // Everything below the header changes when the start screen comes or goes
  bool all = old.venue < 0;

  if (old.venue == NOT_DRAWN || now.status != old.status) {
    drawBadge(now.status);
  }
  if (now.venue == NO_VENUE) {
    if (old.venue != NO_VENUE) {
      drawStart();
    }
    return;
  }
  if (old.venue == NO_VENUE) {
    tft.fillRect(0, 34, 320, 176, NAVY);  // wipe the start screen
  }
  if (all || now.venue != old.venue) {
    drawName(venues[now.venue].name);
  }
  if (all || now.gap != old.gap || now.fare != old.fare) {
    drawResult(now.fare, now.gap);
  }
  drawReason(now);
}

// Shown at power-on, until the dial is turned
void drawStart() {
  tft.fillRect(0, 34, 320, 176, NAVY);
  tft.fillRoundRect(MARGIN, 44, 296, 78, 8, TEAL);
  tft.setTextColor(WHITE);
  tft.setTextSize(3);
  tft.setCursor(52, 54);
  tft.print("YOU ARE HERE");
  tft.setTextSize(2);
  tft.setCursor(58, 92);
  tft.print("Pudding Mill Lane");
  tft.setCursor(34, 140);
  tft.print("Turn the dial to pick");
  tft.setCursor(88, 164);
  tft.print("a park venue");
}

void drawBadge(LiftStatus status) {
  uint16_t fill = status == STATUS_LIVE ? TEAL : (status == STATUS_DEMO ? ORANGE : GREY);
  tft.fillRoundRect(216, 4, 92, 24, 4, fill);
  tft.setTextSize(2);
  tft.setTextColor(status == STATUS_OFFLINE ? NAVY : WHITE);
  // Centre the word in the badge (each character is 12 px wide)
  const char* word = statusName(status);
  tft.setCursor(216 + (92 - (int)strlen(word) * 12) / 2, 8);
  tft.print(word);
}

void drawName(const char* name) {
  tft.fillRect(0, 38, 320, 28, NAVY);
  tft.setTextSize(3);
  tft.setTextColor(WHITE);
  tft.setCursor(MARGIN, 40);
  tft.print(name);
}

void drawResult(bool fare, int gap) {
  tft.fillRoundRect(MARGIN, 76, 296, 70, 8, fare ? ORANGE : TEAL);
  tft.setTextColor(WHITE);
  tft.setTextSize(4);
  tft.setCursor(28, 95);
  tft.print(fare ? "FARE" : "FAIR");
  // Metres on top, walking minutes under them (the gauge face is in minutes)
  tft.setTextSize(3);
  tft.setCursor(172, 84);
  tft.printf("+%d m", gap);
  tft.setCursor(172, 116);
  tft.printf("+%d min", gapMinutes(gap));
}

// Two lines that say why, in plain words
void drawReason(const View& now) {
  const Venue& v = venues[now.venue];
  char line1[25] = "";
  char note2[25] = "";
  const char* line2 = "";
  uint16_t line2Colour = GREY;

  if (now.affected) {
    snprintf(line1, sizeof(line1), "Lift out: %s", v.liftName);
    line2 = now.status == STATUS_DEMO ? "Demo fault, not real" : "Backup route in use";
  } else if (now.alert == ALERT_STATION) {
    snprintf(line1, sizeof(line1), "Station lift is out");
    line2 = "Pudding Mill Lane DLR";
  } else if (now.alert == ALERT_CLOSURE) {
    // Split the notice over two lines at the last space that fits
    int length = strlen(closureNote);
    int cut = length;
    if (length > 24) {
      cut = 24;
      while (cut > 0 && closureNote[cut] != ' ') cut--;
      if (cut == 0) cut = 24;
    }
    snprintf(line1, sizeof(line1), "%.*s", cut, closureNote);
    snprintf(note2, sizeof(note2), "%s", closureNote + cut + (closureNote[cut] == ' ' ? 1 : 0));
    line2 = note2;
  } else if (now.status == STATUS_OFFLINE) {
    snprintf(line1, sizeof(line1), "No live lift data");
    line2 = "Showing usual routes";
  } else if (now.gap > 0) {
    snprintf(line1, sizeof(line1), "Step-free way is longer");
  } else {
    snprintf(line1, sizeof(line1), "Step-free way is the");
    line2 = "most direct route";
    line2Colour = WHITE;  // one sentence over two lines
  }

  tft.fillRect(0, 154, 320, 40, NAVY);
  tft.setTextSize(2);
  tft.setTextColor(WHITE);
  tft.setCursor(MARGIN, 156);
  tft.print(line1);
  tft.setTextColor(line2Colour);
  tft.setCursor(MARGIN, 176);
  tft.print(line2);
}
