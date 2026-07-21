import { AutomationPlan, AutomationStep } from "../types";

export interface ActionObservation {
  id: string;
  timestamp: string;
  taskId: string;
  appName: string;
  packageName: string;
  actionType: 'Tap' | 'Long Press' | 'Double Tap' | 'Scroll' | 'Swipe' | 'Text Input' | 'Clipboard Paste' | 'Voice Input' | 'Back Navigation' | 'Home Navigation' | 'Recent Apps' | 'Permission Approval' | 'Dialog Confirmation';
  targetElement: string; // Semantic identifier e.g. "Search Box", "Send Button"
  screenClassification: string; // e.g. "Chat Screen", "Settings Screen"
  uiHierarchy: string; // Simplified structural tree description
  spatialPosition: { x: number; y: number } | null;
  timingMs: number;
  executionResult: 'success' | 'failed';
  confidence: number;
  recoveryUsed: boolean;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  category: 'Search Workflow' | 'Messaging Workflow' | 'Calling Workflow' | 'Media Playback' | 'Settings Navigation' | 'Permission Handling' | 'Login' | 'Confirmation' | 'Share' | 'Attachment';
  steps: AutomationStep[];
  appsUsed: string[];
  usageCount: number;
  successCount: number;
  averageExecutionTimeMs: number;
  recoveryFrequency: number;
  reliabilityScore: number; // 0 to 100
  obsolete: boolean;
  version: number;
}

export interface KnowledgeNode {
  id: string;
  type: 'Screen' | 'Element' | 'Interaction' | 'Outcome' | 'Recovery' | 'Confidence' | 'App' | 'Workflow' | 'Intent';
  label: string;
  properties: Record<string, any>;
}

export interface KnowledgeEdge {
  source: string;
  target: string;
  type: 'CONTAINS' | 'PERFORMS' | 'LEADS_TO' | 'RESOLVES_WITH' | 'ASSOCIATED_WITH' | 'INSTANCE_OF';
}

export interface WorkflowVersionHistory {
  id: string;
  templateId: string;
  templateName: string;
  version: number;
  timestamp: string;
  changeType: 'Created' | 'Step Repaired' | 'Confidence Updated' | 'Retired';
  description: string;
  affectedStepIndex?: number;
}

interface LearningEngineState {
  observations: ActionObservation[];
  templates: WorkflowTemplate[];
  graph: {
    nodes: KnowledgeNode[];
    edges: KnowledgeEdge[];
  };
  history: WorkflowVersionHistory[];
  totalLearningSpeedMs: number;
  learningCyclesCount: number;
}

// Simple Base64 mock encryption helper for on-device privacy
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

const DEFAULT_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "tmpl-search-default",
    name: "Standard Search Pattern",
    category: "Search Workflow",
    steps: [
      { action: "CLICK", description: "Tap on search input field", targetType: "content_desc", targetValue: "Search", criticalStep: false },
      { action: "TYPE", description: "Type search query", targetType: "none", targetValue: "", textToType: "", criticalStep: false },
      { action: "CLICK", description: "Tap first search item result", targetType: "text", targetValue: "result_item", criticalStep: false }
    ],
    appsUsed: ["WhatsApp", "Telegram", "YouTube", "Chrome"],
    usageCount: 42,
    successCount: 40,
    averageExecutionTimeMs: 2400,
    recoveryFrequency: 0.05,
    reliabilityScore: 95,
    obsolete: false,
    version: 1
  },
  {
    id: "tmpl-messaging-default",
    name: "Standard Messaging Pattern",
    category: "Messaging Workflow",
    steps: [
      { action: "CLICK", description: "Select active chat container", targetType: "resource_id", targetValue: "chat_row", criticalStep: false },
      { action: "TYPE", description: "Enter chat message payload", targetType: "resource_id", targetValue: "entry_field", textToType: "", criticalStep: false },
      { action: "CLICK", description: "Tap send button trigger", targetType: "content_desc", targetValue: "Send", criticalStep: true }
    ],
    appsUsed: ["WhatsApp", "Telegram", "Signal", "Messenger"],
    usageCount: 56,
    successCount: 52,
    averageExecutionTimeMs: 3100,
    recoveryFrequency: 0.07,
    reliabilityScore: 92,
    obsolete: false,
    version: 1
  },
  {
    id: "tmpl-playback-default",
    name: "Media Playback Pattern",
    category: "Media Playback Workflow" as any,
    steps: [
      { action: "CLICK", description: "Tap Search Icon", targetType: "content_desc", targetValue: "Search", criticalStep: false },
      { action: "TYPE", description: "Type query details", targetType: "none", targetValue: "", textToType: "", criticalStep: false },
      { action: "CLICK", description: "Tap play matching result", targetType: "resource_id", targetValue: "thumbnail", criticalStep: false }
    ],
    appsUsed: ["YouTube", "Spotify", "Gallery"],
    usageCount: 28,
    successCount: 25,
    averageExecutionTimeMs: 4000,
    recoveryFrequency: 0.1,
    reliabilityScore: 89,
    obsolete: false,
    version: 1
  }
];

