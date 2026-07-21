import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

// Custom CORS middleware to allow the standalone Android APK (local assets file:/// protocol) to query API endpoints
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

const PORT = 3000;

// API routes first
app.get("/api/health", (req, res) => {
  const hasKey = !!process.env.GEMINI_API_KEY && 
                 process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY" && 
                 process.env.GEMINI_API_KEY.trim() !== "";
  res.json({
    status: "ok",
    hasApiKey: hasKey,
    timestamp: new Date().toISOString()
  });
});

app.post("/api/keys/test", async (req, res) => {
  const { provider, apiKey, customEndpoint, customModel } = req.body;
  if (!provider || !apiKey) {
    return res.status(400).json({ error: "Missing provider or apiKey parameter" });
  }

  try {
    if (provider === "gemini") {
      const ai = new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
      // Perform a minimal check using generateContent
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: "Return the exact word: Connected"
      });
      if (response.text) {
        return res.json({ status: "Connected" });
      } else {
        throw new Error("No response content from model verification");
      }
    } else if (provider === "openai") {
      const response = await fetch("https://api.openai.com/v1/models", {
        headers: {
          "Authorization": `Bearer ${apiKey}`
        }
      });
      if (response.status === 200) {
        return res.json({ status: "Connected" });
      } else if (response.status === 401 || response.status === 403) {
        return res.json({ status: "Invalid Key" });
      } else {
        return res.json({ status: "Network Error", error: `Received status ${response.status} from OpenAI` });
      }
    } else if (provider === "claude") {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-20241022",
          max_tokens: 1,
          messages: [{ role: "user", content: "ping" }]
        })
      });
      if (response.status === 200 || response.status === 400) {
        return res.json({ status: "Connected" });
      } else if (response.status === 401 || response.status === 403) {
        return res.json({ status: "Invalid Key" });
      } else {
        return res.json({ status: "Network Error", error: `Received status ${response.status} from Anthropic` });
      }
    } else if (provider === "custom") {
      const endpoint = customEndpoint || "https://api.together.xyz/v1";
      const response = await fetch(`${endpoint}/models`, {
        headers: {
          "Authorization": `Bearer ${apiKey}`
        }
      });
      if (response.status === 200) {
        return res.json({ status: "Connected" });
      } else if (response.status === 401 || response.status === 403) {
        return res.json({ status: "Invalid Key" });
      } else {
        const rootResponse = await fetch(endpoint, {
          headers: {
            "Authorization": `Bearer ${apiKey}`
          }
        });
        if (rootResponse.status >= 200 && rootResponse.status < 500) {
          return res.json({ status: "Connected" });
        } else {
          return res.json({ status: "Network Error", error: `Service returned status ${rootResponse.status}` });
        }
      }
    } else {
      return res.status(400).json({ error: "Unsupported provider" });
    }
  } catch (error: any) {
    console.error("API Key Test Error:", error);
    if (error.message?.includes("API_KEY_INVALID") || error.message?.includes("invalid") || error.message?.includes("unauthorized") || error.message?.includes("401") || error.message?.includes("403")) {
      return res.json({ status: "Invalid Key", error: error.message });
    }
    return res.json({ status: "Network Error", error: error.message || "Failed to establish socket connection to testing target." });
  }
});

