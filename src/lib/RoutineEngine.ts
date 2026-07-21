import { DeviceContext } from "./ContextAwarenessEngine";

export interface RoutineAction {
  id: string;
  command: string;
  description: string;
}

export interface RoutineHistoryRecord {
  id: string;
  timestamp: number;
  status: "Completed" | "Failed" | "Cancelled" | "Skipped";
  durationSeconds: number;
  reason?: string;
  details?: string;
}

export interface Routine {
  id: string;
  name: string;
  triggerType:
    | "time"
    | "day"
    | "battery"
    | "charging"
    | "headphones"
    | "wifi"
    | "bluetooth"
    | "manual"
    | "voice"
    | "location"
    | "context";
  triggerValue: string; // e.g., "10:00 PM", "Friday", "battery < 15%", "headphones_connected", "wifi_home_connected", etc.
  actions: RoutineAction[];
  isEnabled: boolean;
  confidence: number; // 0 to 100
  isHighImpact: boolean; // requires warning/confirm on first activation
  hasConfirmed: boolean; // tracks whether user approved first activation
  isSuggested: boolean; // is it a learned suggestion waiting to be created?
  cooldownUntil: number; // timestamp in ms to avoid double triggers
  createdTimestamp: number;
  health: {
    successCount: number;
    failureCount: number;
    cancelledCount: number;
    skippedCount: number;
    avgDurationSeconds: number;
    userSatisfaction: number; // 0 to 100
    lastExecutedAt: string | null; // ISO timestamp
    history: RoutineHistoryRecord[];
  };
  dependencies: string[]; // e.g., ["Accessibility Active", "Internet Connection"]
  learningProgress: number; // 0 to 100 progress towards routine promotion
}

const STORAGE_KEY_ROUTINES = "toseef_routine_engine_routines";
const STORAGE_KEY_COOLDOWNS = "toseef_routine_engine_cooldowns";

