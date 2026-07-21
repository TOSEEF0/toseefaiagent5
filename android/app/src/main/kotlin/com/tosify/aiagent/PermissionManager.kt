package com.tosify.aiagent

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import androidx.core.content.ContextCompat

class PermissionManager(private val context: Context) {

    fun checkPermission(permissionName: String): Boolean {
        return when (permissionName.lowercase()) {
            "microphone" -> hasSystemPermission(Manifest.permission.RECORD_AUDIO)
            "contacts" -> hasSystemPermission(Manifest.permission.READ_CONTACTS)
            "phone" -> hasSystemPermission(Manifest.permission.CALL_PHONE)
            "notifications" -> {
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
                    hasSystemPermission(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    true
                }
            }
            "overlay" -> Settings.canDrawOverlays(context)
            "accessibility" -> isAccessibilityServiceConnected()
            else -> false
        }
    }

    private fun hasSystemPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
    }

    fun isAccessibilityServiceConnected(): Boolean {
        val connected = TosifyAccessibilityService.instance != null
        android.util.Log.d("TosifyAccessibility", "isAccessibilityServiceConnected: $connected")
        return connected
    }

    fun isAccessibilityServiceEnabled(): Boolean {
        // 1. Query settings database directly: check ENABLED_ACCESSIBILITY_SERVICES secure settings
        try {
            val expectedService = "${context.packageName}/${TosifyAccessibilityService::class.java.name}"
            val enabledServices = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            )
            if (enabledServices != null) {
                val services = enabledServices.split(":")
                for (service in services) {
                    if (service.equals(expectedService, ignoreCase = true) || service.contains(context.packageName)) {
                        android.util.Log.d("TosifyAccessibility", "isAccessibilityServiceEnabled: true (Found in Secure Settings)")
                        return true
                    }
                }
            }
        } catch (e: Exception) {
            android.util.Log.w("TosifyAccessibility", "Failed to query Secure Settings database: " + e.message)
        }

        // 2. Check globally enabled status and package matching
        try {
            val accessibilityEnabled = Settings.Secure.getInt(
                context.contentResolver,
                Settings.Secure.ACCESSIBILITY_ENABLED, 0
            )
            if (accessibilityEnabled == 1) {
                val enabledServices = Settings.Secure.getString(
                    context.contentResolver,
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
                )
                if (enabledServices != null && enabledServices.contains(context.packageName)) {
                    android.util.Log.d("TosifyAccessibility", "isAccessibilityServiceEnabled: true (Global active and matches package)")
                    return true
                }
            }
        } catch (e: Exception) {
            // Ignore
        }

        // 3. Classic AccessibilityManager API with feedback mask broad sweep
        try {
            val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
            val enabledServices = am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            for (service in enabledServices) {
                if (service.resolveInfo.serviceInfo.packageName == context.packageName) {
                    android.util.Log.d("TosifyAccessibility", "isAccessibilityServiceEnabled: true (Found in FEEDBACK_ALL_MASK list)")
                    return true
                }
            }
        } catch (e: Exception) {
            // Ignore
        }

        // 4. Fallback check: If the Kotlin instance is active, it must be enabled
        if (TosifyAccessibilityService.instance != null) {
            android.util.Log.d("TosifyAccessibility", "isAccessibilityServiceEnabled: true (Kotlin service active instance fallback)")
            return true
        }

        android.util.Log.d("TosifyAccessibility", "isAccessibilityServiceEnabled: false (Not enabled in any system source)")
        return false
    }

    fun openAccessibilitySettings() {
        val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        context.startActivity(intent)
    }

    fun openOverlaySettings() {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${context.packageName}")
        ).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        context.startActivity(intent)
    }
}
