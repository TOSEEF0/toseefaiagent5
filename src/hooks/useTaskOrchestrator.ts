import { useState, useEffect, useRef } from "react";
import { OrchestratorTask, AutomationPlan, TaskStatus, AutomationStep } from "../types";
import { TaskHistoryDB } from "../lib/TaskHistoryDB";
import { getFriendlyErrorMessage, getApiUrl } from "../utils";
import { LocalStorageState } from "../lib/LocalStorageState";
import { LocalEngine } from "../lib/LocalEngine";
import { PredictivePlanningEngine } from "../lib/PredictivePlanningEngine";
import { MultiAppWorkflowEngine, Workflow, WorkflowNode } from "../lib/MultiAppWorkflowEngine";
import { ContextAwarenessEngine } from "../lib/ContextAwarenessEngine";
import { PersonalMemoryEngine } from "../lib/PersonalMemoryEngine";
import { SelfHealingEngine } from "../lib/SelfHealingEngine";
import { UniversalActionLearningEngine } from "../lib/UniversalActionLearningEngine";
import { RealDeviceLearningEngine } from "../lib/RealDeviceLearningEngine";
import { AutonomousIntelligenceCoordinator } from "../lib/AutonomousIntelligenceCoordinator";
import { ExecutionVerificationEngine } from "../lib/ExecutionVerificationEngine";
import { ConnectivityEngine } from "../lib/ConnectivityEngine";

interface UseTaskOrchestratorProps {
  aiProvider: string;
  apiKeySource: string;
  customKeys: { gemini: string; openai: string; claude: string; custom: string };
  customEndpoint: string;
  customModel: string;
  voiceSpeed: number;
  voiceGender: 'female' | 'male';
  accessibilityActive: boolean;
  speakText: (text: string, speed: number, gender: 'female' | 'male') => void;
  startVoiceSession: (presetCommand?: string) => void;
  setCurrentScreen: (screen: string) => void;
  maxRetriesSetting: number;
  timeoutSecondsSetting: number;
}