function routeIntentHeuristically(prompt: string): {
  executor: string;
  ambiguous: boolean;
  clarificationQuestion: string;
  confidence: number;
  reasoning: string;
} {
  const query = prompt.trim().toLowerCase();

  // Handle ambiguous cases first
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

  if (query.startsWith("set") && !query.includes("alarm") && !query.includes("reminder") && !query.includes("setting") && !query.includes("wifi") && !query.includes("bluetooth") && !query.includes("volume") && !query.includes("brightness")) {
    return {
      executor: "Unknown",
      ambiguous: true,
      clarificationQuestion: "Would you like to set an alarm, configure a reminder, or adjust system settings?",
      confidence: 0.85,
      reasoning: "Ambiguous 'set' command without a clear target object."
    };
  }

  // Exact Match for "Open [App Name]"
  // Open YouTube... -> YouTubeExecutor
  if (query.startsWith("open youtube") || query.startsWith("launch youtube") || query.startsWith("start youtube")) {
    return {
      executor: "YouTubeExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 1.0,
      reasoning: "Explicit 'Open' command targeting YouTube."
    };
  }

  // Open WhatsApp... -> WhatsAppExecutor
  if (query.startsWith("open whatsapp") || query.startsWith("launch whatsapp") || query.startsWith("start whatsapp")) {
    return {
      executor: "WhatsAppExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 1.0,
      reasoning: "Explicit 'Open' command targeting WhatsApp."
    };
  }

  // Open Chrome... -> BrowserExecutor
  if (query.startsWith("open chrome") || query.startsWith("launch chrome") || query.startsWith("open browser") || query.startsWith("open google chrome")) {
    return {
      executor: "BrowserExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 1.0,
      reasoning: "Explicit 'Open' command targeting Google Chrome browser."
    };
  }

  // Open Phone... -> PhoneExecutor
  if (query.startsWith("open phone") || query.startsWith("open dialer") || query.startsWith("open contacts")) {
    return {
      executor: "PhoneExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 1.0,
      reasoning: "Explicit 'Open' command targeting the Phone Dialer / Contacts."
    };
  }

  // Open Settings... -> SettingsExecutor
  if (query.startsWith("open settings") || query.startsWith("launch settings") || query.startsWith("start settings") || query.startsWith("open android settings")) {
    return {
      executor: "SettingsExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 1.0,
      reasoning: "Explicit 'Open' command targeting Android Settings."
    };
  }

  // Now, general intent matching (not depending solely on "Open")

  // AlarmExecutor
  if (query.includes("alarm") || query.includes("wake me up") || query.includes("set alarm") || query.startsWith("alarm for")) {
    return {
      executor: "AlarmExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.95,
      reasoning: "Detected alarm scheduling or clock control keywords."
    };
  }

  // SystemExecutor: Turn on/off Wi-Fi, Bluetooth, Flashlight...
  if (
    query.includes("flashlight") || query.includes("torch") ||
    query.includes("wifi") || query.includes("wi-fi") ||
    query.includes("bluetooth") || query.includes("bt") ||
    query.includes("ringer") || query.includes("vibrate") ||
    query.includes("silent mode") || query.includes("mute") ||
    query.includes("dnd") || query.includes("do not disturb")
  ) {
    if (query.includes("settings")) {
      return {
        executor: "SettingsExecutor",
        ambiguous: false,
        clarificationQuestion: "",
        confidence: 0.9,
        reasoning: "Settings keyword override over system toggles."
      };
    }
    return {
      executor: "SystemExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.95,
      reasoning: "Detected local system control or hardware state modification."
    };
  }

  // MediaExecutor: Play music...
  if (query.includes("play music") || query.includes("play song") || query.includes("music player") || query.includes("audio player")) {
    return {
      executor: "MediaExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.95,
      reasoning: "Intent is explicitly to play music/audio using media frameworks."
    };
  }

  // YouTubeExecutor
  if (query.includes("youtube") || query.includes("play video") || query.includes("watch video") || query.startsWith("play ")) {
    return {
      executor: "YouTubeExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.9,
      reasoning: "Detected video streaming or YouTube content query."
    };
  }

  // WhatsAppExecutor
  if (query.includes("whatsapp") || query.includes("message") || query.includes("text") || query.includes("chat")) {
    return {
      executor: "WhatsAppExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.9,
      reasoning: "Detected chat/messaging application dispatch request."
    };
  }

  // BrowserExecutor
  if (query.includes("chrome") || query.includes("google") || query.includes("search") || query.includes("browse") || query.includes("find out") || query.includes("website") || query.includes("open http")) {
    return {
      executor: "BrowserExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.9,
      reasoning: "Detected internet query or Chrome search parameters."
    };
  }

  // PhoneExecutor
  if (query.includes("call") || query.includes("dial") || query.includes("phone")) {
    return {
      executor: "PhoneExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.9,
      reasoning: "Detected direct cellular call or phone dial pad query."
    };
  }

  // SettingsExecutor
  if (query.includes("settings")) {
    return {
      executor: "SettingsExecutor",
      ambiguous: false,
      clarificationQuestion: "",
      confidence: 0.9,
      reasoning: "Detected request to open device settings."
    };
  }

  // Default / Unknown Fallback
  return {
    executor: "SystemExecutor",
    ambiguous: false,
    clarificationQuestion: "",
    confidence: 0.5,
    reasoning: "No highly specific matching signatures found; falling back to default SystemExecutor."
  };
}

