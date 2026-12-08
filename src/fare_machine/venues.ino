/*
 * venues.ino
 *
 * Purpose:
 * Holds the venue table and decides FAIR or FARE for the chosen venue.
 *
 * Functionality:
 * - Each venue has the extra metres of its step-free route, the station
 *   whose lift that route needs, and the backup route's extra metres.
 * - If that lift is reported out (live or DEMO), the backup gap is used.
 * - OFFLINE (no lift news) falls back to the usual routes and says so.
 *
 * Notes:
 * Distances are illustrative (from the 1 Dec routing test) until the site
 * walk; replace this table with the checked route table.
 */

const Venue venues[] = {
  { "Aquatics Centre", "aquatics", 0, "HUBSRA", 241 },
  { "Copper Box Arena", "copperbox", 136, "", 136 },
  { "London Stadium", "stadium", 0, "HUBSRA", 190 },
};

int venueCount() {
  return sizeof(venues) / sizeof(venues[0]);
}

// Is this station's lift reported out right now?
bool liftIsOut(const char* station) {
  if (station[0] == '\0') {
    return false;
  }
  if (demoMode && strcmp(station, DEMO_STATION) == 0) {
    return true;
  }
  return liftStatus() == STATUS_LIVE && strstr(liftsOut, station) != nullptr;
}

bool routeAffected() {
  return liftIsOut(venues[venue].lift);
}

int currentGap() {
  return routeAffected() ? venues[venue].faultGap : venues[venue].gap;
}

bool isFare() {
  return currentGap() > 0;
}

LiftStatus liftStatus() {
  if (demoMode) {
    return STATUS_DEMO;
  }
  if (lastLiftMs == 0 || liftDataError || millis() - lastLiftMs > STALE_MS) {
    return STATUS_OFFLINE;
  }
  return STATUS_LIVE;
}

const char* statusName(LiftStatus s) {
  if (s == STATUS_LIVE) return "LIVE";
  if (s == STATUS_DEMO) return "DEMO";
  return "OFFLINE";
}
