package com.tosify.aiagent

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.util.Log
import androidx.core.content.ContextCompat

class PhoneExecutor(private val context: Context) {
    private val TAG = "PhoneExecutor"

    /**
     * Places a direct call or opens the dial pad with the number.
     * Uses CALL intent if permission is granted, otherwise falls back to DIAL intent.
     */
    fun makeCall(phoneNumber: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Initiating call to number: \"$phoneNumber\"")
            val sanitizedNumber = phoneNumber.replace(Regex("[^0-9+#*]"), "")
            if (sanitizedNumber.isEmpty()) {
                callback(false, "Phone number is empty or contains no valid dialable digits.")
                return
            }

            val callUri = Uri.parse("tel:$sanitizedNumber")
            
            // Check for direct call permission
            val callPermission = ContextCompat.checkSelfPermission(context, Manifest.permission.CALL_PHONE)
            if (callPermission == PackageManager.PERMISSION_GRANTED) {
                Log.d(TAG, "CALL_PHONE permission granted. Placing direct call.")
                val callIntent = Intent(Intent.ACTION_CALL, callUri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(callIntent)
                callback(true, null)
            } else {
                Log.w(TAG, "CALL_PHONE permission NOT granted. Falling back to dial pad pre-fill.")
                val dialIntent = Intent(Intent.ACTION_DIAL, callUri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(dialIntent)
                callback(true, "Call started via Dial Pad (requires manual confirmation since direct CALL permission is off).")
            }
        } catch (e: Exception) {
            val err = "Failed to initiate call: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Opens the dial pad with a blank input or pre-filled digits.
     */
    fun openDialPad(phoneNumber: String = "", callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Opening Dial Pad. Pre-fill: \"$phoneNumber\"")
            val dialUri = if (phoneNumber.isNotEmpty()) {
                Uri.parse("tel:${phoneNumber.replace(Regex("[^0-9+#*]"), "")}")
            } else {
                Uri.parse("tel:")
            }

            val dialIntent = Intent(Intent.ACTION_DIAL, dialUri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            
            val pm = context.packageManager
            if (dialIntent.resolveActivity(pm) != null) {
                context.startActivity(dialIntent)
                callback(true, null)
            } else {
                val err = "No dialer application found on this device."
                Log.e(TAG, err)
                callback(false, err)
            }
        } catch (e: Exception) {
            val err = "Failed to open Dial Pad: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Opens the standard contacts list or phone log.
     */
    fun openPhoneApp(callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Opening native Contacts / Phone dialer app.")
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("content://contacts/people")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            
            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                callback(true, null)
            } else {
                // Try dialing uri as fallback to open Dialer
                openDialPad("", callback)
            }
        } catch (e: Exception) {
            val err = "Failed to open Phone app: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }
}
