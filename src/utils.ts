/**
 * Translates raw tech stack / exception messages into warm, consumer-grade,
 * human-friendly explanations.
 */
export function getFriendlyErrorMessage(rawError: string): string {
  const lower = (rawError || "").toLowerCase();
  
  if (lower.includes("accessibility node missing") || lower.includes("accessibility_node_missing") || lower.includes("node is missing") || lower.includes("off-screen")) {
    return "I couldn't complete that action. Let me try another way.";
  }
  if (lower.includes("microphone") && (lower.includes("disabled") || lower.includes("permission"))) {
    return "Please enable microphone access in your settings to use voice commands.";
  }
  if (lower.includes("accessibility") && (lower.includes("disabled") || lower.includes("unconfigured") || lower.includes("offline"))) {
    return "Please enable accessibility services in your phone's settings to allow touch interactions.";
  }
  if (lower.includes("not installed") || lower.includes("app not available") || lower.includes("app is not installed")) {
    return "I couldn't find that application on this device.";
  }
  if (lower.includes("lookup failed") || lower.includes("interact") || lower.includes("target element check failed") || lower.includes("node info")) {
    return "I couldn't interact with the screen. Let me try another way.";
  }
  if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("longer than expected") || lower.includes("exceeded")) {
    return "The task took a little longer than expected. Let me adjust and try again.";
  }
  if (lower.includes("contact not found") || (lower.includes("contact") && lower.includes("not find") || lower.includes("address book"))) {
    return "I couldn't find that contact. Please check the contact name or try another one.";
  }
  if (lower.includes("network") || lower.includes("http") || lower.includes("500") || lower.includes("server error") || lower.includes("failed to contact") || lower.includes("fetch")) {
    return "Something went wrong while processing your request. Please check your connection and try again.";
  }
  if (lower.includes("unsupported") || lower.includes("unknown executor") || lower.includes("no automation plan")) {
    return "I'm not sure how to perform that action yet. I can help with YouTube, WhatsApp, phone calls, settings, alarms, and web searches!";
  }

  // General fallback
  return "I encountered a minor issue completing this action. Let me try another way.";
}

/**
 * Resolves relative API paths to the absolute URL of the production backend when running inside the Android WebView.
 */
export function getApiUrl(path: string): string {
  if (typeof window !== 'undefined') {
    // Keep track of the actual server origin when accessed as a web app, to support file:// protocol WebViews
    if (window.location.protocol !== 'file:' && window.location.origin && !window.location.origin.includes('file://') && !window.location.origin.includes('appassets.androidplatform.net')) {
      try {
        localStorage.setItem('last_known_origin', window.location.origin);
      } catch (e) {
        // Safe-guard in case of security restrictions
      }
    }

    const isAndroid = window.location.protocol === 'file:' || (window.location.origin && window.location.origin.includes('appassets.androidplatform.net')) || (window as any).AndroidBridge;
    if (isAndroid) {
      let productionUrl = "https://ais-pre-hyta257chmmstbh3r3gdvq-781325744479.asia-east1.run.app";
      try {
        const storedOrigin = localStorage.getItem('last_known_origin');
        if (storedOrigin && storedOrigin.startsWith('http') && !storedOrigin.includes('appassets.androidplatform.net')) {
          productionUrl = storedOrigin;
        }
      } catch (e) {
        // Safe-guard
      }
      return `${productionUrl}${path}`;
    }
  }
  return path;
}

