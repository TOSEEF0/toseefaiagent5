package com.tosify.aiagent

import android.app.NotificationManager
import android.bluetooth.BluetoothAdapter
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.util.Log

class SystemExecutor(private val context: Context) {
    private val TAG = "SystemExecutor"
    private var isTorchOn: Boolean = false

    init {
        try {
            val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                cameraManager.registerTorchCallback(object : CameraManager.TorchCallback() {
                    override fun onTorchModeChanged(cameraId: String, enabled: Boolean) {
                        super.onTorchModeChanged(cameraId, enabled)
                        isTorchOn = enabled
                    }
                }, null)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not register torch callback", e)
        }
    }

    /**
     * Controls the device Flashlight (Torch).
     */
    fun toggleFlashlight(enabled: Boolean, callback: (Boolean, String?) -> Unit) {
        try {
            if (isTorchOn == enabled) {
                Log.i(TAG, "Flashlight is already in state: $enabled. Skipping action.")
                callback(true, "Already in requested state: $enabled")
                return
            }
            Log.d(TAG, "Toggling Flashlight: $enabled")
            val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val cameraId = cameraManager.cameraIdList.firstOrNull()
            
            if (cameraId != null) {
                cameraManager.setTorchMode(cameraId, enabled)
                Log.i(TAG, "Flashlight set to: $enabled")
                callback(true, null)
            } else {
                val err = "No camera flash hardware discovered on this device."
                Log.e(TAG, err)
                callback(false, err)
            }
        } catch (e: Exception) {
            val err = "Failed to toggle flashlight: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Controls Wi-Fi connection.
     * Toggles programmatically on older versions or launches Settings on Android 10+.
     */
    fun toggleWifi(enabled: Boolean, callback: (Boolean, String?) -> Unit) {
        try {
            val wifiManager = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val isCurrentlyEnabled = wifiManager.isWifiEnabled
            if (isCurrentlyEnabled == enabled) {
                Log.i(TAG, "Wi-Fi is already in state: $enabled. Skipping action.")
                callback(true, "Already in requested state: $enabled")
                return
            }
            Log.d(TAG, "Toggling Wi-Fi to: $enabled")
            
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                // Direct toggling is restricted on Q+, open settings panel instead
                Log.i(TAG, "Android 10+ detected. Direct Wi-Fi toggling restricted. Opening Wi-Fi Settings panel.")
                val intent = Intent(Settings.ACTION_WIFI_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                callback(true, "Opening Wi-Fi Settings Panel (Direct toggle restricted on Android 10+).")
            } else {
                @Suppress("DEPRECATION")
                val success = wifiManager.setWifiEnabled(enabled)
                if (success) {
                    Log.i(TAG, "Wi-Fi toggled successfully to: $enabled")
                    callback(true, null)
                } else {
                    callback(false, "System returned failure trying to toggle Wi-Fi.")
                }
            }
        } catch (e: Exception) {
            val err = "Failed to toggle Wi-Fi: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Controls Bluetooth status.
     * Toggles programmatically or launches Settings if restrictions apply.
     */
    fun toggleBluetooth(enabled: Boolean, callback: (Boolean, String?) -> Unit) {
        try {
            val bluetoothAdapter = BluetoothAdapter.getDefaultAdapter()
            if (bluetoothAdapter == null) {
                callback(false, "Bluetooth is not supported on this device.")
                return
            }

            val isCurrentlyEnabled = bluetoothAdapter.isEnabled
            if (isCurrentlyEnabled == enabled) {
                Log.i(TAG, "Bluetooth is already in state: $enabled. Skipping action.")
                callback(true, "Already in requested state: $enabled")
                return
            }
            Log.d(TAG, "Toggling Bluetooth to: $enabled")

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // Android 13+ restricts direct Bluetooth toggling from background apps
                Log.i(TAG, "Android 13+ detected. Launching Bluetooth Settings.")
                val intent = Intent(Settings.ACTION_BLUETOOTH_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                callback(true, "Opening Bluetooth Settings (Direct toggle restricted on Android 13+).")
            } else {
                val success = if (enabled) {
                    @Suppress("DEPRECATION")
                    bluetoothAdapter.enable()
                } else {
                    @Suppress("DEPRECATION")
                    bluetoothAdapter.disable()
                }
                
                if (success) {
                    Log.i(TAG, "Bluetooth state updated to: $enabled")
                    callback(true, null)
                } else {
                    // Try setting-intent fallback if programmatic fails
                    val intent = Intent(Settings.ACTION_BLUETOOTH_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(intent)
                    callback(true, "Opening Bluetooth Settings.")
                }
            }
        } catch (e: Exception) {
            val err = "Failed to toggle Bluetooth: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Controls ringer volume modes: SILENT, VIBRATE, or NORMAL.
     */
    fun setRingerMode(mode: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Setting ringer mode to: \"$mode\"")
            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            val targetMode = when (mode.lowercase().trim()) {
                "silent", "mute" -> AudioManager.RINGER_MODE_SILENT
                "vibrate", "vib" -> AudioManager.RINGER_MODE_VIBRATE
                "normal", "ring", "loud" -> AudioManager.RINGER_MODE_NORMAL
                else -> -1
            }

            if (targetMode == -1) {
                callback(false, "Unknown ringer mode: '$mode'. Supported: SILENT, VIBRATE, NORMAL.")
                return
            }

            val currentMode = audioManager.ringerMode
            if (currentMode == targetMode) {
                Log.i(TAG, "Ringer mode is already set to: \"$mode\". Skipping action.")
                callback(true, "Already in requested mode: $mode")
                return
            }

            // Check if Notification Policy (DND) access is required and granted (Android M+)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !notificationManager.isNotificationPolicyAccessGranted) {
                Log.w(TAG, "DND Policy Access is not granted. Launching Policy settings screen.")
                val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                callback(true, "Please grant Do Not Disturb Access permission to let the agent change ringer mode.")
                return
            }

            audioManager.ringerMode = targetMode
            Log.i(TAG, "Ringer mode set successfully.")
            callback(true, null)
        } catch (e: Exception) {
            val err = "Failed to set ringer mode: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Toggles Do Not Disturb (DND) Filter.
     */
    fun toggleDND(enabled: Boolean, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Toggling Do Not Disturb: $enabled")
            val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val currentFilter = notificationManager.currentInterruptionFilter
                val isCurrentlyEnabled = currentFilter == NotificationManager.INTERRUPTION_FILTER_NONE || currentFilter == NotificationManager.INTERRUPTION_FILTER_PRIORITY
                if (isCurrentlyEnabled == enabled) {
                    Log.i(TAG, "DND is already in state: $enabled. Skipping action.")
                    callback(true, "Already in requested state: $enabled")
                    return
                }

                if (!notificationManager.isNotificationPolicyAccessGranted) {
                    val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(intent)
                    callback(true, "DND access required. Please enable permissions on settings panel.")
                    return
                }

                if (enabled) {
                    notificationManager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
                } else {
                    notificationManager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
                }
                Log.i(TAG, "DND interruption filter set successfully.")
                callback(true, null)
            } else {
                // Fallback using Silent mode
                setRingerMode(if (enabled) "silent" else "normal", callback)
            }
        } catch (e: Exception) {
            val err = "Failed to toggle DND: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }
}
