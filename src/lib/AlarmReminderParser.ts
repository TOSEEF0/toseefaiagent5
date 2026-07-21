export interface ParsedAlarmReminder {
  type: 'alarm' | 'reminder';
  action: 'SET' | 'CANCEL' | 'DELETE_ALL' | 'SHOW' | 'SNOOZE' | 'DISABLE' | 'ENABLE';
  time: string; // "HH:MM" 24h format
  originalTime?: string; // e.g., "7:00 AM" or "in 30 minutes"
  date: string; // "YYYY-MM-DD"
  label: string;
  repeatPattern: 'none' | 'daily' | 'weekly' | 'monthly' | 'weekdays' | 'weekends' | 'custom';
  repeatDays: string[]; // ["Monday", "Tuesday", etc]
  relativeMinutes?: number;
  targetAlarmTime?: string; // e.g. "07:00"
}

export class AlarmReminderParser {
  static parse(queryStr: string, referenceDate: Date = new Date()): ParsedAlarmReminder {
    const query = queryStr.trim().toLowerCase();
    
    // Determine Type
    const isAlarm = query.includes("alarm") || query.includes("wake me up") || query.includes("wake up") || query.includes("snooze");
    const isReminder = !isAlarm && (query.includes("reminder") || query.includes("remind"));
    const type: 'alarm' | 'reminder' = isAlarm ? 'alarm' : 'reminder';

    // Determine Action
    let action: ParsedAlarmReminder['action'] = 'SET';
    if (query.includes("cancel") || query.includes("delete") || query.includes("remove")) {
      if (query.includes("all")) {
        action = 'DELETE_ALL';
      } else {
        action = 'CANCEL';
      }
    } else if (query.includes("show") || query.includes("list") || query.includes("view") || query.includes("get")) {
      action = 'SHOW';
    } else if (query.includes("snooze")) {
      action = 'SNOOZE';
    } else if (query.includes("disable") || query.includes("turn off") || query.includes("deactivate") || query.includes("stop")) {
      action = 'DISABLE';
    } else if (query.includes("enable") || query.includes("turn on") || query.includes("activate")) {
      action = 'ENABLE';
    }

    // Default Date and Time Values
    let targetDate = new Date(referenceDate.getTime());
    let hour = 7;
    let minute = 0;
    let label = type === 'alarm' ? "Wake up" : "Reminder";
    let repeatPattern: ParsedAlarmReminder['repeatPattern'] = 'none';
    let repeatDays: string[] = [];
    let relativeMinutes: number | undefined;
    let originalTime = "";

    // 1. Recurrence / Repeats Parsing
    if (query.includes("every weekday") || query.includes("weekdays")) {
      repeatPattern = 'weekdays';
      repeatDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    } else if (query.includes("every weekend") || query.includes("weekends")) {
      repeatPattern = 'weekends';
      repeatDays = ["Saturday", "Sunday"];
    } else if (query.includes("daily") || query.includes("every day") || query.includes("everyday")) {
      repeatPattern = 'daily';
      repeatDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    } else if (query.includes("weekly") || query.includes("every week")) {
      repeatPattern = 'weekly';
      const dayIndex = referenceDate.getDay();
      const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      repeatDays = [dayNames[dayIndex]];
    } else if (query.includes("monthly") || query.includes("every month")) {
      repeatPattern = 'monthly';
    } else {
      // Look for custom days (e.g. every monday)
      const daysMap: Record<string, string> = {
        monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", 
        thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday"
      };
      const foundDays: string[] = [];
      for (const [key, val] of Object.entries(daysMap)) {
        if (query.includes(key)) {
          foundDays.push(val);
        }
      }
      if (foundDays.length > 0) {
        repeatPattern = 'custom';
        repeatDays = foundDays;
      }
    }

    // 2. Relative Time Parsing (e.g., "in 30 minutes", "after 2 hours")
    if (query.includes("minute") || query.includes("min")) {
      const minMatch = query.match(/(?:in|after)\s+(\d+)\s*(?:minutes|minute|mins|min)/) || query.match(/(\d+)\s*(?:minutes|minute|mins|min)\s*later/);
      if (minMatch) {
        const mins = parseInt(minMatch[1]);
        relativeMinutes = mins;
        targetDate = new Date(referenceDate.getTime() + mins * 60 * 1000);
        hour = targetDate.getHours();
        minute = targetDate.getMinutes();
        originalTime = `in ${mins} minutes`;
      }
    } else if (query.includes("hour") || query.includes("hr")) {
      const hrMatch = query.match(/(?:in|after)\s+(\d+)\s*(?:hours|hour|hrs|hr)/) || query.match(/(\d+)\s*(?:hours|hour|hrs|hr)\s*later/);
      if (hrMatch) {
        const hrs = parseInt(hrMatch[1]);
        relativeMinutes = hrs * 60;
        targetDate = new Date(referenceDate.getTime() + hrs * 60 * 60 * 1000);
        hour = targetDate.getHours();
        minute = targetDate.getMinutes();
        originalTime = `after ${hrs} hours`;
      }
    }

    // 3. Natural Date Parsing (e.g., "tomorrow", "next monday")
    let dateStr = targetDate.toISOString().split('T')[0];
    if (!relativeMinutes) {
      if (query.includes("tomorrow")) {
        const tom = new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000);
        targetDate = tom;
        dateStr = tom.toISOString().split('T')[0];
      } else if (query.includes("tonight")) {
        // Tonight defaults to 8:00 PM (20:00) today
        hour = 20;
        minute = 0;
        originalTime = "tonight";
      } else if (query.includes("next")) {
        const daysMap: Record<string, number> = {
          sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6
        };
        let targetDayNum = -1;
        for (const [key, num] of Object.entries(daysMap)) {
          if (query.includes(key)) {
            targetDayNum = num;
            break;
          }
        }
        if (targetDayNum !== -1) {
          // Calculate date of NEXT target day
          let daysDiff = (7 + targetDayNum - referenceDate.getDay()) % 7;
          if (daysDiff === 0) daysDiff = 7; // standard meaning of "next Monday" when today is Monday
          const nextDay = new Date(referenceDate.getTime() + daysDiff * 24 * 60 * 60 * 1000);
          targetDate = nextDay;
          dateStr = nextDay.toISOString().split('T')[0];
        }
      } else {
        // Check for specific weekday names without "next"
        const daysMap: Record<string, number> = {
          sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6
        };
        let targetDayNum = -1;
        for (const [key, num] of Object.entries(daysMap)) {
          if (query.includes(key) && !query.includes("every")) {
            targetDayNum = num;
            break;
          }
        }
        if (targetDayNum !== -1) {
          let daysDiff = (7 + targetDayNum - referenceDate.getDay()) % 7;
          if (daysDiff === 0) daysDiff = 7; // treat as next week if same day
          const nextDay = new Date(referenceDate.getTime() + daysDiff * 24 * 60 * 60 * 1000);
          targetDate = nextDay;
          dateStr = nextDay.toISOString().split('T')[0];
        }
      }
    }

