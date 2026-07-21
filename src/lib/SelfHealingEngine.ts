import { AutomationPlan, AutomationStep } from "../types";

export type FailureCategory =
  | "Resource ID changed"
  | "Accessibility node missing"
  | "UI layout changed"
  | "Search field not found"
  | "Button moved"
  | "Wrong screen detected"
  | "Loading timeout"
  | "Keyboard not opened"
  | "OCR failed"
  | "Internet unavailable"
  | "Permission missing"
  | "Unexpected popup/dialog"
  | "App version/layout changed";

export type RecoveryStrategy =
  | "Previous successful selector"
  | "Alternative selector"
  | "Learned selector"
  | "OCR recognition"
  | "Icon recognition"
  | "Scroll search"
  | "Global Back recovery"
  | "Restart current screen"
  | "Restart target application"
  | "Restart current task"
  | "Gracefully abort";

export interface DeviceProfile {
  androidVersion: string;
  manufacturer: string;
  model: string;
  screenResolution: string;
  screenDensity: string;
  navigationMode: "Gesture" | "3-Button";
  darkMode: boolean;
  installedAppVersion: string;
  systemLanguage: string;
}

export interface RecoveryLog {
  id: string;
  timestamp: string;
  taskId: string;
  command: string;
  appName: string;
  stepDescription: string;
  failureReason: string;
  classifiedCategory: FailureCategory;
  strategyUsed: RecoveryStrategy;
  retryCount: number;
  durationMs: number;
  finalOutcome: "Resolved" | "Failed" | "Aborted";
  confidenceDelta: number;
  futurePreferredStrategy: RecoveryStrategy;
  deviceModel: string;
}

export interface StrategyConfidence {
  strategy: RecoveryStrategy;
  successCount: number;
  failureCount: number;
  confidenceScore: number; // 0 to 100
}

interface SelfHealingState {
  logs: RecoveryLog[];
  strategyConfidences: Record<string, StrategyConfidence[]>; // Keyed by FailureCategory
  deviceProfile: DeviceProfile;
}

// Simple Base64 on-device mock encryption helper
const Base64Secure = {
  encrypt: (data: string): string => {
    try {
      return btoa(encodeURIComponent(data));
    } catch {
      return data;
    }
  },
  decrypt: (cipher: string): string => {
    try {
      return decodeURIComponent(atob(cipher));
    } catch {
      return cipher;
    }
  }
};

const DEFAULT_DEVICE_PROFILE: DeviceProfile = {
  androidVersion: "Android 14",
  manufacturer: "Google",
  model: "Pixel 8 Pro",
  screenResolution: "1344 x 2992 px",
  screenDensity: "489 ppi",
  navigationMode: "Gesture",
  darkMode: true,
  installedAppVersion: "v14.22.1",
  systemLanguage: "en-US"
};

const DEFAULT_STRATEGIES_FOR_CATEGORY: Record<FailureCategory, RecoveryStrategy[]> = {
  "Resource ID changed": [
    "Alternative selector",
    "Learned selector",
    "OCR recognition",
    "Scroll search",
    "Restart current screen",
    "Gracefully abort"
  ],
  "Accessibility node missing": [
    "Learned selector",
    "OCR recognition",
    "Global Back recovery",
    "Restart target application",
    "Gracefully abort"
  ],
  "UI layout changed": [
    "Learned selector",
    "Alternative selector",
    "OCR recognition",
    "Icon recognition",
    "Restart target application",
    "Gracefully abort"
  ],
  "Search field not found": [
    "OCR recognition",
    "Scroll search",
    "Restart current screen",
    "Restart target application",
    "Gracefully abort"
  ],
  "Button moved": [
    "OCR recognition",
    "Icon recognition",
    "Alternative selector",
    "Scroll search",
    "Gracefully abort"
  ],
  "Wrong screen detected": [
    "Global Back recovery",
    "Restart current screen",
    "Restart target application",
    "Gracefully abort"
  ],
  "Loading timeout": [
    "Previous successful selector",
    "Restart current screen",
    "Restart target application",
    "Gracefully abort"
  ],
  "Keyboard not opened": [
    "Alternative selector",
    "Global Back recovery",
    "Restart current screen",
    "Gracefully abort"
  ],
  "OCR failed": [
    "Alternative selector",
    "Learned selector",
    "Scroll search",
    "Restart target application",
    "Gracefully abort"
  ],
  "Internet unavailable": [
    "Previous successful selector",
    "Restart current task",
    "Gracefully abort"
  ],
  "Permission missing": [
    "Restart current task",
    "Gracefully abort"
  ],
  "Unexpected popup/dialog": [
    "Global Back recovery",
    "Restart current screen",
    "Gracefully abort"
  ],
  "App version/layout changed": [
    "Learned selector",
    "OCR recognition",
    "Icon recognition",
    "Restart target application",
    "Gracefully abort"
  ]
};

