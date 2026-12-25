/*
 * CYLINDER GUARD — Slave ESP32 Safety & Motorized Valve Firmware (rx.ino)
 * =======================================================================
 * Hardware Pin Assignments (Preserved):
 *   - Relay              : GPIO 5   (HIGH = Tripped, LOW = Safe)
 *   - Active-LOW Buzzer  : GPIO 25  (LOW = ON, HIGH = OFF)
 *   - Red LED            : GPIO 13  (Tripped indicator)
 *   - Yellow LED         : GPIO 12  (Gas alert indicator)
 *   - Blue LED           : GPIO 14  (Safe indicator)
 *   - Manual Trip Button : GPIO 22  (INPUT_PULLUP to GND)
 *   - Manual Reset Button: GPIO 23  (INPUT_PULLUP to GND)
 *
 * Added L298N Motorized Valve Driver:
 *   - L298N IN1          : GPIO 26
 *   - L298N IN2          : GPIO 27
 *   - L298N ENA          : GPIO 33  (PWM/Enable — de-energized when stopped)
 *
 * Valve Position Note:
 *   There is NO physical limit switch or encoder feedback on the valve shaft.
 *   Therefore, firmware tracks COMMANDED state ("OPEN", "CLOSED", "MOVING", "UNKNOWN")
 *   and always reports "positionConfirmed": false. On boot, state starts as "UNKNOWN"
 *   and the valve is NOT automatically reopened.
 *
 * HTTP Control API (Port 80):
 *   - GET  /status       -> {"tripped":false,"gasAlert":false,"valve":"UNKNOWN","positionConfirmed":false,...}
 *   - POST /trip         -> Trigger emergency trip, latch relay/LED/buzzer, close valve
 *   - POST /reset        -> Verify gas-safe condition (409 if active gas alert), clear latch, open valve
 *   - POST /valve/open   -> Reject with 409 if tripped or gasAlert is active
 *   - POST /valve/close  -> Command motorized valve to close
 *   - POST /config       -> Update valveRunMs (500..10000 ms)
 *   - OPTIONS *          -> CORS preflight
 *
 * Legacy TCP compatibility (from Master ESP32):
 *   - "BUZZER_ON", "BUZZER_OFF", "TRIP", "RESET"
 *
 * Safety Priority:
 *   Physical emergency buttons (GPIO 22 / 23) ALWAYS operate even when Wi-Fi is disconnected.
 *   Software commands can NEVER override an active gas alert latch.
 */

#include <WiFi.h>
#include <WebServer.h>

// ==================== USER CONFIGURATION ====================
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// ==================== PIN DEFINITIONS ====================
#define BUZZER_PIN 25  // Active-LOW buzzer
#define RELAY_PIN  5   // Reversed relay logic (HIGH = Tripped, LOW = Safe)

#define LED_RED    13  // Tripped (latched)
#define LED_YELLOW 12  // Gas alert active
#define LED_BLUE   14  // Safe

#define BTN_TRIP   22  // Manual emergency trip (to GND)
#define BTN_RESET  23  // Manual reset (to GND)

// L298N Motor Driver
#define MOTOR_IN1  26
#define MOTOR_IN2  27
#define MOTOR_ENA  33

// Active-LOW buzzer states
#define BUZZER_ON_STATE   LOW
#define BUZZER_OFF_STATE  HIGH

// Reversed relay states
#define RELAY_TRIP_STATE  HIGH
#define RELAY_SAFE_STATE  LOW

// ==================== CONFIG & TIMING ====================
unsigned long VALVE_RUN_MS = 1500;           // Configurable motor run duration (ms)
const unsigned long DEBOUNCE_MS = 200;
const unsigned long WIFI_RETRY_INTERVAL_MS = 10000;

// ==================== VALVE STATE MACHINE ====================
enum ValveState {
  VALVE_UNKNOWN,
  VALVE_OPEN,
  VALVE_CLOSED,
  VALVE_MOVING
};

enum MotorTarget {
  TARGET_NONE,
  TARGET_OPEN,
  TARGET_CLOSE
};

ValveState  valveState  = VALVE_UNKNOWN;
MotorTarget motorTarget = TARGET_NONE;
unsigned long motorStartMs = 0;

// ==================== SAFETY STATE ====================
bool isTripped      = false;
bool gasAlertActive = false;

