package com.tosify.aiagent

import android.content.Context
import android.content.pm.PackageManager
import android.provider.ContactsContract
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@Suppress("unused", "UNUSED_PARAMETER", "UNUSED_VARIABLE")
class AndroidBridge(
    private val context: Context,
    private val secureStorage: SecureStorage,
    private val permissionManager: PermissionManager
) {

    private var tts: TextToSpeech? = null

    init {
        // Initialize Android Text-To-Speech for native hands-free voice feedback
        tts = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale.US
            }
        }
    }

    @JavascriptInterface
    fun getCustomKeys(): String {
        return secureStorage.getCustomKeys()
    }

    @JavascriptInterface
    fun saveCustomKeys(keysJson: String) {
        secureStorage.saveCustomKeys(keysJson)
    }

    @JavascriptInterface
    fun getApiKeySource(): String {
        return secureStorage.getApiKeySource()
    }

    @JavascriptInterface
    fun saveApiKeySource(source: String) {
        secureStorage.saveApiKeySource(source)
    }

    @JavascriptInterface
    fun getServerUrl(): String {
        return secureStorage.getServerUrl()
    }

    @JavascriptInterface
    fun saveServerUrl(url: String) {
        secureStorage.saveServerUrl(url)
        (context as? MainActivity)?.let { activity ->
            activity.runOnUiThread {
                activity.loadUrl(url)
            }
        }
    }

    @JavascriptInterface
    fun saveAiConfig(provider: String, endpoint: String, model: String) {
        secureStorage.saveAiConfig(provider, endpoint, model)
    }

    @JavascriptInterface
    fun getAiProvider(): String {
        return secureStorage.getAiProvider()
    }

    @JavascriptInterface
    fun isAccessibilityActive(): Boolean {
        return permissionManager.checkPermission("accessibility")
    }

    @JavascriptInterface
    fun isAccessibilityEnabled(): Boolean {
        return permissionManager.isAccessibilityServiceEnabled()
    }

    @JavascriptInterface
    fun isServiceConnected(): Boolean {
        return permissionManager.isAccessibilityServiceConnected()
    }

    @JavascriptInterface
    fun checkPermission(permissionName: String): Boolean {
        return permissionManager.checkPermission(permissionName)
    }

    @JavascriptInterface
    fun isAppInstalled(packageName: String): Boolean {
        return try {
            val pm = context.packageManager
            pm.getPackageInfo(packageName, PackageManager.GET_ACTIVITIES)
            true
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
    }

    @JavascriptInterface
    fun getContacts(): String {
        val contactList = ArrayList<String>()
        if (!permissionManager.checkPermission("contacts")) {
            return "[]"
        }
        try {
            val contentResolver = context.contentResolver
            val cursor = contentResolver.query(
                ContactsContract.Contacts.CONTENT_URI,
                null, null, null, null
            )
            if (cursor != null) {
                val nameIndex = cursor.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME)
                if (nameIndex >= 0) {
                    while (cursor.moveToNext()) {
                        val name = cursor.getString(nameIndex)
                        if (!name.isNullOrEmpty()) {
                            contactList.add(name)
                        }
                    }
                }
                cursor.close()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
        
        val jsonArray = JsonArray()
        for (name in contactList.distinct()) {
            jsonArray.add(name)
        }
        return jsonArray.toString()
    }

    @JavascriptInterface
    fun speak(text: String) {
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "tosify_utterance")
    }

    @JavascriptInterface
    fun getReminders(): String {
        return try {
            ReminderExecutor(context).listReminders()
        } catch (e: Exception) {
            "[]"
        }
    }

    /**
     * Executes a single step of the automation plan by bridging to the active
     * Accessibility Service. Uses a CountDownLatch to gracefully await the step response
     * on the WebKit background bridge thread without freezing the UI.
     */
    @JavascriptInterface
    fun executeStep(stepJson: String): String {
        val service = TosifyAccessibilityService.instance
        if (service == null) {
            val errorResponse = JsonObject().apply {
                addProperty("success", false)
                addProperty("error", "Accessibility Service is not running. Please enable 'Tosify AI Agent' in Accessibility Settings.")
            }
            return errorResponse.toString()
        }

        val latch = CountDownLatch(1)
        var success = false
        var errorMsg: String? = null

        // Dispatch the execution step to the Accessibility Service thread
        service.executeStep(stepJson) { ok, err ->
            success = ok
            errorMsg = err
            latch.countDown()
        }

        try {
            // Wait up to 15 seconds for Accessibility gestures to complete and verify
            val completed = latch.await(15, TimeUnit.SECONDS)
            if (!completed) {
                errorMsg = "Touch automation timed out resolving UI target node."
            }
        } catch (e: InterruptedException) {
            errorMsg = "Bridge execution thread was interrupted."
        }

        val resultResponse = JsonObject().apply {
            addProperty("success", success)
            if (!success) {
                addProperty("error", errorMsg ?: "Unknown on-device UI transition error.")
            }
        }
        return resultResponse.toString()
    }

    @JavascriptInterface
    fun openAccessibilitySettings() {
        android.util.Log.d("TosifyBridge", "openAccessibilitySettings invoked from JS")
        permissionManager.openAccessibilitySettings()
    }

    @JavascriptInterface
    fun openOverlaySettings() {
        android.util.Log.d("TosifyBridge", "openOverlaySettings invoked from JS")
        permissionManager.openOverlaySettings()
    }

    @JavascriptInterface
    fun getDeviceProfile(): String {
        val profile = AdaptiveExecutorEngine.getInstance(context).getDeviceProfile()
        return com.google.gson.Gson().toJson(profile)
    }

    @JavascriptInterface
    fun getExecutorStats(executorName: String): String {
        val stats = AdaptiveExecutorEngine.getInstance(context).getExecutorStats(executorName)
        return com.google.gson.Gson().toJson(stats)
    }

    @JavascriptInterface
    fun getLearnedStrategies(executorName: String): String {
        return AdaptiveExecutorEngine.getInstance(context).getLearnedStrategiesJson(executorName)
    }

    @JavascriptInterface
    fun getAllStrategies(): String {
        return AdaptiveExecutorEngine.getInstance(context).getAllStrategiesJson()
    }

    @JavascriptInterface
    fun resetExecutorCache(executorName: String) {
        AdaptiveExecutorEngine.getInstance(context).resetExecutorCache(executorName)
    }

    @JavascriptInterface
    fun recordStepExecutionResult(success: Boolean, durationMs: Long, retries: Int, ocrUsed: Boolean) {
        AdaptiveExecutorEngine.getInstance(context).recordStepExecutionResult(success, durationMs, retries, ocrUsed)
    }
}
