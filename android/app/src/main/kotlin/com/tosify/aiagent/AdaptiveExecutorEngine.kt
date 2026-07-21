package com.tosify.aiagent

import android.content.Context
import android.graphics.Rect
import android.os.Build
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.google.gson.Gson
import java.util.Locale
import java.util.concurrent.Executors

class AdaptiveExecutorEngine private constructor(private val context: Context) {

    private val TAG = "AdaptiveExecutorEngine"
    private val gson = Gson()
    private val bgExecutor = Executors.newSingleThreadExecutor()

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "tosify_adaptive_engine_prefs",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    companion object {
        @Volatile
        private var INSTANCE: AdaptiveExecutorEngine? = null

        fun getInstance(context: Context): AdaptiveExecutorEngine {
            return INSTANCE ?: synchronized(this) {
                val instance = AdaptiveExecutorEngine(context.applicationContext)
                INSTANCE = instance
                instance
            }
        }
    }

    // Data Structures
    data class StrategyData(
        var confidence: Int,
        var successCount: Int = 0,
        var failureCount: Int = 0,
        var lastUsed: Long = 0L
    )

    data class SelectorMemory(
        val key: String,
        val executor: String,
        val action: String,
        val targetValue: String,
        val strategies: MutableMap<String, StrategyData> = mutableMapOf(),
        var learnedResourceId: String? = null,
        var learnedContentDesc: String? = null,
        var learnedPath: String? = null,
        var learnedCoords: String? = null,
        var lastSuccessfulLayoutHash: Int? = null
    )

    data class ExecutorStats(
        val executor: String,
        var totalExecutions: Int = 0,
        var successCount: Int = 0,
        var failureCount: Int = 0,
        var averageExecutionTimeMs: Float = 0f,
        var averageRetryCount: Float = 0f,
        var averageOcrUsage: Float = 0f,
        var averageScrollingDistance: Float = 0f,
        var averageConfidence: Float = 0f,
        var mostSuccessfulStrategy: String? = null,
        var lastSuccessfulExecution: Long = 0L,
        val recoveryStatistics: MutableMap<String, Int> = mutableMapOf()
    )

    // Helper to get or create selector memory
    @Synchronized
    fun getSelectorMemory(executor: String, action: String, targetValue: String): SelectorMemory {
        val key = "$executor:$action:$targetValue"
        val json = prefs.getString("sel_$key", null)
        if (json != null) {
            try {
                return gson.fromJson(json, SelectorMemory::class.java)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to parse selector memory for $key", e)
            }
        }
        
        // Create default memory with baseline strategies and confidence scores
        val memory = SelectorMemory(key, executor, action, targetValue)
        memory.strategies["PREV_SUCCESSFUL"] = StrategyData(0, 0, 0, 0L) // only active once learned
        memory.strategies["CACHED_ALT"] = StrategyData(0, 0, 0, 0L)      // only active once learned
        memory.strategies["RESOURCE_ID"] = StrategyData(80, 0, 0, 0L)
        memory.strategies["CONTENT_DESC"] = StrategyData(75, 0, 0, 0L)
        memory.strategies["VISIBLE_TEXT"] = StrategyData(70, 0, 0, 0L)
        memory.strategies["HIERARCHY_TRAVERSAL"] = StrategyData(60, 0, 0, 0L)
        memory.strategies["OCR"] = StrategyData(50, 0, 0, 0L)
        memory.strategies["ICON_MATCHING"] = StrategyData(40, 0, 0, 0L)
        return memory
    }

    @Synchronized
    private fun saveSelectorMemory(memory: SelectorMemory) {
        bgExecutor.execute {
            try {
                val json = gson.toJson(memory)
                prefs.edit().putString("sel_${memory.key}", json).apply()
            } catch (e: Exception) {
                Log.e(TAG, "Failed to save selector memory for ${memory.key}", e)
            }
        }
    }

    @Synchronized
    fun getExecutorStats(executor: String): ExecutorStats {
        val json = prefs.getString("stats_$executor", null)
        if (json != null) {
            try {
                return gson.fromJson(json, ExecutorStats::class.java)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to parse stats for $executor", e)
            }
        }
        return ExecutorStats(executor)
    }

