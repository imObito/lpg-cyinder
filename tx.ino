/*
 * CYLINDER GUARD — Master ESP32 Telemetry Firmware (tx.ino)
 * =========================================================
 * Hardware Pin Assignments (Preserved):
 *   - MQ-6 Gas Sensor (Analog Out) : GPIO 34
 *   - DHT11 (Temp & Humidity)      : GPIO 4
 *   - HX711 Load Cell DT           : GPIO 18
 *   - HX711 Load Cell SCK          : GPIO 19
 *   - BMP280 Pressure Sensor       : DISABLED (Sensor unavailable — uses AVG/NOMINAL fallback)
 *
 * Optional Hardware (set flags to 1 only if physically connected):
 *   - I2C LCD 16x2 (SDA=21, SCL=22): ENABLE_LCD
 *   - Blynk Cloud Telemetry        : ENABLE_BLYNK
 *
 * HTTP API (Port 80):
 *   - GET  /status     -> {"temp":28.4,"hum":55.0,"pressure":126.0,"pressureSource":"AVG_NOMINAL","weight":14200.5,"gas":420,"threshold":1800,"alert":false,"sensors":{...}}
 *   - GET  /api/data   -> Legacy alias for /status
 *   - POST /config     -> Runtime JSON config update (threshold, calibrationFactor, avgPressure, pressureJitter, tare)
 *   - OPTIONS *        -> CORS preflight
 *
 * Safety & Reliability:
 *   - Non-blocking Wi-Fi reconnection (no blocking loops)
 *   - Non-blocking sensor sampling interval
 *   - Graceful NaN/Infinity guards on DHT11 and HX711 reads
 *   - Sends TCP alert commands ("BUZZER_ON" / "BUZZER_OFF") directly to Slave ESP32
 *     so local leak protection remains active even if the dashboard/backend is offline.
 */

#include <WiFi.h>
#include <WebServer.h>
#include "HX711.h"
#include "DHT.h"

#define ENABLE_LCD   0
#define ENABLE_BLYNK 0

#if ENABLE_LCD
  #include <Wire.h>
  #include <LiquidCrystal_I2C.h>
  LiquidCrystal_I2C lcd(0x27, 16, 2);
#endif

// ==================== USER CONFIGURATION ====================
// Replace with your Wi-Fi network credentials and Slave ESP32 IP before flashing.
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SLAVE_IP      = "192.168.1.50";
const uint16_t SLAVE_PORT = 80;

// ==================== PIN DEFINITIONS ====================
#define MQ_PIN            34  // MQ-6 Gas Sensor analog input (ADC1_CH6)
#define DHTPIN            4   // DHT11 temperature & humidity data pin
#define DHTTYPE           DHT11
#define LOADCELL_DOUT_PIN 18  // HX711 DT
#define LOADCELL_SCK_PIN  19  // HX711 SCK

// ==================== DEFAULT PARAMETERS ====================
int   gasThreshold        = 1800;     // Default MQ-6 ADC alert threshold
float calibrationFactor   = 420.0f;   // HX711 calibration factor (counts per gram)
float tareOffsetGrams     = 0.0f;     // Extra software tare offset (grams)
float avgPressureValue    = 126.0f;   // Fallback display value (126 or 1013.2 hPa)
bool  pressureJitterOn    = false;    // Optional ±0.2 jitter for fallback display

// Safe fallback defaults when a sensor fails to read
const float DEFAULT_TEMP_C = 28.0f;
const float DEFAULT_HUM_PC = 55.0f;

// Timing intervals (non-blocking)
const unsigned long SENSOR_INTERVAL_MS     = 1000;
const unsigned long WIFI_RETRY_INTERVAL_MS = 10000;
const unsigned long SLAVE_SYNC_INTERVAL_MS = 2000;
const unsigned long LCD_SWAP_INTERVAL_MS   = 2500;
const uint32_t      SLAVE_TCP_TIMEOUT_MS   = 800;

// ==================== OBJECTS & STATE ====================
DHT dht(DHTPIN, DHTTYPE);
HX711 scale;
WebServer server(80);

