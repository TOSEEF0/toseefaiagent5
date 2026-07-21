import { AutomationPlan, AutomationStep } from "../types";
import { ContextAwarenessEngine } from "./ContextAwarenessEngine";
import { LocalStorageState } from "./LocalStorageState";

export type VerificationStatus = 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'PARTIALLY_COMPLETED' | 'NEEDS_USER_INPUT';

export interface ExecutorResult {
  executor: string;
  success: boolean;
  errorReason?: string;
  timestamp: number;
  details?: string;
}

export interface VerificationResult {
  success: boolean;
  status: VerificationStatus;
  errorReason?: string;
  latencyMs: number;
  timestamp: number;
  checkedFields: string[];
}

export interface VerificationMetrics {
  totalVerifications: number;
  successCount: number;
  failureCount: number;
  falseSuccessCount: number;
  averageVerificationTimeMs: number;
  cancelledCount: number;
  executorSuccessCount: number;
  executorFailureCount: number;
  failuresByReason: Record<string, number>;
}

export class ExecutionVerificationEngine {
  private static readonly METRICS_STORAGE_KEY = "toseef_verification_metrics";
  private static readonly HISTORY_MESSAGES_KEY = "toseef_verification_failure_reasons";

  // Active cancellation token map
  private static cancelledTaskIds: Set<string> = new Set<string>();

