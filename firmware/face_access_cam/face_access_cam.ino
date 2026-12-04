#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include "esp_camera.h"
#include "board_config.h"
#include "secrets.h"

const uint32_t CAPTURE_INTERVAL_MS = 5000;  // пауза між кадрами
const uint32_t PAUSE_POLL_MS = 30000;       // як часто питати сервер, чи знято паузу
const uint32_t WIFI_TIMEOUT_MS = 20000;     // не підключились за цей час -> перезавантаження
const int SEND_ATTEMPTS = 3;                // спроб відправити кадр при збої мережі

// Індикатор доступу: червоний LED на звороті AI-Thinker, вмикається LOW.
// Пізніше сюди можна під'єднати реле замка.
const int ACCESS_LED_PIN = 33;
const bool ACCESS_LED_ON = LOW;
const uint32_t GRANTED_MS = 3000;  // скільки світиться при дозволі

bool paused = false;  // сервер поставив камеру на паузу

bool initCamera() {
  camera_config_t config;
  memset(&config, 0, sizeof(config));   // обнулити всі поля

  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_UXGA;
  config.jpeg_quality = 12;
  config.fb_location = CAMERA_FB_IN_PSRAM;
  config.fb_count = 2;
  config.grab_mode = CAMERA_GRAB_LATEST;

  if (!psramFound()) {
    config.frame_size = FRAMESIZE_SVGA;
    config.fb_location = CAMERA_FB_IN_DRAM;
    config.fb_count = 1;
    config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x\n", err);
    return false;
  }

  sensor_t *s = esp_camera_sensor_get();
  s->set_framesize(s, FRAMESIZE_VGA);  
  s->set_vflip(s, 1);                   // плата змонтована догори дриґом:
  s->set_hmirror(s, 1);                 // поворот на 180° = vflip + hmirror
  return true;
}

void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  WiFi.setSleep(false);
  Serial.print("WiFi connecting");
  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED) {
    if (millis() - start > WIFI_TIMEOUT_MS) {
      Serial.println("\nWiFi timeout, restarting");
      ESP.restart();
    }
    delay(500);
    Serial.print(".");
  }
  // RSSI: вище -67 dBm добре, нижче -75 dBm погано
  Serial.printf("\nWiFi connected, IP: %s, RSSI: %d dBm\n",
                WiFi.localIP().toString().c_str(), WiFi.RSSI());
}

void setAccessLed(bool on) {
  digitalWrite(ACCESS_LED_PIN, on ? ACCESS_LED_ON : !ACCESS_LED_ON);
}

// Доступ дозволено: LED горить GRANTED_MS
void signalGranted() {
  Serial.println("ACCESS GRANTED");
  setAccessLed(true);
  delay(GRANTED_MS);
  setAccessLed(false);
}

// Доступ заборонено: три короткі блимання
void signalDenied() {
  Serial.println("ACCESS DENIED");
  for (int i = 0; i < 3; i++) {
    setAccessLed(true);
    delay(150);
    setAccessLed(false);
    delay(150);
  }
}

bool sendFrame() {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) {
    Serial.println("Capture failed");
    return false;
  }

  int code = 0;
  String body;
  // Від'ємний код = збій мережі (обрив передачі, тайм-аут): пробуємо ще раз
  for (int attempt = 1; attempt <= SEND_ATTEMPTS; attempt++) {
    HTTPClient http;
    http.setTimeout(8000);
    http.begin(SERVER_URL);
    http.addHeader("Content-Type", "image/jpeg");
    http.addHeader("X-Device-Key", DEVICE_KEY);

    code = http.POST(fb->buf, fb->len);
    body = code > 0 ? http.getString() : "";
    http.end();

    if (code > 0) break;
    Serial.printf("Frame %u bytes -> HTTP %d (%s), RSSI %d dBm, attempt %d/%d\n",
                  (unsigned)fb->len, code, HTTPClient::errorToString(code).c_str(),
                  WiFi.RSSI(), attempt, SEND_ATTEMPTS);
  }
  esp_camera_fb_return(fb);  // обов'язково повернути буфер

  Serial.printf("Frame -> HTTP %d %s\n", code, body.c_str());

  if (code == 200 && body.indexOf("\"status\":\"paused\"") >= 0) {
    paused = true;
    Serial.println("Paused by server");
  }
  if (code == 200 && body.indexOf("\"status\":\"granted\"") >= 0) {
    signalGranted();
  } else if (code == 200 && body.indexOf("\"status\":\"denied\"") >= 0) {
    signalDenied();
  }
  return code == 200;
}

// Питає сервер, чи камера досі на паузі (GET /api/device)
void checkPaused() {
  String url = SERVER_URL;
  url.replace("/api/frame", "/api/device");

  HTTPClient http;
  http.setTimeout(8000);
  http.begin(url);
  http.addHeader("X-Device-Key", DEVICE_KEY);

  int code = http.GET();
  if (code == 200 && http.getString().indexOf("\"paused\":false") >= 0) {
    paused = false;
    Serial.println("Resumed by server");
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  Serial.println();
  // 9 = ESP_RST_BROWNOUT: перезавантаження через просідання живлення
  esp_reset_reason_t reason = esp_reset_reason();
  Serial.printf("Reset reason: %d%s\n", reason, reason == ESP_RST_BROWNOUT ? " (BROWNOUT)" : "");

  pinMode(ACCESS_LED_PIN, OUTPUT);
  setAccessLed(false);

  if (!initCamera()) {
    delay(3000);
    ESP.restart();
  }
  connectWiFi();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi lost, reconnecting...");
    connectWiFi();
  }

  if (paused) {
    delay(PAUSE_POLL_MS);
    checkPaused();
    return;
  }

  sendFrame();
  delay(CAPTURE_INTERVAL_MS);
}