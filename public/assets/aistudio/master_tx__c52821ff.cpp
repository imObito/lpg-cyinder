// --- BLYNK CREDENTIALS ---
#define BLYNK_TEMPLATE_ID   "TMPL3gI7j0mKA"
#define BLYNK_TEMPLATE_NAME "Smart LPG Cylinder"
#define BLYNK_AUTH_TOKEN    "1scMcuQqH09zgikfLzjDsRlqjOtod_eX"

#include <WiFi.h>
#include <WebServer.h>
#include <BlynkSimpleEsp32.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "HX711.h"
#include "DHT.h"

// --- WIFI & SLAVE RECEIVER CONFIG ---
char ssid[] = "𝚂𝚑𝚊𝚜𝚑𝚒's A17";
char pass[] = "Shashikant12@";
const char* receiverIP = "10.39.143.128";

// --- SENSOR PINS ---
#define MQ_PIN            34  // MQ-6 Analog Out
#define DHTPIN            4   // DHT11 Data
#define DHTTYPE           DHT11
#define LOADCELL_DOUT_PIN 18  // HX711 DT
#define LOADCELL_SCK_PIN  19  // HX711 SCK
// I2C LCD: SDA = GPIO 21, SCL = GPIO 22

// --- ACTUATOR & INDICATOR PINS ---
#define MOTOR_IN1         26  // DC Motor Driver IN1
#define MOTOR_IN2         27  // DC Motor Driver IN2
#define BUZZER_PIN        25  // Active-LOW Buzzer
#define LED_RED           13  // Tripped / Valve Closed
#define LED_YELLOW        32  // Gas Alert Active
#define LED_BLUE          14  // System Safe

#define BUZZER_ON_STATE   LOW
#define BUZZER_OFF_STATE  HIGH

// --- THRESHOLDS & CALIBRATION ---
#define GAS_THRESHOLD      1800
#define CALIBRATION_FACTOR 420.0
#define AVG_PRESSURE_HPA   1013.2
#define MOTOR_RUN_MS       2000

// --- OBJECTS ---
LiquidCrystal_I2C lcd(0x27, 16, 2);
HX711 scale;
DHT dht(DHTPIN, DHTTYPE);
BlynkTimer timer;
WebServer webServer(80);

// --- LIVE TELEMETRY & STATE ---
float currentTemp     = 25.0;
float currentHum      = 50.0;
float currentPressure = AVG_PRESSURE_HPA;
float currentWeight   = 0.0;
int   currentGas      = 0;

bool gasAlertActive = false;
bool gasAlertSent   = false;
bool isTripped      = false;
bool manualTrip     = false;

bool motorRunning   = false;
unsigned long motorStartTime = 0;
int lcdScreen = 0;

// --- INDICATORS ---
void updateLocalIndicators() {
  digitalWrite(LED_RED, isTripped ? HIGH : LOW);
  digitalWrite(LED_YELLOW, gasAlertActive ? HIGH : LOW);
  digitalWrite(BUZZER_PIN, gasAlertActive ? BUZZER_ON_STATE : BUZZER_OFF_STATE);
  digitalWrite(LED_BLUE, (!isTripped && !gasAlertActive) ? HIGH : LOW);
}

// --- NON-BLOCKING DC MOTOR ---
void stopMotor() {
  digitalWrite(MOTOR_IN1, LOW);
  digitalWrite(MOTOR_IN2, LOW);
  motorRunning = false;
  Serial.println("MOTOR: Stopped");
}

void closeValveMotor() {
  digitalWrite(MOTOR_IN1, HIGH);
  digitalWrite(MOTOR_IN2, LOW);
  motorRunning = true;
  motorStartTime = millis();
  Serial.println("MOTOR: Closing valve (2s forward)...");
}

void openValveMotor() {
  digitalWrite(MOTOR_IN1, LOW);
  digitalWrite(MOTOR_IN2, HIGH);
  motorRunning = true;
  motorStartTime = millis();
  Serial.println("MOTOR: Reversing thread (2s reverse)...");
}

// --- SEND TCP COMMAND TO SLAVE ---
void sendToReceiver(String cmd) {
  WiFiClient client;
  if (client.connect(receiverIP, 80, 1500)) {
    client.println(cmd);
    client.stop();
  } else {
    Serial.println("WARN: Slave unreachable at " + String(receiverIP));
  }
}

// --- TRIP / RESET HELPERS ---
void triggerTrip(bool fromGas) {
  if (!fromGas) manualTrip = true;
  if (!isTripped) {
    isTripped = true;
    closeValveMotor();
  }
  sendToReceiver(fromGas ? "BUZZER_ON" : "TRIP");
  updateLocalIndicators();
}

void triggerReset() {
  manualTrip = false;
  if (!gasAlertActive) {
    if (isTripped) {
      isTripped = false;
      openValveMotor();
    }
    sendToReceiver("RESET");
    updateLocalIndicators();
  }
}

// --- BLYNK REMOTE CONTROL (V6) ---
BLYNK_WRITE(V6) {
  if (param.asInt() == 1) triggerTrip(false);
  else triggerReset();
}