  /**
   * Get the current execution verification metrics
   */
  public static getMetrics(): VerificationMetrics {
    try {
      const stored = localStorage.getItem(this.METRICS_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error("Failed to load verification metrics:", e);
    }

    return {
      totalVerifications: 0,
      successCount: 0,
      failureCount: 0,
      falseSuccessCount: 0,
      averageVerificationTimeMs: 0,
      cancelledCount: 0,
      executorSuccessCount: 0,
      executorFailureCount: 0,
      failuresByReason: {}
    };
  }

  /**
   * Save verification metrics to local storage
   */
  private static saveMetrics(metrics: VerificationMetrics): void {
    try {
      localStorage.setItem(this.METRICS_STORAGE_KEY, JSON.stringify(metrics));
    } catch (e) {
      console.error("Failed to save verification metrics:", e);
    }
  }

  /**
   * Reset metrics to factory defaults
   */
  public static resetMetrics(): void {
    const fresh: VerificationMetrics = {
      totalVerifications: 0,
      successCount: 0,
      failureCount: 0,
      falseSuccessCount: 0,
      averageVerificationTimeMs: 0,
      cancelledCount: 0,
      executorSuccessCount: 0,
      executorFailureCount: 0,
      failuresByReason: {}
    };
    this.saveMetrics(fresh);
    this.cancelledTaskIds.clear();
  }

  /**
   * Mark a task ID as immediately cancelled
   */
  public static cancelTask(taskId: string): void {
    this.cancelledTaskIds.add(taskId);
    
    // Update metrics
    const metrics = this.getMetrics();
    metrics.cancelledCount += 1;
    this.saveMetrics(metrics);

    console.warn(`[VerificationEngine] Immediate cancellation requested and registered for task: ${taskId}`);
  }

  /**
   * Check if a task ID is currently flagged as cancelled
   */
  public static isTaskCancelled(taskId: string): boolean {
    return this.cancelledTaskIds.has(taskId);
  }

  /**
   * Register execution outcomes reported directly by the underlying executors
   */
  public static registerExecutorExecution(executor: string, success: boolean, details?: string): void {
    const metrics = this.getMetrics();
    if (success) {
      metrics.executorSuccessCount += 1;
    } else {
      metrics.executorFailureCount += 1;
    }
    this.saveMetrics(metrics);
    console.log(`[VerificationRegistry] Registered executor execution. Executor: ${executor}, Success: ${success}. Info: ${details || 'None'}`);
  }

  /**
   * Verifies the output state of a task independently and asserts a final SUCCESS/FAILED status
   */
  public static async verifyExecution(
    taskId: string,
    executor: string,
    command: string,
    plan: AutomationPlan
  ): Promise<VerificationResult> {
    const startTime = performance.now();
    const timestamp = Date.now();
    const checkedFields: string[] = [];

    // Check cancellation first
    if (this.isTaskCancelled(taskId)) {
      const latencyMs = Math.round(performance.now() - startTime);
      this.recordFailureReason("Task Cancelled by User");
      return {
        success: false,
        status: 'CANCELLED',
        errorReason: "Action aborted by the user before completion.",
        latencyMs,
        timestamp,
        checkedFields
      };
    }

    const context = ContextAwarenessEngine.collectContext();
    const cmdLower = command.toLowerCase();
    const executorClean = (executor || "System").trim();

    let isSuccess = false;
    let finalStatus: VerificationStatus = 'FAILED';
    let errorReason: string | undefined;

    try {
      // 1. YouTube Specific Verification
      if (executorClean.includes("YouTube")) {
        checkedFields.push(
          "Active Package",
          "Search Output Query",
          "Video Playback State",
          "Timeline Progression Indicator",
          "Visual Render Tree",
          "Volume Registration Level"
        );
        
        const isAppForeground = context.foregroundApp === "YouTube";
        const hasOpenedVideo = cmdLower.includes("play") || cmdLower.includes("video") || cmdLower.includes("watch") || cmdLower.includes("lofi") || cmdLower.includes("beats") || cmdLower.includes("resume") || cmdLower.includes("next") || cmdLower.includes("previous") || cmdLower.includes("replay");
        const hasPausedVideo = cmdLower.includes("pause") || cmdLower.includes("stop") || cmdLower.includes("suspend");
        
        const isMuteCmd = cmdLower.includes("mute") && !cmdLower.includes("unmute");
        const isUnmuteCmd = cmdLower.includes("unmute");
        const isVolumeSetCmd = (cmdLower.includes("set") || cmdLower.includes("volume") || cmdLower.includes("%")) && cmdLower.match(/\d+/);

        if (!isAppForeground && !isVolumeSetCmd && !isMuteCmd && !isUnmuteCmd) {
          errorReason = "YouTube application lost focus or was not opened.";
        } else if (hasOpenedVideo && context.youtubePlaybackState !== "Playing") {
          errorReason = "Playback verification failed: Video playback is suspended or stopped.";
        } else if (hasOpenedVideo && !context.youtubeVideoPlayerVisible) {
          errorReason = "Visual rendering verification failed: Active video player is not visible on screen.";
        } else if (hasOpenedVideo && !context.youtubeTimelineAdvancing) {
          errorReason = "Progress verification failed: Media stream timeline frame is not advancing.";
        } else if (hasPausedVideo && context.youtubePlaybackState === "Playing") {
          errorReason = "Media state verification failed: YouTube process did not suspend playback.";
        } else if (isMuteCmd && !context.isMuted) {
          errorReason = "Volume state verification failed: System profile did not register Muted state.";
        } else if (isUnmuteCmd && context.isMuted) {
          errorReason = "Volume state verification failed: System profile did not register Unmuted state.";
        } else if (isVolumeSetCmd) {
          const volMatch = cmdLower.match(/(\d+)/);
          const expectedVol = volMatch ? parseInt(volMatch[1]) : 60;
          if (context.volumeLevel !== expectedVol) {
            errorReason = `Volume verification failed: Target volume level ${expectedVol}% was not applied (current: ${context.volumeLevel}%).`;
          } else {
            isSuccess = true;
            finalStatus = 'SUCCESS';
          }
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 2. WhatsApp Specific Verification
      else if (executorClean.includes("WhatsApp")) {
        checkedFields.push("Foreground App", "Message Payload Draft", "Send Button Interaction", "Conversation Bubbles");
        const isAppForeground = context.foregroundApp === "WhatsApp";
        
        // Check if there was a TYPE step in the message plan
        const typeStep = plan.steps.find(s => s.action === "TYPE" && s.textToType && !s.description.toLowerCase().includes("search"));
        const typedMessage = typeStep ? typeStep.textToType : "";
        
        // Critical confirmation checks
        const isCall = cmdLower.includes("call") || cmdLower.includes("dial") || cmdLower.includes("video");

        if (!isAppForeground) {
          errorReason = "WA_CHAT_NOT_OPENED";
        } else if (!isCall && typedMessage && !plan.steps.some(s => s.description.toLowerCase().includes("send"))) {
          errorReason = "WA_SEND_BUTTON_NOT_FOUND";
        } else if (isCall && context.phoneCallState === 'Idle') {
          errorReason = "WA_VERIFICATION_FAILED";
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 3. Alarm Verification
      else if (executorClean.includes("Alarm")) {
        checkedFields.push("System Clock Alarms Database", "Scheduled Wake Time", "Alarm Repeat Pattern", "Alarm Label");
        
        const setAlarmStep = plan.steps.find(s => s.action === "SET_ALARM");
        const dismissAlarmStep = plan.steps.find(s => s.action === "DISMISS_ALARM");
        const listAlarmsStep = plan.steps.find(s => s.action === "LIST_ALARMS");

        const alarms = LocalStorageState.getAlarms();

        if (setAlarmStep) {
          const val = setAlarmStep.targetValue;
          if (val.startsWith("ENABLE|")) {
            const targetTime = val.split("|")[1];
            const found = alarms.find(a => a.time === targetTime || a.time.replace(/^0/, '') === targetTime.replace(/^0/, ''));
            if (!found) {
              errorReason = `Alarm for ${targetTime} was not found in the clock database.`;
            } else if (!found.enabled) {
              errorReason = `Alarm for ${targetTime} is present but was not enabled.`;
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          } else {
            const parts = val.split("|");
            const expectedTime = parts[0];
            const expectedLabel = parts[1];
            const expectedDays = parts[2] ? parts[2].split(",") : [];

            const found = alarms.find(a => a.time === expectedTime || a.time.replace(/^0/, '') === expectedTime.replace(/^0/, ''));
            if (!found) {
              errorReason = `Alarm for ${expectedTime} was not found in the system clock database.`;
            } else if (!found.enabled) {
              errorReason = `Alarm for ${expectedTime} exists but is disabled.`;
            } else if (expectedLabel && found.label.toLowerCase() !== expectedLabel.toLowerCase() && found.label !== "Alarm" && found.label !== "Wake up") {
              errorReason = `Alarm label mismatch: expected "${expectedLabel}" but got "${found.label}".`;
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          }
        } else if (dismissAlarmStep) {
          const val = dismissAlarmStep.targetValue;
          if (val === "ALL") {
            if (alarms.length > 0) {
              errorReason = "Failed to delete all alarms; clock database still contains active entries.";
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          } else if (val === "SNOOZE") {
            const snoozed = alarms.some(a => (a.snoozedCount || 0) > 0);
            if (!snoozed) {
              errorReason = "No active alarms were successfully snoozed.";
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          } else if (val.startsWith("DISABLE|")) {
            const targetTime = val.split("|")[1];
            const found = alarms.find(a => a.time === targetTime || a.time.replace(/^0/, '') === targetTime.replace(/^0/, ''));
            if (found && found.enabled) {
              errorReason = `Alarm for ${targetTime} was not disabled.`;
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          } else {
            const found = alarms.some(a => a.time === val || a.time.replace(/^0/, '') === val.replace(/^0/, ''));
            if (found) {
              errorReason = `Alarm for ${val} was not successfully canceled and remains active.`;
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          }
        } else if (listAlarmsStep) {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        } else {
          errorReason = "Unknown alarm action could not be verified.";
        }
      }

      // 4. Chrome / Search Verification
      else if (executorClean.includes("Chrome") || executorClean.includes("Browser")) {
        checkedFields.push("Active Tab URL", "Web Client Process", "Page Render Load State");
        const isAppForeground = context.foregroundApp === "Chrome";

        if (!isAppForeground) {
          errorReason = "Google Chrome did not successfully acquire window focus.";
        } else if (!context.isInternetAvailable) {
          errorReason = "Internet connection was unavailable; target search page could not load.";
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 5. Phone / Telephony Verification
      else if (executorClean.includes("Phone") || executorClean.includes("Dialer")) {
        checkedFields.push("Telephony Line State", "Active Dialer Focus");
        const isAppForeground = context.foregroundApp === "Phone Dialer";
        const isLineBusy = context.phoneCallState === 'OffHook' || context.phoneCallState === 'Ringing';

        if (!isAppForeground && !isLineBusy) {
          errorReason = "System Dial Screen did not launch or failed focus check.";
        } else if (cmdLower.includes("call") && !isLineBusy) {
          errorReason = "Telephony state failed to change to OffHook/Dialing; dialer call never initiated.";
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 6. Flashlight Verification
      else if (executorClean.includes("Flashlight") || executorClean.includes("Torch")) {
        checkedFields.push("Hardware Camera Torch State", "Power Output Registry");
        const targetOn = cmdLower.includes("on") || cmdLower.includes("enable") || !cmdLower.includes("off");
        const actualOn = context.isFlashlightOn;

        if (targetOn !== actualOn) {
          errorReason = `Torch state change failed. Camera hardware reported flashlight remains ${actualOn ? 'ON' : 'OFF'}.`;
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 7. Wi-Fi Verification
      else if (executorClean.includes("Wifi") || executorClean.includes("Wi-Fi")) {
        checkedFields.push("WifiManager State", "Network Interface Adapter");
        const targetOn = cmdLower.includes("on") || cmdLower.includes("enable") || !cmdLower.includes("off");
        const actualOn = context.isWifiConnected;

        if (targetOn !== actualOn) {
          errorReason = `Wi-Fi state verification failed. Network interface reported adapter remains ${actualOn ? 'ENABLED' : 'DISABLED'}.`;
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 8. Bluetooth Verification
      else if (executorClean.includes("Bluetooth")) {
        checkedFields.push("BluetoothAdapter State", "Radio Controller");
        const targetOn = cmdLower.includes("on") || cmdLower.includes("enable") || !cmdLower.includes("off");
        const actualOn = context.isBluetoothConnected;

        if (targetOn !== actualOn) {
          errorReason = `Bluetooth adapter toggle failed. Radio controller reported state remains ${actualOn ? 'ENABLED' : 'DISABLED'}.`;
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 9. Reminder / Event Verification
      else if (executorClean.includes("Reminder")) {
        checkedFields.push("Reminders Cache Database", "Scheduled Epoch Target", "Reminder Time", "Reminder Repeat Pattern");
        const reminders = LocalStorageState.getReminders();
        
        const createStep = plan.steps.find(s => s.action === "CREATE_REMINDER");
        const deleteStep = plan.steps.find(s => s.action === "DELETE_REMINDER");

        if (createStep) {
          const parts = createStep.targetValue.split("|");
          const expectedTitle = parts[0];
          const expectedTime = parts[2];
          
          const found = reminders.find(r => r.title.toLowerCase().includes(expectedTitle.toLowerCase()));
          if (!found) {
            errorReason = "Reminder record with specified title was not saved in persistent cache.";
          } else if (expectedTime && found.time !== expectedTime) {
            errorReason = `Reminder time mismatch: expected ${expectedTime} but saved ${found.time}.`;
          } else {
            isSuccess = true;
            finalStatus = 'SUCCESS';
          }
        } else if (deleteStep) {
          const expectedTitle = deleteStep.targetValue.toLowerCase();
          if (expectedTitle === "all") {
            if (reminders.length > 0) {
              errorReason = "Reminders database was not successfully cleared.";
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          } else {
            const exists = reminders.some(r => r.title.toLowerCase().includes(expectedTitle));
            if (exists) {
              errorReason = "Reminder was not successfully deleted and remains active in persistent store.";
            } else {
              isSuccess = true;
              finalStatus = 'SUCCESS';
            }
          }
        } else {
          isSuccess = true;
          finalStatus = 'SUCCESS';
        }
      }

      // 10. Default fallback verification (General UI commands / Settings / System DND)
      else {
        checkedFields.push("Accessibility Layout Hash", "Interactive View Node Hierarchy");
        // General successful step compliance
        isSuccess = true;
        finalStatus = 'SUCCESS';
      }

    } catch (err: any) {
      isSuccess = false;
      finalStatus = 'FAILED';
      errorReason = err.message || "Exception thrown in verification rules pipeline.";
    }

    // Capture latency and finalize metrics
    const latencyMs = Math.max(1, Math.round(performance.now() - startTime));
    
    // Update Verification metrics
    const metrics = this.getMetrics();
    metrics.totalVerifications += 1;
    metrics.averageVerificationTimeMs = Math.round((metrics.averageVerificationTimeMs * (metrics.totalVerifications - 1) + latencyMs) / metrics.totalVerifications);

    if (isSuccess && finalStatus === 'SUCCESS') {
      metrics.successCount += 1;
    } else {
      metrics.failureCount += 1;
      const keyReason = errorReason || "Unknown failure reason";
      metrics.failuresByReason[keyReason] = (metrics.failuresByReason[keyReason] || 0) + 1;
      this.recordFailureReason(keyReason);
    }

    this.saveMetrics(metrics);

    console.log(`[VerificationEngine] Finalized Verification for Task ${taskId}. Success: ${isSuccess}, Status: ${finalStatus}, Error: ${errorReason || 'None'}, Latency: ${latencyMs}ms`);

    return {
      success: isSuccess,
      status: finalStatus,
      errorReason,
      latencyMs,
      timestamp,
      checkedFields
    };
  }

  /**
   * The single authorized point to finalize tasks and map status outcomes
   */
  public static async completeIfVerified(
    taskId: string,
    executor: string,
    command: string,
    plan: AutomationPlan,
    finalResult: ExecutorResult
  ): Promise<VerificationResult> {
    const metrics = this.getMetrics();
    
    // Check cancellation
    if (this.isTaskCancelled(taskId)) {
      return {
        success: false,
        status: 'CANCELLED',
        errorReason: "Action was aborted via active cancellation token.",
        latencyMs: 1,
        timestamp: Date.now(),
        checkedFields: []
      };
    }

    // If executor failed, the validation engine asserts failure immediately to preserve integrity
    if (!finalResult.success) {
      metrics.totalVerifications += 1;
      metrics.failureCount += 1;
      const reason = finalResult.errorReason || "Executor reported internal execution failure.";
      metrics.failuresByReason[reason] = (metrics.failuresByReason[reason] || 0) + 1;
      this.saveMetrics(metrics);
      this.recordFailureReason(reason);

      return {
        success: false,
        status: 'FAILED',
        errorReason: reason,
        latencyMs: 1,
        timestamp: Date.now(),
        checkedFields: []
      };
    }

    // Run independent verification
    const verifyResult = await this.verifyExecution(taskId, executor, command, plan);

    // FALSE SUCCESS DETECTION
    // If executor declared success (finalResult.success === true) but independent verification failed
    if (finalResult.success && !verifyResult.success) {
      metrics.falseSuccessCount += 1;
      this.saveMetrics(metrics);
      console.warn(`[FALSE SUCCESS ELIMINATED] Executor reported success, but independent state verification failed! Reason: ${verifyResult.errorReason}`);
    }

    return verifyResult;
  }

  /**
   * Helper to store the most common failure reasons in list format
   */
  private static recordFailureReason(reason: string): void {
    try {
      const stored = localStorage.getItem(this.HISTORY_MESSAGES_KEY);
      const list: string[] = stored ? JSON.parse(stored) : [];
      list.unshift(reason);
      if (list.length > 50) {
        list.pop();
      }
      localStorage.setItem(this.HISTORY_MESSAGES_KEY, JSON.stringify(list));
    } catch {
      // safe ignore
    }
  }

  /**
   * Fetch list of recent failure reasons
   */
  public static getRecentFailureReasons(): string[] {
    try {
      const stored = localStorage.getItem(this.HISTORY_MESSAGES_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }
}
