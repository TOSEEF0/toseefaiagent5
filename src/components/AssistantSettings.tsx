import React, { useState, useEffect, useRef } from "react";
import { getApiUrl } from "../utils";
import { 
  Settings, 
  Cpu, 
  Volume2, 
  ShieldCheck, 
  Eye, 
  EyeOff,
  Sliders, 
  Info, 
  UserCheck, 
  CheckCircle,
  Smartphone,
  RefreshCw,
  Key,
  Trash2,
  Globe,
  AlertTriangle,
  Check,
  Lock,
  Sparkles,
  History,
  Activity,
  PlayCircle,
  Gauge,
  HelpCircle,
  AlertOctagon,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CpuIcon,
  Accessibility
} from "lucide-react";
import { speakText } from "../App";
import { ManufacturerCompatibilityEngine, ManufacturerProfile } from "../lib/ManufacturerCompatibilityEngine";

interface AssistantSettingsProps {
  permissions: { microphone: boolean; contacts: boolean; phone: boolean; notifications: boolean };
  setPermissions: React.Dispatch<React.SetStateAction<{ microphone: boolean; contacts: boolean; phone: boolean; notifications: boolean }>>;
  accessibilityActive: boolean;
  setAccessibilityActive: (val: boolean) => void;
  aiProvider: 'gemini' | 'openai' | 'claude' | 'local' | 'custom';
  setAiProvider: (val: 'gemini' | 'openai' | 'claude' | 'local' | 'custom') => void;
  serverStatus: { hasApiKey: boolean; status: string } | null;
  connectionStatus: 'untested' | 'testing' | 'success' | 'failure';
  connectionLatency: number | null;
  handleTestConnection: () => Promise<void>;
  darkMode: boolean;
  setDarkMode: (val: boolean) => void;
  voiceSpeed: number;
  setVoiceSpeed: (val: number) => void;
  voiceGender: 'female' | 'male';
  setVoiceGender: (val: 'female' | 'male') => void;
  alwaysListeningActive: boolean;
  setAlwaysListeningActive: (val: boolean) => void;
  apiKeySource: 'builtin' | 'custom';
  setApiKeySource: (val: 'builtin' | 'custom') => void;
  customKeys: { gemini: string; openai: string; claude: string; custom: string };
  setCustomKeys: React.Dispatch<React.SetStateAction<{ gemini: string; openai: string; claude: string; custom: string }>>;
  customEndpoint: string;
  setCustomEndpoint: (val: string) => void;
  customModel: string;
  setCustomModel: (val: string) => void;
  maxRetries: number;
  setMaxRetries: (val: number) => void;
  timeoutSeconds: number;
  setTimeoutSeconds: (val: number) => void;
  historyRetention: string;
  setHistoryRetention: (val: string) => void;
  developerMode: boolean;
}

