import React, { useEffect, useRef } from "react";
import { Mic, Send, Sparkles, Plus, Play, Phone, MessageSquare, Clock, AlertCircle, X, Volume2, VolumeX, CheckCircle, Search, Settings, Zap, Bell } from "lucide-react";

interface AssistantHomeProps {
  darkMode: boolean;
  isExecuting: boolean;
  pipelineState: 'idle' | 'stt' | 'intent' | 'planning' | 'action' | 'execution' | 'verification' | 'tts' | 'Queued' | 'Planning' | 'Executing' | 'Waiting for Verification' | 'Verified' | 'Completed' | 'Failed' | 'Cancelled';
  chatMessages: Array<{ id: string; sender: 'user' | 'assistant'; text: string; timestamp: string }>;
  startPipelineExecution: (command: string) => Promise<void>;
  userInput: string;
  setUserInput: (val: string) => void;
  permissions: { microphone: boolean; contacts: boolean; phone: boolean; notifications: boolean };
  accessibilityActive: boolean;
  serviceConnected: boolean;
  currentScreen: 'home' | 'whatsapp' | 'youtube' | 'dialer' | 'tosify';
  setCurrentScreen: (val: 'home' | 'whatsapp' | 'youtube' | 'dialer' | 'tosify') => void;
  activePlan: any;
  activeStepIndex: number;
  handlePauseToggle: () => void;
  waitingForConfirmation: boolean;
  setWaitingForConfirmation: (val: boolean) => void;

  alwaysListeningActive: boolean;
  setAlwaysListeningActive: (val: boolean) => void;
  liveTranscript: string;
  voiceState: 'idle' | 'listening' | 'understanding' | 'processing' | 'executing' | 'speaking' | 'completed';
  showVoiceOverlay: boolean;
  setShowVoiceOverlay: (val: boolean) => void;
  startVoiceSession: (presetCommand?: string) => void;
  cancelVoiceSession: () => void;
  micMuted: boolean;
  setMicMuted: (val: boolean) => void;

  waitingForContextResponse: 'which_ahmed' | 'whatsapp_recipient' | 'whatsapp_body' | 'contact_choice' | 'step_confirmation' | 'intent_clarification' | null;
  handleCommandInput: (val: string) => Promise<void>;
  activeExecutor?: string | null;
}

