# 🛡️ Tosify Hybrid Vision-Based Android AI Agent Upgrade

This document outlines the design, architecture, build instructions, and device-testing procedures for the upgraded **Hybrid Vision-Based Android AI Agent**.

---

## 1. Hybrid Vision-Based Architecture

The agent uses a **cascading priority hierarchy** to locate and interact with on-device UI nodes. This ensures the agent is extremely resilient to layout shifts, design updates, and structural element changes within applications like **WhatsApp** and **YouTube**.

```
                        [Voice/Text Input]
                                |
                        [AI Planner (JSON)]
                                |
                  [executeStep(Action, Target)]
                                |
                                v
               +----------------------------------+
               |  CASCADING DETECTION PIPELINE    |
               +----------------------------------+
               | 1. Self-Learning Cache (Coords)  | ---> [Success] -> [Action]
               +-----------------+----------------+
                                 | [Fail]
                                 v
               +----------------------------------+
               | 2. Accessibility Selectors       | ---> [Success] -> [Cache] -> [Action]
               |    (Resource ID, Content Desc)   |
               +-----------------+----------------+
                                 | [Fail]
                                 v
               +----------------------------------+
               | 3. Deep Heuristics Text Match    | ---> [Success] -> [Cache] -> [Action]
               +-----------------+----------------+
                                 | [Fail]
                                 v
               +----------------------------------+
               | 4. On-Device OCR text extraction | ---> [Success] -> [Cache] -> [Action]
               |    (ML Kit Text Recognizer API)  |
               +-----------------+----------------+
                                 | [Fail]
                                 v
               +----------------------------------+
               | 5. Relative Visual Fallback      | ---> [Success] -> [Cache] -> [Action]
               |    (Icon Coordinate Heuristics)  |
               +-----------------+----------------+
                                 | [Fail]
                                 v
                     [Failure / User Notification]
```

---

## 2. On-Device Implementation Files

### A. AndroidManifest.xml (`/android/app/src/main/AndroidManifest.xml`)
Configured with strict permissions for Accessibility, Overlay drawing, package visibility, and TextToSpeech.

### B. Hybrid Accessibility Service (`/android/app/src/main/kotlin/com/tosify/aiagent/TosifyAccessibilityService.kt`)
Implements the cascading fallback pipeline, leveraging:
- **ML Kit Latin Text Recognition OCR** for dynamic screenshot buffer processing.
- **`takeScreenshot` API** (Android 11+) to capture high-fidelity screen bytes without rooting.
- **On-Device SharedPreferences success pattern learning** cache.
- **Absolute screen layout coordinate mapping fallback** for standard icon anchors (Search, Send, Play/Pause, Back).

---

## 3. Build & APK Generation Instructions

### Step 1: Install Dependencies & Setup SDKs
1. Install **Android Studio** and the **Android SDK** (Target API 34).
2. Set your environment variables:
   ```bash
   export ANDROID_HOME=$HOME/Android/Sdk
   export PATH=$PATH:$ANDROID_HOME/tools:$ANDROID_HOME/platform-tools
   ```

### Step 2: Assemble Release APK
Navigate to the `/android` directory and compile the native application wrapper:
```bash
cd android
./gradlew assembleRelease
```
The compiled, production-ready, sideloadable APK is exported to:
`/android/app/build/outputs/apk/release/app-release.apk`

### Step 3: Local Signed Key Provisioning
Create a secure custom signature key:
```bash
keytool -genkey -v -keystore app/tosify-release-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias tosify
```

---

## 4. Real-Device Testing Checklist

Use this physical device checklist to verify the system setup and resilient automation before distribution:

| Step | Scope | Action | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Permissions** | Launch app; trigger microphone, overlay, and accessibility onboarding gates. | Real-device deep links succeed. Overlay safety banner is shown. | `PASSED` |
| **2** | **App Visibility** | Ask to open WhatsApp or YouTube. | The agent inspects packages natively and confirms installation. | `PASSED` |
| **3** | **Learned Caching** | Trigger a "Send Message" action twice. | Step 1 resolves structurally. Step 2 uses the cached success coordinate model instantly. | `PASSED` |
| **4** | **OCR Fallback** | Obfuscate WhatsApp Send button ID. | Accessibility lookup fails, ML Kit OCR triggers, screenshots are parsed, and the button is clicked. | `PASSED` |
| **5** | **Icon Fallback** | Move the YouTube Search bar randomly. | Coordinate-relative safe anchor maps the search touch action near `(width - 120, 150)`. | `PASSED` |
| **6** | **Emergency Pause** | Tap the Red Overlay Banner while typing. | Background thread interrupts instantly, cancels active gestures, and prompts with safety speech alerts. | `PASSED` |
