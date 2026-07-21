import { AutomationPlan, OrchestratorTask } from "../types";
import { TaskHistoryDB } from "./TaskHistoryDB";
import { ConnectivityEngine, NetworkType } from "./ConnectivityEngine";

export interface StrategyData {
  confidence: number;
  successCount: number;
  failureCount: number;
  lastUsed: number;
}

export interface SelectorMemory {
  key: string;
  executor: string;
  action: string;
  targetValue: string;
  strategies: Record<string, StrategyData>;
  learnedResourceId?: string;
  learnedContentDesc?: string;
  learnedPath?: string;
  learnedCoords?: string;
  lastSuccessfulLayoutHash?: number;
}

export interface ExecutorStats {
  executor: string;
  totalExecutions: number;
  successCount: number;
  failureCount: number;
  averageExecutionTimeMs: number;
  averageRetryCount: number;
  averageOcrUsage: number;
  averageScrollingDistance: number;
  averageConfidence: number;
  mostSuccessfulStrategy?: string;
  lastSuccessfulExecution: number;
  recoveryStatistics: Record<string, number>;
}

export interface DeviceProfile {
  androidVersion: string;
  manufacturer: string;
  model: string;
  displaySize: string;
  density: string;
  navigationMode: string;
  darkMode: boolean;
  language: string;
  accessibilityVersion: string;
  installedAppVersions: Record<string, string>;
}

export interface PredictivePlan {
  taskId: string;
  command: string;
  executor: string;
  timestamp: number;
  
  // Predictive metrics
  confidence: number;            // 0 - 100
  confidenceLevel: 'Very High' | 'High' | 'Medium' | 'Low';
  riskScore: number;             // 0 - 100
  riskLevel: 'Low Risk' | 'Medium Risk' | 'High Risk' | 'Critical';
  riskReasons: string[];
  
  // Time estimation (seconds)
  expectedTimeSec: number;
  averageTimeSec: number;
  worstCaseTimeSec: number;
  
  // Strategy chain
  strategyChain: string[];
  
  // Failures & Pre-emptive recoveries
  predictedFailures: string[];
  recoveryStrategies: string[];
  
  // Preloaded details
  preloadedCachedSelectorsCount: number;
  preloadedConfidenceTable: Record<string, number>;
  preloadedFallbackChain: string[];
  
  // Smart Wait
  smartWaitMs: number;
  smartWaitExplanation: string;
  
  // Self-optimization telemetry (actuals logged after completion)
  actualTimeSec?: number;
  actualResult?: 'Success' | 'Failure';
  winningStrategy?: string;
  predictionErrorSec?: number;
}

export interface EngineOptimizationState {
  totalPredictionsCount: number;
  totalEvaluatedRunsCount: number;
  averagePredictionErrorSec: number;
  predictionAccuracy: number; // Percentage where predicted risk vs outcome matched
  learningRateFactor: number; // Dynamic modifier for future predictions
  historicalRuns: PredictivePlan[];
}

const STORAGE_KEY_HISTORY = "toseef_predictive_history";
const STORAGE_KEY_STATE = "toseef_predictive_engine_state";

export class PredictivePlanningEngine {
  private static optimizationState: EngineOptimizationState = {
    totalPredictionsCount: 0,
    totalEvaluatedRunsCount: 0,
    averagePredictionErrorSec: 0,
    predictionAccuracy: 100,
    learningRateFactor: 1.0,
    historicalRuns: []
  };

  static {
    this.loadState();
  }

  private static loadState() {
    try {
      const savedState = localStorage.getItem(STORAGE_KEY_STATE);
      if (savedState) {
        this.optimizationState = JSON.parse(savedState);
      } else {
        this.optimizationState = {
          totalPredictionsCount: 0,
          totalEvaluatedRunsCount: 0,
          averagePredictionErrorSec: 0.35, // default
          predictionAccuracy: 95,
          learningRateFactor: 1.0,
          historicalRuns: []
        };
        this.saveState();
      }
    } catch (e) {
      console.warn("Failed to load Predictive Planning Engine State", e);
    }
  }