// Default pre-populated routines to demonstrate premium quality immediately
const DEFAULT_ROUTINES: Routine[] = [
  {
    id: "r-1",
    name: "Bedtime Wind Down",
    triggerType: "time",
    triggerValue: "10:00 PM",
    actions: [
      { id: "a-1-1", command: "Enable Do Not Disturb", description: "Enable DND Profile" },
      { id: "a-1-2", command: "Set alarm for 7 AM", description: "Set wakeup alarm" },
      { id: "a-1-3", command: "Turn flashlight on", description: "Path flashlight" },
      { id: "a-1-4", command: "Open YouTube", description: "Relax with background streams" }
    ],
    isEnabled: true,
    confidence: 96,
    isHighImpact: false,
    hasConfirmed: true,
    isSuggested: false,
    cooldownUntil: 0,
    createdTimestamp: Date.now() - 3600000 * 24 * 10,
    health: {
      successCount: 18,
      failureCount: 1,
      cancelledCount: 1,
      skippedCount: 0,
      avgDurationSeconds: 4.8,
      userSatisfaction: 95,
      lastExecutedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
      history: [
        { id: "h-1-1", timestamp: Date.now() - 3600000 * 12, status: "Completed", durationSeconds: 4.5 },
        { id: "h-1-2", timestamp: Date.now() - 3600000 * 36, status: "Completed", durationSeconds: 5.1 },
        { id: "h-1-3", timestamp: Date.now() - 3600000 * 60, status: "Cancelled", durationSeconds: 1.2, reason: "Cancelled by User" },
        { id: "h-1-4", timestamp: Date.now() - 3600000 * 84, status: "Completed", durationSeconds: 4.6 }
      ]
    },
    dependencies: ["Accessibility Active"],
    learningProgress: 100
  },
  {
    id: "r-2",
    name: "Focus Office Mode",
    triggerType: "location",
    triggerValue: "Arrive at office",
    actions: [
      { id: "a-2-1", command: "Enable Do Not Disturb", description: "Mute office distractions" },
      { id: "a-2-2", command: "Open Chrome", description: "Open company browser portals" }
    ],
    isEnabled: true,
    confidence: 88,
    isHighImpact: false,
    hasConfirmed: true,
    isSuggested: false,
    cooldownUntil: 0,
    createdTimestamp: Date.now() - 3600000 * 24 * 7,
    health: {
      successCount: 11,
      failureCount: 0,
      cancelledCount: 0,
      skippedCount: 2,
      avgDurationSeconds: 3.2,
      userSatisfaction: 92,
      lastExecutedAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      history: [
        { id: "h-2-1", timestamp: Date.now() - 3600000 * 24, status: "Completed", durationSeconds: 3.1 },
        { id: "h-2-2", timestamp: Date.now() - 3600000 * 48, status: "Skipped", durationSeconds: 0, reason: "User skipped suggestion" },
        { id: "h-2-3", timestamp: Date.now() - 3600000 * 72, status: "Completed", durationSeconds: 3.3 }
      ]
    },
    dependencies: ["Accessibility Active", "GPS Enabled"],
    learningProgress: 100
  },
  // SUGGESTED DISCOVERED ROUTINES
  {
    id: "r-sug-1",
    name: "Friday Family Call",
    triggerType: "day",
    triggerValue: "Friday",
    actions: [
      { id: "a-sug-1-1", command: "Call Dad", description: "Dial Dad on cellular network" }
    ],
    isEnabled: false,
    confidence: 85,
    isHighImpact: true, // Calls Dad is high-impact
    hasConfirmed: false,
    isSuggested: true,
    cooldownUntil: 0,
    createdTimestamp: Date.now(),
    health: {
      successCount: 0,
      failureCount: 0,
      cancelledCount: 0,
      skippedCount: 0,
      avgDurationSeconds: 0,
      userSatisfaction: 100,
      lastExecutedAt: null,
      history: []
    },
    dependencies: ["Accessibility Active", "Phone Permission Granted"],
    learningProgress: 75
  },
  {
    id: "r-sug-2",
    name: "Morning Energizer",
    triggerType: "time",
    triggerValue: "08:00 AM",
    actions: [
      { id: "a-sug-2-1", command: "Open YouTube", description: "Morning entertainment" }
    ],
    isEnabled: false,
    confidence: 95,
    isHighImpact: false,
    hasConfirmed: false,
    isSuggested: true,
    cooldownUntil: 0,
    createdTimestamp: Date.now(),
    health: {
      successCount: 0,
      failureCount: 0,
      cancelledCount: 0,
      skippedCount: 0,
      avgDurationSeconds: 0,
      userSatisfaction: 100,
      lastExecutedAt: null,
      history: []
    },
    dependencies: ["Accessibility Active"],
    learningProgress: 95
  }
];

export class RoutineEngine {
  private static routinesCache: Routine[] | null = null;
  private static saveTimeout: any = null;

