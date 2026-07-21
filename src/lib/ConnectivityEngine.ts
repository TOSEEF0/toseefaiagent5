import { getApiUrl } from "../utils";
import { ContextAwarenessEngine } from "./ContextAwarenessEngine";

export enum NetworkType {
  NONE = "NONE",
  WIFI = "WIFI",
  MOBILE = "MOBILE",
  CONNECTED_WITHOUT_INTERNET = "CONNECTED_WITHOUT_INTERNET",
  INTERNET_AVAILABLE = "INTERNET_AVAILABLE"
}

export interface NetworkCapabilities {
  hasCapabilityInternet: boolean;
  hasCapabilityValidated: boolean;
}

export interface Network {
  id: string;
  type: NetworkType;
  capabilities: NetworkCapabilities;
  signalQuality: number; // 0 to 100
}

export interface NetworkCallback {
  onAvailable?: (network: Network) => void;
  onLost?: (network: Network) => void;
  onCapabilitiesChanged?: (network: Network, capabilities: NetworkCapabilities) => void;
}

export interface ConnectivityDiagnostics {
  networkType: NetworkType;
  signalQuality: string; // "Excellent" | "Good" | "Fair" | "Poor" | "None"
  validationStatus: "Validated" | "Unvalidated" | "Validating" | "Failed";
  retryCount: number;
  apiLatency: number; // ms
  cloudAvailability: boolean;
  offlineFallbackCount: number;
  lastValidatedAt: number; // timestamp
}

export class ConnectivityEngine {
  private static activeNetwork: Network | null = null;
  private static diagnostics: ConnectivityDiagnostics = {
    networkType: NetworkType.INTERNET_AVAILABLE,
    signalQuality: "Excellent",
    validationStatus: "Validated",
    retryCount: 0,
    apiLatency: 15,
    cloudAvailability: true,
    offlineFallbackCount: 0,
    lastValidatedAt: Date.now()
  };

  private static callbacks: Map<string, NetworkCallback> = new Map();
  private static cacheDurationMs = 5000; // 5 seconds cache
  private static isChecking = false;

  // Track retry stats globally
  private static globalRetryCount = 0;

  /**
   * Registers a network callback modeled after Android ConnectivityManager.registerNetworkCallback
   */
  public static registerNetworkCallback(callback: NetworkCallback): string {
    const id = "callback-" + Math.random().toString(36).substring(2, 9);
    this.callbacks.set(id, callback);
    // Fire immediate callback for current state
    if (this.activeNetwork) {
      setTimeout(() => {
        if (callback.onAvailable) callback.onAvailable(this.activeNetwork!);
        if (callback.onCapabilitiesChanged) {
          callback.onCapabilitiesChanged(this.activeNetwork!, this.activeNetwork!.capabilities);
        }
      }, 0);
    }
    return id;
  }

  /**
   * Unregisters a registered network callback
   */
  public static unregisterNetworkCallback(id: string): void {
    this.callbacks.delete(id);
  }

  /**
   * Helper to notify all registered NetworkCallbacks of network available
   */
  private static notifyAvailable(network: Network): void {
    this.callbacks.forEach(cb => {
      if (cb.onAvailable) {
        try { cb.onAvailable(network); } catch (e) { console.error("Error in NetworkCallback.onAvailable", e); }
      }
    });
  }

  /**
   * Helper to notify all registered NetworkCallbacks of network capabilities changes
   */
  private static notifyCapabilitiesChanged(network: Network, caps: NetworkCapabilities): void {
    this.callbacks.forEach(cb => {
      if (cb.onCapabilitiesChanged) {
        try { cb.onCapabilitiesChanged(network, caps); } catch (e) { console.error("Error in NetworkCallback.onCapabilitiesChanged", e); }
      }
    });
  }

  /**
   * Helper to notify all registered NetworkCallbacks of network loss
   */
  private static notifyLost(network: Network): void {
    this.callbacks.forEach(cb => {
      if (cb.onLost) {
        try { cb.onLost(network); } catch (e) { console.error("Error in NetworkCallback.onLost", e); }
      }
    });
  }

