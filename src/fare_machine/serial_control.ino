/*
 * serial_control.ino
 *
 * Purpose:
 * Lets whoever builds the machine move the needle from the Serial Monitor,
 * to fit the pointer on the servo shaft and line it up with the dial face.
 *
 * Functionality:
 * Type a command and press Enter (Serial Monitor at 115200, line ending
 * "Newline" or "Both NL & CR"):
 * - help        list the commands
 * - 0 to 180    move the needle to that angle and hold it there
 * - +10 or -10  turn the needle 10 degrees from where it is (any number works,
 *               for example +1 for fine adjustment)
 * - fair        hold the needle at FAIR (ANGLE_FAIR)
 * - fare        hold the needle at FARE (ANGLE_FARE)
 * - mid         hold the needle half way
 * - reset       hold the needle at 90 degrees, the middle of the servo's travel,
 *               a safe place to start fitting the pointer
 * - gap N       hold the needle where N extra metres would point
 * - +N min      hold the needle where N extra minutes would point, for
 *               example "+30 min" (also "min 30"); MAX_MINUTES is full scale
 * - sweep       move slowly from FAIR to FARE and back, then hold at FAIR
 * - pulse A B  re-attach the servo with pulse widths A and B in microseconds
 *               (400 to 2600; the default is 500 2400) to test whether this
 *               servo turns further. A wider pair turns it further but can
 *               push it against its end stops: go up in steps of 50 and stop
 *               as soon as it buzzes or heats.
 * - auto        give the needle back to the machine (shows the current venue)
 *
 * Notes:
 * - While a command holds the needle, the dial and live data still update
 *   the screen, but the needle stays put until "auto".
 * - Angles outside ANGLE_FAIR to ANGLE_FARE are allowed for fitting the
 *   pointer. Only within 5 degrees of 0 or 180 does it warn, because there
 *   the servo can press on its end stops: listen for buzzing and move away.
 * - Reading is non-blocking, so the machine keeps running while you type.
 */

String serialLine;

const int MAX_MINUTES = 30;  // minutes at full scale on the dial face (FARE end)

// Collect characters until Enter, then run the command
void checkSerialCommands() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (serialLine.length() > 0) {
        runSerialCommand(serialLine);
        serialLine = "";
      }
    } else if (serialLine.length() < 32) {
      serialLine += c;
    }
  }
}

void runSerialCommand(String command) {
  command.trim();
  command.toLowerCase();
  String spaced = command;  // keeps the spaces for "pulse A B"
  command.replace(" ", "");  // "+ 10" works like "+10"
  if (command.startsWith("gap") && command.length() > 3) {
    command = "gap " + command.substring(3);
  }

  if (command == "help" || command == "?") {
    Serial.println(F("Servo commands (replace N with a number): angle 0 to 180, for example 90 | +N, for example +10 | -N, for example -10 | gap N, for example gap 300 | +N min, for example +30 min | fair | fare | mid | reset | pulse A B, for example pulse 500 2500 | sweep | auto"));
  } else if (command == "fair") {
    holdNeedle(ANGLE_FAIR);
  } else if (command == "fare") {
    holdNeedle(ANGLE_FARE);
  } else if (command == "reset") {
    holdNeedle(90);
  } else if (command == "mid") {
    holdNeedle((ANGLE_FAIR + ANGLE_FARE) / 2);
  } else if (command.endsWith("min") || command.startsWith("min")) {
    // "+30min" or "min30" once the spaces are gone
    String digits = command;
    digits.replace("+", "");
    digits.replace("min", "");
    if (!isNumber(digits)) {
      Serial.println(F("servo: use +N min, for example +30 min"));
      return;
    }
    int minutes = constrain(digits.toInt(), 0, MAX_MINUTES);
    Serial.printf("servo: +%d min (full scale %d min)\n", minutes, MAX_MINUTES);
    holdNeedle(map(minutes, 0, MAX_MINUTES, ANGLE_FAIR, ANGLE_FARE));
  } else if (command.startsWith("gap ")) {
    int gap = constrain(command.substring(4).toInt(), 0, MAX_GAP);
    Serial.printf("servo: gap %d m\n", gap);
    holdNeedle(map(gap, 0, MAX_GAP, ANGLE_FAIR, ANGLE_FARE));
  } else if (command.startsWith("pulse")) {
    setPulse(spaced.substring(5));
  } else if (command == "sweep") {
    sweepNeedle();
  } else if (command == "auto") {
    needleManual = false;
    moveNeedle(shown.venue >= 0 ? shown.gap : 0);
    Serial.println(F("servo: back to automatic"));
  } else if ((command[0] == '+' || command[0] == '-') && isNumber(command.substring(1))) {
    int step = command.substring(1).toInt();
    int angle = needle.read() + (command[0] == '+' ? step : -step);
    holdNeedle(constrain(angle, 0, 180));
  } else if (isNumber(command)) {
    holdNeedle(command.toInt());
  } else {
    Serial.print(F("servo: unknown command '"));
    Serial.print(command);
    Serial.println(F("', type help"));
  }
}

// Move the needle to an angle and keep it there until "auto"
void holdNeedle(int angle) {
  if (angle < 0 || angle > 180) {
    Serial.println(F("servo: angle must be 0 to 180"));
    return;
  }
  needleManual = true;
  needle.write(angle);
  Serial.printf("servo: holding at %d degrees (FAIR %d, FARE %d), type auto to release\n",
                angle, ANGLE_FAIR, ANGLE_FARE);
  if (angle < 5 || angle > 175) {
    Serial.println(F("servo: close to the end stop, move away if it buzzes"));
  }
}

// Try other pulse widths, for example "500 2500", on the running servo
void setPulse(String args) {
  args.trim();
  int space = args.indexOf(' ');
  int low = args.substring(0, space).toInt();
  int high = space < 0 ? 0 : args.substring(space + 1).toInt();
  if (space < 0 || low < 400 || high > 2600 || low >= high) {
    Serial.println(F("servo: use pulse A B with 400 <= A < B <= 2600, for example pulse 500 2500"));
    return;
  }
  int angle = needle.read();
  needle.detach();
  needle.setPeriodHertz(50);
  needle.attach(PIN_SERVO, low, high);
  needleManual = true;
  needle.write(angle);
  Serial.printf("servo: pulse %d to %d us, holding at %d degrees. Stop at once if it buzzes\n",
                low, high, angle);
}

// Slow sweep across the dial face to check the pointer clears everything
void sweepNeedle() {
  needleManual = true;
  Serial.println(F("servo: sweeping FAIR -> FARE -> FAIR"));
  for (int a = ANGLE_FAIR; a <= ANGLE_FARE; a++) {
    needle.write(a);
    delay(15);
  }
  for (int a = ANGLE_FARE; a >= ANGLE_FAIR; a--) {
    needle.write(a);
    delay(15);
  }
  Serial.println(F("servo: holding at FAIR, type auto to release"));
}

bool isNumber(const String& text) {
  if (text.length() == 0) {
    return false;
  }
  for (unsigned int i = 0; i < text.length(); i++) {
    if (!isDigit(text[i])) {
      return false;
    }
  }
  return true;
}