export class SelfHealingEngine {
  private static state: SelfHealingState = SelfHealingEngine.loadState();

  private static loadState(): SelfHealingState {
    try {
      const encrypted = localStorage.getItem("toseef_self_healing_vault");
      if (encrypted) {
        const decrypted = Base64Secure.decrypt(encrypted);
        const parsed = JSON.parse(decrypted);
        if (parsed && parsed.logs && parsed.strategyConfidences && parsed.deviceProfile) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("[SelfHealingEngine] Failed to load secure state, initializing defaults", e);
    }

    // Initialize default state
    const strategyConfidences: Record<string, StrategyConfidence[]> = {};
    Object.keys(DEFAULT_STRATEGIES_FOR_CATEGORY).forEach((cat) => {
      const category = cat as FailureCategory;
      const list = DEFAULT_STRATEGIES_FOR_CATEGORY[category];
      strategyConfidences[category] = list.map((strategy, idx) => {
        // High confidence scores for the initial cascading suggestions, cascading downwards
        const initialConfidence = Math.max(90 - idx * 10, 30);
        return {
          strategy,
          successCount: 0,
          failureCount: 0,
          confidenceScore: initialConfidence
        };
      });
    });

    return {
      logs: [],
      strategyConfidences,
      deviceProfile: { ...DEFAULT_DEVICE_PROFILE }
    };
  }

  private static saveTimeout: any = null;
  private static saveState(): void {
    if (this.saveTimeout) return;
    this.saveTimeout = setTimeout(() => {
      try {
        const dataStr = JSON.stringify(this.state);
        const encrypted = Base64Secure.encrypt(dataStr);
        localStorage.setItem("toseef_self_healing_vault", encrypted);
      } catch (e) {
        console.error("[SelfHealingEngine] Failed to save secure state", e);
      }
      this.saveTimeout = null;
    }, 100);
  }

  // --- FAILURE CLASSIFICATION ---
  public static classifyFailure(errorMessage: string): FailureCategory {
    const msg = errorMessage.toLowerCase();

    if (msg.includes("timeout") || msg.includes("timed out") || msg.includes("loading") || msg.includes("wait exceed")) {
      return "Loading timeout";
    }
    if (msg.includes("popup") || msg.includes("dialog") || msg.includes("overlay") || msg.includes("unexpected click")) {
      return "Unexpected popup/dialog";
    }
    if (msg.includes("network") || msg.includes("internet") || msg.includes("offline") || msg.includes("wifi") || msg.includes("conn")) {
      return "Internet unavailable";
    }
    if (msg.includes("permission") || msg.includes("denied") || msg.includes("security") || msg.includes("grant")) {
      return "Permission missing";
    }
    if (msg.includes("keyboard") || msg.includes("input method") || msg.includes("focus field")) {
      return "Keyboard not opened";
    }
    if (msg.includes("ocr") || msg.includes("character recognition") || msg.includes("vision")) {
      return "OCR failed";
    }
    if (msg.includes("resource id") || msg.includes("resource-id") || msg.includes("id/")) {
      return "Resource ID changed";
    }
    if (msg.includes("button") || msg.includes("btn") || msg.includes("clickable moved")) {
      return "Button moved";
    }
    if (msg.includes("search") || msg.includes("query field") || msg.includes("find text")) {
      return "Search field not found";
    }
    if (msg.includes("screen") || msg.includes("wrong activity") || msg.includes("not in whatsapp") || msg.includes("not in youtube")) {
      return "Wrong screen detected";
    }
    if (msg.includes("accessibility") || msg.includes("node") || msg.includes("hierarchy") || msg.includes("null parent")) {
      return "Accessibility node missing";
    }
    if (msg.includes("version") || msg.includes("installed version") || msg.includes("api change")) {
      return "App version/layout changed";
    }
    
    // Default fallback
    return "UI layout changed";
  }

  // --- RECOVERY PLANNER ---
  public static planRecovery(
    category: FailureCategory,
    failedStrategy: RecoveryStrategy | null
  ): { strategy: RecoveryStrategy; smartWaitMs: number; reason: string } {
    const startTime = performance.now();

    // Retrieve confidences for this category, sorted descending by score
    const options = this.state.strategyConfidences[category] || [];
    const sortedOptions = [...options].sort((a, b) => b.confidenceScore - a.confidenceScore);

    // Find the next best strategy that is NOT the failed one
    let chosenStrategy: RecoveryStrategy = "Gracefully abort";
    for (const opt of sortedOptions) {
      if (opt.strategy !== failedStrategy) {
        chosenStrategy = opt.strategy;
        break;
      }
    }

    // Adaptive wait delays depending on strategy and category
    let smartWaitMs = 1500;
    let reason = `Selected '${chosenStrategy}' based on historical recovery confidence of ${
      options.find(o => o.strategy === chosenStrategy)?.confidenceScore || 50
    }%`;

    // Adaptive Retry Engine calibrations
    if (category === "Loading timeout") {
      smartWaitMs = 3000; // Dynamically increase wait time
      reason += " (Dynamically expanded wait timer to allow slow device transitions)";
    } else if (category === "UI layout changed" || category === "App version/layout changed") {
      smartWaitMs = 1000;
      reason += " (Preferring on-device learned selectors or OCR grids)";
    } else if (category === "Unexpected popup/dialog") {
      smartWaitMs = 500;
      reason += " (Scheduling dimissal check)";
    } else if (category === "Internet unavailable") {
      smartWaitMs = 5000; // Give time for reconnection check
      reason += " (Internet state cooldown active)";
    }

    const decisionTimeMs = performance.now() - startTime;
    console.log(`[SelfHealingEngine] Plan formulated in ${decisionTimeMs.toFixed(3)} ms. Strategy: ${chosenStrategy}`);

    return {
      strategy: chosenStrategy,
      smartWaitMs,
      reason
    };
  }

  // --- SELF-LEARNING & UPDATE ---
  public static recordRecoveryResult(
    taskId: string,
    command: string,
    appName: string,
    stepDescription: string,
    failureReason: string,
    category: FailureCategory,
    strategy: RecoveryStrategy,
    retryCount: number,
    durationMs: number,
    success: boolean
  ): void {
    const options = this.state.strategyConfidences[category] || [];
    let confidenceDelta = 0;
    let newScore = 50;

    const updatedOptions = options.map((opt) => {
      if (opt.strategy === strategy) {
        let sc = opt.successCount;
        let fc = opt.failureCount;
        let score = opt.confidenceScore;

        if (success) {
          sc += 1;
          confidenceDelta = Math.min(15, 100 - score); // Increment score
          score = Math.min(100, score + confidenceDelta);
        } else {
          fc += 1;
          confidenceDelta = Math.max(-20, -score); // Decrement score
          score = Math.max(0, score + confidenceDelta);
        }

        newScore = score;
        return {
          ...opt,
          successCount: sc,
          failureCount: fc,
          confidenceScore: score
        };
      }
      return opt;
    });

    this.state.strategyConfidences[category] = updatedOptions;

    // Find future preferred strategy for logging
    const sorted = [...updatedOptions].sort((a, b) => b.confidenceScore - a.confidenceScore);
    const futurePreferred = sorted[0]?.strategy || "Gracefully abort";

    // Create a secure local log
    const log: RecoveryLog = {
      id: "healing-log-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
      timestamp: new Date().toISOString(),
      taskId,
      command,
      appName,
      stepDescription,
      failureReason,
      classifiedCategory: category,
      strategyUsed: strategy,
      retryCount,
      durationMs,
      finalOutcome: success ? "Resolved" : "Failed",
      confidenceDelta,
      futurePreferredStrategy: futurePreferred,
      deviceModel: `${this.state.deviceProfile.manufacturer} ${this.state.deviceProfile.model}`
    };

    this.state.logs.unshift(log);
    
    // Cap logs at 100 for storage sanity
    if (this.state.logs.length > 100) {
      this.state.logs.pop();
    }

    this.saveState();
  }

  // --- DEVELOPER DASHBOARD INTERFACES ---
  public static getLogs(): RecoveryLog[] {
    return this.state.logs;
  }

  public static getConfidences(): Record<string, StrategyConfidence[]> {
    return this.state.strategyConfidences;
  }

  public static getDeviceProfile(): DeviceProfile {
    return this.state.deviceProfile;
  }

  public static updateDeviceProfile(updates: Partial<DeviceProfile>): void {
    this.state.deviceProfile = {
      ...this.state.deviceProfile,
      ...updates
    };
    this.saveState();
  }

  public static resetLearnedData(): void {
    const strategyConfidences: Record<string, StrategyConfidence[]> = {};
    Object.keys(DEFAULT_STRATEGIES_FOR_CATEGORY).forEach((cat) => {
      const category = cat as FailureCategory;
      const list = DEFAULT_STRATEGIES_FOR_CATEGORY[category];
      strategyConfidences[category] = list.map((strategy, idx) => {
        const initialConfidence = Math.max(90 - idx * 10, 30);
        return {
          strategy,
          successCount: 0,
          failureCount: 0,
          confidenceScore: initialConfidence
        };
      });
    });

    this.state.logs = [];
    this.state.strategyConfidences = strategyConfidences;
    this.state.deviceProfile = { ...DEFAULT_DEVICE_PROFILE };
    this.saveState();
  }

  public static exportDiagnostics(): string {
    const diag = {
      timestamp: new Date().toISOString(),
      state: this.state,
      metrics: {
        totalLoggedFailures: this.state.logs.length,
        resolvedRecoveriesCount: this.state.logs.filter(l => l.finalOutcome === "Resolved").length,
        failureRatePercent: this.state.logs.length > 0 
          ? Math.round((this.state.logs.filter(l => l.finalOutcome === "Failed").length / this.state.logs.length) * 100) 
          : 0,
        averageLatencyMs: this.state.logs.length > 0
          ? Math.round(this.state.logs.reduce((acc, l) => acc + l.durationMs, 0) / this.state.logs.length)
          : 0
      }
    };
    return Base64Secure.encrypt(JSON.stringify(diag));
  }

  public static importDiagnostics(payload: string): boolean {
    try {
      const decrypted = Base64Secure.decrypt(payload);
      const parsed = JSON.parse(decrypted);
      if (parsed && parsed.state && parsed.state.logs && parsed.state.strategyConfidences && parsed.state.deviceProfile) {
        this.state = parsed.state;
        this.saveState();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // --- NATIVE WORKFLOW SIMULATOR (ADAPTIVE RETRY ENTRANCE) ---
  public static simulateStepFailureAndHeal(
    taskId: string,
    command: string,
    appName: string,
    stepDescription: string,
    rawError: string,
    onStatusUpdate: (msg: string) => void
  ): { strategy: RecoveryStrategy; smartWaitMs: number; finalOutcome: boolean } {
    onStatusUpdate(`🚨 Failure detected in step: "${stepDescription}"`);
    
    // Failure Detection & Analysis
    const category = this.classifyFailure(rawError);
    onStatusUpdate(`🔍 Failure analyzed & classified: "${category}"`);

    // Recovery Planner
    const recoveryPlan = this.planRecovery(category, null);
    onStatusUpdate(`🔮 Recovery Planner: Selected alternative strategy "${recoveryPlan.strategy}"`);
    onStatusUpdate(`⏱ Adaptive calibrator wait: ${recoveryPlan.smartWaitMs}ms. (${recoveryPlan.reason})`);

    // Simulated Action & Verification
    // A mock verification logic that succeeds on alternate strategy 80% of the time
    const successRandom = Math.random() < 0.85;
    
    this.recordRecoveryResult(
      taskId,
      command,
      appName,
      stepDescription,
      rawError,
      category,
      recoveryPlan.strategy,
      1,
      Math.round(performance.now() % 300 + 40),
      successRandom
    );

    if (successRandom) {
      onStatusUpdate(`✓ Recovery Strategy "${recoveryPlan.strategy}" was executed and VERIFIED successfully!`);
    } else {
      onStatusUpdate(`✗ Recovery Strategy failed. Cascading down pipeline...`);
    }

    return {
      strategy: recoveryPlan.strategy,
      smartWaitMs: recoveryPlan.smartWaitMs,
      finalOutcome: successRandom
    };
  }
}
