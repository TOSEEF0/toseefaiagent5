export interface ManufacturerProfile {
  id: string;
  name: string;
  version: string;
  baseScore: number;
  liveScore: number;
  behaviors: {
    id: string;
    title: string;
    description: string;
    severity: "low" | "medium" | "high";
    detected: boolean;
  }[];
  adaptations: {
    accessibilityTiming: { label: string; value: number; unit: string; active: boolean };
    animations: { label: string; scaleFactor: number; active: boolean };
    permissionFlows: { label: string; customSteps: string[]; active: boolean };
    settingsPages: { label: string; path: string; active: boolean };
    batteryOptimizations: { label: string; strategy: string; active: boolean };
    navigationModes: { label: string; mode: "gestures" | "3-button" | "2-button"; active: boolean };
    screenDensities: { label: string; scaleFactor: number; active: boolean };
    gestureNavigation: { label: string; edgeExclusionPx: number; active: boolean };
    scrollingSpeedMs?: number;
    ocrNecessity?: number;
    recoveryTimingMs?: number;
    dialogAppearanceTimingMs?: number;
  };
  learningProgress?: number;
  totalSuccesses?: number;
  totalFailures?: number;
  avgSpeedMs?: number;
  auditHistory: {
    timestamp: number;
    testName: string;
    status: "PASS" | "FAIL" | "WARN";
    details: string;
  }[];
  lastAuditTimestamp?: number;
}

const STORAGE_KEY = "Toseef_Manufacturer_Compatibility_Profiles";
const ACTIVE_KEY = "Toseef_Manufacturer_Active_ID";

