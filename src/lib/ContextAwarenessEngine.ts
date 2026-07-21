import { AutomationPlan, AutomationStep, OrchestratorTask } from "../types";
import { LocalStorageState } from "./LocalStorageState";

export interface DeviceContext {
  currentTime: string;
  currentDate: string;
  batteryPercentage: number;
  isCharging: boolean;
  isInternetAvailable: boolean;
  isWifiConnected: boolean;
  isBluetoothConnected: boolean;
  locationPermission: 'Granted' | 'Denied' | 'Prompt';
  isGpsEnabled: boolean;
  screenOrientation: 'Portrait' | 'Landscape';
  isDarkMode: boolean;
  areHeadphonesConnected: boolean;
  phoneCallState: 'Idle' | 'Ringing' | 'OffHook';
  dndState: 'Off' | 'Priority' | 'Alarms' | 'TotalSilence';
  ringerMode: 'Normal' | 'Vibrate' | 'Silent';
  isAccessibilityActive: boolean;
  foregroundApp: string;
  isScreenLocked: boolean;
  isDeviceIdle: boolean;
  isBatterySaverActive: boolean;
  memoryPressure: 'Normal' | 'Moderate' | 'Critical';
  freeStorageSpaceGB: number;
  language: string;
  timezone: string;
  hasCalendarEvents: boolean;
  // Dynamic state tracked for duplicate checks
  isFlashlightOn: boolean;
  isAlarmRinging: boolean;
  volumeLevel: number;
  isMuted: boolean;
  youtubeSearchQuery: string;
  youtubePlayingVideo: string;
  youtubePlaybackState: 'Playing' | 'Paused' | 'Stopped';
  youtubeTimelineAdvancing: boolean;
  youtubeVideoPlayerVisible: boolean;
  youtubeControlsRendered: boolean;
}

export interface ContextDecision {
  shouldExecute: boolean;
  reason: string;
  speakAlert?: string;
  alternativeAction?: string;
  proactiveSuggestions?: string[];
  modifyPlan?: (plan: AutomationPlan) => AutomationPlan;
}

export interface ContextEngineStats {
  checksPerformed: number;
  duplicationsAvoided: number;
  safetyBlocksTriggered: number;
  adaptationsApplied: number;
  avgCollectionTimeMs: number;
  lastChecks: { timestamp: number; command: string; reason: string; result: string }[];
}

const STORAGE_KEY_CONTEXT = "toseef_device_context";
const STORAGE_KEY_STATS = "toseef_context_stats";
const STORAGE_KEY_OVERRIDES = "toseef_context_overrides";

const DEFAULT_CONTEXT: DeviceContext = {
  currentTime: "10:15 AM",
  currentDate: "Tuesday, Jul 21, 2026",
  batteryPercentage: 78,
  isCharging: false,
  isInternetAvailable: true,
  isWifiConnected: true,
  isBluetoothConnected: false,
  locationPermission: 'Granted',
  isGpsEnabled: true,
  screenOrientation: 'Portrait',
  isDarkMode: true,
  areHeadphonesConnected: false,
  phoneCallState: 'Idle',
  dndState: 'Off',
  ringerMode: 'Normal',
  isAccessibilityActive: true,
  foregroundApp: "Home Launcher",
  isScreenLocked: false,
  isDeviceIdle: false,
  isBatterySaverActive: true,
  memoryPressure: 'Normal',
  freeStorageSpaceGB: 45.2,
  language: "en-US",
  timezone: "GMT-7",
  hasCalendarEvents: false,
  isFlashlightOn: false,
  isAlarmRinging: false,
  volumeLevel: 60,
  isMuted: false,
  youtubeSearchQuery: "",
  youtubePlayingVideo: "",
  youtubePlaybackState: "Stopped",
  youtubeTimelineAdvancing: false,
  youtubeVideoPlayerVisible: false,
  youtubeControlsRendered: false
};