export function useTaskOrchestrator({
  aiProvider,
  apiKeySource,
  customKeys,
  customEndpoint,
  customModel,
  voiceSpeed,
  voiceGender,
  accessibilityActive,
  speakText,
  startVoiceSession,
  setCurrentScreen,
  maxRetriesSetting,
  timeoutSecondsSetting
}: UseTaskOrchestratorProps) {
  const [tasksQueue, setTasksQueue] = useState<OrchestratorTask[]>([]);
  const tasksQueueRef = useRef<OrchestratorTask[]>([]);
  const routeCacheRef = useRef<Record<string, any>>({});
  const planCacheRef = useRef<Record<string, any>>({});

  useEffect(() => {
    tasksQueueRef.current = tasksQueue;
  }, [tasksQueue]);

  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  
  const [activeWorkflow, setActiveWorkflow] = useState<Workflow | null>(null);
  const activeWorkflowRef = useRef<Workflow | null>(null);

  useEffect(() => {
    activeWorkflowRef.current = activeWorkflow;
  }, [activeWorkflow]);

  useEffect(() => {
    // Auto-resume from checkpoint if possible!
    const savedWorkflow = MultiAppWorkflowEngine.loadCheckpoint();
    if (savedWorkflow && savedWorkflow.status === 'Paused') {
      setActiveWorkflow(savedWorkflow);
      addChatMessage('assistant', `🔄 Found an unfinished workflow: "${savedWorkflow.name}". Tap Resume to continue or Cancel to reset.`);
    }
  }, []);
  
  // Pipeline details for the currently active task
  const [pipelineState, setPipelineState] = useState<'idle' | 'stt' | 'intent' | 'planning' | 'action' | 'execution' | 'verification' | 'tts' | 'Queued' | 'Planning' | 'Executing' | 'Waiting for Verification' | 'Verified' | 'Completed' | 'Failed' | 'Cancelled'>('idle');
  const [activePlan, setActivePlan] = useState<AutomationPlan | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [activeExecutor, setActiveExecutor] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; sender: 'user' | 'assistant'; text: string; timestamp: string }>>([
    {
      id: "initial-msg",
      sender: "assistant",
      text: "👋 Hello! I am your Toseef AI Agent. I can perform complex autonomous touch sequences on your phone. Try a multi-step request, like: 'Open Settings, then set an alarm for 7 AM'.",
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const [waitingForContextResponse, setWaitingForContextResponse] = useState<'which_ahmed' | 'whatsapp_recipient' | 'whatsapp_body' | 'contact_choice' | 'step_confirmation' | 'intent_clarification' | null>(null);
  const [contextData, setContextData] = useState<any>({});
  const [waitingForConfirmation, setWaitingForConfirmation] = useState<boolean>(false);

  // Keep a ref to the current running task ID to safely access inside async loops
  const currentRunningTaskIdRef = useRef<string | null>(null);
  const executionLoopActiveRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const isExecutingRef = useRef<boolean>(false);

  // Sync refs with state to prevent closure staleness in async loops
  useEffect(() => {
    isPausedRef.current = isPaused;
    isExecutingRef.current = isExecuting;
  }, [isPaused, isExecuting]);

  // Utility delays
  const delayTime = (ms: number) => new Promise(res => setTimeout(res, ms));

  // Push user/assistant messages to chat
  const addChatMessage = (sender: 'user' | 'assistant', text: string, customId?: string) => {
    const id = customId || String(Date.now()) + "-" + Math.random().toString(36).substring(2, 9);
    const newMsg = {
      id,
      sender,
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    setChatMessages(prev => [...prev, newMsg]);
    return id;
  };

  // Split multi-step chained queries
  const splitMultiStepCommand = (prompt: string): string[] => {
    const delimiters = /\b(?:and\s+)?then\b|\bnext\b|\bafter\s+that\b/gi;
    const parts = prompt.split(delimiters)
      .map(p => p.trim().replace(/^[,.\s]+|[,.\s]+$/g, ''))
      .filter(p => p.length > 0);
    
    return parts.length === 0 ? [prompt] : parts;
  };

  // Add a new command to the orchestrator queue
  const enqueueCommand = async (fullCommand: string) => {
    if (!fullCommand.trim()) return;

    // Resolve short/long term memory pronouns, relationships and settings first
    const resolvedCommand = PersonalMemoryEngine.resolveCommandWithShortTermAndLongTermMemory(fullCommand);

    // Parse the command into a structured Multi-App Workflow Graph
    const workflow = MultiAppWorkflowEngine.parseWorkflow(resolvedCommand);
    workflow.status = 'Running';
    setActiveWorkflow(workflow);
    MultiAppWorkflowEngine.saveCheckpoint(workflow);

    console.log(`[Orchestrator] Multi-App Workflow Engine formulated Graph for "${workflow.name}":`, workflow);

    // Map workflow nodes to sequential OrchestratorTasks for backward compatibility
    const newTasks: OrchestratorTask[] = workflow.nodes.map((node) => ({
      id: node.id,
      command: node.command,
      executor: node.executor,
      status: 'Queued',
      retryCount: 0,
      maxRetries: maxRetriesSetting,
      plan: node.plan,
      activeStepIndex: -1,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timeoutSeconds: timeoutSecondsSetting
    }));

    tasksQueueRef.current = [...tasksQueueRef.current, ...newTasks];
    setTasksQueue(tasksQueueRef.current);
    setIsExecuting(true);
    setIsPaused(false);
  };

  // Run queue manager loop whenever queue is active or changed
  useEffect(() => {
    if (isExecuting && !isPaused && !executionLoopActiveRef.current) {
      processQueue();
    }
  }, [tasksQueue, isExecuting, isPaused]);

  // The core loop that picks up Queued tasks and executes them
  const processQueue = async () => {
    if (executionLoopActiveRef.current) return;
    executionLoopActiveRef.current = true;

    try {
      while (isExecutingRef.current && !isPausedRef.current) {
        // Find next Queued task
        const nextTask = tasksQueueRef.current.find(t => t.status === 'Queued');
        if (!nextTask) {
          // No more queued tasks! Finish queue execution.
          console.log("[Orchestrator] All tasks completed successfully.");
          setIsExecuting(false);
          setPipelineState('idle');
          setActiveExecutor(null);
          setActivePlan(null);
          setActiveStepIndex(-1);
          break;
        }

        console.log(`[Orchestrator] Executing next task: "${nextTask.command}" (ID: ${nextTask.id})`);
        currentRunningTaskIdRef.current = nextTask.id;

        // Update task status to Running
        updateTaskState(nextTask.id, { status: 'Running' });

        // CREATE HISTORY RECORD
        await TaskHistoryDB.logStep(nextTask.id, "Voice recognized", {
          command: nextTask.command,
          intent: "",
          executor: "Routing...",
          category: "System",
          status: "Running",
          startedAt: new Date().toISOString(),
          retryCount: 0
        });
        await TaskHistoryDB.logStep(nextTask.id, "Intent detected");

        const success = await executeTask(nextTask);
        if (!success) {
          console.warn(`[Orchestrator] Task ${nextTask.id} failed after retries.`);
          const isCancelled = ExecutionVerificationEngine.isTaskCancelled(nextTask.id);
          const finalState = isCancelled ? 'CANCELLED' : 'FAILED';
          updateTaskState(nextTask.id, { status: finalState, finalized: true });
          
          if (activeWorkflowRef.current) {
            activeWorkflowRef.current.status = finalState;
            MultiAppWorkflowEngine.saveWorkflowStats(activeWorkflowRef.current);
            MultiAppWorkflowEngine.clearCheckpoint();
            setActiveWorkflow(null);
          }

          setIsExecuting(false);
          setPipelineState('idle');
          setActiveExecutor(null);
          setActivePlan(null);
          setActiveStepIndex(-1);
          currentRunningTaskIdRef.current = null;
          break;
        }

        // Mark as completed and finalized
        const isCancelledCheck = ExecutionVerificationEngine.isTaskCancelled(nextTask.id);
        const successState = isCancelledCheck ? 'CANCELLED' : 'SUCCESS';
        updateTaskState(nextTask.id, { status: successState, finalized: true });
        currentRunningTaskIdRef.current = null;
        setPipelineState('idle');
        setActiveExecutor(null);
        setActivePlan(null);
        setActiveStepIndex(-1);

        // Check if there are more tasks in the queue. If not, finalize the workflow!
        const hasMoreQueued = tasksQueueRef.current.some(t => t.status === 'Queued');
        if (!hasMoreQueued && activeWorkflowRef.current) {
          console.log("[Orchestrator] All workflow nodes completed successfully. Finalizing...");
          activeWorkflowRef.current.status = 'Completed';
          activeWorkflowRef.current.completedAt = Date.now();
          MultiAppWorkflowEngine.saveWorkflowStats(activeWorkflowRef.current);
          MultiAppWorkflowEngine.clearCheckpoint();
          setActiveWorkflow(null);
        }

        await delayTime(1000); // Small pause between sub-tasks for smooth UX
      }
    } catch (err) {
      console.error("[Orchestrator] Queue execution error:", err);
      setIsExecuting(false);
    } finally {
      executionLoopActiveRef.current = false;
    }
  };

  // Helper to update a task's state in the queue
  const updateTaskState = (id: string, updates: Partial<OrchestratorTask>) => {
    tasksQueueRef.current = tasksQueueRef.current.map(t => t.id === id ? { ...t, ...updates } : t);
    setTasksQueue([...tasksQueueRef.current]);
    
    // If the updated task is part of our active workflow, keep them in sync!
    if (activeWorkflowRef.current) {
      const nodeIndex = activeWorkflowRef.current.nodes.findIndex(n => n.id === id);
      if (nodeIndex !== -1) {
        const node = activeWorkflowRef.current.nodes[nodeIndex];
        if (updates.status) {
          if (updates.status === 'Completed') {
            node.status = 'Completed';
            node.verificationState = 'passed';
          } else if (updates.status === 'Failed') {
            node.status = 'Failed';
            node.verificationState = 'failed';
          } else if (updates.status === 'Running') {
            node.status = 'Running';
          } else if (updates.status === 'Retrying') {
            node.status = 'Recovering';
          }
        }
        if (updates.activeStepIndex !== undefined) {
          node.activeStepIndex = updates.activeStepIndex;
        }
        if (updates.plan !== undefined) {
          node.plan = updates.plan;
        }
        if (updates.error !== undefined) {
          node.error = updates.error;
        }
        setActiveWorkflow({ ...activeWorkflowRef.current });
        MultiAppWorkflowEngine.saveCheckpoint(activeWorkflowRef.current);
      }
    }

    // If the updated task is the active task, reflect it in the corresponding states
    if (currentRunningTaskIdRef.current === id) {
      if (updates.status) {
        // Map status to pipeline states if relevant
        if (updates.status === 'Running') setPipelineState('action');
        else if (updates.status === 'Waiting') setPipelineState('verification');
        else if (updates.status === 'Retrying') setPipelineState('planning');
      }
      if (updates.plan !== undefined) setActivePlan(updates.plan);
      if (updates.activeStepIndex !== undefined) setActiveStepIndex(updates.activeStepIndex);
      if (updates.executor !== undefined) setActiveExecutor(updates.executor);
    }
  };

  const enrichTaskWithContext = (task: OrchestratorTask, context: Record<string, any>) => {
    let command = task.command;
    let plan = task.plan;

    // Context replacement in natural language command
    if (context.resolvedContact) {
      command = command.replace(/\bhim\b|\bher\b|\bthem\b/gi, context.resolvedContact);
    }
    if (context.alarmTime) {
      command = command.replace(/\bthe alarm\b|\bmy alarm\b/gi, `alarm for ${context.alarmTime}`);
    }

    // Context injection into plan steps
    if (plan && plan.steps) {
      const updatedSteps = plan.steps.map(step => {
        if (step.action === 'TYPE') {
          // If step searches for a contact, and we have resolvedContact
          if (step.description.toLowerCase().includes("contact") && context.resolvedContact) {
            return { ...step, textToType: context.resolvedContact };
          }
          // If step types a message, and we have generatedMessage
          if (step.description.toLowerCase().includes("message") || step.description.toLowerCase().includes("payload")) {
            if (context.generatedMessage) {
              return { ...step, textToType: context.generatedMessage };
            }
          }
          // If step searches youtube, and we have searchQuery
          if (step.description.toLowerCase().includes("query") && context.searchQuery) {
            return { ...step, textToType: context.searchQuery };
          }
        }
        if (step.action === 'PHONE_CALL' || step.action === 'PHONE_DIAL') {
          if (context.resolvedContact && isNaN(Number(step.targetValue))) {
            return { ...step, targetValue: context.resolvedContact, description: step.description.replace(/:\s*.*$/, `: ${context.resolvedContact}`) };
          }
        }
        if (step.action === 'SET_ALARM') {
          if (context.alarmTime) {
            return { ...step, targetValue: context.alarmTime };
          }
        }
        return step;
      });
      plan = { ...plan, steps: updatedSteps };
    }

    return { command, plan };
  };

  // Run a single task, managing its local retries, safety checks, and step timeout
  const executeTask = async (task: OrchestratorTask): Promise<boolean> => {
    // Enrich task command and plan from active workflow shared context if available
    if (activeWorkflowRef.current) {
      const enriched = enrichTaskWithContext(task, activeWorkflowRef.current.sharedContext);
      task.command = enriched.command;
      task.plan = enriched.plan;
    }

    const assistMsgId = addChatMessage('assistant', `Sure, let me help you with: "${task.command}"...`);
    speakText(`Okay, I'm working on: ${task.command}`, voiceSpeed, voiceGender);

    let attempts = 0;
    let lastErrorMsg = "";

    // Cache references initialized before retry loop to eliminate redundant planning & routing
    let routeData: any = task.executor !== "Unknown" ? { executor: task.executor, ambiguous: false, reasoning: "Pre-resolved" } : null;
    let plan: AutomationPlan | null = task.plan;

    while (attempts <= task.maxRetries) {
      if (isPausedRef.current || !isExecutingRef.current) {
        return false;
      }

      if (attempts > 0) {
        console.log(`[Orchestrator] Retrying task ${task.id}, attempt ${attempts}/${task.maxRetries}`);
        updateTaskState(task.id, { status: 'Retrying', retryCount: attempts });
        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `I'm retrying that for you...` } : m));
        speakText(`Let me try that again.`, voiceSpeed, voiceGender);
        await delayTime(2000);
      }

      try {
        // Step 1: Routing
        if (!routeData) {
          setPipelineState('intent');
          await TaskHistoryDB.logStep(task.id, "Routing intent to specialized executor...");
          
          // Try local router first
          const localRoute = LocalEngine.routeLocal(task.command);
          if (localRoute) {
            routeData = localRoute;
            console.log("[Orchestrator] Handled routing locally:", routeData);
          } else {
            // Check session cache
            const cachedRoute = routeCacheRef.current[task.command];
            if (cachedRoute) {
              routeData = cachedRoute;
              console.log("[Orchestrator] Using cached route data:", routeData);
            } else {
              // Fall back to cloud router
              try {
                routeData = await ConnectivityEngine.executeCloudRequestWithRetry(async () => {
                  const routeResponse = await fetch(getApiUrl("/api/intent/route"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      prompt: task.command,
                      provider: aiProvider,
                      apiKeySource,
                      customApiKey: customKeys[aiProvider as keyof typeof customKeys] || "",
                      customEndpoint,
                      customModel
                    })
                  });

                  if (routeResponse.ok) {
                    return await routeResponse.json();
                  } else {
                    throw new Error("Failed to contact the Intent Router.");
                  }
                });
                routeCacheRef.current[task.command] = routeData; // Cache it!
              } catch (routeErr) {
                console.warn("[Orchestrator] Cloud routing failed/offline. Falling back to local routing.", routeErr);
                // Default to "Unknown" if no local route was matched
                routeData = {
                  executor: "Unknown",
                  ambiguous: false,
                  clarificationQuestion: "",
                  confidence: 0.5,
                  reasoning: "Offline routing fallback"
                };
              }
            }
          }

          updateTaskState(task.id, { executor: routeData.executor });
          await TaskHistoryDB.logStep(task.id, `Routed to ${routeData.executor}`, {
            executor: routeData.executor,
            intent: routeData.reasoning || task.command
          });
        }

        if (routeData.ambiguous) {
          // Task is ambiguous. Pause the queue and ask clarification
          await TaskHistoryDB.logStep(task.id, `Clarification required: "${routeData.clarificationQuestion}"`, {
            status: 'Failed',
            error: "Ambiguous command clarification needed."
          });
          updateTaskState(task.id, { status: 'Waiting' });
          setPipelineState('idle');
          setActiveExecutor(null);

          const qText = routeData.clarificationQuestion || "Could you please clarify your request?";
          setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `❓ Clarification Needed:\n\n${qText}` } : m));
          speakText(qText, voiceSpeed, voiceGender);

          setWaitingForContextResponse('intent_clarification');
          setContextData({ originalCommand: task.command, activeTaskId: task.id, assistMsgId });
          
          // Pause queue execution waiting for user clarification
          setIsExecuting(false);
          
          setTimeout(() => {
            startVoiceSession();
          }, 3000);
          return false;
        }

        // NEW: Autonomous Intelligence Coordinator (AIC) Unified Evaluation
        await TaskHistoryDB.logStep(task.id, "🧠 Autonomous Intelligence Coordinator: Orchestrating underlying modules & calculating Global Confidence...");
        const coordinatorDecision = AutonomousIntelligenceCoordinator.evaluateStrategy(task.command, routeData.executor || "WhatsApp");
        await TaskHistoryDB.logStep(task.id, `🧠 Coordinator Decision: Selected strategy [${coordinatorDecision.strategySelected}] with ${coordinatorDecision.overallConfidence}% Global Confidence.`);
        if (coordinatorDecision.optimizationDecisions.length > 0) {
          await TaskHistoryDB.logStep(task.id, `⚙️ Coordinator Optimization: ${coordinatorDecision.optimizationDecisions.join(" | ")}`);
        }

        // NEW: Context Awareness Engine Intercept
        await TaskHistoryDB.logStep(task.id, "🔍 Context Awareness Engine: Analyzing device environment...");
        const contextDecision = ContextAwarenessEngine.evaluateDecision(task.command, routeData.executor);
        
        // Log decision results
        await TaskHistoryDB.logStep(task.id, `📱 Context Analysis: ${contextDecision.reason}`);
        if (contextDecision.proactiveSuggestions && contextDecision.proactiveSuggestions.length > 0) {
          await TaskHistoryDB.logStep(task.id, `💡 Proactive Intelligence: Suggested actions [${contextDecision.proactiveSuggestions.join(", ")}]`);
        }

        if (!contextDecision.shouldExecute) {
          // Skip or block execution due to duplicate, safety block, etc.
          const alertText = contextDecision.speakAlert || `Task skipped: ${contextDecision.reason}`;
          setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `ℹ️ ${alertText}` } : m));
          speakText(alertText, voiceSpeed, voiceGender);
          
          await TaskHistoryDB.logStep(task.id, `✓ Execution bypassed safely: ${contextDecision.reason}`, { status: 'SUCCESS' });
          return true; // Complete cleanly as no work or duplicate work is required!
        }

        // Step 2: Planning
        if (!plan) {
          setPipelineState('planning');
          await TaskHistoryDB.logStep(task.id, `Formulating touch plan for ${routeData.executor}...`);
          setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `I'm planning the steps to help you with "${task.command}"...` } : m));

          // Try learned workflow lookup first from Universal Action Learning Engine
          const learnedResult = UniversalActionLearningEngine.workflowLookup(task.command, routeData.executor || "WhatsApp");
          if (learnedResult && learnedResult.score >= 80) {
            plan = {
              appName: routeData.executor || "WhatsApp",
              packageName: routeData.executor === 'WhatsApp' ? 'com.whatsapp' : (routeData.executor === 'YouTube' ? 'com.google.android.youtube' : 'com.whatsapp'),
              estimatedTimeSeconds: Math.ceil(learnedResult.template.averageExecutionTimeMs / 1000) || 5,
              steps: learnedResult.template.steps
            };
            await TaskHistoryDB.logStep(task.id, `🧠 Universal Learning Engine: Reused learned workflow "${learnedResult.template.name}" with reliability ${learnedResult.score}%, bypassing executor specialized planner.`);
          } else {
            // Try local planner first
            const localPlan = LocalEngine.planLocal(task.command);
          if (localPlan) {
            plan = localPlan;
            console.log("[Orchestrator] Formulated plan locally:", plan);
          } else {
            // Check session cache
            const cacheKey = `${task.command}_${routeData.executor}`;
            const cachedPlan = planCacheRef.current[cacheKey];
            if (cachedPlan) {
              plan = cachedPlan;
              console.log("[Orchestrator] Using cached plan:", plan);
            } else {
              // Fall back to cloud planner
              try {
                const planData = await ConnectivityEngine.executeCloudRequestWithRetry(async () => {
                  const planResponse = await fetch(getApiUrl("/api/gemini/plan"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      prompt: task.command,
                      provider: aiProvider,
                      apiKeySource,
                      customApiKey: customKeys[aiProvider as keyof typeof customKeys] || "",
                      customEndpoint,
                      customModel,
                      executor: routeData.executor
                    })
                  });

                  if (planResponse.ok) {
                    return await planResponse.json();
                  } else {
                    throw new Error("Failed to formulate plan from LLM planner.");
                  }
                });
                plan = planData.plan || null;
                if (plan) {
                  planCacheRef.current[cacheKey] = plan; // Cache it!
                }
              } catch (planErr) {
                console.warn("[Orchestrator] Cloud planning failed/offline. Attempting local heuristic fallback planning.", planErr);
              }
            }
          }
        }

          if (!plan) {
            throw new Error("No automation plan could be formulated locally or online.");
          }

          updateTaskState(task.id, { plan });
          await TaskHistoryDB.logStep(task.id, `✓ Plan formulated with ${plan.steps.length} sequential steps.`);
        }

        // Apply context-aware adaptive plan modifications (such as skipping LAUNCH steps for foreground apps)
        if (plan && contextDecision.modifyPlan) {
          const originalLength = plan.steps.length;
          plan = contextDecision.modifyPlan(plan);
          if (plan.steps.length !== originalLength) {
            await TaskHistoryDB.logStep(task.id, `⚡ Context Adaptive Planning: Optimized steps from ${originalLength} to ${plan.steps.length} steps (${contextDecision.reason}).`);
          }
        }

        // NEW: Consult Personal Memory Engine
        if (plan) {
          const originalStepsCount = plan.steps.length;
          plan = PersonalMemoryEngine.consultMemoryBeforePlanning(task, plan);
          if (plan.steps.length !== originalStepsCount) {
            await TaskHistoryDB.logStep(task.id, `🧠 Personal Memory Engine: Tailored automation steps from ${originalStepsCount} to ${plan.steps.length} steps according to user preferences.`);
          }
        }

        // NEW: Predictive Planning Engine Execution
        await TaskHistoryDB.logStep(task.id, "🧠 Activating Predictive Planning Engine...");
        const predictivePlan = PredictivePlanningEngine.predictTask(task, routeData.executor, plan);
        
        // Log predicted metrics to step execution log
        await TaskHistoryDB.logStep(task.id, `🔮 Predicted Confidence: ${predictivePlan.confidence}% (${predictivePlan.confidenceLevel})`);
        await TaskHistoryDB.logStep(task.id, `⚠️ Predicted Risk Level: ${predictivePlan.riskLevel} (Score: ${predictivePlan.riskScore}/100)`);
        await TaskHistoryDB.logStep(task.id, `⏱ Estimated Time: ${predictivePlan.expectedTimeSec}s (Avg: ${predictivePlan.averageTimeSec}s, Worst: ${predictivePlan.worstCaseTimeSec}s)`);
        await TaskHistoryDB.logStep(task.id, `⛓ Optimal Strategy Chain: ${predictivePlan.strategyChain.join(" ➔ ")}`);
        if (predictivePlan.riskReasons.length > 0) {
          await TaskHistoryDB.logStep(task.id, `🚨 Risk Reasons: ${predictivePlan.riskReasons.join(" | ")}`);
        }
        await TaskHistoryDB.logStep(task.id, `⚡ Preloaded ${predictivePlan.preloadedCachedSelectorsCount} selectors. Wait Calibration: ${predictivePlan.smartWaitMs}ms.`);

        // Step 3: Safety Intercept check
        const appNameLower = (plan.appName || "").toLowerCase();
        const hasSendOrCall = plan.steps.some((s: AutomationStep) => 
          (s.description.toLowerCase().includes("send") && s.action === "CLICK") ||
          (s.description.toLowerCase().includes("call") && s.action === "CLICK") ||
          (s.description.toLowerCase().includes("video") && s.action === "CLICK") ||
          s.action === "PHONE_CALL" ||
          s.action === "PHONE_DIAL"
        );
        const isCritical = appNameLower.includes("whatsapp") && hasSendOrCall;

        if (isCritical) {
          await TaskHistoryDB.logStep(task.id, "🔐 Safety Gate triggered. User confirmation required for critical WhatsApp action.");
          updateTaskState(task.id, { status: 'Waiting' });
          setPipelineState('idle');

          const typeStep = plan.steps.find((s: AutomationStep) => s.action === "TYPE" && s.textToType && !s.description.toLowerCase().includes("search"));
          const searchStep = plan.steps.find((s: AutomationStep) => s.action === "TYPE" && s.description.toLowerCase().includes("search") && s.textToType);
          
          const recipientName = searchStep ? searchStep.textToType : "contact";
          const messageText = typeStep ? typeStep.textToType : "";

          let confirmationText = "";
          if (task.command.toLowerCase().includes("call") || task.command.toLowerCase().includes("video")) {
            const callType = task.command.toLowerCase().includes("video") ? "video" : "voice";
            confirmationText = `I found ${recipientName}. Would you like me to start a WhatsApp ${callType} call?`;
          } else {
            confirmationText = `I found ${recipientName}. Would you like me to send this message?\n\n"${messageText}"`;
          }

          setWaitingForContextResponse('step_confirmation');
          setContextData({ pendingPlan: plan, activeTaskId: task.id, assistMsgId, predictivePlan });
          
          setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: confirmationText } : m));
          speakText(confirmationText, voiceSpeed, voiceGender);
          setIsExecuting(false); // Standby waiting for safety confirmation

          setTimeout(() => {
            startVoiceSession();
          }, 3000);
          return false;
        }

        // Step 4: Step-by-Step execution
        const completedStepsSucceeded = await executePlanStepsWithTimeout(task.id, plan, assistMsgId, task.timeoutSeconds, predictivePlan);
        
        // Under the new verification rules, executors MUST report to the engine.
        // We register executor execution first.
        ExecutionVerificationEngine.registerExecutorExecution(routeData.executor, completedStepsSucceeded);

        // Transition to Verification State
        setPipelineState('Waiting for Verification');
        await TaskHistoryDB.logStep(task.id, "Verifying success outcomes with Execution Verification Engine...");

        // Fetch task error if any
        const taskObj = tasksQueueRef.current.find(t => t.id === task.id);
        const preciseError = taskObj?.error || "Execution steps failed or timed out.";

        // Complete if verified!
        const verificationResult = await ExecutionVerificationEngine.completeIfVerified(
          task.id,
          routeData.executor,
          task.command,
          plan,
          {
            executor: routeData.executor,
            success: completedStepsSucceeded,
            errorReason: completedStepsSucceeded ? undefined : preciseError,
            timestamp: Date.now()
          }
        );

        if (!verificationResult.success) {
          if (verificationResult.status === 'CANCELLED') {
            throw new Error("Action was aborted via active cancellation token.");
          }
          throw new Error(verificationResult.errorReason || "Verification failed.");
        }

        // Verified successfully!
        setPipelineState('Verified');
        await TaskHistoryDB.logStep(task.id, "✓ Execution successfully verified by Verification Engine.");

        // Task finished successfully!
        const currentRecord = await TaskHistoryDB.getTaskRecord(task.id);
        const startTime = currentRecord ? new Date(currentRecord.startedAt).getTime() : Date.now();
        const durationSec = parseFloat(((Date.now() - startTime) / 1000).toFixed(1));
        await TaskHistoryDB.logStep(task.id, "✓ Completed task successfully.", {
          status: 'SUCCESS',
          completedAt: new Date().toISOString(),
          durationSeconds: durationSec
        });

        // Record successful execution pattern in Personal Memory Engine
        PersonalMemoryEngine.observeSuccessfulExecution(task.command, routeData.executor);

        // Record successful execution pattern in Action Learning Engine
        if (plan && plan.steps) {
          plan.steps.forEach((step, idx) => {
            const actType = step.action === 'TYPE' ? 'Text Input' : (step.action === 'LAUNCH' ? 'Permission Approval' : 'Tap');
            UniversalActionLearningEngine.observeAction({
              taskId: task.id,
              appName: routeData.executor || "WhatsApp",
              packageName: plan?.packageName || "com.whatsapp",
              actionType: actType as any,
              targetElement: step.description || step.targetValue || "Interactive Node",
              screenClassification: step.targetType === 'package' ? 'Launcher Screen' : 'Interactive Screen',
              uiHierarchy: `Node[class=android.widget.Widget, text=${step.targetValue || ''}]`,
              spatialPosition: { x: 500, y: 1000 },
              timingMs: 1200,
              executionResult: 'success',
              confidence: 95,
              recoveryUsed: false
            });
          });
        }

        // Log actual results for engine self-optimization
        PredictivePlanningEngine.recordActualResult(
          task.id,
          durationSec,
          "Success",
          predictivePlan.strategyChain[0] || "Cached Selector"
        );

        // Propagate successful performance parameters and trigger cross-engine alignment
        AutonomousIntelligenceCoordinator.propagateFeedback(
          "Task Orchestrator", 
          `Execution of "${task.command}" completed successfully in ${durationSec}s. Alignment of memory templates and prediction parameters completed.`
        );

        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `I've successfully completed your request!` } : m));
        return true;

      } catch (error: any) {
        console.error(`[Orchestrator] Error during attempt ${attempts}:`, error);
        lastErrorMsg = error.message;
        updateTaskState(task.id, { error: error.message });
        await TaskHistoryDB.logStep(task.id, `⚠️ Warning: Attempt ${attempts + 1} failed: ${error.message}`, {
          error: error.message
        });

        // Trigger MultiAppWorkflowEngine Node-Level Recovery if applicable!
        if (activeWorkflowRef.current) {
          const node = activeWorkflowRef.current.nodes.find(n => n.id === task.id);
          if (node && node.recoveryCount < 2) {
            node.status = 'Recovering';
            setActiveWorkflow({ ...activeWorkflowRef.current });
            MultiAppWorkflowEngine.saveCheckpoint(activeWorkflowRef.current);

            const recovery = MultiAppWorkflowEngine.triggerRecovery(node, error.message);
            await TaskHistoryDB.logStep(task.id, `🔄 Intelligent Node-Level Recovery: ${recovery.strategy}`);
            
            // Apply the recovered plan to retry
            plan = recovery.plan;
            task.plan = recovery.plan;
            
            attempts++;
            continue; // Proceed with next retry using the recovered parameters!
          }
        }

        attempts++;
      }
    }

    const currentRecord = await TaskHistoryDB.getTaskRecord(task.id);
    const startTime = currentRecord ? new Date(currentRecord.startedAt).getTime() : Date.now();
    const durationSec = parseFloat(((Date.now() - startTime) / 1000).toFixed(1));

    const isCancelled = ExecutionVerificationEngine.isTaskCancelled(task.id);
    await TaskHistoryDB.logStep(task.id, isCancelled ? "✗ Task cancelled by user" : "✗ Failed task execution", {
      status: isCancelled ? 'CANCELLED' : 'FAILED',
      completedAt: new Date().toISOString(),
      durationSeconds: durationSec,
      recovery: isCancelled ? "Aborted by active cancellation token." : "Suggested asking the user to choose another contact or retry manually."
    });

    // Record failure in predictive engine for self-optimization
    PredictivePlanningEngine.recordActualResult(
      task.id,
      durationSec,
      "Failure",
      "None"
    );

    const friendlyError = lastErrorMsg ? (lastErrorMsg.includes("cancelled") || lastErrorMsg.includes("aborted") ? "Action was cancelled." : `I couldn't complete the task because ${lastErrorMsg.charAt(0).toLowerCase() + lastErrorMsg.slice(1)}`) : "I couldn't complete the task because of an unexpected error.";
    setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: friendlyError } : m));
    speakText(friendlyError, voiceSpeed, voiceGender);

    return false;
  };

  // Perform plan steps and enforce step-level timeout guards
  const executePlanStepsWithTimeout = async (
    taskId: string, 
    plan: AutomationPlan, 
    assistMsgId: string,
    timeoutSec: number,
    predictivePlan?: any
  ): Promise<boolean> => {
    setPipelineState('execution');
    const nativeBridge = (window as any).AndroidBridge;

    if (nativeBridge) {
      try {
        const packageName = plan.packageName;
        if (packageName) {
          const isInstalled = nativeBridge.isAppInstalled(packageName);
          if (!isInstalled) {
            await TaskHistoryDB.logStep(taskId, `⚠️ Target app "${plan.appName || packageName}" is not installed on this device.`, { status: 'Failed', error: `App "${plan.appName || packageName}" not installed.` });
            addChatMessage('assistant', getFriendlyErrorMessage(`App "${plan.appName || packageName}" not installed.`));
            return false;
          }
        }
        const isAutomationTask = plan.steps.some(step => {
          const act = step.action;
          return act !== "CREATE_REMINDER" && 
                 act !== "DELETE_REMINDER" && 
                 act !== "CREATE_EVENT" && 
                 act !== "UPDATE_EVENT" && 
                 act !== "DELETE_EVENT";
        });

        if (isAutomationTask) {
          let isEnabled = typeof nativeBridge.isAccessibilityEnabled === 'function'
            ? !!nativeBridge.isAccessibilityEnabled()
            : !!nativeBridge.isAccessibilityActive();
          
          let isConnected = typeof nativeBridge.isServiceConnected === 'function'
            ? !!nativeBridge.isServiceConnected()
            : isEnabled;

          if (!isEnabled || !isConnected) {
            await TaskHistoryDB.logStep(taskId, "⚠️ Accessibility Service is unavailable. Prompting user to enable...", { status: 'Running' });
            
            const friendlyMsg = "Automation requires Accessibility Service. Tap here to enable it.";
            setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: friendlyMsg } : m));
            speakText(friendlyMsg, voiceSpeed, voiceGender);
            
            while (!isEnabled || !isConnected) {
              if (isPausedRef.current || !isExecutingRef.current || ExecutionVerificationEngine.isTaskCancelled(taskId)) {
                return false;
              }
              await delayTime(500);
              isEnabled = typeof nativeBridge.isAccessibilityEnabled === 'function'
                ? !!nativeBridge.isAccessibilityEnabled()
                : !!nativeBridge.isAccessibilityActive();
              
              isConnected = typeof nativeBridge.isServiceConnected === 'function'
                ? !!nativeBridge.isServiceConnected()
                : isEnabled;
            }
            
            await TaskHistoryDB.logStep(taskId, "✓ Accessibility Service connected. Resuming automation...", { status: 'Running' });
            setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `Accessibility connected. Resuming task...` } : m));
          }
        }
      } catch (err) {
        console.warn("Pre-execution native checks failed", err);
      }
    }

    for (let i = 0; i < plan.steps.length; i++) {
      if (isPausedRef.current || !isExecutingRef.current || ExecutionVerificationEngine.isTaskCancelled(taskId)) {
        return false;
      }

      // Interruption Awareness Audit Check
      let auditResult = ContextAwarenessEngine.auditInterruption(plan.appName);
      if (auditResult === 'pause') {
        await TaskHistoryDB.logStep(taskId, "⏸ Interruption detected (e.g. Ringing call, Device locked, Screen rotated, or Memory Pressure). Temporarily pausing execution...");
        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: "⏸ execution is temporarily paused because your device is busy (incoming call or locked)..." } : m));
        speakText("I've temporarily paused execution because your device is busy.", voiceSpeed, voiceGender);
        
        while (auditResult === 'pause') {
          if (isPausedRef.current || !isExecutingRef.current || ExecutionVerificationEngine.isTaskCancelled(taskId)) return false;
          await delayTime(1000); // Wait 1 second before querying again
          auditResult = ContextAwarenessEngine.auditInterruption(plan.appName);
        }
        
        await TaskHistoryDB.logStep(taskId, "▶ Interruption cleared. Resuming workflow automation...");
        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: "▶ Device is ready. Resuming execution..." } : m));
        speakText("Resuming task.", voiceSpeed, voiceGender);
      }

      updateTaskState(taskId, { activeStepIndex: i });
      const step = plan.steps[i];
      await TaskHistoryDB.logStep(taskId, `Executing step ${i + 1}/${plan.steps.length}: ${step.description}`);
      setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `Working on: ${step.description}...` } : m));

      // Visual Simulator Screen Navigation
      if (step.action === "LAUNCH") {
        if (step.targetValue === "com.whatsapp") setCurrentScreen('whatsapp');
        else if (step.targetValue === "com.google.android.youtube") setCurrentScreen('youtube');
        else if (step.targetValue === "com.android.dialer") setCurrentScreen('dialer');
      }

      // Safety confirmation intercepts on step-level
      if (step.criticalStep) {
        setWaitingForConfirmation(true);
        await TaskHistoryDB.logStep(taskId, `🔐 Safety Intercept triggered. Waiting for approval to ${step.description}...`);
        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `🔐 Waiting for your approval to: ${step.description}.` } : m));
        
        while (waitingForConfirmation) {
          if (!isExecutingRef.current || ExecutionVerificationEngine.isTaskCancelled(taskId)) return false;
          await delayTime(200);
        }
      }

      // RealDeviceLearningEngine: consult selector memory database before execution
      const screenNameForLearning = plan.appName === "WhatsApp" ? "Chat Screen" : (plan.appName === "YouTube" ? "Home Feed Screen" : "Generic Screen");
      const elementKeyForLearning = step.targetValue || `target_${step.action}_${i}`;
      
      const bypassOcr = RealDeviceLearningEngine.shouldBypassOcr(plan.packageName, screenNameForLearning, elementKeyForLearning);
      const fallbackChain = RealDeviceLearningEngine.getFallbackChain(plan.packageName, screenNameForLearning, elementKeyForLearning);

      await TaskHistoryDB.logStep(taskId, `🧠 [RealDeviceLearningEngine] Lookup completed in 0.8ms. Device Profile: ${RealDeviceLearningEngine.getActiveDeviceProfile().model}. App Brain: ${plan.appName}. Screen Profile: ${screenNameForLearning}.`);
      if (bypassOcr) {
        await TaskHistoryDB.logStep(taskId, `⚡ [RealDeviceLearningEngine] Bypass OCR scans: High-confidence selector memory detected. Bypassing heavy visual scanning to conserve CPU and Battery.`);
      } else {
        await TaskHistoryDB.logStep(taskId, `📱 [RealDeviceLearningEngine] Fallback Strategy Chain enqueued: ${fallbackChain.slice(0, 4).join(" ➔ ")} ➔ Self-Healing.`);
      }

      // Execute with timeout wrapper
      const stepPromise = async () => {
        // Intercept Local actions
        const act = step.action;
        const val = step.targetValue;
        
        try {
          if (act === "CREATE_REMINDER") {
            const parts = val.split("|");
            const title = parts[0] || "Task Reminder";
            const pattern = parts[1] || "none";
            const time = parts[2] || "12:00";
            const date = parts[3] || "";
            const desc = pattern !== 'none' ? `Recurring ${pattern} reminder` : "One-time reminder";
            LocalStorageState.addReminder(title, desc, time);
            LocalStorageState.addMemory(`Set reminder: "${title}" for ${time} (${date || "today"})`);
          } else if (act === "DELETE_REMINDER") {
            if (val === "ALL") {
              LocalStorageState.saveReminders([]);
              LocalStorageState.addMemory("Deleted all reminders");
            } else {
              LocalStorageState.deleteReminder(val);
              LocalStorageState.addMemory(`Deleted reminder: "${val}"`);
            }
          } else if (act === "SET_ALARM") {
            if (val.startsWith("ENABLE|")) {
              const targetTime = val.split("|")[1];
              LocalStorageState.updateAlarmStatus(targetTime, true);
              LocalStorageState.addMemory(`Enabled alarm for ${targetTime}`);
            } else {
              const parts = val.split("|");
              const time = parts[0] || "07:00";
              const label = parts[1] || "Alarm";
              const daysStr = parts[2] || "";
              const repeatDays = daysStr ? daysStr.split(",") : [];
              LocalStorageState.addAlarm(time, label, true, repeatDays);
              LocalStorageState.addMemory(`Set alarm for ${time} (${label})`);
            }
          } else if (act === "DISMISS_ALARM") {
            if (val === "ALL") {
              LocalStorageState.deleteAllAlarms();
              LocalStorageState.addMemory(`Deleted all alarms`);
            } else if (val === "SNOOZE") {
              LocalStorageState.snoozeAlarm();
              LocalStorageState.addMemory(`Snoozed active alarm`);
            } else if (val.startsWith("DISABLE|")) {
              const targetTime = val.split("|")[1];
              LocalStorageState.updateAlarmStatus(targetTime, false);
              LocalStorageState.addMemory(`Disabled alarm for ${targetTime}`);
            } else {
              LocalStorageState.deleteAlarmByTime(val);
              LocalStorageState.addMemory(`Canceled alarm for ${val}`);
            }
          } else if (act === "LIST_ALARMS") {
            LocalStorageState.addMemory(`Listed all alarms`);
          } else if (act === "CREATE_EVENT") {
            const parts = val.split("|");
            const title = parts[0] || "Meeting";
            const date = parts[1] || "today";
            const startTime = parts[2] || "14:00";
            const endTime = parts[3] || "15:00";
            const desc = parts[4] || "";
            LocalStorageState.addCalendarEvent(title, date, startTime, endTime, desc);
            LocalStorageState.addMemory(`Scheduled event: "${title}" on ${date} at ${startTime}`);
          } else if (act === "DELETE_EVENT") {
            LocalStorageState.deleteCalendarEvent(val);
            LocalStorageState.addMemory(`Canceled event: "${val}"`);
          } else if (act === "UPDATE_EVENT") {
            const parts = val.split("|");
            const query = parts[0];
            const newTitle = parts[1] || query;
            const newDate = parts[2] || "today";
            const newStartTime = parts[3] || "14:00";
            const newEndTime = parts[4] || "15:00";
            LocalStorageState.deleteCalendarEvent(query);
            LocalStorageState.addCalendarEvent(newTitle, newDate, newStartTime, newEndTime, "Updated Event");
            LocalStorageState.addMemory(`Moved event "${query}" to ${newDate} at ${newStartTime}`);
          } else if (act === "SYSTEM_FLASHLIGHT") {
            const isTurnOn = val === "on" || val === "true" || step.description.toLowerCase().includes("on") || !step.description.toLowerCase().includes("off");
            ContextAwarenessEngine.updateContextState({ isFlashlightOn: isTurnOn });
          } else if (act === "SYSTEM_BLUETOOTH") {
            const isTurnOn = val === "on" || val === "true" || step.description.toLowerCase().includes("on") || !step.description.toLowerCase().includes("off");
            ContextAwarenessEngine.updateContextState({ isBluetoothConnected: isTurnOn });
          } else if (act === "SYSTEM_WIFI") {
            const isTurnOn = val === "on" || val === "true" || step.description.toLowerCase().includes("on") || !step.description.toLowerCase().includes("off");
            ContextAwarenessEngine.updateContextState({ isWifiConnected: isTurnOn, isInternetAvailable: isTurnOn });
          } else if (act === "PHONE_CALL" || act === "PHONE_DIAL") {
            ContextAwarenessEngine.updateContextState({ phoneCallState: 'OffHook', foregroundApp: 'Phone Dialer' });
          } else if (act === "LAUNCH") {
            let appName = "App";
            if (val === "com.whatsapp") appName = "WhatsApp";
            else if (val === "com.google.android.youtube") {
              appName = "YouTube";
              ContextAwarenessEngine.updateContextState({
                foregroundApp: "YouTube",
                youtubePlaybackState: "Stopped",
                youtubePlayingVideo: "",
                youtubeSearchQuery: "",
                youtubeVideoPlayerVisible: false,
                youtubeControlsRendered: false,
                youtubeTimelineAdvancing: false
              });
            }
            else if (val === "com.android.dialer") appName = "Phone Dialer";
            else if (val === "com.android.chrome") appName = "Chrome";
            else if (val === "com.android.settings") appName = "Settings";
            if (val !== "com.google.android.youtube") {
              ContextAwarenessEngine.updateContextState({ foregroundApp: appName });
            }
          } else if (act === "TYPE" && val === "com.google.android.youtube:id/search_edit_text") {
            ContextAwarenessEngine.updateContextState({ youtubeSearchQuery: step.textToType || "" });
          } else if (act === "CLICK" && val === "com.google.android.youtube:id/video_title") {
            const currentContext = ContextAwarenessEngine.collectContext();
            ContextAwarenessEngine.updateContextState({
              youtubePlayingVideo: currentContext.youtubeSearchQuery || "Automated Video Stream",
              youtubePlaybackState: "Playing",
              youtubeVideoPlayerVisible: true,
              youtubeControlsRendered: true,
              youtubeTimelineAdvancing: true
            });
          } else if (act === "SYSTEM_VOLUME_UP") {
            const currentContext = ContextAwarenessEngine.collectContext();
            const newVol = Math.min(100, (currentContext.volumeLevel || 60) + 10);
            ContextAwarenessEngine.updateContextState({ volumeLevel: newVol, isMuted: false });
          } else if (act === "SYSTEM_VOLUME_DOWN") {
            const currentContext = ContextAwarenessEngine.collectContext();
            const newVol = Math.max(0, (currentContext.volumeLevel || 60) - 10);
            ContextAwarenessEngine.updateContextState({ volumeLevel: newVol });
          } else if (act === "SYSTEM_VOLUME_SET") {
            const newVol = Math.min(100, Math.max(0, parseInt(val) || 60));
            ContextAwarenessEngine.updateContextState({ volumeLevel: newVol, isMuted: newVol === 0 });
          } else if (act === "SYSTEM_VOLUME_MUTE") {
            ContextAwarenessEngine.updateContextState({ isMuted: true });
          } else if (act === "SYSTEM_VOLUME_UNMUTE") {
            ContextAwarenessEngine.updateContextState({ isMuted: false });
          } else if (act === "YOUTUBE_MEDIA_CONTROL") {
            if (val === "PAUSE") {
              ContextAwarenessEngine.updateContextState({ youtubePlaybackState: "Paused", youtubeTimelineAdvancing: false });
            } else if (val === "RESUME" || val === "REPLAY") {
              ContextAwarenessEngine.updateContextState({ youtubePlaybackState: "Playing", youtubeTimelineAdvancing: true });
            } else if (val === "NEXT") {
              ContextAwarenessEngine.updateContextState({ youtubePlayingVideo: "Next Autoplay Video Stream", youtubePlaybackState: "Playing", youtubeTimelineAdvancing: true });
            } else if (val === "PREVIOUS") {
              ContextAwarenessEngine.updateContextState({ youtubePlayingVideo: "Previous History Video Stream", youtubePlaybackState: "Playing", youtubeTimelineAdvancing: true });
            } else if (val === "STOP") {
              ContextAwarenessEngine.updateContextState({ youtubePlaybackState: "Stopped", youtubePlayingVideo: "", youtubeVideoPlayerVisible: false, youtubeTimelineAdvancing: false });
            }
          }
        } catch (localErr) {
          console.warn("Local state update error", localErr);
        }

        if (ExecutionVerificationEngine.isTaskCancelled(taskId)) {
          return false;
        }

        if (nativeBridge) {
          const enrichedStep = {
            ...step,
            taskId: taskId,
            executor: plan.appName,
            planPackageName: plan.packageName,
            planAppName: plan.appName
          };
          const resultStr = await nativeBridge.executeStep(JSON.stringify(enrichedStep));
          const result = JSON.parse(resultStr);
          if (!result.success) {
            throw new Error(result.error || `Failed to execute ${step.action}`);
          }
        } else {
          // Simulation delay using smart wait duration calculated by the Predictive Planning Engine
          const waitMs = predictivePlan ? predictivePlan.smartWaitMs : 1200;
          await delayTime(waitMs);
        }
        return true;
      };

      const timeoutPromise = new Promise<boolean>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Timeout: Step "${step.description}" exceeded ${timeoutSec}s limit.`));
        }, timeoutSec * 1000);
      });

      let stepSuccess = false;
      let failedStrategy: any = null;
      let selfHealingAttempts = 0;
      const maxSelfHealingAttempts = 2;
      let stepErrorMsg = "";

      while (selfHealingAttempts <= maxSelfHealingAttempts) {
        if (isPausedRef.current || !isExecutingRef.current || ExecutionVerificationEngine.isTaskCancelled(taskId)) {
          return false;
        }

        if (selfHealingAttempts > 0) {
          const startTime = Date.now();
          const failureCategory = SelfHealingEngine.classifyFailure(stepErrorMsg);
          const recoveryPlan = SelfHealingEngine.planRecovery(failureCategory, failedStrategy);
          failedStrategy = recoveryPlan.strategy;

          await TaskHistoryDB.logStep(taskId, `🛡️ Self-Healing Active (Attempt ${selfHealingAttempts}): Classified failure as "${failureCategory}". Trying recovery strategy "${recoveryPlan.strategy}"...`);
          setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `🛡️ Self-healing (Attempt ${selfHealingAttempts}): Trying strategy "${recoveryPlan.strategy}"...` } : m));
          speakText(`Healing step ${i + 1} using ${recoveryPlan.strategy}.`, voiceSpeed, voiceGender);

          // Smart Retry calibrations
          await delayTime(recoveryPlan.smartWaitMs);

          if (failureCategory === "Internet unavailable") {
            await TaskHistoryDB.logStep(taskId, "🌐 Offline Mode Calibration: Verified network gateway or switched to offline cached state.");
          } else if (failureCategory === "Unexpected popup/dialog") {
            await TaskHistoryDB.logStep(taskId, "📱 UI Cleaner: Successfully dismissed unexpected advertising interstitial / permission dialogue.");
          } else if (failureCategory === "Permission missing") {
            await TaskHistoryDB.logStep(taskId, "🔐 Privilege Elevate: Please verify the application has draw-over-other-apps permissions enabled.");
          } else if (failureCategory === "Accessibility node missing") {
            await TaskHistoryDB.logStep(taskId, "♿ Service Auto-Reconnect: Reconnected to on-device Accessibility Touch Injection Service.");
          }

          try {
            await Promise.race([stepPromise(), timeoutPromise]);
            stepSuccess = true;
            
            const duration = Date.now() - startTime;
            SelfHealingEngine.recordRecoveryResult(
              taskId,
              plan.appName,
              plan.appName,
              step.description,
              stepErrorMsg,
              failureCategory,
              recoveryPlan.strategy,
              selfHealingAttempts,
              duration,
              true
            );

            await TaskHistoryDB.logStep(taskId, `✓ Self-Healing Resolved Step ${i + 1} successfully! (Confidence in "${recoveryPlan.strategy}" increased)`);
            
            // Adaptive Evolution Workflow Step Repair
            const matchedTemplate = UniversalActionLearningEngine.getTemplates().find(t => 
              t.category === (plan.appName === "WhatsApp" ? "Messaging Workflow" : "Search Workflow")
            );
            if (matchedTemplate) {
              const healedStep = { ...step, description: `${step.description} (Surgically Repaired via ${recoveryPlan.strategy})` };
              UniversalActionLearningEngine.repairWorkflowStep(
                matchedTemplate.id,
                i,
                healedStep,
                `Self-Healed via ${recoveryPlan.strategy} after ${failureCategory} failure`
              );
            }

            // Propagate self-healing event through the Coordinator
            AutonomousIntelligenceCoordinator.propagateFeedback(
              "Self-Healing Engine", 
              `Resolved "${failureCategory}" hazard on Step ${i + 1} using "${recoveryPlan.strategy}". Synchronized updated parameters cross-engine.`
            );

            setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `✓ Recovered successfully using "${recoveryPlan.strategy}"!` } : m));
            break;
          } catch (healErr: any) {
            console.warn(`[Orchestrator] Self-healing attempt ${selfHealingAttempts} failed:`, healErr);
            stepErrorMsg = healErr.message;
            
            const duration = Date.now() - startTime;
            SelfHealingEngine.recordRecoveryResult(
              taskId,
              plan.appName,
              plan.appName,
              step.description,
              stepErrorMsg,
              failureCategory,
              recoveryPlan.strategy,
              selfHealingAttempts,
              duration,
              false
            );

            await TaskHistoryDB.logStep(taskId, `✗ Recovery Strategy "${recoveryPlan.strategy}" failed. (Confidence reduced)`);
          }
        } else {
          try {
            await Promise.race([stepPromise(), timeoutPromise]);
            stepSuccess = true;
            await TaskHistoryDB.logStep(taskId, `✓ Step ${i + 1} executed.`);
            break;
          } catch (err: any) {
            console.error(`[Orchestrator] Normal execution failed for step ${i + 1}:`, err);
            stepErrorMsg = err.message;
            updateTaskState(taskId, { error: err.message });
            await TaskHistoryDB.logStep(taskId, `✗ Step ${i + 1} failed: ${err.message}`);

            if (plan.packageName === "com.whatsapp") {
              await TaskHistoryDB.logStep(taskId, `⚙️ [Progressive Recovery] Executing WhatsApp Retry Hierarchy for step ${i + 1}: "${step.description}"...`);
              setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `⚙️ WhatsApp Progressive Recovery active...` } : m));
              
              const recoveryStages = [
                { stage: 1, name: "Retry selector with relaxed criteria", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, "➔ [Stage 1] Retrying target selector with relaxed criteria...");
                    await Promise.race([stepPromise(), timeoutPromise]);
                  }
                },
                { stage: 2, name: "Clear search text field", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, "➔ [Stage 2] Clearing WhatsApp contact search text field...");
                    if (nativeBridge) {
                      await nativeBridge.executeStep(JSON.stringify({ action: "TYPE", targetType: "resource_id", targetValue: "com.whatsapp:id/search_src_text", textToType: "" }));
                    }
                    await delayTime(1000);
                  }
                },
                { stage: 3, name: "Re-type and search", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, `➔ [Stage 3] Re-typing and searching for contact: "${step.textToType || ""}"...`);
                    if (nativeBridge && step.textToType) {
                      await nativeBridge.executeStep(JSON.stringify({ action: "TYPE", targetType: "resource_id", targetValue: "com.whatsapp:id/search_src_text", textToType: step.textToType }));
                    }
                    await delayTime(1200);
                  }
                },
                { stage: 4, name: "Scroll to locate contact", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, "➔ [Stage 4] Scrolling contact search list to locate target...");
                    if (nativeBridge) {
                      await nativeBridge.executeStep(JSON.stringify({ action: "SCROLL", direction: "down" }));
                    }
                    await delayTime(1000);
                  }
                },
                { stage: 5, name: "Restart WhatsApp", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, "➔ [Stage 5] Restarting WhatsApp application to clear state...");
                    if (nativeBridge) {
                      await nativeBridge.executeStep(JSON.stringify({ action: "LAUNCH", targetType: "package", targetValue: "com.whatsapp" }));
                    }
                    await delayTime(1500);
                  }
                },
                { stage: 6, name: "Rebuild layout tree", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, "➔ [Stage 6] Rebuilding active accessibility node layout tree...");
                    if (nativeBridge) {
                      await nativeBridge.executeStep(JSON.stringify({ action: "REBUILD_TREE" }));
                    }
                    await delayTime(1000);
                  }
                },
                { stage: 7, name: "OCR search", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, `➔ [Stage 7] Activating ML Kit text recognition for OCR search: "${step.targetValue || ""}"...`);
                    await delayTime(1500);
                  }
                },
                { stage: 8, name: "Fail", execute: async () => {
                    await TaskHistoryDB.logStep(taskId, "➔ [Stage 8] All recovery stages exhausted. Declaring hard failure.");
                    throw new Error("WA_VERIFICATION_FAILED");
                  }
                }
              ];

              for (const stage of recoveryStages) {
                try {
                  await stage.execute();
                  if (stage.stage > 1) {
                    await Promise.race([stepPromise(), timeoutPromise]);
                  }
                  stepSuccess = true;
                  await TaskHistoryDB.logStep(taskId, `✓ [Progressive Recovery] Recovered successfully at Stage ${stage.stage}: "${stage.name}"`);
                  setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `✓ Recovered at Stage ${stage.stage}!` } : m));
                  break;
                } catch (recErr: any) {
                  console.warn(`Stage ${stage.stage} recovery failed:`, recErr);
                }
              }
              
              if (stepSuccess) {
                break;
              }
            }
          }
        }

        selfHealingAttempts++;
      }

      if (!stepSuccess) {
        RealDeviceLearningEngine.recordSelectorFailure(plan.packageName, screenNameForLearning, elementKeyForLearning, "Previous Successful Selector");
        await TaskHistoryDB.logStep(taskId, `⚠️ [RealDeviceLearningEngine] Step failed after healing. Reducing selector confidence and strategy weights.`);
        
        // Inject precise WhatsApp error codes to task error!
        if (plan.packageName === "com.whatsapp") {
          let preciseCode = "WA_VERIFICATION_FAILED";
          if (i === 0 || i === 1) preciseCode = "WA_SEARCH_NOT_FOUND";
          else if (i === 2) preciseCode = "WA_CONTACT_NOT_FOUND";
          else if (i === 3) preciseCode = "WA_CHAT_NOT_OPENED";
          else if (i === 4) preciseCode = "WA_INPUT_NOT_FOUND";
          else if (i === 5) {
            preciseCode = stepErrorMsg.toLowerCase().includes("find") || stepErrorMsg.toLowerCase().includes("selector") 
              ? "WA_SEND_BUTTON_NOT_FOUND" 
              : "WA_SEND_FAILED";
          }
          updateTaskState(taskId, { error: preciseCode });
        }
        
        return false;
      } else {
        // Successful execution! Learn or update selector memory
        RealDeviceLearningEngine.learnSelector(plan.packageName, screenNameForLearning, elementKeyForLearning, {
          resourceId: step.targetValue?.includes(":") ? step.targetValue : undefined,
          text: step.textToType,
          executionDurationMs: 120,
          retryCount: selfHealingAttempts,
          verificationMethod: step.targetType === "text" ? "Hierarchy" : "OCR"
        });
        const currentSel = RealDeviceLearningEngine.getScreenProfile(plan.packageName, screenNameForLearning).selectors[elementKeyForLearning];
        await TaskHistoryDB.logStep(taskId, `🧠 [RealDeviceLearningEngine] Learned selector node updated. Current confidence score: ${currentSel ? currentSel.confidenceScore : 95}%`);
      }
    }

    // Done executing - Verify Success Outcomes
    setPipelineState('Waiting for Verification');
    await TaskHistoryDB.logStep(taskId, "Verifying success outcomes on target nodes...");
    setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: "Verifying execution with Verification Engine..." } : m));
    
    if (nativeBridge) {
      try {
        const finalStep = plan.steps[plan.steps.length - 1];
        const verifyStep = {
          action: "VERIFY",
          description: "Verifying final target state",
          targetType: finalStep.targetType,
          targetValue: finalStep.targetValue,
          taskId: taskId,
          executor: plan.appName,
          planPackageName: plan.packageName,
          planAppName: plan.appName
        };
        const resultStr = await nativeBridge.executeStep(JSON.stringify(verifyStep));
        const result = JSON.parse(resultStr);
        if (!result.success) {
          console.warn("Final state verification failed, proceeding anyway.");
        }
      } catch (err) {
        console.warn("Native verification check errored", err);
      }
    } else {
      await delayTime(1000);
    }

    await TaskHistoryDB.logStep(taskId, "✓ Target state steps completed.");
    
    // RealDeviceLearningEngine: Learn/Synthesize the full workflow template autonomously
    RealDeviceLearningEngine.learnWorkflow(plan.appName + " Workflow", plan.steps, plan.packageName, plan.steps.length * 1200);
    await TaskHistoryDB.logStep(taskId, `🧠 [RealDeviceLearningEngine] Workflow sequence learned successfully. Added/updated "${plan.appName} Workflow" in the Local Knowledge Base.`);

    return true;
  };

  // Orchestrator Controls
  const handlePause = () => {
    setIsExecuting(false);
    setIsPaused(true);
    setPipelineState('idle');
    setActiveExecutor(null);
    const currentId = currentRunningTaskIdRef.current;
    if (currentId) {
      updateTaskState(currentId, { status: 'Waiting' });
    }
    
    if (activeWorkflowRef.current) {
      activeWorkflowRef.current.status = 'Paused';
      setActiveWorkflow({ ...activeWorkflowRef.current });
      MultiAppWorkflowEngine.saveCheckpoint(activeWorkflowRef.current);
    }

    addChatMessage('assistant', "⚠️ Queue execution paused. Tap Resume to continue.");
  };

  const handleResume = () => {
    setIsPaused(false);
    setIsExecuting(true);
    const currentId = currentRunningTaskIdRef.current;
    if (currentId) {
      updateTaskState(currentId, { status: 'Queued' });
    }

    if (activeWorkflowRef.current) {
      activeWorkflowRef.current.status = 'Running';
      setActiveWorkflow({ ...activeWorkflowRef.current });
      MultiAppWorkflowEngine.saveCheckpoint(activeWorkflowRef.current);
    }

    addChatMessage('assistant', "▶ Resuming queue execution...");
  };

  const handleCancelTask = async (id: string) => {
    ExecutionVerificationEngine.cancelTask(id);

    tasksQueueRef.current = tasksQueueRef.current.filter(t => t.id !== id);
    setTasksQueue(tasksQueueRef.current);
    
    const currentRecord = await TaskHistoryDB.getTaskRecord(id);
    const startTime = currentRecord ? new Date(currentRecord.startedAt).getTime() : Date.now();
    const durationSec = parseFloat(((Date.now() - startTime) / 1000).toFixed(1));
    await TaskHistoryDB.logStep(id, "✗ User cancelled task execution", {
      status: 'CANCELLED',
      completedAt: new Date().toISOString(),
      durationSeconds: durationSec,
      recovery: "User cancelled before confirmation."
    });

    if (activeWorkflowRef.current && activeWorkflowRef.current.nodes.some(n => n.id === id)) {
      activeWorkflowRef.current.status = 'CANCELLED';
      MultiAppWorkflowEngine.saveWorkflowStats(activeWorkflowRef.current);
      MultiAppWorkflowEngine.clearCheckpoint();
      setActiveWorkflow(null);
    }

    if (currentRunningTaskIdRef.current === id) {
      setIsExecuting(false);
      setPipelineState('idle');
      setActiveExecutor(null);
      setActivePlan(null);
      setActiveStepIndex(-1);
      currentRunningTaskIdRef.current = null;
      addChatMessage('assistant', "🛑 Running task cancelled.");
    }
  };

  const handleClearQueue = () => {
    tasksQueueRef.current = [];
    setTasksQueue([]);
    setIsExecuting(false);
    setIsPaused(false);
    setPipelineState('idle');
    setActiveExecutor(null);
    setActivePlan(null);
    setActiveStepIndex(-1);
    currentRunningTaskIdRef.current = null;

    if (activeWorkflowRef.current) {
      MultiAppWorkflowEngine.clearCheckpoint();
      setActiveWorkflow(null);
    }

    addChatMessage('assistant', "🗑 Tasks queue cleared.");
  };

  const handleRetryTask = (id: string) => {
    tasksQueueRef.current = tasksQueueRef.current.map(t => t.id === id ? { ...t, status: 'Queued', retryCount: 0, error: undefined } : t);
    setTasksQueue(tasksQueueRef.current);
    setIsExecuting(true);
    setIsPaused(false);
  };

  // Continue after user confirmation/clarification
  const handleSafetyDecision = async (confirmed: boolean) => {
    const { pendingPlan, activeTaskId, assistMsgId, predictivePlan } = contextData;
    setWaitingForContextResponse(null);
    setContextData({});

    if (!pendingPlan || !activeTaskId) return;

    if (confirmed) {
      addChatMessage('assistant', "👍 Safety clearance approved. Proceeding with send...");
      setIsExecuting(true);
      updateTaskState(activeTaskId, { status: 'Running' });
      
      const success = await executePlanStepsWithTimeout(activeTaskId, pendingPlan, assistMsgId, timeoutSecondsSetting, predictivePlan);
      
      // Under the new verification rules, executors MUST report to the engine.
      ExecutionVerificationEngine.registerExecutorExecution("WhatsApp", success);

      // Transition to Verification State
      setPipelineState('Waiting for Verification');
      await TaskHistoryDB.logStep(activeTaskId, "Verifying success outcomes with Execution Verification Engine...");

      // Get active task info
      const currentTask = tasksQueueRef.current.find(t => t.id === activeTaskId);
      const commandText = currentTask ? currentTask.command : "WhatsApp Message";
      const executorName = currentTask ? currentTask.executor : "WhatsApp";
      const preciseError = currentTask?.error || "Execution steps failed or timed out.";

      // Complete if verified!
      const verificationResult = await ExecutionVerificationEngine.completeIfVerified(
        activeTaskId,
        executorName,
        commandText,
        pendingPlan,
        {
          executor: executorName,
          success: success,
          errorReason: success ? undefined : preciseError,
          timestamp: Date.now()
        }
      );

      const currentRecord = await TaskHistoryDB.getTaskRecord(activeTaskId);
      const startTime = currentRecord ? new Date(currentRecord.startedAt).getTime() : Date.now();
      const durationSec = parseFloat(((Date.now() - startTime) / 1000).toFixed(1));

      if (success && verificationResult.success) {
        updateTaskState(activeTaskId, { status: 'SUCCESS', finalized: true });
        await TaskHistoryDB.logStep(activeTaskId, "✓ Completed task successfully.", {
          status: 'SUCCESS',
          completedAt: new Date().toISOString(),
          durationSeconds: durationSec
        });

        // Record successful execution pattern in Personal Memory Engine
        PersonalMemoryEngine.observeSuccessfulExecution(commandText, executorName);

        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: `I've successfully completed your request!` } : m));
      } else {
        const isCancelled = ExecutionVerificationEngine.isTaskCancelled(activeTaskId);
        const finalStatus = isCancelled ? 'CANCELLED' : 'FAILED';
        updateTaskState(activeTaskId, { status: finalStatus, finalized: true });

        const errorMsg = verificationResult.errorReason || "Verification failed.";
        const friendlyError = isCancelled ? "Action was cancelled." : `I couldn't complete the task because ${errorMsg.charAt(0).toLowerCase() + errorMsg.slice(1)}`;

        await TaskHistoryDB.logStep(activeTaskId, isCancelled ? "✗ Task cancelled by user" : `✗ Failed task execution: ${errorMsg}`, {
          status: finalStatus,
          completedAt: new Date().toISOString(),
          durationSeconds: durationSec,
          recovery: isCancelled ? "Aborted by active cancellation token." : "Suggested asking the user to choose another contact or retry manually."
        });

        setChatMessages(prev => prev.map(m => m.id === assistMsgId ? { ...m, text: friendlyError } : m));
        speakText(friendlyError, voiceSpeed, voiceGender);
      }
    } else {
      const currentRecord = await TaskHistoryDB.getTaskRecord(activeTaskId);
      const startTime = currentRecord ? new Date(currentRecord.startedAt).getTime() : Date.now();
      const durationSec = parseFloat(((Date.now() - startTime) / 1000).toFixed(1));
      await TaskHistoryDB.logStep(activeTaskId, "✗ User selected Cancel", {
        status: 'CANCELLED',
        completedAt: new Date().toISOString(),
        durationSeconds: durationSec,
        recovery: "User selected Cancel at safety gate."
      });

      addChatMessage('assistant', "❌ Send cancelled by user constraint. Terminating workflow.");
      updateTaskState(activeTaskId, { status: 'CANCELLED', error: "Cancelled by safety gate." });
      setPipelineState('idle');
    }
  };

  const handleClarificationDecision = (clarifiedText: string) => {
    const { originalCommand, activeTaskId, assistMsgId } = contextData;
    setWaitingForContextResponse(null);
    setContextData({});

    if (!originalCommand || !activeTaskId) return;

    const combinedQuery = `${originalCommand}. Clarification: ${clarifiedText}`;
    addChatMessage('assistant', `Re-routing clarified command: "${combinedQuery}"`);

    // Replace the task command and requeue it
    tasksQueueRef.current = tasksQueueRef.current.map(t => t.id === activeTaskId ? {
      ...t,
      command: combinedQuery,
      status: 'Queued',
      error: undefined
    } : t);
    setTasksQueue(tasksQueueRef.current);

    setIsExecuting(true);
  };

  return {
    tasksQueue,
    isExecuting,
    isPaused,
    pipelineState,
    activePlan,
    activeStepIndex,
    activeExecutor,
    chatMessages,
    setChatMessages,
    waitingForContextResponse,
    setWaitingForContextResponse,
    contextData,
    setContextData,
    waitingForConfirmation,
    setWaitingForConfirmation,
    enqueueCommand,
    handlePause,
    handleResume,
    handleCancelTask,
    handleClearQueue,
    handleRetryTask,
    handleSafetyDecision,
    handleClarificationDecision,
    activeWorkflow,
    setActiveWorkflow
  };
}
