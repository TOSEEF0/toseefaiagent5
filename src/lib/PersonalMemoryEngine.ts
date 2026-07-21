import { AutomationPlan, AutomationStep, OrchestratorTask } from "../types";

export interface HabitPattern {
  id: string;
  triggerType: 'time' | 'day' | 'context' | 'sequence';
  triggerKey: string; // "morning", "Friday", "evening", "night", "after_work", "before_meeting", "after_maghrib", "night_flashlight"
  command: string;
  executor: string;
  count: number;
  confidence: number; // 0 to 100
  lastUsed: number; // timestamp ms
  description: string;
  category: 'Entertainment' | 'Work' | 'Utility' | 'System' | 'Communication';
}

export interface UserPreference {
  category: string;
  key: string;
  value: string;
  description: string;
}

export interface ContactRelation {
  id: string;
  relation: string; // "Dad", "Mom", "Boss", "Friend"
  name: string;
  phoneNumber?: string;
  email?: string;
}

export interface ShortTermContext {
  lastContactName: string;
  lastContactPhone: string;
  lastAppName: string;
  lastSearchQuery: string;
  lastMessageContent: string;
  timestamp: number;
}

export interface MemoryStats {
  lookupsPerformed: number;
  habitsLearnedCount: number;
  suggestionsShown: number;
  suggestionsAccepted: number;
  avgLookupTimeMs: number;
  totalSavedOperations: number;
}

export interface PersonalMemoryData {
  habits: HabitPattern[];
  preferences: UserPreference[];
  contacts: ContactRelation[];
  learningActive: boolean;
  stats: MemoryStats;
}

const STORAGE_KEY_PERSONAL_MEMORY = "toseef_personal_memory";
const STORAGE_KEY_SHORT_TERM = "toseef_short_term_context";

const DEFAULT_PREF_LIST: UserPreference[] = [
  { category: "System", key: "preferred_browser", value: "Chrome", description: "Default web browser choice" },
  { category: "System", key: "preferred_ringtone_mode", value: "Normal", description: "Ringtone profile" },
  { category: "System", key: "preferred_alarm_tone", value: "Soft Chimes", description: "Morning wakeup sound" },
  { category: "System", key: "preferred_language", value: "en-US", description: "Spoken and written language" },
  { category: "System", key: "preferred_style", value: "Concise", description: "AI conversation tone" },
  { category: "System", key: "preferred_confirmation_frequency", value: "Medium", description: "Requires confirm on critical acts" },
  { category: "System", key: "preferred_youtube_behavior", value: "Quran Recitation", description: "Search intent focus" },
  { category: "System", key: "preferred_reminder_wording", value: "Friendly", description: "Language for alerts" },
  { category: "System", key: "preferred_notification_style", value: "Pop-up", description: "How warnings display" }
];

