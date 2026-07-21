import React, { useState, useEffect, useRef } from "react";
import { 
  Home, 
  Sparkles, 
  CheckSquare, 
  History, 
  Sliders, 
  Moon, 
  Sun, 
  CheckCircle, 
  ShieldAlert,
  Zap
} from "lucide-react";

import AssistantHome from "./components/AssistantHome";
import AssistantTasks from "./components/AssistantTasks";
import AssistantHistory from "./components/AssistantHistory";
import AssistantSettings from "./components/AssistantSettings";
import DeveloperInspection from "./components/DeveloperInspection";
import { useTaskOrchestrator } from "./hooks/useTaskOrchestrator";
import { RoutineEngine } from "./lib/RoutineEngine";
import { TaskHistoryDB } from "./lib/TaskHistoryDB";
import { getFriendlyErrorMessage, getApiUrl } from "./utils";
import { LocalStorageState } from "./lib/LocalStorageState";
import { LocalEngine } from "./lib/LocalEngine";
import { ContactResolver } from "./lib/ContactResolver";
import { ConnectivityEngine } from "./lib/ConnectivityEngine";

// Interfaces for pipeline steps
interface AutomationStep {
  action: 'LAUNCH' | 'CLICK' | 'TYPE' | 'SCROLL' | 'WAIT' | 'VERIFY';
  targetValue: string;
  description: string;
  targetType?: string;
  textToType?: string;
  criticalStep?: boolean;
}

interface AutomationPlan {
  id: string;
  appName: string;
  packageName: string;
  steps: AutomationStep[];
}

export function speakText(
  text: string, 
  rate: number = 1.0, 
  gender: 'female' | 'male' = 'female',
  onStart?: () => void,
  onEnd?: () => void
) {
  if (typeof window === 'undefined') return;

  // Use native Android TTS if available
  const nativeBridge = (window as any).AndroidBridge;
  if (nativeBridge && typeof nativeBridge.speak === 'function') {
    try {
      if (onStart) onStart();
      nativeBridge.speak(text);
      if (onEnd) {
        // Since native bridge doesn't have a direct callback here, we can simulate onEnd after a reasonable duration
        const estimatedDurationMs = Math.max(1500, (text.split(" ").length * 400) / rate);
        setTimeout(onEnd, estimatedDurationMs);
      }
      return;
    } catch (e) {
      console.warn("AndroidBridge TTS failed, falling back to Web Speech API", e);
    }
  }

  if (!window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    let selectedVoice = null;
    if (gender === 'female') {
      selectedVoice = voices.find(v => v.name.toLowerCase().includes("female") || v.name.toLowerCase().includes("google us english") || v.name.toLowerCase().includes("samantha") || v.name.toLowerCase().includes("zira"));
    } else {
      selectedVoice = voices.find(v => v.name.toLowerCase().includes("male") || v.name.toLowerCase().includes("david") || v.name.toLowerCase().includes("google uk english male"));
    }
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }
    if (onStart) utterance.onstart = onStart;
    if (onEnd) utterance.onend = onEnd;
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn("Speech synthesis error:", err);
    if (onEnd) onEnd();
  }
}

function playWakeChime() {
  if (typeof window === 'undefined') return;
  try {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
    osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.08); // E5
    osc.frequency.setValueAtTime(783.99, audioCtx.currentTime + 0.16); // G5
    osc.frequency.setValueAtTime(1046.50, audioCtx.currentTime + 0.24); // C6
    
    gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.12, audioCtx.currentTime + 0.04);
    gainNode.gain.linearRampToValueAtTime(0.12, audioCtx.currentTime + 0.28);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.45);
    
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.45);
  } catch (err) {
    console.warn("Could not play wake chime", err);
  }
}

