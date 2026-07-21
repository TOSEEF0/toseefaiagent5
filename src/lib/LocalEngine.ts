import { AutomationPlan, AutomationStep } from "../types";
import { ContactResolver } from "./ContactResolver";
import { AlarmReminderParser } from "./AlarmReminderParser";
import { RealDeviceLearningEngine } from "./RealDeviceLearningEngine";

// Helper to determine active state from prompt
function parseStatePolarity(query: string): "on" | "off" {
  const offTriggers = [
    "off", "disable", "stop", "close", "deactivate", "mute", "lock", "shut", "kill", "turnoff", "switchoff", "extinguish", "turn off", "switch off"
  ];
  const onTriggers = [
    "on", "enable", "start", "open", "activate", "unmute", "unlock", "turnon", "switchon", "ignite", "turn on", "switch on"
  ];

  for (const trigger of offTriggers) {
    if (query.includes(trigger)) {
      return "off";
    }
  }

  for (const trigger of onTriggers) {
    if (query.includes(trigger)) {
      return "on";
    }
  }

  return "on";
}

export const LocalEngine = {
  /**
   * Classifies a message into conversation or automation mode.
   * If conversation mode and handled locally, returns the pre-built response.
   */
  classifyLocal(
    prompt: string,
    context: { reminders: any[]; events: any[]; memories: any[]; currentTime: string }
  ): { mode: "conversation" | "automation"; response: string | null } | null {
    const query = prompt.trim().toLowerCase();

    // 1. Direct local greetings/casual chat (low-latency / zero network)
    const exactGreetings: Record<string, string> = {
      "hi": "Hello! I am your personal assistant. How can I help you today?",
      "hello": "Hello! I am your personal assistant. How can I help you today?",
      "hey": "Hello! I am your personal assistant. How can I assist you today?",
      "assalamu alaikum": "Wa Alaikum Assalam! How can I assist you today?",
      "wa alaikum assalam": "Hello! How can I assist you today?",
      "good morning": "Good morning! I hope you have a wonderful day. What can I do for you?",
      "good afternoon": "Good afternoon! How can I help you today?",
      "good evening": "Good evening! I hope you're having a relaxing evening. How can I help you?",
      "thank you": "You are very welcome! Let me know if there's anything else I can do.",
      "thanks": "You are very welcome! Let me know if there's anything else I can do.",
      "you're welcome": "My pleasure! Feel free to ask if you need anything else.",
      "no problem": "My pleasure! Feel free to ask if you need anything else.",
      "how are you": "I'm doing great, thank you for asking! How are you doing today?",
      "how are you?": "I'm doing great, thank you for asking! How are you doing today?",
      "who are you": "I am your Toseef AI Agent, designed to help make tasks on your phone easier and automated.",
      "who are you?": "I am your Toseef AI Agent, designed to help make tasks on your phone easier and automated.",
      "who made you": "I am your personal AI assistant, designed by Toseef to automate Android tasks.",
      "who created you": "I am your personal AI assistant, designed by Toseef to automate Android tasks.",
      "what can you do": "I can help you open apps, send WhatsApp messages, make phone calls, set alarms, toggle system settings like Wi-Fi or Flashlight, and manage your local reminders!",
      "what can you do?": "I can help you open apps, send WhatsApp messages, make phone calls, set alarms, toggle system settings like Wi-Fi or Flashlight, and manage your local reminders!",
      "help me": "Of course! Tell me what you need, and I'll do my best to help you.",
      "tell me a joke": "Why don't programmers like nature? It has too many bugs!",
      "explain ai": "Artificial Intelligence, or AI, is when computer programs are designed to think, learn, and assist like humans do."
    };

    const normalizedPrompt = query.replace(/[?.!,]/g, "").trim();
    if (exactGreetings[normalizedPrompt]) {
      return {
        mode: "conversation",
        response: exactGreetings[normalizedPrompt]
      };
    }

    // 2. Schedule, reminders, and memory queries (on-device search and context parsing)
    const isScheduleQuery = query.includes("schedule") || query.includes("calendar") || query.includes("event") || query.includes("appointment") || query.includes("free after") || query.includes("busy today");
    const isReminderQuery = query.includes("reminder") || query.includes("remind me") || query.includes("supposed to buy") || query.includes("to-do") || query.includes("todo");
    const isMemoryQuery = query.includes("memory") || query.includes("memories") || query.includes("what do you know about me");

    if (isScheduleQuery) {
      const activeEvents = context.events || [];
      if (activeEvents.length === 0) {
        return {
          mode: "conversation",
          response: "You don't have any events scheduled on your calendar today!"
        };
      }

      // Check specific free/busy questions
      if (query.includes("free after")) {
        const timeMatch = query.match(/(\d+)\s*(pm|am)?/i);
        if (timeMatch) {
          let h = parseInt(timeMatch[1]);
          const ampm = timeMatch[2];
          if (ampm && ampm.toLowerCase() === "pm" && h < 12) h += 12;
          const targetTime = `${String(h).padStart(2, '0')}:00`;
          
          const conflict = activeEvents.find(e => e.startTime >= targetTime);
          if (conflict) {
            return {
              mode: "conversation",
              response: `You have an event "${conflict.title}" scheduled at ${conflict.startTime}, so you are not completely free.`
            };
          } else {
            return {
              mode: "conversation",
              response: `Yes, you are free after ${timeMatch[0]}! I don't see any calendar events scheduled after that time.`
            };
          }
        }
      }

      const formattedEvents = activeEvents.map(e => `• ${e.title} (${e.date} at ${e.startTime} - ${e.endTime})`).join("\n");
      return {
        mode: "conversation",
        response: `Here is your current calendar schedule:\n\n${formattedEvents}`
      };
    }

    if (isReminderQuery) {
      const activeReminders = context.reminders || [];
      if (query.includes("supposed to buy") || query.includes("buy")) {
        const shoppingReminders = activeReminders.filter(r => 
          r.title.toLowerCase().includes("buy") || 
          r.title.toLowerCase().includes("shop") || 
          r.title.toLowerCase().includes("grocery") ||
          r.description.toLowerCase().includes("buy")
        );
        if (shoppingReminders.length > 0) {
          return {
            mode: "conversation",
            response: `According to your reminders, you are supposed to:\n\n` + shoppingReminders.map(r => `🛒 ${r.title}`).join("\n")
          };
        } else {
          return {
            mode: "conversation",
            response: "I couldn't find any active reminders about buying anything. Let me know if you want me to add one!"
          };
        }
      }

      if (activeReminders.length === 0) {
        return {
          mode: "conversation",
          response: "You don't have any active reminders scheduled right now!"
        };
      }

      const formattedReminders = activeReminders.map(r => `• ${r.title} (at ${r.time || '18:00'})`).join("\n");
      return {
        mode: "conversation",
        response: `Here are your active reminders:\n\n${formattedReminders}`
      };
    }

    if (isMemoryQuery) {
      const activeMemories = context.memories || [];
      if (activeMemories.length === 0) {
        return {
          mode: "conversation",
          response: "My local secure memory system is currently empty. I will remember details about your schedule and reminders as we use them!"
        };
      }
      return {
        mode: "conversation",
        response: `Here are the latest notes stored in my on-device secure memory:\n\n` + activeMemories.map(m => `📌 ${m}`).slice(-5).join("\n")
      };
    }

    // 3. Command list checking (Known automation triggers)
    const automationTriggers = [
      "open", "launch", "start", "turn on", "turn off", "toggle", "set", "call", "dial", "message", "send",
      "alarm", "reminder", "remind me", "wifi", "wi-fi", "bluetooth", "flashlight", "torch", "silent", "mute",
      "vibrate", "ringer", "lofi", "youtube", "chrome", "search", "browse", "play", "calendar", "schedule"
    ];

    const hasAutomationTrigger = automationTriggers.some(t => query.includes(t));
    if (hasAutomationTrigger) {
      return {
        mode: "automation",
        response: null
      };
    }

    // Fall back to cloud AI for any other conversational questions (general knowledge, custom logic)
    return null;
  },

  /**
   * Translates prompt to specialised Executor locally.
   */
  routeLocal(prompt: string): {
    executor: string;
    ambiguous: boolean;
    clarificationQuestion: string;
    confidence: number;
    reasoning: string;
  } | null {
    const query = prompt.trim().toLowerCase();

    // Check for ambiguous open/control commands
    if (query === "open" || query === "launch" || query === "start") {
      return {
        executor: "Unknown",
        ambiguous: true,
        clarificationQuestion: "Which application would you like me to open?",
        confidence: 1.0,
        reasoning: "Prompt is just 'open' without specifying a target application."
      };
    }

    if (query === "play" || query === "play music" || query === "play a song") {
      return {
        executor: "Unknown",
        ambiguous: true,
        clarificationQuestion: "Would you like to play that on YouTube or using the Media Player?",
        confidence: 0.9,
        reasoning: "User asked to play music but did not specify the platform (YouTube vs Media)."
      };
    }

    if (query === "turn on" || query === "turn off" || query === "toggle") {
      return {
        executor: "Unknown",
        ambiguous: true,
        clarificationQuestion: "What would you like to toggle? I can control Wi-Fi, Bluetooth, or the Flashlight.",
        confidence: 1.0,
        reasoning: "Action is to turn on/off but target hardware component is missing."
      };
    }

    // SettingsExecutor keyword check
    if (query.includes("settings")) {
      return {
        executor: "SettingsExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Explicit Settings dispatch query."
      };
    }

    // YouTube matches
    if (query.startsWith("open youtube") || query.startsWith("launch youtube") || query.startsWith("start youtube") || query.includes("youtube") || query.includes("watch video")) {
      return {
        executor: "YouTubeExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Identified YouTube media action query."
      };
    }

    // WhatsApp matches
    if (query.startsWith("open whatsapp") || query.startsWith("launch whatsapp") || query.startsWith("start whatsapp") || query.includes("whatsapp") || query.includes("message") || query.includes("text") || query.includes("chat")) {
      return {
        executor: "WhatsAppExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Identified WhatsApp messenger dispatch."
      };
    }

    // Chrome/Browser matches
    if (query.startsWith("open chrome") || query.startsWith("launch chrome") || query.startsWith("open browser") || query.includes("chrome") || query.includes("search") || query.includes("browse") || query.includes("website") || query.includes("find out") || query.includes("open http")) {
      return {
        executor: "BrowserExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Identified web browsing / search intent."
      };
    }

    // Phone matches
    if (query.startsWith("open phone") || query.startsWith("open dialer") || query.startsWith("open contacts") || query.includes("call") || query.includes("dial") || query.includes("phone")) {
      return {
        executor: "PhoneExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Identified dialer or direct cellular calling intent."
      };
    }

    // Alarm/Clock matches
    if (query.includes("alarm") || query.includes("wake me up") || query.includes("set alarm") || query.startsWith("alarm for") || query.includes("snooze alarm") || query.includes("disable alarm") || query.includes("enable alarm") || query.includes("delete all alarms")) {
      return {
        executor: "AlarmExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Detected alarm scheduling or clock control."
      };
    }

    // Reminder matches
    if (query.includes("reminder") || query.includes("remind me") || query.includes("remind ")) {
      return {
        executor: "ReminderExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Detected task or activity reminder scheduling."
      };
    }

    // System matches (toggles)
    if (
      query.includes("flashlight") || query.includes("torch") ||
      query.includes("wifi") || query.includes("wi-fi") ||
      query.includes("bluetooth") || query.includes("bt") ||
      query.includes("ringer") || query.includes("vibrate") ||
      query.includes("silent mode") || query.includes("mute") ||
      query.includes("dnd") || query.includes("do not disturb")
    ) {
      return {
        executor: "SystemExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.95,
        reasoning: "Detected hardware component/system state controller toggle."
      };
    }

    // Media matches
    if (query.includes("play music") || query.includes("play song") || query.includes("music player") || query.includes("audio player") || query.startsWith("play ")) {
      return {
        executor: "MediaExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.9,
        reasoning: "Audio media playback control query."
      };
    }

    // Return null to signal fallback to Cloud router (if online) or default executor (if offline)
    return null;
  },

  /**
   * Generates step-by-step UI Automation Plans locally on-device.
   */
  planLocal(prompt: string): AutomationPlan | null {
    const query = prompt.toLowerCase();

    // 1. WhatsApp Voice or Video Call
    if (query.includes("whatsapp") && (query.includes("call") || query.includes("video") || query.includes("dial"))) {
      let contact = "Mom";
      if (query.includes("to ")) {
        const parts = query.split("to ");
        if (parts[1]) {
          contact = parts[1].split(" ")[0].replace(/[^a-zA-Z]/g, "");
        }
      } else if (query.includes("call ")) {
        const parts = query.split("call ");
        if (parts[1]) {
          contact = parts[1].split(" ")[0].replace(/[^a-zA-Z]/g, "");
        }
      }
      contact = contact.charAt(0).toUpperCase() + contact.slice(1);

      const isVideo = query.includes("video");
      const callTypeDesc = isVideo ? "video call" : "voice call";
      const targetVal = isVideo ? "com.whatsapp:id/video_call" : "com.whatsapp:id/voice_call";

      return {
        appName: "WhatsApp",
        packageName: "com.whatsapp",
        estimatedTimeSeconds: 12,
        steps: [
          {
            action: "LAUNCH",
            description: "Launching WhatsApp securely",
            targetType: "package",
            targetValue: "com.whatsapp",
            criticalStep: false
          },
          {
            action: "CLICK",
            description: "Clicking search icon to look up contact",
            targetType: "resource_id",
            targetValue: "com.whatsapp:id/menuitem_search",
            criticalStep: false
          },
          {
            action: "TYPE",
            description: `Searching contact database for: "${contact}"`,
            targetType: "resource_id",
            targetValue: "com.whatsapp:id/search_src_text",
            textToType: contact,
            criticalStep: false
          },
          {
            action: "CLICK",
            description: `Selecting conversation thread with "${contact}"`,
            targetType: "text",
            targetValue: contact,
            criticalStep: false
          },
          {
            action: "CLICK",
            description: `Initiating WhatsApp ${callTypeDesc}`,
            targetType: "resource_id",
            targetValue: targetVal,
            criticalStep: true
          }
        ]
      };
    }

    // 2. WhatsApp Message
    if (query.includes("whatsapp") || query.includes("message") || query.includes("send") || query.includes("text") || query.includes("chat")) {
      let contact = "Alice";
      if (query.includes("to ")) {
        const parts = query.split("to ");
        if (parts[1]) {
          contact = parts[1].split(" ")[0];
          contact = contact.replace(/[^a-zA-Z]/g, "");
          contact = contact.charAt(0).toUpperCase() + contact.slice(1);
        }
      }
      let msg = "Hey! I am using Toseef AI Agent to automate WhatsApp.";
      if (query.includes("saying ")) {
        msg = query.substring(query.indexOf("saying ") + 7);
      } else if (query.includes("say ")) {
        msg = query.substring(query.indexOf("say ") + 4);
      }

      // Apply polite message polishing
      const trimmedMsg = msg.trim();
      let polishedMsg = trimmedMsg;
      const isExact = (trimmedMsg.startsWith('"') && trimmedMsg.endsWith('"')) || 
                      (trimmedMsg.startsWith("'") && trimmedMsg.endsWith("'")) ||
                      query.includes("exactly") || query.includes("say exactly");
      
      if (!isExact) {
        const lowerMsg = trimmedMsg.toLowerCase();
        if (lowerMsg === "i'm busy and i'll be late" || lowerMsg === "i am busy and i will be late" || (lowerMsg.includes("busy") && lowerMsg.includes("late"))) {
          polishedMsg = "Hi, I'm currently busy and may arrive a little late. Sorry for the delay.";
        } else if (lowerMsg === "i am busy") {
          polishedMsg = "Hi, I'm currently busy right now. I'll get back to you as soon as possible.";
        } else if (lowerMsg.includes("good morning")) {
          polishedMsg = "Good morning! Wishing you a wonderful and productive day ahead.";
        }
      } else {
        if ((polishedMsg.startsWith('"') && polishedMsg.endsWith('"')) || (polishedMsg.startsWith("'") && polishedMsg.endsWith("'"))) {
          polishedMsg = polishedMsg.slice(1, -1);
        }
      }

      // Check if we can do direct chat intent launch (preferred order)
      const isPhone = /^\+?[0-9\s-]{7,15}$/.test(contact.replace(/\s+/g, ""));
      const resolvedPhone = isPhone ? contact.replace(/[\s-]/g, "") : ContactResolver.getPhoneNumberForContact(contact);

      if (resolvedPhone) {
        return {
          appName: "WhatsApp",
          packageName: "com.whatsapp",
          estimatedTimeSeconds: 6, // Very fast warm execution
          steps: [
            {
              action: "LAUNCH",
              description: `Opening direct WhatsApp chat with ${contact} (${resolvedPhone})`,
              targetType: "package",
              targetValue: `https://api.whatsapp.com/send?phone=${resolvedPhone}`,
              criticalStep: true
            },
            {
              action: "TYPE",
              description: `Composing automated payload text`,
              targetType: "resource_id",
              targetValue: "com.whatsapp:id/entry",
              textToType: polishedMsg,
              criticalStep: false
            },
            {
              action: "CLICK",
              description: "Tapping message dispatch button",
              targetType: "content_desc",
              targetValue: "Send",
              criticalStep: true
            },
            {
              action: "VERIFY",
              description: "Verifying sent status in conversation layout",
              targetType: "resource_id",
              targetValue: "com.whatsapp:id/message_text",
              criticalStep: false
            }
          ]
        };
      }

      return {
        appName: "WhatsApp",
        packageName: "com.whatsapp",
        estimatedTimeSeconds: 14,
        steps: [
          {
            action: "LAUNCH",
            description: "Launching WhatsApp securely",
            targetType: "package",
            targetValue: "com.whatsapp",
            criticalStep: false
          },
          {
            action: "CLICK",
            description: "Clicking search icon to look up contact",
            targetType: "resource_id",
            targetValue: "com.whatsapp:id/menuitem_search",
            criticalStep: false
          },
          {
            action: "TYPE",
            description: `Searching contact database for: "${contact}"`,
            targetType: "resource_id",
            targetValue: "com.whatsapp:id/search_src_text",
            textToType: contact,
            criticalStep: false
          },
          {
            action: "CLICK",
            description: `Selecting conversation thread with "${contact}"`,
            targetType: "text",
            targetValue: contact,
            criticalStep: false
          },
          {
            action: "TYPE",
            description: `Composing automated payload text`,
            targetType: "resource_id",
            targetValue: "com.whatsapp:id/entry",
            textToType: polishedMsg,
            criticalStep: false
          },
          {
            action: "CLICK",
            description: "Tapping message dispatch button",
            targetType: "content_desc",
            targetValue: "Send",
            criticalStep: true
          },
          {
            action: "VERIFY",
            description: "Verifying sent status in conversation layout",
            targetType: "resource_id",
            targetValue: "com.whatsapp:id/message_text",
            criticalStep: false
          }
        ]
      };
    }

    // 3. YouTube Playback, Controls, Volume
    const isYouTubeCmd = query.includes("youtube");
    const isVolumeCmd = query.includes("volume") || query.includes("sound") || query.includes("louder") || query.includes("quieter") || query.includes("mute") || query.includes("unmute");
    const isPlaybackCmd = query.includes("play") || query.includes("pause") || query.includes("resume") || query.includes("stop") || query.includes("replay") || query.includes("next") || query.includes("previous") || query.includes("skip");

    if (isYouTubeCmd || isVolumeCmd || (isPlaybackCmd && !query.includes("whatsapp"))) {
      let isMute = query.includes("mute") && !query.includes("unmute");
      let isUnmute = query.includes("unmute");
      let isVolumeUp = query.includes("up") || query.includes("increase") || query.includes("louder");
      let isVolumeDown = query.includes("down") || query.includes("decrease") || query.includes("quieter");
      let isSetVolume = (query.includes("set") || query.includes("volume") || query.includes("%")) && query.match(/\d+/) && !isPlaybackCmd;

      if (isMute) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "SYSTEM_VOLUME_MUTE",
              description: "Muting system media stream output",
              targetType: "none",
              targetValue: "MUTE"
            },
            {
              action: "VERIFY",
              description: "Verifying system profile is set to mute",
              targetType: "none",
              targetValue: "MUTED"
            }
          ]
        };
      }

      if (isUnmute) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "SYSTEM_VOLUME_UNMUTE",
              description: "Restoring system media stream output",
              targetType: "none",
              targetValue: "UNMUTE"
            },
            {
              action: "VERIFY",
              description: "Verifying system profile is set to active sound",
              targetType: "none",
              targetValue: "UNMUTED"
            }
          ]
        };
      }

      if (isSetVolume) {
        let volMatch = query.match(/(\d+)/);
        let volPercent = volMatch ? parseInt(volMatch[1]) : 60;
        volPercent = Math.min(100, Math.max(0, volPercent));
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "SYSTEM_VOLUME_SET",
              description: `Setting system media stream volume level to ${volPercent}%`,
              targetType: "none",
              targetValue: volPercent.toString()
            },
            {
              action: "VERIFY",
              description: `Verifying target volume level ${volPercent}% has registered in system profile`,
              targetType: "none",
              targetValue: volPercent.toString()
            }
          ]
        };
      }

      if (isVolumeUp) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "SYSTEM_VOLUME_UP",
              description: "Increasing system media stream volume index by +10%",
              targetType: "none",
              targetValue: "10"
            },
            {
              action: "VERIFY",
              description: "Verifying system ringer/media stream level is updated",
              targetType: "none",
              targetValue: "UP"
            }
          ]
        };
      }

      if (isVolumeDown) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "SYSTEM_VOLUME_DOWN",
              description: "Decreasing system media stream volume index by -10%",
              targetType: "none",
              targetValue: "10"
            },
            {
              action: "VERIFY",
              description: "Verifying system ringer/media stream level is updated",
              targetType: "none",
              targetValue: "DOWN"
            }
          ]
        };
      }

      // Media controls
      let isPause = query.includes("pause");
      let isResume = query.includes("resume");
      let isNext = query.includes("next") || query.includes("skip");
      let isPrevious = query.includes("previous") || query.includes("back");
      let isReplay = query.includes("replay") || query.includes("restart");
      let isStop = query.includes("stop");

      if (isPause) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 5,
          steps: [
            {
              action: "YOUTUBE_MEDIA_CONTROL",
              description: "Sending PAUSE media playback event to YouTube process",
              targetType: "none",
              targetValue: "PAUSE"
            },
            {
              action: "VERIFY",
              description: "Verifying video playback is suspended",
              targetType: "resource_id",
              targetValue: "com.google.android.youtube:id/player_view"
            }
          ]
        };
      }

      if (isResume) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 5,
          steps: [
            {
              action: "YOUTUBE_MEDIA_CONTROL",
              description: "Sending RESUME media playback event to YouTube process",
              targetType: "none",
              targetValue: "RESUME"
            },
            {
              action: "VERIFY",
              description: "Verifying video playback is active and timeline advancing",
              targetType: "resource_id",
              targetValue: "com.google.android.youtube:id/player_view"
            }
          ]
        };
      }

      if (isNext) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 6,
          steps: [
            {
              action: "YOUTUBE_MEDIA_CONTROL",
              description: "Tapping NEXT video in sequence queue",
              targetType: "none",
              targetValue: "NEXT"
            },
            {
              action: "VERIFY",
              description: "Confirming player has initialized next stream",
              targetType: "resource_id",
              targetValue: "com.google.android.youtube:id/player_view"
            }
          ]
        };
      }

      if (isPrevious) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 6,
          steps: [
            {
              action: "YOUTUBE_MEDIA_CONTROL",
              description: "Tapping PREVIOUS video in history queue",
              targetType: "none",
              targetValue: "PREVIOUS"
            },
            {
              action: "VERIFY",
              description: "Confirming player has re-initialized previous stream",
              targetType: "resource_id",
              targetValue: "com.google.android.youtube:id/player_view"
            }
          ]
        };
      }

      if (isReplay) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 6,
          steps: [
            {
              action: "YOUTUBE_MEDIA_CONTROL",
              description: "Resetting media stream back to zero timeline frame",
              targetType: "none",
              targetValue: "REPLAY"
            },
            {
              action: "VERIFY",
              description: "Confirming replay stream started playing",
              targetType: "resource_id",
              targetValue: "com.google.android.youtube:id/player_view"
            }
          ]
        };
      }

      if (isStop) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 5,
          steps: [
            {
              action: "YOUTUBE_MEDIA_CONTROL",
              description: "Stopping YouTube playback and purging media pipeline",
              targetType: "none",
              targetValue: "STOP"
            },
            {
              action: "VERIFY",
              description: "Verifying YouTube player is terminated",
              targetType: "none",
              targetValue: "STOPPED"
            }
          ]
        };
      }

      // Check if open youtube / launch youtube
      const isOpenOnly = query === "open youtube" || query === "launch youtube" || query === "youtube";
      if (isOpenOnly) {
        return {
          appName: "YouTube",
          packageName: "com.google.android.youtube",
          estimatedTimeSeconds: 5,
          steps: [
            {
              action: "LAUNCH",
              description: "Launching official YouTube application",
              targetType: "package",
              targetValue: "com.google.android.youtube"
            },
            {
              action: "VERIFY",
              description: "Verifying YouTube home screen",
              targetType: "resource_id",
              targetValue: "com.google.android.youtube:id/home_feed_container"
            }
          ]
        };
      }

      // Default to Search and playback
      let videoQuery = "coding lofi beats";
      if (query.includes("play ")) {
        videoQuery = query.substring(query.indexOf("play ") + 5);
        if (videoQuery.includes(" on youtube")) {
          videoQuery = videoQuery.replace(" on youtube", "");
        }
      } else if (query.includes("youtube ")) {
        videoQuery = query.substring(query.indexOf("youtube ") + 8);
      } else if (query.includes("search for ")) {
        videoQuery = query.substring(query.indexOf("search for ") + 11);
      } else if (query.includes("search ")) {
        videoQuery = query.substring(query.indexOf("search ") + 7);
      }

      return {
        appName: "YouTube",
        packageName: "com.google.android.youtube",
        estimatedTimeSeconds: 12,
        steps: [
          {
            action: "LAUNCH",
            description: "Launching official YouTube application",
            targetType: "package",
            targetValue: "com.google.android.youtube"
          },
          {
            action: "WAIT",
            description: "Waiting for YouTube application to initialize completely",
            targetType: "none",
            targetValue: "1500"
          },
          {
            action: "CLICK",
            description: "Tapping YouTube global search tool",
            targetType: "content_desc",
            targetValue: "Search"
          },
          {
            action: "VERIFY",
            description: "Verifying search input field received focus",
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/search_edit_text"
          },
          {
            action: "CLICK",
            description: "Clearing prior search box entries",
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/search_edit_text"
          },
          {
            action: "TYPE",
            description: `Entering video search query: "${videoQuery}"`,
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/search_edit_text",
            textToType: videoQuery
          },
          {
            action: "VERIFY",
            description: `Verifying exact search query matches input: "${videoQuery}"`,
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/search_edit_text",
            textToType: videoQuery
          },
          {
            action: "CLICK",
            description: "Confirming suggestions and submitting query search",
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/text"
          },
          {
            action: "WAIT",
            description: "Waiting for search results page to load",
            targetType: "none",
            targetValue: "2000"
          },
          {
            action: "CLICK",
            description: "Selecting highest-confidence standard video result (skipping ads & shorts)",
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/video_title"
          },
          {
            action: "VERIFY",
            description: "Verifying video player is visible, active, and advancing",
            targetType: "resource_id",
            targetValue: "com.google.android.youtube:id/player_view"
          }
        ]
      };
    }

    // 4. Chrome Search or open URL
    if (query.includes("chrome") || query.includes("google") || query.includes("search") || query.includes("browse") || query.includes("find out") || query.includes("website") || query.includes("open http")) {
      let searchTerm = "cats";
      if (query.includes("search for ")) {
        searchTerm = query.substring(query.indexOf("search for ") + 11);
      } else if (query.includes("search ")) {
        searchTerm = query.substring(query.indexOf("search ") + 7);
      } else if (query.includes("google ")) {
        searchTerm = query.substring(query.indexOf("google ") + 7);
      } else {
        searchTerm = prompt;
      }
      
      const isUrl = searchTerm.startsWith("http") || searchTerm.includes(".com") || searchTerm.includes(".org") || searchTerm.includes(".net") || searchTerm.includes(".io");
      const actionType = isUrl ? "CHROME_OPEN_URL" : "CHROME_SEARCH";
      const desc = isUrl ? `Opening website URL: ${searchTerm}` : `Searching Google Chrome for: "${searchTerm}"`;

      return {
        appName: "Google Chrome",
        packageName: "com.android.chrome",
        estimatedTimeSeconds: 4,
        steps: [
          {
            action: actionType,
            description: desc,
            targetType: "none",
            targetValue: searchTerm,
            criticalStep: false
          }
        ]
      };
    }

    // 5. Phone Call or Dialer
    if (query.includes("call") || query.includes("dial") || query.includes("phone")) {
      let targetNum = "123456789";
      const digits = query.match(/\d+/);
      if (digits) {
        targetNum = digits[0];
      } else if (query.includes("call ")) {
        targetNum = query.substring(query.indexOf("call ") + 5).trim();
      }
      
      const isDial = query.includes("dial");
      const actionType = isDial ? "PHONE_DIAL" : "PHONE_CALL";
      const desc = isDial ? `Opening dialer with pre-filled number: ${targetNum}` : `Initiating native on-device phone call to: ${targetNum}`;

      return {
        appName: "Phone Dialer",
        packageName: "com.android.server.telecom",
        estimatedTimeSeconds: 5,
        steps: [
          {
            action: actionType,
            description: desc,
            targetType: "none",
            targetValue: targetNum,
            criticalStep: true
          }
        ]
      };
    }

    // 6. Settings
    if (query.includes("settings") || query.includes("wifi") || query.includes("wi-fi") || query.includes("bluetooth") || query.includes("bt") || query.includes("display") || query.includes("brightness") || query.includes("screen") || query.includes("sound") || query.includes("volume") || query.includes("ringer") || query.includes("accessibility") || query.includes("battery") || query.includes("location") || query.includes("gps")) {
      let target = "main";
      if (query.includes("wifi") || query.includes("wi-fi") || query.includes("internet")) target = "wifi";
      else if (query.includes("bluetooth") || query.includes("bt")) target = "bluetooth";
      else if (query.includes("display") || query.includes("brightness") || query.includes("screen")) target = "display";
      else if (query.includes("sound") || query.includes("volume") || query.includes("ringer")) target = "sound";
      else if (query.includes("accessibility")) target = "accessibility";
      else if (query.includes("battery") || query.includes("power")) target = "battery";
      else if (query.includes("location") || query.includes("gps")) target = "location";

      return {
        appName: "Settings",
        packageName: "com.android.settings",
        estimatedTimeSeconds: 4,
        steps: [
          {
            action: "OPEN_SETTINGS",
            description: `Opening Android Settings page: ${target.toUpperCase()}`,
            targetType: "none",
            targetValue: target,
            criticalStep: false
          }
        ]
      };
    }

    // 7. Alarms and Reminders (Consolidated using AlarmReminderParser)
    const isAlarm = query.includes("alarm") || query.includes("wake me up") || query.includes("wake up") || query.includes("snooze");
    const isReminder = query.includes("reminder") || query.includes("remind");

    if (isAlarm || isReminder) {
      const parsed = AlarmReminderParser.parse(prompt);
      const activeProfile = RealDeviceLearningEngine.getActiveDeviceProfile();
      const manufacturer = (activeProfile?.manufacturer || "google").toLowerCase();
      
      let clockPackage = "com.google.android.deskclock";
      if (manufacturer.includes("samsung")) clockPackage = "com.sec.android.app.clockpackage";
      else if (manufacturer.includes("xiaomi")) clockPackage = "com.miui.clock";
      else if (manufacturer.includes("oneplus")) clockPackage = "com.oneplus.deskclock";
      else if (manufacturer.includes("oppo")) clockPackage = "com.coloros.alarmclock";
      else if (manufacturer.includes("vivo")) clockPackage = "com.android.deskclock";

      if (parsed.type === 'alarm') {
        let actionStep: AutomationStep;
        if (parsed.action === 'SET') {
          actionStep = {
            action: "SET_ALARM",
            description: `Setting system alarm for ${parsed.time} using native Intent (AlarmClock.ACTION_SET_ALARM)`,
            targetType: "none",
            targetValue: `${parsed.time}|${parsed.label}|${parsed.repeatDays.join(",")}`,
            textToType: parsed.label,
            criticalStep: true
          };
        } else if (parsed.action === 'CANCEL') {
          actionStep = {
            action: "DISMISS_ALARM",
            description: `Dismissing/Cancelling alarm for ${parsed.targetAlarmTime || parsed.time} using AlarmClock.ACTION_DISMISS_ALARM`,
            targetType: "none",
            targetValue: parsed.targetAlarmTime || parsed.time,
            criticalStep: true
          };
        } else if (parsed.action === 'DELETE_ALL') {
          actionStep = {
            action: "DISMISS_ALARM",
            description: "Deleting all configured alarms from system clock database",
            targetType: "none",
            targetValue: "ALL",
            criticalStep: true
          };
        } else if (parsed.action === 'SHOW') {
          actionStep = {
            action: "LIST_ALARMS",
            description: "Showing all alarms using AlarmClock.ACTION_SHOW_ALARMS",
            targetType: "none",
            targetValue: "",
            criticalStep: true
          };
        } else if (parsed.action === 'SNOOZE') {
          actionStep = {
            action: "DISMISS_ALARM",
            description: "Snoozing the active ringing alarm using system overlay trigger",
            targetType: "none",
            targetValue: "SNOOZE",
            criticalStep: true
          };
        } else if (parsed.action === 'DISABLE') {
          actionStep = {
            action: "DISMISS_ALARM",
            description: `Disabling alarm for ${parsed.targetAlarmTime || parsed.time}`,
            targetType: "none",
            targetValue: `DISABLE|${parsed.targetAlarmTime || parsed.time}`,
            criticalStep: true
          };
        } else {
          // ENABLE
          actionStep = {
            action: "SET_ALARM",
            description: `Enabling alarm for ${parsed.targetAlarmTime || parsed.time}`,
            targetType: "none",
            targetValue: `ENABLE|${parsed.targetAlarmTime || parsed.time}`,
            criticalStep: true
          };
        }

        return {
          appName: "Clock",
          packageName: clockPackage,
          estimatedTimeSeconds: 2,
          steps: [actionStep]
        };
      } else {
        // Reminder
        let actionStep: AutomationStep;
        if (parsed.action === 'CANCEL') {
          actionStep = {
            action: "DELETE_REMINDER",
            description: `Deleting reminder matching query: "${parsed.label}"`,
            targetType: "none",
            targetValue: parsed.label,
            criticalStep: true
          };
        } else if (parsed.action === 'DELETE_ALL') {
          actionStep = {
            action: "DELETE_REMINDER",
            description: "Deleting all active reminders from database",
            targetType: "none",
            targetValue: "ALL",
            criticalStep: true
          };
        } else {
          // CREATE / SET
          actionStep = {
            action: "CREATE_REMINDER",
            description: `Creating reminder: "${parsed.label}" for ${parsed.time} (${parsed.date})`,
            targetType: "none",
            targetValue: `${parsed.label}|${parsed.repeatPattern}|${parsed.time}|${parsed.date}`,
            criticalStep: true
          };
        }

        return {
          appName: "Reminders",
          packageName: "com.tosify.aiagent",
          estimatedTimeSeconds: 3,
          steps: [actionStep]
        };
      }
    }

    // 9. Calendar / Schedule
    if (query.includes("calendar") || query.includes("schedule") || query.includes("meeting") || query.includes("appointment") || query.includes("dentist")) {
      let title = "Meeting";
      let date = "today";
      let startTime = "14:00";
      let endTime = "15:00";

      if (query.includes("dentist")) {
        title = "Dentist Appointment";
      } else if (query.includes("meeting")) {
        title = "Meeting";
      } else {
        title = "Calendar Event";
      }

      if (query.includes("tomorrow")) {
        date = "tomorrow";
      } else if (query.includes("friday")) {
        date = "Friday";
      } else if (query.includes("monday")) {
        date = "Monday";
      }

      const timeMatch = query.match(/at\s+(\d+)\s*(pm|am)?/i);
      if (timeMatch) {
        let h = parseInt(timeMatch[1]);
        const ampm = timeMatch[2];
        if (ampm && ampm.toLowerCase() === "pm" && h < 12) h += 12;
        startTime = `${String(h).padStart(2, '0')}:00`;
        endTime = `${String(h + 1).padStart(2, '0')}:00`;
      }

      if (query.includes("move") || query.includes("postpone") || query.includes("change") || query.includes("shift")) {
        let searchTitle = title;
        if (query.includes("dentist")) searchTitle = "Dentist Appointment";
        let newDate = "Friday";
        if (query.includes("friday")) newDate = "Friday";
        else if (query.includes("tomorrow")) newDate = "tomorrow";
        return {
          appName: "Calendar",
          packageName: "com.tosify.aiagent",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "UPDATE_EVENT",
              description: `Moving appointment to ${newDate}`,
              targetType: "none",
              targetValue: `${searchTitle}|${searchTitle}|${newDate}|${startTime}|${endTime}`,
              criticalStep: false
            }
          ]
        };
      } else if (query.includes("delete") || query.includes("remove") || query.includes("cancel")) {
        let searchTitle = title;
        if (query.includes("dentist")) searchTitle = "Dentist Appointment";
        return {
          appName: "Calendar",
          packageName: "com.tosify.aiagent",
          estimatedTimeSeconds: 3,
          steps: [
            {
              action: "DELETE_EVENT",
              description: `Canceling appointment: "${searchTitle}"`,
              targetType: "none",
              targetValue: searchTitle,
              criticalStep: false
            }
          ]
        };
      } else {
        return {
          appName: "Calendar",
          packageName: "com.tosify.aiagent",
          estimatedTimeSeconds: 4,
          steps: [
            {
              action: "CREATE_EVENT",
              description: `Scheduling: "${title}" at ${startTime}`,
              targetType: "none",
              targetValue: `${title}|${date}|${startTime}|${endTime}|Scheduled via voice/chat`,
              criticalStep: false
            }
          ]
        };
      }
    }

    // 10. System hardware toggles
    if (query.includes("flashlight") || query.includes("torch") || query.includes("silent") || query.includes("mute") || query.includes("ringer") || query.includes("vibrate") || query.includes("dnd") || query.includes("do not disturb") || query.includes("bluetooth") || query.includes("wifi") || query.includes("wi-fi")) {
      if (query.includes("flashlight") || query.includes("torch")) {
        const state = parseStatePolarity(query);
        return {
          appName: "System",
          packageName: "com.android.systemui",
          estimatedTimeSeconds: 3,
          steps: [
            {
              action: "SYSTEM_FLASHLIGHT",
              description: `Toggling camera flashlight ${state.toUpperCase()}`,
              targetType: "none",
              targetValue: state,
              criticalStep: false
            }
          ]
        };
      } else if (query.includes("wifi") || query.includes("wi-fi")) {
        const state = parseStatePolarity(query);
        return {
          appName: "System",
          packageName: "com.android.systemui",
          estimatedTimeSeconds: 3,
          steps: [
            {
              action: "SYSTEM_WIFI",
              description: `Toggling device Wi-Fi ${state.toUpperCase()}`,
              targetType: "none",
              targetValue: state,
              criticalStep: false
            }
          ]
        };
      } else if (query.includes("bluetooth") || query.includes("bt")) {
        const state = parseStatePolarity(query);
        return {
          appName: "System",
          packageName: "com.android.systemui",
          estimatedTimeSeconds: 3,
          steps: [
            {
              action: "SYSTEM_BLUETOOTH",
              description: `Toggling device Bluetooth ${state.toUpperCase()}`,
              targetType: "none",
              targetValue: state,
              criticalStep: false
            }
          ]
        };
      } else if (query.includes("silent") || query.includes("mute") || query.includes("ringer") || query.includes("vibrate")) {
        let mode = "silent";
        if (query.includes("normal") || query.includes("loud") || query.includes("ring")) mode = "normal";
        else if (query.includes("vibrate")) mode = "vibrate";
        return {
          appName: "System",
          packageName: "com.android.systemui",
          estimatedTimeSeconds: 3,
          steps: [
            {
              action: "SYSTEM_RINGER",
              description: `Setting device ringer mode to ${mode.toUpperCase()}`,
              targetType: "none",
              targetValue: mode,
              criticalStep: false
            }
          ]
        };
      } else {
        const state = parseStatePolarity(query);
        return {
          appName: "System",
          packageName: "com.android.systemui",
          estimatedTimeSeconds: 3,
          steps: [
            {
              action: "SYSTEM_DND",
              description: `Toggling Do Not Disturb mode ${state.toUpperCase()}`,
              targetType: "none",
              targetValue: state,
              criticalStep: false
            }
          ]
        };
      }
    }

    // Default to null to let server planner handle complex commands (if online)
    return null;
  }
};
