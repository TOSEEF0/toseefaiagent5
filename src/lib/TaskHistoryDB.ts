import { TaskHistoryRecord } from "../types";

const DB_NAME = "ToseefAIAgentDB";
const STORE_NAME = "task_history";
const DB_VERSION = 1;

export class TaskHistoryDB {
  private static instance: IDBDatabase | null = null;

  static async getDB(): Promise<IDBDatabase> {
    if (this.instance) return this.instance;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event: any) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };

      request.onsuccess = (event: any) => {
        this.instance = event.target.result;
        resolve(this.instance!);
      };

      request.onerror = (event: any) => {
        console.error("IndexedDB opening failed:", event.target.error);
        reject(event.target.error);
      };
    });
  }

  static async saveTaskRecord(record: TaskHistoryRecord): Promise<void> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.put(record);

        request.onsuccess = () => resolve();
        request.onerror = (e: any) => {
          console.error("Error saving task record to IndexedDB:", e.target.error);
          reject(e.target.error);
        };
      });
    } catch (err) {
      console.error("Failed to access database in saveTaskRecord:", err);
    }
  }

  static async getTaskRecord(id: string): Promise<TaskHistoryRecord | null> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(id);

        request.onsuccess = (e: any) => resolve(e.target.result || null);
        request.onerror = (e: any) => reject(e.target.error);
      });
    } catch (err) {
      console.error("Failed to get task record:", err);
      return null;
    }
  }

  static async getAllTasks(): Promise<TaskHistoryRecord[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onsuccess = (e: any) => resolve(e.target.result || []);
        request.onerror = (e: any) => reject(e.target.error);
      });
    } catch (err) {
      console.error("Failed to fetch all task records:", err);
      return [];
    }
  }

  static async clearAllHistory(): Promise<void> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.clear();

        request.onsuccess = () => resolve();
        request.onerror = (e: any) => reject(e.target.error);
      });
    } catch (err) {
      console.error("Failed to clear database:", err);
    }
  }

  static async deleteTaskRecord(id: string): Promise<void> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = (e: any) => reject(e.target.error);
      });
    } catch (err) {
      console.error("Failed to delete individual task record:", err);
    }
  }

  static async deleteMultipleTaskRecords(ids: string[]): Promise<void> {
    try {
      if (ids.length === 0) return;
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        
        let count = 0;
        let hasFailed = false;

        for (const id of ids) {
          const request = store.delete(id);
          request.onsuccess = () => {
            count++;
            if (count === ids.length && !hasFailed) {
              resolve();
            }
          };
          request.onerror = (e: any) => {
            hasFailed = true;
            reject(e.target.error);
          };
        }
      });
    } catch (err) {
      console.error("Failed to delete multiple task records:", err);
    }
  }

  static getCategoryFromExecutor(executor: string): string {
    const execLower = executor.toLowerCase();
    if (execLower.includes("whatsapp")) return "WhatsApp";
    if (execLower.includes("youtube")) return "YouTube";
    if (execLower.includes("phone")) return "Phone";
    if (execLower.includes("browser") || execLower.includes("chrome")) return "Chrome";
    if (execLower.includes("setting")) return "Settings";
    if (execLower.includes("alarm")) return "Alarm";
    if (execLower.includes("reminder")) return "Reminder";
    if (execLower.includes("system") || execLower.includes("flashlight") || execLower.includes("wifi") || execLower.includes("bluetooth") || execLower.includes("ringer") || execLower.includes("dnd")) return "System";
    return "System"; // default
  }

  static async logStep(
    id: string,
    message: string,
    updates?: Partial<TaskHistoryRecord>
  ): Promise<void> {
    try {
      let record = await this.getTaskRecord(id);
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const formattedLog = `[${timeStr}] ${message}`;

      if (!record) {
        // Create initial placeholder if doesn't exist yet
        record = {
          id,
          command: updates?.command || "",
          intent: updates?.intent || "",
          executor: updates?.executor || "Unknown",
          category: updates?.category || "System",
          status: updates?.status || "Running",
          startedAt: updates?.startedAt || new Date().toISOString(),
          executionLog: [formattedLog],
          retryCount: updates?.retryCount || 0,
          error: updates?.error,
          recovery: updates?.recovery
        };
      } else {
        record.executionLog = [...record.executionLog, formattedLog];
        if (updates) {
          if (updates.status) record.status = updates.status;
          if (updates.intent) record.intent = updates.intent;
          if (updates.executor) {
            record.executor = updates.executor;
            record.category = this.getCategoryFromExecutor(updates.executor);
          }
          if (updates.completedAt) record.completedAt = updates.completedAt;
          if (updates.durationSeconds !== undefined) record.durationSeconds = updates.durationSeconds;
          if (updates.retryCount !== undefined) record.retryCount = updates.retryCount;
          if (updates.error !== undefined) record.error = updates.error;
          if (updates.recovery !== undefined) record.recovery = updates.recovery;
        }
      }

      await this.saveTaskRecord(record);
    } catch (err) {
      console.error(`Error logging step for task ${id}:`, err);
    }
  }

  static async runRetentionCleanup(): Promise<number> {
    try {
      const retentionOption = localStorage.getItem("toseef_history_retention") || "30_days";
      if (retentionOption === "forever") {
        console.log("[HistoryRetention] Retention is set to Keep Forever. Skipping cleanup.");
        return 0;
      }

      let days = 30;
      if (retentionOption === "7_days") days = 7;
      else if (retentionOption === "90_days") days = 90;

      const thresholdTime = Date.now() - days * 24 * 60 * 60 * 1000;
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayStartTime = todayStart.getTime();

      const allTasks = await this.getAllTasks();
      const db = await this.getDB();
      
      const toDelete = allTasks.filter((task) => {
        const taskTime = new Date(task.startedAt).getTime();
        
        // Never delete active, today's tasks, or currently running tasks
        if (task.status === "Running") return false;
        if (taskTime >= todayStartTime) return false;

        // Delete if older than selected retention days threshold
        return taskTime < thresholdTime;
      });

      if (toDelete.length === 0) {
        console.log("[HistoryRetention] No old tasks detected for cleanup.");
        return 0;
      }

      console.log(`[HistoryRetention] Found ${toDelete.length} task records older than ${days} days. Deleting async...`);
      
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        
        let deletedCount = 0;
        toDelete.forEach((task) => {
          const req = store.delete(task.id);
          req.onsuccess = () => {
            deletedCount++;
            if (deletedCount === toDelete.length) {
              console.log(`[HistoryRetention] Retention cleanup complete. Purged ${deletedCount} task records.`);
              resolve(deletedCount);
            }
          };
        });

        tx.onerror = (e: any) => {
          console.error("[HistoryRetention] Error during purge transaction:", e.target.error);
          resolve(0);
        };
      });
    } catch (err) {
      console.error("[HistoryRetention] Retention manager cleanup error:", err);
      return 0;
    }
  }
}