float currentTemp     = DEFAULT_TEMP_C;
float currentHum      = DEFAULT_HUM_PC;
float currentPressure = 126.0f;
float currentWeight   = 0.0f;
int   currentGas      = 0;

bool gasAlertActive   = false;
bool lastSentAlert    = false;
bool hasSentInitial   = false;
bool dhtOk            = false;
bool hx711Ok          = false;
bool serverStarted    = false;

unsigned long lastSensorMs    = 0;
unsigned long lastWifiRetryMs = 0;
unsigned long lastSlaveSyncMs = 0;
unsigned long lastLcdSwapMs   = 0;
int lcdScreen = 0;

// ==================== HELPERS ====================
static float safeFloat(float v, float fallback) {
  if (isnan(v) || isinf(v)) return fallback;
  return v;
}

static void addCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

// Lightweight JSON key parsers (no external ArduinoJson dependency required)
static bool extractJsonFloat(const String& body, const char* key, float& outVal) {
  String token = String("\"") + key + "\"";
  int idx = body.indexOf(token);
  if (idx < 0) return false;
  int colon = body.indexOf(':', idx + token.length());
  if (colon < 0) return false;
  int start = colon + 1;
  while (start < (int)body.length() && (body[start] == ' ' || body[start] == '\t')) start++;
  int end = start;
  while (end < (int)body.length() && (isDigit(body[end]) || body[end] == '.' || body[end] == '-')) end++;
  if (end == start) return false;
  float parsed = body.substring(start, end).toFloat();
  if (isnan(parsed) || isinf(parsed)) return false;
  outVal = parsed;
  return true;
}

static bool extractJsonBool(const String& body, const char* key, bool& outVal) {
  String token = String("\"") + key + "\"";
  int idx = body.indexOf(token);
  if (idx < 0) return false;
  int colon = body.indexOf(':', idx + token.length());
  if (colon < 0) return false;
  String tail = body.substring(colon + 1);
  tail.trim();
  if (tail.startsWith("true")) {
    outVal = true;
    return true;
  }
  if (tail.startsWith("false")) {
    outVal = false;
    return true;
  }
  return false;
}

static float computeFallbackPressure() {
  float val = safeFloat(avgPressureValue, 126.0f);
  if (pressureJitterOn) {
    // Subtle deterministic-safe ±0.2 jitter
    long r = random(-20, 21); // -0.20 to +0.20
    val += (float)r / 100.0f;
  }
  return safeFloat(val, 126.0f);
}

static String buildStatusJson() {
  String json = "{";
  json += "\"temp\":" + String(safeFloat(currentTemp, DEFAULT_TEMP_C), 1) + ",";
  json += "\"hum\":" + String(safeFloat(currentHum, DEFAULT_HUM_PC), 1) + ",";
  json += "\"pressure\":" + String(safeFloat(currentPressure, 126.0f), 1) + ",";
  json += "\"pressureSource\":\"AVG_NOMINAL\",";
  json += "\"weight\":" + String(safeFloat(currentWeight, 0.0f), 1) + ",";
  json += "\"gas\":" + String(currentGas) + ",";
  json += "\"threshold\":" + String(gasThreshold) + ",";
  json += "\"alert\":" + String(gasAlertActive ? "true" : "false") + ",";
  json += "\"calibrationFactor\":" + String(calibrationFactor, 2) + ",";
  json += "\"pressureJitter\":" + String(pressureJitterOn ? "true" : "false") + ",";
  json += "\"uptimeMs\":" + String(millis()) + ",";
  json += "\"sensors\":{";
  json += "\"dhtOk\":" + String(dhtOk ? "true" : "false") + ",";
  json += "\"hx711Ok\":" + String(hx711Ok ? "true" : "false") + ",";
  json += "\"bmp280\":\"unavailable\"";
  json += "}}";
  return json;
}