  /**
   * Get current diagnostic metrics
   */
  public static getDiagnostics(): ConnectivityDiagnostics {
    return { ...this.diagnostics };
  }

  /**
   * Track an offline fallback event
   */
  public static incrementOfflineFallback(): void {
    this.diagnostics.offlineFallbackCount++;
    this.saveStatsToStorage();
  }

  /**
   * Evaluates and updates network status utilizing modern connectivity capabilities check
   */
  public static async checkConnectivity(force: boolean = false): Promise<boolean> {
    const now = Date.now();

    // Cache successful validations for a few seconds to prevent rapid false transitions
    if (!force && 
        this.diagnostics.networkType === NetworkType.INTERNET_AVAILABLE && 
        (now - this.diagnostics.lastValidatedAt < this.cacheDurationMs)) {
      return true;
    }

    if (this.isChecking) {
      return this.diagnostics.networkType === NetworkType.INTERNET_AVAILABLE;
    }

    this.isChecking = true;
    this.diagnostics.validationStatus = "Validating";

    // Read browser online status and developer overrides
    let navigatorOnline = true;
    if (typeof navigator !== 'undefined') {
      navigatorOnline = navigator.onLine;
    }

    // Get any overrides configured via the developer dashboard
    const overrides = ContextAwarenessEngine.getOverrides();
    const overrideInternet = overrides.isInternetAvailable !== undefined ? overrides.isInternetAvailable : true;
    const overrideWifi = overrides.isWifiConnected !== undefined ? overrides.isWifiConnected : true;

    // Determine the base network state
    let isPhysicalConnected = navigatorOnline && overrideInternet;
    let baseType = NetworkType.NONE;
    let signal = 0;

    if (isPhysicalConnected) {
      if (overrideWifi) {
        baseType = NetworkType.WIFI;
        signal = 88; // solid wifi signal
      } else {
        baseType = NetworkType.MOBILE;
        signal = 65; // moderate cellular signal
      }
    }

    // Prepare active network structure matching Android ConnectivityManager model
    const previousNetwork = this.activeNetwork;
    const capabilities: NetworkCapabilities = {
      hasCapabilityInternet: isPhysicalConnected,
      hasCapabilityValidated: false
    };

    const currentNetwork: Network = {
      id: "net-android-active",
      type: baseType,
      capabilities,
      signalQuality: signal
    };

    this.activeNetwork = currentNetwork;

    // Handle No Network case immediately without redundant checks
    if (!isPhysicalConnected || baseType === NetworkType.NONE) {
      this.diagnostics.networkType = NetworkType.NONE;
      this.diagnostics.signalQuality = "None";
      this.diagnostics.validationStatus = "Failed";
      this.diagnostics.cloudAvailability = false;
      this.diagnostics.apiLatency = 0;
      this.isChecking = false;

      if (previousNetwork) {
        this.notifyLost(previousNetwork);
      }
      this.updateContextAwarenessEngine(false, false);
      return false;
    }

    // Notify available network connection
    this.notifyAvailable(currentNetwork);

    // Active network exists & has INTERNET capability -> Verify with actual lightweight connectivity check
    let validationSuccess = false;
    let finalLatency = 0;
    let retryCount = 0;
    const maxRetries = 2; // quick immediate retries if transient error occurs

    while (retryCount <= maxRetries && !validationSuccess) {
      const startFetch = performance.now();
      try {
        const response = await fetch(getApiUrl("/api/health"), {
          method: "GET",
          headers: { "Cache-Control": "no-cache" },
          signal: AbortSignal.timeout(3000) // 3-second timeout for quick responses
        });
        
        finalLatency = Math.round(performance.now() - startFetch);
        if (response.ok) {
          validationSuccess = true;
        } else {
          throw new Error("HTTP non-ok status");
        }
      } catch (err) {
        finalLatency = Math.round(performance.now() - startFetch);
        retryCount++;
        this.diagnostics.retryCount = this.globalRetryCount + retryCount;
        if (retryCount <= maxRetries) {
          // brief pause before retry
          await new Promise(resolve => setTimeout(resolve, 500 * retryCount));
        }
      }
    }

    this.globalRetryCount += retryCount;
    this.diagnostics.retryCount = this.globalRetryCount;
    this.diagnostics.apiLatency = finalLatency;

    if (validationSuccess) {
      capabilities.hasCapabilityValidated = true;
      this.diagnostics.networkType = NetworkType.INTERNET_AVAILABLE;
      this.diagnostics.signalQuality = baseType === NetworkType.WIFI ? "Excellent" : "Good";
      this.diagnostics.validationStatus = "Validated";
      this.diagnostics.cloudAvailability = true;
      this.diagnostics.lastValidatedAt = Date.now();

      this.notifyCapabilitiesChanged(currentNetwork, capabilities);
      this.updateContextAwarenessEngine(true, baseType === NetworkType.WIFI);
      this.isChecking = false;
      return true;
    } else {
      // Connected but without internet capability (e.g. captive portal or server down)
      this.diagnostics.networkType = NetworkType.CONNECTED_WITHOUT_INTERNET;
      this.diagnostics.signalQuality = "Fair";
      this.diagnostics.validationStatus = "Failed";
      this.diagnostics.cloudAvailability = false;

      this.notifyCapabilitiesChanged(currentNetwork, capabilities);
      this.updateContextAwarenessEngine(false, baseType === NetworkType.WIFI);
      this.isChecking = false;
      return false;
    }
  }