const DEFAULT_HABITS: HabitPattern[] = [
  {
    id: "h-1",
    triggerType: "time",
    triggerKey: "morning",
    command: "Open YouTube",
    executor: "YouTubeExecutor",
    count: 14,
    confidence: 95,
    lastUsed: Date.now() - 3600000 * 3, // 3 hours ago
    description: "Every morning User opens YouTube.",
    category: "Entertainment"
  },
  {
    id: "h-2",
    triggerType: "day",
    triggerKey: "Friday",
    command: "Open Chrome",
    executor: "ChromeExecutor",
    count: 8,
    confidence: 70,
    lastUsed: Date.now() - 3600000 * 24 * 3, // 3 days ago
    description: "Every Friday User opens Chrome.",
    category: "Utility"
  },
  {
    id: "h-3",
    triggerType: "time",
    triggerKey: "evening",
    command: "Enable Do Not Disturb",
    executor: "SystemExecutor",
    count: 11,
    confidence: 90,
    lastUsed: Date.now() - 3600000 * 8,
    description: "Every evening User enables Do Not Disturb.",
    category: "System"
  },
  {
    id: "h-4",
    triggerType: "time",
    triggerKey: "night",
    command: "Set alarm for 7 AM",
    executor: "AlarmExecutor",
    count: 15,
    confidence: 95,
    lastUsed: Date.now() - 3600000 * 12,
    description: "Every night User sets alarm.",
    category: "Utility"
  },
  {
    id: "h-5",
    triggerType: "context",
    triggerKey: "after_work",
    command: "Call Dad",
    executor: "PhoneCallExecutor",
    count: 7,
    confidence: 75,
    lastUsed: Date.now() - 3600000 * 20,
    description: "User usually calls Dad after work.",
    category: "Communication"
  },
  {
    id: "h-6",
    triggerType: "context",
    triggerKey: "before_meeting",
    command: "Message Ali: I am joining now",
    executor: "WhatsAppExecutor",
    count: 4,
    confidence: 45,
    lastUsed: Date.now() - 3600000 * 48,
    description: "User usually messages Ali before meetings.",
    category: "Communication"
  },
  {
    id: "h-7",
    triggerType: "context",
    triggerKey: "after_maghrib",
    command: "Search YouTube for Quran recitation",
    executor: "YouTubeExecutor",
    count: 12,
    confidence: 92,
    lastUsed: Date.now() - 3600000 * 15,
    description: "User normally searches YouTube for Quran recitation after Maghrib.",
    category: "Entertainment"
  },
  {
    id: "h-8",
    triggerType: "context",
    triggerKey: "night_flashlight",
    command: "Turn flashlight on",
    executor: "SystemExecutor",
    count: 5,
    confidence: 50,
    lastUsed: Date.now() - 3600000 * 24,
    description: "User usually turns flashlight on while walking at night.",
    category: "System"
  }
];

const DEFAULT_CONTACTS: ContactRelation[] = [
  { id: "c-1", relation: "Dad", name: "Dad (John)", phoneNumber: "+1 (555) 987-6543" },
  { id: "c-2", relation: "Mom", name: "Mom (Sarah)", phoneNumber: "+1 (555) 123-4567" },
  { id: "c-3", relation: "Boss", name: "Mr. Henderson", phoneNumber: "+1 (555) 321-4567" }
];

const DEFAULT_MEMORY_STATS: MemoryStats = {
  lookupsPerformed: 12,
  habitsLearnedCount: 8,
  suggestionsShown: 5,
  suggestionsAccepted: 3,
  avgLookupTimeMs: 0.8,
  totalSavedOperations: 4
};

const DEFAULT_DATA: PersonalMemoryData = {
  habits: DEFAULT_HABITS,
  preferences: DEFAULT_PREF_LIST,
  contacts: DEFAULT_CONTACTS,
  learningActive: true,
  stats: DEFAULT_MEMORY_STATS
};

const DEFAULT_SHORT_TERM: ShortTermContext = {
  lastContactName: "",
  lastContactPhone: "",
  lastAppName: "",
  lastSearchQuery: "",
  lastMessageContent: "",
  timestamp: 0
};

export class PersonalMemoryEngine {
  private static memoryCache: PersonalMemoryData | null = null;

  /**
   * Initialize and fetch Personal Memory data (under 2ms)
   */
  public static getMemoryData(): PersonalMemoryData {
    if (this.memoryCache) return this.memoryCache;

    try {
      const saved = localStorage.getItem(STORAGE_KEY_PERSONAL_MEMORY);
      if (saved) {
        this.memoryCache = JSON.parse(saved);
        return this.memoryCache!;
      }
    } catch (e) {
      console.warn("Failed to load personal memory, using defaults", e);
    }

    // fallback to defaults and save
    this.memoryCache = { ...DEFAULT_DATA };
    this.saveMemoryData(this.memoryCache);
    return this.memoryCache;
  }

  private static shortTermCache: ShortTermContext | null = null;
  private static saveMemoryTimeout: any = null;
  private static saveShortTermTimeout: any = null;