// ==================== SLAVE COMMUNICATION ====================
static void sendCommandToSlave(const char* cmd) {
  if (WiFi.status() != WL_CONNECTED) return;
  WiFiClient client;
  client.setTimeout(SLAVE_TCP_TIMEOUT_MS);
  if (client.connect(SLAVE_IP, SLAVE_PORT, SLAVE_TCP_TIMEOUT_MS)) {
    client.println(cmd);
    client.flush();
    client.stop();
    Serial.printf("[SLAVE] Sent command: %s\n", cmd);
  } else {
    Serial.printf("[SLAVE] Unreachable at %s:%u\n", SLAVE_IP, SLAVE_PORT);
  }
}

// ==================== HTTP HANDLERS ====================
static void handleOptions() {
  addCorsHeaders();
  server.send(204);
}

static void handleStatus() {
  addCorsHeaders();
  server.send(200, "application/json", buildStatusJson());
}

static void handleConfigUpdate() {
  addCorsHeaders();
  if (!server.hasArg("plain")) {
    server.send(400, "application/json", "{\"error\":\"Missing JSON request body\"}");
    return;
  }
  String body = server.arg("plain");
  if (body.length() > 1024) {
    server.send(413, "application/json", "{\"error\":\"Payload too large\"}");
    return;
  }

  float numVal = 0.0f;
  bool boolVal = false;
  bool updated = false;

  if (extractJsonFloat(body, "threshold", numVal) && numVal >= 100 && numVal <= 4095) {
    gasThreshold = (int)numVal;
    updated = true;
  }
  if (extractJsonFloat(body, "calibrationFactor", numVal) && numVal != 0.0f && fabs(numVal) <= 100000.0f) {
    calibrationFactor = numVal;
    scale.set_scale(calibrationFactor);
    updated = true;
  }
  if (extractJsonFloat(body, "tareOffsetGrams", numVal) && fabs(numVal) <= 50000.0f) {
    tareOffsetGrams = numVal;
    updated = true;
  }
  if (extractJsonFloat(body, "avgPressure", numVal) && numVal >= 0.0f && numVal <= 2000.0f) {
    avgPressureValue = numVal;
    updated = true;
  }
  if (extractJsonBool(body, "pressureJitter", boolVal)) {
    pressureJitterOn = boolVal;
    updated = true;
  }
  if (extractJsonBool(body, "tare", boolVal) && boolVal && scale.is_ready()) {
    scale.tare();
    tareOffsetGrams = 0.0f;
    updated = true;
  }

  if (!updated) {
    server.send(400, "application/json", "{\"error\":\"No valid configuration fields provided\"}");
    return;
  }

  currentPressure = computeFallbackPressure();
  gasAlertActive = (currentGas >= gasThreshold);
  server.send(200, "application/json", buildStatusJson());
}

static void handleNotFound() {
  addCorsHeaders();
  if (server.method() == HTTP_OPTIONS) {
    server.send(204);
    return;
  }
  server.send(404, "application/json", "{\"error\":\"Endpoint not found\"}");
}

// ==================== SENSOR ACQUISITION ====================
static void readSensors() {
  // MQ-6 Gas Sensor (raw 12-bit ADC: 0..4095)
  int rawGas = analogRead(MQ_PIN);
  currentGas = constrain(rawGas, 0, 4095);

  // DHT11 (guarded against NaN / Infinity)
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (!isnan(t) && !isinf(t) && t > -40.0f && t < 125.0f) {
    currentTemp = t;
    dhtOk = true;
  } else {
    dhtOk = false;
  }
  if (!isnan(h) && !isinf(h) && h >= 0.0f && h <= 100.0f) {
    currentHum = h;
  } else {
    dhtOk = false;
  }

  // HX711 Load Cell (grams, non-blocking check)
  if (scale.is_ready()) {
    float w = scale.get_units(3) - tareOffsetGrams;
    if (!isnan(w) && !isinf(w)) {
      currentWeight = (w < 0.0f) ? 0.0f : w;
      hx711Ok = true;
    } else {
      hx711Ok = false;
    }
  } else {
    hx711Ok = false;
  }

  // BMP280 disabled -> fallback AVG / NOMINAL value only
  currentPressure = computeFallbackPressure();

  // Evaluate leak alert condition
  gasAlertActive = (currentGas >= gasThreshold);
}