app.post("/api/conversation/classify", async (req, res) => {
  const {
    prompt,
    provider = "gemini",
    apiKeySource = "builtin",
    customApiKey,
    customEndpoint,
    customModel,
    reminders = [],
    events = [],
    memories = [],
    currentTime = ""
  } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Missing prompt" });
  }

  const query = prompt.trim().toLowerCase();

  // HEURISTIC CHECK FIRST
  // Match exact common greetings and casual chat questions
  const conversationGreetings = [
    "hi", "hello", "hey", "assalamu alaikum", "wa alaikum assalam",
    "good morning", "good afternoon", "good evening", "thank you",
    "thanks", "you're welcome", "no problem", "how are you?", "how are you",
    "who are you?", "who are you", "what can you do?", "what can you do",
    "tell me a joke", "tell me a joke.", "explain ai", "explain ai.",
    "help me", "help me.", "who made you", "who created you"
  ];

  const isExactHeuristic = conversationGreetings.some(g => {
    // exact match or prompt starts with greeting followed by punctuation
    const normalizedG = g.replace(/[?.!,]/g, "").trim();
    const normalizedPrompt = query.replace(/[?.!,]/g, "").trim();
    return normalizedPrompt === normalizedG;
  });

  const serverHasKey = !!process.env.GEMINI_API_KEY && 
                       process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY" && 
                       process.env.GEMINI_API_KEY.trim() !== "";
  const isCustomKeyRun = apiKeySource === "custom" && customApiKey && customApiKey.trim() !== "";
  const canUseGemini = (provider === "gemini" && serverHasKey) || isCustomKeyRun;

  const classificationSystemInstruction = `You are a consumer-grade personal assistant named Toseef AI Agent running on the user's Android phone.
Your job is to classify the user's message into either "conversation" mode or "automation" mode, and if it's "conversation" mode, provide a friendly, professional, natural, and helpful response.

CLASSIFICATION RULES:
- "automation" mode: Any message that asks to perform a specific action, trigger a phone function, control an app, or CREATE, MODIFY, DELETE, SNOOZE, POSTPONE, or CANCEL reminders or calendar events.
  Examples of "automation": "Open YouTube", "Open WhatsApp", "Call Ahmed", "Send a message", "Set an alarm for 7 AM", "Remind me to call Dad tomorrow at 8 PM", "Snooze this reminder for 10 minutes", "Move my dentist appointment to Friday", "Schedule a meeting tomorrow at 2 PM", "delete reminder groceries", "Good morning", "Good night".
- "conversation" mode: Greetings, thanks, polite check-ins, casual conversation, questions about yourself, general factual questions, explanations, OR inquiries about current reminders, calendar events, schedules, or memories (e.g. asking "What's on my schedule today?", "Am I free after 5 PM?", "What was I supposed to buy?").
  Examples of "conversation": "Hi", "How are you?", "Who are you?", "Tell me a joke", "What's on my schedule today?", "Am I free after 5 PM?", "What reminders do I have tomorrow?", "What was I supposed to buy?", "Help me", "Thank you".

=== LIVE USER CONTEXT ===
- Current Local Time: ${currentTime || new Date().toLocaleString()}
- User's Active Reminders: ${JSON.stringify(reminders)}
- User's Calendar Schedule (Events): ${JSON.stringify(events)}
- User's AI Memory (Saved Notes): ${JSON.stringify(memories)}

=== CONVERSATION RESPONSE GUIDELINES ===
- When responding in "conversation" mode to inquiries about reminders, schedule, or memory, read the provided === LIVE USER CONTEXT === carefully to give a 100% accurate, precise, and helpful response.
- Do NOT make up, simulate, or mock any data. Only refer to what is present in the context.
- If the user asks if they are free after a certain time, check if there are any events scheduled after that time.
- If the context is empty, say so politely (e.g. "You don't have any reminders scheduled today!").

You MUST return a JSON object conforming exactly to this schema:
{
  "mode": "conversation" | "automation",
  "response": "friendly conversational response text (ONLY if mode is 'conversation', otherwise leave empty or null)"
}

Keep conversational responses polite, warm, natural, and concise. Avoid technical language.`;

  if (canUseGemini) {
    try {
      const keyToUse = isCustomKeyRun ? customApiKey : process.env.GEMINI_API_KEY;
      const ai = new GoogleGenAI({
        apiKey: keyToUse,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Classify this user message: "${prompt}"`,
        config: {
          systemInstruction: classificationSystemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: ["mode", "response"],
            properties: {
              mode: { type: Type.STRING },
              response: { type: Type.STRING }
            }
          }
        }
      });

      const text = response.text;
      if (text) {
        const result = JSON.parse(text);
        console.log(`[ConversationClassifier] Mode: ${result.mode}`);
        return res.json(result);
      }
    } catch (err) {
      console.error("[ConversationClassifier] Gemini classification failed, falling back to heuristic:", err);
    }
  }

  // HEURISTIC FALLBACK IF GEMINI IS NOT RUNNING OR FAILS
  if (isExactHeuristic) {
    let responseText = "Hello! How can I help you today?";
    const normalizedPrompt = query.replace(/[?.!,]/g, "").trim();

    if (normalizedPrompt === "hi" || normalizedPrompt === "hello" || normalizedPrompt === "hey") {
      responseText = "Hello! I am your personal assistant. How can I help you today?";
    } else if (normalizedPrompt === "assalamu alaikum") {
      responseText = "Wa Alaikum Assalam! How can I assist you today?";
    } else if (normalizedPrompt === "wa alaikum assalam") {
      responseText = "Hello! How can I assist you today?";
    } else if (normalizedPrompt.includes("morning")) {
      responseText = "Good morning! I hope you have a wonderful day. What can I do for you?";
    } else if (normalizedPrompt.includes("thank you") || normalizedPrompt === "thanks") {
      responseText = "You are very welcome! Let me know if there's anything else I can do.";
    } else if (normalizedPrompt.includes("you're welcome") || normalizedPrompt.includes("welcome")) {
      responseText = "My pleasure! Feel free to ask if you need anything else.";
    } else if (normalizedPrompt.includes("how are you")) {
      responseText = "I'm doing great, thank you for asking! How are you doing today?";
    } else if (normalizedPrompt.includes("who are you") || normalizedPrompt.includes("who made you") || normalizedPrompt.includes("who created you")) {
      responseText = "I am your personal AI assistant, designed to help make tasks on your phone easier and automated.";
    } else if (normalizedPrompt.includes("what can you do")) {
      responseText = "I can help you open apps, send WhatsApp messages, make phone calls, set alarms, toggle system settings like Wi-Fi or Flashlight, and chat with you!";
    } else if (normalizedPrompt.includes("joke")) {
      responseText = "Why don't programmers like nature? It has too many bugs!";
    } else if (normalizedPrompt.includes("explain ai")) {
      responseText = "Artificial Intelligence, or AI, is when computer programs are designed to think, learn, and assist like humans do.";
    } else if (normalizedPrompt.includes("help me")) {
      responseText = "Of course! Tell me what you need, and I'll do my best to help you.";
    }

    return res.json({
      mode: "conversation",
      response: responseText
    });
  }

  // Default to automation mode if not matched by heuristic and no LLM is available
  return res.json({
    mode: "automation",
    response: ""
  });
});

app.post("/api/intent/route", async (req, res) => {
  const { 
    prompt, 
    provider = "gemini", 
    apiKeySource = "builtin", 
    customApiKey,
    customEndpoint,
    customModel
  } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Missing prompt" });
  }

  console.log(`[IntentRouter] Received routing request for prompt: "${prompt}"`);

  const routingSystemInstruction = `You are the Tosify AI Agent Intent Router running on an Android phone.
Analyze the user's spoken or typed prompt and map it to the correct Feature Executor.

The available Feature Executors are:
1. YouTubeExecutor: For opening YouTube, playing videos, watching content on YouTube.
2. WhatsAppExecutor: For opening WhatsApp, sending/composing WhatsApp messages, making WhatsApp voice or video calls.
3. BrowserExecutor: For opening Chrome, performing web searches, navigating to URLs.
4. PhoneExecutor: For opening the phone dialer, dialing numbers, or making phone calls.
5. SettingsExecutor: For opening Settings, opening Wi-Fi/Bluetooth/Display/Sound/Battery settings pages.
6. AlarmExecutor: For setting alarms, listing alarms, and dismissing ringing alarms.
7. SystemExecutor: For toggling system-level states like Flashlight, Wi-Fi on/off, Bluetooth on/off, Ringer mode (silent, vibrate, normal), and Do Not Disturb (DND).
8. MediaExecutor: For playing music, local audio files, or controlling background audio playback.

=== ROUTING RULES ===
- The keyword "Open" is a strong routing indicator. When followed by an app name, immediately route to that app's executor (e.g., "Open YouTube" -> YouTubeExecutor, "Open WhatsApp" -> WhatsAppExecutor, "Open Settings" -> SettingsExecutor, "Open Chrome" -> BrowserExecutor, "Open Phone" -> PhoneExecutor).
- Do not depend solely on "Open." Commands like "Set an alarm for 7 AM" should go to AlarmExecutor, and "Turn on Bluetooth" should go to SystemExecutor.
- If the app or feature requested is ambiguous (e.g. user just says "Open", "Play", "Turn on", "Message Ahmed" but there are multiple ways, or the command lacks target objects), set ambiguous: true and ask a short, natural, polite clarification question. Do not execute or formulate plans.

You MUST return a JSON object conforming exactly to this schema.`;

  const isCustomKeyRun = apiKeySource === "custom" && customApiKey && customApiKey.trim() !== "";
  const serverHasKey = !!process.env.GEMINI_API_KEY && 
                       process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY" && 
                       process.env.GEMINI_API_KEY.trim() !== "";
  const canUseBuiltinGemini = provider === "gemini" && serverHasKey;

  if (!isCustomKeyRun && !canUseBuiltinGemini) {
    const heuristicResult = routeIntentHeuristically(prompt);
    console.log(`[IntentRouter] [Heuristic] Selected Executor: ${heuristicResult.executor} (Ambiguous: ${heuristicResult.ambiguous})`);
    return res.json(heuristicResult);
  }

  try {
    if (provider === "gemini") {
      const keyToUse = isCustomKeyRun ? customApiKey : process.env.GEMINI_API_KEY;
      const ai = new GoogleGenAI({
        apiKey: keyToUse,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Route this user command: "${prompt}"`,
        config: {
          systemInstruction: routingSystemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: ["executor", "ambiguous", "clarificationQuestion", "confidence", "reasoning"],
            properties: {
              executor: { type: Type.STRING },
              ambiguous: { type: Type.BOOLEAN },
              clarificationQuestion: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              reasoning: { type: Type.STRING }
            }
          }
        }
      });

      const text = response.text;
      if (text) {
        const result = JSON.parse(text);
        console.log(`[IntentRouter] [Gemini] Selected Executor: ${result.executor} (Ambiguous: ${result.ambiguous})`);
        return res.json(result);
      } else {
        throw new Error("Empty response from Gemini Intent Router");
      }
    } else {
      const heuristicResult = routeIntentHeuristically(prompt);
      console.log(`[IntentRouter] [Heuristic-Fallback] Selected Executor: ${heuristicResult.executor}`);
      return res.json(heuristicResult);
    }
  } catch (error: any) {
    console.error("[IntentRouter] Error running AI router, falling back to heuristic:", error);
    const heuristicResult = routeIntentHeuristically(prompt);
    return res.json(heuristicResult);
  }
});

