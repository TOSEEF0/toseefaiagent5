# Compliance, Legal, and Platform Security Analysis
## Tosify AI Agent (`com.tosify.aiagent`)

This document is compiled as an honest, direct review of the platform policies, legal terms of service, and technical restrictions surrounding the operation of on-device autonomous user-interface automation agents on the Android platform.

---

### 1. Google Play Store Accessibility Policy Review
The Tosify AI Agent relies fundamentally on Android's `AccessibilityService` API (`android.accessibilityservice.AccessibilityService`) to inspect the active viewport tree (`AccessibilityNodeInfo`) and dispatch gesture events (clicks, scrolls, custom strokes, text entry) on behalf of the user.

- **Strict Review Enforcement**: Google Play developer policies mandate that the `AccessibilityService` API can only be used for accessibility purposes (assisting users with disabilities) or extremely narrow, approved developer utilities. 
- **Automated Actions Restriction**: Google actively flags, reviews, and frequently removes applications that use Accessibility Services to automate arbitrary third-party application user interfaces (such as WhatsApp, YouTube, etc.) under the **"Abuse of Accessibility Services"** guideline.
- **In-App Disclosure Requirement**: Play Store policy dictates a prominent, non-cancelable in-app disclosure screen must be accepted by the user *before* requesting the `BIND_ACCESSIBILITY_SERVICE` permission. This disclosure must explain exactly what data is read and what actions are taken, which has been codified in our **Onboarding Steps 2 & 4**.
- **Distribution Strategy**: Due to these severe Play Store barriers, this application is designated primarily for **direct sideloaded distribution (sideloaded APK first)**, or private/corporate enterprise deployment, deferring standard public Play Store submission.

---

### 2. Third-Party Terms of Service (ToS) Conflicts

#### WhatsApp UI Automation
- **WhatsApp Terms of Service**: WhatsApp's standard ToS strictly prohibits the use of automated tools, scrapers, unofficial clients, or third-party automated interactions with the WhatsApp service or interface.
- **Risk Assessment**: While the Tosify AI Agent automates actions locally on the device (acting as a "virtual finger" rather than a headless bot connecting to server-side APIs), WhatsApp employs highly sensitive client-side heuristic detection for high-rate clicking or programmatic inputs.
- **Account Suspension Warnings**: Users must be explicitly warned that executing high-frequency autonomous actions through the agent could result in the temporary or permanent ban of their WhatsApp phone number. The agent imposes a strict **Action-Per-Minute (APM) Cap** of 12 actions/minute to resemble natural human interaction speeds.

---

### 3. Highly Restricted Android Permissions

#### A. `android.permission.QUERY_ALL_PACKAGES`
- **Purpose**: Required to locate target applications (WhatsApp, YouTube, default calendar/contacts) and confirm they are installed before launching intents.
- **Play Store Restriction**: Google bans the general use of this permission unless the app's core user-facing functionality requires querying all installed apps (like a file manager or custom launcher). For sideloaded distribution, this permission is safe, but it remains a high-severity flag for security suites (e.g., Google Play Protect).

#### B. `android.permission.SYSTEM_ALERT_WINDOW` (Draw-over other apps)
- **Purpose**: Used to display the persistent overlay: *"Agent is acting — tap to pause"* which guarantees user control during autonomous tasks.
- **Play Store Restriction**: Classified as a high-privilege permission. The app must direct the user to system settings to toggle "Allow display over other apps".

---

### 4. Privacy Architecture (Local-First Mandate)
To maintain absolute trust and prevent the app from being classified as spyware or a credential-harvesting trojan, the following security constraints are non-negotiable:

1. **Zero-Telemetry Default**: User interface nodes, keystrokes, contact lists, and transcriptions **remain strictly local** on the device.
2. **Encrypted API Key Storage**: No plaintext API keys are ever stored on the filesystem. Third-party provider credentials (Gemini, OpenAI, Claude) must be securely persisted using **Android Keystore-backed `EncryptedSharedPreferences`**.
3. **Audit Log & Transparency**: Every click, scroll, and node evaluation is written to a human-readable local audit log. 
4. **Action Confirmations**: Safety-critical actions (sending messages, making calls, or any irreversible state change) require physical user tap confirmation unless the user explicitly toggles on the "Auto-Confirm Actions" setting in Settings, which is **OFF by default**.

---

### 5. Architectural Compliance Mapping
| Module Name | Access Boundaries | Compliance Enforcement |
| :--- | :--- | :--- |
| **Accessibility Automation** | Reads active window only when voice trigger is fired. | Imposes Action-Per-Minute limit; disables node crawling when overlay is tapped. |
| **Onboarding + Permissions** | Step-by-step rationales. | Full revocation capability. App degrades gracefully if permission is removed. |
| **Secrets Manager** | Integrates with native hardware Keystore. | Disallows logging of keys. Memory sanitization after API requests. |