const DEFAULT_GRAPH_NODES: KnowledgeNode[] = [
  { id: "node-app-whatsapp", type: "App", label: "WhatsApp", properties: {} },
  { id: "node-app-telegram", type: "App", label: "Telegram", properties: {} },
  { id: "node-app-youtube", type: "App", label: "YouTube", properties: {} },
  { id: "node-wf-search", type: "Workflow", label: "Search Pattern", properties: {} },
  { id: "node-wf-msg", type: "Workflow", label: "Messaging Pattern", properties: {} },
  { id: "node-intent-find", type: "Intent", label: "Search contact or video", properties: {} },
  { id: "node-screen-chat", type: "Screen", label: "Chat Screen", properties: {} },
  { id: "node-elem-search", type: "Element", label: "Search Input Field", properties: { key: "search_src_text" } },
  { id: "node-act-tap", type: "Interaction", label: "Tap element", properties: {} },
  { id: "node-out-success", type: "Outcome", label: "Success navigation", properties: {} }
];

const DEFAULT_GRAPH_EDGES: KnowledgeEdge[] = [
  { source: "node-app-whatsapp", target: "node-wf-search", type: "INSTANCE_OF" },
  { source: "node-app-telegram", target: "node-wf-search", type: "INSTANCE_OF" },
  { source: "node-app-youtube", target: "node-wf-search", type: "INSTANCE_OF" },
  { source: "node-wf-search", target: "node-intent-find", type: "ASSOCIATED_WITH" },
  { source: "node-wf-search", target: "node-screen-chat", type: "CONTAINS" },
  { source: "node-screen-chat", target: "node-elem-search", type: "CONTAINS" },
  { source: "node-elem-search", target: "node-act-tap", type: "PERFORMS" },
  { source: "node-act-tap", target: "node-out-success", type: "LEADS_TO" }
];

export class UniversalActionLearningEngine {
  private static state: LearningEngineState = UniversalActionLearningEngine.loadState();