    @Synchronized
    private fun saveExecutorStats(stats: ExecutorStats) {
        bgExecutor.execute {
            try {
                val json = gson.toJson(stats)
                prefs.edit().putString("stats_${stats.executor}", json).apply()
            } catch (e: Exception) {
                Log.e(TAG, "Failed to save stats for ${stats.executor}", e)
            }
        }
    }

    // Next Execution Strategy fallback retriever
    fun getOrderedStrategies(executor: String, action: String, targetType: String, targetValue: String): List<String> {
        val memory = getSelectorMemory(executor, action, targetValue)
        
        // Sort strategies by confidence score descending
        // Filter out those with confidence < 15% (discarded permanently failing)
        // Also ensure PREV_SUCCESSFUL / CACHED_ALT are only tried if they actually have learned data
        val ordered = memory.strategies.entries
            .filter { entry -> 
                val name = entry.key
                val data = entry.value
                if (data.confidence < 15) return@filter false
                if (name == "PREV_SUCCESSFUL" && memory.learnedResourceId == null && memory.learnedContentDesc == null) return@filter false
                if (name == "CACHED_ALT" && memory.learnedResourceId == null && memory.learnedContentDesc == null) return@filter false
                true
            }
            .sortedByDescending { it.value.confidence }
            .map { it.key }

        Log.d(TAG, "Ordered strategies for $executor:$action:$targetValue -> $ordered")
        return ordered.ifEmpty { 
            // Fallback in case everything is discarded, try RESOURCE_ID, CONTENT_DESC, VISIBLE_TEXT, HIERARCHY_TRAVERSAL, OCR, ICON_MATCHING
            listOf("RESOURCE_ID", "CONTENT_DESC", "VISIBLE_TEXT", "HIERARCHY_TRAVERSAL", "OCR", "ICON_MATCHING") 
        }
    }

    // Learning phase success callback
    fun recordSuccess(
        executor: String,
        action: String,
        targetType: String,
        targetValue: String,
        strategy: String,
        durationMs: Long,
        node: AccessibilityNodeInfo?,
        ocrUsed: Boolean = false,
        iconUsed: Boolean = false,
        retries: Int = 0,
        layoutHash: Int = 0,
        settleTimeMs: Long = 0L
    ) {
        bgExecutor.execute {
            try {
                Log.i(TAG, "[Learn] Successful execution. Executor: $executor, Action: $action, Target: $targetValue, Strategy: $strategy, Duration: ${durationMs}ms")
                
                val memory = getSelectorMemory(executor, action, targetValue)
                val now = System.currentTimeMillis()

                // Update successful strategy confidence
                val strategyData = memory.strategies[strategy] ?: StrategyData(50, 0, 0, 0L)
                strategyData.confidence = (strategyData.confidence + 5).coerceAtMost(100)
                strategyData.successCount++
                strategyData.lastUsed = now
                memory.strategies[strategy] = strategyData

                // Set previous successful strategy confidence high
                if (strategy != "PREV_SUCCESSFUL") {
                    val prevSuccessData = memory.strategies["PREV_SUCCESSFUL"] ?: StrategyData(0, 0, 0, 0L)
                    prevSuccessData.confidence = 98
                    prevSuccessData.successCount++
                    prevSuccessData.lastUsed = now
                    memory.strategies["PREV_SUCCESSFUL"] = prevSuccessData
                }

                // If node details are available, learn and cache them
                if (node != null) {
                    val rect = Rect()
                    node.getBoundsInScreen(rect)
                    memory.learnedResourceId = node.viewIdResourceName?.toString()
                    memory.learnedContentDesc = node.contentDescription?.toString()
                    memory.learnedPath = getNodePath(node)
                    if (rect.centerX() > 0 && rect.centerY() > 0) {
                        memory.learnedCoords = "${rect.centerX()},${rect.centerY()}"
                    }
                    memory.lastSuccessfulLayoutHash = layoutHash

                    // Set cached alternative selector as a backup strategy with high confidence
                    val altData = memory.strategies["CACHED_ALT"] ?: StrategyData(0, 0, 0, 0L)
                    altData.confidence = 88
                    altData.successCount++
                    altData.lastUsed = now
                    memory.strategies["CACHED_ALT"] = altData
                }

                saveSelectorMemory(memory)

                // Update Executor general statistics/memory
                val stats = getExecutorStats(executor)
                stats.totalExecutions++
                stats.successCount++
                stats.lastSuccessfulExecution = now

                // Calculate rolling averages
                val count = stats.successCount
                stats.averageExecutionTimeMs = ((stats.averageExecutionTimeMs * (count - 1)) + durationMs) / count
                stats.averageRetryCount = ((stats.averageRetryCount * (count - 1)) + retries) / count
                stats.averageOcrUsage = ((stats.averageOcrUsage * (count - 1)) + (if (ocrUsed) 1f else 0f)) / count
                
                // Track strategy usage
                val recs = stats.recoveryStatistics
                val currentStrategySuccessCount = recs[strategy] ?: 0
                recs[strategy] = currentStrategySuccessCount + 1

                // Determine most successful strategy
                stats.mostSuccessfulStrategy = recs.maxByOrNull { it.value }?.key ?: strategy

                // Update average confidence
                var totalConfidence = 0
                var activeStrategiesCount = 0
                for (strat in memory.strategies.values) {
                    if (strat.confidence > 0) {
                        totalConfidence += strat.confidence
                        activeStrategiesCount++
                    }
                }
                if (activeStrategiesCount > 0) {
                    stats.averageConfidence = totalConfidence.toFloat() / activeStrategiesCount
                }

                saveExecutorStats(stats)

                // Perform automated clean of obsolete/old records if memory is too large
                cleanObsoleteRecords()

            } catch (e: Exception) {
                Log.e(TAG, "Error recording success in learning engine", e)
            }
        }
    }

