/*
 * sound.ino
 *
 * Purpose:
 * Gives every action a sound, so the result does not rely on the screen.
 *
 * Functionality:
 * - A short tick per dial click.
 * - Rising notes for FAIR, falling notes for FARE.
 * - A high double beep when DEMO turns on, a low one when it turns off.
 * - One long low note when PRINT is pressed before a venue is chosen.
 *
 * Notes:
 * The buzzer has its own LEDC channel (2, so timer 1). tone() picked the
 * channel next to the servo's, which shares its 50 Hz timer, so each beep
 * changed the servo's frequency and the needle jumped.
 * The notes are short blocking delays (under half a second in total); the
 * encoder is on interrupts, so no click is lost while they play.
 */

const int BUZZER_CHANNEL = 2;

void setupSound() {
  ledcAttachChannel(PIN_BUZZER, 2000, 10, BUZZER_CHANNEL);
  ledcWriteTone(PIN_BUZZER, 0);
}

void beep(int frequency, int ms) {
  ledcWriteTone(PIN_BUZZER, frequency);
  delay(ms);
  ledcWriteTone(PIN_BUZZER, 0);
}

void clickSound() {
  beep(2000, 15);
}

void resultSound(bool fare) {
  if (fare) {
    beep(880, 150);
    delay(30);
    beep(440, 250);
  } else {
    beep(660, 150);
    delay(30);
    beep(880, 250);
  }
}

// PRINT pressed with nothing to print
void errorSound() {
  beep(220, 300);
}

void modeSound(bool on) {
  int frequency = on ? 1500 : 500;
  beep(frequency, 80);
  delay(60);
  beep(frequency, 80);
}