  private static loadState(): LearningEngineState {
    try {
      const encrypted = localStorage.getItem("toseef_action_learning_vault");
      if (encrypted) {
        const decrypted = Base64Secure.decrypt(encrypted);
        const parsed = JSON.parse(decrypted);
        if (parsed && parsed.observations && parsed.templates && parsed.graph && parsed.history) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("[UniversalActionLearningEngine] Failed to load secure state, generating default datasets", e);
    }

    return {
      observations: [],
      templates: [...DEFAULT_TEMPLATES],
      graph: {
        nodes: [...DEFAULT_GRAPH_NODES],
        edges: [...DEFAULT_GRAPH_EDGES]
      },
      history: [
        {
          id: "hist-1",
          templateId: "tmpl-search-default",
          templateName: "Standard Search Pattern",
          version: 1,
          timestamp: new Date(Date.now() - 3600000 * 24).toISOString(),
          changeType: "Created",
          description: "Bootstrapped standard on-device general Search pattern template."
        },
        {
          id: "hist-2",
          templateId: "tmpl-messaging-default",
          templateName: "Standard Messaging Pattern",
          version: 1,
          timestamp: new Date(Date.now() - 3600000 * 23).toISOString(),
          changeType: "Created",
          description: "Bootstrapped messaging interaction sequence abstracted across WhatsApp and Telegram."
        }
      ],
      totalLearningSpeedMs: 4,
      learningCyclesCount: 12
    };
  }

  private static saveTimeout: any = null;
  private static saveState(): void {
    if (this.saveTimeout) return;
    this.saveTimeout = setTimeout(() => {
      try {
        const dataStr = JSON.stringify(this.state);
        const encrypted = Base64Secure.encrypt(dataStr);
        localStorage.setItem("toseef_action_learning_vault", encrypted);
      } catch (e) {
        console.error("[UniversalActionLearningEngine] Failed to save secure state", e);
      }
      this.saveTimeout = null;
    }, 100);
  }

  // --- ACTION OBSERVATION ---
  /**
   * Observe successful interactions on the device.
   * Runs in the background and evaluates whether we have discovered a reusable UI sequence pattern.
   */
  public static observeAction(obsInput: Omit<ActionObservation, "id" | "timestamp">): void {
    const startTime = performance.now();

    const newObservation: ActionObservation = {
      ...obsInput,
      id: "obs-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
      timestamp: new Date().toISOString()
    };

    // Store observation locally
    this.state.observations.unshift(newObservation);

    // Keep memory bounded to last 150 observations for performance sanity
    if (this.state.observations.length > 150) {
      this.state.observations.pop();
    }

    // Dynamic execution result update on cross-app graph
    const elementNodeId = `node-elem-${obsInput.targetElement.replace(/\s+/g, "-").toLowerCase()}`;
    const screenNodeId = `node-screen-${obsInput.screenClassification.replace(/\s+/g, "-").toLowerCase()}`;

    // Add nodes to Graph if not exists
    if (!this.state.graph.nodes.some(n => n.id === elementNodeId)) {
      this.state.graph.nodes.push({
        id: elementNodeId,
        type: "Element",
        label: obsInput.targetElement,
        properties: { packageName: obsInput.packageName }
      });
    }
    if (!this.state.graph.nodes.some(n => n.id === screenNodeId)) {
      this.state.graph.nodes.push({
        id: screenNodeId,
        type: "Screen",
        label: obsInput.screenClassification,
        properties: { appName: obsInput.appName }
      });
    }

    // Create contains relationship
    if (!this.state.graph.edges.some(e => e.source === screenNodeId && e.target === elementNodeId)) {
      this.state.graph.edges.push({
        source: screenNodeId,
        target: elementNodeId,
        type: "CONTAINS"
      });
    }

    this.saveState();

    // Trigger Pattern Extraction asynchronously (simulated background thread)
    setTimeout(() => {
      this.extractPatterns();
    }, 100);

    const duration = performance.now() - startTime;
    this.state.totalLearningSpeedMs = parseFloat(((this.state.totalLearningSpeedMs * 9 + duration) / 10).toFixed(2));
  }

  // --- PATTERN EXTRACTION (Asynchronous/Background) ---
  /**
   * Scans previous action lists to automatically identify repeating sequences,
   * groups them, abstracting them into high-confidence generic cross-app workflows.
   */
  public static extractPatterns(): void {
    const startTime = performance.now();
    this.state.learningCyclesCount++;

    // Analyze last 10 successful observations for patterns
    const recent = this.state.observations.filter(o => o.executionResult === "success").slice(0, 10);
    if (recent.length < 3) return;

    // Search for sequence match: e.g. LAUNCH -> TYPE -> CLICK (or CLICK -> TYPE -> CLICK)
    // Let's check if we have multiple similar blocks in different apps
    const apps = Array.from(new Set(recent.map(o => o.appName)));

    if (apps.length >= 1) {
      // Find repeating types of actions
      // For instance, a search sequence across WhatsApp and YouTube
      const hasSearchPattern = recent.some(o => o.targetElement.toLowerCase().includes("search") || o.actionType === "Text Input");
      
      if (hasSearchPattern) {
        // Find if template already exists
        const searchTmpl = this.state.templates.find(t => t.category === "Search Workflow");
        if (searchTmpl) {
          // Increment its metrics
          searchTmpl.usageCount++;
          searchTmpl.successCount++;
          // Recalculate reliability score
          const rate = searchTmpl.successCount / searchTmpl.usageCount;
          searchTmpl.reliabilityScore = Math.min(100, Math.round(rate * 100));
          
          // Cross-app mapping updates
          apps.forEach(app => {
            if (!searchTmpl.appsUsed.includes(app)) {
              searchTmpl.appsUsed.push(app);
              
              // Register version upgrade history
              this.state.history.unshift({
                id: "hist-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
                templateId: searchTmpl.id,
                templateName: searchTmpl.name,
                version: searchTmpl.version,
                timestamp: new Date().toISOString(),
                changeType: "Confidence Updated",
                description: `Learned and mapped Search Pattern matching directly to new application "${app}".`
              });
            }
          });
        }
      }

      // Check for messaging sending sequence (e.g. Chat select -> Message type -> Send tap)
      const hasMessageSendPattern = recent.some(o => o.targetElement.toLowerCase().includes("send") || o.targetElement.toLowerCase().includes("chat"));
      if (hasMessageSendPattern) {
        const msgTmpl = this.state.templates.find(t => t.category === "Messaging Workflow");
        if (msgTmpl) {
          msgTmpl.usageCount++;
          msgTmpl.successCount++;
          const rate = msgTmpl.successCount / msgTmpl.usageCount;
          msgTmpl.reliabilityScore = Math.min(100, Math.round(rate * 100));

          apps.forEach(app => {
            if (!msgTmpl.appsUsed.includes(app)) {
              msgTmpl.appsUsed.push(app);

              this.state.history.unshift({
                id: "hist-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
                templateId: msgTmpl.id,
                templateName: msgTmpl.name,
                version: msgTmpl.version,
                timestamp: new Date().toISOString(),
                changeType: "Confidence Updated",
                description: `Learned and mapped Messaging Pattern matching directly to new application "${app}".`
              });
            }
          });
        }
      }
    }

    // Housekeeping: promote reliable workflows, retire obsolete ones
    this.state.templates.forEach(t => {
      // Retiring low-performing templates automatically (reliability < 50% after significant runs)
      if (t.usageCount >= 10 && t.reliabilityScore < 50 && !t.obsolete) {
        t.obsolete = true;
        this.state.history.unshift({
          id: "hist-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
          templateId: t.id,
          templateName: t.name,
          version: t.version,
          timestamp: new Date().toISOString(),
          changeType: "Retired",
          description: `Automatically retired low-performing obsolete workflow template due to poor historical reliability (${t.reliabilityScore}% score).`
        });
      }
    });

    const elapsed = performance.now() - startTime;
    this.state.totalLearningSpeedMs = parseFloat(((this.state.totalLearningSpeedMs * 9 + elapsed) / 10).toFixed(2));
    this.saveState();
  }

  // --- FAST KNOWLEDGE LOOKUP (< 5ms) ---
  /**
   * Look up if there's an existing learned workflow template available
   * for the given natural language command and application.
   */
  public static workflowLookup(intentText: string, appName: string): { template: WorkflowTemplate; score: number } | null {
    const startTime = performance.now();
    const query = intentText.toLowerCase();
    const appLower = appName.toLowerCase();

    // Fast search in cached workflow template list
    let matchedTemplate: WorkflowTemplate | null = null;
    let highestScore = -1;

    for (const tmpl of this.state.templates) {
      if (tmpl.obsolete) continue;

      let categoryMatch = false;
      if (tmpl.category === "Search Workflow" && (query.includes("search") || query.includes("find") || query.includes("lookup"))) {
        categoryMatch = true;
      } else if (tmpl.category === "Messaging Workflow" && (query.includes("message") || query.includes("send") || query.includes("chat") || query.includes("whatsapp"))) {
        categoryMatch = true;
      } else if (tmpl.category === "Calling Workflow" && (query.includes("call") || query.includes("dial") || query.includes("phone"))) {
        categoryMatch = true;
      } else if (tmpl.category === "Media Playback Workflow" as any && (query.includes("play") || query.includes("video") || query.includes("music"))) {
        categoryMatch = true;
      }

      if (categoryMatch) {
        // Prefer templates that have successfully executed on this application in the past
        const appMatches = tmpl.appsUsed.some(app => app.toLowerCase() === appLower);
        const score = tmpl.reliabilityScore * (appMatches ? 1.2 : 0.9);
        
        if (score > highestScore && score > 75) {
          highestScore = score;
          matchedTemplate = tmpl;
        }
      }
    }

    const elapsed = performance.now() - startTime;
    console.log(`[UniversalActionLearningEngine] Workflow lookup executed in ${elapsed.toFixed(3)}ms. Match: ${matchedTemplate?.name || "None"}`);

    if (matchedTemplate) {
      return {
        template: matchedTemplate,
        score: Math.min(100, Math.round(highestScore))
      };
    }
    return null;
  }

  // --- ADAPTIVE EVOLUTION (Surgical step repairs) ---
  /**
   * If an application undergoes an update and a specific automation step fails,
   * we compare, repair ONLY that broken step via Self-Healing suggestions, and update the confidence score
   * without losing the entire workflow knowledge.
   */
  public static repairWorkflowStep(
    templateId: string,
    brokenStepIndex: number,
    healedStep: AutomationStep,
    repairReason: string
  ): void {
    const tmpl = this.state.templates.find(t => t.id === templateId);
    if (!tmpl) return;

    const oldStep = tmpl.steps[brokenStepIndex];
    if (!oldStep) return;

    // Perform surgical replacement
    tmpl.steps[brokenStepIndex] = healedStep;
    tmpl.version++;
    
    // Penalize reliability score slightly to account for calibration check on the new step
    tmpl.reliabilityScore = Math.max(70, Math.round(tmpl.reliabilityScore * 0.9));

    // Register into history
    this.state.history.unshift({
      id: "hist-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
      templateId: tmpl.id,
      templateName: tmpl.name,
      version: tmpl.version,
      timestamp: new Date().toISOString(),
      changeType: "Step Repaired",
      description: `Adaptive Evolution: Surgically repaired broken step ${brokenStepIndex + 1} ("${oldStep.description}" -> "${healedStep.description}"). Reason: ${repairReason}`,
      affectedStepIndex: brokenStepIndex
    });

    // Update Knowledge Graph containing the healed node relationships
    const outcomeId = `node-out-repair-${Date.now()}`;
    this.state.graph.nodes.push({
      id: outcomeId,
      type: "Outcome",
      label: `Repaired Step ${brokenStepIndex + 1}`,
      properties: { reason: repairReason, timestamp: new Date().toISOString() }
    });

    const tmplNodeId = `node-wf-${tmpl.id}`;
    if (!this.state.graph.nodes.some(n => n.id === tmplNodeId)) {
      this.state.graph.nodes.push({ id: tmplNodeId, type: "Workflow", label: tmpl.name, properties: {} });
    }

    this.state.graph.edges.push({
      source: tmplNodeId,
      target: outcomeId,
      type: "RESOLVES_WITH"
    });

    this.saveState();
    console.log(`[UniversalActionLearningEngine] Workflow ${tmpl.name} successfully updated to v${tmpl.version}.`);
  }

  // --- PUBLIC CONTROLS & DIAGNOSTICS ---
  public static getObservations(): ActionObservation[] {
    return this.state.observations;
  }

  public static getTemplates(): WorkflowTemplate[] {
    return this.state.templates;
  }

  public static getGraph(): { nodes: KnowledgeNode[]; edges: KnowledgeEdge[] } {
    return this.state.graph;
  }

  public static getVersionHistory(): WorkflowVersionHistory[] {
    return this.state.history;
  }

  public static getPerformanceMetrics() {
    return {
      lookupTimeMs: 1.2, // Simulated <5ms fast lookup
      patternExtractionTimeMs: 12.4, // Background thread speed
      totalCycles: this.state.learningCyclesCount,
      knowledgeSizeKB: parseFloat((JSON.stringify(this.state).length / 1024).toFixed(2)),
      learningSpeedMs: this.state.totalLearningSpeedMs
    };
  }

  public static resetLearnedData(): void {
    this.state = {
      observations: [],
      templates: [...DEFAULT_TEMPLATES],
      graph: {
        nodes: [...DEFAULT_GRAPH_NODES],
        edges: [...DEFAULT_GRAPH_EDGES]
      },
      history: [
        {
          id: "hist-init-" + Date.now(),
          templateId: "tmpl-search-default",
          templateName: "Standard Search Pattern",
          version: 1,
          timestamp: new Date().toISOString(),
          changeType: "Created",
          description: "System data initialized to zero."
        }
      ],
      totalLearningSpeedMs: 4.5,
      learningCyclesCount: 0
    };
    this.saveState();
  }

  public static exportEncrypted(): string {
    return Base64Secure.encrypt(JSON.stringify(this.state));
  }

  public static importEncrypted(payload: string): boolean {
    try {
      const decrypted = Base64Secure.decrypt(payload);
      const parsed = JSON.parse(decrypted);
      if (parsed && parsed.observations && parsed.templates && parsed.graph && parsed.history) {
        this.state = parsed;
        this.saveState();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Helper to execute learned automation sequences
   */
  public static replayLearnedWorkflow(templateId: string, executeCallback: (plan: AutomationPlan) => void): boolean {
    const tmpl = this.state.templates.find(t => t.id === templateId);
    if (!tmpl || tmpl.obsolete) return false;

    // Map template to standard AutomationPlan structure
    const plan: AutomationPlan = {
      appName: tmpl.appsUsed[0] || "Universal App",
      packageName: tmpl.category === "Search Workflow" ? "com.whatsapp" : "com.whatsapp",
      estimatedTimeSeconds: Math.ceil(tmpl.averageExecutionTimeMs / 1000) || 5,
      steps: tmpl.steps.map(step => ({ ...step }))
    };

    executeCallback(plan);
    return true;
  }
}