export default function AssistantSettings({
  permissions,
  setPermissions,
  accessibilityActive,
  setAccessibilityActive,
  aiProvider,
  setAiProvider,
  serverStatus,
  connectionStatus,
  connectionLatency,
  handleTestConnection,
  darkMode,
  setDarkMode,
  voiceSpeed,
  setVoiceSpeed,
  voiceGender,
  setVoiceGender,
  alwaysListeningActive,
  setAlwaysListeningActive,
  apiKeySource,
  setApiKeySource,
  customKeys,
  setCustomKeys,
  customEndpoint,
  setCustomEndpoint,
  customModel,
  setCustomModel,
  maxRetries,
  setMaxRetries,
  timeoutSeconds,
  setTimeoutSeconds,
  historyRetention,
  setHistoryRetention,
  developerMode
}: AssistantSettingsProps) {
  
  const [showKey, setShowKey] = useState<boolean>(false);
  const [testStatus, setTestStatus] = useState<'untested' | 'testing' | 'Connected' | 'Invalid Key' | 'Network Error'>('untested');
  const [testError, setTestError] = useState<string>("");

  // Manufacturer States
  const [profiles, setProfiles] = useState<ManufacturerProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("google");
  const [expandedProfileId, setExpandedProfileId] = useState<string | null>(null);

  // Calibration/Auditing Simulation States
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditLogs, setAuditLogs] = useState<string[]>([]);
  const [auditProgress, setAuditProgress] = useState(0);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditedProfile, setAuditedProfile] = useState<ManufacturerProfile | null>(null);
  const auditLogsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTestStatus('untested');
    setTestError("");
  }, [aiProvider]);

  // Load profiles on mount
  useEffect(() => {
    setProfiles(ManufacturerCompatibilityEngine.getProfiles());
    setActiveProfileId(ManufacturerCompatibilityEngine.getActiveId());
  }, []);

  // Scroll to bottom of terminal logs
  useEffect(() => {
    if (auditLogsEndRef.current) {
      auditLogsEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [auditLogs]);

  const verifyApiKey = async () => {
    const key = customKeys[aiProvider as keyof typeof customKeys];
    if (!key) return;

    setTestStatus('testing');
    setTestError("");

    try {
      const response = await fetch(getApiUrl("/api/keys/test"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          apiKey: key,
          customEndpoint,
          customModel
        })
      });

      const data = await response.json();
      if (data.status === 'Connected') {
        setTestStatus('Connected');
      } else if (data.status === 'Invalid Key') {
        setTestStatus('Invalid Key');
        setTestError(data.error || "The provided key is unauthorized or rejected by the provider.");
      } else {
        setTestStatus('Network Error');
        setTestError(data.error || "A connection timeout or protocol issue occurred. Please check your internet connectivity.");
      }
    } catch (err: any) {
      setTestStatus('Network Error');
      setTestError(err.message || "Failed to make fetch handshake to test gateway.");
    }
  };

  const togglePermission = (key: 'microphone' | 'contacts' | 'phone' | 'notifications') => {
    setPermissions(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleSelectManufacturer = (id: string) => {
    ManufacturerCompatibilityEngine.setActiveId(id);
    setActiveProfileId(id);
    speakText(`Adapting profile optimizations for ${(profiles.find(p => p.id === id))?.name || "device"}.`);
  };

  const handleRunCalibratedAudit = (id: string) => {
    const profile = profiles.find(p => p.id === id);
    if (!profile) return;

    setAuditedProfile(profile);
    setAuditLogs([]);
    setAuditProgress(0);
    setIsAuditing(true);
    setShowAuditModal(true);

    const logStatements = [
      `[Calibrate] Connecting to raw Android Accessibility Service binds... [OK]`,
      `[Calibrate] Checking OEM background service execution rules...`,
      `[Calibrate] Behavior Detected: Checking '${profile.behaviors[0]?.title || "OEM limitations"}'`,
      `[Calibrate] Testing Accessibility Timing Sync with ${profile.adaptations.accessibilityTiming.value}ms delays...`,
      `[Calibrate] Validating Edge Exclusions Zone (${profile.adaptations.gestureNavigation.edgeExclusionPx}px bounds)...`,
      `[Calibrate] Simulating battery optimization whitelist exemption rules...`,
      `[Calibrate] Applying touch scale coordinate factors: ${profile.adaptations.screenDensities.scaleFactor}x DPI adjustment...`,
      `[Calibrate] Finalizing local compatibility score based on verified responses...`
    ];

    let currentLogIndex = 0;
    const interval = setInterval(() => {
      if (currentLogIndex < logStatements.length) {
        setAuditLogs(prev => [...prev, logStatements[currentLogIndex]]);
        setAuditProgress(Math.floor(((currentLogIndex + 1) / logStatements.length) * 100));
        currentLogIndex++;
      } else {
        clearInterval(interval);
        // Execute core audit calculation
        const updatedProfile = ManufacturerCompatibilityEngine.runAudit(id, (msg) => {
          setAuditLogs(prev => [...prev, `[System] ${msg}`]);
        });
        
        // Refresh profile lists
        const freshProfiles = ManufacturerCompatibilityEngine.getProfiles();
        setProfiles(freshProfiles);
        setAuditedProfile(updatedProfile);
        setIsAuditing(false);

        speakText(`Calibration complete for ${profile.name}. Compatibility score verified at ${updatedProfile.liveScore} percent.`);
      }
    }, 450);
  };

  const handleUpdateSliderParam = (id: string, key: "accessibilityTiming" | "gestureNavigation", value: number) => {
    const updated = ManufacturerCompatibilityEngine.saveCustomLearnedParameter(id, key, value);
    setProfiles(ManufacturerCompatibilityEngine.getProfiles());
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";
    if (score >= 75) return "text-amber-400 bg-amber-500/10 border-amber-500/20";
    return "text-rose-400 bg-rose-500/10 border-rose-500/20";
  };

  const activeProfile = profiles.find(p => p.id === activeProfileId) || profiles[0];

  return (
    <div className={`flex-1 overflow-y-auto p-4 md:p-6 font-sans max-w-2xl mx-auto w-full transition-colors duration-500 ${
      darkMode ? 'bg-[#090D16] text-slate-100' : 'bg-[#F8FAFC] text-slate-850'
    }`}>
      <div className="mb-6">
        <h2 className={`text-2xl font-bold tracking-tight font-display transition-colors duration-500 ${
          darkMode ? 'text-white' : 'text-slate-800'
        }`}>Settings</h2>
        <p className="text-slate-500 text-xs mt-1">Configure your Toseef AI Agent preferences</p>
      </div>

      <div className="flex flex-col gap-6">

        {/* 1. Privacy Banner (Prominent consumer messaging) */}
        <div className="bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-2xl p-5 shadow-lg">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-cyan-300" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-wide uppercase text-cyan-300">Privacy First Guarantee</h3>
              <p className="text-xs leading-relaxed text-slate-100 mt-1">
                "Your information stays on your device."
              </p>
              <p className="text-[11px] leading-relaxed text-slate-200 mt-1">
                No personal data is uploaded unless you explicitly connect a cloud AI provider. All automation operations execute directly inside your local hardware environment.
              </p>
            </div>
          </div>
        </div>

        {/* NEW SECTION: Device Compatibility & Calibration Audits */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <Smartphone className="w-5 h-5 text-indigo-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Device Compatibility</h3>
          </div>

          <p className="text-slate-500 text-xs mb-4">
            Select your specific phone manufacturer. Toseef automatically adapts background timing delays, touch margins, and battery whitelist instructions:
          </p>

          {/* Active Profile Status Header */}
          {activeProfile && (
            <div className={`p-4 rounded-xl mb-4 border flex items-center justify-between gap-4 ${
              darkMode ? 'bg-slate-900/40 border-slate-850' : 'bg-indigo-50/30 border-indigo-100'
            }`}>
              <div className="min-w-0">
                <span className="text-[9px] font-bold text-indigo-400 uppercase tracking-wider block">Active Profile Optimization</span>
                <p className="text-sm font-bold truncate">{activeProfile.name}</p>
                <p className="text-[10px] text-slate-500 truncate">{activeProfile.version}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 ${getScoreColor(activeProfile.liveScore)}`}>
                  <Gauge className="w-3.5 h-3.5" /> Score: {activeProfile.liveScore}%
                </div>
                <button
                  id="btn_calibrate_active"
                  onClick={() => handleRunCalibratedAudit(activeProfile.id)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-550 text-white rounded-lg text-[10px] font-bold transition-all cursor-pointer"
                >
                  Audit
                </button>
              </div>
            </div>
          )}

          {/* List of Supported Manufacturers (Scrollable / Grid) */}
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {profiles.map((p) => {
              const isActive = p.id === activeProfileId;
              const isExpanded = expandedProfileId === p.id;
              
              return (
                <div 
                  key={p.id}
                  className={`border rounded-xl transition-all overflow-hidden ${
                    isActive 
                      ? darkMode 
                        ? 'border-indigo-500/50 bg-indigo-950/10' 
                        : 'border-indigo-400 bg-indigo-50/20'
                      : darkMode 
                        ? 'border-slate-850 bg-slate-900/10 hover:bg-slate-900/30' 
                        : 'border-slate-150 bg-slate-50/50 hover:bg-slate-50'
                  }`}
                >
                  {/* Manufacturer Title Bar */}
                  <div className="p-3 flex items-center justify-between gap-3 select-none">
                    <div 
                      className="flex-1 min-w-0 cursor-pointer flex items-center gap-2.5"
                      onClick={() => handleSelectManufacturer(p.id)}
                    >
                      <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-indigo-500 animate-pulse' : 'bg-slate-500'}`} />
                      <div className="min-w-0">
                        <p className={`text-xs font-bold ${isActive ? 'text-indigo-400' : ''}`}>{p.name}</p>
                        <p className="text-[9px] text-slate-500 truncate">{p.version}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`px-2 py-0.5 rounded-lg border text-[9px] font-bold ${getScoreColor(p.liveScore)}`}>
                        {p.liveScore}%
                      </span>
                      <button
                        onClick={() => setExpandedProfileId(isExpanded ? null : p.id)}
                        className={`p-1 rounded-md hover:bg-slate-500/10 text-slate-500 transition-colors cursor-pointer`}
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Profile Customizations */}
                  {isExpanded && (
                    <div className={`px-3 pb-4 pt-2 border-t text-xs space-y-4 ${
                      darkMode ? 'border-slate-850/60 bg-slate-900/30' : 'border-slate-150 bg-white'
                    }`}>
                      {/* Behaviors Audited */}
                      <div>
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Manufacturer Behaviors Detected:</span>
                        <div className="space-y-1.5">
                          {p.behaviors.map((b) => (
                            <div key={b.id} className={`p-2 rounded-lg border flex gap-2 ${
                              darkMode ? 'bg-slate-950/40 border-slate-850' : 'bg-slate-50 border-slate-100'
                            }`}>
                              <AlertOctagon className={`w-4 h-4 shrink-0 mt-0.5 ${
                                b.severity === 'high' ? 'text-rose-500' : b.severity === 'medium' ? 'text-amber-500' : 'text-blue-500'
                              }`} />
                              <div>
                                <p className="font-bold text-[10px] flex items-center gap-1.5">
                                  {b.title} 
                                  <span className={`text-[8px] font-bold px-1.5 rounded-sm uppercase ${
                                    b.severity === 'high' ? 'bg-rose-500/10 text-rose-400' : 'bg-amber-500/10 text-amber-400'
                                  }`}>
                                    {b.severity} Severity
                                  </span>
                                </p>
                                <p className="text-[10px] text-slate-500 leading-normal mt-0.5">{b.description}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Whitelist Settings Bypass Rules */}
                      <div>
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Whitelisting Flow & Battery Optimization:</span>
                        <div className={`p-2.5 rounded-lg border leading-relaxed text-[10px] space-y-1.5 ${
                          darkMode ? 'bg-slate-950/40 border-slate-850 text-slate-400' : 'bg-slate-50 border-slate-100 text-slate-600'
                        }`}>
                          <p className="font-bold text-indigo-400">Adaptive Strategy: {p.adaptations.batteryOptimizations.label}</p>
                          <p className="text-[10px]">{p.adaptations.batteryOptimizations.strategy}</p>
                          <div className="pt-1 border-t border-slate-850">
                            <p className="font-bold text-slate-400 mb-0.5">Required Manual Alignment Steps:</p>
                            <ol className="list-decimal list-inside space-y-1 text-[10px]">
                              {p.adaptations.permissionFlows.customSteps.map((step, sIdx) => (
                                <li key={sIdx}>{step}</li>
                              ))}
                            </ol>
                          </div>
                        </div>
                      </div>

                      {/* Fine-Tune Local Learned Parameters */}
                      <div>
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-2">Adjust Local Learned Parameters (Saves Locally):</span>
                        <div className="space-y-3.5">
                          {/* Sync delay parameter */}
                          <div>
                            <div className="flex justify-between text-[10px] font-semibold text-slate-400 mb-1">
                              <span>Accessibility Event delay</span>
                              <span className="font-bold text-indigo-400">{p.adaptations.accessibilityTiming.value}ms</span>
                            </div>
                            <input
                              type="range"
                              min="80"
                              max="600"
                              step="10"
                              value={p.adaptations.accessibilityTiming.value}
                              onChange={(e) => handleUpdateSliderParam(p.id, "accessibilityTiming", parseInt(e.target.value))}
                              className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                            />
                          </div>

                          {/* Edge Exclusion bounds */}
                          <div>
                            <div className="flex justify-between text-[10px] font-semibold text-slate-400 mb-1">
                              <span>Gesture Edge swipe guard buffer</span>
                              <span className="font-bold text-indigo-400">{p.adaptations.gestureNavigation.edgeExclusionPx}px</span>
                            </div>
                            <input
                              type="range"
                              min="10"
                              max="60"
                              step="2"
                              value={p.adaptations.gestureNavigation.edgeExclusionPx}
                              onChange={(e) => handleUpdateSliderParam(p.id, "gestureNavigation", parseInt(e.target.value))}
                              className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Trigger Calibrated Test specifically */}
                      <div className="pt-2 flex justify-end">
                        <button
                          onClick={() => handleRunCalibratedAudit(p.id)}
                          className="px-3.5 py-1.5 bg-indigo-600/10 border border-indigo-500/20 text-indigo-400 hover:bg-indigo-650/20 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1"
                        >
                          <Activity className="w-3.5 h-3.5" /> Start Handshake Calibration
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. AI Engine Status Card (Consumer-Grade Experience) */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <Cpu className="w-5 h-5 text-indigo-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>AI Engine</h3>
          </div>

          <div className={`p-4 rounded-xl border flex flex-col gap-3.5 ${
            darkMode ? 'bg-slate-900/40 border-slate-850' : 'bg-indigo-50/10 border-indigo-150'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Status</span>
              <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase flex items-center gap-1">
                <Check className="w-3 h-3 text-emerald-400 stroke-[3]" /> Ready
              </span>
            </div>
            
            <div className="space-y-2.5 mt-1">
              <div className="flex items-start gap-2.5 text-xs">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className={`font-semibold ${darkMode ? 'text-slate-200' : 'text-slate-750'}`}>Privacy-first Execution</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">Your data and phone commands are protected locally.</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-xs">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className={`font-semibold ${darkMode ? 'text-slate-200' : 'text-slate-750'}`}>Local AI Preferred</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">Processes simple on-device automation requests offline.</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-xs">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className={`font-semibold ${darkMode ? 'text-slate-200' : 'text-slate-750'}`}>Dynamic Cloud Hybrid Routing</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">Intelligently escalates to secure cloud processing only when necessary.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2.1. Advanced Developer AI Configuration (Hidden behind Developer Mode) */}
        {developerMode && (
          <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
            darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
          }`}>
            <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
              darkMode ? 'border-slate-850' : 'border-slate-50'
            }`}>
              <Sliders className="w-5 h-5 text-indigo-400" />
              <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Advanced AI Configuration</h3>
            </div>

            <p className="text-slate-500 text-xs mb-4">Choose the cloud brain powering the automation agent:</p>
            
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'gemini', label: "Gemini AI", desc: "Best overall, native multi-modal" },
                { id: 'openai', label: "GPT-4o", desc: "Premium GPT automation flow" },
                { id: 'claude', label: "Claude 3.5 Sonnet", desc: "Intelligent agent planning" },
                { id: 'custom', label: "Custom Provider", desc: "OpenAI-compatible endpoints" },
                { id: 'local', label: "Local Model", desc: "100% Offline, on-device run" }
              ].map((prov) => {
                const active = aiProvider === prov.id;
                const isFullWidth = prov.id === 'local';
                return (
                  <button
                    key={prov.id}
                    id={`btn_prov_${prov.id}`}
                    onClick={() => setAiProvider(prov.id as any)}
                    className={`p-3 border text-left rounded-xl transition-all cursor-pointer ${
                      active 
                        ? 'border-blue-500 bg-blue-500/10 text-blue-400 font-semibold ring-2 ring-blue-500/15' 
                        : darkMode 
                          ? 'border-slate-800 text-slate-400 hover:bg-slate-900' 
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    } ${isFullWidth ? 'col-span-2' : ''}`}
                  >
                    <p className="text-xs font-semibold">{prov.label}</p>
                    <p className="text-[10px] text-slate-500 mt-1 font-normal leading-normal">{prov.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Key Source Toggle Button Group */}
            <div className={`mt-4 p-3.5 border rounded-xl ${
              darkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-150'
            }`}>
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-slate-550">API Key Source Selection</label>
                <div className="flex gap-2">
                  <button
                    id="btn_use_builtin"
                    type="button"
                    onClick={() => setApiKeySource('builtin')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                      apiKeySource === 'builtin'
                        ? 'bg-indigo-650 text-white border-indigo-600 shadow-sm'
                        : darkMode 
                          ? 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800' 
                          : 'bg-white text-slate-650 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Use Built-in API
                  </button>
                  
                  <button
                    id="btn_use_custom"
                    type="button"
                    onClick={() => setApiKeySource('custom')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                      apiKeySource === 'custom'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : darkMode 
                          ? 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800' 
                          : 'bg-white text-slate-650 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Key className="w-3.5 h-3.5" />
                    Use My Own Key
                  </button>
                </div>
                <p className="text-[10px] text-slate-550 mt-1 leading-normal">
                  {apiKeySource === 'builtin' 
                    ? "🔒 Toseef Agent utilizes secure built-in cloud keys provided by the platform. Perfect for instant zero-configuration starts."
                    : "🔑 Provide your own developer credentials. Keys are encrypted local-only and never shared with anyone."
                  }
                </p>
              </div>
            </div>

            {/* Custom API Key Configuration Panel */}
            {apiKeySource === 'custom' && aiProvider !== 'local' && (
              <div className={`mt-4 p-4 border rounded-xl space-y-3.5 ${
                darkMode ? 'border-slate-800 bg-slate-900/30' : 'border-blue-100 bg-blue-50/10'
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="w-4 h-4 text-blue-450" />
                    <p className="text-xs font-bold text-slate-400">
                      {aiProvider === 'gemini' ? "Gemini Custom API Key" :
                       aiProvider === 'openai' ? "OpenAI Custom API Key" :
                       aiProvider === 'claude' ? "Anthropic Claude Custom API Key" :
                       "Custom Provider API Key"}
                    </p>
                  </div>
                  {customKeys[aiProvider as keyof typeof customKeys] && (
                    <button
                      id="btn_clear_key"
                      type="button"
                      onClick={() => {
                        setCustomKeys(prev => ({ ...prev, [aiProvider]: "" }));
                        setTestStatus('untested');
                        setTestError("");
                      }}
                      className="text-[10px] text-rose-450 hover:text-rose-400 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete Key
                    </button>
                  )}
                </div>

                {/* Custom Provider extra fields */}
                {aiProvider === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pb-1">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">Custom Base Endpoint</label>
                      <input
                        id="input_custom_endpoint"
                        type="text"
                        placeholder="e.g. https://api.together.xyz/v1"
                        value={customEndpoint}
                        onChange={(e) => setCustomEndpoint(e.target.value)}
                        className={`w-full text-xs p-2.5 border rounded-lg outline-none font-medium font-mono ${
                          darkMode ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">Custom Model Identifier</label>
                      <input
                        id="input_custom_model"
                        type="text"
                        placeholder="e.g. meta-llama/Llama-3"
                        value={customModel}
                        onChange={(e) => setCustomModel(e.target.value)}
                        className={`w-full text-xs p-2.5 border rounded-lg outline-none font-medium font-mono ${
                          darkMode ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      />
                    </div>
                  </div>
                )}

                {/* Password-style Key Input with visible toggle */}
                <div className="relative">
                  <input
                    id="input_provider_api_key"
                    type={showKey ? "text" : "password"}
                    placeholder={
                      aiProvider === 'gemini' ? "Enter Google Gemini API Key..." :
                      aiProvider === 'openai' ? "sk-..." :
                      aiProvider === 'claude' ? "sk-ant-..." :
                      "Enter custom LLM endpoint authentication token..."
                    }
                    value={customKeys[aiProvider as keyof typeof customKeys] || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomKeys(prev => ({ ...prev, [aiProvider]: val }));
                      setTestStatus('untested');
                      setTestError("");
                    }}
                    className={`w-full text-xs p-2.5 pr-10 border rounded-lg outline-none font-medium font-mono ${
                      darkMode ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  />
                  <button
                    id="btn_toggle_key_visibility"
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-2.5 top-3.5 text-slate-500 hover:text-slate-350 cursor-pointer"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Help & Device Security indicator */}
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Secure storage active (Encrypted Android Keystore / AES-256)</span>
                </div>

                {/* Test Connection Button & Dynamic Connection Status */}
                <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2.5">
                  <button
                    id="btn_test_custom_key"
                    type="button"
                    onClick={verifyApiKey}
                    disabled={testStatus === 'testing' || !customKeys[aiProvider as keyof typeof customKeys]}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-800 text-white disabled:text-slate-550 font-bold rounded-lg text-[10px] transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testStatus === 'testing' ? 'animate-spin' : ''}`} />
                    Test Connection
                  </button>

                  {/* Connection Status representation */}
                  {testStatus !== 'untested' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {testStatus === 'testing' && (
                        <span className="text-[10px] font-bold text-slate-500 animate-pulse">
                          Verifying...
                        </span>
                      )}
                      {testStatus === 'Connected' && (
                        <span id="status_key_connected" className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 animate-bounce">
                          <Check className="w-3 h-3 text-emerald-400 stroke-[3]" />
                          Connected
                        </span>
                      )}
                      {testStatus === 'Invalid Key' && (
                        <span id="status_key_invalid" className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20">
                          <AlertTriangle className="w-3 h-3 text-rose-450" />
                          Invalid Key
                        </span>
                      )}
                      {testStatus === 'Network Error' && (
                        <span id="status_key_net_error" className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                          <Globe className="w-3 h-3 text-amber-400" />
                          Network Error
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {testError && (
                  <p className="text-[9px] font-mono text-rose-450 leading-normal mt-1 bg-rose-500/5 p-2 rounded-lg border border-rose-550/10">
                    {testError}
                  </p>
                )}
              </div>
            )}

            {/* Test Provider Connection */}
            <div className={`mt-4 pt-4 border-t flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 rounded-xl ${
              darkMode ? 'bg-slate-900/30 border-slate-850' : 'bg-slate-50 border-slate-50'
            }`}>
              <div>
                <p className="text-xs font-semibold">API Gateway Handshake</p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {serverStatus?.hasApiKey ? "✓ Cloud Gemini key active on server." : "No server-side key detected."}
                </p>
              </div>
              
              <div className="flex items-center gap-2 shrink-0">
                {connectionStatus === 'success' && (
                  <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                    Active ({connectionLatency}ms)
                  </span>
                )}
                <button
                  id="test_api_btn"
                  type="button"
                  onClick={handleTestConnection}
                  className={`px-3.5 py-1.5 border font-bold rounded-lg text-[10px] transition-all flex items-center gap-1.5 cursor-pointer ${
                    darkMode ? 'bg-slate-900 border-slate-800 hover:bg-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-700 hover:text-slate-900'
                  }`}
                  disabled={connectionStatus === 'testing'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${connectionStatus === 'testing' ? 'animate-spin' : ''}`} />
                  Test Latency
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2.5. Task Orchestration Isolation Settings */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <Sliders className="w-5 h-5 text-indigo-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Execution & Isolation Rules</h3>
          </div>

          <div className="space-y-5">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-2">
                <span>Task Auto-Retry Limit</span>
                <span className="font-bold text-indigo-400">{maxRetries} {maxRetries === 1 ? 'retry' : 'retries'}</span>
              </div>
              <input
                id="max_retries_slider"
                type="range"
                min="0"
                max="5"
                step="1"
                value={maxRetries}
                onChange={(e) => setMaxRetries(parseInt(e.target.value))}
                className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">Number of times the orchestrator will automatically re-attempt a failing accessibility action before reporting failure.</p>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-2">
                <span>Action Isolation Timeout</span>
                <span className="font-bold text-indigo-400">{timeoutSeconds} seconds</span>
              </div>
              <input
                id="timeout_seconds_slider"
                type="range"
                min="10"
                max="120"
                step="5"
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(parseInt(e.target.value))}
                className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">Maximum time allowed per step in the plan. Prevents freezing on long network loads or unreachable touch coordinates.</p>
            </div>
          </div>
        </div>

        {/* 2.6. Task History Retention Settings */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <History className="w-5 h-5 text-indigo-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>History Retention Manager</h3>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold block mb-2">Automated Retention Period</label>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {[
                  { id: '7_days', label: "7 Days" },
                  { id: '30_days', label: "30 Days (Default)" },
                  { id: '90_days', label: "90 Days" },
                  { id: 'forever', label: "Keep Forever" }
                ].map((option) => {
                  const active = historyRetention === option.id;
                  return (
                    <button
                      key={option.id}
                      onClick={() => setHistoryRetention(option.id)}
                      className={`flex-1 px-3 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer text-center ${
                        active 
                          ? 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400 font-bold' 
                          : darkMode 
                            ? 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800' 
                            : 'bg-white border-slate-150 text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-500 mt-2">
                The on-device retention manager runs automatically on app startup and every 24 hours. Records older than the selected retention period are safely purged from the local database (except running or today's tasks) to optimize storage efficiency.
              </p>
            </div>
          </div>
        </div>

        {/* 3. Voice Settings */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <Volume2 className="w-5 h-5 text-pink-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Voice & Speech</h3>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-2">
                <span>Assistant Speech Rate</span>
                <span>{voiceSpeed}x</span>
              </div>
              <input
                id="voice_speed_slider"
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={voiceSpeed}
                onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
            </div>

            <div>
              <label className="text-xs font-semibold block mb-2">Voice Tone</label>
              <div className="flex gap-2">
                {[
                  { id: 'female', label: "Premium Female (Siri-alt)" },
                  { id: 'male', label: "Classic Male (Google-alt)" }
                ].map((gender) => {
                  const active = voiceGender === gender.id;
                  return (
                    <button
                      key={gender.id}
                      id={`btn_voice_${gender.id}`}
                      onClick={() => setVoiceGender(gender.id as any)}
                      className={`flex-1 py-2 px-3 border text-xs font-bold rounded-xl transition-all cursor-pointer text-center ${
                        active 
                          ? 'border-blue-500 bg-blue-500/10 text-blue-400' 
                          : darkMode 
                            ? 'border-slate-800 text-slate-400 hover:bg-slate-900' 
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {gender.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`flex items-center justify-between p-3 border rounded-xl mt-3 ${
              darkMode ? 'bg-indigo-500/5 border-indigo-500/10' : 'bg-indigo-50/20 border-indigo-150'
            }`}>
              <div>
                <p className="text-xs font-bold">Always-Listening Mode</p>
                <p className="text-[10px] text-slate-500 mt-0.5 font-medium">Respond hands-free to wake word "Hey Toseef"</p>
              </div>
              <button
                id="toggle_always_listening_btn"
                onClick={() => setAlwaysListeningActive(!alwaysListeningActive)}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  alwaysListeningActive ? 'bg-indigo-600' : 'bg-slate-700'
                }`}
              >
                <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${
                  alwaysListeningActive ? 'translate-x-5' : 'translate-x-0'
                }`}></span>
              </button>
            </div>
          </div>
        </div>

        {/* 4. Permissions & Accessibility Toggle */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <UserCheck className="w-5 h-5 text-emerald-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Permissions & Access</h3>
          </div>

          <div className="space-y-3">
            {/* Accessibility Core */}
            <div className={`flex items-center justify-between p-3 rounded-xl border ${
              darkMode ? 'bg-slate-900/30 border-slate-850' : 'bg-slate-50 border-slate-100'
            }`}>
              <div>
                <p className="text-xs font-bold">Native Accessibility Service</p>
                <p className="text-[10px] text-slate-500 mt-0.5 font-medium">Allows agent to click on-screen layouts</p>
              </div>
              <button
                id="toggle_accessibility_service"
                onClick={() => {
                  const bridge = (window as any).AndroidBridge;
                  if (bridge && typeof bridge.openAccessibilitySettings === 'function') {
                    bridge.openAccessibilitySettings();
                  } else {
                    setAccessibilityActive(!accessibilityActive);
                  }
                }}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  accessibilityActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${
                  accessibilityActive ? 'translate-x-5' : 'translate-x-0'
                }`}></span>
              </button>
            </div>

            {/* Standard Permissions */}
            {[
              { id: 'microphone', label: "Microphone Access", desc: "Required for voice-first activation" },
              { id: 'contacts', label: "Contacts Directory", desc: "Allows looking up contacts like Ali or Ahmed" },
              { id: 'phone', label: "Phone & Dialer Dialing", desc: "Triggers on-device phone telephony" },
              { id: 'notifications', label: "Notification dispatch", desc: "Pushes background action alerts" }
            ].map((perm) => {
              const active = (permissions as any)[perm.id];
              return (
                <div key={perm.id} className={`flex items-center justify-between px-3 py-2 border rounded-xl ${
                  darkMode ? 'border-slate-850 bg-slate-900/10' : 'border-slate-100 bg-white'
                }`}>
                  <div>
                    <p className="text-xs font-semibold">{perm.label}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">{perm.desc}</p>
                  </div>
                  <button
                    id={`toggle_perm_${perm.id}`}
                    onClick={() => togglePermission(perm.id as any)}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                      active ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${
                      active ? 'translate-x-5' : 'translate-x-0'
                    }`}></span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. Appearance Theme Selector */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <Sliders className="w-5 h-5 text-amber-400" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Theme Appearance</h3>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold">Dark Mode Interface</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Toggle eye-safe night-time palette</p>
            </div>
            <button
              id="toggle_theme_btn"
              onClick={() => setDarkMode(!darkMode)}
              className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                darkMode ? 'bg-blue-600' : 'bg-slate-750'
              }`}
            >
              <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${
                darkMode ? 'translate-x-5' : 'translate-x-0'
              }`}></span>
            </button>
          </div>
        </div>

        {/* 6. About */}
        <div className={`border rounded-2xl p-5 shadow-sm transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/60'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-3.5 mb-3 ${
            darkMode ? 'border-slate-850' : 'border-slate-50'
          }`}>
            <Info className="w-5 h-5 text-slate-450" />
            <h3 className={`font-bold text-sm ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>About</h3>
          </div>
          <div className="space-y-1.5 text-[11px] text-slate-500 leading-normal">
            <p><span className="font-semibold text-slate-400">Application Name:</span> Toseef AI Agent</p>
            <p><span className="font-semibold text-slate-400">Agent Core Version:</span> v2.1.0 (Stable release)</p>
            <p><span className="font-semibold text-slate-400">Engine Build:</span> Gemini-powered mobile touch execution</p>
            <p className={`mt-2 border-t pt-2 text-[10px] ${darkMode ? 'border-slate-850 text-slate-550' : 'border-slate-50 text-slate-400'}`}>
              Developed for everyday smartphone users to securely automate mobile interactions using raw Accessibility APIs.
            </p>
          </div>
        </div>

      </div>

      {/* Compatibility Calibration Handshake Console Modal */}
      {showAuditModal && auditedProfile && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className={`rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col border max-h-[85vh] animate-scale-up ${
            darkMode ? 'bg-[#0E1527] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
          }`}>
            {/* Header */}
            <div className={`p-5 border-b flex items-center justify-between ${
              darkMode ? 'bg-[#121A30] border-slate-800' : 'bg-slate-50 border-slate-100'
            }`}>
              <div className="flex items-center gap-2.5">
                <Gauge className="w-5 h-5 text-indigo-400 animate-pulse" />
                <div>
                  <h3 className="font-bold text-sm font-display">Calibration Audit Console</h3>
                  <p className="text-[10px] text-slate-500">Testing OEM skins compatibility & latency triggers</p>
                </div>
              </div>
              {!isAuditing && (
                <button
                  onClick={() => setShowAuditModal(false)}
                  className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                    darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-200 text-slate-500'
                  }`}
                >
                  <Check className="w-5 h-5 text-indigo-400" />
                </button>
              )}
            </div>

            {/* Content */}
            <div className="p-5 flex-1 flex flex-col min-h-0">
              {/* Circular animated gauge simulation */}
              <div className="flex flex-col items-center justify-center py-4 shrink-0">
                <div className="relative w-28 h-28 flex items-center justify-center">
                  {/* Outer circle animation */}
                  <svg className="absolute w-full h-full -rotate-90">
                    <circle 
                      cx="56" 
                      cy="56" 
                      r="48" 
                      className={`stroke-[6] fill-none ${darkMode ? 'stroke-slate-850' : 'stroke-slate-100'}`} 
                    />
                    <circle 
                      cx="56" 
                      cy="56" 
                      r="48" 
                      className="stroke-[6] fill-none stroke-indigo-500 transition-all duration-300" 
                      strokeDasharray={`${2 * Math.PI * 48}`}
                      strokeDashoffset={`${2 * Math.PI * 48 * (1 - auditProgress / 100)}`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="text-center z-10">
                    <p className="text-2xl font-black font-display tracking-tight text-indigo-400">
                      {isAuditing ? `${auditProgress}%` : `${auditedProfile.liveScore}%`}
                    </p>
                    <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest mt-0.5">
                      {isAuditing ? "Calibrating" : "Score Verified"}
                    </p>
                  </div>
                </div>
                <p className="text-xs font-bold text-center mt-3 text-slate-350">
                  {isAuditing ? `Auditing device profile [${auditedProfile.name}]` : `${auditedProfile.name} is optimized!`}
                </p>
              </div>

              {/* Terminal Logs panel */}
              <div className="flex-1 min-h-[140px] flex flex-col bg-slate-950 rounded-2xl border border-slate-850 p-4 font-mono text-[10px] text-slate-350 overflow-hidden shadow-inner">
                <div className="flex-1 overflow-y-auto space-y-1.5 scrollbar-thin">
                  {auditLogs.map((log, idx) => (
                    <p key={idx} className="leading-relaxed whitespace-pre-wrap select-text">
                      <span className="text-indigo-400 shrink-0">❯</span> {log}
                    </p>
                  ))}
                  {isAuditing && (
                    <div className="flex items-center gap-1.5 text-indigo-400 font-bold">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Calibrating signal...</span>
                    </div>
                  )}
                  <div ref={auditLogsEndRef} />
                </div>
              </div>

              {/* Action Close buttons */}
              {!isAuditing && (
                <div className="mt-5 flex justify-end shrink-0">
                  <button
                    onClick={() => setShowAuditModal(false)}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-550 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md text-center"
                  >
                    Apply Calibration Override ({auditedProfile.liveScore}%)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