unsigned long lastTripPress   = 0;
unsigned long lastResetPress  = 0;
unsigned long lastWifiRetryMs = 0;
bool serverStarted = false;

WebServer httpServer(80);
WiFiServer tcpServer(8080); // Optional dedicated raw TCP port for Master alerts if needed

// ==================== HELPERS ====================
static const char* valveStateToStr(ValveState s) {
  switch (s) {
    case VALVE_OPEN:   return "OPEN";
    case VALVE_CLOSED: return "CLOSED";
    case VALVE_MOVING: return "MOVING";
    default:           return "UNKNOWN";
  }
}

static void addCorsHeaders() {
  httpServer.sendHeader("Access-Control-Allow-Origin", "*");
  httpServer.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  httpServer.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

static String buildStatusJson(const char* message = nullptr) {
  String json = "{";
  json += "\"tripped\":" + String(isTripped ? "true" : "false") + ",";
  json += "\"gasAlert\":" + String(gasAlertActive ? "true" : "false") + ",";
  json += "\"valve\":\"" + String(valveStateToStr(valveState)) + "\",";
  json += "\"positionConfirmed\":false,";
  json += "\"motorRunning\":" + String(valveState == VALVE_MOVING ? "true" : "false") + ",";
  json += "\"valveRunMs\":" + String(VALVE_RUN_MS) + ",";
  json += "\"uptimeMs\":" + String(millis());
  if (message != nullptr) {
    json += ",\"message\":\"" + String(message) + "\"";
  }
  json += "}";
  return json;
}

static void updateOutputs() {
  digitalWrite(RELAY_PIN,  isTripped ? RELAY_TRIP_STATE : RELAY_SAFE_STATE);
  digitalWrite(LED_RED,    isTripped ? HIGH : LOW);
  digitalWrite(BUZZER_PIN, (gasAlertActive || isTripped) ? BUZZER_ON_STATE : BUZZER_OFF_STATE);
  digitalWrite(LED_YELLOW, gasAlertActive ? HIGH : LOW);
  digitalWrite(LED_BLUE,   (!isTripped && !gasAlertActive) ? HIGH : LOW);
}

// ==================== NON-BLOCKING L298N MOTOR CONTROL ====================
static void stopMotor() {
  digitalWrite(MOTOR_ENA, LOW);
  digitalWrite(MOTOR_IN1, LOW);
  digitalWrite(MOTOR_IN2, LOW);
  if (motorTarget == TARGET_OPEN) {
    valveState = VALVE_OPEN;
  } else if (motorTarget == TARGET_CLOSE) {
    valveState = VALVE_CLOSED;
  }
  motorTarget = TARGET_NONE;
  Serial.printf("[VALVE] Motor stopped (de-energized). Commanded state: %s (unconfirmed)\n", valveStateToStr(valveState));
}

static void startValveClose() {
  if (valveState == VALVE_CLOSED && motorTarget == TARGET_NONE) return;
  if (motorTarget == TARGET_CLOSE) return;
  digitalWrite(MOTOR_IN1, HIGH);
  digitalWrite(MOTOR_IN2, LOW);
  digitalWrite(MOTOR_ENA, HIGH);
  motorTarget = TARGET_CLOSE;
  valveState = VALVE_MOVING;
  motorStartMs = millis();
  Serial.printf("[VALVE] Closing valve for %lu ms...\n", VALVE_RUN_MS);
}

static void startValveOpen() {
  // Firmware safety interlock: never open valve while tripped or gas alert is active
  if (isTripped || gasAlertActive) {
    Serial.println("[SAFETY] Refused valve open while tripped or gas alert is active.");
    return;
  }
  if (valveState == VALVE_OPEN && motorTarget == TARGET_NONE) return;
  if (motorTarget == TARGET_OPEN) return;
  digitalWrite(MOTOR_IN1, LOW);
  digitalWrite(MOTOR_IN2, HIGH);
  digitalWrite(MOTOR_ENA, HIGH);
  motorTarget = TARGET_OPEN;
  valveState = VALVE_MOVING;
  motorStartMs = millis();
  Serial.printf("[VALVE] Opening valve for %lu ms...\n", VALVE_RUN_MS);
}

static void serviceMotor() {
  if (valveState == VALVE_MOVING && (millis() - motorStartMs >= VALVE_RUN_MS)) {
    stopMotor();
  }
}

// ==================== SAFETY ACTIONS ====================
static void performTrip(bool fromGas, const char* source) {
  if (fromGas) {
    gasAlertActive = true;
  }
  isTripped = true;
  updateOutputs();
  startValveClose();
  Serial.printf("[SAFETY] TRIP from %s (gasAlert=%d)\n", source, gasAlertActive ? 1 : 0);
}

static bool performReset(const char* source) {
  // Never clear trip latch while gas alert is active
  if (gasAlertActive) {
    Serial.printf("[SAFETY] RESET REJECTED (%s): active gas alert present.\n", source);
    return false;
  }
  isTripped = false;
  updateOutputs();
  startValveOpen();
  Serial.printf("[SAFETY] RESET accepted (%s): relay safe, Blue LED ON, opening valve.\n", source);
  return true;
}

static bool extractJsonULong(const String& body, const char* key, unsigned long& outVal) {
  String token = String("\"") + key + "\"";
  int idx = body.indexOf(token);
  if (idx < 0) return false;
  int colon = body.indexOf(':', idx + token.length());
  if (colon < 0) return false;
  int start = colon + 1;
  while (start < (int)body.length() && (body[start] == ' ' || body[start] == '\t')) start++;
  int end = start;
  while (end < (int)body.length() && isDigit(body[end])) end++;
  if (end == start) return false;
  outVal = strtoul(body.substring(start, end).c_str(), nullptr, 10);
  return true;
}

// ==================== HTTP ROUTE HANDLERS ====================
static void handleOptions() {
  addCorsHeaders();
  httpServer.send(204);
}

static void handleStatus() {
  addCorsHeaders();
  httpServer.send(200, "application/json", buildStatusJson());
}

static void handleTrip() {
  addCorsHeaders();
  performTrip(false, "HTTP POST /trip");
  httpServer.send(200, "application/json", buildStatusJson("Emergency trip latched and valve closing commanded"));
}

static void handleReset() {
  addCorsHeaders();
  if (!performReset("HTTP POST /reset")) {
    httpServer.send(409, "application/json", buildStatusJson("Reset rejected: gas alert is still active"));
    return;
  }
  httpServer.send(200, "application/json", buildStatusJson("Trip latch cleared and valve opening commanded"));
}

static void handleValveOpen() {
  addCorsHeaders();
  if (gasAlertActive || isTripped) {
    httpServer.send(409, "application/json", buildStatusJson("Valve open rejected by safety interlock"));
    return;
  }
  if (valveState == VALVE_MOVING) {
    httpServer.send(409, "application/json", buildStatusJson("Valve motor is currently moving"));
    return;
  }
  startValveOpen();
  httpServer.send(200, "application/json", buildStatusJson("Valve open commanded (no position feedback sensor)"));
}

static void handleValveClose() {
  addCorsHeaders();
  if (valveState == VALVE_MOVING && motorTarget == TARGET_CLOSE) {
    httpServer.send(200, "application/json", buildStatusJson("Valve is already closing"));
    return;
  }
  startValveClose();
  httpServer.send(200, "application/json", buildStatusJson("Valve close commanded (no position feedback sensor)"));
}

static void handleConfig() {
  addCorsHeaders();
  if (!httpServer.hasArg("plain")) {
    httpServer.send(400, "application/json", "{\"error\":\"Missing JSON body\"}");
    return;
  }
  String body = httpServer.arg("plain");
  unsigned long ms = 0;
  if (extractJsonULong(body, "valveRunMs", ms) && ms >= 500 && ms <= 10000) {
    VALVE_RUN_MS = ms;
    httpServer.send(200, "application/json", buildStatusJson("Updated valve motor run duration"));
    return;
  }
  httpServer.send(400, "application/json", "{\"error\":\"valveRunMs must be between 500 and 10000\"}");
}

static void handleLegacyCmd(const String& cmd) {
  if (cmd == "BUZZER_ON") {
    performTrip(true, "Master TCP BUZZER_ON");
  } else if (cmd == "BUZZER_OFF") {
    gasAlertActive = false;
    updateOutputs();
    // NOTE: Do NOT automatically clear isTripped or reopen valve!
    Serial.println("[MASTER] Gas cleared (trip latch preserved until authorized reset).");
  } else if (cmd == "TRIP") {
    performTrip(false, "Master TCP TRIP");
  } else if (cmd == "RESET") {
    performReset("Master TCP RESET");
  }
}

static void handleNotFound() {
  addCorsHeaders();
  if (httpServer.method() == HTTP_OPTIONS) {
    httpServer.send(204);
    return;
  }
  httpServer.send(404, "application/json", "{\"error\":\"Endpoint not found\"}");
}

// ==================== HARDWARE BUTTONS (ALWAYS ACTIVE) ====================
static void serviceButtons() {
  unsigned long now = millis();

  if (digitalRead(BTN_TRIP) == LOW && (now - lastTripPress > DEBOUNCE_MS)) {
    lastTripPress = now;
    performTrip(false, "Hardware BTN_TRIP (GPIO 22)");
  }

  if (digitalRead(BTN_RESET) == LOW && (now - lastResetPress > DEBOUNCE_MS)) {
    lastResetPress = now;
    performReset("Hardware BTN_RESET (GPIO 23)");
  }
}

// ==================== WIFI MANAGEMENT (NON-BLOCKING) ====================
static void maintainWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!serverStarted) {
      httpServer.begin();
      tcpServer.begin();
      serverStarted = true;
      Serial.print("[WIFI] Slave RX connected. IP: ");
      Serial.println(WiFi.localIP());
    }
    return;
  }

  if (serverStarted) {
    serverStarted = false;
    Serial.println("[WIFI] Disconnected. Physical safety buttons remain active.");
  }

  unsigned long now = millis();
  if (now - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS) {
    lastWifiRetryMs = now;
    WiFi.disconnect(false);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

static void serviceLegacyTcp() {
  if (!serverStarted) return;
  WiFiClient client = tcpServer.available();
  if (!client) return;
  client.setTimeout(300);
  String line = client.readStringUntil('\n');
  line.trim();
  if (line.length() > 0 && line.length() < 64) {
    handleLegacyCmd(line);
  }
  client.stop();
}

// ==================== SETUP & LOOP ====================
void setup() {
  Serial.begin(115200);

  // Initialize safety outputs to safe idle states immediately
  digitalWrite(RELAY_PIN,  RELAY_SAFE_STATE);
  pinMode(RELAY_PIN, OUTPUT);

  digitalWrite(BUZZER_PIN, BUZZER_OFF_STATE);
  pinMode(BUZZER_PIN, OUTPUT);

  pinMode(LED_RED, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);

  // Initialize L298N de-energized (do NOT auto-open valve on reboot!)
  digitalWrite(MOTOR_ENA, LOW);
  digitalWrite(MOTOR_IN1, LOW);
  digitalWrite(MOTOR_IN2, LOW);
  pinMode(MOTOR_ENA, OUTPUT);
  pinMode(MOTOR_IN1, OUTPUT);
  pinMode(MOTOR_IN2, OUTPUT);

  // Manual buttons with internal pull-ups (active LOW to GND)
  pinMode(BTN_TRIP, INPUT_PULLUP);
  pinMode(BTN_RESET, INPUT_PULLUP);

  updateOutputs();

  // Register HTTP API routes
  httpServer.on("/status",      HTTP_GET,     handleStatus);
  httpServer.on("/status",      HTTP_OPTIONS, handleOptions);
  httpServer.on("/trip",        HTTP_POST,    handleTrip);
  httpServer.on("/trip",        HTTP_OPTIONS, handleOptions);
  httpServer.on("/reset",       HTTP_POST,    handleReset);
  httpServer.on("/reset",       HTTP_OPTIONS, handleOptions);
  httpServer.on("/valve/open",  HTTP_POST,    handleValveOpen);
  httpServer.on("/valve/open",  HTTP_OPTIONS, handleOptions);
  httpServer.on("/valve/close", HTTP_POST,    handleValveClose);
  httpServer.on("/valve/close", HTTP_OPTIONS, handleOptions);
  httpServer.on("/config",      HTTP_POST,    handleConfig);
  httpServer.on("/config",      HTTP_OPTIONS, handleOptions);
  httpServer.onNotFound(handleNotFound);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiRetryMs = millis();

  Serial.println("[BOOT] Cylinder Guard Slave RX ready (L298N valve UNKNOWN — manual buttons active).");
}

void loop() {
  serviceButtons();
  serviceMotor();
  maintainWifi();

  if (serverStarted) {
    httpServer.handleClient();
    serviceLegacyTcp();
  }
}
