package com.tosify.aiagent

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.Path
import android.graphics.Rect
import android.hardware.HardwareBuffer
import android.os.Build
import android.os.Bundle
import android.net.Uri
import android.util.DisplayMetrics
import android.util.Log
import android.view.Display
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.google.gson.Gson
import com.google.gson.JsonObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class TosifyAccessibilityService : AccessibilityService() {

    private val executor: ExecutorService = Executors.newSingleThreadExecutor()
    private lateinit var selfLearningPrefs: SharedPreferences

    private val chromeExecutor by lazy { ChromeExecutor(this) }
    private val phoneExecutor by lazy { PhoneExecutor(this) }
    private val settingsExecutor by lazy { SettingsExecutor(this) }
    private val alarmExecutor by lazy { AlarmExecutor(this) }
    private val reminderExecutor by lazy { ReminderExecutor(this) }
    private val systemExecutor by lazy { SystemExecutor(this) }

    val uiStabilityEngine by lazy { UIStabilityEngine(this) }
    val scrollIntelligence by lazy { ScrollIntelligence(this, uiStabilityEngine) }

    companion object {
        private const val TAG = "TosifyAutomation"
        var instance: TosifyAccessibilityService? = null
            private set
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        android.util.Log.i(TAG, "[System] Accessibility Service Connected successfully. Companion active instance set.")
        selfLearningPrefs = getSharedPreferences("tosify_self_learning_cache", Context.MODE_PRIVATE)
        
        // Push immediate connection signal to active MainActivity if running
        MainActivity.activeInstance?.notifyAccessibilityConnected()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Track screen/window changes for proactive caching if needed
    }

    override fun onInterrupt() {
        android.util.Log.d(TAG, "[System] Accessibility Service onInterrupt() invoked.")
    }

    override fun onDestroy() {
        android.util.Log.w(TAG, "[System] Accessibility Service Disconnected. Companion active instance cleared.")
        instance = null
        executor.shutdown()
        super.onDestroy()
    }

    // Custom Logger Helpers to satisfy: "Every log must identify the current executor and task ID."
    private fun logDebug(taskId: String, executorApp: String, message: String) {
        Log.d(TAG, "[Task: $taskId] [Executor: $executorApp] $message")
    }

    private fun logInfo(taskId: String, executorApp: String, message: String) {
        Log.i(TAG, "[Task: $taskId] [Executor: $executorApp] $message")
    }

    private fun logWarn(taskId: String, executorApp: String, message: String) {
        Log.w(TAG, "[Task: $taskId] [Executor: $executorApp] $message")
    }

    private fun logError(taskId: String, executorApp: String, message: String, throwable: Throwable? = null) {
        if (throwable != null) {
            Log.e(TAG, "[Task: $taskId] [Executor: $executorApp] $message", throwable)
        } else {
            Log.e(TAG, "[Task: $taskId] [Executor: $executorApp] $message")
        }
    }

    /**
     * Periodically counts the active window hierarchy node tree structure
     * and returns only when the counts and coordinates stabilize,
     * ensuring we never click or type while a screen transition is in progress.
     */
    private fun waitForUiToSettle(maxWaitMs: Long = 3000L) {
        uiStabilityEngine.waitForStability(maxWaitMs)
    }

    private fun countNodes(node: AccessibilityNodeInfo?): Int {
        if (node == null) return 0
        var count = 1
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                count += countNodes(child)
            }
        }
        return count
    }

    private fun getNodeStructureHash(node: AccessibilityNodeInfo?): Int {
        if (node == null) return 0
        var hash = (node.className?.hashCode() ?: 0) + (node.viewIdResourceName?.hashCode() ?: 0)
        val rect = Rect()
        node.getBoundsInScreen(rect)
        hash += rect.hashCode()
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                hash += getNodeStructureHash(child)
            }
        }
        return hash
    }

    private fun hasVisualHeuristic(targetValue: String): Boolean {
        val normalized = targetValue.lowercase()
        return normalized.contains("search") || normalized.contains("magnifying") || normalized.contains("menu_search") ||
               normalized.contains("send") || normalized.contains("paper_plane") || normalized.contains("btn_send") ||
               normalized.contains("play") || normalized.contains("pause") || normalized.contains("video_player") ||
               normalized.contains("back") || normalized.contains("arrow_back")
    }

    private fun findAlternativeNodes(root: AccessibilityNodeInfo, targetType: String, targetValue: String): List<AccessibilityNodeInfo> {
        val alts = mutableListOf<AccessibilityNodeInfo>()
        if (targetType.lowercase() == "resource_id") {
            alts.addAll(findNodes(root, "text", targetValue))
            if (alts.isEmpty()) {
                alts.addAll(findNodes(root, "content_desc", targetValue))
            }
        } else if (targetType.lowercase() == "text") {
            alts.addAll(findNodes(root, "content_desc", targetValue))
            if (alts.isEmpty()) {
                alts.addAll(findNodes(root, "resource_id", targetValue))
            }
        } else if (targetType.lowercase() == "content_desc") {
            alts.addAll(findNodes(root, "text", targetValue))
            if (alts.isEmpty()) {
                alts.addAll(findNodes(root, "resource_id", targetValue))
            }
        }
        return alts
    }

    private fun rankAndFilterNodes(
        nodes: List<AccessibilityNodeInfo>,
        executorApp: String,
        targetValue: String,
        taskId: String
    ): List<AccessibilityNodeInfo> {
        if (nodes.isEmpty()) return nodes

        val scoredList = nodes.map { node ->
            var score = 0
            
            // 1. Clickability is extremely important for Click actions
            if (node.isClickable) score += 100
            
            // Check parent clickability too, as clickNode climbs parents
            var parent = node.parent
            while (parent != null) {
                if (parent.isClickable) {
                    score += 50
                    break
                }
                parent = parent.parent
            }

            // 2. Exact match on ID or contentDesc gives higher scores
            val viewId = node.viewIdResourceName?.toString() ?: ""
            val desc = node.contentDescription?.toString() ?: ""
            val text = node.text?.toString() ?: ""
            val className = node.className?.toString() ?: ""

            if (viewId.equals(targetValue, ignoreCase = true)) score += 200
            if (desc.equals(targetValue, ignoreCase = true)) score += 200
            if (text.equals(targetValue, ignoreCase = true)) score += 150

            // 3. Context-aware filtering and scoring for WhatsApp
            if (executorApp.uppercase() == "WHATSAPP" || executorApp.contains("whatsapp", ignoreCase = true)) {
                val lowerTarget = targetValue.lowercase()
                if (lowerTarget.contains("search") || lowerTarget.contains("menuitem_search")) {
                    // We are looking for the Search button!
                    // WhatsApp has a Camera button (id often includes "camera", desc includes "Camera")
                    // We should penalize any node that looks like a Camera or other tabs
                    if (desc.contains("Camera", ignoreCase = true) || viewId.contains("camera", ignoreCase = true)) {
                        score -= 500
                        logDebug(taskId, executorApp, "Penalizing camera node: ID=$viewId, Desc=$desc")
                    }
                    if (desc.contains("Communities", ignoreCase = true) || desc.contains("Status", ignoreCase = true) || desc.contains("Calls", ignoreCase = true)) {
                        score -= 500
                        logDebug(taskId, executorApp, "Penalizing tab node: Desc=$desc")
                    }
                    if (viewId.contains("search", ignoreCase = true) || desc.contains("Search", ignoreCase = true)) {
                        score += 300
                    }
                }
                
                // If searching for contact, make sure we prefer contact name items over avatar images or status indicators
                if (className.contains("ImageView", ignoreCase = true)) {
                    score -= 50
                }
            }

            // 4. YouTube specific scoring
            if (executorApp.uppercase() == "YOUTUBE" || executorApp.contains("youtube", ignoreCase = true)) {
                val lowerTarget = targetValue.lowercase()
                if (lowerTarget.contains("search") || lowerTarget.contains("menu_item_1")) {
                    if (desc.contains("Search", ignoreCase = true) || viewId.contains("search", ignoreCase = true) || viewId.contains("menu_item_1", ignoreCase = true)) {
                        score += 300
                    }
                }
            }

            node to score
        }

        // Sort by score descending and return
        val sorted = scoredList.sortedByDescending { it.second }
        logDebug(taskId, executorApp, "Ranked Nodes count: ${sorted.size}")
        for ((idx, pair) in sorted.withIndex()) {
            val n = pair.first
            logDebug(taskId, executorApp, "  [$idx] Score: ${pair.second}, Class: ${n.className}, ID: ${n.viewIdResourceName}, Desc: ${n.contentDescription}, Text: ${n.text}")
        }

        return sorted.map { it.first }
    }

    private fun findAndRankNodesWithRetry(
        targetType: String,
        targetValue: String,
        executorApp: String,
        taskId: String,
        timeoutMs: Long = 2000L
    ): List<AccessibilityNodeInfo> {
        val startTime = System.currentTimeMillis()
        var attempts = 0
        while (System.currentTimeMillis() - startTime < timeoutMs) {
            val root = rootInActiveWindow
            if (root != null) {
                // Try primary selector
                var found = findNodes(root, targetType, targetValue)
                if (found.isNotEmpty()) {
                    val ranked = rankAndFilterNodes(found, executorApp, targetValue, taskId)
                    if (ranked.isNotEmpty()) return ranked
                }
                
                // Try alternative selectors (swapping text / resource_id / content_desc)
                val alts = findAlternativeNodes(root, targetType, targetValue)
                if (alts.isNotEmpty()) {
                    val rankedAlts = rankAndFilterNodes(alts, executorApp, targetValue, taskId)
                    if (rankedAlts.isNotEmpty()) return rankedAlts
                }
            }
            attempts++
            Thread.sleep(300)
        }
        return emptyList()
    }

    private fun verifyActionSuccess(
        action: String,
        targetValue: String,
        executorApp: String,
        textToType: String,
        taskId: String
    ): Boolean {
        logDebug(taskId, executorApp, "Verifying success of $action with target '$targetValue'...")
        
        // Wait a short duration for the transition to finish and UI to stabilize
        Thread.sleep(800)
        waitForUiToSettle()
        
        val root = rootInActiveWindow ?: return false
        val normalizedTarget = targetValue.lowercase()
        val app = executorApp.uppercase()

        when (action.uppercase()) {
            "CLICK" -> {
                // If we clicked WhatsApp Search button
                if (app.contains("WHATSAPP") && (normalizedTarget.contains("search") || normalizedTarget.contains("menuitem_search"))) {
                    // Check if search input field is visible
                    val found = findNodes(root, "resource_id", "com.whatsapp:id/search_input")
                        .ifEmpty { findNodes(root, "resource_id", "com.whatsapp:id/search_src_text") }
                    if (found.isNotEmpty()) {
                        logInfo(taskId, executorApp, "✓ CLICK Search verified: WhatsApp search input field is visible.")
                        return true
                    }
                    logWarn(taskId, executorApp, "⚠️ CLICK Search verification failed: WhatsApp search input field not found.")
                    return false
                }
                
                // If we clicked YouTube Search button
                if (app.contains("YOUTUBE") && (normalizedTarget.contains("search") || normalizedTarget.contains("menu_item_1"))) {
                    // Check if search input field is visible
                    val found = findNodes(root, "resource_id", "com.google.android.youtube:id/search_edit_text")
                    if (found.isNotEmpty()) {
                        logInfo(taskId, executorApp, "✓ CLICK Search verified: YouTube search input field is visible.")
                        return true
                    }
                    logWarn(taskId, executorApp, "⚠️ CLICK Search verification failed: YouTube search input field not found.")
                    return false
                }

                // If we clicked a contact in WhatsApp to open a chat
                if (app.contains("WHATSAPP") && (normalizedTarget.contains("contact") || normalizedTarget.contains("name") || normalizedTarget.matches(Regex("^[a-zA-Z\\s]+$")))) {
                    // Verify that the chat entry field is visible
                    val found = findNodes(root, "resource_id", "com.whatsapp:id/entry")
                    if (found.isNotEmpty()) {
                        logInfo(taskId, executorApp, "✓ CLICK Contact verified: WhatsApp message input entry field is visible.")
                        return true
                    }
                    logWarn(taskId, executorApp, "⚠️ CLICK Contact verification failed: Chat entry field not found.")
                    return false
                }

                // If we clicked WhatsApp Send button
                if (app.contains("WHATSAPP") && (normalizedTarget.contains("send") || normalizedTarget.contains("paper_plane"))) {
                    // Verify that the text input is now empty
                    val found = findNodes(root, "resource_id", "com.whatsapp:id/entry")
                    if (found.isNotEmpty()) {
                        val txt = found[0].text?.toString() ?: ""
                        if (txt.isEmpty()) {
                            logInfo(taskId, executorApp, "✓ CLICK Send verified: Input field is now empty.")
                            return true
                        }
                    }
                    // Or if we can find a message bubble on screen with the last typed text
                    if (verifyTextViaOcr(textToType)) {
                        logInfo(taskId, executorApp, "✓ CLICK Send verified: Outgoing message bubble text found via OCR.")
                        return true
                    }
                    logWarn(taskId, executorApp, "⚠️ CLICK Send verification: unable to fully verify but continuing.")
                    return true // continue since send can be fast
                }
            }
            "TYPE" -> {
                // If we typed text, verify that the active or target node has the text!
                // Let's search if any node has the text we just typed
                val found = findNodes(root, "text", textToType)
                if (found.isNotEmpty()) {
                    logInfo(taskId, executorApp, "✓ TYPE verified: Text '$textToType' actually appears on screen.")
                    return true
                }
                if (verifyTextViaOcr(textToType)) {
                    logInfo(taskId, executorApp, "✓ TYPE verified: Text '$textToType' found on screen via OCR.")
                    return true
                }
                logWarn(taskId, executorApp, "⚠️ TYPE verification failed: Typed text '$textToType' not detected on screen.")
                return false
            }
        }
        
        // General fallback: always return true for unsupported actions to avoid blocking flow
        return true
    }

    /**
     * Executes an automation action from the web planner with robust cascading fallbacks.
     */
    fun executeStep(stepJson: String, callback: (Boolean, String?) -> Unit) {
        executor.execute {
            try {
                val step = Gson().fromJson(stepJson, JsonObject::class.java)
                val action = step.get("action").asString
                val targetValue = if (step.has("targetValue")) step.get("targetValue").asString else ""
                val targetType = if (step.has("targetType")) step.get("targetType").asString else "none"
                val textToType = if (step.has("textToType")) step.get("textToType").asString else ""
                
                val taskId = if (step.has("taskId")) step.get("taskId").asString else "UNKNOWN_TASK"
                val executorApp = if (step.has("executor")) step.get("executor").asString else "UNKNOWN_EXECUTOR"
                val planPackageName = if (step.has("planPackageName")) step.get("planPackageName").asString else ""
                val planAppName = if (step.has("planAppName")) step.get("planAppName").asString else ""

                logInfo(taskId, executorApp, "==== STARTING STEP EXECUTION ====")
                logInfo(taskId, executorApp, "Action: $action, Target: $targetValue, Type: $targetType, Input Text: [${if (textToType.isNotEmpty()) "REDACTED" else ""}]")

                // Pre-execution Screening & Verification Checks
                if (action.uppercase() in listOf("CLICK", "TYPE", "SCROLL", "VERIFY")) {
                    logDebug(taskId, executorApp, "Performing pre-execution environment verification...")
                    
                    // 1. Foreground verification
                    if (planPackageName.isNotEmpty()) {
                        var isForeground = false
                        var currentPkg = ""
                        val startCheckTime = System.currentTimeMillis()
                        while (System.currentTimeMillis() - startCheckTime < 3000L) {
                            val activeRoot = rootInActiveWindow
                            currentPkg = activeRoot?.packageName?.toString() ?: ""
                            if (currentPkg == planPackageName) {
                                isForeground = true
                                break
                            }
                            Thread.sleep(150)
                        }
                        if (!isForeground) {
                            val err = "Foreground check failed: Expected package '$planPackageName', but current active package is '$currentPkg'."
                            logError(taskId, executorApp, err)
                            callback(false, err)
                            return@execute
                        }
                        logDebug(taskId, executorApp, "Foreground verification succeeded. Pkg: $planPackageName")
                    }

                    // 2. UI Stability check
                    logDebug(taskId, executorApp, "Waiting for UI to stabilize...")
                    waitForUiToSettle()
                    logDebug(taskId, executorApp, "UI stability verified.")
                }

                when (action.uppercase()) {
                    // --- Core Android Feature Executors ---
                    "CHROME_SEARCH" -> {
                        chromeExecutor.performSearch(targetValue, callback)
                    }
                    "CHROME_OPEN_URL" -> {
                        chromeExecutor.openUrl(targetValue, callback)
                    }
                    "PHONE_CALL" -> {
                        phoneExecutor.makeCall(targetValue, callback)
                    }
                    "PHONE_DIAL" -> {
                        phoneExecutor.openDialPad(targetValue, callback)
                    }
                    "PHONE_OPEN" -> {
                        phoneExecutor.openPhoneApp(callback)
                    }
                    "OPEN_SETTINGS" -> {
                        settingsExecutor.openSettingsPage(targetValue, callback)
                    }
                    "SET_ALARM" -> {
                        alarmExecutor.setAlarm(targetValue, textToType, callback)
                    }
                    "LIST_ALARMS" -> {
                        alarmExecutor.listAlarms(callback)
                    }
                    "DISMISS_ALARM" -> {
                        alarmExecutor.dismissAlarm(callback)
                    }
                    "CREATE_REMINDER" -> {
                        if (targetValue.contains("|")) {
                            val parts = targetValue.split("|")
                            val title = parts.getOrNull(0) ?: "Reminder"
                            val desc = parts.getOrNull(1) ?: ""
                            val time = parts.getOrNull(2) ?: "In 1 hour"
                            reminderExecutor.createReminder(title, desc, time, callback)
                        } else {
                            reminderExecutor.createReminder(targetValue, textToType, "In 1 hour", callback)
                        }
                    }
                    "UPDATE_REMINDER" -> {
                        if (targetValue.contains("|")) {
                            val parts = targetValue.split("|")
                            val query = parts.getOrNull(0) ?: ""
                            val title = parts.getOrNull(1) ?: ""
                            val desc = parts.getOrNull(2) ?: ""
                            val time = parts.getOrNull(3) ?: ""
                            reminderExecutor.updateReminder(query, title, desc, time, callback)
                        } else {
                            reminderExecutor.updateReminder(targetValue, textToType, "", "", callback)
                        }
                    }
                    "DELETE_REMINDER" -> {
                        reminderExecutor.deleteReminder(targetValue, callback)
                    }
                    "SYSTEM_FLASHLIGHT" -> {
                        val enabled = targetValue.lowercase() == "on" || targetValue.lowercase() == "true"
                        systemExecutor.toggleFlashlight(enabled, callback)
                    }
                    "SYSTEM_WIFI" -> {
                        val enabled = targetValue.lowercase() == "on" || targetValue.lowercase() == "true"
                        systemExecutor.toggleWifi(enabled, callback)
                    }
                    "SYSTEM_BLUETOOTH" -> {
                        val enabled = targetValue.lowercase() == "on" || targetValue.lowercase() == "true"
                        systemExecutor.toggleBluetooth(enabled, callback)
                    }
                    "SYSTEM_RINGER" -> {
                        systemExecutor.setRingerMode(targetValue, callback)
                    }
                    "SYSTEM_DND" -> {
                        val enabled = targetValue.lowercase() == "on" || targetValue.lowercase() == "true"
                        systemExecutor.toggleDND(enabled, callback)
                    }

                    "LAUNCH" -> {
                        logInfo(taskId, executorApp, "LAUNCH requested for target: $targetValue")
                        val pm = packageManager
                        val isDirectUri = targetValue.startsWith("whatsapp://") || targetValue.startsWith("https://wa.me") || targetValue.startsWith("smsto:")
                        val targetPkg = if (isDirectUri) "com.whatsapp" else targetValue
                        val intent = if (isDirectUri) {
                            Intent(Intent.ACTION_VIEW, Uri.parse(targetValue)).apply {
                                setPackage("com.whatsapp")
                            }
                        } else {
                            pm.getLaunchIntentForPackage(targetValue)
                        }
                        if (intent != null) {
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            startActivity(intent)
                            
                            var appIsActive = false
                            logDebug(taskId, executorApp, "Waiting for target package '$targetPkg' to become active window...")
                            for (attempt in 1..25) {
                                val root = rootInActiveWindow
                                if (root != null && root.packageName?.toString() == targetPkg) {
                                    appIsActive = true
                                    logDebug(taskId, executorApp, "Target package '$targetPkg' is now active in foreground (attempt $attempt).")
                                    break
                                }
                                Thread.sleep(200)
                            }
                            
                            if (!appIsActive) {
                                logWarn(taskId, executorApp, "Target package '$targetPkg' did not report active, proceeding anyway.")
                            }
                            
                            waitForUiToSettle()
                            logInfo(taskId, executorApp, "LAUNCH step succeeded for target: $targetValue")
                            callback(true, null)
                        } else {
                            val err = "Application package or URI '$targetValue' is not supported or available."
                            logError(taskId, executorApp, "LAUNCH failed: $err")
                            callback(false, err)
                        }
                    }
                    "CLICK" -> {
                        logInfo(taskId, executorApp, "CLICK requested (Adaptive): targetValue='$targetValue', targetType='$targetType'")
                        val startTime = System.currentTimeMillis()
                        val engine = AdaptiveExecutorEngine.getInstance(this)
                        
                        // 1. Wait for UI to settle and refresh accessibility tree
                        waitForUiToSettle()
                        
                        val layoutHash = rootInActiveWindow?.let { getNodeStructureHash(it) } ?: 0
                        val strategies = engine.getOrderedStrategies(executorApp, "CLICK", targetType, targetValue)
                        
                        var success = false
                        var usedOcr = false
                        var usedIcon = false
                        var retryCount = 0
                        var clickedNode: AccessibilityNodeInfo? = null
                        var successfulStrategy = "RESOURCE_ID"

                        for (strat in strategies) {
                            logDebug(taskId, executorApp, "Trying adaptive strategy: $strat")
                            when (strat) {
                                "PREV_SUCCESSFUL" -> {
                                    val memory = engine.getSelectorMemory(executorApp, "CLICK", targetValue)
                                    val coords = memory.learnedCoords
                                    if (coords != null && coords.contains(",")) {
                                        val pts = coords.split(",")
                                        val cx = pts[0].toFloatOrNull() ?: 0f
                                        val cy = pts[1].toFloatOrNull() ?: 0f
                                        if (cx > 0f && cy > 0f) {
                                            logDebug(taskId, executorApp, "Clicking previously successful coords ($cx, $cy)")
                                            val clicked = clickCoordinates(cx, cy)
                                            if (clicked && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                                success = true
                                                successfulStrategy = "PREV_SUCCESSFUL"
                                                break
                                            }
                                        }
                                    }
                                    
                                    val learnedId = memory.learnedResourceId
                                    if (learnedId != null) {
                                        val nodes = findAndRankNodesWithRetry("resource_id", learnedId, executorApp, taskId, 1000L)
                                        if (nodes.isNotEmpty()) {
                                            val clickedOk = clickNode(nodes[0])
                                            if (clickedOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                                success = true
                                                clickedNode = nodes[0]
                                                successfulStrategy = "PREV_SUCCESSFUL"
                                                break
                                            }
                                        }
                                    }
                                }
                                "CACHED_ALT" -> {
                                    val memory = engine.getSelectorMemory(executorApp, "CLICK", targetValue)
                                    val learnedDesc = memory.learnedContentDesc
                                    if (learnedDesc != null) {
                                        val nodes = findAndRankNodesWithRetry("content_desc", learnedDesc, executorApp, taskId, 1000L)
                                        if (nodes.isNotEmpty()) {
                                            val clickedOk = clickNode(nodes[0])
                                            if (clickedOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                                success = true
                                                clickedNode = nodes[0]
                                                successfulStrategy = "CACHED_ALT"
                                                break
                                            }
                                        }
                                    }
                                }
                                "RESOURCE_ID" -> {
                                    val nodes = findAndRankNodesWithRetry("resource_id", targetValue, executorApp, taskId, 1500L)
                                    if (nodes.isNotEmpty()) {
                                        val clickedOk = clickNode(nodes[0])
                                        if (clickedOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                            success = true
                                            clickedNode = nodes[0]
                                            successfulStrategy = "RESOURCE_ID"
                                            break
                                        }
                                    }
                                }
                                "CONTENT_DESC" -> {
                                    val nodes = findAndRankNodesWithRetry("content_desc", targetValue, executorApp, taskId, 1500L)
                                    if (nodes.isNotEmpty()) {
                                        val clickedOk = clickNode(nodes[0])
                                        if (clickedOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                            success = true
                                            clickedNode = nodes[0]
                                            successfulStrategy = "CONTENT_DESC"
                                            break
                                        }
                                    }
                                }
                                "VISIBLE_TEXT" -> {
                                    val nodes = findAndRankNodesWithRetry("text", targetValue, executorApp, taskId, 1500L)
                                    if (nodes.isNotEmpty()) {
                                        val clickedOk = clickNode(nodes[0])
                                        if (clickedOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                            success = true
                                            clickedNode = nodes[0]
                                            successfulStrategy = "VISIBLE_TEXT"
                                            break
                                        }
                                    }
                                }
                                "HIERARCHY_TRAVERSAL" -> {
                                    val root = rootInActiveWindow
                                    if (root != null) {
                                        val found = mutableListOf<AccessibilityNodeInfo>()
                                        deepSearchNode(root, targetValue, found)
                                        if (found.isNotEmpty()) {
                                            val ranked = rankAndFilterNodes(found, executorApp, targetValue, taskId)
                                            if (ranked.isNotEmpty()) {
                                                val clickedOk = clickNode(ranked[0])
                                                if (clickedOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                                    success = true
                                                    clickedNode = ranked[0]
                                                    successfulStrategy = "HIERARCHY_TRAVERSAL"
                                                    break
                                                }
                                            }
                                        }
                                    }
                                }
                                "OCR" -> {
                                    usedOcr = true
                                    val resultLatch = java.util.concurrent.CountDownLatch(1)
                                    var ocrOk = false
                                    tryOcrTextFallback(targetValue) { ok, _ ->
                                        ocrOk = ok
                                        resultLatch.countDown()
                                    }
                                    resultLatch.await(3000, java.util.concurrent.TimeUnit.MILLISECONDS)
                                    if (ocrOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                        success = true
                                        successfulStrategy = "OCR"
                                        break
                                    }
                                }
                                "ICON_MATCHING" -> {
                                    usedIcon = true
                                    val resultLatch = java.util.concurrent.CountDownLatch(1)
                                    var iconOk = false
                                    tryVisualHeuristicFallback(targetValue) { ok, _ ->
                                        iconOk = ok
                                        resultLatch.countDown()
                                    }
                                    resultLatch.await(3000, java.util.concurrent.TimeUnit.MILLISECONDS)
                                    if (iconOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                        success = true
                                        successfulStrategy = "ICON_MATCHING"
                                        break
                                    }
                                }
                            }
                            
                            engine.recordFailure(executorApp, "CLICK", targetType, targetValue, strat)
                            retryCount++
                        }

                        if (success) {
                            val duration = System.currentTimeMillis() - startTime
                            engine.recordSuccess(
                                executor = executorApp,
                                action = "CLICK",
                                targetType = targetType,
                                targetValue = targetValue,
                                strategy = successfulStrategy,
                                durationMs = duration,
                                node = clickedNode,
                                ocrUsed = usedOcr,
                                iconUsed = usedIcon,
                                retries = retryCount,
                                layoutHash = layoutHash
                            )
                            logInfo(taskId, executorApp, "CLICK step succeeded and verified adaptive-strategy: $successfulStrategy.")
                            callback(true, null)
                        } else {
                            logWarn(taskId, executorApp, "Adaptive strategies exhausted. Trying navigation-back recovery...")
                            performGlobalAction(GLOBAL_ACTION_BACK)
                            Thread.sleep(1000)
                            waitForUiToSettle()
                            
                            val recoveredNodes = findAndRankNodesWithRetry(targetType, targetValue, executorApp, taskId, 3000L)
                            if (recoveredNodes.isNotEmpty()) {
                                logInfo(taskId, executorApp, "Recovered element after navigating back! Clicking node.")
                                val clickOk = clickNode(recoveredNodes[0])
                                if (clickOk && verifyActionSuccess("CLICK", targetValue, executorApp, textToType, taskId)) {
                                    engine.recordSuccess(
                                        executor = executorApp,
                                        action = "CLICK",
                                        targetType = targetType,
                                        targetValue = targetValue,
                                        strategy = "RESOURCE_ID",
                                        durationMs = System.currentTimeMillis() - startTime,
                                        node = recoveredNodes[0],
                                        retries = retryCount + 1,
                                        layoutHash = layoutHash
                                    )
                                    logInfo(taskId, executorApp, "CLICK step succeeded post-recovery.")
                                    callback(true, null)
                                    return@execute
                                }
                            }
                            
                            val err = "All adaptive strategies (Accessibility, Alts, Coords, OCR, Icon, Back Nav) failed for target: '$targetValue'."
                            logError(taskId, executorApp, "CLICK failed: $err")
                            callback(false, err)
                        }
                    }
                    "TYPE" -> {
                        logInfo(taskId, executorApp, "TYPE requested: textToType='$textToType', targetValue='$targetValue', targetType='$targetType'")
                        
                        // 1. Wait for UI to settle
                        waitForUiToSettle()
                        
                        // 2. Query with Retry and Intelligent Node Ranking
                        val nodes = findAndRankNodesWithRetry(targetType, targetValue, executorApp, taskId)
                        
                        var targetNode = if (nodes.isNotEmpty()) {
                            nodes[0]
                        } else {
                            logDebug(taskId, executorApp, "Target input node not found by selectors, checking focused input node...")
                            rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                        }

                        if (targetNode == null) {
                            logDebug(taskId, executorApp, "No focused text field, searching recursively for any input field...")
                            val anyInput = findAnyInputField(rootInActiveWindow)
                            if (anyInput != null) {
                                logDebug(taskId, executorApp, "Entering text on heuristic input field found: $anyInput")
                                val success = enterTextOnNode(anyInput, textToType)
                                if (success && verifyActionSuccess("TYPE", targetValue, executorApp, textToType, taskId)) {
                                    logInfo(taskId, executorApp, "TYPE step succeeded on heuristic input field.")
                                    callback(true, null)
                                    return@execute
                                }
                            }
                        }

                        if (targetNode != null) {
                            logDebug(taskId, executorApp, "Entering text on resolved input field...")
                            val success = enterTextOnNode(targetNode, textToType)
                            if (success && verifyActionSuccess("TYPE", targetValue, executorApp, textToType, taskId)) {
                                logInfo(taskId, executorApp, "TYPE step succeeded on resolved input field.")
                                callback(true, null)
                                return@execute
                            } else {
                                logWarn(taskId, executorApp, "TYPE verification failed on resolved input node. Retrying with other candidates if available...")
                                for (i in 1 until nodes.size) {
                                    val retryNode = nodes[i]
                                    logDebug(taskId, executorApp, "Retrying TYPE on ranked node index $i...")
                                    if (enterTextOnNode(retryNode, textToType) && verifyActionSuccess("TYPE", targetValue, executorApp, textToType, taskId)) {
                                        logInfo(taskId, executorApp, "TYPE step succeeded on alternative ranked input node.")
                                        callback(true, null)
                                        return@execute
                                    }
                                }
                            }
                        }

                        val err = "Failed to resolve or successfully type and verify on input field for target: '$targetValue'."
                        logError(taskId, executorApp, "TYPE failed: $err")
                        callback(false, err)
                    }
                    "SCROLL" -> {
                        logInfo(taskId, executorApp, "SCROLL requested: direction=$targetValue, targetType=$targetType, targetValue=$targetValue")
                        if (targetType != "none" && targetType.isNotEmpty() && targetValue.isNotEmpty() && targetValue != "up" && targetValue != "down" && targetValue != "backward" && targetValue != "forward") {
                            // Scroll to find node!
                            val foundNode = scrollIntelligence.scrollAndFindNode(targetType, targetValue)
                            if (foundNode != null) {
                                logInfo(taskId, executorApp, "SCROLL-FIND succeeded. Found target node.")
                                foundNode.recycle()
                                callback(true, null)
                            } else {
                                val err = "SCROLL-FIND failed: Target node '$targetValue' not found."
                                logError(taskId, executorApp, err)
                                callback(false, err)
                            }
                        } else {
                            // General scroll
                            val direction = if (targetValue.lowercase() == "up" || targetValue.lowercase() == "backward") "up" else "down"
                            val root = rootInActiveWindow
                            if (root == null) {
                                val err = "No active window to scroll."
                                logError(taskId, executorApp, "SCROLL failed: $err")
                                callback(false, err)
                                return@execute
                            }
                            val scrollContainer = scrollIntelligence.findScrollableContainer(root)
                            val displayMetrics = resources.displayMetrics
                            val width = displayMetrics.widthPixels
                            val height = displayMetrics.heightPixels
                            val scrollBounds = Rect()
                            if (scrollContainer != null) {
                                scrollContainer.getBoundsInScreen(scrollBounds)
                                logDebug(taskId, executorApp, "Scrolling container: ${scrollContainer.className} with bounds $scrollBounds")
                            } else {
                                scrollBounds.set(0, (height * 0.2).toInt(), width, (height * 0.8).toInt())
                                logDebug(taskId, executorApp, "No scroll container found, scrolling screen area.")
                            }

                            val startX = scrollBounds.centerX().toFloat()
                            var startY = 0f
                            var endY = 0f
                            val heightPadding = (scrollBounds.height() * 0.2).toInt()
                            if (direction == "up") {
                                startY = scrollBounds.top.toFloat() + heightPadding
                                endY = scrollBounds.bottom.toFloat() - heightPadding
                            } else {
                                startY = scrollBounds.bottom.toFloat() - heightPadding
                                endY = scrollBounds.top.toFloat() + heightPadding
                            }

                            val path = Path()
                            path.moveTo(startX, startY)
                            path.lineTo(startX, endY)

                            val gestureBuilder = GestureDescription.Builder()
                            gestureBuilder.addStroke(GestureDescription.StrokeDescription(path, 0, 450))

                            val latch = java.util.concurrent.CountDownLatch(1)
                            var scrollSuccess = false
                            var scrollError: String? = null

                            dispatchGesture(gestureBuilder.build(), object : GestureResultCallback() {
                                override fun onCompleted(gestureDescription: GestureDescription?) {
                                    scrollSuccess = true
                                    latch.countDown()
                                }
                                override fun onCancelled(gestureDescription: GestureDescription?) {
                                    scrollSuccess = false
                                    scrollError = "Swipe gesture was interrupted by system or user input."
                                    latch.countDown()
                                }
                            }, null)

                            try {
                                latch.await(2000, java.util.concurrent.TimeUnit.MILLISECONDS)
                            } catch (e: Exception) {
                                e.printStackTrace()
                            }

                            scrollContainer?.recycle()
                            root.recycle()

                            if (scrollSuccess) {
                                logInfo(taskId, executorApp, "SCROLL gesture dispatched successfully.")
                                waitForUiToSettle()
                                callback(true, null)
                            } else {
                                val err = scrollError ?: "Swipe gesture failed to execute."
                                logError(taskId, executorApp, "SCROLL failed: $err")
                                callback(false, err)
                            }
                        }
                    }
                    "WAIT" -> {
                        logInfo(taskId, executorApp, "WAIT requested: duration=$targetValue seconds")
                        val sec = if (targetValue.isNotEmpty()) targetValue.toLongOrNull() ?: 1 else 1
                        Thread.sleep(sec * 1000)
                        logInfo(taskId, executorApp, "WAIT step completed.")
                        callback(true, null)
                    }
                    "VERIFY" -> {
                        logInfo(taskId, executorApp, "VERIFY requested: targetValue='$targetValue', targetType='$targetType'")
                        var verified = false
                        val timeoutMs = 8000L
                        val startTime = System.currentTimeMillis()
                        var attempts = 0

                        logDebug(taskId, executorApp, "Verifying UI state by searching for target or matching text...")
                        while (System.currentTimeMillis() - startTime < timeoutMs) {
                            val activeRoot = rootInActiveWindow
                            if (activeRoot != null) {
                                val foundNodes = findNodes(activeRoot, targetType, targetValue)
                                if (foundNodes.isNotEmpty()) {
                                    verified = true
                                    logDebug(taskId, executorApp, "VERIFY succeeded: Found matching node via selectors on attempt $attempts.")
                                    break
                                }
                            }
                            
                            if (verifyTextViaOcr(targetValue)) {
                                verified = true
                                logDebug(taskId, executorApp, "VERIFY succeeded: Found matching text via OCR on attempt $attempts.")
                                break
                            }
                            
                            attempts++
                            Thread.sleep(300)
                        }

                        if (verified) {
                            logInfo(taskId, executorApp, "VERIFY step succeeded.")
                            callback(true, null)
                        } else {
                            val err = "Verification failed: target element '$targetValue' not found on screen within timeout."
                            logError(taskId, executorApp, "VERIFY failed: $err")
                            callback(false, err)
                        }
                    }
                    else -> {
                        val err = "Unsupported Accessibility instruction: '$action'"
                        logError(taskId, executorApp, "Step failed: $err")
                        callback(false, err)
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Native Error during step execution: ${e.message}", e)
                callback(false, "Native Error: ${e.message}")
            }
        }
    }

    /**
     * Attempts to click a cached successful selector or coordinate position.
     */
    private fun tryCachedClick(targetValue: String, callback: (Boolean, String?) -> Unit): Boolean {
        val cachedCoords = selfLearningPrefs.getString("coords_$targetValue", null)
        if (cachedCoords != null) {
            try {
                val parts = cachedCoords.split(",")
                val x = parts[0].toFloat()
                val y = parts[1].toFloat()
                Log.d(TAG, "tryCachedClick: Using cached coordinates ($x, $y) for '$targetValue'")
                val clickSuccess = clickCoordinates(x, y)
                if (clickSuccess) {
                    Thread.sleep(800)
                    callback(true, null)
                    return true
                }
            } catch (e: Exception) {
                Log.w(TAG, "tryCachedClick: Clearing corrupted cached coordinates for '$targetValue'")
                selfLearningPrefs.edit().remove("coords_$targetValue").apply()
            }
        }
        return false
    }

    /**
     * Clicks a resolved node and learns/saves its screen coordinate pattern.
     */
    private fun clickNodeAndLearn(targetValue: String, node: AccessibilityNodeInfo): Boolean {
        val rect = Rect()
        node.getBoundsInScreen(rect)
        val x = rect.centerX().toFloat()
        val y = rect.centerY().toFloat()
        
        Log.d(TAG, "clickNodeAndLearn: Node center coordinates ($x, $y) for '$targetValue'")
        val success = clickNode(node)
        if (success && targetValue.isNotEmpty() && x > 0 && y > 0) {
            Log.d(TAG, "clickNodeAndLearn: Saving coordinate pattern to self-learning cache.")
            selfLearningPrefs.edit().putString("coords_$targetValue", "$x,$y").apply()
        }
        return success
    }

    /**
     * Enters text onto a resolved input field node.
     */
    private fun enterTextOnNode(node: AccessibilityNodeInfo, text: String): Boolean {
        Log.d(TAG, "enterTextOnNode: Clicking and focusing the target input node.")
        clickNode(node)
        Thread.sleep(300)

        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        Thread.sleep(200)

        val bundle = Bundle()
        bundle.putCharSequence(
            AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
            text
        )
        val success = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, bundle)
        Log.d(TAG, "enterTextOnNode: ACTION_SET_TEXT success = $success")
        return success
    }

    /**
     * Locates any valid text input field node recursively.
     */
    private fun findAnyInputField(node: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        if (node == null) return null
        if (node.isEditable && (node.className?.toString()?.contains("EditText", ignoreCase = true) == true)) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                val found = findAnyInputField(child)
                if (found != null) return found
            }
        }
        return null
    }

    /**
     * Real On-Device OCR text detection fallback using Google ML Kit.
     * Takes a real-time hardware buffer screenshot, extracts text blocks,
     * and clicks the matching words.
     */
    private fun tryOcrTextFallback(targetValue: String, callback: (Boolean, String?) -> Unit): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false

        var ocrSuccess = false
        val latch = java.util.concurrent.CountDownLatch(1)

        try {
            takeScreenshot(Display.DEFAULT_DISPLAY, executor, object : TakeScreenshotCallback {
                override fun onSuccess(screenshotResult: ScreenshotResult) {
                    var bitmap: Bitmap? = null
                    var softwareBitmap: Bitmap? = null
                    var recognizer: com.google.mlkit.vision.text.TextRecognizer? = null
                    try {
                        val hardwareBuffer = screenshotResult.hardwareBuffer
                        val colorSpace = screenshotResult.colorSpace
                        bitmap = Bitmap.wrapHardwareBuffer(hardwareBuffer, colorSpace)
                        hardwareBuffer.close()

                        if (bitmap != null) {
                            softwareBitmap = bitmap.copy(Bitmap.Config.ARGB_8888, true)
                            val image = InputImage.fromBitmap(softwareBitmap, 0)
                            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

                            Log.d(TAG, "Processing screenshots via on-device ML Kit text recognition...")
                            val visionText = Tasks.await(recognizer.process(image))
                            Log.d(TAG, "ML Kit text recognized: \"${visionText.text.take(150)}...\"")
                            
                            for (block in visionText.textBlocks) {
                                for (line in block.lines) {
                                    if (line.text.contains(targetValue, ignoreCase = true)) {
                                        val rect = line.boundingBox
                                        if (rect != null) {
                                            val x = rect.centerX().toFloat()
                                            val y = rect.centerY().toFloat()
                                            Log.d(TAG, "ML Kit OCR match found! Clicking coordinates ($x, $y) for text '${line.text}'")
                                            val clicked = clickCoordinates(x, y)
                                            if (clicked) {
                                                selfLearningPrefs.edit().putString("coords_$targetValue", "$x,$y").apply()
                                                ocrSuccess = true
                                            }
                                        }
                                        break
                                    }
                                }
                                if (ocrSuccess) break
                            }
                        }
                    } catch (e: Exception) {
                        Log.e(TAG, "Error during ML Kit OCR processing: ${e.message}", e)
                    } finally {
                        try { softwareBitmap?.recycle() } catch (ex: Exception) {}
                        try { bitmap?.recycle() } catch (ex: Exception) {}
                        try { recognizer?.close() } catch (ex: Exception) {}
                        latch.countDown()
                    }
                }

                override fun onFailure(errorCode: Int) {
                    Log.e(TAG, "Screenshot capture failed for OCR with code: $errorCode")
                    latch.countDown()
                }
            })

            latch.await(5, java.util.concurrent.TimeUnit.SECONDS)
            if (ocrSuccess) {
                Thread.sleep(800)
                callback(true, null)
                return true
            }
        } catch (e: Exception) {
            Log.e(TAG, "OCR fallback outer handler failed: ${e.message}", e)
        }
        return false
    }

    /**
     * Verification helper using real-time OCR scanning.
     */
    private fun verifyTextViaOcr(targetValue: String): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false

        var verified = false
        val latch = java.util.concurrent.CountDownLatch(1)

        try {
            takeScreenshot(Display.DEFAULT_DISPLAY, executor, object : TakeScreenshotCallback {
                override fun onSuccess(screenshotResult: ScreenshotResult) {
                    var bitmap: Bitmap? = null
                    var softwareBitmap: Bitmap? = null
                    var recognizer: com.google.mlkit.vision.text.TextRecognizer? = null
                    try {
                        val hardwareBuffer = screenshotResult.hardwareBuffer
                        val colorSpace = screenshotResult.colorSpace
                        bitmap = Bitmap.wrapHardwareBuffer(hardwareBuffer, colorSpace)
                        hardwareBuffer.close()

                        if (bitmap != null) {
                            softwareBitmap = bitmap.copy(Bitmap.Config.ARGB_8888, true)
                            val image = InputImage.fromBitmap(softwareBitmap, 0)
                            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

                            val visionText = Tasks.await(recognizer.process(image))
                            if (visionText.text.contains(targetValue, ignoreCase = true)) {
                                Log.d(TAG, "verifyTextViaOcr: Successfully found expected text '$targetValue' on screen.")
                                verified = true
                            }
                        }
                    } catch (e: Exception) {
                        Log.e(TAG, "verifyTextViaOcr: ML Kit OCR processing failed: ${e.message}", e)
                    } finally {
                        try { softwareBitmap?.recycle() } catch (ex: Exception) {}
                        try { bitmap?.recycle() } catch (ex: Exception) {}
                        try { recognizer?.close() } catch (ex: Exception) {}
                        latch.countDown()
                    }
                }

                override fun onFailure(errorCode: Int) {
                    Log.e(TAG, "verifyTextViaOcr: Screenshot capture failed with code: $errorCode")
                    latch.countDown()
                }
            })
            latch.await(5, java.util.concurrent.TimeUnit.SECONDS)
        } catch (e: Exception) {
            Log.e(TAG, "verifyTextViaOcr: Outer handler failed: ${e.message}", e)
        }
        return verified
    }

    /**
     * Adaptive Layout / Icon Reference Fallback matching.
     * Maps semantic targets like "Search", "Send", or "Play" to absolute safe relative coordinates
     * if all structural layout selectors failed.
     */
    private fun tryVisualHeuristicFallback(targetValue: String, callback: (Boolean, String?) -> Unit): Boolean {
        val displayMetrics = resources.displayMetrics
        val width = displayMetrics.widthPixels
        val height = displayMetrics.heightPixels

        var fallbackX = 0f
        var fallbackY = 0f
        var isMatched = false

        val normalized = targetValue.lowercase()

        // 1. WhatsApp or YouTube 'Search' icon fallback (top-right area)
        if (normalized.contains("search") || normalized.contains("magnifying") || normalized.contains("menu_search")) {
            fallbackX = width - 120f
            fallbackY = 150f
            isMatched = true
        }
        // 2. Messenger / WhatsApp 'Send' paper-plane icon fallback (bottom-right area)
        else if (normalized.contains("send") || normalized.contains("paper_plane") || normalized.contains("btn_send")) {
            fallbackX = width - 100f
            fallbackY = height - 150f
            isMatched = true
        }
        // 3. YouTube/Media 'Play' or 'Pause' button fallback (center of screen layout)
        else if (normalized.contains("play") || normalized.contains("pause") || normalized.contains("video_player")) {
            fallbackX = width / 2f
            fallbackY = height / 3f
            isMatched = true
        }
        // 4. Back Arrow fallback (top-left action bar layout)
        else if (normalized.contains("back") || normalized.contains("arrow_back")) {
            fallbackX = 80f
            fallbackY = 150f
            isMatched = true
        }

        if (isMatched) {
            Log.d(TAG, "tryVisualHeuristicFallback: Matching '$targetValue' to relative position ($fallbackX, $fallbackY)")
            val success = clickCoordinates(fallbackX, fallbackY)
            if (success) {
                // Save this visual fallback location as learned pattern
                selfLearningPrefs.edit().putString("coords_$targetValue", "$fallbackX,$fallbackY").apply()
                Thread.sleep(800)
                callback(true, null)
                return true
            }
        }
        return false
    }

    /**
     * Finds nodes matching the target type and value recursively.
     */
    private fun findNodes(root: AccessibilityNodeInfo, targetType: String, targetValue: String): List<AccessibilityNodeInfo> {
        val results = mutableListOf<AccessibilityNodeInfo>()
        if (targetValue.isEmpty()) return results

        when (targetType.lowercase()) {
            "resource_id" -> {
                results.addAll(root.findAccessibilityNodeInfosByViewId(targetValue))
            }
            "text" -> {
                results.addAll(root.findAccessibilityNodeInfosByText(targetValue))
            }
            "content_desc" -> {
                findNodesByContentDescription(root, targetValue, results)
            }
            "package" -> {
                if (root.packageName?.toString() == targetValue) {
                    results.add(root)
                } else {
                    findNodesByPackage(root, targetValue, results)
                }
            }
            else -> {
                findNodesByHeuristic(root, targetValue, results)
            }
        }
        return results
    }

    private fun findNodesByContentDescription(node: AccessibilityNodeInfo, value: String, results: MutableList<AccessibilityNodeInfo>) {
        if (node.contentDescription?.toString()?.contains(value, ignoreCase = true) == true) {
            results.add(node)
        }
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { findNodesByContentDescription(it, value, results) }
        }
    }

    private fun findNodesByPackage(node: AccessibilityNodeInfo, value: String, results: MutableList<AccessibilityNodeInfo>) {
        if (node.packageName?.toString() == value) {
            results.add(node)
        }
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { findNodesByPackage(it, value, results) }
        }
    }

    private fun findNodesByHeuristic(node: AccessibilityNodeInfo, value: String, results: MutableList<AccessibilityNodeInfo>) {
        val viewId = node.viewIdResourceName?.toString() ?: ""
        val text = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""

        if (text.contains(value, ignoreCase = true) || 
            desc.contains(value, ignoreCase = true) || 
            viewId.contains(value, ignoreCase = true)) {
            results.add(node)
        }
        
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { findNodesByHeuristic(it, value, results) }
        }
    }

    private fun clickNode(node: AccessibilityNodeInfo): Boolean {
        var tempNode: AccessibilityNodeInfo? = node
        while (tempNode != null) {
            if (tempNode.isClickable) {
                val ok = tempNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                if (ok) return true
            }
            tempNode = tempNode.parent
        }

        // Coordinate click fallback
        val rect = Rect()
        node.getBoundsInScreen(rect)
        val x = rect.centerX()
        val y = rect.centerY()
        Log.d(TAG, "clickNode: Falling back to coordinate tap at ($x, $y) because ACTION_CLICK returned false or wasn't supported.")
        return clickCoordinates(x.toFloat(), y.toFloat())
    }

    private fun clickCoordinates(x: Float, y: Float): Boolean {
        Log.d(TAG, "clickCoordinates: Dispatching click gesture at ($x, $y)")
        val path = Path()
        path.moveTo(x, y)
        val gestureBuilder = GestureDescription.Builder()
        gestureBuilder.addStroke(GestureDescription.StrokeDescription(path, 0, 100))
        
        val latch = java.util.concurrent.CountDownLatch(1)
        var gestureSuccess = false
        
        dispatchGesture(gestureBuilder.build(), object : GestureResultCallback() {
            override fun onCompleted(gestureDescription: GestureDescription?) {
                gestureSuccess = true
                latch.countDown()
            }
            override fun onCancelled(gestureDescription: GestureDescription?) {
                gestureSuccess = false
                latch.countDown()
            }
        }, null)

        try {
            latch.await(2, java.util.concurrent.TimeUnit.SECONDS)
        } catch (e: Exception) {
            e.printStackTrace()
        }
        
        Log.d(TAG, "clickCoordinates: Gesture result = $gestureSuccess")
        Thread.sleep(300) // post-gesture settlement sleep on background thread
        return gestureSuccess
    }

    private fun deepSearchNode(node: AccessibilityNodeInfo?, targetValue: String, results: MutableList<AccessibilityNodeInfo>) {
        if (node == null) return
        val text = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""
        val viewId = node.viewIdResourceName?.toString() ?: ""
        
        if (text.contains(targetValue, ignoreCase = true) || 
            desc.contains(targetValue, ignoreCase = true) || 
            viewId.contains(targetValue, ignoreCase = true)) {
            results.add(node)
        }
        
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                deepSearchNode(child, targetValue, results)
            }
        }
    }
}
