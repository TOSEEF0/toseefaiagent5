import React, { useState, useEffect, useRef } from "react";
import { 
  MessageSquare, 
  Phone, 
  Play, 
  Chrome, 
  Sliders, 
  Clock, 
  Bell, 
  Smartphone,
  HelpCircle,
  Search,
  Filter,
  ArrowUpDown,
  CheckCircle,
  XCircle,
  X,
  ChevronRight,
  AlertCircle,
  Calendar,
  Hourglass,
  Trash2,
  History,
  AlertTriangle,
  PlayCircle,
  XOctagon,
  RefreshCw,
  Eye,
  Check
} from "lucide-react";
import { TaskHistoryRecord } from "../types";
import { TaskHistoryDB } from "../lib/TaskHistoryDB";
import { getFriendlyErrorMessage } from "../utils";

interface AssistantHistoryProps {
  darkMode: boolean;
  recentTasks?: any[]; // for reactivity/triggering updates
  setRecentTasks?: (updater: any) => void;
}

export default function AssistantHistory({ darkMode, recentTasks = [] }: AssistantHistoryProps) {
  const [tasks, setTasks] = useState<TaskHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [executorFilter, setExecutorFilter] = useState<string>("All");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "longest" | "shortest">("newest");
  
  // Selected task for Details Modal
  const [selectedTask, setSelectedTask] = useState<TaskHistoryRecord | null>(null);

  // Selection Mode State
  const [selectionMode, setSelectionMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Delete & Undo State
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [idsPendingDelete, setIdsPendingDelete] = useState<string[]>([]);
  const [showSnackbar, setShowSnackbar] = useState(false);
  const [undoRecords, setUndoRecords] = useState<TaskHistoryRecord[]>([]);
  const undoTimeoutRef = useRef<any>(null);

  // Long press timer refs
  const pressTimerRef = useRef<any>(null);
  const isLongPressRef = useRef(false);

  // Load tasks on mount or when recentTasks changes (indicating a task state changed)
  const fetchTasks = async () => {
    try {
      const records = await TaskHistoryDB.getAllTasks();
      setTasks(records);
    } catch (err) {
      console.error("Error fetching history:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [recentTasks]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
      if (pressTimerRef.current) clearTimeout(pressTimerRef.current);
    };
  }, []);

  // Back button and Escape key integration for cancelling selection mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectionMode) {
          setSelectionMode(false);
          setSelectedIds(new Set());
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectionMode]);

  useEffect(() => {
    if (selectionMode) {
      window.history.pushState({ selectionMode: true }, "");
      
      const handlePopState = () => {
        setSelectionMode(false);
        setSelectedIds(new Set());
      };
      
      window.addEventListener("popstate", handlePopState);
      return () => {
        window.removeEventListener("popstate", handlePopState);
      };
    }
  }, [selectionMode]);

  const handleClearAll = async () => {
    if (confirm("Are you sure you want to permanently clear your task activity history? This action is irreversible.")) {
      await TaskHistoryDB.clearAllHistory();
      fetchTasks();
    }
  };

  // Selection handlers
  const enterSelectionMode = (taskId: string) => {
    setSelectionMode(true);
    setSelectedIds(new Set([taskId]));
  };

  const handleCancelSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelection = (taskId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      
      if (next.size === 0) {
        setSelectionMode(false);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    const visibleIds = sortedTasks.map(t => t.id);
    setSelectedIds(new Set(visibleIds));
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const promptDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    setIdsPendingDelete(Array.from(selectedIds));
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    setDeleteConfirmOpen(false);
    const idsToDelete = [...idsPendingDelete];
    setIdsPendingDelete([]);
    
    // Save backup for undo
    const recordsBackup = tasks.filter(t => idsToDelete.includes(t.id));
    
    // Asynchronous database deletion
    await TaskHistoryDB.deleteMultipleTaskRecords(idsToDelete);
    
    // Immediate UI update
    setTasks(prev => prev.filter(t => !idsToDelete.includes(t.id)));
    
    // Exit selection mode automatically
    setSelectionMode(false);
    setSelectedIds(new Set());

    // Setup Undo snackbar
    setUndoRecords(recordsBackup);
    setShowSnackbar(true);

    if (undoTimeoutRef.current) {
      clearTimeout(undoTimeoutRef.current);
    }
    undoTimeoutRef.current = setTimeout(() => {
      setShowSnackbar(false);
      setUndoRecords([]);
    }, 5000); // 5 seconds undo window
  };

  const handleUndo = async () => {
    if (undoRecords.length === 0) return;
    
    // Restore original records
    for (const record of undoRecords) {
      await TaskHistoryDB.saveTaskRecord(record);
    }
    
    // Refresh lists immediately
    await fetchTasks();
    
    // Hide snackbar
    setShowSnackbar(false);
    setUndoRecords([]);
    if (undoTimeoutRef.current) {
      clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
  };

  // Long-press implementation
  const startPress = (taskId: string) => (e: React.MouseEvent | React.TouchEvent) => {
    if (selectionMode) return;
    if ('button' in e && e.button !== 0) return; // Ignore right clicks

    isLongPressRef.current = false;
    pressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(40);
      }
      enterSelectionMode(taskId);
    }, 600);
  };

  const endPress = (taskId: string) => (e: React.MouseEvent | React.TouchEvent) => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }

    if (isLongPressRef.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressRef.current = false;
    }
  };

  const cancelPress = () => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  // Helper: map executors to icons
  const getExecutorIcon = (executor: string) => {
    const lower = executor.toLowerCase();
    if (lower.includes("whatsapp")) return <MessageSquare className="w-4 h-4 text-emerald-500" />;
    if (lower.includes("youtube")) return <Play className="w-4 h-4 text-rose-500" />;
    if (lower.includes("phone") || lower.includes("dialer")) return <Phone className="w-4 h-4 text-blue-500" />;
    if (lower.includes("chrome") || lower.includes("browser")) return <Chrome className="w-4 h-4 text-indigo-500" />;
    if (lower.includes("setting")) return <Sliders className="w-4 h-4 text-slate-500" />;
    if (lower.includes("alarm")) return <Bell className="w-4 h-4 text-amber-500" />;
    if (lower.includes("reminder")) return <Clock className="w-4 h-4 text-violet-500" />;
    if (lower.includes("system") || lower.includes("flashlight") || lower.includes("wifi")) return <Smartphone className="w-4 h-4 text-cyan-500" />;
    return <HelpCircle className="w-4 h-4 text-slate-450" />;
  };

  // Helper: map status to badge styling
  const getStatusBadge = (status: TaskHistoryRecord['status']) => {
    if (darkMode) {
      switch (status) {
        case "Completed":
        case "SUCCESS":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
              <CheckCircle className="w-3 h-3" /> SUCCESS
            </span>
          );
        case "Failed":
        case "FAILED":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center gap-1">
              <XCircle className="w-3 h-3" /> FAILED
            </span>
          );
        case "Cancelled":
        case "CANCELLED":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700 flex items-center gap-1">
              <XOctagon className="w-3 h-3" /> CANCELLED
            </span>
          );
        case "PARTIALLY_COMPLETED":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 flex items-center gap-1">
              <CheckCircle className="w-3 h-3" /> PARTIAL
            </span>
          );
        case "NEEDS_USER_INPUT":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" /> INPUT REQ
            </span>
          );
        case "Running":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 animate-pulse flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" /> Running
            </span>
          );
        default:
          return null;
      }
    } else {
      switch (status) {
        case "Completed":
        case "SUCCESS":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center gap-1">
              <CheckCircle className="w-3 h-3" /> SUCCESS
            </span>
          );
        case "Failed":
        case "FAILED":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-100 flex items-center gap-1">
              <XCircle className="w-3 h-3" /> FAILED
            </span>
          );
        case "Cancelled":
        case "CANCELLED":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-150 text-slate-700 border border-slate-200 flex items-center gap-1">
              <XOctagon className="w-3 h-3" /> CANCELLED
            </span>
          );
        case "PARTIALLY_COMPLETED":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center gap-1">
              <CheckCircle className="w-3 h-3" /> PARTIAL
            </span>
          );
        case "NEEDS_USER_INPUT":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-100 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" /> INPUT REQ
            </span>
          );
        case "Running":
          return (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 animate-pulse flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" /> Running
            </span>
          );
        default:
          return null;
      }
    }
  };

  // Format date helper
  const formatTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return "Unknown";
    }
  };

  // Process Search, Filters, and Sorting
  const filteredTasks = tasks.filter((task) => {
    // Search filter
    const commandMatch = (task.command || "").toLowerCase().includes(searchQuery.toLowerCase());
    const executorMatch = (task.executor || "").toLowerCase().includes(searchQuery.toLowerCase());
    const intentMatch = (task.intent || "").toLowerCase().includes(searchQuery.toLowerCase());
    const searchMatch = commandMatch || executorMatch || intentMatch;

    // Status filter
    const statusMatch = statusFilter === "All" || task.status === statusFilter;

    // Executor filter
    let executorMatchFilter = true;
    if (executorFilter !== "All") {
      const category = TaskHistoryDB.getCategoryFromExecutor(task.executor);
      executorMatchFilter = category === executorFilter;
    }

    return searchMatch && statusMatch && executorMatchFilter;
  });

  // Sort
  const sortedTasks = [...filteredTasks].sort((a, b) => {
    const timeA = new Date(a.startedAt).getTime();
    const timeB = new Date(b.startedAt).getTime();
    const durA = a.durationSeconds || 0;
    const durB = b.durationSeconds || 0;

    if (sortBy === "newest") return timeB - timeA;
    if (sortBy === "oldest") return timeA - timeB;
    if (sortBy === "longest") return durB - durA;
    if (sortBy === "shortest") return durA - durB;
    return 0;
  });

  // Group tasks by: Today, Yesterday, Last 7 Days, Earlier
  const groupTasks = (items: TaskHistoryRecord[]) => {
    const today: TaskHistoryRecord[] = [];
    const yesterday: TaskHistoryRecord[] = [];
    const last7Days: TaskHistoryRecord[] = [];
    const earlier: TaskHistoryRecord[] = [];

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
    const sevenDaysAgoStart = todayStart - 7 * 24 * 60 * 60 * 1000;

    items.forEach((item) => {
      const itemTime = new Date(item.startedAt).getTime();
      if (itemTime >= todayStart) {
        today.push(item);
      } else if (itemTime >= yesterdayStart) {
        yesterday.push(item);
      } else if (itemTime >= sevenDaysAgoStart) {
        last7Days.push(item);
      } else {
        earlier.push(item);
      }
    });

    return [
      { title: "Today", items: today },
      { title: "Yesterday", items: yesterday },
      { title: "Last 7 Days", items: last7Days },
      { title: "Earlier", items: earlier }
    ].filter(g => g.items.length > 0);
  };

  const groupedGroups = groupTasks(sortedTasks);

  return (
    <div className={`flex-1 overflow-y-auto p-4 md:p-6 font-sans max-w-4xl mx-auto w-full relative transition-colors duration-500 ${
      darkMode ? 'bg-[#090D16] text-slate-100' : 'bg-[#F8FAFC] text-slate-850'
    }`}>
      {/* Selection Mode Top Bar OR Header */}
      {selectionMode ? (
        <div className={`sticky top-0 z-30 p-4 -mx-4 md:-mx-6 mb-6 md:rounded-2xl flex items-center justify-between shadow-lg animate-fade-in ${
          darkMode ? 'bg-[#0E1527] border border-slate-800 text-white' : 'bg-slate-900 text-white'
        }`}>
          <div className="flex items-center gap-3">
            <button 
              onClick={handleCancelSelection}
              className="p-1.5 hover:bg-white/10 rounded-full transition-colors cursor-pointer"
              title="Cancel Selection"
            >
              <X className="w-5 h-5 text-white" />
            </button>
            <span className="font-bold text-sm tracking-wide">{selectedIds.size} Selected</span>
          </div>

          <div className="flex items-center gap-2">
            {selectedIds.size === sortedTasks.length ? (
              <button
                onClick={handleDeselectAll}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Deselect All
              </button>
            ) : (
              <button
                onClick={handleSelectAll}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Select All
              </button>
            )}

            <button
              onClick={promptDeleteSelected}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-md"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </button>
          </div>
        </div>
      ) : (
        /* Standard Header */
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className={`text-2xl font-bold tracking-tight font-display transition-colors duration-500 ${
              darkMode ? 'text-white' : 'text-slate-800'
            }`}>Task Execution History</h2>
            <p className="text-slate-500 text-xs mt-1">Timeline of verified on-device actions, touch flows, and LLM intents</p>
          </div>
          {tasks.length > 0 && (
            <button
              id="clear_history_btn"
              onClick={handleClearAll}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors cursor-pointer text-xs font-bold border ${
                darkMode 
                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20 hover:bg-rose-500/20' 
                  : 'bg-rose-50 text-rose-600 border-rose-100 hover:bg-rose-100'
              }`}
              title="Clear History"
            >
              <Trash2 className="w-4 h-4" /> Clear History
            </button>
          )}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className={`border rounded-2xl p-4 shadow-sm mb-6 flex flex-col gap-3.5 transition-colors duration-500 ${
        darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-200/85'
      }`}>
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Box */}
          <div className="flex-1 relative">
            <Search className="absolute left-3.5 top-2.5 w-4.5 h-4.5 text-slate-450" />
            <input
              id="history_search"
              type="text"
              placeholder="Search by voice command, executor, or intent..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-10 pr-4 py-2 border rounded-xl text-sm focus:outline-none transition-colors ${
                darkMode 
                  ? 'bg-slate-900 border-slate-800 focus:border-indigo-400 text-slate-100' 
                  : 'bg-slate-50 border-slate-150 focus:border-indigo-400 focus:bg-white text-slate-700'
              }`}
            />
          </div>

          <div className="flex flex-wrap md:flex-nowrap gap-3">
            {/* Filter by Executor */}
            <div className="flex-1 min-w-[120px] relative">
              <select
                id="history_executor_filter"
                value={executorFilter}
                onChange={(e) => setExecutorFilter(e.target.value)}
                className={`w-full border rounded-xl py-2 pl-3.5 pr-8 text-xs font-semibold focus:outline-none cursor-pointer appearance-none ${
                  darkMode 
                    ? 'bg-slate-900 border-slate-800 text-slate-350' 
                    : 'bg-slate-50 border-slate-150 text-slate-600 focus:border-indigo-400'
                }`}
              >
                <option value="All">All Apps</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="YouTube">YouTube</option>
                <option value="Phone">Phone</option>
                <option value="Chrome">Chrome</option>
                <option value="Settings">Settings</option>
                <option value="Alarm">Alarm</option>
                <option value="Reminder">Reminder</option>
                <option value="System">System</option>
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                <ChevronRight className="w-3.5 h-3.5 rotate-90" />
              </div>
            </div>

            {/* Sorting */}
            <div className="flex-1 min-w-[140px] relative">
              <select
                id="history_sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className={`w-full border rounded-xl py-2 pl-3.5 pr-8 text-xs font-semibold focus:outline-none cursor-pointer appearance-none ${
                  darkMode 
                    ? 'bg-slate-900 border-slate-800 text-slate-350' 
                    : 'bg-slate-50 border-slate-150 text-slate-600 focus:border-indigo-400'
                }`}
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="longest">Longest Duration</option>
                <option value="shortest">Shortest Duration</option>
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                <ArrowUpDown className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>
        </div>

        {/* Filter by Status Badge Row */}
        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-[10px] font-bold text-slate-450 uppercase tracking-wider mr-2">Status:</span>
          {["All", "Running", "Completed", "Failed", "Cancelled"].map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  active 
                    ? 'bg-indigo-600 text-white shadow-sm' 
                    : darkMode 
                      ? 'bg-slate-900 text-slate-400 hover:bg-slate-800' 
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <RefreshCw className="w-8 h-8 animate-spin text-indigo-500 mb-3" />
          <p className="text-sm font-medium">Retrieving persistent task history...</p>
        </div>
      ) : tasks.length === 0 ? (
        <div className={`flex flex-col items-center justify-center py-16 border rounded-2xl shadow-sm text-center px-4 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-150'
        }`}>
          <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 ${
            darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-450'
          }`}>
            <History className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold">No Task History Logged</h3>
          <p className="text-slate-500 text-xs max-w-sm mt-1">
            Tasks successfully executed by the Toseef assistant will automatically generate real activity records here.
          </p>
        </div>
      ) : sortedTasks.length === 0 ? (
        <div className={`flex flex-col items-center justify-center py-16 border rounded-2xl shadow-sm text-center px-4 ${
          darkMode ? 'bg-[#0C101B]/95 border-slate-850/65' : 'bg-white border-slate-150'
        }`}>
          <p className="text-slate-500 text-xs font-semibold">No records match your filters or search query.</p>
          <button
            onClick={() => { setSearchQuery(""); setStatusFilter("All"); setExecutorFilter("All"); }}
            className={`text-xs hover:underline font-bold mt-2 ${darkMode ? 'text-indigo-400' : 'text-indigo-600'}`}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groupedGroups.map((group) => (
            <div key={group.title} className="flex flex-col gap-3">
              <h3 className="font-bold text-slate-550 text-[10px] tracking-widest uppercase flex items-center gap-1.5 pl-1">
                <Calendar className="w-3.5 h-3.5 text-slate-450" />
                {group.title}
              </h3>

              <div className={`border rounded-2xl divide-y shadow-sm overflow-hidden transition-colors duration-500 ${
                darkMode ? 'bg-[#0C101B]/95 border-slate-850/65 divide-slate-850' : 'bg-white border-slate-200 divide-slate-100'
              }`}>
                {group.items.map((task) => {
                  const isSelected = selectedIds.has(task.id);
                  return (
                    <div 
                      key={task.id} 
                      onClick={(e) => {
                        if (isLongPressRef.current) {
                          e.preventDefault();
                          e.stopPropagation();
                          isLongPressRef.current = false;
                          return;
                        }
                        if (selectionMode) {
                          e.preventDefault();
                          e.stopPropagation();
                          toggleSelection(task.id);
                        } else {
                          setSelectedTask(task);
                        }
                      }}
                      onMouseDown={startPress(task.id)}
                      onMouseUp={endPress(task.id)}
                      onMouseLeave={cancelPress}
                      onTouchStart={startPress(task.id)}
                      onTouchEnd={endPress(task.id)}
                      onTouchMove={cancelPress}
                      className={`p-4 flex items-center justify-between transition-all cursor-pointer group select-none ${
                        isSelected 
                          ? darkMode 
                            ? 'bg-indigo-950/45 border-l-4 border-indigo-500 pl-3' 
                            : 'bg-indigo-50/70 hover:bg-indigo-50 border-l-4 border-indigo-500 pl-3'
                          : darkMode 
                            ? 'hover:bg-slate-900/40 border-l-4 border-transparent' 
                            : 'hover:bg-slate-50/70 border-l-4 border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1 mr-4">
                        {selectionMode && (
                          <div className="shrink-0 mr-1 flex items-center justify-center">
                            {isSelected ? (
                              <div className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            ) : (
                              <div className={`w-5 h-5 rounded-full border-2 bg-white ${darkMode ? 'border-slate-700 bg-slate-900' : 'border-slate-300'}`} />
                            )}
                          </div>
                        )}
                        <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 group-hover:scale-105 transition-all ${
                          darkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-100 group-hover:bg-white'
                        }`}>
                          {getExecutorIcon(task.executor)}
                        </div>
                        <div className="min-w-0">
                          <p className={`font-semibold text-sm truncate ${darkMode ? 'text-slate-150' : 'text-slate-700'}`}>{task.command}</p>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-0.5">
                            <span className="text-[10px] text-slate-500 font-medium">{formatTime(task.startedAt)}</span>
                            <span className="text-[10px] text-slate-500">•</span>
                            <span className="text-[10px] text-indigo-400 font-semibold">{task.executor}</span>
                            {task.durationSeconds !== undefined && (
                              <>
                                <span className="text-[10px] text-slate-500">•</span>
                                <span className="text-[10px] text-slate-500 font-medium flex items-center gap-0.5">
                                  <Hourglass className="w-2.5 h-2.5" /> {task.durationSeconds}s
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2.5 shrink-0">
                        {getStatusBadge(task.status)}
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-slate-350 transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Undo Toast / Snackbar */}
      {showSnackbar && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center justify-between gap-6 min-w-[320px] border border-slate-800 transition-all duration-300 transform translate-y-0 opacity-100">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-sm font-medium">History deleted.</span>
          </div>
          <button
            onClick={handleUndo}
            className="text-xs font-extrabold text-indigo-400 hover:text-indigo-300 uppercase tracking-wider cursor-pointer"
          >
            Undo
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className={`rounded-3xl w-full max-w-sm shadow-xl overflow-hidden p-6 animate-scale-up border ${
            darkMode ? 'bg-[#0E1527] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
          }`}>
            <div className="flex items-center gap-3 text-rose-500 mb-3.5">
              <div className="w-10 h-10 rounded-full bg-rose-500/10 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-rose-500" />
              </div>
              <h3 className="font-bold text-lg">Confirm Deletion</h3>
            </div>
            
            <p className="text-slate-400 text-sm leading-relaxed mb-6">
              {idsPendingDelete.length === 1 
                ? "Delete this history record?" 
                : `Delete ${idsPendingDelete.length} selected history records?`}
              {" "}This action can be undone briefly after deletion.
            </p>

            <div className="flex items-center justify-end gap-2.5">
              <button
                onClick={() => {
                  setDeleteConfirmOpen(false);
                  setIdsPendingDelete([]);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-600'
                }`}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-sm"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {selectedTask && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className={`rounded-3xl w-full max-w-lg shadow-2xl border overflow-hidden max-h-[85vh] flex flex-col animate-scale-up ${
            darkMode ? 'bg-[#0E1527] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
          }`}>
            {/* Modal Header */}
            <div className={`p-5 border-b flex items-center justify-between ${
              darkMode ? 'bg-[#121A30] border-slate-800' : 'bg-slate-50 border-slate-100'
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shadow-xs ${
                  darkMode ? 'bg-slate-900 border-slate-850' : 'bg-white border-slate-200'
                }`}>
                  {getExecutorIcon(selectedTask.executor)}
                </div>
                <div>
                  <h3 className="font-bold text-sm font-display">Execution Audit Details</h3>
                  <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">ID: {selectedTask.id}</span>
                </div>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  darkMode ? 'hover:bg-slate-800 text-slate-400 hover:text-slate-200' : 'hover:bg-slate-200/60 text-slate-500 hover:text-slate-700'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Command Box */}
              <div className={`rounded-2xl p-4 border ${
                darkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-150'
              }`}>
                <p className="text-[10px] font-bold text-slate-550 uppercase tracking-wider mb-1">Original Voice Command</p>
                <p className={`text-sm font-semibold italic ${darkMode ? 'text-slate-100' : 'text-slate-705'}`}>"{selectedTask.command}"</p>
              </div>

              {/* Grid Metadata */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className={`p-3.5 rounded-xl border ${darkMode ? 'bg-slate-900/45 border-slate-800/80' : 'bg-slate-50/50 border-slate-100'}`}>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Target Service</p>
                  <p className="text-xs font-bold">{selectedTask.executor.charAt(0).toUpperCase() + selectedTask.executor.slice(1)}</p>
                </div>
                <div className={`p-3.5 rounded-xl border ${darkMode ? 'bg-slate-900/45 border-slate-800/80' : 'bg-slate-50/50 border-slate-100'}`}>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Category</p>
                  <p className="text-xs font-bold">{selectedTask.category}</p>
                </div>
                <div className={`p-3.5 rounded-xl border ${darkMode ? 'bg-slate-900/45 border-slate-800/80' : 'bg-slate-50/50 border-slate-100'}`}>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Start Time</p>
                  <p className="text-xs font-medium">{new Date(selectedTask.startedAt).toLocaleTimeString()}</p>
                </div>
                <div className={`p-3.5 rounded-xl border ${darkMode ? 'bg-slate-900/45 border-slate-800/80' : 'bg-slate-50/50 border-slate-100'}`}>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">End / Duration</p>
                  <p className="text-xs font-medium">
                    {selectedTask.completedAt ? new Date(selectedTask.completedAt).toLocaleTimeString() : "N/A"} 
                    {selectedTask.durationSeconds !== undefined && ` (${selectedTask.durationSeconds}s)`}
                  </p>
                </div>
              </div>

              {/* Parsed Intent */}
              <div className={`p-4 rounded-xl border ${darkMode ? 'bg-slate-900/45 border-slate-800/80' : 'bg-slate-50/50 border-slate-100'}`}>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Parsed Intent (Reasoning)</p>
                <p className={`text-xs font-medium ${darkMode ? 'text-slate-300' : 'text-slate-650'}`}>{selectedTask.intent || "Not parsed (direct simulation)"}</p>
              </div>

              {/* Execution Timeline Logs */}
              <div>
                <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-slate-500" />
                  Sequential Execution Log
                </h4>
                <div className={`font-mono text-xs p-4 rounded-2xl border space-y-2.5 shadow-inner max-h-[220px] overflow-y-auto ${
                  darkMode ? 'bg-slate-950 text-slate-300 border-slate-850' : 'bg-slate-900 text-slate-200 border-slate-800'
                }`}>
                  {selectedTask.executionLog.map((log, logIdx) => (
                    <div key={logIdx} className="flex items-start gap-2 select-text">
                      <span className="text-indigo-400 shrink-0 select-none">❯</span>
                      <p className="whitespace-pre-wrap leading-relaxed">{log}</p>
                    </div>
                  ))}
                  {selectedTask.status === "Running" && (
                    <div className="flex items-center gap-2 text-indigo-300 select-none">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span className="animate-pulse">Active loop processing...</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Errors or Warnings */}
              {selectedTask.error && (
                <div className={`p-4 rounded-2xl border text-xs ${
                  darkMode ? 'bg-rose-500/5 border-rose-500/20 text-rose-300' : 'bg-rose-50/50 border-rose-100 text-rose-800'
                }`}>
                  <div className="flex items-center gap-2 font-bold mb-1">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                    <span>Failure Error Details</span>
                  </div>
                  <p className={`font-medium leading-relaxed font-mono p-2.5 rounded-xl border mt-1.5 ${
                    darkMode ? 'bg-slate-900 border-slate-800 text-rose-300' : 'bg-white/70 border-rose-100/50 text-rose-600'
                  }`}>{getFriendlyErrorMessage(selectedTask.error)}</p>
                </div>
              )}

              {/* Recovery Action if exists */}
              {selectedTask.recovery && (
                <div className={`p-4 rounded-2xl border text-xs ${
                  darkMode ? 'bg-blue-500/5 border-blue-500/20 text-blue-300' : 'bg-blue-50/50 border-blue-100 text-blue-800'
                }`}>
                  <div className="flex items-center gap-2 font-bold mb-1">
                    <AlertCircle className="w-4 h-4 shrink-0 text-blue-500" />
                    <span>Triggered Recovery Action</span>
                  </div>
                  <p className="font-medium leading-relaxed mt-1">{selectedTask.recovery}</p>
                </div>
              )}

              {/* Status footer */}
              <div className={`flex items-center justify-between border-t pt-4 ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                <span className="text-xs font-semibold text-slate-500">Retry attempts: <strong className={darkMode ? 'text-slate-350' : 'text-slate-700'}>{selectedTask.retryCount}</strong></span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">Final State:</span>
                  {getStatusBadge(selectedTask.status)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
