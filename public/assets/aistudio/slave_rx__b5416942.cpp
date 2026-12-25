#include <WiFi.h>

const char* ssid     = "𝚂𝚑𝚊𝚜𝚑𝚒's A17";
const char* password = "Shashikant12@";

// --- PINS ---
#define BUZZER_PIN 25
#define RELAY_PIN  5

#define LED_RED    13  // ON when tripped (latched)
#define LED_YELLOW 12  // ON when gas alert is active
#define LED_BLUE   14  // ON when everything is safe

#define BTN_TRIP   22  // Manual Trip (to GND)
#define BTN_RESET  23  // Manual Reset (to GND)

// Active-LOW buzzer (LOW = Buzzing, HIGH = Silent)
#define BUZZER_ON_STATE  LOW
#define BUZZER_OFF_STATE HIGH

// Reversed relay logic (HIGH = Tripped, LOW = Safe)
#define RELAY_TRIP_STATE HIGH
#define RELAY_SAFE_STATE LOW

WiFiServer server(80);
bool serverStarted = false;

bool isTripped      = false;
bool gasAlertActive = false;

unsigned long lastTripPress  = 0;
unsigned long lastResetPress = 0;
const unsigned long DEBOUNCE_MS = 200;

void updateOutputs() {
  digitalWrite(RELAY_PIN, isTripped ? RELAY_TRIP_STATE : RELAY_SAFE_STATE);
  digitalWrite(LED_RED, isTripped ? HIGH : LOW);

  digitalWrite(BUZZER_PIN, gasAlertActive ? BUZZER_ON_STATE : BUZZER_OFF_STATE);
  digitalWrite(LED_YELLOW, gasAlertActive ? HIGH : LOW);

  digitalWrite(LED_BLUE, (!isTripped && !gasAlertActive) ? HIGH : LOW);
}

void sendHttpJson(WiFiClient& client, String body) {
  client.println("HTTP/1.1 200 OK");
  client.println("Content-Type: application/json");
  client.println("Access-Control-Allow-Origin: *");
  client.println("Connection: close");
  client.println();
  client.println(body);
}

void setup() {
  Serial.begin(115200);

  digitalWrite(RELAY_PIN, RELAY_SAFE_STATE);
  pinMode(RELAY_PIN, OUTPUT);

  digitalWrite(BUZZER_PIN, BUZZER_OFF_STATE);
  pinMode(BUZZER_PIN, OUTPUT);

  pinMode(LED_RED, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);

  pinMode(BTN_TRIP, INPUT_PULLUP);
  pinMode(BTN_RESET, INPUT_PULLUP);

  updateOutputs();

  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  Serial.println("Slave ready (offline & online). Connecting to WiFi...");
}

void loop() {
  if (WiFi.status() == WL_CONNECTED && !serverStarted) {
    server.begin();
    serverStarted = true;
    Serial.print("WiFi Connected! Receiver IP: ");
    Serial.println(WiFi.localIP());
  } else if (WiFi.status() != WL_CONNECTED && serverStarted) {
    serverStarted = false;
    Serial.println("WiFi disconnected. Manual buttons still active.");
  }

  // Manual Trip (GPIO 22)
  if (digitalRead(BTN_TRIP) == LOW && (millis() - lastTripPress > DEBOUNCE_MS)) {
    lastTripPress = millis();
    if (!isTripped) {
      isTripped = true;
      updateOutputs();
      Serial.println("MANUAL TRIP: Relay tripped, Red LED ON");
    }
  }

  // Manual Reset (GPIO 23)
  if (digitalRead(BTN_RESET) == LOW && (millis() - lastResetPress > DEBOUNCE_MS)) {
    lastResetPress = millis();
    if (isTripped || gasAlertActive) {
      isTripped = false;
      gasAlertActive = false;
      updateOutputs();
      Serial.println("MANUAL RESET: System cleared, Blue LED ON");
    }
  }

  // Incoming TCP (from Master) or HTTP (from Web Dashboard)
  if (serverStarted) {
    WiFiClient client = server.available();
    if (client) {
      String req = client.readStringUntil('\n');
      req.trim();

      if (req == "BUZZER_ON") {
        gasAlertActive = true;
        isTripped = true;
        updateOutputs();
        Serial.println("MASTER CMD: Gas Leak -> Tripped + Buzzer ON");
      } else if (req == "BUZZER_OFF") {
        gasAlertActive = false;
        updateOutputs();
        Serial.println("MASTER CMD: Gas Cleared -> Buzzer OFF");
      } else if (req == "TRIP" || req.startsWith("GET /trip")) {
        isTripped = true;
        updateOutputs();
        Serial.println("SOFTWARE TRIP: Relay tripped");
        if (req.startsWith("GET ")) sendHttpJson(client, "{\"tripped\":true}");
      } else if (req == "RESET" || req.startsWith("GET /reset")) {
        isTripped = false;
        gasAlertActive = false;
        updateOutputs();
        Serial.println("SOFTWARE RESET: Cleared");
        if (req.startsWith("GET ")) sendHttpJson(client, "{\"tripped\":false}");
      } else if (req.startsWith("GET /status")) {
        String st = "{\"tripped\":" + String(isTripped ? "true" : "false") +
                    ",\"gasAlert\":" + String(gasAlertActive ? "true" : "false") + "}";
        sendHttpJson(client, st);
      }
      client.stop();
    }
  }
}