    // Learning phase failure callback
    fun recordFailure(
        executor: String,
        action: String,
        targetType: String,
        targetValue: String,
        strategy: String
    ) {
        bgExecutor.execute {
            try {
                Log.w(TAG, "[Learn] Failed execution. Executor: $executor, Action: $action, Target: $targetValue, Strategy: $strategy")
                
                val memory = getSelectorMemory(executor, action, targetValue)
                val strategyData = memory.strategies[strategy] ?: StrategyData(50, 0, 0, 0L)
                
                // Decrease confidence
                strategyData.confidence = (strategyData.confidence - 10).coerceAtLeast(0)
                strategyData.failureCount++
                strategyData.lastUsed = System.currentTimeMillis()
                memory.strategies[strategy] = strategyData

                saveSelectorMemory(memory)

                val stats = getExecutorStats(executor)
                stats.totalExecutions++
                stats.failureCount++
                saveExecutorStats(stats)
            } catch (e: Exception) {
                Log.e(TAG, "Error recording failure in learning engine", e)
            }
        }
    }

    fun recordStepExecutionResult(success: Boolean, durationMs: Long, retries: Int, ocrUsed: Boolean) {
        bgExecutor.execute {
            try {
                val stats = getExecutorStats("Global")
                stats.totalExecutions++
                if (success) {
                    stats.successCount++
                    stats.lastSuccessfulExecution = System.currentTimeMillis()
                    val count = stats.successCount
                    stats.averageExecutionTimeMs = ((stats.averageExecutionTimeMs * (count - 1)) + durationMs) / count
                    stats.averageRetryCount = ((stats.averageRetryCount * (count - 1)) + retries) / count
                    stats.averageOcrUsage = ((stats.averageOcrUsage * (count - 1)) + (if (ocrUsed) 1f else 0f)) / count
                } else {
                    stats.failureCount++
                }
                saveExecutorStats(stats)
            } catch (e: Exception) {
                Log.e(TAG, "Error recording step execution result in global stats", e)
            }
        }
    }