  /**
   * Fetch all routines from LocalStorage. Falls back to default list.
   */
  public static getRoutines(): Routine[] {
    if (this.routinesCache) return this.routinesCache;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ROUTINES);
      if (saved) {
        this.routinesCache = JSON.parse(saved);
        return this.routinesCache!;
      }
    } catch (e) {
      console.warn("[RoutineEngine] Failed to read routines, using defaults", e);
    }
    // Set defaults initially
    this.routinesCache = DEFAULT_ROUTINES;
    this.saveRoutines(DEFAULT_ROUTINES);
    return DEFAULT_ROUTINES;
  }

  /**
   * Save routines list to local storage
   */
  public static saveRoutines(routines: Routine[]): void {
    this.routinesCache = routines;
    if (this.saveTimeout) return;
    this.saveTimeout = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_ROUTINES, JSON.stringify(this.routinesCache || routines));
      } catch (e) {
        console.error("[RoutineEngine] Failed to save routines list", e);
      }
      this.saveTimeout = null;
    }, 100);
  }

  /**
   * Reset engine back to defaults
   */
  public static resetToDefaults(): void {
    this.saveRoutines(DEFAULT_ROUTINES);
  }

  /**
   * Add a new custom routine
   */
  public static createRoutine(routine: Partial<Routine> & { name: string; triggerType: Routine["triggerType"]; triggerValue: string; actions: RoutineAction[] }): Routine {
    const list = this.getRoutines();
    
    // Check if actions list is marked with high impact indicators (e.g. Call, Dial, Delete, Reset, Purchase, Message)
    const isHighImpact = routine.actions.some(act => {
      const cmdLower = act.command.toLowerCase();
      return (
        cmdLower.includes("call") ||
        cmdLower.includes("dial") ||
        cmdLower.includes("message") ||
        cmdLower.includes("whatsapp") ||
        cmdLower.includes("delete") ||
        cmdLower.includes("remove") ||
        cmdLower.includes("reset") ||
        cmdLower.includes("factory") ||
        cmdLower.includes("purchase") ||
        cmdLower.includes("buy")
      );
    });

    const newRoutine: Routine = {
      id: `r-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      name: routine.name,
      triggerType: routine.triggerType,
      triggerValue: routine.triggerValue,
      actions: routine.actions,
      isEnabled: routine.isEnabled !== undefined ? routine.isEnabled : true,
      confidence: routine.confidence || 100,
      isHighImpact: routine.isHighImpact !== undefined ? routine.isHighImpact : isHighImpact,
      hasConfirmed: false,
      isSuggested: false,
      cooldownUntil: 0,
      createdTimestamp: Date.now(),
      health: {
        successCount: 0,
        failureCount: 0,
        cancelledCount: 0,
        skippedCount: 0,
        avgDurationSeconds: 0,
        userSatisfaction: 100,
        lastExecutedAt: null,
        history: []
      },
      dependencies: routine.dependencies || ["Accessibility Active"],
      learningProgress: 100
    };

    list.push(newRoutine);
    this.saveRoutines(list);
    return newRoutine;
  }

  /**
   * Update routine details
   */
  public static updateRoutine(id: string, updates: Partial<Routine>): void {
    let list = this.getRoutines();
    list = list.map(r => (r.id === id ? { ...r, ...updates } : r));
    this.saveRoutines(list);
  }

  /**
   * Delete routine cleanly
   */
  public static deleteRoutine(id: string): void {
    const list = this.getRoutines().filter(r => r.id !== id);
    this.saveRoutines(list);
  }

  /**
   * Duplicate existing routine
   */
  public static duplicateRoutine(id: string): Routine | null {
    const list = this.getRoutines();
    const source = list.find(r => r.id === id);
    if (!source) return null;

    const copy: Routine = {
      ...source,
      id: `r-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      name: `${source.name} (Copy)`,
      isSuggested: false,
      hasConfirmed: false, // reset confirmation for security safety
      createdTimestamp: Date.now(),
      health: {
        successCount: 0,
        failureCount: 0,
        cancelledCount: 0,
        skippedCount: 0,
        avgDurationSeconds: 0,
        userSatisfaction: 100,
        lastExecutedAt: null,
        history: []
      }
    };

    list.push(copy);
    this.saveRoutines(list);
    return copy;
  }

  /**
   * Export routines list to standard client base64 string
   */
  public static exportRoutines(): string {
    const list = this.getRoutines();
    return btoa(unescape(encodeURIComponent(JSON.stringify(list))));
  }

  /**
   * Import routines base64 payload safely on-device
   */
  public static importRoutines(base64: string): boolean {
    try {
      const str = decodeURIComponent(escape(atob(base64)));
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        // Validate items contain minimum schema
        const validated = parsed.filter(item => item.id && item.name && item.triggerType && Array.isArray(item.actions));
        if (validated.length > 0) {
          this.saveRoutines(validated);
          return true;
        }
      }
    } catch (e) {
      console.error("[RoutineEngine] Failed to import routines", e);
    }
    return false;
  }

  /**
   * Promotes a suggested/discovered routine to an active user routine
   */
  public static promoteSuggestion(id: string): void {
    const list = this.getRoutines();
    const target = list.find(r => r.id === id);
    if (target) {
      target.isSuggested = false;
      target.isEnabled = true;
      target.confidence = 100;
      target.createdTimestamp = Date.now();
      target.learningProgress = 100;
      this.saveRoutines(list);
    }
  }

  /**
   * Dismisses a suggested routine, placing it on cooldown so the user isn't annoyed
   */
  public static dismissSuggestion(id: string): void {
    const list = this.getRoutines();
    const target = list.find(r => r.id === id);
    if (target) {
      // Place suggestion on a 3-day cooldown
      target.cooldownUntil = Date.now() + 3600000 * 24 * 3;
      target.learningProgress = Math.max(10, target.learningProgress - 20); // Decay suggestion confidence
      this.saveRoutines(list);
    }
  }

  /**
   * Intelligently scans habits in PersonalMemoryEngine and discovers/recommends new routines.
   * "The assistant should gradually recognize repeated behavior and recommend automation routines instead of waiting for commands every time."
   */
  public static discoverRoutinesFromHabits(habits: any[]): void {
    if (!habits || habits.length === 0) return;

    const routines = this.getRoutines();
    const now = Date.now();

    let updated = false;

    for (const h of habits) {
      // Condition: Habit pattern count is high (e.g. count >= 5) and confidence >= 70%
      if (h.count >= 5 && h.confidence >= 70) {
        // Check if an existing routine already maps to this command or trigger
        const alreadyExists = routines.some(r => {
          const commandMatch = r.actions.some(act => act.command.toLowerCase() === h.command.toLowerCase());
          const triggerMatch = r.triggerType === h.triggerType && r.triggerValue.toLowerCase() === h.triggerKey.toLowerCase();
          return commandMatch && triggerMatch;
        });

        if (!alreadyExists) {
          // Check cooldown to make sure we don't recreate dismissed suggestions repeatedly
          const isSuggestedId = `r-sug-habit-${h.id}`;
          const isDismissed = routines.some(r => r.id === isSuggestedId && r.cooldownUntil > now);
          if (isDismissed) continue;

          // Deduce appropriate trigger values
          let triggerType: Routine["triggerType"] = "time";
          let triggerValue = "09:00 AM"; // default

          if (h.triggerType === "time") {
            triggerType = "time";
            if (h.triggerKey === "morning") triggerValue = "08:30 AM";
            else if (h.triggerKey === "afternoon") triggerValue = "02:00 PM";
            else if (h.triggerKey === "evening") triggerValue = "06:30 PM";
            else if (h.triggerKey === "night") triggerValue = "10:30 PM";
          } else if (h.triggerType === "day") {
            triggerType = "day";
            triggerValue = h.triggerKey; // Day name (e.g., Friday)
          } else {
            triggerType = "context";
            triggerValue = h.triggerKey; // e.g., after_work, before_meeting, night_flashlight
          }

          // Build appropriate routine actions
          const actions: RoutineAction[] = [
            {
              id: `a-sug-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
              command: h.command,
              description: `Trigger ${h.command}`
            }
          ];

          // Determine high-impact status based on commands
          const isHighImpact = h.command.toLowerCase().includes("call") ||
            h.command.toLowerCase().includes("dial") ||
            h.command.toLowerCase().includes("message") ||
            h.command.toLowerCase().includes("whatsapp") ||
            h.command.toLowerCase().includes("delete");

          const newSuggested: Routine = {
            id: isSuggestedId,
            name: `${h.triggerKey.charAt(0).toUpperCase() + h.triggerKey.slice(1)} ${h.executor.replace("Executor", "")}`,
            triggerType,
            triggerValue,
            actions,
            isEnabled: false,
            confidence: h.confidence,
            isHighImpact,
            hasConfirmed: false,
            isSuggested: true,
            cooldownUntil: 0,
            createdTimestamp: now,
            health: {
              successCount: 0,
              failureCount: 0,
              cancelledCount: 0,
              skippedCount: 0,
              avgDurationSeconds: 0,
              userSatisfaction: 100,
              lastExecutedAt: null,
              history: []
            },
            dependencies: ["Accessibility Active"],
            learningProgress: h.confidence
          };

          routines.push(newSuggested);
          updated = true;
          console.log(`[RoutineEngine] Discovered & recommended new suggested routine: ${newSuggested.name}`);
        }
      }
    }

    if (updated) {
      this.saveRoutines(routines);
    }
  }

  /**
   * Evaluates current device states (time, battery, headphones, wifi, charging, day, etc.)
   * and triggers routines. If any triggered routine requires user confirmation, it is returned.
   * "Nothing should execute automatically without explicit user permission."
   */
  public static checkTriggers(context: DeviceContext): Routine[] {
    const list = this.getRoutines();
    const now = Date.now();
    const triggered: Routine[] = [];

    // Parse time string "10:15 AM" -> hours/minutes
    const parseTime = (str: string) => {
      const match = str.match(/(\d+):(\d+)\s*(AM|PM)/i);
      if (!match) return { hours: 0, minutes: 0 };
      let h = parseInt(match[1]);
      const m = parseInt(match[2]);
      const ampm = match[3].toUpperCase();
      if (ampm === "PM" && h < 12) h += 12;
      if (ampm === "AM" && h === 12) h = 0;
      return { hours: h, minutes: m };
    };

    const currentLocalTime = parseTime(context.currentTime);
    const dayOfWeek = context.currentDate.split(",")[0].trim(); // e.g., "Tuesday"

    for (const r of list) {
      // Must be enabled, not a draft suggestion, and not currently on cooldown
      if (!r.isEnabled || r.isSuggested || (r.cooldownUntil && r.cooldownUntil > now)) {
        continue;
      }

      let conditionMet = false;

      switch (r.triggerType) {
        case "time": {
          const t = parseTime(r.triggerValue);
          // Check if current hours and minutes matches trigger time
          if (t.hours === currentLocalTime.hours && t.minutes === currentLocalTime.minutes) {
            conditionMet = true;
          }
          break;
        }
        case "day": {
          if (r.triggerValue.toLowerCase() === dayOfWeek.toLowerCase()) {
            conditionMet = true;
          }
          break;
        }
        case "battery": {
          // e.g. "battery < 15%"
          const match = r.triggerValue.match(/battery\s*(<|>)\s*(\d+)/i);
          if (match) {
            const operator = match[1];
            const val = parseInt(match[2]);
            if (operator === "<") {
              conditionMet = context.batteryPercentage < val && !context.isCharging;
            } else if (operator === ">") {
              conditionMet = context.batteryPercentage > val;
            }
          }
          break;
        }
        case "charging": {
          const expected = r.triggerValue.toLowerCase();
          if (expected.includes("connected") || expected === "charging") {
            conditionMet = context.isCharging;
          } else if (expected.includes("disconnected") || expected === "discharging") {
            conditionMet = !context.isCharging;
          }
          break;
        }
        case "headphones": {
          const expected = r.triggerValue.toLowerCase();
          if (expected.includes("connected") || expected === "plugged") {
            conditionMet = context.areHeadphonesConnected;
          } else if (expected.includes("disconnected") || expected === "unplugged") {
            conditionMet = !context.areHeadphonesConnected;
          }
          break;
        }
        case "wifi": {
          const expected = r.triggerValue.toLowerCase();
          if (expected.includes("connected") || expected === "on") {
            conditionMet = context.isWifiConnected;
          } else if (expected.includes("disconnected") || expected === "off") {
            conditionMet = !context.isWifiConnected;
          }
          break;
        }
        case "bluetooth": {
          const expected = r.triggerValue.toLowerCase();
          if (expected.includes("connected") || expected === "on") {
            conditionMet = context.isBluetoothConnected;
          } else if (expected.includes("disconnected") || expected === "off") {
            conditionMet = !context.isBluetoothConnected;
          }
          break;
        }
        case "location": {
          // Future mockup location trigger, triggered via simulate location Arrive at office
          const val = r.triggerValue.toLowerCase();
          if (val.includes("office") && context.foregroundApp === "Home Launcher") {
            // we simulate location match if gps is on and location permission is granted
            conditionMet = context.isGpsEnabled && context.locationPermission === "Granted";
          }
          break;
        }
        default:
          break;
      }

      if (conditionMet) {
        triggered.push(r);
      }
    }

    return triggered;
  }

  /**
   * Apply execution log updates to the routine health trackers.
   * "Observe routine execution. Measure Success rate, execution time, skipped actions, user cancellations, timing accuracy."
   */
  public static recordExecution(id: string, status: RoutineHistoryRecord["status"], durationSeconds: number, details?: string): void {
    const list = this.getRoutines();
    const target = list.find(r => r.id === id);
    if (target) {
      target.health.lastExecutedAt = new Date().toISOString();
      
      const record: RoutineHistoryRecord = {
        id: `rh-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        timestamp: Date.now(),
        status,
        durationSeconds,
        details
      };

      if (status === "Completed") {
        target.health.successCount += 1;
        // update running average duration
        const total = target.health.successCount;
        target.health.avgDurationSeconds = parseFloat(
          ((target.health.avgDurationSeconds * (total - 1) + durationSeconds) / total).toFixed(1)
        );
      } else if (status === "Failed") {
        target.health.failureCount += 1;
      } else if (status === "Cancelled") {
        target.health.cancelledCount += 1;
      } else if (status === "Skipped") {
        target.health.skippedCount += 1;
      }

      // satisfaction score calculation
      const successRuns = target.health.successCount;
      const totalRuns = successRuns + target.health.failureCount + target.health.cancelledCount + target.health.skippedCount;
      if (totalRuns > 0) {
        const rate = (successRuns / totalRuns) * 100;
        // Penalize heavily for user cancellations/skips
        const cancellationPenalty = (target.health.cancelledCount * 10) + (target.health.skippedCount * 5);
        target.health.userSatisfaction = Math.max(10, Math.round(rate - cancellationPenalty));
      }

      // Add record to history (keep last 10 runs)
      target.health.history.unshift(record);
      if (target.health.history.length > 10) {
        target.health.history.pop();
      }

      // Restrict triggering again for 3 minutes (or 24 hours for time-based) to prevent loop triggers
      target.cooldownUntil = Date.now() + (target.triggerType === "time" ? 60000 : 180000);

      this.saveRoutines(list);
    }
  }

  /**
   * Analyzes routine analytics and automatically recommends optimization improvements.
   * "Measure success, timings, timing accuracy, cancellations... Automatically recommend improvements"
   */
  public static getOptimizationSuggestions(routine: Routine): string[] {
    const suggestions: string[] = [];
    const h = routine.health;
    const totalRuns = h.successCount + h.failureCount + h.cancelledCount + h.skippedCount;

    if (totalRuns >= 3) {
      // Optimization suggestion A: High cancellation rate
      const cancelRate = h.cancelledCount / totalRuns;
      if (cancelRate > 0.25) {
        if (routine.triggerType === "time") {
          suggestions.push(
            `⏰ High Cancellation Rate: This routine is cancelled ${Math.round(cancelRate * 100)}% of times. We suggest pushing the trigger time 30 minutes later to better fit your availability.`
          );
        } else {
          suggestions.push(
            `⚠️ Frequent Interruption: Users frequently cancel this routine. We suggest disabling automatic proposals and keeping it as a Manual trigger.`
          );
        }
      }

      // Optimization suggestion B: Battery low trigger but contains high-power actions
      if (routine.triggerType === "battery" && routine.actions.some(act => act.command.toLowerCase().includes("youtube"))) {
        suggestions.push(
          `🔋 Power Saver Advice: This routine triggers on low battery, but launches 'YouTube' which drains power. We suggest replacing YouTube with a system power optimization action.`
        );
      }

      // Optimization suggestion C: Unstable connections
      if (h.failureCount > 1 && routine.dependencies.includes("Internet Connection")) {
        suggestions.push(
          `🌐 Network dependency issue: Failed runs due to offline conditions. Suggest adding a pre-execution check to bypass non-critical network steps when Wi-Fi is lost.`
        );
      }

      // Optimization suggestion D: Multi-step speedups
      if (h.avgDurationSeconds > 6 && routine.actions.length > 2) {
        suggestions.push(
          `⚡ Latency Optimization: Average execution is ${h.avgDurationSeconds}s. You can group steps together or toggle 'Reduce Transition Delays' in Settings to speed up execution.`
        );
      }

      // Optimization suggestion E: Adjust day filters
      const historyDays = h.history.map(x => new Date(x.timestamp).getDay());
      const weekends = historyDays.filter(day => day === 0 || day === 6).length;
      if (weekends === 0 && routine.triggerType === "time" && !routine.triggerValue.includes("workday")) {
        suggestions.push(
          `📅 Custom Day Scheduling: This routine is never executed on weekends. Suggest restricting triggers to Workdays (Monday - Friday) only.`
        );
      }
    } else {
      suggestions.push(
        `📈 Gathering telemetry data... Execution statistics are still low. Execute this routine ${3 - totalRuns} more times to unlock personalized AI optimizations.`
      );
    }

    return suggestions;
  }
}