// --- WEB DASHBOARD API (CORS ENABLED) ---
void sendCorsHeaders() {
  webServer.sendHeader("Access-Control-Allow-Origin", "*");
  webServer.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  webServer.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleApiData() {
  sendCorsHeaders();
  String json = "{";
  json += "\"temp\":" + String(currentTemp, 1) + ",";
  json += "\"humidity\":" + String(currentHum, 0) + ",";
  json += "\"pressure\":" + String(currentPressure, 1) + ",";
  json += "\"weight\":" + String(currentWeight, 1) + ",";
  json += "\"gas\":" + String(currentGas) + ",";
  json += "\"threshold\":" + String(GAS_THRESHOLD) + ",";
  json += "\"gasAlert\":" + String(gasAlertActive ? "true" : "false") + ",";
  json += "\"isTripped\":" + String(isTripped ? "true" : "false") + ",";
  json += "\"valveClosed\":" + String(isTripped ? "true" : "false") + ",";
  json += "\"slaveIp\":\"" + String(receiverIP) + "\"";
  json += "}";
  webServer.send(200, "application/json", json);
}

void handleApiTrip() {
  sendCorsHeaders();
  triggerTrip(false);
  webServer.send(200, "application/json", "{\"status\":\"tripped\"}");
}

void handleApiReset() {
  sendCorsHeaders();
  triggerReset();
  webServer.send(200, "application/json", "{\"status\":\"reset\"}");
}

// --- SENSOR, BLYNK & LCD LOOP (2s) ---
void readAndSendSensors() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  currentTemp = isnan(t) ? 25.0 : t;
  currentHum  = isnan(h) ? 50.0 : h;
  currentPressure = AVG_PRESSURE_HPA;
  currentGas  = analogRead(MQ_PIN);

  if (scale.is_ready()) {
    float w = scale.get_units(5);
    currentWeight = (w < 0) ? 0 : w;
  }

  Blynk.virtualWrite(V0, currentTemp);
  Blynk.virtualWrite(V2, currentHum);
  Blynk.virtualWrite(V3, currentPressure);
  Blynk.virtualWrite(V4, currentWeight);
  Blynk.virtualWrite(V5, currentGas);

  gasAlertActive = (currentGas > GAS_THRESHOLD);

  if (gasAlertActive) {
    triggerTrip(true);
    if (!gasAlertSent) {
      Blynk.logEvent("gas_alert", "Danger! Gas leakage detected! Level: " + String(currentGas));
      gasAlertSent = true;
    }
  } else if (manualTrip) {
    sendToReceiver("TRIP");
  } else {
    sendToReceiver("BUZZER_OFF");
    if (isTripped) {
      isTripped = false;
      openValveMotor();
    }
    gasAlertSent = false;
  }

  updateLocalIndicators();

  // LCD Update
  lcd.clear();
  if (gasAlertActive) {
    lcd.setCursor(0, 0); lcd.print("!! GAS LEAK !!");
    lcd.setCursor(0, 1); lcd.print("ADC Level: "); lcd.print(currentGas);
  } else if (isTripped) {
    lcd.setCursor(0, 0); lcd.print("!! TRIPPED !!");
    lcd.setCursor(0, 1); lcd.print("Valve Closed");
  } else if (lcdScreen == 0) {
    lcd.setCursor(0, 0);
    lcd.print("T:"); lcd.print(currentTemp, 1); lcd.print("C ");
    lcd.print("H:"); lcd.print(currentHum, 0); lcd.print("%");
    lcd.setCursor(0, 1);
    lcd.print("P:"); lcd.print(currentPressure, 1); lcd.print(" hPa");
    lcdScreen = 1;
  } else {
    lcd.setCursor(0, 0); lcd.print("Wt: "); lcd.print(currentWeight, 1); lcd.print(" g");
    lcd.setCursor(0, 1); lcd.print("Gas ADC: "); lcd.print(currentGas);
    lcdScreen = 0;
  }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);

  digitalWrite(BUZZER_PIN, BUZZER_OFF_STATE);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(MOTOR_IN1, OUTPUT);
  pinMode(MOTOR_IN2, OUTPUT);
  stopMotor();

  pinMode(LED_RED, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  updateLocalIndicators();

  lcd.begin(16, 2);
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Smart LPG Init..");

  dht.begin();
  scale.begin(LOADCELL_DOUT_PIN, LOADCELL_SCK_PIN);
  scale.set_scale(CALIBRATION_FACTOR);
  scale.tare();

  Blynk.begin(BLYNK_AUTH_TOKEN, ssid, pass);

  webServer.on("/api/data",  HTTP_GET, handleApiData);
  webServer.on("/api/trip",  HTTP_GET, handleApiTrip);
  webServer.on("/api/reset", HTTP_GET, handleApiReset);
  webServer.begin();

  Serial.print("Master Online! Dashboard API IP: ");
  Serial.println(WiFi.localIP());

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("System Online");

  timer.setInterval(2000L, readAndSendSensors);
}

void loop() {
  Blynk.run();
  timer.run();
  webServer.handleClient();

  if (motorRunning && (millis() - motorStartTime >= MOTOR_RUN_MS)) {
    stopMotor();
  }
}