    private fun getNodePath(node: AccessibilityNodeInfo): String {
        val path = StringBuilder()
        var current: AccessibilityNodeInfo? = node
        while (current != null) {
            val className = current.className?.toString() ?: "View"
            val index = getChildIndexInParent(current)
            if (path.isNotEmpty()) {
                path.insert(0, "/")
            }
            path.insert(0, "$className[$index]")
            current = current.parent
        }
        return path.toString()
    }

    private fun getChildIndexInParent(node: AccessibilityNodeInfo): Int {
        val parent = node.parent ?: return 0
        for (i in 0 until parent.childCount) {
            val child = parent.getChild(i)
            if (child != null && child == node) {
                return i
            }
        }
        return 0
    }

    // Cache clean-up policy
    private fun cleanObsoleteRecords() {
        val allKeys = prefs.all.keys
        val selectorKeys = allKeys.filter { it.startsWith("sel_") }
        
        // If we have more than 300 selector keys cached, purge the oldest unused ones
        if (selectorKeys.size > 300) {
            Log.i(TAG, "Cleaning up obsolete selector cache records (current count: ${selectorKeys.size})")
            val memories = selectorKeys.mapNotNull { key ->
                val json = prefs.getString(key, null)
                if (json != null) {
                    try {
                        gson.fromJson(json, SelectorMemory::class.java)
                    } catch (e: Exception) {
                        null
                    }
                } else null
            }

            // Sort by lastUsed timestamp of all strategies
            val sorted = memories.sortedBy { mem ->
                mem.strategies.values.maxOfOrNull { it.lastUsed } ?: 0L
            }

            // Remove the oldest 50
            val editor = prefs.edit()
            for (i in 0 until 50.coerceAtMost(sorted.size)) {
                editor.remove("sel_${sorted[i].key}")
                Log.d(TAG, "Purged obsolete cache for: ${sorted[i].key}")
            }
            editor.apply()
        }
    }

    // Developer tool JSON retrievers
    fun getLearnedStrategiesJson(executor: String): String {
        val allKeys = prefs.all.keys
        val selKeys = allKeys.filter { it.startsWith("sel_") }
        val memories = selKeys.mapNotNull { key ->
            val json = prefs.getString(key, null)
            if (json != null) {
                try {
                    val mem = gson.fromJson(json, SelectorMemory::class.java)
                    if (mem.executor.equals(executor, ignoreCase = true)) mem else null
                } catch (e: Exception) {
                    null
                }
            } else null
        }
        return gson.toJson(memories)
    }

    fun getAllStrategiesJson(): String {
        val allKeys = prefs.all.keys
        val selKeys = allKeys.filter { it.startsWith("sel_") }
        val memories = selKeys.mapNotNull { key ->
            val json = prefs.getString(key, null)
            if (json != null) {
                try {
                    gson.fromJson(json, SelectorMemory::class.java)
                } catch (e: Exception) {
                    null
                }
            } else null
        }
        return gson.toJson(memories)
    }

    fun resetExecutorCache(executor: String) {
        val allKeys = prefs.all.keys
        val editor = prefs.edit()
        for (key in allKeys) {
            if (key.startsWith("sel_")) {
                val json = prefs.getString(key, null)
                if (json != null) {
                    try {
                        val mem = gson.fromJson(json, SelectorMemory::class.java)
                        if (mem.executor.equals(executor, ignoreCase = true)) {
                            editor.remove(key)
                        }
                    } catch (e: Exception) {
                        // ignore
                    }
                }
            } else if (key == "stats_$executor") {
                editor.remove(key)
            }
        }
        editor.apply()
    }