const DEFAULT_STATS: ContextEngineStats = {
  checksPerformed: 0,
  duplicationsAvoided: 0,
  safetyBlocksTriggered: 0,
  adaptationsApplied: 0,
  avgCollectionTimeMs: 1.2,
  lastChecks: []
};

export class ContextAwarenessEngine {
  private static cachedContext: DeviceContext | null = null;
  private static cacheTimestamp: number = 0;

  // Maximum freshness duration for specific variable types
  private static readonly CACHE_DURATIONS = {
    critical: 1000,   // foregroundApp, phoneCallState, isAlarmRinging
    standard: 5000,   // battery, internet, wifi, bluetooth
    static: 60000     // storage, language, timezone
  };

  private static cachedOverrides: Partial<DeviceContext> | null = null;
  private static saveOverridesTimeout: any = null;
  private static saveContextTimeout: any = null;

  /**
   * Load overrides from localStorage
   */
  public static getOverrides(): Partial<DeviceContext> {
    if (this.cachedOverrides) return this.cachedOverrides;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_OVERRIDES);
      this.cachedOverrides = saved ? JSON.parse(saved) : {};
      return this.cachedOverrides!;
    } catch {
      return {};
    }
  }

  /**
   * Save overrides to localStorage
   */
  public static saveOverrides(overrides: Partial<DeviceContext>): void {
    this.cachedOverrides = overrides;
    if (this.saveOverridesTimeout) return;
    this.saveOverridesTimeout = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(this.cachedOverrides || overrides));
      } catch (err) {
        console.error("Failed to save context overrides", err);
      }
      this.saveOverridesTimeout = null;
    }, 100);
    // Invalidate cache immediately on override save
    this.cachedContext = null;
  }

  /**
   * Dynamically update context variables based on simulated actions
   */
  public static updateContextState(updates: Partial<DeviceContext>): void {
    const context = this.collectContext();
    const newContext = { ...context, ...updates };
    this.cachedContext = newContext;
    this.cacheTimestamp = Date.now();

    if (this.saveContextTimeout) return;
    this.saveContextTimeout = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_CONTEXT, JSON.stringify(this.cachedContext || newContext));
      } catch {
        // safe fallback
      }
      this.saveContextTimeout = null;
    }, 100);
  }

  /**
   * Collect device context in under 20ms using dynamic caching & fallback values
   */
  public static collectContext(forceRefresh: boolean = false): DeviceContext {
    const start = performance.now();
    const now = Date.now();

    // Check if cache is still fresh and can be reused
    if (!forceRefresh && this.cachedContext && (now - this.cacheTimestamp < this.CACHE_DURATIONS.critical)) {
      return this.cachedContext;
    }

    // 1. Core Browser/Web Environment Parameters
    let wifi = true;
    let internet = true;
    try {
      const connSaved = localStorage.getItem("toseef_connectivity_diagnostics");
      if (connSaved) {
        const connDiag = JSON.parse(connSaved);
        internet = connDiag.networkType === "INTERNET_AVAILABLE";
        wifi = connDiag.networkType === "WIFI" || connDiag.networkType === "INTERNET_AVAILABLE";
      } else if (typeof navigator !== 'undefined') {
        internet = navigator.onLine;
        wifi = navigator.onLine;
      }
    } catch {
      if (typeof navigator !== 'undefined') {
        internet = navigator.onLine;
        wifi = navigator.onLine;
      }
    }

    let darkMode = true;
    if (typeof window !== 'undefined' && window.matchMedia) {
      darkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    let orientation: 'Portrait' | 'Landscape' = 'Portrait';
    if (typeof window !== 'undefined' && window.screen) {
      const angle = window.screen.orientation?.angle || 0;
      orientation = (angle === 90 || angle === 270) ? 'Landscape' : 'Portrait';
    }

    // Get current calendar count
    let hasEvents = false;
    try {
      const events = LocalStorageState.getCalendarEvents();
      hasEvents = events && events.length > 0;
    } catch {
      // safe fallback
    }

    // 2. Fetch Base Simulated/Device Context from Storage
    let storedContext: DeviceContext;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CONTEXT);
      storedContext = saved ? JSON.parse(saved) : { ...DEFAULT_CONTEXT };
    } catch {
      storedContext = { ...DEFAULT_CONTEXT };
    }

    // Combine web environment details with stored details
    const assembled: DeviceContext = {
      ...storedContext,
      currentTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      currentDate: new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' }),
      isInternetAvailable: internet,
      isWifiConnected: wifi && internet,
      isDarkMode: darkMode,
      screenOrientation: orientation,
      hasCalendarEvents: hasEvents
    };

    // 3. Apply Developer Overrides (Simulating Android hardware state changes)
    const overrides = this.getOverrides();
    const finalContext = {
      ...assembled,
      ...overrides
    };

    // Save assembled back to maintain latest real-time variables (time, dates) asynchronously
    if (!this.saveContextTimeout) {
      this.saveContextTimeout = setTimeout(() => {
        try {
          localStorage.setItem(STORAGE_KEY_CONTEXT, JSON.stringify(this.cachedContext || finalContext));
        } catch {
          // safe fallback
        }
        this.saveContextTimeout = null;
      }, 100);
    }

    // Update cache
    this.cachedContext = finalContext;
    this.cacheTimestamp = now;

    // Log telemetry speed check
    const duration = performance.now() - start;
    this.updateAvgCollectionTime(duration);

    return finalContext;
  }

  /**
   * Intelligent pre-automation decision making
   */
  public static evaluateDecision(command: string, executor: string): ContextDecision {
    const context = this.collectContext();
    const cleanCommand = command.toLowerCase().trim();
    
    this.incrementStats('checksPerformed');

    // Rule 1: Is another phone call already active?
    if (context.phoneCallState === 'OffHook' && (executor === 'PhoneCallExecutor' || cleanCommand.includes("call ") || cleanCommand.includes("dial "))) {
      this.incrementStats('safetyBlocksTriggered');
      const reason = "Device is already engaged in an active phone call.";
      this.logCheck(command, reason, "Blocked");
      return {
        shouldExecute: false,
        reason,
        speakAlert: "You are already in an active call. Would you like to end the current call first?",
        alternativeAction: "ASK_END_CALL_FIRST"
      };
    }

    // Rule 2: Is Bluetooth state already in matching condition to avoid duplicate operations?
    if (cleanCommand.includes("bluetooth")) {
      const isTurnOn = cleanCommand.includes("on") || cleanCommand.includes("enable") || cleanCommand.includes("start");
      const isTurnOff = cleanCommand.includes("off") || cleanCommand.includes("disable") || cleanCommand.includes("stop");

      if (isTurnOn && context.isBluetoothConnected) {
        this.incrementStats('duplicationsAvoided');
        const reason = "Bluetooth is already enabled.";
        this.logCheck(command, reason, "Bypassed");
        return {
          shouldExecute: false,
          reason,
          speakAlert: "Bluetooth is already on."
        };
      }
      if (isTurnOff && !context.isBluetoothConnected) {
        this.incrementStats('duplicationsAvoided');
        const reason = "Bluetooth is already disabled.";
        this.logCheck(command, reason, "Bypassed");
        return {
          shouldExecute: false,
          reason,
          speakAlert: "Bluetooth is already off."
        };
      }
    }

    // Rule 3: Is Flashlight state already matching?
    if (cleanCommand.includes("flashlight") || cleanCommand.includes("torch")) {
      const isTurnOn = cleanCommand.includes("on") || cleanCommand.includes("enable") || cleanCommand.includes("start");
      const isTurnOff = cleanCommand.includes("off") || cleanCommand.includes("disable") || cleanCommand.includes("stop");

      if (isTurnOn && context.isFlashlightOn) {
        this.incrementStats('duplicationsAvoided');
        const reason = "Flashlight is already on.";
        this.logCheck(command, reason, "Bypassed");
        return {
          shouldExecute: false,
          reason,
          speakAlert: "Flashlight is already on."
        };
      }
      if (isTurnOff && !context.isFlashlightOn) {
        this.incrementStats('duplicationsAvoided');
        const reason = "Flashlight is already off.";
        this.logCheck(command, reason, "Bypassed");
        return {
          shouldExecute: false,
          reason,
          speakAlert: "Flashlight is already off."
        };
      }
    }

    // Rule 4: Is Wifi state already matching?
    if (cleanCommand.includes("wifi") || cleanCommand.includes("wi-fi")) {
      const isTurnOn = cleanCommand.includes("on") || cleanCommand.includes("enable") || cleanCommand.includes("start");
      const isTurnOff = cleanCommand.includes("off") || cleanCommand.includes("disable") || cleanCommand.includes("stop");

      if (isTurnOn && context.isWifiConnected) {
        this.incrementStats('duplicationsAvoided');
        const reason = "Wi-Fi is already connected.";
        this.logCheck(command, reason, "Bypassed");
        return {
          shouldExecute: false,
          reason,
          speakAlert: "Wi-Fi is already on and connected."
        };
      }
      if (isTurnOff && !context.isWifiConnected) {
        this.incrementStats('duplicationsAvoided');
        const reason = "Wi-Fi is already disconnected.";
        this.logCheck(command, reason, "Bypassed");
        return {
          shouldExecute: false,
          reason,
          speakAlert: "Wi-Fi is already off."
        };
      }
    }

    // Rule 5: Is YouTube already in the foreground?
    if (cleanCommand.includes("youtube") && executor === "YouTubeExecutor") {
      if (context.foregroundApp === "YouTube") {
        this.incrementStats('adaptationsApplied');
        const reason = "YouTube is already in the foreground, skipping launcher open step.";
        this.logCheck(command, reason, "Adapted");
        return {
          shouldExecute: true,
          reason,
          modifyPlan: (plan: AutomationPlan) => {
            // Skip LAUNCH step and proceed to next interactions directly
            const steps = plan.steps.filter(s => s.action !== 'LAUNCH');
            return { ...plan, steps };
          }
        };
      }
    }

    // Rule 6: Is Chrome already in the foreground?
    if ((cleanCommand.includes("chrome") || cleanCommand.includes("browser") || cleanCommand.includes("search")) && executor === "ChromeExecutor") {
      if (context.foregroundApp === "Chrome") {
        this.incrementStats('adaptationsApplied');
        const reason = "Chrome browser is already in the foreground, skipping relaunch step.";
        this.logCheck(command, reason, "Adapted");
        return {
          shouldExecute: true,
          reason,
          modifyPlan: (plan: AutomationPlan) => {
            const steps = plan.steps.filter(s => s.action !== 'LAUNCH');
            return { ...plan, steps };
          }
        };
      }
    }

    // Rule 7: Is the device ready / accessibility enabled?
    if (!context.isAccessibilityActive) {
      this.incrementStats('safetyBlocksTriggered');
      const reason = "Accessibility service is currently disconnected or inactive.";
      this.logCheck(command, reason, "Blocked");
      return {
        shouldExecute: false,
        reason,
        speakAlert: "I can't click on the screen because the Accessibility Service is disconnected. Please re-enable it."
      };
    }

    // Rule 8: Battery critically low check
    if (context.batteryPercentage < 15 && !context.isCharging) {
      this.incrementStats('adaptationsApplied');
      const reason = "Battery critically low (<15%). Optimization applied to throttle step delay speed.";
      this.logCheck(command, reason, "Adapted with warnings");
      return {
        shouldExecute: true,
        reason,
        speakAlert: "Warning: Your battery is critically low. I will execute the task slowly to preserve power.",
        proactiveSuggestions: ["Enable Battery Saver Mode"]
      };
    }

    // Default: Allow standard execution
    this.logCheck(command, "Device environment verified and ready.", "Allowed");
    return {
      shouldExecute: true,
      reason: "Device state optimized and ready."
    };
  }

  /**
   * Trigger proactive context-driven actions on condition match
   */
  public static evaluateProactiveTriggers(): string[] {
    const context = this.collectContext();
    const suggestions: string[] = [];

    // Trigger A: Critically low battery and not charging
    if (context.batteryPercentage < 15 && !context.isCharging) {
      suggestions.push("🔋 Critically Low Battery! Enable Power Saver mode?");
    }

    // Trigger B: Headphones connected and in home screen
    if (context.areHeadphonesConnected && context.foregroundApp === "Home Launcher") {
      suggestions.push("🎧 Headphones Connected! Open Spotify or YouTube Music?");
    }

    // Trigger C: Alarm actively ringing
    if (context.isAlarmRinging) {
      suggestions.push("⏰ Alarm ringing: Snooze for 10 minutes or Dismiss now?");
    }

    // Trigger D: Internet lost
    if (!context.isInternetAvailable) {
      suggestions.push("⚠️ Network connection lost. Automatically switched to Offline AI.");
    }

    // Trigger E: Missed reminder
    try {
      const reminders = LocalStorageState.getReminders();
      const now = Date.now();
      const missed = reminders.find(r => r.status === 'active' && r.triggerAt < now);
      if (missed) {
        suggestions.push(`📝 Missed task: "${missed.title}". Mark complete now?`);
      }
    } catch {
      // safe fallback
    }

    return suggestions;
  }

  /**
   * Handle interruptions or overlay changes during active steps
   * Returns 'pause' if workflow execution must temporarily halt, otherwise 'continue'
   */
  public static auditInterruption(currentExecutor: string): 'pause' | 'continue' {
    const context = this.collectContext(true); // force refresh on hot check

    // Ringing call blocks any visual automation clicks
    if (context.phoneCallState === 'Ringing') {
      console.warn("[ContextEngine] Ringing call detected. Pausing background touches.");
      return 'pause';
    }

    // User locked the screen
    if (context.isScreenLocked) {
      console.warn("[ContextEngine] Device locked. Pausing execution.");
      return 'pause';
    }

    // System is heavily constrained or idle changed
    if (context.memoryPressure === 'Critical') {
      console.warn("[ContextEngine] Critical memory constraint. Delaying operation.");
      return 'pause';
    }

    return 'continue';
  }

  /**
   * Statistics & self-optimization telemetry
   */
  public static getStatistics(): ContextEngineStats {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_STATS);
      return saved ? JSON.parse(saved) : { ...DEFAULT_STATS };
    } catch {
      return { ...DEFAULT_STATS };
    }
  }

  private static saveStatistics(stats: ContextEngineStats): void {
    try {
      localStorage.setItem(STORAGE_KEY_STATS, JSON.stringify(stats));
    } catch (err) {
      console.error("Failed to save context statistics", err);
    }
  }

  private static incrementStats(key: keyof Omit<ContextEngineStats, 'avgCollectionTimeMs' | 'lastChecks'>): void {
    const stats = this.getStatistics();
    (stats[key] as number) += 1;
    this.saveStatistics(stats);
  }

  private static updateAvgCollectionTime(timeMs: number): void {
    const stats = this.getStatistics();
    stats.avgCollectionTimeMs = parseFloat(((stats.avgCollectionTimeMs * 9 + timeMs) / 10).toFixed(2));
    this.saveStatistics(stats);
  }

  private static logCheck(command: string, reason: string, result: string): void {
    const stats = this.getStatistics();
    stats.lastChecks.unshift({
      timestamp: Date.now(),
      command,
      reason,
      result
    });
    if (stats.lastChecks.length > 25) {
      stats.lastChecks.pop();
    }
    this.saveStatistics(stats);
  }

  public static clearStats(): void {
    this.saveStatistics({ ...DEFAULT_STATS });
  }

  /**
   * Reset local device state to defaults
   */
  public static resetToDefaultContext(): void {
    try {
      localStorage.setItem(STORAGE_KEY_CONTEXT, JSON.stringify(DEFAULT_CONTEXT));
      localStorage.removeItem(STORAGE_KEY_OVERRIDES);
      this.cachedContext = null;
    } catch {
      // safe fallback
    }
  }
}