  /**
   * Keep ContextAwarenessEngine synced with our verified connectivity states
   */
  private static updateContextAwarenessEngine(internet: boolean, wifi: boolean): void {
    try {
      ContextAwarenessEngine.updateContextState({
        isInternetAvailable: internet,
        isWifiConnected: wifi && internet
      });
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Helper wrapper to execute any Cloud Request with progressive exponential backoff and automated retries.
   * If the internet is temporarily unavailable, it automatically checks/waits, rather than failing immediately.
   */
  public static async executeCloudRequestWithRetry<T>(
    requestFn: () => Promise<T>,
    maxRetries: number = 3,
    initialDelayMs: number = 1000
  ): Promise<T> {
    let lastError: any = null;
    let attempt = 0;

    while (attempt < maxRetries) {
      // Ensure we verify active network status first
      const isOnline = await this.checkConnectivity();
      if (!isOnline) {
        // Increment fallback count since we are offline or server is unreachable
        this.incrementOfflineFallback();
        // Pause briefly to let network potentially stabilize
        await new Promise(resolve => setTimeout(resolve, 1500));
      }

      try {
        return await requestFn();
      } catch (error) {
        lastError = error;
        attempt++;
        
        if (attempt >= maxRetries) {
          break;
        }

        // Calculate exponential backoff delay: base * 2^attempt + jitter
        const jitter = Math.random() * 200;
        const delay = initialDelayMs * Math.pow(2, attempt - 1) + jitter;
        
        console.warn(`[ConnectivityEngine] Cloud request failed. Attempt ${attempt}/${maxRetries}. Retrying in ${Math.round(delay)}ms...`, error);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError || new Error("Cloud request failed after multiple retries");
  }

  private static saveStatsToStorage(): void {
    try {
      localStorage.setItem("toseef_connectivity_diagnostics", JSON.stringify(this.diagnostics));
    } catch {
      // safe
    }
  }

  public static loadStatsFromStorage(): void {
    try {
      const saved = localStorage.getItem("toseef_connectivity_diagnostics");
      if (saved) {
        const parsed = JSON.parse(saved);
        this.diagnostics.offlineFallbackCount = parsed.offlineFallbackCount || 0;
      }
    } catch {
      // safe
    }
  }
}

// Initial stats load
ConnectivityEngine.loadStatsFromStorage();
