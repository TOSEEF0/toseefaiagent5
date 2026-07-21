export interface LocalReminder {
  id: string;
  title: string;
  description: string;
  time: string; // HH:MM
  date: string; // YYYY-MM-DD
  status: 'active' | 'snoozed' | 'dismissed' | 'postponed';
  triggerAt: number; // Epoch ms
  type: 'call' | 'whatsapp' | 'general';
  recipient?: string;
  message?: string;
}

export interface LocalAlarm {
  id: string;
  time: string; // HH:MM
  label: string;
  enabled: boolean;
  repeatDays: string[]; // ["Monday", etc]
  snoozedCount?: number;
  snoozedUntil?: number;
}

export interface LocalCalendarEvent {
  id: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
}

export interface LocalMemory {
  id: string;
  text: string;
  timestamp: string;
}

export function parseDateTime(timeStr: string): { triggerAt: number; dateStr: string; timeStr: string } {
  const now = new Date();
  let triggerAt = now.getTime();
  let dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
  let hour = 18;
  let min = 0;

  const lower = timeStr.toLowerCase();

  // Handle relative "in X minutes"
  if (lower.includes("in ") && (lower.includes("minute") || lower.includes("min"))) {
    const match = lower.match(/in\s+(\d+)\s*min/);
    if (match && match[1]) {
      const minutes = parseInt(match[1]);
      triggerAt = now.getTime() + minutes * 60 * 1000;
    } else {
      const match2 = lower.match(/in\s+(\d+)\s*minute/);
      if (match2 && match2[1]) {
        const minutes = parseInt(match2[1]);
        triggerAt = now.getTime() + minutes * 60 * 1000;
      }
    }
    const d = new Date(triggerAt);
    dateStr = d.toISOString().split('T')[0];
    const hoursPart = String(d.getHours()).padStart(2, '0');
    const minsPart = String(d.getMinutes()).padStart(2, '0');
    return { triggerAt, dateStr, timeStr: `${hoursPart}:${minsPart}` };
  }

  // Parse relative days
  let isTomorrow = lower.includes("tomorrow");
  if (isTomorrow) {
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    dateStr = tomorrow.toISOString().split('T')[0];
  } else if (lower.includes("friday")) {
    const d = new Date();
    d.setDate(d.getDate() + (5 - d.getDay() + 7) % 7);
    dateStr = d.toISOString().split('T')[0];
  } else if (lower.includes("monday")) {
    const d = new Date();
    d.setDate(d.getDate() + (1 - d.getDay() + 7) % 7);
    dateStr = d.toISOString().split('T')[0];
  }

  // Extract time like "8 PM" or "20:00"
  const timeMatch = lower.match(/(\d+):?(\d+)?\s*(pm|am)?/);
  if (timeMatch) {
    let h = parseInt(timeMatch[1]);
    let m = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
    const ampm = timeMatch[3];
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    hour = h;
    min = m;
  }

  const triggerDate = new Date(dateStr);
  triggerDate.setHours(hour, min, 0, 0);
  triggerAt = triggerDate.getTime();

  // If triggerAt is in the past and we didn't specify tomorrow, it might be for tomorrow
  if (triggerAt < now.getTime() && !isTomorrow) {
    triggerDate.setDate(triggerDate.getDate() + 1);
    triggerAt = triggerDate.getTime();
    dateStr = triggerDate.toISOString().split('T')[0];
  }

  const hoursPart = String(hour).padStart(2, '0');
  const minsPart = String(min).padStart(2, '0');

  return { triggerAt, dateStr, timeStr: `${hoursPart}:${minsPart}` };
}

export class LocalStorageState {
  private static remindersCache: LocalReminder[] | null = null;
  private static alarmsCache: LocalAlarm[] | null = null;
  private static calendarCache: LocalCalendarEvent[] | null = null;
  private static memoriesCache: LocalMemory[] | null = null;
  private static saveRemindersTimeout: any = null;
  private static saveAlarmsTimeout: any = null;
  private static saveCalendarTimeout: any = null;
  private static saveMemoriesTimeout: any = null;

  // --- ALARMS ---
  static getAlarms(): LocalAlarm[] {
    if (this.alarmsCache) return this.alarmsCache;
    try {
      const saved = localStorage.getItem("toseef_alarms");
      this.alarmsCache = saved ? JSON.parse(saved) : [];
      return this.alarmsCache!;
    } catch {
      return [];
    }
  }

