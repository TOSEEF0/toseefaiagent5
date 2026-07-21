package com.tosify.aiagent

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.provider.CalendarContract
import android.util.Log
import com.google.gson.Gson
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import java.util.Calendar

class ReminderExecutor(private val context: Context) {
    private val TAG = "ReminderExecutor"
    private val prefs: SharedPreferences = context.getSharedPreferences("tosify_reminders_store", Context.MODE_PRIVATE)

    /**
     * Creates a new reminder.
     * Persists it locally so the agent can list/update/delete it, and launches the native Calendar insert.
     */
    fun createReminder(title: String, description: String, timeStr: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Creating reminder: title='$title', desc='$description', time='$timeStr'")
            
            // 1. Persist in local storage
            val id = System.currentTimeMillis().toString()
            val reminderObj = JsonObject().apply {
                addProperty("id", id)
                addProperty("title", title)
                addProperty("description", description)
                addProperty("time", timeStr)
                addProperty("createdTime", System.currentTimeMillis())
            }
            prefs.edit().putString("reminder_$id", reminderObj.toString()).apply()

            // 2. Launch native Calendar Insert Intent for system notification integration
            val intent = Intent(Intent.ACTION_INSERT).apply {
                data = CalendarContract.Events.CONTENT_URI
                putExtra(CalendarContract.Events.TITLE, title)
                putExtra(CalendarContract.Events.DESCRIPTION, description)
                
                // Parse helper or set to current + 1 hour as default begin time
                val beginTime = Calendar.getInstance().apply {
                    add(Calendar.HOUR, 1)
                }
                putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, beginTime.timeInMillis)
                putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, false)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                callback(true, "Reminder created and synced with device Calendar.")
            } else {
                Log.w(TAG, "No Calendar app found. Saved reminder locally in AI Agent.")
                callback(true, "Saved reminder locally (no system Calendar app resolved).")
            }
        } catch (e: Exception) {
            val err = "Failed to create reminder: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Updates an existing reminder by searching for a title match or using an ID.
     */
    fun updateReminder(query: String, newTitle: String, newDescription: String, newTime: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Updating reminder matching query: '$query'")
            val idToUpdate = findReminderIdByQuery(query)
            
            if (idToUpdate != null) {
                val existingStr = prefs.getString("reminder_$idToUpdate", null)
                if (existingStr != null) {
                    val existing = Gson().fromJson(existingStr, JsonObject::class.java)
                    
                    if (newTitle.isNotEmpty()) existing.addProperty("title", newTitle)
                    if (newDescription.isNotEmpty()) existing.addProperty("description", newDescription)
                    if (newTime.isNotEmpty()) existing.addProperty("time", newTime)
                    
                    prefs.edit().putString("reminder_$idToUpdate", existing.toString()).apply()
                    Log.i(TAG, "Reminder updated successfully: $idToUpdate")
                    callback(true, "Reminder '$newTitle' updated successfully.")
                    return
                }
            }
            callback(false, "Could not find a matching active reminder to update for query: '$query'")
        } catch (e: Exception) {
            val err = "Failed to update reminder: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Deletes/cancels a reminder matching a query string.
     */
    fun deleteReminder(query: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Deleting reminder matching: '$query'")
            val idToDelete = findReminderIdByQuery(query)
            
            if (idToDelete != null) {
                prefs.edit().remove("reminder_$idToDelete").apply()
                Log.i(TAG, "Deleted reminder id: $idToDelete")
                callback(true, "Reminder deleted successfully.")
            } else {
                callback(false, "No matching reminder found to delete for: '$query'")
            }
        } catch (e: Exception) {
            val err = "Failed to delete reminder: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Lists all current reminders stored in the agent's cache.
     */
    fun listReminders(): String {
        val array = JsonArray()
        try {
            val allKeys = prefs.all
            for ((key, value) in allKeys) {
                if (key.startsWith("reminder_") && value is String) {
                    try {
                        val obj = Gson().fromJson(value, JsonObject::class.java)
                        array.add(obj)
                    } catch (ignored: Exception) {}
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error listing reminders: ${e.message}")
        }
        return array.toString()
    }

    private fun findReminderIdByQuery(query: String): String? {
        val q = query.lowercase().trim()
        val allKeys = prefs.all
        for ((key, value) in allKeys) {
            if (key.startsWith("reminder_") && value is String) {
                try {
                    val obj = Gson().fromJson(value, JsonObject::class.java)
                    val title = obj.get("title")?.asString?.lowercase() ?: ""
                    val desc = obj.get("description")?.asString?.lowercase() ?: ""
                    
                    if (title.contains(q) || desc.contains(q) || key.endsWith(q)) {
                        return obj.get("id").asString
                    }
                } catch (ignored: Exception) {}
            }
        }
        return null
    }
}