export default function AssistantHome({
  darkMode,
  isExecuting,
  pipelineState,
  chatMessages,
  startPipelineExecution,
  userInput,
  setUserInput,
  permissions,
  accessibilityActive,
  serviceConnected,
  currentScreen,
  setCurrentScreen,
  activePlan,
  activeStepIndex,
  handlePauseToggle,
  waitingForConfirmation,
  setWaitingForConfirmation,

  alwaysListeningActive,
  setAlwaysListeningActive,
  liveTranscript,
  voiceState,
  showVoiceOverlay,
  setShowVoiceOverlay,
  startVoiceSession,
  cancelVoiceSession,
  micMuted,
  setMicMuted,

  waitingForContextResponse,
  handleCommandInput,
  activeExecutor
}: AssistantHomeProps) {
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll conversation to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isExecuting, activeStepIndex]);

  const handleSendText = () => {
    if (!userInput.trim()) return;
    const cmd = userInput;
    setUserInput("");
    startPipelineExecution(cmd);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSendText();
    }
  };

  const handleSuggestClick = (command: string) => {
    setUserInput("");
    startPipelineExecution(command);
  };

  // Maps general pipeline/voice states to friendly UI status displays
  const getStatusBadge = () => {
    if (!isExecuting) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-sm animate-pulse">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          Ready
        </span>
      );
    }
    switch (pipelineState) {
      case 'stt':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20 shadow-sm animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
            Listening...
          </span>
        );
      case 'intent':
      case 'planning':
      case 'Planning':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 shadow-sm animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-bounce"></span>
            Planning...
          </span>
        );
      case 'execution':
      case 'Executing':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-ping"></span>
            Executing...
          </span>
        );
      case 'verification':
      case 'Waiting for Verification':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20 shadow-sm animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-spin"></span>
            Verifying...
          </span>
        );
      case 'Verified':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-400 border border-teal-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-400"></span>
            Verified
          </span>
        );
      case 'Queued':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-400 border border-slate-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse"></span>
            Queued
          </span>
        );
      case 'tts':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce"></span>
            Speaking...
          </span>
        );
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            Completed
          </span>
        );
      case 'Failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
            Failed
          </span>
        );
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
            Cancelled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            Completed
          </span>
        );
    }
  };

  const getSystemErrorBanner = () => {
    if (!accessibilityActive) {
      return (
        <div 
          id="acc_warning_banner" 
          onClick={() => {
            const bridge = (window as any).AndroidBridge;
            if (bridge && typeof bridge.openAccessibilitySettings === 'function') {
              bridge.openAccessibilitySettings();
            }
          }}
          className={`p-4 rounded-2xl flex items-start gap-3 shadow-sm transition-all duration-300 cursor-pointer border ${
            darkMode 
              ? 'bg-[#1C1014] border-rose-950/60 text-rose-200 hover:bg-[#251318]' 
              : 'bg-rose-50 border-rose-100 text-rose-850 hover:bg-rose-100/75'
          }`}
        >
          <AlertCircle className={`w-5 h-5 shrink-0 mt-0.5 ${darkMode ? 'text-rose-400' : 'text-rose-600'}`} />
          <div>
            <p className="font-semibold text-sm">Accessibility Services Disabled</p>
            <p className={`text-xs mt-1 leading-relaxed ${darkMode ? 'text-rose-300/80' : 'text-rose-600'}`}>
              Toseef AI Agent requires Android Accessibility permissions to emulate swipe and click touch mechanics on your screen. Please tap here to activate it in Settings.
            </p>
          </div>
        </div>
      );
    }
    
    if (accessibilityActive && !serviceConnected) {
      return (
        <div 
          id="acc_connecting_banner" 
          className={`p-4 rounded-2xl flex items-center gap-3 shadow-sm border ${
            darkMode 
              ? 'bg-[#0E1527] border-blue-950/65 text-blue-200' 
              : 'bg-blue-50 border-blue-100 text-blue-850'
          }`}
        >
          <div className="w-5 h-5 flex items-center justify-center shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping"></span>
          </div>
          <div>
            <p className="font-semibold text-sm">Connecting to Accessibility Service...</p>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-blue-300/80' : 'text-blue-600'}`}>
              Syncing with the Android system service... this usually takes a moment.
            </p>
          </div>
        </div>
      );
    }
    
    return null;
  };

  return (
    <div className={`flex-1 flex flex-col overflow-y-auto max-w-full relative px-4 md:px-6 py-4 font-sans transition-colors duration-500 ${
      darkMode ? 'bg-[#090D16] text-slate-100' : 'bg-[#F8FAFC] text-slate-800'
    }`}>
      <style>{`
        @keyframes wave-pulse {
          0%, 100% { transform: scale(1); opacity: 0.25; }
          50% { transform: scale(1.18); opacity: 0.45; }
        }
        @keyframes sound-bar-dance {
          0%, 100% { height: 6px; }
          50% { height: 38px; }
        }
        @keyframes gentle-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        .animate-wave-pulse {
          animation: wave-pulse 3s ease-in-out infinite;
        }
        .animate-sound-bar {
          animation: sound-bar-dance 1.2s ease-in-out infinite;
        }
        .animate-gentle-float {
          animation: gentle-float 4s ease-in-out infinite;
        }
      `}</style>

      {/* Top Warning Banner */}
      <div className="mb-3 space-y-2">
        {getSystemErrorBanner()}
      </div>

      {/* Dynamic Main Dashboard Container */}
      <div className="flex-1 flex flex-col justify-between max-w-2xl mx-auto w-full relative z-10 pb-2">
        
        {chatMessages.length <= 1 && !isExecuting ? (
          /* VOICE-FIRST MAIN STANDBY DISPLAY */
          <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
            
            {/* Immersive Massive Voice Activation Button Orb */}
            <div className="relative w-56 h-56 mb-6 flex items-center justify-center animate-gentle-float">
              {/* Expanding Ripple Rings */}
              <div className="absolute inset-0 bg-blue-500/10 rounded-full blur-xl animate-wave-pulse"></div>
              <div className="absolute w-[140%] h-[140%] rounded-full border border-blue-500/10 animate-ping" style={{ animationDuration: '3.5s' }}></div>
              <div className="absolute w-[115%] h-[115%] rounded-full border border-cyan-400/15 animate-pulse" style={{ animationDuration: '2.5s' }}></div>

              {/* Glowing outer aura */}
              <div className="absolute inset-4 bg-gradient-to-tr from-cyan-400 via-blue-500 to-indigo-600 rounded-full opacity-35 blur-lg animate-pulse"></div>

              {/* Main Prominent Clickable Microphone Sphere */}
              <button
                id="main_mic_standby_btn"
                onClick={() => startVoiceSession()}
                className="relative w-36 h-36 rounded-full bg-gradient-to-tr from-cyan-500 via-blue-600 to-indigo-700 hover:brightness-105 active:scale-95 shadow-2xl shadow-blue-500/30 flex flex-col items-center justify-center border border-white/20 transition-all duration-300 group cursor-pointer"
              >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.4),transparent)] rounded-full"></div>
                <Mic className="w-14 h-14 text-white group-hover:scale-110 transition-transform duration-300 drop-shadow-md" />
                <span className="text-[10px] font-bold text-cyan-200 mt-2 tracking-widest uppercase">Tap to Speak</span>
              </button>
            </div>

            {/* Quick Hands-Free Wake word controller directly on home */}
            <div className={`mb-6 p-1 rounded-full flex items-center gap-3 px-4 shadow-sm border transition-colors duration-500 ${
              darkMode ? 'bg-[#0C101B]/95 border-slate-850/60 text-slate-300' : 'bg-white border-slate-200/65 text-slate-700'
            }`}>
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></span>
              <p className={`text-[11px] font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Hands-Free "Hey Toseef" wake word</p>
              <button
                id="home_wake_word_toggle"
                onClick={() => setAlwaysListeningActive(!alwaysListeningActive)}
                className={`text-[10px] font-bold px-3 py-1 rounded-full transition-all cursor-pointer ${
                  alwaysListeningActive ? 'bg-indigo-600 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {alwaysListeningActive ? "ACTIVE" : "OFF"}
              </button>
            </div>

            {/* Welcome Heading */}
            <h1 className={`text-3xl font-extrabold tracking-tight font-display transition-colors duration-500 ${
              darkMode ? 'text-white' : 'text-slate-800'
            }`}>
              Toseef AI Voice Agent
            </h1>
            <p className={`text-xs mt-2 max-w-sm leading-relaxed transition-colors duration-500 ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}>
              Speak naturally to command your phone. I formulate intelligent touchscreen swipe sequences to execute tasks on your behalf.
            </p>

            {/* Premium quick-action templates */}
            <div className="grid grid-cols-2 gap-3 w-full mt-8 max-w-md">
              <button
                id="home_quick_whatsapp"
                onClick={() => startVoiceSession("Send a WhatsApp message")}
                className={`group p-3 border rounded-2xl text-left transition-all shadow-sm hover:shadow-md flex items-center gap-2.5 cursor-pointer ${
                  darkMode 
                    ? 'bg-[#0C101B]/95 border-slate-850/65 hover:bg-[#111726]/95 text-slate-200' 
                    : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                  darkMode ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-50 text-emerald-600'
                }`}>
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[10px] tracking-wide uppercase">WhatsApp</h3>
                  <p className="text-[9px] text-slate-400 mt-0.5">Send a message</p>
                </div>
              </button>

              <button
                id="home_quick_call"
                onClick={() => startVoiceSession("Call 911")}
                className={`group p-3 border rounded-2xl text-left transition-all shadow-sm hover:shadow-md flex items-center gap-2.5 cursor-pointer ${
                  darkMode 
                    ? 'bg-[#0C101B]/95 border-slate-850/65 hover:bg-[#111726]/95 text-slate-200' 
                    : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                  darkMode ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-50 text-sky-600'
                }`}>
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[10px] tracking-wide uppercase">Phone Call</h3>
                  <p className="text-[9px] text-slate-400 mt-0.5">Dial a number</p>
                </div>
              </button>

              <button
                id="home_quick_search"
                onClick={() => startVoiceSession("Search Google for space exploration")}
                className={`group p-3 border rounded-2xl text-left transition-all shadow-sm hover:shadow-md flex items-center gap-2.5 cursor-pointer ${
                  darkMode 
                    ? 'bg-[#0C101B]/95 border-slate-850/65 hover:bg-[#111726]/95 text-slate-200' 
                    : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                  darkMode ? 'bg-violet-500/15 text-violet-400' : 'bg-violet-50 text-violet-600'
                }`}>
                  <Search className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[10px] tracking-wide uppercase">Web Search</h3>
                  <p className="text-[9px] text-slate-400 mt-0.5">Search in Chrome</p>
                </div>
              </button>

              <button
                id="home_quick_alarm"
                onClick={() => startVoiceSession("Set alarm for 7:30 AM")}
                className={`group p-3 border rounded-2xl text-left transition-all shadow-sm hover:shadow-md flex items-center gap-2.5 cursor-pointer ${
                  darkMode 
                    ? 'bg-[#0C101B]/95 border-slate-850/65 hover:bg-[#111726]/95 text-slate-200' 
                    : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                  darkMode ? 'bg-rose-500/15 text-rose-400' : 'bg-rose-50 text-rose-600'
                }`}>
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[10px] tracking-wide uppercase">Alarms</h3>
                  <p className="text-[9px] text-slate-400 mt-0.5">Configure alarms</p>
                </div>
              </button>

              <button
                id="home_quick_settings"
                onClick={() => startVoiceSession("Open Wi-Fi Settings")}
                className={`group p-3 border rounded-2xl text-left transition-all shadow-sm hover:shadow-md flex items-center gap-2.5 cursor-pointer ${
                  darkMode 
                    ? 'bg-[#0C101B]/95 border-slate-850/65 hover:bg-[#111726]/95 text-slate-200' 
                    : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                  darkMode ? 'bg-amber-500/15 text-amber-400' : 'bg-amber-50 text-amber-600'
                }`}>
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[10px] tracking-wide uppercase">Settings</h3>
                  <p className="text-[9px] text-slate-400 mt-0.5">Navigate system pages</p>
                </div>
              </button>

              <button
                id="home_quick_flashlight"
                onClick={() => startVoiceSession("Turn on flashlight")}
                className={`group p-3 border rounded-2xl text-left transition-all shadow-sm hover:shadow-md flex items-center gap-2.5 cursor-pointer ${
                  darkMode 
                    ? 'bg-[#0C101B]/95 border-slate-850/65 hover:bg-[#111726]/95 text-slate-200' 
                    : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                  darkMode ? 'bg-indigo-500/15 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
                }`}>
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[10px] tracking-wide uppercase">Flashlight</h3>
                  <p className="text-[9px] text-slate-400 mt-0.5">Toggle camera torch</p>
                </div>
              </button>
            </div>
          </div>
        ) : (
          /* CONVERSATION FEED */
          <div className="flex-1 overflow-y-auto px-1 py-3 flex flex-col gap-4">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col max-w-[85%] ${
                  msg.sender === 'user' ? 'self-end items-end' : 'self-start items-start'
                }`}
              >
                <div
                  onClick={() => {
                    if (msg.sender === 'assistant' && msg.text.includes("Automation requires Accessibility Service")) {
                      const bridge = (window as any).AndroidBridge;
                      if (bridge && typeof bridge.openAccessibilitySettings === 'function') {
                        bridge.openAccessibilitySettings();
                      }
                    }
                  }}
                  className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed border transition-all duration-250 ${
                    msg.sender === 'user'
                      ? 'bg-gradient-to-tr from-blue-600 to-indigo-600 border-blue-600/80 text-white rounded-tr-none shadow-md'
                      : msg.text.includes("Automation requires Accessibility Service")
                        ? 'bg-rose-500/10 border-rose-500/20 text-rose-200 rounded-tl-none cursor-pointer hover:bg-rose-500/20 w-full'
                        : darkMode
                          ? 'bg-[#0C101B]/95 text-slate-200 border-slate-850/65 rounded-tl-none shadow-sm'
                          : 'bg-white text-slate-700 border-slate-100 rounded-tl-none shadow-sm'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                  {msg.sender === 'assistant' && msg.text.includes("Automation requires Accessibility Service") && (
                    <div className="mt-2.5 flex items-center gap-1.5 text-xs text-rose-400 font-bold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 py-1.5 px-3 rounded-xl shadow-sm justify-center">
                      <span>⚙️ Enable Accessibility Service</span>
                    </div>
                  )}
                </div>
                <span className="text-[9px] text-slate-500 mt-1 px-1 font-mono">
                  {msg.timestamp}
                </span>
              </div>
            ))}

            {/* Active Execution Task Progress Visualizer */}
            {isExecuting && activePlan && (
              <div id="execution_steps_card" className={`w-full border rounded-2xl p-5 shadow-lg flex flex-col gap-4 my-2 transition-colors duration-500 ${
                darkMode ? 'bg-[#0C101B]/95 border-slate-850/75' : 'bg-white border-slate-200/60'
              }`}>
                <div className={`flex items-center justify-between border-b pb-3 ${
                  darkMode ? 'border-slate-800' : 'border-slate-100'
                }`}>
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 animate-spin" />
                    </div>
                    <div>
                      <h4 className={`font-bold text-xs tracking-wide uppercase ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>Toseef Assistant Routine</h4>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <p className="text-slate-400 text-[10px]">Automating {activePlan.appName || 'Android App'}</p>
                      </div>
                    </div>
                  </div>
                  {getStatusBadge()}
                </div>

                {/* Automation Steps timeline */}
                <div className="flex flex-col gap-3 pl-1.5 py-1">
                  {activePlan.steps.map((step: any, idx: number) => {
                    const isDone = idx < activeStepIndex;
                    const isCurrent = idx === activeStepIndex;
                    return (
                      <div key={idx} className="flex items-start gap-3 relative">
                        {idx < activePlan.steps.length - 1 && (
                          <div className={`absolute left-[9px] top-[20px] bottom-[-16px] w-[2px] ${
                            isDone ? 'bg-emerald-500' : darkMode ? 'bg-slate-800' : 'bg-slate-100'
                          }`}></div>
                        )}
                        
                        <div className="relative shrink-0 mt-0.5">
                          {isDone ? (
                            <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[10px] shadow-sm">
                              ✓
                            </div>
                          ) : isCurrent ? (
                            <div className="w-5 h-5 rounded-full bg-blue-500/15 border border-blue-500 flex items-center justify-center">
                              <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
                            </div>
                          ) : (
                            <div className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                              darkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-500/50"></span>
                            </div>
                          )}
                        </div>

                        <div className="flex-1">
                          <p className={`text-xs font-medium leading-normal ${
                            isDone ? 'text-slate-500 line-through' : isCurrent ? (darkMode ? 'text-slate-100 font-bold' : 'text-slate-800 font-bold') : 'text-slate-500'
                          }`}>
                            {step.description}
                          </p>
                          {isCurrent && (
                            <span className="text-[9px] text-blue-400 font-sans font-semibold mt-1 block uppercase tracking-wider animate-pulse">
                              Optimizing touchscreen interaction...
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Flow controls */}
                <div className={`flex items-center gap-3 pt-2.5 border-t ${
                  darkMode ? 'border-slate-800' : 'border-slate-100'
                }`}>
                  {waitingForContextResponse === 'step_confirmation' ? (
                    <>
                      <button
                        id="cancel_step_btn"
                        onClick={() => handleCommandInput("no")}
                        className="flex-1 py-2 px-3 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-[11px] font-bold rounded-xl transition-all cursor-pointer text-center"
                      >
                        Cancel Task
                      </button>
                      <button
                        id="confirm_step_btn"
                        onClick={() => handleCommandInput("yes")}
                        className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-xl shadow-md transition-all cursor-pointer text-center"
                      >
                        Authorize Action
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        id="pause_execution_btn"
                        onClick={handlePauseToggle}
                        className="flex-1 py-2 px-3 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-[11px] font-bold rounded-xl transition-all cursor-pointer text-center"
                      >
                        Pause Automator
                      </button>
                      {waitingForConfirmation && (
                        <button
                          id="confirm_step_btn"
                          onClick={() => setWaitingForConfirmation(false)}
                          className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-xl shadow-md transition-all cursor-pointer text-center"
                        >
                          Authorize Swipe
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>
        )}

        {/* BOTTOM CHAT INPUT BAR */}
        <div className="mt-3 flex flex-col gap-2.5">
          {chatMessages.length > 1 && !isExecuting && (
            /* Inline suggestions on chat view */
            <div className="flex gap-2 overflow-x-auto py-1 scrollbar-none shrink-0">
              {waitingForContextResponse === 'contact_choice' ? (
                /* Dynamic contact choice suggestion buttons */
                (() => {
                  const lastMsg = chatMessages[chatMessages.length - 1]?.text || "";
                  let namesPart = "";
                  if (lastMsg.includes("matching '")) {
                    const match = lastMsg.match(/: ([^.]+)\./);
                    if (match && match[1]) namesPart = match[1];
                  } else if (lastMsg.includes("alternatives: ")) {
                    const match = lastMsg.match(/alternatives: ([^.]+)\./);
                    if (match && match[1]) namesPart = match[1];
                  }
                  
                  const extractedNames = namesPart
                    ? namesPart.split(",").map(name => name.trim()).filter(Boolean)
                    : [];

                  return extractedNames.map((contact: string) => (
                    <button
                      key={contact}
                      onClick={() => handleCommandInput(contact)}
                      className="px-4 py-2 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-full text-[12px] font-bold whitespace-nowrap shadow-md hover:brightness-105 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      👤 {contact}
                    </button>
                  ));
                })()
              ) : (
                <>
                  <button
                    id="suggest_whatsapp_chip"
                    onClick={() => handleSuggestClick("Send a WhatsApp message")}
                    className={`px-3 py-1.5 border rounded-full text-[11px] font-semibold whitespace-nowrap shadow-sm transition-all cursor-pointer ${
                      darkMode 
                        ? 'bg-[#0C101B]/95 hover:bg-[#111726]/95 border-slate-850/65 text-slate-300' 
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600'
                    }`}
                  >
                    💬 WhatsApp Message
                  </button>
                  <button
                    id="suggest_call_chip"
                    onClick={() => handleSuggestClick("Call Ahmed")}
                    className={`px-3 py-1.5 border rounded-full text-[11px] font-semibold whitespace-nowrap shadow-sm transition-all cursor-pointer ${
                      darkMode 
                        ? 'bg-[#0C101B]/95 hover:bg-[#111726]/95 border-slate-850/65 text-slate-300' 
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600'
                    }`}
                  >
                    📞 Call Ahmed
                  </button>
                  <button
                    id="suggest_youtube_chip"
                    onClick={() => handleSuggestClick("Play lofi beats on YouTube")}
                    className={`px-3 py-1.5 border rounded-full text-[11px] font-semibold whitespace-nowrap shadow-sm transition-all cursor-pointer ${
                      darkMode 
                        ? 'bg-[#0C101B]/95 hover:bg-[#111726]/95 border-slate-850/65 text-slate-300' 
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600'
                    }`}
                  >
                    📺 YouTube Play
                  </button>
                </>
              )}
            </div>
          )}

          {/* Fallback Text Input & Quick Voice activation combo */}
          <div className={`border p-2 flex items-center shadow-lg transition-all duration-300 rounded-2xl ${
            darkMode 
              ? 'bg-[#0C101B]/95 border-slate-800/80 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500' 
              : 'bg-white border-slate-200 focus-within:ring-2 focus-within:ring-blue-500/10 focus-within:border-blue-500'
          }`}>
            <button
              id="attachment_action_btn"
              onClick={() => alert("Files can be attached directly to complete automated requests.")}
              className={`p-2 rounded-full transition-colors shrink-0 cursor-pointer ${
                darkMode ? 'hover:bg-slate-850 text-slate-500 hover:text-slate-350' : 'hover:bg-slate-50 text-slate-400 hover:text-slate-600'
              }`}
            >
              <Plus className="w-5 h-5" />
            </button>
            
            <input
              id="consumer_chat_input"
              type="text"
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="Speak or type a command..."
              className={`flex-1 bg-transparent border-none outline-none text-sm px-2 placeholder-slate-500 font-medium ${
                darkMode ? 'text-slate-100' : 'text-slate-800'
              }`}
              disabled={isExecuting}
            />

            <div className="flex items-center gap-1.5 shrink-0">
              {userInput.trim() ? (
                <button
                  id="consumer_chat_send_btn"
                  onClick={handleSendText}
                  className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-full transition-all flex items-center justify-center cursor-pointer"
                >
                  <Send className="w-4 h-4 fill-white" />
                </button>
              ) : (
                <button
                  id="consumer_voice_trigger_btn"
                  onClick={() => startVoiceSession()}
                  className="p-2.5 bg-gradient-to-tr from-cyan-500 to-blue-600 hover:brightness-105 text-white rounded-full transition-all hover:scale-105 active:scale-95 shadow-md flex items-center justify-center animate-pulse cursor-pointer"
                  disabled={isExecuting}
                >
                  <Mic className="w-4.5 h-4.5" />
                </button>
              )}
            </div>
          </div>
        </div>

      </div>

      {/* INTUITIVE VOICE-FIRST INTERACTING FULLSCREEN OVERLAY */}
      {showVoiceOverlay && (
        <div id="voice_live_overlay" className="fixed inset-0 bg-[#040711]/98 backdrop-blur-md z-50 flex flex-col justify-between p-8 text-white font-sans transition-all duration-350">
          
          {/* Top panel */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400 animate-pulse" />
              <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">Toseef Agent Live</span>
            </div>
            <button
              id="voice_overlay_close_btn"
              onClick={cancelVoiceSession}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition-all text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-5.5 h-5.5" />
            </button>
          </div>

          {/* Central animations and orbs */}
          <div className="flex-1 flex flex-col items-center justify-center">
            
            {/* Visual Listening/Thinking/Speaking animated orb states */}
            <div className="relative w-52 h-52 mb-10 flex items-center justify-center">
              
              {/* Outer visual ripple elements */}
              <div className={`absolute inset-0 rounded-full blur-3xl opacity-35 transition-all duration-700 ${
                voiceState === 'listening' ? 'bg-cyan-500 animate-pulse' :
                voiceState === 'understanding' || voiceState === 'processing' ? 'bg-amber-500 animate-pulse' :
                voiceState === 'speaking' ? 'bg-indigo-500 animate-pulse' :
                voiceState === 'completed' ? 'bg-emerald-500 animate-pulse' :
                'bg-blue-500 animate-pulse'
              }`}></div>

              <div className={`absolute w-[120%] h-[120%] rounded-full border-2 animate-ping opacity-15 transition-all duration-500 ${
                voiceState === 'listening' ? 'border-cyan-400' :
                voiceState === 'understanding' || voiceState === 'processing' ? 'border-amber-400' :
                'border-blue-400'
              }`} style={{ animationDuration: '3s' }}></div>

              {/* Core interactive Orb Sphere */}
              <div className={`relative w-36 h-36 rounded-full bg-gradient-to-tr shadow-2xl flex flex-col items-center justify-center border border-white/20 transition-all duration-500 ${
                voiceState === 'listening' ? 'from-cyan-500 via-blue-600 to-indigo-600' :
                voiceState === 'understanding' || voiceState === 'processing' ? 'from-amber-400 via-rose-500 to-indigo-600' :
                voiceState === 'speaking' ? 'from-emerald-400 via-teal-500 to-blue-500' :
                voiceState === 'completed' ? 'from-emerald-500 to-teal-600' :
                'from-slate-700 to-slate-800'
              }`}>
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.4),transparent)] rounded-full"></div>
                {voiceState === 'completed' ? (
                  <CheckCircle className="w-14 h-14 text-white animate-bounce" />
                ) : (
                  <Mic className={`w-14 h-14 text-white ${voiceState === 'listening' ? 'scale-105 animate-pulse' : ''}`} />
                )}
              </div>
            </div>

            {/* Dynamic Sound waves */}
            {voiceState === 'listening' && (
              <div className="flex items-center gap-2 h-14 mb-10">
                <span className="w-1 rounded-full bg-cyan-400 animate-sound-bar" style={{ animationDelay: '0.1s', height: '15px' }}></span>
                <span className="w-1 rounded-full bg-blue-400 animate-sound-bar" style={{ animationDelay: '0.3s', height: '28px' }}></span>
                <span className="w-1 rounded-full bg-indigo-400 animate-sound-bar" style={{ animationDelay: '0.5s', height: '38px' }}></span>
                <span className="w-1 rounded-full bg-purple-400 animate-sound-bar" style={{ animationDelay: '0.7s', height: '20px' }}></span>
                <span className="w-1 rounded-full bg-pink-400 animate-sound-bar" style={{ animationDelay: '0.9s', height: '10px' }}></span>
              </div>
            )}

            {/* Subtitles text: "Spoken words appearing live while speaking" */}
            <div className="text-center px-6 max-w-lg w-full">
              <p className="text-2xl font-bold tracking-tight text-white mb-3 font-display">
                {voiceState === 'listening' ? 'Listening...' : 
                 voiceState === 'understanding' ? 'Understanding...' :
                 voiceState === 'processing' ? 'Processing Action...' :
                 voiceState === 'speaking' ? 'Speaking...' : 'Ready'}
              </p>
              
              {/* Real-time speech result transcript */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4 min-h-[70px] flex items-center justify-center shadow-inner">
                <p className="text-cyan-200 text-sm md:text-base font-semibold leading-relaxed tracking-normal italic">
                  {liveTranscript || 'Start speaking naturally...'}
                </p>
              </div>
            </div>

          </div>

          {/* Overlay controls */}
          <div className="flex items-center justify-center gap-6 pb-4">
            <button
              id="voice_overlay_mute_btn"
              onClick={() => setMicMuted(!micMuted)}
              className={`p-4 rounded-full transition-all ${
                micMuted ? 'bg-rose-500 text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
              } cursor-pointer`}
            >
              {micMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <button
              id="voice_overlay_end_btn"
              onClick={cancelVoiceSession}
              className="px-8 py-3.5 bg-rose-600 hover:bg-rose-700 font-bold rounded-full transition-all shadow-lg text-xs tracking-wider uppercase cursor-pointer"
            >
              End Session
            </button>
          </div>

        </div>
      )}

    </div>
  );
}
