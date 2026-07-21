export interface AutomationStep {
  action: 'LAUNCH' | 'CLICK' | 'TYPE' | 'SCROLL' | 'WAIT' | 'VERIFY' | 'CHROME_SEARCH' | 'CHROME_OPEN_URL' | 'PHONE_CALL' | 'PHONE_DIAL' | 'PHONE_OPEN' | 'OPEN_SETTINGS' | 'SET_ALARM' | 'LIST_ALARMS' | 'DISMISS_ALARM' | 'CREATE_REMINDER' | 'UPDATE_REMINDER' | 'DELETE_REMINDER' | 'CREATE_EVENT' | 'UPDATE_EVENT' | 'DELETE_EVENT' | 'SYSTEM_FLASHLIGHT' | 'SYSTEM_WIFI' | 'SYSTEM_BLUETOOTH' | 'SYSTEM_RINGER' | 'SYSTEM_DND' | 'SYSTEM_VOLUME_UP' | 'SYSTEM_VOLUME_DOWN' | 'SYSTEM_VOLUME_SET' | 'SYSTEM_VOLUME_MUTE' | 'SYSTEM_VOLUME_UNMUTE' | 'YOUTUBE_MEDIA_CONTROL';
  description: string;
  targetType: 'resource_id' | 'text' | 'content_desc' | 'coordinates' | 'package' | 'none';
  targetValue: string;
  textToType?: string;
  criticalStep?: boolean;
}

export interface AutomationPlan {
  appName: string;
  packageName: string;
  estimatedTimeSeconds: number;
  steps: AutomationStep[];
}

export type TaskStatus = 'Queued' | 'Running' | 'Waiting' | 'Retrying' | 'Completed' | 'Failed' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'Cancelled' | 'PARTIALLY_COMPLETED' | 'NEEDS_USER_INPUT';

export interface OrchestratorTask {
  id: string;
  command: string;
  executor: string;
  status: TaskStatus;
  retryCount: number;
  maxRetries: number;
  plan: AutomationPlan | null;
  activeStepIndex: number;
  error?: string;
  time: string;
  timeoutSeconds: number;
  finalized?: boolean;
}

export interface TaskHistoryRecord {
  id: string;
  command: string;
  intent: string;
  executor: string;
  category: string;
  status: 'Running' | 'Completed' | 'Failed' | 'Cancelled' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'PARTIALLY_COMPLETED' | 'NEEDS_USER_INPUT';
  startedAt: string; // ISO timestamp
  completedAt?: string; // ISO timestamp
  durationSeconds?: number;
  executionLog: string[];
  retryCount: number;
  error?: string;
  recovery?: string;
}