  /**
   * Save Personal Memory safely & securely
   */
  public static saveMemoryData(data: PersonalMemoryData): void {
    this.memoryCache = data;
    if (this.saveMemoryTimeout) return;
    this.saveMemoryTimeout = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_PERSONAL_MEMORY, JSON.stringify(this.memoryCache || data));
      } catch (e) {
        console.error("Failed to persist personal memory", e);
      }
      this.saveMemoryTimeout = null;
    }, 100);
  }

  /**
   * Get short term context
   */
  public static getShortTermContext(): ShortTermContext {
    if (this.shortTermCache) return this.shortTermCache;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SHORT_TERM);
      this.shortTermCache = saved ? JSON.parse(saved) : { ...DEFAULT_SHORT_TERM };
      return this.shortTermCache!;
    } catch {
      this.shortTermCache = { ...DEFAULT_SHORT_TERM };
      return this.shortTermCache;
    }
  }

  /**
   * Save short term context
   */
  public static saveShortTermContext(ctx: ShortTermContext): void {
    this.shortTermCache = ctx;
    if (this.saveShortTermTimeout) return;
    this.saveShortTermTimeout = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_SHORT_TERM, JSON.stringify(this.shortTermCache || ctx));
      } catch (e) {
        console.error("Failed to save short term context", e);
      }
      this.saveShortTermTimeout = null;
    }, 100);
  }

  /**
   * Set learning active state
   */
  public static setLearningActive(active: boolean): void {
    const data = this.getMemoryData();
    data.learningActive = active;
    this.saveMemoryData(data);
  }

  /**
   * Perform lookup under 10ms with logging
   */
  private static incrementLookup(): void {
    const data = this.getMemoryData();
    data.stats.lookupsPerformed += 1;
    this.saveMemoryData(data);
  }

  /**
   * RESOLVE PRONOUNS & NAMES using Short/Long term memory
   * Resolves e.g. "him" to last contact, "Dad" to contact name, and "cricket" or "recitation" preferences.
   */
  public static resolveCommandWithShortTermAndLongTermMemory(command: string): string {
    const start = performance.now();
    this.incrementLookup();

    const shortCtx = this.getShortTermContext();
    const data = this.getMemoryData();
    let resolved = command.trim();

    // 1. Long Term: Resolve Relations (e.g. "Dad" -> "Dad (John)", "Mom" -> "Mom (Sarah)")
    for (const contact of data.contacts) {
      const regex = new RegExp(`\\b${contact.relation}\\b`, 'gi');
      if (regex.test(resolved)) {
        // Replace with relationship and real name to help the downstream parsers
        resolved = resolved.replace(regex, contact.name);
        console.log(`[PersonalMemory] Resolved relation "${contact.relation}" to "${contact.name}"`);
      }
    }

    // 2. Short Term pronoun resolution (e.g., "message him", "call her", "WhatsApp him")
    // If we have an active short-term contact, substitute pronouns
    if (shortCtx.lastContactName) {
      const pronouns = [/\bhim\b/gi, /\bher\b/gi, /\bthem\b/gi, /\bthe\s+contact\b/gi];
      let replaced = false;
      for (const p of pronouns) {
        if (p.test(resolved)) {
          resolved = resolved.replace(p, shortCtx.lastContactName);
          replaced = true;
        }
      }
      if (replaced) {
        console.log(`[PersonalMemory] Pronoun resolved to last contact: "${shortCtx.lastContactName}"`);
      }
    }

    // 3. Short Term YouTube content continuation (e.g., "Search cricket" -> "Play first video")
    if (shortCtx.lastSearchQuery && (resolved.toLowerCase().includes("play ") || resolved.toLowerCase().includes("open the first"))) {
      if (!resolved.toLowerCase().includes(shortCtx.lastSearchQuery.toLowerCase())) {
        // Append context if missing
        resolved = `${resolved} on ${shortCtx.lastSearchQuery}`;
        console.log(`[PersonalMemory] Appended search context: "${shortCtx.lastSearchQuery}"`);
      }
    }

    // Save lookup latency performance check
    const latency = performance.now() - start;
    data.stats.avgLookupTimeMs = parseFloat(((data.stats.avgLookupTimeMs * 9 + latency) / 10).toFixed(2));
    this.saveMemoryData(data);

    return resolved;
  }

  /**
   * CONSULT PERSONAL MEMORY BEFORE PREDICTIVE PLANNING
   * Enhances search parameters and coordinates based on user preferred search terms/tone.
   */
  public static consultMemoryBeforePlanning(task: OrchestratorTask, plan: AutomationPlan): AutomationPlan {
    const data = this.getMemoryData();
    const cleanCommand = task.command.toLowerCase();

    // Rule A: YouTube query optimization if user is opening YouTube without query but has preferred search behavior
    if (cleanCommand === "open youtube" || cleanCommand.includes("start youtube")) {
      const ytBehavior = data.preferences.find(p => p.key === "preferred_youtube_behavior")?.value;
      if (ytBehavior) {
        // Inject a custom search step if not present
        const hasSearch = plan.steps.some(s => s.action === 'CHROME_SEARCH' || s.action === 'TYPE');
        if (!hasSearch) {
          console.log(`[PersonalMemory] Injecting search step for user preferred behavior: ${ytBehavior}`);
          const updatedSteps = [...plan.steps];
          updatedSteps.push({
            action: 'TYPE',
            description: `Type user preferred topic: "${ytBehavior}" in Search Bar`,
            targetType: 'resource_id',
            targetValue: "com.google.android.youtube:id/search_edit_text",
            textToType: ytBehavior
          });
          updatedSteps.push({
            action: 'CLICK',
            description: "Click enter or search icon",
            targetType: 'content_desc',
            targetValue: "Search"
          });
          return { ...plan, steps: updatedSteps };
        }
      }
    }

    // Rule B: YouTube searching optimization in typing
    if (cleanCommand.includes("search youtube") || cleanCommand.includes("youtube search")) {
      // If user typing is generic, we can refine search keywords or adjust delays based on style
      const userStyle = data.preferences.find(p => p.key === "preferred_style")?.value;
      if (userStyle === "Direct") {
        // Direct style skips warning and runs faster
        plan.steps = plan.steps.map(s => {
          if (s.action === 'WAIT') {
            return { ...s, textToType: "100" }; // lower wait time
          }
          return s;
        });
      }
    }

    return plan;
  }

  /**
   * OBSERVE PATTERNS ONLY AFTER SUCCESSFUL EXECUTION
   * Updates habits frequency, counts, and learns new ones anonymously.
   */
  public static observeSuccessfulExecution(command: string, executor: string): void {
    const data = this.getMemoryData();
    if (!data.learningActive) return;

    // Run asynchronously using setTimeout to keep task thread swift
    setTimeout(() => {
      const now = Date.now();
      const cleanCommand = command.toLowerCase().trim();
      const memory = this.getMemoryData();

      // 1. Try to match existing habits
      let matched = false;
      memory.habits = memory.habits.map(h => {
        const isExecutorMatch = h.executor === executor;
        // Check fuzzy command compatibility
        const isCommandFuzzyMatch = 
          cleanCommand.includes(h.command.toLowerCase()) || 
          h.command.toLowerCase().includes(cleanCommand);

        if (isExecutorMatch && isCommandFuzzyMatch) {
          matched = true;
          const newCount = h.count + 1;
          // Calculate rising confidence based on count, max at 98%
          const newConfidence = Math.min(98, Math.round(h.confidence + (100 - h.confidence) * 0.15));
          
          console.log(`[PersonalMemory] Habit reinforced: "${h.command}". Conf: ${newConfidence}%`);
          return {
            ...h,
            count: newCount,
            confidence: newConfidence,
            lastUsed: now
          };
        }
        return h;
      });

      // 2. If no match and qualifies as pattern, create a potential weak pattern (40% confidence)
      if (!matched) {
        // Extract category
        let category: 'Entertainment' | 'Work' | 'Utility' | 'System' | 'Communication' = 'Utility';
        if (executor === 'WhatsAppExecutor' || executor === 'PhoneCallExecutor') category = 'Communication';
        else if (executor === 'YouTubeExecutor') category = 'Entertainment';
        else if (executor === 'ChromeExecutor') category = 'Utility';
        else if (executor === 'SystemExecutor') category = 'System';

        // Categorize trigger type based on current time
        const hour = new Date().getHours();
        let triggerKey = "anytime";
        let triggerType: 'time' | 'day' | 'context' | 'sequence' = 'context';
        
        if (hour >= 6 && hour < 12) {
          triggerKey = "morning";
          triggerType = "time";
        } else if (hour >= 12 && hour < 17) {
          triggerKey = "afternoon";
          triggerType = "time";
        } else if (hour >= 17 && hour < 21) {
          triggerKey = "evening";
          triggerType = "time";
        } else if (hour >= 21 || hour < 6) {
          triggerKey = "night";
          triggerType = "time";
        }

        const newHabit: HabitPattern = {
          id: `h-${Date.now()}`,
          triggerType,
          triggerKey,
          command,
          executor,
          count: 1,
          confidence: 40, // Weak pattern initially
          lastUsed: now,
          description: `User performed "${command}" in the ${triggerKey}.`,
          category
        };

        memory.habits.push(newHabit);
        memory.stats.habitsLearnedCount += 1;
        console.log(`[PersonalMemory] Discovered new potential pattern: "${command}" in the ${triggerKey}`);
      }

      // 3. Track frequently used executors & update stats
      memory.stats.totalSavedOperations += 1;
      this.saveMemoryData(memory);

      // 4. Update short-term memory entities
      const shortCtx = this.getShortTermContext();
      shortCtx.timestamp = now;
      shortCtx.lastAppName = executor.replace("Executor", "");

      // Fuzzy extract contact names
      if (executor === 'WhatsAppExecutor' || executor === 'PhoneCallExecutor') {
        const words = command.split(/\s+/);
        // Find capitalize words or potential names
        const nameIdx = words.findIndex(w => w.toLowerCase() === 'to' || w.toLowerCase() === 'call');
        if (nameIdx !== -1 && words[nameIdx + 1]) {
          const rawName = words[nameIdx + 1].replace(/[^a-zA-Z]/g, "");
          if (rawName && rawName.length > 2) {
            shortCtx.lastContactName = rawName;
            console.log(`[PersonalMemory] ST Memory recorded contact: "${rawName}"`);
          }
        }
      }

      // Fuzzy extract search query
      if (cleanCommand.includes("search") || cleanCommand.includes("find")) {
        const terms = command.split(/\bsearch\b|\bfind\b/i);
        if (terms[1]) {
          shortCtx.lastSearchQuery = terms[1].trim().replace(/^for\s+/i, "");
          console.log(`[PersonalMemory] ST Memory recorded query: "${shortCtx.lastSearchQuery}"`);
        }
      }

      // Fuzzy extract message content
      if (cleanCommand.includes("saying") || cleanCommand.includes("message")) {
        const terms = command.split(/\bsaying\b|\bmessage\b/i);
        if (terms[1]) {
          shortCtx.lastMessageContent = terms[1].trim();
        }
      }

      this.saveShortTermContext(shortCtx);
    }, 0);
  }

  /**
   * SMART PROACTIVE SUGGESTIONS
   * Detect high-confidence patterns and suggest subtle notifications.
   */
  public static evaluateSuggestions(): string[] {
    const data = this.getMemoryData();
    const suggestions: string[] = [];

    // Filter only high-confidence habits (> 75%)
    const highConfHabits = data.habits.filter(h => h.confidence >= 75);
    const hour = new Date().getHours();
    const dayName = new Date().toLocaleDateString([], { weekday: 'long' });

    for (const h of highConfHabits) {
      // Condition matching
      if (h.triggerType === 'time') {
        if (h.triggerKey === 'morning' && hour >= 6 && hour < 12) {
          suggestions.push(`💡 You usually "${h.command}" around this time. Run now?`);
        } else if (h.triggerKey === 'evening' && hour >= 17 && hour < 21) {
          suggestions.push(`💡 You often "${h.command}" in the evening. Enable now?`);
        } else if (h.triggerKey === 'night' && hour >= 21) {
          suggestions.push(`💡 You normally "${h.command}" before sleeping. Execute?`);
        }
      } else if (h.triggerType === 'day' && h.triggerKey === dayName) {
        suggestions.push(`📅 Happy ${dayName}! You normally "${h.command}". Start?`);
      } else if (h.triggerType === 'context') {
        if (h.triggerKey === 'after_work' && hour >= 17 && hour < 20) {
          suggestions.push(`📞 You usually call Dad after work. Dial now?`);
        } else if (h.triggerKey === 'after_maghrib' && hour >= 18 && hour < 20) {
          suggestions.push(`🌙 It's Maghrib time. Normally you "${h.command}". Open?`);
        }
      }
    }

    return suggestions;
  }

  /**
   * MEMORY EXPIRATION (DECAY UNUSED HABITS)
   * Gradually decays confidence of habits that haven't been reinforced. Removes obsolete ones.
   */
  public static triggerMemoryDecay(): void {
    const data = this.getMemoryData();
    const now = Date.now();
    const decayInterval = 3600000 * 24; // 1 day simulated/real interval

    let countDecayed = 0;
    const initialCount = data.habits.length;

    // Decay each habit based on elapsed time since lastUsed
    data.habits = data.habits.map(h => {
      const elapsed = now - h.lastUsed;
      if (elapsed > decayInterval) {
        const daysElapsed = Math.floor(elapsed / decayInterval);
        const decayAmount = daysElapsed * 5; // Lose 5% per day of absolute disuse
        const newConfidence = Math.max(0, h.confidence - decayAmount);
        
        countDecayed++;
        return {
          ...h,
          confidence: newConfidence
        };
      }
      return h;
    }).filter(h => h.confidence > 15); // Remove obsolete patterns below 15% confidence

    const finalCount = data.habits.length;
    console.log(`[PersonalMemory] Decayed ${countDecayed} habits. Removed ${initialCount - finalCount} obsolete patterns.`);
    
    this.saveMemoryData(data);
  }

  /**
   * EXPORT MEMORY FOR USER CONTROL
   */
  public static exportMemoryData(): string {
    const data = this.getMemoryData();
    return btoa(unescape(encodeURIComponent(JSON.stringify(data))));
  }

  /**
   * IMPORT MEMORY FOR USER CONTROL
   */
  public static importMemoryData(base64Str: string): boolean {
    try {
      const jsonStr = decodeURIComponent(escape(atob(base64Str)));
      const parsed = JSON.parse(jsonStr);
      if (parsed && Array.isArray(parsed.habits) && Array.isArray(parsed.preferences)) {
        this.saveMemoryData(parsed);
        this.memoryCache = parsed;
        return true;
      }
    } catch (e) {
      console.error("Failed to import personal memory", e);
    }
    return false;
  }

  /**
   * DELETE SINGLE MEMORY OR HABIT
   */
  public static deleteSingleMemory(id: string): void {
    const data = this.getMemoryData();
    data.habits = data.habits.filter(h => h.id !== id);
    this.saveMemoryData(data);
  }

  /**
   * DELETE CATEGORY
   */
  public static deleteCategory(category: string): void {
    const data = this.getMemoryData();
    data.habits = data.habits.filter(h => h.category !== category);
    this.saveMemoryData(data);
  }

  /**
   * DELETE EVERYTHING (CLEAR ALL MEMORIES)
   */
  public static deleteEverything(): void {
    const freshData: PersonalMemoryData = {
      habits: [],
      preferences: DEFAULT_PREF_LIST.map(p => ({ ...p })),
      contacts: [],
      learningActive: true,
      stats: {
        lookupsPerformed: 0,
        habitsLearnedCount: 0,
        suggestionsShown: 0,
        suggestionsAccepted: 0,
        avgLookupTimeMs: 0.1,
        totalSavedOperations: 0
      }
    };
    this.saveMemoryData(freshData);
    localStorage.removeItem(STORAGE_KEY_SHORT_TERM);
  }

  /**
   * REFRESH PREFERENCES
   */
  public static updatePreference(key: string, value: string): void {
    const data = this.getMemoryData();
    data.preferences = data.preferences.map(p => {
      if (p.key === key) {
        return { ...p, value };
      }
      return p;
    });
    this.saveMemoryData(data);
  }
}
