package com.tosify.aiagent

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import java.net.URLEncoder

class ChromeExecutor(private val context: Context) {
    private val TAG = "ChromeExecutor"

    /**
     * Performs a web search in Chrome or the default browser.
     * Uses ACTION_VIEW with a Google Search query for maximum compatibility and speed.
     */
    fun performSearch(query: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Initiating web search for: \"$query\"")
            if (query.trim().isEmpty()) {
                callback(false, "Search query is empty.")
                return
            }

            val encodedQuery = URLEncoder.encode(query, "UTF-8")
            val searchUri = Uri.parse("https://www.google.com/search?q=$encodedQuery")
            val intent = Intent(Intent.ACTION_VIEW, searchUri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                // Try to explicitly target Chrome if installed
                setPackage("com.android.chrome")
            }

            // Fallback to default browser if Chrome is not specifically available
            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                Log.i(TAG, "Search launched successfully in Google Chrome.")
                callback(true, null)
            } else {
                Log.w(TAG, "Google Chrome package not found. Launching via default browser intent.")
                val fallbackIntent = Intent(Intent.ACTION_VIEW, searchUri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (fallbackIntent.resolveActivity(pm) != null) {
                    context.startActivity(fallbackIntent)
                    Log.i(TAG, "Search launched successfully in default system browser.")
                    callback(true, null)
                } else {
                    val err = "No browser application available to perform the search."
                    Log.e(TAG, err)
                    callback(false, err)
                }
            }
        } catch (e: Exception) {
            val err = "Failed to launch browser search: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }

    /**
     * Opens a specific URL directly.
     */
    fun openUrl(url: String, callback: (Boolean, String?) -> Unit) {
        try {
            Log.d(TAG, "Opening URL: \"$url\"")
            val formattedUrl = if (!url.startsWith("http://") && !url.startsWith("https://")) {
                "https://$url"
            } else {
                url
            }

            val webUri = Uri.parse(formattedUrl)
            val intent = Intent(Intent.ACTION_VIEW, webUri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                setPackage("com.android.chrome")
            }

            val pm = context.packageManager
            if (intent.resolveActivity(pm) != null) {
                context.startActivity(intent)
                callback(true, null)
            } else {
                val fallbackIntent = Intent(Intent.ACTION_VIEW, webUri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (fallbackIntent.resolveActivity(pm) != null) {
                    context.startActivity(fallbackIntent)
                    callback(true, null)
                } else {
                    val err = "No browser application available to open the URL."
                    Log.e(TAG, err)
                    callback(false, err)
                }
            }
        } catch (e: Exception) {
            val err = "Failed to open URL: ${e.message}"
            Log.e(TAG, err, e)
            callback(false, err)
        }
    }
}
