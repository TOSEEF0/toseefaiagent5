import React from "react";
import { 
  MessageSquare, 
  Phone, 
  Play, 
  Clock, 
  Sparkles, 
  CheckCircle, 
  ArrowRight, 
  ShieldAlert, 
  Zap, 
  Pause, 
  RotateCcw, 
  Trash2, 
  X, 
  Loader2,
  XCircle
} from "lucide-react";
import { OrchestratorTask } from "../types";
import { getFriendlyErrorMessage } from "../utils";

interface AssistantTasksProps {
  darkMode: boolean;
  isExecuting: boolean;
  activePlan: any;
  activeStepIndex: number;
  recentTasks: Array<{ id: string; command: string; status: 'Completed' | 'Failed' | 'Running'; time: string }>;
  startPipelineExecution: (command: string) => Promise<void>;
  accessibilityActive: boolean;
  
  // Orchestrator integration
  tasksQueue: OrchestratorTask[];
  handlePause: () => void;
  handleResume: () => void;
  handleCancelTask: (id: string) => void;
  handleClearQueue: () => void;
  handleRetryTask: (id: string) => void;
  isPaused: boolean;
}

export default function AssistantTasks({
  darkMode,
  isExecuting,
  activePlan,
  activeStepIndex,
  recentTasks,
  startPipelineExecution,
  accessibilityActive,
  tasksQueue = [],
  handlePause,
  handleResume,
  handleCancelTask,
  handleClearQueue,
  handleRetryTask,
  isPaused
}: AssistantTasksProps) {

  // Catalog of standard automations Toseef Agent excels at
  const automationCatalog = [
    {
      title: "WhatsApp Messenger Actions",
      desc: "Autonomously open chats, type customized messages, and send them to any contact in your device book.",
      sampleCommand: "Send a WhatsApp message to Ali saying hello",
      color: "bg-emerald-500",
      textColor: "text-emerald-400",
      bgColor: "bg-emerald-500/10",
      icon: MessageSquare
    },
    {
      title: "Instant Telephony Calling",
      desc: "Search contact list, load relevant metadata, and trigger system-level voice phone calls instantly.",
      sampleCommand: "Call Ahmed",
      color: "bg-blue-500",
      textColor: "text-blue-400",
      bgColor: "bg-blue-500/10",
      icon: Phone
    },
    {
      title: "YouTube Video Finder",
      desc: "Launch YouTube, query specific keywords, and auto-click the best result to start streaming audio/video.",
      sampleCommand: "Play cricket highlights on YouTube",
      color: "bg-rose-500",
      textColor: "text-rose-400",
      bgColor: "bg-rose-500/10",
      icon: Play
    },
    {
      title: "Core Android Alarm Utilities",
      desc: "Navigate to system timers and set specific wake alarms safely with zero human effort.",
      sampleCommand: "Set an alarm for 7 AM",
      color: "bg-amber-500",
      textColor: "text-amber-400",
      bgColor: "bg-amber-500/10",
      icon: Clock
    }
  ];

  const handleRunTask = (command: string) => {
    startPipelineExecution(command);
  };

  // Extract ongoing, queued, and historical items from the Orchestrator
  const activeTask = tasksQueue.find(t => t.status === 'Running' || t.status === 'Retrying');
  const pendingTasks = tasksQueue.filter(t => t.status === 'Queued' || t.status === 'Waiting');
  const finishedTasks = tasksQueue.filter(t => 
    t.status === 'Completed' || t.status === 'Failed' || 
    t.status === 'SUCCESS' || t.status === 'FAILED' || 
    t.status === 'CANCELLED' || t.status === 'PARTIALLY_COMPLETED' || 
    t.status === 'NEEDS_USER_INPUT'
  );

  const getStatusColor = (status: string) => {
    if (darkMode) {
      switch (status) {
        case 'Running': return 'text-blue-400 bg-blue-500/10 border-blue-500/20';
        case 'Retrying': return 'text-amber-400 bg-amber-500/10 border-amber-500/20 animate-pulse';
        case 'Queued': return 'text-slate-400 bg-slate-500/10 border-slate-800';
        case 'Waiting': return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
        case 'Completed':
        case 'SUCCESS': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
        case 'Failed':
        case 'FAILED': return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
        case 'Cancelled':
        case 'CANCELLED': return 'text-slate-400 bg-slate-500/10 border-slate-700/50';
        case 'PARTIALLY_COMPLETED': return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
        case 'NEEDS_USER_INPUT': return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
        default: return 'text-slate-400 bg-slate-500/10';
      }
    } else {
      switch (status) {
        case 'Running': return 'text-blue-600 bg-blue-50 border-blue-100';
        case 'Retrying': return 'text-amber-600 bg-amber-50 border-amber-100 animate-pulse';
        case 'Queued': return 'text-slate-600 bg-slate-50 border-slate-150';
        case 'Waiting': return 'text-indigo-600 bg-indigo-50 border-indigo-100';
        case 'Completed':
        case 'SUCCESS': return 'text-emerald-600 bg-emerald-50 border-emerald-100';
        case 'Failed':
        case 'FAILED': return 'text-rose-600 bg-rose-50 border-rose-100';
        case 'Cancelled':
        case 'CANCELLED': return 'text-slate-500 bg-slate-100 border-slate-200';
        case 'PARTIALLY_COMPLETED': return 'text-indigo-600 bg-indigo-50 border-indigo-100';
        case 'NEEDS_USER_INPUT': return 'text-amber-600 bg-amber-50 border-amber-100';
        default: return 'text-slate-500 bg-slate-50';
      }
    }
  };

  return (
    <div className={`flex-1 overflow-y-auto p-4 md:p-6 font-sans max-w-2xl mx-auto w-full transition-colors duration-500 ${
      darkMode ? 'bg-[#090D16] text-slate-100' : 'bg-[#F8FAFC] text-slate-850'
    }`}>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className={`text-2xl font-bold tracking-tight font-display transition-colors duration-500 ${
            darkMode ? 'text-white' : 'text-slate-800'
          }`}>Task Orchestrator</h2>
          <p className="text-slate-500 text-xs mt-1">Centralized queue, auto-retries, and execution isolation</p>
        </div>
        
        {tasksQueue.length > 0 && (
          <button
            onClick={handleClearQueue}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-rose-400 hover:text-rose-350 hover:bg-rose-500/10 border border-transparent transition-all cursor-pointer`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Queue
          </button>
        )}
      </div>

      {/* Warning Banner */}
      {!accessibilityActive && (
        <div 
          onClick={() => {
            const bridge = (window as any).AndroidBridge;
            if (bridge && typeof bridge.openAccessibilitySettings === 'function') {
              bridge.openAccessibilitySettings();
            }
          }}
          className={`p-4 rounded-2xl flex gap-3 mb-6 text-xs leading-relaxed cursor-pointer border ${
            darkMode 
              ? 'bg-[#1C1014] border-rose-950/60 text-rose-200 hover:bg-[#251318]' 
              : 'bg-rose-50 border-rose-150 text-rose-800 hover:bg-rose-100/70'
          }`}
        >
          <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">Limited Functionality</p>
            <p className="mt-1">Android accessibility services are currently disabled. You can still test planning and retries, but touchscreen action execution is restricted. Tap here to enable in settings.</p>
          </div>
        </div>
      )}

      {/* --- SECTION 1: ACTIVE TASK EXECUTION PIPELINE --- */}
      {activeTask ? (
        <div className={`border rounded-2xl p-6 shadow-md mb-6 relative overflow-hidden transition-colors duration-500 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-800/80 shadow-[0_0_25px_rgba(0,0,0,0.5)]' : 'bg-white border-slate-150'
        }`}>
          {/* Top colored status pill background highlight */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-500 to-indigo-500"></div>
          
          <div className={`flex items-start justify-between border-b pb-4 mb-4 mt-2 ${
            darkMode ? 'border-slate-800' : 'border-slate-100'
          }`}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
              </div>
              <div>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] uppercase font-bold border ${getStatusColor(activeTask.status)}`}>
                  {activeTask.status} {activeTask.retryCount > 0 ? `(Attempt ${activeTask.retryCount + 1}/${activeTask.maxRetries + 1})` : ''}
                </span>
                <h3 className={`font-bold text-base mt-1 line-clamp-1 ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>{activeTask.command}</h3>
              </div>
            </div>

            {/* Micro Controls for the active task */}
            <div className="flex items-center gap-1.5">
              {isPaused ? (
                <button
                  onClick={handleResume}
                  title="Resume task"
                  className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-550/20 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-emerald-400 text-emerald-400" />
                </button>
              ) : (
                <button
                  onClick={handlePause}
                  title="Pause task"
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                    darkMode ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-150'
                  }`}
                >
                  <Pause className={`w-4 h-4 ${darkMode ? 'fill-slate-300' : 'fill-slate-600'}`} />
                </button>
              )}
              
              <button
                onClick={() => handleCancelTask(activeTask.id)}
                title="Cancel execution"
                className="p-2 rounded-xl bg-rose-500/10 text-rose-450 hover:bg-rose-500/20 border border-rose-500/20 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className={`flex items-center justify-between text-xs px-3.5 py-2 rounded-xl border mb-5 ${
            darkMode ? 'bg-slate-900/40 border-slate-800 text-slate-400' : 'bg-slate-50/50 border-slate-100 text-slate-500'
          }`}>
            <span className="font-medium">On-Device Privacy Protection: <strong className={darkMode ? 'text-slate-200 font-bold' : 'text-slate-700 font-bold'}>SECURE</strong></span>
            <span className={`font-medium text-[10px] px-2 py-0.5 rounded-md ${darkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-600'}`}>PROTECTED ON-DEVICE SESSION</span>
          </div>

          {activeTask.plan && activeTask.plan.steps && (
            <div className="flex flex-col gap-4">
              {activeTask.plan.steps.map((step: any, idx: number) => {
                const isDone = idx < activeTask.activeStepIndex;
                const isCurrent = idx === activeTask.activeStepIndex;
                return (
                  <div key={idx} className="flex gap-3.5 relative">
                    {idx < activeTask.plan!.steps.length - 1 && (
                      <div className={`absolute left-[11px] top-[24px] bottom-[-20px] w-[2px] ${
                        isDone ? 'bg-emerald-500' : darkMode ? 'bg-slate-800' : 'bg-slate-100'
                      }`}></div>
                    )}

                    <div className="relative shrink-0 z-10">
                      {isDone ? (
                        <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[11px] shadow-sm">
                          ✓
                        </div>
                      ) : isCurrent ? (
                        <div className="w-6 h-6 rounded-full bg-blue-500/10 border-2 border-blue-500 flex items-center justify-center">
                          <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
                        </div>
                      ) : (
                        <div className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                          darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                        }`}>
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-500/50"></span>
                        </div>
                      )}
                    </div>

                    <div className={`flex-1 p-3 rounded-xl border ${
                      darkMode ? 'bg-slate-900/30 border-slate-800' : 'bg-slate-50/50 border-slate-100'
                    }`}>
                      <p className={`text-xs font-semibold ${
                        isDone ? 'text-slate-500 line-through font-normal' : isCurrent ? (darkMode ? 'text-slate-100' : 'text-slate-800') : 'text-slate-500'
                      }`}>
                        {step.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : isExecuting && activePlan ? (
        /* Fallback for legacy executing state */
        <div className={`border rounded-2xl p-6 shadow-md mb-6 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-150'
        }`}>
          <div className={`flex items-center gap-3 border-b pb-4 mb-4 ${
            darkMode ? 'border-slate-850' : 'border-slate-100'
          }`}>
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 animate-pulse text-blue-400" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-blue-400 tracking-wider">Active Run</span>
              <h3 className={`font-bold text-base ${darkMode ? 'text-white' : 'text-slate-800'}`}>Running: {activePlan.appName || 'UI Routine'}</h3>
            </div>
          </div>
          <div className="flex flex-col gap-4">
            {activePlan.steps.map((step: any, idx: number) => {
              const isDone = idx < activeStepIndex;
              const isCurrent = idx === activeStepIndex;
              return (
                <div key={idx} className="flex gap-3.5 relative">
                  {idx < activePlan.steps.length - 1 && (
                    <div className={`absolute left-[11px] top-[24px] bottom-[-20px] w-[2px] ${
                      isDone ? 'bg-emerald-500' : darkMode ? 'bg-slate-800' : 'bg-slate-100'
                    }`}></div>
                  )}
                  <div className="relative shrink-0 z-10">
                    {isDone ? (
                      <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[11px]">
                        ✓
                      </div>
                    ) : isCurrent ? (
                      <div className="w-6 h-6 rounded-full bg-blue-500/10 border-2 border-blue-500 flex items-center justify-center">
                        <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
                      </div>
                    ) : (
                      <div className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                        darkMode ? 'bg-slate-900 border-slate-850' : 'bg-white border-slate-200'
                      }`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-500/50"></span>
                      </div>
                    )}
                  </div>
                  <div className={`flex-1 p-3 rounded-xl border ${
                    darkMode ? 'bg-slate-900/30 border-slate-850/65' : 'bg-slate-50/50 border-slate-100'
                  }`}>
                    <p className={`text-xs font-semibold ${
                      isDone ? 'text-slate-500 line-through font-normal' : isCurrent ? (darkMode ? 'text-slate-100' : 'text-slate-850') : 'text-slate-500'
                    }`}>
                      {step.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* --- SECTION 2: QUEUED WAITING LIST --- */}
      {pendingTasks.length > 0 && (
        <div className="mb-6">
          <h3 className="font-bold text-slate-500 text-xs tracking-wide mb-3 uppercase">Pending Isolation Queue ({pendingTasks.length})</h3>
          <div className="flex flex-col gap-2.5">
            {pendingTasks.map((task, index) => (
              <div 
                key={task.id}
                className={`border rounded-xl p-4 flex items-center justify-between shadow-sm transition-colors ${
                  darkMode ? 'bg-[#0C101B]/95 border-slate-850/65 hover:border-slate-800' : 'bg-white border-slate-200/60 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs font-bold font-mono ${
                    darkMode ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-150 text-slate-500'
                  }`}>
                    #{index + 1}
                  </div>
                  <div>
                    <h4 className={`font-bold text-sm leading-snug line-clamp-1 ${darkMode ? 'text-white' : 'text-slate-850'}`}>{task.command}</h4>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] text-slate-500">{task.time}</span>
                      <span className="inline-block w-1 h-1 rounded-full bg-slate-500"></span>
                      <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">On-Device Automation</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] font-bold px-2 py-1 rounded-md border ${
                    darkMode ? 'bg-slate-900 text-slate-400 border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-100'
                  }`}>
                    QUEUED
                  </span>
                  <button
                    onClick={() => handleCancelTask(task.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent transition-colors cursor-pointer"
                    title="Remove from queue"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* --- SECTION 3: BACKLOG / RETRIES & HISTORICAL LOGS --- */}
      {finishedTasks.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-slate-500 text-xs tracking-wide uppercase">Queue Isolation Logs</h3>
            <span className="text-[10px] text-slate-500 font-semibold">{finishedTasks.length} history items</span>
          </div>
          <div className="flex flex-col gap-2">
            {finishedTasks.map((task) => (
              <div 
                key={task.id}
                className={`border rounded-xl p-3.5 flex items-center justify-between shadow-sm transition-colors ${
                  darkMode ? 'bg-[#0C101B]/95 border-slate-850/65 hover:border-slate-800' : 'bg-white border-slate-150 hover:border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border mt-0.5 ${
                    task.status === 'Completed' || task.status === 'SUCCESS'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' 
                      : task.status === 'Cancelled' || task.status === 'CANCELLED'
                        ? 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                        : task.status === 'PARTIALLY_COMPLETED'
                          ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                          : task.status === 'NEEDS_USER_INPUT'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  }`}>
                    {task.status === 'Completed' || task.status === 'SUCCESS' ? (
                      <CheckCircle className="w-4 h-4" />
                    ) : task.status === 'Cancelled' || task.status === 'CANCELLED' ? (
                      <XCircle className="w-4 h-4 text-slate-400" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <h4 className={`font-bold text-xs leading-snug line-clamp-1 ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>{task.command}</h4>
                    <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1.5">
                      <span>{task.time}</span>
                      <span>•</span>
                      <span className="font-semibold uppercase text-[9px] tracking-wider text-indigo-400">On-Device Flow</span>
                      {task.retryCount > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-amber-400 font-bold">Retried {task.retryCount}x</span>
                        </>
                      )}
                    </p>
                    {task.error && (
                      <p className="text-[9px] font-mono text-rose-450 mt-1 bg-rose-500/5 px-2 py-1 rounded border border-rose-550/10 leading-relaxed whitespace-pre-wrap">
                        {getFriendlyErrorMessage(task.error)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-bold border ${getStatusColor(task.status)}`}>
                    {task.status}
                  </span>
                  
                  {(task.status === 'Failed' || task.status === 'FAILED') && (
                    <button
                      onClick={() => handleRetryTask(task.id)}
                      className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 border border-amber-500/20 transition-colors cursor-pointer"
                      title="Retry task instantly"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* --- GRID OF AUTOMATION RECIPES CATALOG --- */}
      <div className="mt-8">
        <h3 className="font-bold text-slate-500 text-xs tracking-wide mb-3 uppercase">Trigger Workflow Recipes</h3>
        <div className="grid grid-cols-1 gap-4">
          {automationCatalog.map((item, idx) => {
            const IconComp = item.icon;
            return (
              <div
                key={idx}
                className={`border rounded-2xl p-5 transition-all duration-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm ${
                  darkMode ? 'bg-[#0C101B]/95 border-slate-850/65 hover:border-slate-800' : 'bg-white border-slate-200/60 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    darkMode ? 'bg-slate-900 text-indigo-400' : `${item.bgColor} ${item.textColor}`
                  }`}>
                    <IconComp className="w-5.5 h-5.5" />
                  </div>
                  <div>
                    <h4 className={`font-bold text-sm leading-snug ${darkMode ? 'text-white' : 'text-slate-850'}`}>{item.title}</h4>
                    <p className="text-slate-550 text-xs mt-1 leading-relaxed max-w-md">{item.desc}</p>
                  </div>
                </div>

                <button
                  id={`task_run_btn_${idx}`}
                  onClick={() => handleRunTask(item.sampleCommand)}
                  className={`w-full md:w-auto px-4 py-2 border text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:scale-105 ${
                    darkMode 
                      ? 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-800' 
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border-slate-200'
                  }`}
                  disabled={isExecuting}
                >
                  Run Action
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
