#include <WiFi.h>
#include <PubSubClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <mbedtls/md.h>
#include <time.h>
#include "secrets.h"

const char *topic = "grid/east-bank/meter/W001/telemetry";
const char *ackTopic = "grid/east-bank/meter/W001/ack";
const char *cmdTopic = "grid/east-bank/meter/W001/cmd";
WiFiClient transport;
PubSubClient mqtt(transport);
Preferences state;
constexpr int queueLimit = 48;
struct Counter {
  int sequence;
  int wattHours;
};
Counter counter{};
int acknowledged = 0, version = 0, relay = 1;
unsigned long lastSent, lastSample, lastConnect;

String readingKey(int sequence) {
  return "q" + String(sequence % queueLimit);
}

String mac(const String &payload) {
  unsigned char digest[32];
  auto md = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  mbedtls_md_hmac(md, (const unsigned char *)METER_KEY, strlen(METER_KEY),
                  (const unsigned char *)payload.c_str(), payload.length(), digest);
  char hex[65];
  for (int i = 0; i < 32; i++) sprintf(hex + 2 * i, "%02x", digest[i]);
  return String(hex);
}

void receive(char *name, byte *content, unsigned int length) {
  JsonDocument message;
  if (deserializeJson(message, content, length)) return;
  const int seq = message["seq"] | 0;
  if (strcmp(name, ackTopic) == 0 && seq == acknowledged + 1 && seq <= counter.sequence) {
    if (state.putInt("acked", seq)) {
      acknowledged = seq;
      state.remove(readingKey(seq).c_str());
      lastSent = millis() - 1000;
    }
  }
  if (strcmp(name, cmdTopic) == 0) {
    int next = message["version"], on = message["on"];
    String canonical = "{\"on\":" + String(on) + ",\"version\":" + String(next) + "}";
    if (next >= version && (next != version || relay != on) &&
        mac(canonical).equals(message["sig"] | "")) {
      relay = on;
      version = next;
      state.putInt("relay", relay);
      state.putInt("version", version);
    }
  }
}

void setup() {
  Serial.begin(115200);
  state.begin("meter", false);
  state.getBytes("counter", &counter, sizeof(counter));
  acknowledged = state.getInt("acked", 0);
  relay = state.getInt("relay", 1);
  version = state.getInt("version", 0);
  // Recover a reading written immediately before a reset interrupted the counter update.
  if (counter.sequence - acknowledged < queueLimit) {
    const auto saved = state.getString(readingKey(counter.sequence + 1).c_str(), "");
    JsonDocument reading;
    if (saved.length() && !deserializeJson(reading, saved) &&
        reading["seq"].as<int>() == counter.sequence + 1) {
      counter = {reading["seq"].as<int>(), reading["wh"].as<int>()};
      state.putBytes("counter", &counter, sizeof(counter));
    }
  }
  WiFi.begin("Wokwi-GUEST", "");
  configTime(0, 0, "pool.ntp.org");
  mqtt.setServer("host.wokwi.internal", 18883);
  mqtt.setBufferSize(600);
  mqtt.setCallback(receive);
}

void loop() {
  unsigned long now = millis();
  if (WiFi.status() == WL_CONNECTED && !mqtt.connected() && now - lastConnect >= 3000) {
    lastConnect = now;
    if (mqtt.connect("W001", "W001", METER_KEY)) {
      mqtt.subscribe(ackTopic, 1);
      mqtt.subscribe(cmdTopic, 1);
      Serial.println("W001 connected to MQTT");
    }
  }
  mqtt.loop();
  time_t clock = time(nullptr);
  if (counter.sequence - acknowledged < queueLimit &&
      clock > 1700000000 && now - lastSample >= 5000) {
    lastSample = now;
    char timestamp[32];
    struct tm utc;
    gmtime_r(&clock, &utc);
    strftime(timestamp, sizeof(timestamp), "%Y-%m-%dT%H:%M:%SZ", &utc);
    const Counter next = {counter.sequence + 1, counter.wattHours + relay};
    String values = "{\"ma\":" + String(relay ? 3100 : 0) + ",\"mv\":229000,\"relay_version\":" +
                    String(version) + ",\"seq\":" + String(next.sequence) + ",\"ts\":\"" + timestamp +
                    "\",\"wh\":" + String(next.wattHours) + "}";
    String sig = mac(values);
    const String payload = values.substring(0, values.length() - 1) + ",\"sig\":\"" + sig + "\"}";
    if (state.putString(readingKey(next.sequence).c_str(), payload)) {
      counter = next;
      state.putBytes("counter", &counter, sizeof(counter));
    }
  }
  if (mqtt.connected() && acknowledged < counter.sequence && now - lastSent >= 1000) {
    lastSent = now;
    const String payload = state.getString(readingKey(acknowledged + 1).c_str(), "");
    if (payload.length()) mqtt.publish(topic, payload.c_str());
  }
  delay(10);
}