    fun getDeviceProfile(): Map<String, Any> {
        val metrics = context.resources.displayMetrics
        val width = metrics.widthPixels
        val height = metrics.heightPixels
        val density = metrics.densityDpi
        
        val isDarkMode = (context.resources.configuration.uiMode and 
                android.content.res.Configuration.UI_MODE_NIGHT_MASK) == 
                android.content.res.Configuration.UI_MODE_NIGHT_YES

        val appVersions = mutableMapOf<String, String>()
        val packagesToTrack = listOf(
            "com.google.android.youtube",
            "com.whatsapp",
            "com.android.chrome",
            "com.android.settings",
            "com.tosify.aiagent"
        )
        val pm = context.packageManager
        for (pkg in packagesToTrack) {
            try {
                val info = pm.getPackageInfo(pkg, 0)
                appVersions[pkg] = info.versionName ?: "unknown"
            } catch (e: Exception) {
                appVersions[pkg] = "not installed"
            }
        }

        var navMode = "3-Button"
        try {
            val resources = context.resources
            val resourceId = resources.getIdentifier("config_navBarInteractionMode", "integer", "android")
            if (resourceId > 0) {
                val mode = resources.getInteger(resourceId)
                if (mode == 2) {
                    navMode = "Gesture"
                } else if (mode == 1) {
                    navMode = "2-Button"
                }
            }
        } catch (e: Exception) {
            // ignore
        }

        // 1. Security Patch
        val securityPatch = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Build.VERSION.SECURITY_PATCH
        } else {
            "unknown"
        }

        // 2. Refresh Rate
        var refreshRate = 60f
        try {
            val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as android.view.WindowManager
            val display = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                context.display
            } else {
                @Suppress("DEPRECATION")
                windowManager.defaultDisplay
            }
            if (display != null) {
                refreshRate = display.refreshRate
            }
        } catch (e: Exception) {
            // ignore
        }

        // 3. RAM
        var ramGb = 4
        try {
            val actManager = context.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
            val memInfo = android.app.ActivityManager.MemoryInfo()
            actManager.getMemoryInfo(memInfo)
            val ramBytes = memInfo.totalMem
            ramGb = Math.round(ramBytes.toDouble() / (1024.0 * 1024.0 * 1024.0)).toInt()
        } catch (e: Exception) {
            // ignore
        }

        // 4. Animation Scale
        var animScale = 1.0f
        try {
            animScale = android.provider.Settings.Global.getFloat(
                context.contentResolver,
                android.provider.Settings.Global.TRANSITION_ANIMATION_SCALE,
                1.0f
            )
        } catch (e: Exception) {
            // ignore
        }

        // 5. Battery Optimization State
        var batteryState = "Optimized"
        try {
            val powerManager = context.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val isIgnoring = powerManager.isIgnoringBatteryOptimizations(context.packageName)
                batteryState = if (isIgnoring) "Unrestricted" else "Optimized"
            }
        } catch (e: Exception) {
            // ignore
        }

        // 6. Permission Policies
        val permissions = mutableMapOf<String, Boolean>()
        try {
            permissions["overlay"] = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                android.provider.Settings.canDrawOverlays(context)
            } else {
                true
            }
            val accessibilityEnabled = try {
                val accessibilityManager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as android.view.accessibility.AccessibilityManager
                accessibilityManager.isEnabled
            } catch (e: Exception) {
                false
            }
            permissions["accessibility"] = accessibilityEnabled
            permissions["notifications"] = androidx.core.app.NotificationManagerCompat.from(context).areNotificationsEnabled()
        } catch (e: Exception) {
            // ignore
        }

        // 7. CPU Class
        val cpuClass = "${Build.HARDWARE} (${Build.SUPPORTED_ABIS.joinToString()})"

        // 8. Accessibility Speed Delay Timing (learned or fallback)
        val accessibilitySpeed = prefs.getLong("learned_accessibility_delay_ms", 120L)

        return mapOf(
            "androidVersion" to Build.VERSION.RELEASE,
            "manufacturer" to Build.MANUFACTURER,
            "model" to Build.MODEL,
            "securityPatch" to securityPatch,
            "displaySize" to "${width}x${height}",
            "density" to "${density}dpi",
            "navigationMode" to navMode,
            "darkMode" to isDarkMode,
            "language" to Locale.getDefault().toString(),
            "accessibilityVersion" to "1.0",
            "refreshRate" to "${refreshRate.toInt()}Hz",
            "cpuClass" to cpuClass,
            "ram" to "${ramGb}GB",
            "accessibilitySpeed" to "${accessibilitySpeed}ms",
            "animationScale" to "${animScale}x",
            "batteryOptimizationState" to batteryState,
            "permissionPolicies" to permissions,
            "installedAppVersions" to appVersions
        )
    }
}
