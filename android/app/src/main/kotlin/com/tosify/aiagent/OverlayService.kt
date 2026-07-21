package com.tosify.aiagent

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.IBinder
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.core.app.NotificationCompat

class OverlayService : Service() {

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
        startForeground(1001, buildNotification())
        showSafetyOverlay()
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            "tosify_overlay_channel",
            "Agent Active Overlay Service",
            NotificationManager.IMPORTANCE_LOW
        )
        val manager = getSystemService(NotificationManager::class.java)
        manager?.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        return NotificationCompat.Builder(this, "tosify_overlay_channel")
            .setContentTitle("Tosify Agent Running")
            .setContentText("Listening for spoken automation instructions.")
            .setSmallIcon(android.R.drawable.presence_video_busy)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun showSafetyOverlay() {
        if (!android.provider.Settings.canDrawOverlays(this)) return

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP
            y = 50
        }

        val text = TextView(this).apply {
            text = "🛡️ TOSIFY AGENT IS ACTIVE — Tap screen to Pause Automation"
            setTextColor(Color.WHITE)
            textSize = 12f
            textAlignment = TextView.TEXT_ALIGNMENT_CENTER
            setTypeface(null, android.graphics.Typeface.BOLD)
        }

        // Setup simple layout container manually
        val parent = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            addView(text)
            setBackgroundColor(Color.parseColor("#0F172A")) // Elegant Slate-900 background
            setPadding(24, 18, 24, 18)
        }
        
        parent.setOnClickListener {
            // broadcast a pause intent to stop any current running execution plans
            val pauseIntent = Intent("com.tosify.aiagent.ACTION_PAUSE")
            sendBroadcast(pauseIntent)
            stopSafetyOverlay()
            stopSelf()
        }

        overlayView = parent
        windowManager?.addView(overlayView, params)
    }

    private fun stopSafetyOverlay() {
        overlayView?.let {
            windowManager?.removeView(it)
            overlayView = null
        }
    }

    override fun onDestroy() {
        stopSafetyOverlay()
        super.onDestroy()
    }
}