  static saveAlarms(alarms: LocalAlarm[]): void {
    this.alarmsCache = alarms;
    if (this.saveAlarmsTimeout) return;
    this.saveAlarmsTimeout = setTimeout(() => {
      try {
        localStorage.setItem("toseef_alarms", JSON.stringify(this.alarmsCache || alarms));
      } catch (e) {
        console.error("Failed to save alarms", e);
      }
      this.saveAlarmsTimeout = null;
    }, 100);
  }

  static addAlarm(time: string, label: string, enabled: boolean = true, repeatDays: string[] = []): LocalAlarm {
    const alarms = this.getAlarms();
    // If an alarm with exact same time exists, enable it and update label
    const existing = alarms.find(a => a.time === time);
    if (existing) {
      existing.enabled = true;
      existing.label = label || existing.label;
      existing.repeatDays = repeatDays.length > 0 ? repeatDays : existing.repeatDays;
      this.saveAlarms(alarms);
      return existing;
    }

    const newAlarm: LocalAlarm = {
      id: "alarm-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
      time,
      label: label || "Alarm",
      enabled,
      repeatDays
    };
    alarms.push(newAlarm);
    this.saveAlarms(alarms);
    return newAlarm;
  }

  static updateAlarmStatus(time: string, enabled: boolean): boolean {
    const alarms = this.getAlarms();
    let found = false;
    const updated = alarms.map(a => {
      if (a.time === time || a.time.replace(/^0/, '') === time.replace(/^0/, '')) {
        found = true;
        return { ...a, enabled };
      }
      return a;
    });
    if (found) {
      this.saveAlarms(updated);
    }
    return found;
  }

  static snoozeAlarm(): void {
    const alarms = this.getAlarms();
    const active = alarms.find(a => a.enabled);
    if (active) {
      active.snoozedCount = (active.snoozedCount || 0) + 1;
      active.snoozedUntil = Date.now() + 5 * 60 * 1000; // Snooze 5 mins
      this.saveAlarms(alarms);
    }
  }

  static deleteAlarmByTime(time: string): boolean {
    const alarms = this.getAlarms();
    const cleanTime = time.replace(/^0/, '');
    const filtered = alarms.filter(a => a.time.replace(/^0/, '') !== cleanTime);
    this.saveAlarms(filtered);
    return filtered.length < alarms.length;
  }

  static deleteAllAlarms(): void {
    this.alarmsCache = [];
    this.saveAlarms([]);
  }

  // --- REMINDERS ---
  static getReminders(): LocalReminder[] {
    if (this.remindersCache) return this.remindersCache;
    try {
      const saved = localStorage.getItem("toseef_reminders");
      this.remindersCache = saved ? JSON.parse(saved) : [];
      return this.remindersCache!;
    } catch {
      return [];
    }
  }

  static saveReminders(reminders: LocalReminder[]): void {
    this.remindersCache = reminders;
    if (this.saveRemindersTimeout) return;
    this.saveRemindersTimeout = setTimeout(() => {
      try {
        localStorage.setItem("toseef_reminders", JSON.stringify(this.remindersCache || reminders));
      } catch (e) {
        console.error("Failed to save reminders", e);
      }
      this.saveRemindersTimeout = null;
    }, 100);
  }

  static addReminder(
    title: string, 
    description: string, 
    timeStr: string, 
    type: 'call' | 'whatsapp' | 'general' = 'general',
    recipient?: string,
    message?: string
  ): LocalReminder {
    const reminders = this.getReminders();
    const { triggerAt, dateStr, timeStr: parsedTime } = parseDateTime(timeStr || "18:00");
    
    // Auto-detect type if not general
    let detectedType = type;
    if (detectedType === 'general') {
      const lowerTitle = title.toLowerCase();
      if (lowerTitle.includes("call")) {
        detectedType = 'call';
      } else if (lowerTitle.includes("whatsapp") || lowerTitle.includes("message")) {
        detectedType = 'whatsapp';
      }
    }

    const newReminder: LocalReminder = {
      id: "rem-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
      title,
      description: description || "Automated reminder from AI Agent",
      time: parsedTime,
      date: dateStr,
      status: 'active',
      triggerAt,
      type: detectedType,
      recipient: recipient || this.extractRecipient(title),
      message: message || this.extractMessage(title)
    };

    reminders.push(newReminder);
    this.saveReminders(reminders);
    return newReminder;
  }

