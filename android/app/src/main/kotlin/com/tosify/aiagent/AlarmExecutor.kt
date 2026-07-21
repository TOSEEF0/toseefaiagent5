package com.tosify.aiagent

import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import android.util.Log
import java.util.Calendar

class AlarmExecutor(private val context: Context) {
    private val TAG = "AlarmExecutor"

    /**
     * Sets an alarm for the specified hour, minute, and optional message.
     * Can parse string representations of time if required.
     */
    fun setAlarm(timeStr: String, message: String = "Tosify Alarms", callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Setting alarm for time: \"$timeStr\" with message: \"$message\"")
            
            val (hour, minute) = parseTime(timeStr)
            if (hour == -1 || minute == -1) {
                callback(false, "Could not parse alarm time. Supported formats: '07:30', '7:30 AM', '18:45', '8 PM'. Received: '$timeStr'")
                return
            }

            Log.i(TAG, "Resolved Alarm Time -> Hour: $hour, Minute: $minute")
            val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                putExtra(AlarmClock.EXTRA_HOUR, hour)
                putExtra(AlarmClock.EXTRA_MINUTES, minute)
                putExtra(AlarmClock.EXTRA_MESSAGE, message)
                putExtra(AlarmClock.EXTRA_SKIP_UI, true)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                callback(true, null)
            } else {
                val err = "No Clock application found on this device that supports the Alarm intent."
                Log.e(TAG, err)
                callback(false, err)
            }
        } catch (e: Exception) {
            val err = "Failed to set alarm: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Shows all configured alarms in the system clock application.
     */
    fun listAlarms(callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Opening Alarms list page.")
            val intent = Intent(AlarmClock.ACTION_SHOW_ALARMS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                callback(true, null)
            } else {
                val err = "Unable to show Alarms list on this device."
                Log.e(TAG, err)
                callback(false, err)
            }
        } catch (e: Exception) {
            val err = "Failed to display Alarms list: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Attempts to dismiss/stop an active ringing alarm.
     */
    fun dismissAlarm(callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Dismissing active ringing alarm.")
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                val intent = Intent(AlarmClock.ACTION_DISMISS_ALARM).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                val pm = context.packageManager
                if (intent.resolveActivity(pm) != null) {
                    context.startActivity(intent)
                    callback(true, null)
                    return
                }
            }
            
            // Fallback for older SDKs or devices without action_dismiss support: show alarms interface
            Log.w(TAG, "ACTION_DISMISS_ALARM is unsupported or unresolved. Displaying active Clock App instead.")
            listAlarms(callback)
        } catch (e: Exception) {
            val err = "Failed to dismiss alarm: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Parses time strings like "07:30", "7:30 AM", "8 PM", "18:45" into a Pair of Ints.
     * Returns Pair(-1, -1) on parse failures.
     */
    private fun parseTime(input: String): Pair<Int, Int> {
        val clean = input.uppercase().replace(" ", "").trim()
        
        // Match standard formats like "18:45" or "07:30"
        val militaryMatch = Regex("^([0-9]{1,2}):([0-9]{2})$").find(clean)
        if (militaryMatch != null) {
            val h = militaryMatch.groupValues[1].toInt()
            val m = militaryMatch.groupValues[2].toInt()
            if (h in 0..23 && m in 0..59) {
                return Pair(h, m)
            }
        }

        // Match am/pm format like "7:30AM" or "11:45PM"
        val amPmMatch = Regex("^([0-9]{1,2}):([0-9]{2})(AM|PM)$").find(clean)
        if (amPmMatch != null) {
            var h = amPmMatch.groupValues[1].toInt()
            val m = amPmMatch.groupValues[2].toInt()
            val meridiem = amPmMatch.groupValues[3]
            
            if (h in 1..12 && m in 0..59) {
                if (meridiem == "PM" && h < 12) h += 12
                if (meridiem == "AM" && h == 12) h = 0
                return Pair(h, m)
            }
        }

        // Match hourly am/pm formats like "8PM" or "12AM"
        val simpleAmPmMatch = Regex("^([0-9]{1,2})(AM|PM)$").find(clean)
        if (simpleAmPmMatch != null) {
            var h = simpleAmPmMatch.groupValues[1].toInt()
            val meridiem = simpleAmPmMatch.groupValues[2]
            if (h in 1..12) {
                if (meridiem == "PM" && h < 12) h += 12
                if (meridiem == "AM" && h == 12) h = 0
                return Pair(h, 0)
            }
        }

        return Pair(-1, -1)
    }
}