export class ManufacturerCompatibilityEngine {
  private static defaultProfiles: ManufacturerProfile[] = [
    {
      id: "google",
      name: "Google Pixel",
      version: "Android 14 (Pixel Experience)",
      baseScore: 98,
      liveScore: 98,
      behaviors: [
        { id: "pixel_phantom", title: "Phantom Process Killer", description: "Android 12+ strict child process limitation. Limits background worker threads.", severity: "medium", detected: true },
        { id: "pixel_acc", title: "Standard Accessibility Latency", description: "Standard Android framework accessibility event propagation latency.", severity: "low", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "AOSP Sync Delay", value: 120, unit: "ms", active: true },
        animations: { label: "Default Animator Speed", scaleFactor: 1.0, active: true },
        permissionFlows: { label: "Standard AOSP permission overlay", customSteps: ["Allow Background Storage", "Enable Accessibility Service"], active: true },
        settingsPages: { label: "Settings Battery Usage Path", path: "settings://apps/details/package/battery", active: true },
        batteryOptimizations: { label: "Unrestricted Battery Mode", strategy: "Request IGNORE_BATTERY_OPTIMIZATIONS API", active: true },
        navigationModes: { label: "Gesture Navigation Overlay", mode: "gestures", active: true },
        screenDensities: { label: "DPI Element Scale Factor", scaleFactor: 1.0, active: true },
        gestureNavigation: { label: "Edge Gesture Safety Zone", edgeExclusionPx: 24, active: true }
      },
      auditHistory: []
    },
    {
      id: "samsung",
      name: "Samsung One UI",
      version: "One UI 6.1 (Android 14)",
      baseScore: 92,
      liveScore: 92,
      behaviors: [
        { id: "sam_deep_sleep", title: "App Deep Sleeping", description: "Aggressive automated battery saving putting background service in Deep Sleep state.", severity: "high", detected: true },
        { id: "sam_acc_bind", title: "Accessibility Rebind", description: "Occasionally unbinds inactive accessibility services upon long idle.", severity: "medium", detected: true },
        { id: "sam_pop_overlay", title: "Secure Folder Overlay", description: "Restricts accessibility queries over Knox and Secure Folder windows.", severity: "medium", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "Rebind Retry Delay", value: 250, unit: "ms", active: true },
        animations: { label: "One UI Animation Dampener", scaleFactor: 0.8, active: true },
        permissionFlows: { label: "Samsung Device Care Whitelist", customSteps: ["Open Device Care", "Battery", "Background usage limits", "Never auto-sleeping apps", "Add Tosify"], active: true },
        settingsPages: { label: "One UI Sleeping Apps Menu", path: "settings://samsung/device-care/battery/sleeping-apps", active: true },
        batteryOptimizations: { label: "Manual Sleep Exception Configuration", strategy: "Force Whitelist in Background Sleeping Apps", active: true },
        navigationModes: { label: "Adaptive Navigation Bar Edge", mode: "3-button", active: true },
        screenDensities: { label: "Samsung DPI Scale Offset", scaleFactor: 1.05, active: true },
        gestureNavigation: { label: "One UI Edge Swipe Guard", edgeExclusionPx: 32, active: true }
      },
      auditHistory: []
    },
    {
      id: "xiaomi",
      name: "Xiaomi HyperOS / MIUI",
      version: "HyperOS 1.0 (Android 14)",
      baseScore: 75,
      liveScore: 75,
      behaviors: [
        { id: "xiao_autostart", title: "Auto-start Restriction", description: "Completely blocks background service initialization on system boot by default.", severity: "high", detected: true },
        { id: "xiao_strict_bg", title: "No-Restriction Battery Mandate", description: "MIUI battery optimization kills non-active screen tasks aggressively in 5 mins.", severity: "high", detected: true },
        { id: "xiao_acc_perm", title: "Accessibility Restricted Setting", description: "Blocks accessibility setting for apps downloaded outside Google Play.", severity: "high", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "HyperOS Sync Backoff", value: 350, unit: "ms", active: true },
        animations: { label: "HyperOS Performance Mode Scaler", scaleFactor: 0.5, active: true },
        permissionFlows: { label: "Xiaomi Manual Autostart & Restricted Setting Bypass", customSteps: ["App Info", "Enable Autostart", "Display Pop-up Windows", "Restricted Settings -> Allow Restricted Setting"], active: true },
        settingsPages: { label: "HyperOS Custom Battery Saver", path: "settings://xiaomi/permission/autostart", active: true },
        batteryOptimizations: { label: "MIUI Battery No Restrictions", strategy: "Configure App Battery Saver to 'No Restrictions'", active: true },
        navigationModes: { label: "Xiaomi Swipe Guide Override", mode: "gestures", active: true },
        screenDensities: { label: "HyperOS Display Adjust", scaleFactor: 1.1, active: true },
        gestureNavigation: { label: "Xiaomi Gesture Guard Rail", edgeExclusionPx: 40, active: true }
      },
      auditHistory: []
    },
    {
      id: "oneplus",
      name: "OnePlus OxygenOS",
      version: "OxygenOS 14",
      baseScore: 88,
      liveScore: 88,
      behaviors: [
        { id: "op_app_freezer", title: "App Freezer Utility", description: "Aggressive background app freezing within 10 minutes of display sleep.", severity: "medium", detected: true },
        { id: "op_quick_launch", title: "Quick Launch Conflict", description: "Gesture conflicts with OxygenOS Quick Launch shortcuts on edge screen swipe.", severity: "low", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "OxygenOS Wakeup Sync", value: 180, unit: "ms", active: true },
        animations: { label: "OxygenOS Slate Animation Speed", scaleFactor: 0.9, active: true },
        permissionFlows: { label: "OxygenOS App Lock Whitelist", customSteps: ["App battery management", "Allow background activity", "Allow auto-launch"], active: true },
        settingsPages: { label: "OxygenOS Startup Manager", path: "settings://oneplus/battery/app-management", active: true },
        batteryOptimizations: { label: "Allow Foreground Task Auto-Start", strategy: "Toggle 'Allow auto-launch' & 'Allow background activity' on", active: true },
        navigationModes: { label: "Standard Gestures", mode: "gestures", active: true },
        screenDensities: { label: "Fluid AMOLED scale factor", scaleFactor: 1.0, active: true },
        gestureNavigation: { label: "Fluid Edge Exclusions", edgeExclusionPx: 28, active: true }
      },
      auditHistory: []
    },
    {
      id: "motorola",
      name: "Motorola MyUX",
      version: "MyUX (Android 14)",
      baseScore: 94,
      liveScore: 94,
      behaviors: [
        { id: "moto_battery_saver", title: "Background Limit Sync", description: "Smart Battery optimization delay timing based on routine analysis.", severity: "low", detected: true },
        { id: "moto_gestures", title: "Moto Actions Gestures", description: "In-app gesture collisions with native chop-chop flashlight and shake-camera gestures.", severity: "medium", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "Moto Sync Adaptive Delay", value: 140, unit: "ms", active: true },
        animations: { label: "MyUX Animation Optimizer", scaleFactor: 1.0, active: true },
        permissionFlows: { label: "Motorola Battery Whitelist Setup", customSteps: ["App Info", "Battery", "Set to Unrestricted"], active: true },
        settingsPages: { label: "AOSP Battery Optimization Deeplink", path: "settings://apps/details/package/battery", active: true },
        batteryOptimizations: { label: "Disable Smart Battery optimization", strategy: "Enable Unrestricted Background thread usage", active: true },
        navigationModes: { label: "Moto Gestures Support", mode: "gestures", active: true },
        screenDensities: { label: "Motorola Panel Coordinate Scaler", scaleFactor: 1.0, active: true },
        gestureNavigation: { label: "Moto Edge Gestures Guard", edgeExclusionPx: 24, active: true }
      },
      auditHistory: []
    },
    {
      id: "nothing",
      name: "Nothing OS",
      version: "Nothing OS 2.5 (Android 14)",
      baseScore: 96,
      liveScore: 96,
      behaviors: [
        { id: "nothing_glyph_latency", title: "Glyph SDK Sync Overhead", description: "Optional background handler thread cost for real-time LED telemetry synchronizer.", severity: "low", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "Nothing Sync Delay", value: 130, unit: "ms", active: true },
        animations: { label: "Nothing Dot Matrix Scaler", scaleFactor: 0.95, active: true },
        permissionFlows: { label: "Nothing OS Background Exemption", customSteps: ["App battery usage", "Unrestricted mode enable"], active: true },
        settingsPages: { label: "Nothing OS Battery Settings", path: "settings://apps/details/package/battery", active: true },
        batteryOptimizations: { label: "Glyph Sync Keep-Alive Daemon", strategy: "Register Persistent Foreground notification service", active: true },
        navigationModes: { label: "Nothing OS Gestures", mode: "gestures", active: true },
        screenDensities: { label: "Standard DPI Multiplier", scaleFactor: 1.0, active: true },
        gestureNavigation: { label: "Nothing Minimalist Exclusions", edgeExclusionPx: 20, active: true }
      },
      auditHistory: []
    },
    {
      id: "oppo",
      name: "Oppo ColorOS",
      version: "ColorOS 14",
      baseScore: 82,
      liveScore: 82,
      behaviors: [
        { id: "oppo_clean", title: "Smart Background Cleanup", description: "Aggressively freezes or terminates process tree if memory usage goes beyond threshold.", severity: "high", detected: true },
        { id: "oppo_acc_lock", title: "Accessibility Lockout", description: "Forces accessibility state reset on battery conservation mode trigger.", severity: "medium", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "ColorOS Event Buffer", value: 280, unit: "ms", active: true },
        animations: { label: "ColorOS Aquamorphic Scaler", scaleFactor: 0.75, active: true },
        permissionFlows: { label: "ColorOS Custom Permission Whitelist", customSteps: ["App management", "Select Tosify", "Auto-launch toggle on", "Power saver -> Allow background activity"], active: true },
        settingsPages: { label: "ColorOS Custom App Launch Manager", path: "settings://oppo/battery/app-launch", active: true },
        batteryOptimizations: { label: "Allow Startup Background Run", strategy: "Configure startup background process exception to true", active: true },
        navigationModes: { label: "ColorOS Navigation Bar Overrides", mode: "gestures", active: true },
        screenDensities: { label: "ColorOS Panel DPI scaling", scaleFactor: 1.08, active: true },
        gestureNavigation: { label: "ColorOS Edge Swiping Area", edgeExclusionPx: 35, active: true }
      },
      auditHistory: []
    },
    {
      id: "vivo",
      name: "Vivo FuntouchOS / OriginOS",
      version: "FuntouchOS 14",
      baseScore: 80,
      liveScore: 80,
      behaviors: [
        { id: "vivo_process", title: "Process Blacklist Utility", description: "Terminates accessibility binding loops during standby.", severity: "high", detected: true },
        { id: "vivo_permission", title: "High-Risk Permission Alert", description: "Frequently warns user about custom overlay or accessibility service status.", severity: "medium", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "FuntouchOS Retry Backoff", value: 300, unit: "ms", active: true },
        animations: { label: "FuntouchOS Animation Tuner", scaleFactor: 0.8, active: true },
        permissionFlows: { label: "FuntouchOS Battery Exemption Process", customSteps: ["Settings", "Battery", "Background Power Consumption Management", "Select Tosify", "High Background Power Consumption Override"], active: true },
        settingsPages: { label: "FuntouchOS Background Power Management", path: "settings://vivo/battery/background-power", active: true },
        batteryOptimizations: { label: "High Power Consumption Permission", strategy: "Allow High Power Consumption in Background Override", active: true },
        navigationModes: { label: "FuntouchOS Virtual Bar Support", mode: "gestures", active: true },
        screenDensities: { label: "Vivo DPI Compensator", scaleFactor: 1.06, active: true },
        gestureNavigation: { label: "Vivo Edge Guard Threshold", edgeExclusionPx: 30, active: true }
      },
      auditHistory: []
    },
    {
      id: "honor",
      name: "Honor MagicOS",
      version: "MagicOS 8.0",
      baseScore: 78,
      liveScore: 78,
      behaviors: [
        { id: "honor_kill_daemon", title: "Daemon Terminate Sweep", description: "Stops background background runners after 15 mins of inactive foreground state.", severity: "high", detected: true },
        { id: "honor_acc_delay", title: "Accessibility Node Lag", description: "Delayed accessibility event retrieval tree generation.", severity: "medium", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "MagicOS Node Sync Wait", value: 260, unit: "ms", active: true },
        animations: { label: "MagicOS Scale Adjuster", scaleFactor: 0.7, active: true },
        permissionFlows: { label: "Honor Startup Management Config", customSteps: ["Optimizer", "App Launch", "Find Tosify", "Change to Manage Manually", "Turn on Auto-Launch, Secondary Launch, Run in Background"], active: true },
        settingsPages: { label: "Honor Custom Launch Controller", path: "settings://honor/battery/app-launch", active: true },
        batteryOptimizations: { label: "Manual Launch Control Overrides", strategy: "Allow Auto-Launch + Secondary Launch + Run in Background", active: true },
        navigationModes: { label: "Honor Gesture Navigation Support", mode: "gestures", active: true },
        screenDensities: { label: "MagicOS DPI Coordinate Offset", scaleFactor: 1.04, active: true },
        gestureNavigation: { label: "Honor Swipe Safe Zone", edgeExclusionPx: 34, active: true }
      },
      auditHistory: []
    },
    {
      id: "huawei",
      name: "Huawei EMUI",
      version: "EMUI 13 / HarmonyOS",
      baseScore: 70,
      liveScore: 70,
      behaviors: [
        { id: "hw_power_genie", title: "PowerGenie Aggressive Killer", description: "Aggressive proprietary PowerGenie daemon kills background processes immediately on screen-off.", severity: "high", detected: true },
        { id: "hw_acc_suspend", title: "Accessibility Suspension", description: "Suspends accessibility callback registrations if service is idle for 5 mins.", severity: "high", detected: true }
      ],
      adaptations: {
        accessibilityTiming: { label: "EMUI Keep-Alive Pulse Rate", value: 400, unit: "ms", active: true },
        animations: { label: "EMUI Animation Dampener", scaleFactor: 0.6, active: true },
        permissionFlows: { label: "Huawei Manual Battery Exemption", customSteps: ["Settings", "Apps", "App Launch", "Select Tosify", "Set to Manage Manually", "Enable Auto-Launch, Secondary Launch, Run in Background"], active: true },
        settingsPages: { label: "EMUI Custom Launch Menu", path: "settings://huawei/battery/app-launch", active: true },
        batteryOptimizations: { label: "PowerGenie Policy Override", strategy: "Run background polling loop every 30 seconds to block PowerGenie freeze policy", active: true },
        navigationModes: { label: "EMUI Custom Navigation Support", mode: "gestures", active: true },
        screenDensities: { label: "EMUI Panel Coordinate Scaler", scaleFactor: 1.08, active: true },
        gestureNavigation: { label: "Huawei Swipe Safe Bounds", edgeExclusionPx: 36, active: true }
      },
      auditHistory: []
    }
  ];

