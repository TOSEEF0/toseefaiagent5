# Tosify AI Agent (`com.tosify.aiagent`)
### Voice-Driven On-Device Autonomous UI-Automation Agent

Tosify is a high-fidelity hybrid mobile application designed to execute actions inside third-party apps (like WhatsApp, YouTube, and default contacts/dialers) directly on the user's Android phone. It bridges a modern **Flutter** user dashboard, local memory, and settings application with a high-privilege **Native Kotlin Accessibility Service** connected via a Pigeon-generated platform channel.

---

## 1. Architectural Overview

```
                      +---------------------------------------+
                      |         Flutter UI Layer              |
                      |  (Dashboard, Onboarding, AI Config)   |
                      +-------------------+-------------------+
                                          |
                                          |  Pigeon Platform Channel
                                          v
                      +-------------------+-------------------+
                      |   Native Kotlin Bridge (MainActivity) |
                      +-------------------+-------------------+
                                          |
                                          |  Android APIs
                                          v
  +---------------------------------------+---------------------------------------+
  |                                                                               |
  v                                                                               v
+-----------------------------+                                     +-----------------------------+
|    Accessibility Service    | <======== inspection & taps =======> |      Target Applications     |
| (TosifyAccessibilityService)|                                     |    (WhatsApp, YouTube)      |
+-----------------------------+                                     +-----------------------------+
```

### Stack Division
- **Core Flutter App**: UI, Settings, onboarding flows, local state, local memory system, AI provider settings.
- **Kotlin Accessibility Service Module**: Native Android Accessibility API implementation, notification triggers, foreground service controls, overlay window management.
- **Pigeon Channel**: Type-safe interface definitions for calling from Dart into Kotlin (requesting click/type actions) and receiving native callbacks (voice triggers, execution events).

---

## 2. Directory Structure

```
/tosify_ai_agent/
├── android/                             # Native Android Module
│   ├── app/
│   │   ├── src/
│   │   │   └── main/
│   │   │       ├── kotlin/com/tosify/aiagent/
│   │   │       │   ├── MainActivity.kt               # Main entry point, Pigeon binding
│   │   │       │   ├── TosifyAccessibilityService.kt # Accessibility event listener & node parser
│   │   │       │   ├── OverlayService.kt             # Overlay controller ("Agent is acting")
│   │   │       │   └── Pigeon.kt                     # Generated Pigeon interface
│   │   │       ├── res/xml/
│   │   │       │   └── accessibility_service_config.xml # Accessibility config (feedbackType, flagRetrieveInteractiveWindows)
│   │   │       └── AndroidManifest.xml               # BIND_ACCESSIBILITY_SERVICE permission declaration
│   │   └── build.gradle
├── lib/                                 # Flutter Core Modules
│   ├── main.dart                        # Flutter Entry point
│   ├── theme.dart                       # Centralized default White Theme
│   ├── pigeon.dart                      # Platform channel bridge
│   ├── models/
│   │   ├── agent_error.dart             # Canonical Agent Error taxonomy (sealed classes)
│   │   └── agent_plan.dart              # Action models
│   ├── providers/
│   │   ├── ai_provider.dart             # Provider Abstraction (Gemini, Local LLM, etc.)
│   │   └── voice_engine.dart            # Whisper / Android Speech API integration
│   ├── screens/
│   │   ├── onboarding_screen.dart       # 7-step onboarding & permission flow
│   │   ├── dashboard_screen.dart        # Clean visual dashboard with mic button
│   │   ├── log_viewer_screen.dart       # Detailed action and audit log
│   │   └── settings_screen.dart         # AI keys and permission revocation settings
```

---

## 3. Development & Build Instructions

### Prerequisites
- Flutter SDK (v3.24.0 or later)
- Android SDK (target API 35, Min SDK 29)
- Android Studio / IntelliJ IDEA with Kotlin support

### Building the Project

#### Step 1: Generate Pigeon Bridges
Generate typesafe Dart-Kotlin bindings:
```bash
flutter pub run pigeon \
  --input pigeondecl.dart \
  --dart_out lib/pigeon.dart \
  --kotlin_out android/app/src/main/kotlin/com/tosify/aiagent/Pigeon.kt \
  --kotlin_package "com.tosify.aiagent"
```

#### Step 2: Build Debug Sideloadable APK
```bash
flutter build apk --debug
```
*Note: Debug APK is highly useful for local troubleshooting and allows hot reload of the Accessibility service via standard Android Studio deployment.*

#### Step 3: Build Production Release APK
```bash
flutter build apk --release --target-platform android-arm64
```

---

## 4. Signed APK Instructions

To prepare a signed APK for sideloading on consumer devices without security warnings (Google Play Protect):

1. **Generate a Keystore File** (if you don't have one):
   ```bash
   keytool -genkey -v -keystore android/app/tosify-release-key.jks \
     -keyalg RSA -keysize 2048 -validity 10000 -alias tosify
   ```

2. **Configure Signing in `/android/app/build.gradle`**:
   Create `/android/key.properties` with:
   ```properties
   storePassword=YOUR_KEYSTORE_PASSWORD
   keyPassword=YOUR_KEY_PASSWORD
   keyAlias=tosify
   storeFile=tosify-release-key.jks
   ```

   In `/android/app/build.gradle`:
   ```groovy
   def keystoreProperties = new Properties()
   def keystorePropertiesFile = rootProject.file('key.properties')
   if (keystorePropertiesFile.exists()) {
       keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
   }

   android {
       signingConfigs {
           release {
               keyAlias keystoreProperties['keyAlias']
               keyPassword keystoreProperties['keyPassword']
               storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null
               storePassword keystoreProperties['storePassword']
           }
       }
       buildTypes {
           release {
               signingConfig signingConfigs.release
               minifyEnabled true
               shrinkResources true
               proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
           }
       }
   }
   ```

3. **Assemble the Bundle / APK**:
   ```bash
   flutter build apk --release
   ```

---

## 5. Manual Testing Checklist

| Test Case | Step | Expected Result |
| :--- | :--- | :--- |
| **Onboarding Gate** | Launch app for the first time. | Welcome, Privacy and Disclosure are presented sequentially; can't access Dashboard without checking permissions. |
| **Accessibility Status Toggle** | Tap "Activate Accessibility" in step 4. | Deep links to system settings. Status displays "Active" when enabled. |
| **Voice Engine Mic Test** | Hold microphone button in step 5. | Waveform animation responds to input; Speech-to-text preview displays transcript. |
| **AI Provider Authentication** | Set Gemini API key, tap "Test Connection". | Real-time connection validated; returns latency & status. |
| **Auto-Pause Overlay** | Trigger "Send Message" task; tap the overlay bar. | Overlay disappears, action pipeline halts immediately with `AgentStoppedByUser` error state. |
| **Graceful Revocation** | Revoke Mic permission from Android system settings. | App doesn't crash; Dashboard shows prominent warning card with action-button to restore. |