app.post("/api/gemini/plan", async (req, res) => {
  const { 
    prompt, 
    provider = "gemini", 
    apiKeySource = "builtin", 
    customApiKey,
    customEndpoint,
    customModel
  } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Missing prompt" });
  }

  const systemInstruction = `You are the Tosify AI Agent task planner running on an Android device.
Translate the user's spoken or typed request into an autonomous mobile UI execution plan.
Your plan consists of an array of technical agent actions that can be executed via the Android AccessibilityService and on-device Native Feature Executors.

The available actions are:
1. LAUNCH: launch a specific app package
2. CLICK: click on a UI element (finding it by text, resource ID, content description, or coordinates)
3. TYPE: type text into a focused field
4. SCROLL: scroll the screen (up, down)
5. WAIT: wait for a condition or short duration
6. VERIFY: verify an expected UI element is visible
7. CHROME_SEARCH: Perform web search in Google Chrome. targetValue is search query string.
8. CHROME_OPEN_URL: Open specific website URL in Google Chrome. targetValue is the URL.
9. PHONE_CALL: Make a direct phone call. targetValue is phone number.
10. PHONE_DIAL: Open dial pad. targetValue is pre-filled phone number.
11. PHONE_OPEN: Open Phone app / Contacts list.
12. OPEN_SETTINGS: Open Android Settings page. targetValue can be specific settings sub-page ("wifi", "bluetooth", "display", "sound", "accessibility", "location", "apps", "battery", "dnd", "date", or "main").
13. SET_ALARM: Set alarm. targetValue is time string (e.g. "07:30", "18:45"), textToType is optional message label.
14. LIST_ALARMS: Open clock app and show all alarms.
15. DISMISS_ALARM: Stop/dismiss ringing alarm.
16. CREATE_REMINDER: Create reminder. targetValue is "title|description|time" (e.g., "Buy Milk|Get milk from store|18:00").
17. UPDATE_REMINDER: Update reminder. targetValue is "query|newTitle|newDescription|newTime" (e.g., "Buy Milk|Buy Whole Milk|Get organic whole milk|18:30").
18. DELETE_REMINDER: Delete reminder. targetValue is search query of reminder to delete (e.g., "Buy Milk").
19. CREATE_EVENT: Create a calendar appointment or event. targetValue is "title|date|startTime|endTime|description" (e.g., "Dentist Appointment|2026-07-21|14:00|15:00|Annual checkup").
20. UPDATE_EVENT: Update or move a calendar event. targetValue is "query|newTitle|newDate|newStartTime|newEndTime" (e.g., "Dentist Appointment|Dentist Appointment|Friday|16:00|17:00").
21. DELETE_EVENT: Cancel or delete a calendar event. targetValue is the title search query of the event to delete.
22. SYSTEM_FLASHLIGHT: Toggle flashlight. targetValue is "on" or "off".
23. SYSTEM_WIFI: Toggle Wi-Fi. targetValue is "on" or "off".
24. SYSTEM_BLUETOOTH: Toggle Bluetooth. targetValue is "on" or "off".
25. SYSTEM_RINGER: Set ring mode. targetValue is "silent", "vibrate", or "normal".
26. SYSTEM_DND: Toggle Do Not Disturb. targetValue is "on" or "off".

Map the request to the most appropriate app: WhatsApp, YouTube, Contacts, Notes, Google Chrome, Phone Dialer, Settings, Clock, Reminders, or System.
Return a structured JSON object according to this schema. Make the steps highly detailed and realistic, matching actual Android package names and common UI layouts.

=== WHATSAPP AUTOMATION GUIDELINES ===
For WhatsApp tasks, construct the steps using these highly reliable selectors:
- Search Icon: resource_id 'com.whatsapp:id/menuitem_search' or text 'Search'
- Search input: resource_id 'com.whatsapp:id/search_src_text'
- Contact item in list: click contact name (by text)
- Conversation input: resource_id 'com.whatsapp:id/entry'
- Send button: resource_id 'com.whatsapp:id/send' or content_desc 'Send'
- Voice Call button: resource_id 'com.whatsapp:id/voice_call' or content_desc 'Voice call'
- Video Call button: resource_id 'com.whatsapp:id/video_call' or content_desc 'Video call'

Workflow Structures:
1. Send Message: LAUNCH com.whatsapp -> CLICK search icon -> TYPE contact name -> CLICK contact -> TYPE message -> CLICK send.
2. Voice Call: LAUNCH com.whatsapp -> CLICK search icon -> TYPE contact name -> CLICK contact -> CLICK voice call button.
3. Video Call: LAUNCH com.whatsapp -> CLICK search icon -> TYPE contact name -> CLICK contact -> CLICK video call button.
4. Reply to latest message: LAUNCH com.whatsapp -> CLICK contact in recent chats -> CLICK conversation input -> TYPE message -> CLICK send.
5. Search Group: LAUNCH com.whatsapp -> CLICK search icon -> TYPE group name -> CLICK group container.

=== INTELLIGENT MESSAGE GENERATION RULE ===
If the task is sending a WhatsApp message:
- Politely and naturally improve the wording of the user's message while remaining fully faithful to their intent (never changing the meaning, being concise, and preserving times/names/places exactly).
- Example: "Tell Ryan I'm busy and I'll be late." -> TYPE: "Hi Ryan, I'm currently busy and may arrive a little late. Sorry for the delay."
- Exception: If the user explicitly requests an exact message (e.g. wrapped in quotes, or using words like 'exactly' or 'say exactly'), do NOT rewrite it; preserve their exact text.

=== STRICT STATE POLARITY RULES ===
You must carefully parse the exact state polarity requested by the user. Do not confuse 'turn off' and 'turn on'.
Distinguish carefully between active states:
- 'off', 'disable', 'stop', 'close', 'deactivate', 'mute', 'lock', 'shut', 'kill', 'turn off' must map to SYSTEM_FLASHLIGHT/SYSTEM_WIFI/SYSTEM_BLUETOOTH/SYSTEM_DND targetValue 'off'.
- 'on', 'enable', 'start', 'open', 'activate', 'unmute', 'unlock', 'turn on' must map to SYSTEM_FLASHLIGHT/SYSTEM_WIFI/SYSTEM_BLUETOOTH/SYSTEM_DND targetValue 'on'.
- If the command specifies setting a state, you must always generate steps targeting the correct state polarity. Never toggle blindly.
`;

  const responseSchemaDefinition = {
    type: "object",
    required: ["appName", "packageName", "steps", "estimatedTimeSeconds"],
    properties: {
      appName: { type: "string", description: "The friendly name of the target app (e.g., WhatsApp, YouTube)" },
      packageName: { type: "string", description: "The Android package name (e.g., com.whatsapp, com.google.android.youtube)" },
      estimatedTimeSeconds: { type: "integer", description: "Estimated execution duration in seconds" },
      steps: {
        type: "array",
        items: {
          type: "object",
          required: ["action", "description", "targetType", "targetValue"],
          properties: {
            action: { type: "string", description: "One of: LAUNCH, CLICK, TYPE, SCROLL, WAIT, VERIFY, CHROME_SEARCH, CHROME_OPEN_URL, PHONE_CALL, PHONE_DIAL, PHONE_OPEN, OPEN_SETTINGS, SET_ALARM, LIST_ALARMS, DISMISS_ALARM, CREATE_REMINDER, UPDATE_REMINDER, DELETE_REMINDER, CREATE_EVENT, UPDATE_EVENT, DELETE_EVENT, SYSTEM_FLASHLIGHT, SYSTEM_WIFI, SYSTEM_BLUETOOTH, SYSTEM_RINGER, SYSTEM_DND" },
            description: { type: "string", description: "A user-friendly explanation of what the agent is doing" },
            targetType: { type: "string", description: "How to identify the element: 'resource_id', 'text', 'content_desc', 'coordinates', 'package', or 'none'" },
            targetValue: { type: "string", description: "The actual identifier value (e.g., 'com.whatsapp:id/send_button', 'Search', or 'on'/'off')" },
            textToType: { type: "string", description: "If the action is TYPE, the text value to enter" },
            criticalStep: { type: "boolean", description: "Whether this step requires safety confirmation if auto-confirm is OFF" }
          }
        }
      }
    }
  };

  // Check if we can and should run using a custom provider
  const isCustomKeyRun = apiKeySource === "custom" && customApiKey && customApiKey.trim() !== "";
  
  // If we should use builtin but have no key, or we are on local provider, fall back to simulated plan
  const serverHasKey = !!process.env.GEMINI_API_KEY && 
                       process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY" && 
                       process.env.GEMINI_API_KEY.trim() !== "";

  const canUseBuiltinGemini = provider === "gemini" && serverHasKey;

  if (!isCustomKeyRun && !canUseBuiltinGemini) {
    const fallbackPlan = generateFallbackPlan(prompt);
    return res.json({ plan: fallbackPlan, source: "simulation_fallback" });
  }

  try {
    if (provider === "gemini") {
      const keyToUse = isCustomKeyRun ? customApiKey : process.env.GEMINI_API_KEY;
      const ai = new GoogleGenAI({
        apiKey: keyToUse,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Generate an Android UI Automation plan for the command: "${prompt}"`,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: ["appName", "packageName", "steps", "estimatedTimeSeconds"],
            properties: {
              appName: { type: Type.STRING, description: "The friendly name of the target app (e.g., WhatsApp, YouTube)" },
              packageName: { type: Type.STRING, description: "The Android package name (e.g., com.whatsapp, com.google.android.youtube)" },
              estimatedTimeSeconds: { type: Type.INTEGER, description: "Estimated execution duration" },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ["action", "description", "targetType", "targetValue"],
                  properties: {
                    action: { type: Type.STRING, description: "One of: LAUNCH, CLICK, TYPE, SCROLL, WAIT, VERIFY, CHROME_SEARCH, CHROME_OPEN_URL, PHONE_CALL, PHONE_DIAL, PHONE_OPEN, OPEN_SETTINGS, SET_ALARM, LIST_ALARMS, DISMISS_ALARM, CREATE_REMINDER, UPDATE_REMINDER, DELETE_REMINDER, CREATE_EVENT, UPDATE_EVENT, DELETE_EVENT, SYSTEM_FLASHLIGHT, SYSTEM_WIFI, SYSTEM_BLUETOOTH, SYSTEM_RINGER, SYSTEM_DND" },
                    description: { type: Type.STRING, description: "A user-friendly explanation of what the agent is doing" },
                    targetType: { type: Type.STRING, description: "How to identify the element: 'resource_id', 'text', 'content_desc', 'coordinates', 'package', or 'none'" },
                    targetValue: { type: Type.STRING, description: "The actual identifier value (e.g., 'com.whatsapp:id/send_button', 'Search', or 'on'/'off')" },
                    textToType: { type: Type.STRING, description: "If the action is TYPE, the text value to enter" },
                    criticalStep: { type: Type.BOOLEAN, description: "Whether this step requires safety confirmation if auto-confirm is OFF" }
                  }
                }
              }
            }
          }
        }
      });

      const text = response.text;
      if (text) {
        const plan = JSON.parse(text);
        return res.json({ plan, source: isCustomKeyRun ? "custom_gemini_api" : "builtin_gemini_api" });
      } else {
        throw new Error("Empty response from Gemini");
      }
    } else if (provider === "openai" && isCustomKeyRun) {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${customApiKey}`
        },
        body: JSON.stringify({
          model: "gpt-4o",
          response_format: { type: "json_object" },
          messages: [
            { 
              role: "system", 
              content: systemInstruction + "\nYou MUST return a raw JSON object conforming EXACTLY to this schema:\n" + JSON.stringify(responseSchemaDefinition) 
            },
            { role: "user", content: `Generate an Android UI Automation plan for the command: "${prompt}"` }
          ]
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`OpenAI API call failed with status ${response.status}: ${errText}`);
      }

      const data = await response.json();
      const text = data.choices?.[0]?.message?.content;
      if (text) {
        const plan = JSON.parse(text.trim());
        return res.json({ plan, source: "custom_openai_api" });
      } else {
        throw new Error("No text content returned from OpenAI response");
      }
    } else if (provider === "claude" && isCustomKeyRun) {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": customApiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-20241022",
          max_tokens: 4000,
          system: systemInstruction + "\nYou MUST return a raw JSON object conforming EXACTLY to this schema (do NOT return any other markdown wrapping, code blocks, or explanations, just the raw JSON object):\n" + JSON.stringify(responseSchemaDefinition),
          messages: [
            { role: "user", content: `Generate an Android UI Automation plan for the command: "${prompt}"` }
          ]
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Anthropic Claude API call failed with status ${response.status}: ${errText}`);
      }

      const data = await response.json();
      const text = data.content?.[0]?.text;
      if (text) {
        const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
        const plan = JSON.parse(cleaned);
        return res.json({ plan, source: "custom_claude_api" });
      } else {
        throw new Error("No text content returned from Claude response");
      }
    } else if (provider === "custom" && isCustomKeyRun) {
      const endpoint = customEndpoint || "https://api.together.xyz/v1";
      const model = customModel || "meta-llama/Llama-3-8b-chat-hf";
      
      const response = await fetch(`${endpoint}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${customApiKey}`
        },
        body: JSON.stringify({
          model: model,
          response_format: { type: "json_object" },
          messages: [
            { 
              role: "system", 
              content: systemInstruction + "\nYou MUST return a raw JSON object conforming EXACTLY to this schema:\n" + JSON.stringify(responseSchemaDefinition) 
            },
            { role: "user", content: `Generate an Android UI Automation plan for the command: "${prompt}"` }
          ]
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Custom LLM API call failed with status ${response.status}: ${errText}`);
      }

      const data = await response.json();
      const text = data.choices?.[0]?.message?.content;
      if (text) {
        const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
        const plan = JSON.parse(cleaned);
        return res.json({ plan, source: `custom_provider_api:${model}` });
      } else {
        throw new Error("No text content returned from Custom Provider response");
      }
    } else {
      throw new Error(`Unsupported plan generation target: ${provider}`);
    }
  } catch (error: any) {
    console.error("Custom Provider Plan Error:", error);
    const fallbackPlan = generateFallbackPlan(prompt);
    return res.json({ plan: fallbackPlan, source: "fallback_due_to_error", error: error.message });
  }
});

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