export default function App() {
  // Navigation tab
  const [activeTab, setActiveTab] = useState<'home' | 'tasks' | 'history' | 'settings' | 'developer'>('home');
  const [developerMode, setDeveloperMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("toseef_developer_mode") === "true";
    } catch {
      return false;
    }
  });
  const [devTapCount, setDevTapCount] = useState<number>(0);

  const handleTitleTap = () => {
    setDevTapCount(prev => {
      const next = prev + 1;
      if (next >= 7) {
        const newValue = !developerMode;
        setDeveloperMode(newValue);
        try {
          localStorage.setItem("toseef_developer_mode", String(newValue));
          appSpeakText(newValue ? "Developer mode unlocked." : "Developer mode disabled.");
        } catch (_) {}
        return 0;
      }
      return next;
    });
  };

  useEffect(() => {
    if (devTapCount > 0) {
      const t = setTimeout(() => setDevTapCount(0), 3000);
      return () => clearTimeout(t);
    }
  }, [devTapCount]);

  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [activeTriggeredReminder, setActiveTriggeredReminder] = useState<any | null>(null);
  
  // Routine Engine Proposals state
  const [activeRoutineProposal, setActiveRoutineProposal] = useState<any>(null);

  useEffect(() => {
    const handleProposal = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setActiveRoutineProposal(customEvent.detail);
        try { playWakeChime(); } catch (_) {}
      }
    };
    window.addEventListener("toseef_routine_engine_trigger_proposal", handleProposal);
    return () => {
      window.removeEventListener("toseef_routine_engine_trigger_proposal", handleProposal);
    };
  }, []);

  // Poll for triggered reminders (Phase 1, 3, 5)
  useEffect(() => {
    const checkReminders = () => {
      if (activeTriggeredReminder) return;
      try {
        const reminders = LocalStorageState.getReminders();
        const now = Date.now();
        const triggered = reminders.find(r => r.status === 'active' && r.triggerAt <= now);
        if (triggered) {
          setActiveTriggeredReminder(triggered);
          try { playWakeChime(); } catch (_) {}
          setTimeout(() => {
            appSpeakText(`Excuse me, it is time to ${triggered.title}`);
          }, 600);
        }
      } catch (err) {
        console.warn("Error checking reminders loop:", err);
      }
    };
    const interval = setInterval(checkReminders, 4000);
    return () => clearInterval(interval);
  }, [activeTriggeredReminder]);

  // On-device settings & permissions
  const [permissions, setPermissions] = useState({
    microphone: true,
    contacts: true,
    phone: true,
    notifications: true
  });
  const [accessibilityActive, setAccessibilityActive] = useState<boolean>(true);
  const [serviceConnected, setServiceConnected] = useState<boolean>(true);

  // Configuration
  const [aiProvider, setAiProvider] = useState<'gemini' | 'openai' | 'claude' | 'local' | 'custom'>('gemini');
  const [serverStatus, setServerStatus] = useState<{ hasApiKey: boolean; status: string } | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'untested' | 'testing' | 'success' | 'failure'>('untested');
  const [connectionLatency, setConnectionLatency] = useState<number | null>(null);

  // Custom API Key States & Storage
  const [customKeys, setCustomKeys] = useState<{ gemini: string; openai: string; claude: string; custom: string }>(() => {
    try {
      const saved = localStorage.getItem("toseef_custom_keys");
      return saved ? JSON.parse(saved) : { gemini: "", openai: "", claude: "", custom: "" };
    } catch {
      return { gemini: "", openai: "", claude: "", custom: "" };
    }
  });

  const [apiKeySource, setApiKeySource] = useState<'builtin' | 'custom'>(() => {
    return (localStorage.getItem("toseef_api_key_source") as any) || 'builtin';
  });

  const [customEndpoint, setCustomEndpoint] = useState(() => {
    return localStorage.getItem("toseef_custom_endpoint") || "https://api.together.xyz/v1";
  });

  const [customModel, setCustomModel] = useState(() => {
    return localStorage.getItem("toseef_custom_model") || "meta-llama/Llama-3-8b-chat-hf";
  });

  // Expose global callback for native Android layer to push fresh accessibility state
  useEffect(() => {
    (window as any).handleAccessibilityStatusChange = (enabled: boolean, connected?: boolean) => {
      console.log("[Bridge] Received native accessibility state change. Enabled:", enabled, "Connected:", connected);
      setAccessibilityActive(!!enabled);
      setServiceConnected(connected !== undefined ? !!connected : !!enabled);
    };

    return () => {
      delete (window as any).handleAccessibilityStatusChange;
    };
  }, []);

  // Sync with native Android layer on mount if present for keys and configuration
  useEffect(() => {
    const nativeBridge = (window as any).AndroidBridge;
    if (nativeBridge) {
      try {
        // Read keys
        const keysStr = nativeBridge.getCustomKeys();
        if (keysStr) {
          const keys = JSON.parse(keysStr);
          setCustomKeys(keys);
        }
        
        // Read active provider and source
        const provider = nativeBridge.getAiProvider();
        if (provider) setAiProvider(provider as any);

        const source = nativeBridge.getApiKeySource();
        if (source) setApiKeySource(source as any);
      } catch (e) {
        console.warn("Failed to initialize config sync with AndroidBridge", e);
      }
    }
  }, []);

  // Highly robust, event-driven & periodic accessibility status syncing
  useEffect(() => {
    const syncState = () => {
      const nativeBridge = (window as any).AndroidBridge;
      if (nativeBridge) {
        try {
          // Always ask Android directly for the current state (Single Source of Truth)
          const isEnabled = typeof nativeBridge.isAccessibilityEnabled === 'function'
            ? !!nativeBridge.isAccessibilityEnabled()
            : !!nativeBridge.isAccessibilityActive();
          
          const isConnected = typeof nativeBridge.isServiceConnected === 'function'
            ? !!nativeBridge.isServiceConnected()
            : isEnabled;

          setAccessibilityActive(isEnabled);
          setServiceConnected(isConnected);

          // Sync other system permissions
          setPermissions({
            microphone: !!nativeBridge.checkPermission("microphone"),
            contacts: !!nativeBridge.checkPermission("contacts"),
            phone: !!nativeBridge.checkPermission("phone"),
            notifications: !!nativeBridge.checkPermission("notifications")
          });
          console.log("[AccessibilitySync] State synced. Enabled:", isEnabled, "Connected:", isConnected);
        } catch (e) {
          console.warn("[AccessibilitySync] Periodic/event sync failed:", e);
        }
      }
    };

    // Run immediately on mount or activeTab changes
    syncState();

    // Re-check immediately when the window returns from background or receives focus
    window.addEventListener("focus", syncState);
    document.addEventListener("visibilitychange", syncState);

    // Continuous checking interval (every 1.5 seconds) to "Detect it immediately"
    const intervalId = setInterval(syncState, 1500);

    return () => {
      window.removeEventListener("focus", syncState);
      document.removeEventListener("visibilitychange", syncState);
      clearInterval(intervalId);
    };
  }, [activeTab]);

  // Effects to persist custom configuration
  useEffect(() => {
    localStorage.setItem("toseef_custom_keys", JSON.stringify(customKeys));
    const nativeBridge = (window as any).AndroidBridge;
    if (nativeBridge) {
      try {
        nativeBridge.saveCustomKeys(JSON.stringify(customKeys));
      } catch (e) {
        console.warn("Failed to save keys to AndroidBridge", e);
      }
    }
  }, [customKeys]);

  useEffect(() => {
    localStorage.setItem("toseef_api_key_source", apiKeySource);
    const nativeBridge = (window as any).AndroidBridge;
    if (nativeBridge) {
      try {
        nativeBridge.saveApiKeySource(apiKeySource);
      } catch (e) {
        console.warn("Failed to save api key source to AndroidBridge", e);
      }
    }
  }, [apiKeySource]);

  useEffect(() => {
    localStorage.setItem("toseef_custom_endpoint", customEndpoint);
    const nativeBridge = (window as any).AndroidBridge;
    if (nativeBridge) {
      try {
        nativeBridge.saveAiConfig(aiProvider, customEndpoint, customModel);
      } catch (e) {
        console.warn("Failed to save AI config to AndroidBridge", e);
      }
    }
  }, [customEndpoint, aiProvider, customModel]);

  useEffect(() => {
    localStorage.setItem("toseef_custom_model", customModel);
    const nativeBridge = (window as any).AndroidBridge;
    if (nativeBridge) {
      try {
        nativeBridge.saveAiConfig(aiProvider, customEndpoint, customModel);
      } catch (e) {
        console.warn("Failed to save AI config to AndroidBridge", e);
      }
    }
  }, [customModel, aiProvider, customEndpoint]);

  // Voice Settings & Always Listening
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1.0);
  const [voiceGender, setVoiceGender] = useState<'female' | 'male'>('female');
  const [alwaysListeningActive, setAlwaysListeningActive] = useState<boolean>(false);

  // Speech Recognition & State
  const [liveTranscript, setLiveTranscript] = useState<string>("");
  const [showVoiceOverlay, setShowVoiceOverlay] = useState<boolean>(false);
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'understanding' | 'processing' | 'executing' | 'speaking' | 'completed'>('idle');
  const [micMuted, setMicMuted] = useState<boolean>(false);

  // Task Orchestrator configuration states
  const [maxRetries, setMaxRetries] = useState<number>(() => {
    return Number(localStorage.getItem("toseef_max_retries") || "2");
  });
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(() => {
    return Number(localStorage.getItem("toseef_timeout_seconds") || "30");
  });

  useEffect(() => {
    localStorage.setItem("toseef_max_retries", String(maxRetries));
  }, [maxRetries]);

  useEffect(() => {
    localStorage.setItem("toseef_timeout_seconds", String(timeoutSeconds));
  }, [timeoutSeconds]);

  const [historyRetention, setHistoryRetention] = useState<string>(() => {
    return localStorage.getItem("toseef_history_retention") || "30_days";
  });

  useEffect(() => {
    localStorage.setItem("toseef_history_retention", historyRetention);
    TaskHistoryDB.runRetentionCleanup();
  }, [historyRetention]);

  useEffect(() => {
    // Run cleanup during startup
    TaskHistoryDB.runRetentionCleanup();
    
    // Periodically every 24 hours
    const interval = setInterval(() => {
      TaskHistoryDB.runRetentionCleanup();
    }, 24 * 60 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  // Simulated UI elements & data
  const [userInput, setUserInput] = useState<string>("");
  const [currentScreen, setCurrentScreen] = useState<'home' | 'whatsapp' | 'youtube' | 'dialer' | 'tosify'>('home');

  // Hook up Task Orchestrator
  const {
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
    activeWorkflow
  } = useTaskOrchestrator({
    aiProvider,
    apiKeySource,
    customKeys,
    customEndpoint,
    customModel,
    voiceSpeed,
    voiceGender,
    accessibilityActive,
    speakText: (txt) => appSpeakText(txt),
    startVoiceSession: (preset) => startVoiceSession(preset),
    setCurrentScreen: (scr) => setCurrentScreen(scr),
    maxRetriesSetting: maxRetries,
    timeoutSecondsSetting: timeoutSeconds
  });

  // Task history state and clearing handlers
  const [clearedTasks, setClearedTasks] = useState<string[]>([]);
  const recentTasks = tasksQueue
    .filter(t => !clearedTasks.includes(t.id))
    .map(t => ({
      id: t.id,
      command: t.command,
      status: (t.status === 'Completed' || t.status === 'Failed') ? t.status : 'Running' as const,
      time: t.time
    }));

  const handleClearHistory = (updater: any) => {
    if (typeof updater === 'function') {
      setClearedTasks(tasksQueue.map(t => t.id));
    } else {
      setClearedTasks(tasksQueue.map(t => t.id));
    }
  };

  const activeAssistMsgIdRef = useRef<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const wakeWordRecognitionRef = useRef<any>(null);

  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);

  const appSpeakText = (text: string) => {
    setIsSpeaking(true);
    isSpeakingRef.current = true;
    
    // Stop active speech capturing
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
    }
    if (wakeWordRecognitionRef.current) {
      try { wakeWordRecognitionRef.current.stop(); } catch (_) {}
    }

    speakText(
      text,
      voiceSpeed,
      voiceGender,
      () => {
        setIsSpeaking(true);
        isSpeakingRef.current = true;
      },
      () => {
        setIsSpeaking(false);
        isSpeakingRef.current = false;
      }
    );
  };

  // Run initial API gateway server check
  useEffect(() => {
    fetch(getApiUrl("/api/health"))
      .then(res => res.json())
      .then(data => {
        setServerStatus({ hasApiKey: data.hasApiKey, status: data.status });
      })
      .catch(err => {
        console.error("Health check error:", err);
        setServerStatus({ hasApiKey: false, status: "error" });
      });
  }, []);

  // Web speech synthesis voice preloading
  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  // Always-Listening Background Wake Word Engine (Hey Toseef)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (alwaysListeningActive && !isExecuting && !showVoiceOverlay && !isSpeaking) {
      try {
        const r = new SpeechRecognition();
        r.continuous = true;
        r.interimResults = true;
        r.lang = 'en-US';

        r.onresult = (event: any) => {
          let transcript = "";
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
          }
          
          if (transcript.toLowerCase().includes("hey toseef") || transcript.toLowerCase().includes("toseef")) {
            // Stop background wake listener
            r.stop();
            // Start interactive speech capture session
            startVoiceSession();
          }
        };

        r.onend = () => {
          // Keep active in background if condition met
          if (alwaysListeningActive && !isExecuting && !showVoiceOverlay && !isSpeaking) {
            try { r.start(); } catch (_) {}
          }
        };

        wakeWordRecognitionRef.current = r;
        r.start();
      } catch (err) {
        console.warn("Could not initialize wake word engine:", err);
      }
    } else {
      if (wakeWordRecognitionRef.current) {
        try { wakeWordRecognitionRef.current.stop(); } catch (_) {}
        wakeWordRecognitionRef.current = null;
      }
    }

    return () => {
      if (wakeWordRecognitionRef.current) {
        try { wakeWordRecognitionRef.current.stop(); } catch (_) {}
      }
    };
  }, [alwaysListeningActive, isExecuting, showVoiceOverlay, isSpeaking]);

  // Main Active voice-first capturing session
  const startVoiceSession = (presetCommand?: string) => {
    if (!permissions.microphone) {
      alert("Microphone permission is required for voice assistant session.");
      return;
    }

    // Stop wake word listening
    if (wakeWordRecognitionRef.current) {
      try { wakeWordRecognitionRef.current.stop(); } catch (_) {}
    }

    // Prepare Active voice session UI overlay
    setShowVoiceOverlay(true);
    setVoiceState('listening');
    setLiveTranscript(presetCommand ? `"${presetCommand}"` : "Listening...");
    playWakeChime();

    if (presetCommand) {
      setTimeout(() => {
        handleCommandInput(presetCommand);
      }, 1500);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        if (recognitionRef.current) {
          try { recognitionRef.current.stop(); } catch (_) {}
        }

        const r = new SpeechRecognition();
        r.continuous = false;
        r.interimResults = true;
        r.lang = 'en-US';

        let silenceTimeout: any = null;

        r.onresult = (event: any) => {
          let interimTranscript = "";
          let finalTranscript = "";
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              finalTranscript += event.results[i][0].transcript;
            } else {
              interimTranscript += event.results[i][0].transcript;
            }
          }
          const text = finalTranscript || interimTranscript;
          if (text) {
            setLiveTranscript(text);
          }

          // Dynamic silence threshold confirmation
          if (silenceTimeout) clearTimeout(silenceTimeout);
          silenceTimeout = setTimeout(() => {
            r.stop();
          }, 1800);
        };

        r.onend = () => {
          if (silenceTimeout) clearTimeout(silenceTimeout);
          setVoiceState('understanding');
          setTimeout(() => {
            setLiveTranscript(current => {
              if (current && current !== "Listening..." && current.trim() !== "") {
                handleCommandInput(current);
              } else {
                setShowVoiceOverlay(false);
                setVoiceState('idle');
              }
              return current;
            });
          }, 800);
        };

        recognitionRef.current = r;
        r.start();
      } catch (err) {
        console.warn("SpeechRecognition creation failed, falling back to simulation:", err);
        runSimulatedSpeechSession();
      }
    } else {
      runSimulatedSpeechSession();
    }
  };

  const cancelVoiceSession = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
    }
    setShowVoiceOverlay(false);
    setVoiceState('idle');
    setLiveTranscript("");
  };

  // High quality Simulated Speech Pipeline if WebSpeech is not supported or blocked in iframes
  const runSimulatedSpeechSession = () => {
    setVoiceState('listening');
    let targetText = "Send a WhatsApp message to Ali saying I will arrive in 10 minutes.";
    
    // Choose speech pattern depending on conversational context memory
    if (waitingForContextResponse === 'which_ahmed') {
      targetText = "Ahmed from Computer Science";
    } else if (waitingForContextResponse === 'whatsapp_recipient') {
      targetText = "Ali";
    } else if (waitingForContextResponse === 'whatsapp_body') {
      targetText = "I will arrive in 10 minutes";
    } else {
      const options = [
        "Send a WhatsApp message to Ali saying I will arrive in 10 minutes.",
        "Call Ahmed",
        "Play cricket highlights on YouTube",
        "Set an alarm for 7 AM"
      ];
      targetText = options[Math.floor(Math.random() * options.length)];
    }

    let index = 0;
    setLiveTranscript("");
    const interval = setInterval(() => {
      index += 3;
      if (index >= targetText.length) {
        clearInterval(interval);
        setLiveTranscript(targetText);
        setVoiceState('understanding');
        setTimeout(() => {
          handleCommandInput(targetText);
        }, 1000);
      } else {
        setLiveTranscript(targetText.substring(0, index) + "...");
      }
    }, 80);
  };

  const DEFAULT_CONTACTS = [
    "Ryan Gosling",
    "Ryan Reynolds",
    "Ryan Murphy",
    "Sarah Connor",
    "Sarah Jenkins",
    "Ali Khan",
    "Ali Raza",
    "Ahmed Gym",
    "Ahmed CS",
    "Family Group",
    "Office Group"
  ];

  const getDeviceContacts = (): string[] => {
    const bridge = (window as any).AndroidBridge;
    if (bridge && typeof bridge.getContacts === 'function') {
      try {
        const contactsStr = bridge.getContacts();
        const list = JSON.parse(contactsStr);
        if (Array.isArray(list) && list.length > 0) {
          return list;
        }
      } catch (e) {
        console.error("Failed to parse device contacts", e);
      }
    }
    return DEFAULT_CONTACTS;
  };

  const extractContactQuery = (text: string): string | null => {
    const lower = text.toLowerCase();
    
    // Pattern 1: message to [Name] saying/that/...
    let match = text.match(/message\s+to\s+([a-zA-Z0-9\s]+?)(?:\s+(?:saying|that|to\s+say|about)\b|$)/i);
    if (match && match[1]) return match[1].trim();

    // Pattern 2: tell [Name] that/i/i'm/...
    match = text.match(/tell\s+([a-zA-Z0-9\s]+?)(?:\s+(?:that|i|i'm|i'll|to|about)\b|$)/i);
    if (match && match[1]) return match[1].trim();

    // Pattern 3: ask [Name] if/whether/...
    match = text.match(/ask\s+([a-zA-Z0-9\s]+?)(?:\s+(?:if|whether|to|about)\b|$)/i);
    if (match && match[1]) return match[1].trim();

    // Pattern 4: chat with [Name] / open chat with [Name]
    match = text.match(/(?:chat\s+with|open\s+chat\s+with|open\s+my\s+chat\s+with)\s+([a-zA-Z0-9\s]+)/i);
    if (match && match[1]) return match[1].trim();

    // Pattern 5: video call with [Name] / video call [Name]
    match = text.match(/(?:video\s+call\s+with|video\s+call)\s+([a-zA-Z0-9\s]+?)(?:\s+(?:on\s+whatsapp)\b|$)/i);
    if (match && match[1]) return match[1].trim();

    // Pattern 6: call [Name] / call [Name] on whatsapp
    match = text.match(/call\s+([a-zA-Z0-9\s]+?)(?:\s+(?:on\s+whatsapp)\b|$)/i);
    if (match && match[1]) return match[1].trim();

    // Pattern 7: send this image to [Name]
    match = text.match(/send\s+this\s+image\s+to\s+([a-zA-Z0-9\s]+)/i);
    if (match && match[1]) return match[1].trim();

    return null;
  };

  // Chat and Voice interaction coordinator
  const handleCommandInput = async (command: string) => {
    const text = command.trim();
    if (!text) return;

    if (!permissions.microphone) {
      triggerError("PermissionDenied", "Microphone access is disabled.");
      return;
    }

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatMessages(prev => [
      ...prev,
      { id: `user-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`, sender: 'user', text, timestamp: timeStr }
    ]);

    setShowVoiceOverlay(false);
    const lower = text.toLowerCase();

    // Context Memory check: Contact Choice
    if (waitingForContextResponse === 'contact_choice') {
      const choices = contextData.matchedContacts || [];
      const origCmd = contextData.originalCommand || "";
      const query = extractContactQuery(origCmd) || "";

      let resolvedContact = choices.find(c => c.toLowerCase().includes(lower));
      if (!resolvedContact) {
        resolvedContact = text;
      }

      setWaitingForContextResponse(null);
      setContextData({});

      const regex = new RegExp(query, "gi");
      const updatedCommand = origCmd.replace(regex, resolvedContact);

      enqueueCommand(updatedCommand);
      return;
    }

    // Context Memory check: Intent Router Clarification
    if (waitingForContextResponse === 'intent_clarification') {
      handleClarificationDecision(text);
      return;
    }

    // Context Memory check: Step Execution Confirmation
    if (waitingForContextResponse === 'step_confirmation') {
      const isAffirmative = lower.includes("yes") || lower.includes("confirm") || lower.includes("send") || lower.includes("call") || lower.includes("go ahead") || lower.includes("do it") || lower.includes("sure") || lower.includes("yeah") || lower.includes("ok");
      handleSafetyDecision(isAffirmative);
      return;
    }

    // Context Memory check #1: WhatsApp Recipient
    if (waitingForContextResponse === 'whatsapp_recipient') {
      const recipient = text.replace(/[^a-zA-Z]/g, "").trim() || "Ali";
      setContextData(prev => ({ ...prev, recipient }));
      setWaitingForContextResponse('whatsapp_body');
      
      const responseText = `Okay, what would you like to say to ${recipient}?`;
      setChatMessages(prev => [
        ...prev,
        { id: `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`, sender: 'assistant', text: responseText, timestamp: timeStr }
      ]);
      setVoiceState('speaking');
      appSpeakText(responseText);
      
      setTimeout(() => {
        startVoiceSession();
      }, 2500);
      return;
    }

    // Context Memory check #2: WhatsApp body
    if (waitingForContextResponse === 'whatsapp_body') {
      const body = text;
      const recipient = contextData.recipient || "Ali";
      setWaitingForContextResponse(null);
      setContextData({});
      
      const combined = `Send a WhatsApp message to ${recipient} saying ${body}`;
      enqueueCommand(combined);
      return;
    }

    // Context Memory check #3: Calling ambiguous contact (Ahmed)
    if (waitingForContextResponse === 'which_ahmed') {
      setWaitingForContextResponse(null);
      setContextData({});
      let specificContact = "Ahmed from Computer Science";
      if (lower.includes("gym")) {
        specificContact = "Ahmed from Gym";
      }
      const combined = `Call ${specificContact}`;
      enqueueCommand(combined);
      return;
    }

    // Initial triggers for context lookup
    if (lower === "send a whatsapp message" || lower === "send message" || lower === "whatsapp") {
      setWaitingForContextResponse('whatsapp_recipient');
      const responseText = "Who would you like to message?";
      setChatMessages(prev => [
        ...prev,
        { id: `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`, sender: 'assistant', text: responseText, timestamp: timeStr }
      ]);
      setVoiceState('speaking');
      appSpeakText(responseText);
      
      setTimeout(() => {
        startVoiceSession();
      }, 2200);
      return;
    }

    if (lower === "call ahmed") {
      setWaitingForContextResponse('which_ahmed');
      const responseText = "Which Ahmed? I found Ahmed from Computer Science and Ahmed from Gym in your contacts.";
      setChatMessages(prev => [
        ...prev,
        { id: `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`, sender: 'assistant', text: responseText, timestamp: timeStr }
      ]);
      setVoiceState('speaking');
      appSpeakText(responseText);
      
      setTimeout(() => {
        startVoiceSession();
      }, 3500);
      return;
    }

    // Intercept with Contact Resolution for any other message/call commands
    const contactQuery = extractContactQuery(text);
    if (contactQuery) {
      const contactsList = getDeviceContacts();
      const resolution = ContactResolver.resolve(contactQuery, contactsList);

      if (resolution.status === 'CONFIDENT') {
        const regex = new RegExp(contactQuery, "gi");
        const updatedCommand = text.replace(regex, resolution.resolvedName);
        enqueueCommand(updatedCommand);
        return;
      } else if (resolution.status === 'CLARIFY') {
        setWaitingForContextResponse('contact_choice');
        setContextData({ originalCommand: text, matchedContacts: resolution.matchedContacts });
        
        const responseText = `I found multiple contacts matching '${contactQuery}'. Please select one of the following alternatives: ${resolution.matchedContacts.join(", ")}.`;
        setChatMessages(prev => [
          ...prev,
          { id: `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`, sender: 'assistant', text: responseText, timestamp: timeStr }
        ]);
        setVoiceState('speaking');
        appSpeakText(responseText);
        
        setTimeout(() => {
          startVoiceSession();
        }, 3000);
        return;
      } else {
        // Below 70% confidence - return CONTACT_NOT_CONFIDENT and do NOT list contacts
        const responseText = `Contact resolution confidence was low (<70%). Please specify a clear contact display name or phone number.`;
        setChatMessages(prev => [
          ...prev,
          { id: `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`, sender: 'assistant', text: responseText, timestamp: timeStr }
        ]);
        setVoiceState('speaking');
        appSpeakText(responseText);
        
        setTimeout(() => {
          startVoiceSession();
        }, 3000);
        return;
      }
    }

    // Check if we can handle the conversation/command entirely on-device first
    const localContext = {
      reminders: LocalStorageState.getReminders(),
      events: LocalStorageState.getCalendarEvents(),
      memories: LocalStorageState.getMemories(),
      currentTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + " " + new Date().toLocaleDateString()
    };

    const localClassify = LocalEngine.classifyLocal(text, localContext);
    if (localClassify) {
      if (localClassify.mode === "conversation" && localClassify.response) {
        // Handled instantly offline with local-first context!
        const replyText = localClassify.response;
        const assistMsgId = `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        setChatMessages(prev => [
          ...prev,
          { id: assistMsgId, sender: 'assistant', text: replyText, timestamp: timeStr }
        ]);
        setVoiceState('speaking');
        appSpeakText(replyText);
        return;
      }
      // If it classified as automation locally, we bypass any server conversation model
      if (localClassify.mode === "automation") {
        enqueueCommand(text);
        return;
      }
    }

    // Call Conversation Classifier before entering the automation pipeline
    try {
      const classifyData = await ConnectivityEngine.executeCloudRequestWithRetry(async () => {
        const classifyResponse = await fetch(getApiUrl("/api/conversation/classify"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: text,
            provider: aiProvider,
            apiKeySource,
            customApiKey: customKeys[aiProvider as keyof typeof customKeys] || "",
            customEndpoint,
            customModel,
            reminders: localContext.reminders,
            events: localContext.events,
            memories: localContext.memories,
            currentTime: localContext.currentTime
          })
        });

        if (classifyResponse.ok) {
          return await classifyResponse.json();
        } else {
          throw new Error("Server classification non-ok response");
        }
      });

      if (classifyData && classifyData.mode === "conversation") {
        const replyText = classifyData.response || "How can I help you today?";
        const assistMsgId = `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        setChatMessages(prev => [
          ...prev,
          { id: assistMsgId, sender: 'assistant', text: replyText, timestamp: timeStr }
        ]);
        setVoiceState('speaking');
        appSpeakText(replyText);
        return;
      }
    } catch (classifyErr) {
      console.warn("Conversation classification failed, verifying network state:", classifyErr);
      
      // Perform final verified check to ensure there's absolutely no usable internet
      const hasUsableInternet = await ConnectivityEngine.checkConnectivity(true);
      
      if (hasUsableInternet) {
        // If internet is actually available but this specific call failed, return a server-busy error rather than a false offline report!
        const replyText = "I encountered an error trying to process that request. Please try again in a moment.";
        const assistMsgId = `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        setChatMessages(prev => [
          ...prev,
          { id: assistMsgId, sender: 'assistant', text: replyText, timestamp: timeStr }
        ]);
        setVoiceState('speaking');
        appSpeakText(replyText);
        return;
      } else {
        // Since conversation mode is required but we are completely offline, return nice on-device offline guide
        const replyText = "I'm currently offline and need an internet connection to answer general questions, but I can still execute all device control commands (like settings, alarms, reminders, and app launches) completely offline! Try saying 'Set alarm for 7 AM' or 'Turn on Wi-Fi'.";
        const assistMsgId = `assist-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        setChatMessages(prev => [
          ...prev,
          { id: assistMsgId, sender: 'assistant', text: replyText, timestamp: timeStr }
        ]);
        setVoiceState('speaking');
        appSpeakText(replyText);
        return;
      }
    }

    enqueueCommand(text);
  };

  const handleCallNow = (r: any) => {
    LocalStorageState.updateReminderStatus(r.id, 'dismissed');
    setActiveTriggeredReminder(null);
    const cmd = `Call ${r.recipient || "Ali"}`;
    handleCommandInput(cmd);
  };

  const handleMessageNow = (r: any) => {
    LocalStorageState.updateReminderStatus(r.id, 'dismissed');
    setActiveTriggeredReminder(null);
    const cmd = `Send a WhatsApp message to ${r.recipient || "Ali"} saying ${r.message || "Hi, just a reminder message!"}`;
    handleCommandInput(cmd);
  };

  const handleSnooze = (r: any) => {
    const newTime = Date.now() + 10 * 60 * 1000; // 10 mins snooze
    LocalStorageState.updateReminderStatus(r.id, 'snoozed', newTime);
    setActiveTriggeredReminder(null);
    appSpeakText("Snoozed for 10 minutes.");
  };

  const handleDismiss = (r: any) => {
    LocalStorageState.updateReminderStatus(r.id, 'dismissed');
    setActiveTriggeredReminder(null);
    appSpeakText("Reminder dismissed.");
  };

  const handleTestConnection = async () => {
    setConnectionStatus('testing');
    const start = Date.now();
    try {
      const response = await fetch(getApiUrl("/api/health"));
      const data = await response.json();
      const delay = Date.now() - start;
      setConnectionLatency(delay);
      if (data.status === "ok") {
        setConnectionStatus('success');
      } else {
        setConnectionStatus('failure');
      }
    } catch (e) {
      setConnectionStatus('failure');
      setConnectionLatency(Date.now() - start);
    }
  };

  const triggerError = (errorType: string, customMessage: string, msgId?: string) => {
    const currentId = msgId || activeAssistMsgIdRef.current || 'assist-status';
    const friendlyMsg = getFriendlyErrorMessage(customMessage || errorType);
    setChatMessages(prev => prev.map(m => m.id === currentId ? { ...m, text: friendlyMsg } : m));
    appSpeakText(friendlyMsg);
  };

  const startPipelineExecution = async (commandToRun: string) => {
    handleCommandInput(commandToRun);
  };

  const delayTime = (ms: number) => new Promise(res => setTimeout(res, ms));

  const handlePauseToggle = () => {
    if (isPaused) {
      handleResume();
    } else {
      handlePause();
    }
  };

  // Determine current active sub-component to render
  const renderTabContent = () => {
    switch (activeTab) {
      case 'home':
        return (
          <AssistantHome
            darkMode={darkMode}
            isExecuting={isExecuting}
            pipelineState={pipelineState}
            chatMessages={chatMessages}
            startPipelineExecution={startPipelineExecution}
            userInput={userInput}
            setUserInput={setUserInput}
            permissions={permissions}
            accessibilityActive={accessibilityActive}
            serviceConnected={serviceConnected}
            currentScreen={currentScreen}
            setCurrentScreen={setCurrentScreen}
            activePlan={activePlan}
            activeStepIndex={activeStepIndex}
            handlePauseToggle={handlePauseToggle}
            waitingForConfirmation={waitingForConfirmation}
            setWaitingForConfirmation={setWaitingForConfirmation}
            alwaysListeningActive={alwaysListeningActive}
            setAlwaysListeningActive={setAlwaysListeningActive}
            liveTranscript={liveTranscript}
            voiceState={voiceState}
            showVoiceOverlay={showVoiceOverlay}
            setShowVoiceOverlay={setShowVoiceOverlay}
            startVoiceSession={startVoiceSession}
            cancelVoiceSession={cancelVoiceSession}
            micMuted={micMuted}
            setMicMuted={setMicMuted}
            waitingForContextResponse={waitingForContextResponse}
            handleCommandInput={handleCommandInput}
            activeExecutor={activeExecutor}
          />
        );
      case 'tasks':
        return (
          <AssistantTasks
            darkMode={darkMode}
            isExecuting={isExecuting}
            activePlan={activePlan}
            activeStepIndex={activeStepIndex}
            recentTasks={recentTasks}
            startPipelineExecution={startPipelineExecution}
            accessibilityActive={accessibilityActive}
            tasksQueue={tasksQueue}
            handlePause={handlePause}
            handleResume={handleResume}
            handleCancelTask={handleCancelTask}
            handleClearQueue={handleClearQueue}
            handleRetryTask={handleRetryTask}
            isPaused={isPaused}
          />
        );
      case 'history':
        return (
          <AssistantHistory
            darkMode={darkMode}
            recentTasks={recentTasks}
          />
        );
      case 'settings':
        return (
          <AssistantSettings
            permissions={permissions}
            setPermissions={setPermissions}
            accessibilityActive={accessibilityActive}
            setAccessibilityActive={setAccessibilityActive}
            aiProvider={aiProvider}
            setAiProvider={setAiProvider}
            serverStatus={serverStatus}
            connectionStatus={connectionStatus}
            connectionLatency={connectionLatency}
            handleTestConnection={handleTestConnection}
            darkMode={darkMode}
            setDarkMode={setDarkMode}
            voiceSpeed={voiceSpeed}
            setVoiceSpeed={setVoiceSpeed}
            voiceGender={voiceGender}
            setVoiceGender={setVoiceGender}
            alwaysListeningActive={alwaysListeningActive}
            setAlwaysListeningActive={setAlwaysListeningActive}
            apiKeySource={apiKeySource}
            setApiKeySource={setApiKeySource}
            customKeys={customKeys}
            setCustomKeys={setCustomKeys}
            customEndpoint={customEndpoint}
            setCustomEndpoint={setCustomEndpoint}
            customModel={customModel}
            setCustomModel={setCustomModel}
            maxRetries={maxRetries}
            setMaxRetries={setMaxRetries}
            timeoutSeconds={timeoutSeconds}
            setTimeoutSeconds={setTimeoutSeconds}
            historyRetention={historyRetention}
            setHistoryRetention={setHistoryRetention}
            developerMode={developerMode}
          />
        );
      case 'developer':
        return (
          <DeveloperInspection
            darkMode={darkMode}
            activeWorkflow={activeWorkflow}
            enqueueCommand={handleCommandInput}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className={`min-h-screen flex items-center justify-center transition-colors duration-500 ${
      darkMode ? 'bg-[#030712] text-slate-100' : 'bg-slate-100/75 text-slate-800'
    }`}>
      {/* Premium Outer Phone frame wrapper / Centered App Layout */}
      <div className={`w-full max-w-md h-screen md:h-[90vh] md:max-h-[850px] md:rounded-[40px] md:shadow-2xl overflow-hidden flex flex-col border relative transition-all duration-500 ${
        darkMode ? 'bg-[#090D16] border-slate-800/60 shadow-[0_0_50px_rgba(0,0,0,0.8)]' : 'bg-white border-slate-200 shadow-xl'
      }`}>
        
        {/* Sleek Device Notch Header */}
        <div className={`h-11 px-6 flex items-center justify-between border-b transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/75' : 'bg-white border-slate-100'
        } shrink-0 relative z-30`}>
          <div 
            onClick={handleTitleTap}
            className="flex items-center gap-1.5 font-sans font-semibold text-xs tracking-tight cursor-pointer active:opacity-75 select-none"
            title="Double tap multiple times to unlock Developer options"
          >
            <span className={darkMode ? 'text-slate-300 font-display' : 'text-slate-700 font-display'}>
              Toseef AI Agent
            </span>
            {devTapCount > 0 && devTapCount < 7 && (
              <span className="text-[9px] text-indigo-400 font-mono font-bold animate-pulse">
                ({7 - devTapCount} more taps)
              </span>
            )}
          </div>
          
          {/* Quick status badge */}
          <div className="flex items-center gap-2">
            {!isExecuting ? (
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                darkMode ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-50 text-emerald-700'
              }`}>
                Ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 animate-pulse">
                Active
              </span>
            )}
            
            {/* Quick theme toggler in the top bar */}
            <button
              id="top_theme_toggle_btn"
              onClick={() => setDarkMode(!darkMode)}
              className={`p-1 rounded-md transition-colors ${
                darkMode ? 'hover:bg-slate-800 text-amber-400' : 'hover:bg-slate-50 text-slate-500'
              } cursor-pointer`}
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Dynamic Screen Viewport Area */}
        <div className="flex-1 overflow-hidden flex flex-col relative z-20">
          {renderTabContent()}
        </div>

        {/* Sleek Bottom Navigation Panel */}
        <div className={`h-18 px-5 border-t flex items-center justify-around shrink-0 relative z-30 transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/75 text-slate-400' : 'bg-white border-slate-100 text-slate-500'
        }`}>
          
          <button
            id="nav_tab_home"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center gap-1 py-1.5 px-3 rounded-xl transition-all cursor-pointer ${
              activeTab === 'home'
                ? 'text-blue-500 font-semibold scale-105'
                : 'hover:text-slate-300'
            }`}
          >
            <Sparkles className="w-5 h-5" />
            <span className="text-[10px] tracking-wide">Home</span>
          </button>

          <button
            id="nav_tab_tasks"
            onClick={() => setActiveTab('tasks')}
            className={`flex flex-col items-center gap-1 py-1.5 px-3 rounded-xl transition-all cursor-pointer ${
              activeTab === 'tasks'
                ? 'text-blue-500 font-semibold scale-105'
                : 'hover:text-slate-300'
            }`}
          >
            <CheckSquare className="w-5 h-5" />
            <span className="text-[10px] tracking-wide">Tasks</span>
          </button>

          <button
            id="nav_tab_history"
            onClick={() => setActiveTab('history')}
            className={`flex flex-col items-center gap-1 py-1.5 px-3 rounded-xl transition-all cursor-pointer ${
              activeTab === 'history'
                ? 'text-blue-500 font-semibold scale-105'
                : 'hover:text-slate-300'
            }`}
          >
            <History className="w-5 h-5" />
            <span className="text-[10px] tracking-wide">History</span>
          </button>

          <button
            id="nav_tab_settings"
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center gap-1 py-1.5 px-3 rounded-xl transition-all cursor-pointer ${
              activeTab === 'settings'
                ? 'text-blue-500 font-semibold scale-105'
                : 'hover:text-slate-300'
            }`}
          >
            <Sliders className="w-5 h-5" />
            <span className="text-[10px] tracking-wide">Settings</span>
          </button>

          {developerMode && (
            <button
              id="nav_tab_developer"
              onClick={() => setActiveTab('developer')}
              className={`flex flex-col items-center gap-1 py-1.5 px-3 rounded-xl transition-all cursor-pointer ${
                activeTab === 'developer'
                  ? 'text-blue-500 font-semibold scale-105'
                  : 'hover:text-slate-300'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
              <span className="text-[10px] tracking-wide">Dev</span>
            </button>
          )}

        </div>

        {/* Active Triggered Reminder Modal Overlay (Phase 1, 3, 5) */}
        {activeTriggeredReminder && (
          <div className="absolute inset-0 z-50 bg-black/60 flex items-center justify-center p-6 backdrop-blur-sm animate-fade-in">
            <div className={`w-full max-w-sm rounded-3xl p-6 shadow-2xl border flex flex-col items-center text-center animate-scale-up ${
              darkMode ? 'bg-[#1E293B] border-slate-700 text-slate-100' : 'bg-white border-slate-100 text-slate-800'
            }`}>
              <div className="w-16 h-16 rounded-full bg-amber-500/10 flex items-center justify-center mb-4 border border-amber-500/20 animate-pulse">
                <span className="text-3xl text-amber-500 animate-bounce">🔔</span>
              </div>
              
              <span className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1">
                Local Smart Reminder
              </span>
              <h3 className="text-xl font-bold font-display tracking-tight mb-2">
                {activeTriggeredReminder.title}
              </h3>
              <p className="text-xs text-slate-400 mb-6 max-w-[240px]">
                {activeTriggeredReminder.description || "You have an active scheduled task to execute."}
              </p>
              
              <div className="flex flex-col gap-2.5 w-full">
                {activeTriggeredReminder.type === 'call' && (
                  <button
                    onClick={() => handleCallNow(activeTriggeredReminder)}
                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-semibold text-xs tracking-wide flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/10 active:scale-98 transition-all"
                  >
                    📞 Call Now
                  </button>
                )}
                {activeTriggeredReminder.type === 'whatsapp' && (
                  <button
                    onClick={() => handleMessageNow(activeTriggeredReminder)}
                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-semibold text-xs tracking-wide flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/10 active:scale-98 transition-all"
                  >
                    💬 Send WhatsApp Message
                  </button>
                )}
                
                <div className="flex gap-2.5 w-full">
                  <button
                    onClick={() => handleSnooze(activeTriggeredReminder)}
                    className={`flex-1 py-3 px-4 rounded-2xl font-semibold text-xs tracking-wide cursor-pointer active:scale-98 transition-all border ${
                      darkMode 
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700' 
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    ⏰ Snooze (10m)
                  </button>
                  <button
                    onClick={() => handleDismiss(activeTriggeredReminder)}
                    className="flex-1 py-3 px-4 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 rounded-2xl font-semibold text-xs tracking-wide cursor-pointer active:scale-98 transition-all"
                  >
                    ❌ Dismiss
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* On-device Routine Proposal Permission Overlay */}
        {activeRoutineProposal && (
          <div className="absolute inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end justify-center p-4">
            <div className={`w-full rounded-t-[32px] p-5 shadow-2xl border-t flex flex-col items-center text-center animate-slide-up ${
              darkMode ? 'bg-[#0F172A] border-slate-800 text-slate-100' : 'bg-white border-slate-100 text-slate-800'
            }`}>
              {/* Premium Pulsing Status Icon */}
              <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mb-4 relative">
                <Zap className="w-7 h-7 text-blue-500 animate-pulse" />
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
                </span>
              </div>
              
              <span className="text-[10px] font-black uppercase tracking-widest text-blue-500 mb-1">
                💡 Tosify Proactive Routine Proposal
              </span>
              
              <h3 className="text-base font-black font-display tracking-tight mb-1 text-slate-100">
                {activeRoutineProposal.name}
              </h3>
              
              <p className="text-[11px] text-slate-400 mb-4 max-w-[280px]">
                Triggered via on-device condition <span className="font-mono text-slate-300 font-bold">"{activeRoutineProposal.triggerValue}"</span>. Actions require explicit consent before execution.
              </p>

              {/* Actions list display */}
              <div className="w-full bg-slate-950/40 border border-slate-800/60 p-3 rounded-2xl mb-5 flex flex-col gap-2 text-left max-h-[140px] overflow-y-auto">
                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Sequenced Actions:</span>
                {activeRoutineProposal.actions.map((act: any, idx: number) => (
                  <div key={act.id} className="flex items-center gap-2 text-xs">
                    <span className="w-3.5 h-3.5 rounded-full bg-slate-850 border border-slate-800 flex items-center justify-center text-[8px] font-mono font-bold text-slate-500">
                      {idx + 1}
                    </span>
                    <span className="text-slate-300 font-medium truncate flex-1">{act.command}</span>
                  </div>
                ))}
              </div>
              
              {/* Responsive Permission Controls */}
              <div className="flex flex-col gap-2 w-full">
                <button
                  onClick={() => {
                    // Update engine metrics and execute sequentially
                    RoutineEngine.recordExecution(activeRoutineProposal.id, "Completed", 2.0, "Approved and executed by user");
                    const commandsToRun = [...activeRoutineProposal.actions];
                    setActiveRoutineProposal(null);
                    
                    // Enqueue commands sequentially
                    commandsToRun.forEach((act, idx) => {
                      setTimeout(() => {
                        handleCommandInput(act.command);
                      }, idx * 1200);
                    });
                  }}
                  className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-bold text-xs tracking-wide flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-blue-600/10 active:scale-98 transition-all"
                >
                  ⚡ Execute Routine Actions
                </button>
                
                <div className="flex gap-2.5 w-full">
                  <button
                    onClick={() => {
                      // Skip execution cleanly
                      RoutineEngine.recordExecution(activeRoutineProposal.id, "Skipped", 0.0, "Skipped/Snoozed by user");
                      setActiveRoutineProposal(null);
                    }}
                    className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs tracking-wide cursor-pointer active:scale-98 transition-all border ${
                      darkMode 
                        ? 'bg-slate-900 border-slate-850 text-slate-400 hover:bg-slate-800' 
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    Skip
                  </button>
                  <button
                    onClick={() => {
                      // Decline and pause routine
                      RoutineEngine.recordExecution(activeRoutineProposal.id, "Cancelled", 0.0, "Declined/Paused by user");
                      RoutineEngine.updateRoutine(activeRoutineProposal.id, { isEnabled: false });
                      setActiveRoutineProposal(null);
                    }}
                    className="flex-1 py-2.5 px-4 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 rounded-xl font-bold text-xs tracking-wide cursor-pointer active:scale-98 transition-all"
                  >
                    Decline & Pause
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