    // 4. Exact Clock Time Parsing (e.g., "7:00 AM", "at 6", "5 PM")
    if (!relativeMinutes && !query.includes("tonight")) {
      // Look for HH:MM AM/PM or HH AM/PM
      const timeMatch = query.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i) || query.match(/(\d{1,2})\s*(am|pm)/i) || query.match(/(?:at|for|around)\s+(\d{1,2})/i);
      if (timeMatch) {
        if (timeMatch[3] !== undefined || (timeMatch[2] !== undefined && (timeMatch[2].toLowerCase() === 'am' || timeMatch[2].toLowerCase() === 'pm'))) {
          // E.g. "7:00 AM" or "6 AM"
          let h = parseInt(timeMatch[1]);
          let m = 0;
          let ampm = "";
          
          if (timeMatch[2] && (timeMatch[2].toLowerCase() === 'am' || timeMatch[2].toLowerCase() === 'pm')) {
            ampm = timeMatch[2].toLowerCase();
          } else {
            m = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
            ampm = timeMatch[3] ? timeMatch[3].toLowerCase() : "";
          }

          if (ampm === "pm" && h < 12) h += 12;
          if (ampm === "am" && h === 12) h = 0;
          
          hour = h;
          minute = m;
          originalTime = timeMatch[0].trim();
        } else {
          // Standard numeric fallback (e.g. "7:00" or "at 6")
          let h = parseInt(timeMatch[1]);
          let m = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
          
          // Contextual AM/PM inference
          if (h < 12) {
            // If they say "at 6" and current time is 8:22 AM, "6" likely means 6:00 PM if they're waking up tomorrow or next day,
            // but if they say "wake me up at 6", they mean 6:00 AM.
            // Let's assume 1-11 defaults to AM unless the sentence contains "evening", "night", "afternoon", "pm"
            const isEvening = query.includes("pm") || query.includes("evening") || query.includes("night") || query.includes("afternoon") || query.includes("dinner") || query.includes("tonight");
            if (isEvening) {
              h += 12;
            }
          }
          hour = h;
          minute = m;
          originalTime = timeMatch[0].trim();
        }
      } else {
        // Specific natural time keywords
        if (query.includes("morning")) {
          hour = 8;
          minute = 0;
          originalTime = "morning";
        } else if (query.includes("afternoon")) {
          hour = 14;
          minute = 0;
          originalTime = "afternoon";
        } else if (query.includes("evening")) {
          hour = 18;
          minute = 0;
          originalTime = "evening";
        } else if (query.includes("night")) {
          hour = 21;
          minute = 0;
          originalTime = "night";
        }
      }
    }

    // 5. Label Parsing / Extracting Task Name
    if (type === 'reminder') {
      if (query.includes("remind me to ")) {
        label = query.substring(query.indexOf("remind me to ") + 13).trim();
      } else if (query.includes("remind me ")) {
        label = query.substring(query.indexOf("remind me ") + 10).trim();
      } else if (query.includes("reminder for ")) {
        label = query.substring(query.indexOf("reminder for ") + 13).trim();
      } else if (query.includes("create reminder ")) {
        label = query.substring(query.indexOf("create reminder ") + 16).trim();
      } else {
        // Strip out the filler words
        label = query.replace(/(?:create|set|make|add)?\s*(?:a|an)?\s*(?:daily|weekly|monthly)?\s*reminder(?:\s+for)?/i, "").trim();
      }
      
      // Clean up common suffix date/time indicators from label
      label = label.replace(/(?:at|for|around|in|after|tomorrow|tonight|every|on|next)\s+.*$/, "").trim();
      if (!label) {
        label = "Task Reminder";
      } else {
        // Capitalize first letter
        label = label.charAt(0).toUpperCase() + label.slice(1);
      }
    } else {
      // Alarm Label extraction
      if (query.includes("label ") || query.includes("name ") || query.includes("for ")) {
        const labelMatch = query.match(/(?:label|name|for)\s+([a-zA-Z0-9\s]+)/i);
        if (labelMatch && labelMatch[1]) {
          label = labelMatch[1].trim();
          label = label.replace(/(?:at|tomorrow|tonight|every|on|next)\s+.*$/, "").trim();
          label = label.charAt(0).toUpperCase() + label.slice(1);
        }
      }
    }

    // Infer targetAlarmTime for CANCEL/DISABLE operations (e.g. "cancel 7 am alarm")
    let targetAlarmTime: string | undefined;
    if (action === 'CANCEL' || action === 'DISABLE' || action === 'ENABLE') {
      const targetTimeMatch = query.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i) || query.match(/(\d{1,2})\s*(am|pm)/i);
      if (targetTimeMatch) {
        let h = parseInt(targetTimeMatch[1]);
        let m = targetTimeMatch[2] && !isNaN(parseInt(targetTimeMatch[2])) ? parseInt(targetTimeMatch[2]) : 0;
        const ampm = targetTimeMatch[3] || (targetTimeMatch[2] && isNaN(parseInt(targetTimeMatch[2])) ? targetTimeMatch[2] : "");
        if (ampm.toLowerCase() === "pm" && h < 12) h += 12;
        if (ampm.toLowerCase() === "am" && h === 12) h = 0;
        targetAlarmTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
    }

    // Auto-advance date to tomorrow if calculated time is in the past and we haven't set a relative/absolute day
    const checkPastDate = new Date(referenceDate.getTime());
    checkPastDate.setHours(hour, minute, 0, 0);
    if (checkPastDate.getTime() <= referenceDate.getTime() && !query.includes("tomorrow") && !query.includes("next") && !relativeMinutes && repeatPattern === 'none') {
      const tom = new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000);
      dateStr = tom.toISOString().split('T')[0];
    }

    const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    return {
      type,
      action,
      time,
      originalTime: originalTime || time,
      date: dateStr,
      label,
      repeatPattern,
      repeatDays,
      relativeMinutes,
      targetAlarmTime
    };
  }
}