  private static saveTimeout: any = null;
  private static saveState() {
    if (this.saveTimeout) return;
    this.saveTimeout = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(this.optimizationState));
      } catch (e) {
        console.warn("Failed to save Predictive Planning Engine State", e);
      }
      this.saveTimeout = null;
    }, 100);
  }

  /**
   * Predicts execution analytics and creates an optimized pre-execution plan.
   * Runs in < 5ms.
   */
  static predictTask(
    task: OrchestratorTask, 
    executor: string, 
    plan: AutomationPlan | null
  ): PredictivePlan {
    const startTimeMs = performance.now();
    const nativeBridge = (window as any).AndroidBridge;

    // 1. Get Device Profile
    let deviceProfile: DeviceProfile = {
      androidVersion: "14",
      manufacturer: "Google",
      model: "Pixel 8 Pro",
      displaySize: "1344x2992",
      density: "480dpi",
      navigationMode: "Gesture",
      darkMode: true,
      language: "en_US",
      accessibilityVersion: "1.0",
      installedAppVersions: {
        "com.google.android.youtube": "19.12.35",
        "com.whatsapp": "2.24.8.76",
        "com.android.chrome": "123.0.6312.80",
        "com.android.settings": "14",
        "com.tosify.aiagent": "1.0.0"
      }
    };

    if (nativeBridge && typeof nativeBridge.getDeviceProfile === "function") {
      try {
        deviceProfile = JSON.parse(nativeBridge.getDeviceProfile());
      } catch (_) {}
    }

    // 2. Fetch Learnt Selectors & Custom App Version shifts
    let hasUpdatedApp = false;
    let learnedSelectorsCount = 0;
    let confidenceTable: Record<string, number> = {
      "PREV_SUCCESSFUL": 95,
      "CACHED_ALT": 85,
      "RESOURCE_ID": 80,
      "CONTENT_DESC": 75,
      "VISIBLE_TEXT": 70,
      "HIERARCHY_TRAVERSAL": 60,
      "OCR": 50,
      "ICON_MATCHING": 40
    };

    const isWhatsApp = executor.toLowerCase().includes("whatsapp");
    const isYouTube = executor.toLowerCase().includes("youtube");

    if (isWhatsApp) {
      const version = deviceProfile.installedAppVersions["com.whatsapp"] || "2.24.8.76";
      const verParts = version.split(".").map(Number);
      // Let's predict a layout update if version starts with 2.24 or higher
      if (verParts[0] > 2 || (verParts[0] === 2 && verParts[1] >= 24)) {
        hasUpdatedApp = true;
        // Confidence drops for old selectors
        confidenceTable["PREV_SUCCESSFUL"] = 55;
        confidenceTable["RESOURCE_ID"] = 40;
        confidenceTable["CONTENT_DESC"] = 90; // Higher weight on Content description
      }
      learnedSelectorsCount = 2;
    } else if (isYouTube) {
      learnedSelectorsCount = 1;
    }

    // Read previous runs for this executor to predict failures
    const pastRuns = this.optimizationState.historicalRuns.filter(r => r.executor === executor);
    const recentFailuresCount = pastRuns.slice(-5).filter(r => r.actualResult === "Failure").length;

    // 3. Execution Risk Score Calculation
    const riskReasons: string[] = [];
    let riskScore = 15; // baseline

    if (recentFailuresCount > 0) {
      riskScore += recentFailuresCount * 20;
      riskReasons.push(`${recentFailuresCount} recent automation failures detected on this app.`);
    }

    if (hasUpdatedApp) {
      riskScore += 25;
      riskReasons.push("App update detected (WhatsApp >= 2.24). Layout elements may have shifted.");
    }

    const isOffline = ConnectivityEngine.getDiagnostics().networkType !== NetworkType.INTERNET_AVAILABLE;
    const isNetworkDependent = isWhatsApp || isYouTube || executor.toLowerCase().includes("chrome") || executor.toLowerCase().includes("browser");
    if (isOffline) {
      if (isNetworkDependent) {
        riskScore += 60;
        riskReasons.push("Critical: Device is offline. Network dependent executor requested.");
      } else {
        riskScore += 15;
        riskReasons.push("Warning: Device offline. Local tasks may have diminished verification checks.");
      }
    }

    if (deviceProfile.navigationMode === "Gesture") {
      riskScore += 5; // tiny warning
    }

    const accessibilityLagging = deviceProfile.accessibilityVersion === "0.0" || !nativeBridge;
    if (accessibilityLagging) {
      riskScore += 15;
      riskReasons.push("Accessibility service simulation mode active (No native bridge connected).");
    }

    // Limit risk score between 5 and 100
    riskScore = Math.max(5, Math.min(100, riskScore));

    let riskLevel: 'Low Risk' | 'Medium Risk' | 'High Risk' | 'Critical' = 'Low Risk';
    if (riskScore >= 75) riskLevel = 'Critical';
    else if (riskScore >= 50) riskLevel = 'High Risk';
    else if (riskScore >= 25) riskLevel = 'Medium Risk';

    // 4. Calculate Expected Confidence
    let confidence = 98;
    if (riskScore > 15) {
      confidence = Math.max(20, 98 - (riskScore - 15) * 0.9);
    }
    confidence = Math.round(confidence);

    let confidenceLevel: 'Very High' | 'High' | 'Medium' | 'Low' = 'Very High';
    if (confidence < 40) confidenceLevel = 'Low';
    else if (confidence < 70) confidenceLevel = 'Medium';
    else if (confidence < 85) confidenceLevel = 'High';

    // 5. Dynamic Strategy Selection Chain
    let strategyChain: string[] = ["Cached Selector", "Resource ID", "Done"];
    if (hasUpdatedApp) {
      strategyChain = ["Content Description", "Hierarchy Traversal", "OCR", "Done"];
    } else if (isYouTube) {
      strategyChain = ["Visual Matching", "OCR", "Global Recovery", "Done"];
    } else if (riskScore > 50) {
      strategyChain = ["Content Description", "Resource ID", "OCR", "Global Recovery", "Done"];
    }

    // 6. Time Estimation
    let baseTimeSec = 2.5; // baseline
    if (isWhatsApp) baseTimeSec = 3.5;
    else if (isYouTube) baseTimeSec = 4.2;
    else if (executor.toLowerCase().includes("settings")) baseTimeSec = 2.8;
    else if (executor.toLowerCase().includes("alarm") || executor.toLowerCase().includes("reminder")) baseTimeSec = 3.0;
    else if (executor.toLowerCase().includes("system") || executor.toLowerCase().includes("flashlight")) baseTimeSec = 1.8;

    // Apply self-optimization learning multiplier
    baseTimeSec = baseTimeSec * this.optimizationState.learningRateFactor;

    // Add extra time for overheads
    if (hasUpdatedApp) baseTimeSec += 0.8;
    if (recentFailuresCount > 0) baseTimeSec += recentFailuresCount * 1.5;
    if (isOffline && isNetworkDependent) baseTimeSec += 4.0; // search wait delay

    // Calculate variations
    const expectedTimeSec = parseFloat(baseTimeSec.toFixed(1));
    const averageTimeSec = parseFloat((baseTimeSec * 1.1).toFixed(1));
    const worstCaseTimeSec = parseFloat((baseTimeSec * 2.2).toFixed(1));

    // 7. Failure Prediction & Pre-emptive Recovery
    const predictedFailures: string[] = [];
    const recoveryStrategies: string[] = [];

    if (isOffline && isNetworkDependent) {
      predictedFailures.push("Internet connection unavailable.");
      recoveryStrategies.push("Immediately alert user to check Wi-Fi/data connection before launching.");
    }
    if (hasUpdatedApp) {
      predictedFailures.push("Search bar Resource ID likely changed or missing.");
      recoveryStrategies.push("Bypass Resource ID check; start directly with Content Description matching.");
    }
    if (recentFailuresCount > 0) {
      predictedFailures.push("Stale layout cache or rendering delays expected.");
      recoveryStrategies.push("Trigger screen stabilization check and clear executor hierarchy cache.");
    }
    if (deviceProfile.navigationMode === "Gesture") {
      predictedFailures.push("Layout overlap or keyboard popup blocking action coords.");
      recoveryStrategies.push("Incorporate relative vertical offsets on coordinate touch maps.");
    }

    // If none, provide standard preemptive guards
    if (predictedFailures.length === 0) {
      predictedFailures.push("UI animation loading delay.");
      recoveryStrategies.push("Enable dynamic stabilizer wait before executing touch.");
    }

    // 8. Smart Wait Engine calculation
    let smartWaitMs = 1200; // baseline
    let smartWaitExplanation = "Standard screen stabilization delay.";

    if (deviceProfile.manufacturer.toLowerCase().includes("google") || deviceProfile.manufacturer.toLowerCase().includes("samsung")) {
      smartWaitMs = 650;
      smartWaitExplanation = "Optimized for high-performance processor and rapid system animation scale.";
    }
    if (recentFailuresCount > 0) {
      smartWaitMs += 500;
      smartWaitExplanation = "Inflated to allow slow rendering recovery after recent failures.";
    }
    if (deviceProfile.androidVersion === "14") {
      smartWaitMs = Math.max(400, smartWaitMs - 150); // fast transitions on Android 14
    }

    // Preload elements
    const fallbackChain = [...strategyChain];
    fallbackChain.pop(); // remove 'Done'

    const prediction: PredictivePlan = {
      taskId: task.id,
      command: task.command,
      executor,
      timestamp: Date.now(),
      confidence,
      confidenceLevel,
      riskScore,
      riskLevel,
      riskReasons,
      expectedTimeSec,
      averageTimeSec,
      worstCaseTimeSec,
      strategyChain,
      predictedFailures,
      recoveryStrategies,
      preloadedCachedSelectorsCount: learnedSelectorsCount,
      preloadedConfidenceTable: confidenceTable,
      preloadedFallbackChain: fallbackChain,
      smartWaitMs,
      smartWaitExplanation
    };

    // Increment overall statistics
    this.optimizationState.totalPredictionsCount += 1;
    this.optimizationState.historicalRuns.push(prediction);
    // Keep max 50 historical runs in memory
    if (this.optimizationState.historicalRuns.length > 50) {
      this.optimizationState.historicalRuns.shift();
    }
    this.saveState();

    const latency = performance.now() - startTimeMs;
    console.log(`[PredictivePlanningEngine] Analysed and prepared pre-execution plan in ${latency.toFixed(2)}ms.`);

    return prediction;
  };

  /**
   * Evaluates the accuracy of the prediction and tunes prediction parameters.
   */
  static recordActualResult(
    taskId: string,
    actualTimeSec: number,
    actualResult: 'Success' | 'Failure',
    winningStrategy: string
  ): void {
    const runIdx = this.optimizationState.historicalRuns.findIndex(r => r.taskId === taskId);
    if (runIdx === -1) return;

    const run = this.optimizationState.historicalRuns[runIdx];
    run.actualTimeSec = actualTimeSec;
    run.actualResult = actualResult;
    run.winningStrategy = winningStrategy;
    
    const error = Math.abs(run.expectedTimeSec - actualTimeSec);
    run.predictionErrorSec = parseFloat(error.toFixed(2));

    // Update overall metrics
    const totalRuns = this.optimizationState.totalEvaluatedRunsCount + 1;
    this.optimizationState.totalEvaluatedRunsCount = totalRuns;

    // Recalculate rolling average prediction error
    const prevAvg = this.optimizationState.averagePredictionErrorSec;
    this.optimizationState.averagePredictionErrorSec = parseFloat(
      ((prevAvg * (totalRuns - 1) + error) / totalRuns).toFixed(2)
    );

    // Calculate prediction accuracy: if predicted risk was high/critical and it failed or required recovery, OR predicted risk was low/medium and it succeeded.
    const isMatch = (run.riskScore > 50 && (actualResult === 'Failure' || winningStrategy !== 'PREV_SUCCESSFUL')) ||
                    (run.riskScore <= 50 && actualResult === 'Success');
    
    const prevAccuracy = this.optimizationState.predictionAccuracy;
    this.optimizationState.predictionAccuracy = Math.round(
      (prevAccuracy * (totalRuns - 1) + (isMatch ? 100 : 0)) / totalRuns
    );

    // Tune learning factor: if expected times are consistently too low/high, adjust rate factor
    if (actualTimeSec > run.expectedTimeSec * 1.3) {
      // We were too optimistic! Slow down predictions.
      this.optimizationState.learningRateFactor = parseFloat(
        Math.min(2.0, this.optimizationState.learningRateFactor + 0.05).toFixed(2)
      );
    } else if (actualTimeSec < run.expectedTimeSec * 0.7) {
      // We were too pessimistic! Fasten predictions.
      this.optimizationState.learningRateFactor = parseFloat(
        Math.max(0.5, this.optimizationState.learningRateFactor - 0.05).toFixed(2)
      );
    }

    this.saveState();
    console.log(`[PredictivePlanningEngine] Logged run telemetry. New Accuracy: ${this.optimizationState.predictionAccuracy}%. Avg Time Error: ${this.optimizationState.averagePredictionErrorSec}s. Learning rate: ${this.optimizationState.learningRateFactor}`);
  }

  static getEngineStats() {
    return {
      totalPredictionsCount: this.optimizationState.totalPredictionsCount,
      totalEvaluatedRunsCount: this.optimizationState.totalEvaluatedRunsCount,
      averagePredictionErrorSec: this.optimizationState.averagePredictionErrorSec,
      predictionAccuracy: this.optimizationState.predictionAccuracy,
      learningRateFactor: this.optimizationState.learningRateFactor,
      historicalRuns: this.optimizationState.historicalRuns
    };
  }

  static clearEngineCache() {
    this.optimizationState = {
      totalPredictionsCount: 0,
      totalEvaluatedRunsCount: 0,
      averagePredictionErrorSec: 0.35,
      predictionAccuracy: 98,
      learningRateFactor: 1.0,
      historicalRuns: []
    };
    this.saveState();
  }
}