#if ENABLE_LCD
static void updateLcd() {
  lcd.clear();
  if (gasAlertActive) {
    lcd.setCursor(0, 0);
    lcd.print("!! GAS ALERT !!");
    lcd.setCursor(0, 1);
    lcd.print("ADC: ");
    lcd.print(currentGas);
  } else if (lcdScreen == 0) {
    lcd.setCursor(0, 0);
    lcd.print("T:");
    lcd.print(currentTemp, 1);
    lcd.print("C H:");
    lcd.print(currentHum, 0);
    lcd.print("%");
    lcd.setCursor(0, 1);
    lcd.print("P(AVG):");
    lcd.print(currentPressure, 1);
    lcdScreen = 1;
  } else {
    lcd.setCursor(0, 0);
    lcd.print("Wt:");
    lcd.print(currentWeight, 0);
    lcd.print("g");
    lcd.setCursor(0, 1);
    lcd.print("Gas ADC:");
    lcd.print(currentGas);
    lcdScreen = 0;
  }
}
#endif

// ==================== WIFI MANAGEMENT (NON-BLOCKING) ====================
static void maintainWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!serverStarted) {
      server.begin();
      serverStarted = true;
      Serial.print("[WIFI] Master TX connected. IP: ");
      Serial.println(WiFi.localIP());
    }
    return;
  }

  if (serverStarted) {
    serverStarted = false;
    Serial.println("[WIFI] Disconnected — retrying non-blocking...");
  }

  unsigned long now = millis();
  if (now - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS) {
    lastWifiRetryMs = now;
    WiFi.disconnect(false);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

// ==================== SETUP & LOOP ====================
void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  pinMode(MQ_PIN, INPUT);
  randomSeed(esp_random());

  dht.begin();

  scale.begin(LOADCELL_DOUT_PIN, LOADCELL_SCK_PIN);
  scale.set_scale(calibrationFactor);
  if (scale.wait_ready_timeout(500)) {
    scale.tare();
    hx711Ok = true;
  } else {
    hx711Ok = false;
    Serial.println("[HX711] Load cell not ready at boot — continuing safely.");
  }

#if ENABLE_LCD
  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Cylinder Guard");
  lcd.setCursor(0, 1);
  lcd.print("Master TX Ready");
#endif

  // Configure HTTP routes
  server.on("/status",   HTTP_GET,     handleStatus);
  server.on("/status",   HTTP_OPTIONS, handleOptions);
  server.on("/api/data", HTTP_GET,     handleStatus);
  server.on("/api/data", HTTP_OPTIONS, handleOptions);
  server.on("/config",   HTTP_POST,    handleConfigUpdate);
  server.on("/config",   HTTP_OPTIONS, handleOptions);
  server.onNotFound(handleNotFound);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiRetryMs = millis();

  Serial.println("[BOOT] Cylinder Guard Master TX initialized (BMP280 disabled: AVG/NOMINAL fallback).");
}

void loop() {
  maintainWifi();

  if (serverStarted) {
    server.handleClient();
  }

  unsigned long now = millis();

  if (now - lastSensorMs >= SENSOR_INTERVAL_MS) {
    lastSensorMs = now;
    readSensors();

    // Immediate Slave notification on alert state transitions, plus periodic heartbeat
    if (!hasSentInitial || gasAlertActive != lastSentAlert || (now - lastSlaveSyncMs >= SLAVE_SYNC_INTERVAL_MS)) {
      lastSlaveSyncMs = now;
      lastSentAlert = gasAlertActive;
      hasSentInitial = true;
      sendCommandToSlave(gasAlertActive ? "BUZZER_ON" : "BUZZER_OFF");
    }
  }

#if ENABLE_LCD
  if (now - lastLcdSwapMs >= LCD_SWAP_INTERVAL_MS) {
    lastLcdSwapMs = now;
    updateLcd();
  }
#endif
}