  static updateReminderStatus(id: string, status: 'active' | 'snoozed' | 'dismissed' | 'postponed', triggerAt?: number): void {
    const reminders = this.getReminders().map(r => {
      if (r.id === id) {
        return {
          ...r,
          status,
          triggerAt: triggerAt !== undefined ? triggerAt : r.triggerAt
        };
      }
      return r;
    });
    this.saveReminders(reminders);
  }

  static deleteReminder(idOrTitle: string): boolean {
    const reminders = this.getReminders();
    const query = idOrTitle.toLowerCase();
    const filtered = reminders.filter(r => r.id !== idOrTitle && !r.title.toLowerCase().includes(query));
    this.saveReminders(filtered);
    return filtered.length < reminders.length;
  }

  // --- CALENDAR EVENTS ---
  static getCalendarEvents(): LocalCalendarEvent[] {
    if (this.calendarCache) return this.calendarCache;
    try {
      const saved = localStorage.getItem("toseef_calendar");
      this.calendarCache = saved ? JSON.parse(saved) : [];
      return this.calendarCache!;
    } catch {
      return [];
    }
  }

  static saveCalendarEvents(events: LocalCalendarEvent[]): void {
    this.calendarCache = events;
    if (this.saveCalendarTimeout) return;
    this.saveCalendarTimeout = setTimeout(() => {
      try {
        localStorage.setItem("toseef_calendar", JSON.stringify(this.calendarCache || events));
      } catch (e) {
        console.error("Failed to save calendar events", e);
      }
      this.saveCalendarTimeout = null;
    }, 100);
  }

  static addCalendarEvent(title: string, date: string, startTime: string, endTime: string, description: string = ""): LocalCalendarEvent {
    const events = this.getCalendarEvents();
    
    // Resolve relative dates
    let targetDate = date;
    const lowerDate = (date || "").toLowerCase();
    if (lowerDate.includes("today")) {
      targetDate = new Date().toISOString().split('T')[0];
    } else if (lowerDate.includes("tomorrow")) {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      targetDate = tomorrow.toISOString().split('T')[0];
    } else if (lowerDate.includes("friday")) {
      const d = new Date();
      d.setDate(d.getDate() + (5 - d.getDay() + 7) % 7);
      targetDate = d.toISOString().split('T')[0];
    }

    const newEvent: LocalCalendarEvent = {
      id: "evt-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
      title,
      description: description || "Scheduled appointment",
      date: targetDate || new Date().toISOString().split('T')[0],
      startTime: startTime || "12:00",
      endTime: endTime || "13:00"
    };

    events.push(newEvent);
    this.saveCalendarEvents(events);
    return newEvent;
  }

  static deleteCalendarEvent(idOrTitle: string): boolean {
    const events = this.getCalendarEvents();
    const query = idOrTitle.toLowerCase();
    const filtered = events.filter(e => e.id !== idOrTitle && !e.title.toLowerCase().includes(query));
    this.saveCalendarEvents(filtered);
    return filtered.length < events.length;
  }

  // --- AI CONTEXT MEMORY ---
  static getMemories(): LocalMemory[] {
    if (this.memoriesCache) return this.memoriesCache;
    try {
      const saved = localStorage.getItem("toseef_memories");
      this.memoriesCache = saved ? JSON.parse(saved) : [];
      return this.memoriesCache!;
    } catch {
      return [];
    }
  }

  static addMemory(text: string): void {
    const memories = this.getMemories();
    const newMemory: LocalMemory = {
      id: "mem-" + Date.now(),
      text,
      timestamp: new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    memories.push(newMemory);
    this.memoriesCache = memories;
    
    if (this.saveMemoriesTimeout) clearTimeout(this.saveMemoriesTimeout);
    this.saveMemoriesTimeout = setTimeout(() => {
      try {
        localStorage.setItem("toseef_memories", JSON.stringify(this.memoriesCache || memories));
      } catch (e) {
        console.error("Failed to save memories", e);
      }
      this.saveMemoriesTimeout = null;
    }, 100);
  }

  static clearMemories(): void {
    this.memoriesCache = [];
    localStorage.removeItem("toseef_memories");
  }

  // --- HELPER PARSERS ---
  private static extractRecipient(title: string): string {
    const lower = title.toLowerCase();
    const match = lower.match(/(?:call|message|whatsapp)\s+([a-zA-Z]+)/);
    return match && match[1] ? match[1] : "Ali";
  }

  private static extractMessage(title: string): string {
    const lower = title.toLowerCase();
    if (lower.includes("saying ")) {
      return title.substring(lower.indexOf("saying ") + 7).trim();
    }
    return "Hi, just a reminder message!";
  }
}
