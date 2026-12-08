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
 *
 * Notes:
 * The buzzer has its own LEDC channel (2, so timer 1). tone() picked the
 * channel next to the servo's, which shares its 50 Hz timer, so each beep
 * changed the servo's frequency and the needle jumped.
 */

#define BUZZER_CH 2

void setupSound() {
  ledcAttachChannel(PIN_BUZZER, 2000, 10, BUZZER_CH);
  ledcWriteTone(PIN_BUZZER, 0);
}

void beep(int freq, int ms) {
  ledcWriteTone(PIN_BUZZER, freq);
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

void modeSound(bool on) {
  int freq = on ? 1500 : 500;
  beep(freq, 80);
  delay(60);
  beep(freq, 80);
}