function generateFallbackPlan(prompt: string) {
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
    let msg = "Hey! I am using Tosify AI Agent to automate WhatsApp.";
    if (query.includes("saying ")) {
      msg = query.substring(query.indexOf("saying ") + 7);
    } else if (query.includes("say ")) {
      msg = query.substring(query.indexOf("say ") + 4);
    }

    // Apply polite polishing
    const trimmedMsg = msg.trim();
    let polishedMsg = trimmedMsg;
    // Check if user did NOT explicitly request exact message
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
      // Strip outer quotes if any
      if ((polishedMsg.startsWith('"') && polishedMsg.endsWith('"')) || (polishedMsg.startsWith("'") && polishedMsg.endsWith("'"))) {
        polishedMsg = polishedMsg.slice(1, -1);
      }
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
          description: "Verifying single tick / sent confirmation in viewport",
          targetType: "resource_id",
          targetValue: "com.whatsapp:id/message_text",
          criticalStep: false
        }
      ]
    };
  } else if (query.includes("youtube") || query.includes("play") || query.includes("video") || query.includes("music") || query.includes("lofi")) {
    let videoQuery = "coding lofi beats";
    if (query.includes("play ")) {
      videoQuery = query.substring(query.indexOf("play ") + 5);
      if (videoQuery.includes(" on youtube")) {
        videoQuery = videoQuery.replace(" on youtube", "");
      }
    } else if (query.includes("youtube ")) {
      videoQuery = query.substring(query.indexOf("youtube ") + 8);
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
          targetValue: "com.google.android.youtube",
          criticalStep: false
        },
        {
          action: "CLICK",
          description: "Tapping YouTube global search tool",
          targetType: "content_desc",
          targetValue: "Search",
          criticalStep: false
        },
        {
          action: "TYPE",
          description: `Entering video query: "${videoQuery}"`,
          targetType: "resource_id",
          targetValue: "com.google.android.youtube:id/search_edit_text",
          textToType: videoQuery,
          criticalStep: false
        },
        {
          action: "CLICK",
          description: "Selecting top suggestions query match",
          targetType: "resource_id",
          targetValue: "com.google.android.youtube:id/text",
          criticalStep: false
        },
        {
          action: "CLICK",
          description: "Tapping thumbnail of first result to start playback",
          targetType: "resource_id",
          targetValue: "com.google.android.youtube:id/video_title",
          criticalStep: false
        },
        {
          action: "VERIFY",
          description: "Confirming media renderer panel is active",
          targetType: "resource_id",
          targetValue: "com.google.android.youtube:id/player_view",
          criticalStep: false
        }
      ]
    };
  } else if (query.includes("chrome") || query.includes("google") || query.includes("search") || query.includes("browse") || query.includes("find out") || query.includes("website") || query.includes("open http")) {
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
    
    // Check if url or regular search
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
  } else if (query.includes("call") || query.includes("dial") || query.includes("phone")) {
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
  } else if (query.includes("settings") || query.includes("wifi") || query.includes("wi-fi") || query.includes("bluetooth") || query.includes("bt") || query.includes("display") || query.includes("brightness") || query.includes("sound") || query.includes("volume") || query.includes("accessibility") || query.includes("battery") || query.includes("location") || query.includes("gps")) {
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
  } else if (query.includes("alarm") || query.includes("wake me up")) {
    let time = "07:00";
    const timeMatch = query.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i) || query.match(/(\d{1,2})\s*(am|pm)/i);
    if (timeMatch) {
      time = timeMatch[0].trim().toUpperCase();
    }
    
    if (query.includes("dismiss") || query.includes("stop") || query.includes("cancel") || query.includes("turn off")) {
      return {
        appName: "Clock",
        packageName: "com.google.android.deskclock",
        estimatedTimeSeconds: 3,
        steps: [
          {
            action: "DISMISS_ALARM",
            description: "Dismissing active ringing alarm",
            targetType: "none",
            targetValue: "",
            criticalStep: false
          }
        ]
      };
    } else if (query.includes("list") || query.includes("show") || query.includes("get")) {
      return {
        appName: "Clock",
        packageName: "com.google.android.deskclock",
        estimatedTimeSeconds: 3,
        steps: [
          {
            action: "LIST_ALARMS",
            description: "Listing all configured alarms",
            targetType: "none",
            targetValue: "",
            criticalStep: false
          }
        ]
      };
    } else {
      let label = "Tosify Alarm";
      if (query.includes("for ") && !query.includes("alarm for")) {
        const parts = query.split("for ");
        if (parts[1] && isNaN(parseInt(parts[1].substring(0, 1)))) {
          label = parts[1].trim();
        }
      }
      return {
        appName: "Clock",
        packageName: "com.google.android.deskclock",
        estimatedTimeSeconds: 4,
        steps: [
          {
            action: "SET_ALARM",
            description: `Setting system alarm for ${time} (${label})`,
            targetType: "none",
            targetValue: time,
            textToType: label,
            criticalStep: false
          }
        ]
      };
    }
  } else if (query.includes("reminder") || query.includes("remind me")) {
    let title = "Get groceries";
    let desc = "Automated reminder from AI Agent";
    let time = "18:00";

    if (query.includes("remind me to ")) {
      title = query.substring(query.indexOf("remind me to ") + 13).trim();
    } else if (query.includes("create reminder ")) {
      title = query.substring(query.indexOf("create reminder ") + 16).trim();
    }

    if (query.includes("delete") || query.includes("remove") || query.includes("cancel")) {
      let delQuery = "groceries";
      if (query.includes("delete reminder ")) {
        delQuery = query.substring(query.indexOf("delete reminder ") + 16).trim();
      } else if (query.includes("delete ")) {
        delQuery = query.substring(query.indexOf("delete ") + 7).trim();
      }
      return {
        appName: "Reminders",
        packageName: "com.tosify.aiagent",
        estimatedTimeSeconds: 3,
        steps: [
          {
            action: "DELETE_REMINDER",
            description: `Deleting reminder matching: "${delQuery}"`,
            targetType: "none",
            targetValue: delQuery,
            criticalStep: false
          }
        ]
      };
    } else {
      return {
        appName: "Reminders",
        packageName: "com.tosify.aiagent",
        estimatedTimeSeconds: 4,
        steps: [
          {
            action: "CREATE_REMINDER",
            description: `Creating reminder: "${title}"`,
            targetType: "none",
            targetValue: `${title}|${desc}|${time}`,
            criticalStep: false
          }
        ]
      };
    }
  } else if (query.includes("calendar") || query.includes("schedule") || query.includes("meeting") || query.includes("appointment") || query.includes("dentist")) {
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
  } else if (query.includes("flashlight") || query.includes("torch") || query.includes("silent") || query.includes("mute") || query.includes("ringer") || query.includes("vibrate") || query.includes("dnd") || query.includes("do not disturb") || query.includes("bluetooth") || query.includes("wifi")) {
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
  } else {
    // Default fallback task planner
    return {
      appName: "On-Device Assistant",
      packageName: "com.tosify.aiagent",
      estimatedTimeSeconds: 8,
      steps: [
        {
          action: "LAUNCH",
          description: "Activating Tosify AI Agent",
          targetType: "package",
          targetValue: "com.tosify.aiagent",
          criticalStep: false
        },
        {
          action: "CLICK",
          description: `Opening local secure memory system`,
          targetType: "resource_id",
          targetValue: "com.tosify.aiagent:id/action_memory",
          criticalStep: false
        },
        {
          action: "TYPE",
          description: `Synthesizing task context`,
          targetType: "resource_id",
          targetValue: "com.tosify.aiagent:id/memory_search",
          textToType: prompt,
          criticalStep: false
        },
        {
          action: "VERIFY",
          description: "Retrieving semantic graph associations",
          targetType: "resource_id",
          targetValue: "com.tosify.aiagent:id/results_list",
          criticalStep: false
        }
      ]
    };
  }
}

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