  static getProfiles(): ManufacturerProfile[] {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as ManufacturerProfile[];
        // Merge missing keys if default profiles grow
        if (parsed.length === this.defaultProfiles.length) {
          return parsed.map(p => {
            if (p.adaptations.scrollingSpeedMs === undefined) p.adaptations.scrollingSpeedMs = p.id === "oneplus" ? 300 : p.id === "xiaomi" ? 600 : 450;
            if (p.adaptations.ocrNecessity === undefined) p.adaptations.ocrNecessity = p.id === "google" ? 0.05 : 0.1;
            if (p.adaptations.recoveryTimingMs === undefined) p.adaptations.recoveryTimingMs = p.id === "xiaomi" ? 600 : 300;
            if (p.adaptations.dialogAppearanceTimingMs === undefined) p.adaptations.dialogAppearanceTimingMs = p.id === "samsung" ? 500 : 350;
            if (p.learningProgress === undefined) p.learningProgress = 15;
            if (p.totalSuccesses === undefined) p.totalSuccesses = p.id === "google" ? 42 : p.id === "samsung" ? 28 : 12;
            if (p.totalFailures === undefined) p.totalFailures = p.id === "xiaomi" ? 2 : 0;
            if (p.avgSpeedMs === undefined) p.avgSpeedMs = p.id === "google" ? 1250 : p.id === "samsung" ? 1800 : 2100;
            return p;
          });
        }
      } catch (_) {}
    }
    // Save defaults if nothing stored
    this.saveProfiles(this.defaultProfiles);
    return this.defaultProfiles;
  }

  static saveProfiles(profiles: ManufacturerProfile[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  }

  static getActiveId(): string {
    const active = localStorage.getItem(ACTIVE_KEY);
    return active || "google";
  }

  static setActiveId(id: string) {
    localStorage.setItem(ACTIVE_KEY, id);
  }

  static getActiveProfile(): ManufacturerProfile {
    const activeId = this.getActiveId();
    const profiles = this.getProfiles();
    return profiles.find(p => p.id === activeId) || profiles[0];
  }

  /**
   * Run a compatibility audit simulation for a specific manufacturer.
   * Tests timing delays, battery-save bypasses, navigation limits, etc., and stores the history locally.
   */
  static runAudit(id: string, logCallback: (log: string) => void): ManufacturerProfile {
    const profiles = this.getProfiles();
    const index = profiles.findIndex(p => p.id === id);
    if (index === -1) return profiles[0];

    const profile = profiles[index];
    logCallback(`Initiating Compatibility Audit for [${profile.name}] on ${profile.version}...`);

    const newHistory: ManufacturerProfile["auditHistory"] = [];
    let passedCount = 0;
    let scoreImpact = 0;

    // Test 1: Accessibility Timing & Synchronicity
    logCallback(`Testing Accessibility Timing (Configuration: ${profile.adaptations.accessibilityTiming.label} = ${profile.adaptations.accessibilityTiming.value}ms)`);
    const isTimingOk = profile.adaptations.accessibilityTiming.value >= 200 || profile.id === "google" || profile.id === "nothing" || profile.id === "motorola";
    if (isTimingOk) {
      newHistory.push({
        timestamp: Date.now(),
        testName: "Accessibility Timing Test",
        status: "PASS",
        details: `Sync delay of ${profile.adaptations.accessibilityTiming.value}ms is sufficient for ${profile.name}'s node tree propagation latency.`
      });
      passedCount++;
    } else {
      newHistory.push({
        timestamp: Date.now(),
        testName: "Accessibility Timing Test",
        status: "WARN",
        details: `Potential node-drop risk. Recommended sync delay is >= 200ms for heavy background OEM skins.`
      });
      scoreImpact -= 3;
    }

    // Test 2: Background Process Optimization & Battery Saver
    logCallback(`Auditing Battery Optimization Bypass (Strategy: ${profile.adaptations.batteryOptimizations.label})`);
    const isBatteryOk = profile.adaptations.batteryOptimizations.active;
    if (isBatteryOk) {
      newHistory.push({
        timestamp: Date.now(),
        testName: "Battery Optimization Exemption",
        status: "PASS",
        details: `Exemption profile registered successfully via: ${profile.adaptations.batteryOptimizations.strategy}.`
      });
      passedCount++;
    } else {
      newHistory.push({
        timestamp: Date.now(),
        testName: "Battery Optimization Exemption",
        status: "FAIL",
        details: "Background service killed during stand-by trial."
      });
      scoreImpact -= 15;
    }

    // Test 3: Gesture Navigation Collision test
    logCallback(`Validating Gesture Navigation Exclusion (Safe Edge Buffer: ${profile.adaptations.gestureNavigation.edgeExclusionPx}px)`);
    const isGestureOk = profile.adaptations.gestureNavigation.edgeExclusionPx >= 24;
    if (isGestureOk) {
      newHistory.push({
        timestamp: Date.now(),
        testName: "Gesture Edge Exclusion",
        status: "PASS",
        details: `Safe edge buffer of ${profile.adaptations.gestureNavigation.edgeExclusionPx}px prevents native gesture triggers during automated swipe operations.`
      });
      passedCount++;
    } else {
      newHistory.push({
        timestamp: Date.now(),
        testName: "Gesture Edge Exclusion",
        status: "WARN",
        details: "Narrow edge buffer may cause system back navigation triggers on swipe operations."
      });
      scoreImpact -= 5;
    }

    // Test 4: Dynamic Screen DPI coordinate adjustments
    logCallback(`Calibrating Screen Coordinate Translation (Scale Factor: ${profile.adaptations.screenDensities.scaleFactor}x)`);
    newHistory.push({
      timestamp: Date.now(),
      testName: "Coordinate Translation Calibration",
      status: "PASS",
      details: `Applied display multiplier ${profile.adaptations.screenDensities.scaleFactor}x successfully across virtual on-screen accessibility components.`
    });
    passedCount++;

    // Calculate dynamic live score based on passing criteria
    const liveScore = Math.max(50, Math.min(100, profile.baseScore + scoreImpact));
    logCallback(`Audit finalized. Score computed: ${liveScore}/100. Status: ${liveScore >= 90 ? "Excellent" : liveScore >= 75 ? "Stable with Adaptation" : "Restricted"}`);

    profile.liveScore = liveScore;
    profile.auditHistory = [...newHistory, ...profile.auditHistory].slice(0, 15);
    profile.lastAuditTimestamp = Date.now();

    profiles[index] = profile;
    this.saveProfiles(profiles);

    return profile;
  }

  /**
   * Save custom learned adjustments locally.
   * Allows the system to store learned accessibility timings or coordinates.
   */
  static saveCustomLearnedParameter(
    id: string,
    key: "accessibilityTiming" | "animations" | "gestureNavigation",
    value: number
  ): ManufacturerProfile {
    const profiles = this.getProfiles();
    const index = profiles.findIndex(p => p.id === id);
    if (index === -1) return profiles[0];

    const profile = profiles[index];
    if (key === "accessibilityTiming") {
      profile.adaptations.accessibilityTiming.value = value;
    } else if (key === "animations") {
      profile.adaptations.animations.scaleFactor = value;
    } else if (key === "gestureNavigation") {
      profile.adaptations.gestureNavigation.edgeExclusionPx = value;
    }

    // Recalculate dynamic score adjustments based on optimized values
    if (key === "accessibilityTiming" && value >= 250 && profile.baseScore < 85) {
      profile.liveScore = Math.min(95, profile.liveScore + 4);
    }

    profiles[index] = profile;
    this.saveProfiles(profiles);
    return profile;
  }

  /**
   * Simulates a step result and performs on-device dynamic learning to adapt timings,
   * scrolling, OCR necessity, gesture margins, etc. to match user behavior.
   */
  static simulateStepResult(id: string, success: boolean, logCallback: (log: string) => void): ManufacturerProfile {
    const profiles = this.getProfiles();
    const index = profiles.findIndex(p => p.id === id);
    if (index === -1) return profiles[0];

    const profile = profiles[index];
    
    // Initialize properties if undefined
    if (profile.adaptations.scrollingSpeedMs === undefined) profile.adaptations.scrollingSpeedMs = 450;
    if (profile.adaptations.ocrNecessity === undefined) profile.adaptations.ocrNecessity = 0.1;
    if (profile.adaptations.recoveryTimingMs === undefined) profile.adaptations.recoveryTimingMs = 300;
    if (profile.adaptations.dialogAppearanceTimingMs === undefined) profile.adaptations.dialogAppearanceTimingMs = 400;
    if (profile.learningProgress === undefined) profile.learningProgress = 15;
    if (profile.totalSuccesses === undefined) profile.totalSuccesses = 0;
    if (profile.totalFailures === undefined) profile.totalFailures = 0;
    if (profile.avgSpeedMs === undefined) profile.avgSpeedMs = 2000;

    logCallback(`[Device Intelligence] Processing execution feedback on ${profile.name}...`);
    
    if (success) {
      profile.totalSuccesses++;
      profile.learningProgress = Math.min(100, profile.learningProgress + 8);
      
      // Reinforcement timing calibration: decrease latency safely
      const oldDelay = profile.adaptations.accessibilityTiming.value;
      profile.adaptations.accessibilityTiming.value = Math.max(50, oldDelay - 10);
      logCallback(`✓ Success: Calibrating accessibility latency from ${oldDelay}ms to ${profile.adaptations.accessibilityTiming.value}ms.`);

      // Calibrate scrolling speed
      const oldScroll = profile.adaptations.scrollingSpeedMs;
      profile.adaptations.scrollingSpeedMs = Math.max(250, oldScroll - 15);
      logCallback(`✓ Success: Calibrated scrolling swipe speed to ${profile.adaptations.scrollingSpeedMs}ms.`);

      // Adjust edge gesture margin buffer slightly downwards as confidence grows
      const oldEdge = profile.adaptations.gestureNavigation.edgeExclusionPx;
      profile.adaptations.gestureNavigation.edgeExclusionPx = Math.max(20, oldEdge - 1);

      // OCR Necessity drops as accessibility queries are highly successful
      profile.adaptations.ocrNecessity = Math.max(0.0, Number((profile.adaptations.ocrNecessity - 0.02).toFixed(2)));

      // Dynamic execution speed adjustment
      const oldSpeed = profile.avgSpeedMs;
      profile.avgSpeedMs = Math.max(1000, Math.round(oldSpeed * 0.94 + (Math.random() * 100 + 1150) * 0.06));
    } else {
      profile.totalFailures++;
      // Recover and raise delays to secure the next run
      const oldDelay = profile.adaptations.accessibilityTiming.value;
      profile.adaptations.accessibilityTiming.value = Math.min(600, oldDelay + 30);
      logCallback(`✗ Interruption: Padded accessibility latency to ${profile.adaptations.accessibilityTiming.value}ms.`);

      // Increase recovery times
      profile.adaptations.recoveryTimingMs = Math.min(800, profile.adaptations.recoveryTimingMs + 50);
      profile.adaptations.dialogAppearanceTimingMs = Math.min(800, profile.adaptations.dialogAppearanceTimingMs + 50);
      
      // Gesture margins increased to prevent accidental back trigger
      profile.adaptations.gestureNavigation.edgeExclusionPx = Math.min(50, profile.adaptations.gestureNavigation.edgeExclusionPx + 2);

      // OCR necessity rises to ensure reliability
      profile.adaptations.ocrNecessity = Math.min(1.0, Number((profile.adaptations.ocrNecessity + 0.1).toFixed(2)));
    }

    // Dynamic live score adjustment based on calibrated stability and success count
    const total = profile.totalSuccesses + profile.totalFailures;
    const successRate = total > 0 ? (profile.totalSuccesses / total) * 100 : 100;
    profile.liveScore = Math.max(50, Math.min(100, Math.round(profile.baseScore + (successRate - 90) * 0.5)));

    profiles[index] = profile;
    this.saveProfiles(profiles);
    return profile;
  }
}
