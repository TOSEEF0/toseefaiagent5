package com.tosify.aiagent

import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.util.Log

class SettingsExecutor(private val context: Context) {
    private val TAG = "SettingsExecutor"

    /**
     * Opens Android settings and navigates to the requested sub-page if specified.
     */
    fun openSettingsPage(targetPage: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Requested Settings Page: \"$targetPage\"")
            val normalizedTarget = targetPage.lowercase().trim()

            val intentAction = when {
                normalizedTarget.contains("wifi") || normalizedTarget.contains("wi-fi") || normalizedTarget.contains("internet") -> {
                    Settings.ACTION_WIFI_SETTINGS
                }
                normalizedTarget.contains("bluetooth") || normalizedTarget.contains("bt") -> {
                    Settings.ACTION_BLUETOOTH_SETTINGS
                }
                normalizedTarget.contains("display") || normalizedTarget.contains("brightness") || normalizedTarget.contains("screen") -> {
                    Settings.ACTION_DISPLAY_SETTINGS
                }
                normalizedTarget.contains("sound") || normalizedTarget.contains("volume") || normalizedTarget.contains("ringer") -> {
                    Settings.ACTION_SOUND_SETTINGS
                }
                normalizedTarget.contains("accessibility") || normalizedTarget.contains("tosify") -> {
                    Settings.ACTION_ACCESSIBILITY_SETTINGS
                }
                normalizedTarget.contains("location") || normalizedTarget.contains("gps") -> {
                    Settings.ACTION_LOCATION_SOURCE_SETTINGS
                }
                normalizedTarget.contains("app") || normalizedTarget.contains("manage") || normalizedTarget.contains("package") -> {
                    Settings.ACTION_APPLICATION_SETTINGS
                }
                normalizedTarget.contains("battery") || normalizedTarget.contains("power") -> {
                    // Battery Saver or usage settings
                    Settings.ACTION_BATTERY_SAVER_SETTINGS
                }
                normalizedTarget.contains("dnd") || normalizedTarget.contains("do not disturb") || normalizedTarget.contains("notification") -> {
                    Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS
                }
                normalizedTarget.contains("date") || normalizedTarget.contains("time") || normalizedTarget.contains("clock") -> {
                    Settings.ACTION_DATE_SETTINGS
                }
                else -> {
                    Settings.ACTION_SETTINGS
                }
            }

            Log.d(TAG, "Resolved settings intent action: $intentAction")
            val intent = Intent(intentAction).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                callback(true, null)
            } else {
                // If specific settings action cannot be resolved, fallback to main settings
                Log.w(TAG, "Settings action '$intentAction' not supported on this SDK. Falling back to primary Settings.")
                val fallbackIntent = Intent(Settings.ACTION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (fallbackIntent.resolveActivity(pm) != null) {
                    context.startActivity(fallbackIntent)
                    callback(true, "Navigated to main settings (requested target settings page not fully supported on this device).")
                } else {
                    val err = "Unable to resolve any Settings page on this device."
                    Log.e(TAG, err)
                    callback(false, err)
                }
            }
        } catch (e: Exception) {
            val err = "Failed to launch Settings page: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }
}
