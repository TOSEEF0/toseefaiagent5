package com.tosify.aiagent

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceError
import android.webkit.WebResourceResponse
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var secureStorage: SecureStorage
    private lateinit var permissionManager: PermissionManager
    private lateinit var assetLoader: WebViewAssetLoader
    private val PERMISSION_REQUEST_CODE = 2002

    companion object {
        var activeInstance: MainActivity? = null
            private set
    }

    private val pauseBroadcastReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            // If the user tapped the red pause overlay, let our web client know
            webView.evaluateJavascript("if (window.handlePauseToggle) { window.handlePauseToggle(); }", null)
            Toast.makeText(this@MainActivity, "Automation Paused by User Safeguard Overlay", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        android.util.Log.d("TosifyLifecycle", "onCreate() - Activity created")
        activeInstance = this
        
        // Initialize Core native utility managers
        secureStorage = SecureStorage(this)
        permissionManager = PermissionManager(this)

        // Setup clean programmatic UI with fullscreen WebView
        webView = WebView(this)
        setContentView(webView)

        // Initialize secure asset loader to serve local assets over virtual domain https://appassets.androidplatform.net
        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        configureWebView()
        requestSystemPermissions()
        startOverlayServiceIfPermitted()

        // Load the bundled self-contained production assets securely over https virtual origin
        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")

        // Register pause receiver
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(pauseBroadcastReceiver, IntentFilter("com.tosify.aiagent.ACTION_PAUSE"), Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(pauseBroadcastReceiver, IntentFilter("com.tosify.aiagent.ACTION_PAUSE"))
        }
    }

    fun loadUrl(url: String) {
        if (::webView.isInitialized) {
            webView.loadUrl(url)
        }
    }

    private fun showErrorPage(view: WebView?) {
        val errorHtml = """
            <!DOCTYPE html>
            <html>
            <head>
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
                <style>
                    * {
                        box-sizing: border-box;
                        margin: 0;
                        padding: 0;
                        font-family: 'Inter', -apple-system, sans-serif;
                    }
                    body {
                        background-color: #0F172A;
                        color: #E2E8F0;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        min-height: 100vh;
                        padding: 24px;
                    }
                    .card {
                        background-color: #1E293B;
                        border: 1px solid #334155;
                        border-radius: 16px;
                        padding: 32px 24px;
                        width: 100%;
                        max-width: 400px;
                        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.3);
                        text-align: center;
                    }
                    .icon {
                        font-size: 48px;
                        margin-bottom: 16px;
                    }
                    h1 {
                        font-size: 20px;
                        font-weight: 600;
                        color: #F8FAFC;
                        margin-bottom: 12px;
                    }
                    p {
                        font-size: 14px;
                        color: #94A3B8;
                        line-height: 1.5;
                        margin-bottom: 24px;
                    }
                    .btn {
                        display: inline-block;
                        background-color: #3B82F6;
                        color: white;
                        font-size: 14px;
                        font-weight: 500;
                        padding: 10px 20px;
                        border-radius: 8px;
                        text-decoration: none;
                        cursor: pointer;
                        border: none;
                    }
                </style>
                <script>
                    setTimeout(function() {
                        window.location.reload();
                    }, 3000);
                </script>
            </head>
            <body>
                <div class="card">
                    <div class="icon">🤖</div>
                    <h1>Loading Assistant Interface</h1>
                    <p>Connecting to companion interface... please wait.</p>
                    <button class="btn" onclick="window.location.reload()">Retry Now</button>
                </div>
            </body>
            </html>
        """.trimIndent()
        
        view?.loadDataWithBaseURL("https://localhost", errorHtml, "text/html", "UTF-8", null)
    }

    private fun configureWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.allowFileAccessFromFileURLs = true
        settings.allowUniversalAccessFromFileURLs = true

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                return request?.let { assetLoader.shouldInterceptRequest(it.url) }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString()
                if (url != null && url.startsWith("https://appassets.androidplatform.net")) {
                    return false
                }
                if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                    view?.loadUrl(url)
                    return true
                }
                return false
            }

            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                if (url != null && url.startsWith("https://appassets.androidplatform.net")) {
                    return false
                }
                if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                    view?.loadUrl(url)
                    return true
                }
                return false
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) {
                    showErrorPage(view)
                }
            }

            override fun onReceivedHttpError(view: WebView?, request: WebResourceRequest?, errorResponse: WebResourceResponse?) {
                if (request?.isForMainFrame == true && (errorResponse?.statusCode == 404 || errorResponse?.statusCode == 500 || errorResponse?.statusCode == 503)) {
                    showErrorPage(view)
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            // Grant media recording (Mic STT) inside the WebView
            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.grant(request.resources)
            }

            override fun onConsoleMessage(consoleMessage: android.webkit.ConsoleMessage?): Boolean {
                if (consoleMessage != null) {
                    val logMsg = "[JS] ${consoleMessage.message()} -- From line ${consoleMessage.lineNumber()} of ${consoleMessage.sourceId()}"
                    when (consoleMessage.messageLevel()) {
                        android.webkit.ConsoleMessage.MessageLevel.ERROR -> android.util.Log.e("TosifyJS", logMsg)
                        android.webkit.ConsoleMessage.MessageLevel.WARNING -> android.util.Log.w("TosifyJS", logMsg)
                        else -> android.util.Log.d("TosifyJS", logMsg)
                    }
                }
                return true
            }
        }

        // Register our highly optimized JS-Kotlin communication Bridge
        val bridge = AndroidBridge(this, secureStorage, permissionManager)
        webView.addJavascriptInterface(bridge, "AndroidBridge")
        android.util.Log.d("TosifyLifecycle", "configureWebView() - Bridge initialization completed")
    }

    override fun onStart() {
        super.onStart()
        android.util.Log.d("TosifyLifecycle", "onStart() - Activity started")
    }

    override fun onResume() {
        super.onResume()
        val isEnabled = permissionManager.isAccessibilityServiceEnabled()
        val isConnected = permissionManager.isAccessibilityServiceConnected()
        android.util.Log.d("TosifyLifecycle", "onResume() - Activity resumed. Accessibility enabled: $isEnabled, connected: $isConnected")
        
        // Start retry checking loop on resume
        startServiceConnectionCheck()
    }

    override fun onPause() {
        super.onPause()
        android.util.Log.d("TosifyLifecycle", "onPause() - Activity paused")
    }

    override fun onStop() {
        super.onStop()
        android.util.Log.d("TosifyLifecycle", "onStop() - Activity stopped")
    }

    private fun requestSystemPermissions() {
        val permissionsNeeded = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            permissionsNeeded.add(Manifest.permission.RECORD_AUDIO)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            permissionsNeeded.add(Manifest.permission.READ_CONTACTS)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CALL_PHONE) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            permissionsNeeded.add(Manifest.permission.CALL_PHONE)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                permissionsNeeded.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        if (permissionsNeeded.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, permissionsNeeded.toTypedArray(), PERMISSION_REQUEST_CODE)
        }
    }

    private fun startOverlayServiceIfPermitted() {
        if (Settings.canDrawOverlays(this)) {
            val serviceIntent = Intent(this, OverlayService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent)
            } else {
                startService(serviceIntent)
            }
        } else {
            // Prompt user once to enable Draw Over Other Apps
            Toast.makeText(this, "Enable 'Display over other apps' to allow safety pause overlay", Toast.LENGTH_LONG).show()
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            startActivity(intent)
        }
    }

    override fun onDestroy() {
        if (activeInstance == this) {
            activeInstance = null
        }
        unregisterReceiver(pauseBroadcastReceiver)
        stopService(Intent(this, OverlayService::class.java))
        super.onDestroy()
    }

    private fun startServiceConnectionCheck() {
        android.util.Log.d("TosifyLifecycle", "Starting accessibility service connection retry loop...")
        val startTime = System.currentTimeMillis()
        val handler = android.os.Handler(android.os.Looper.getMainLooper())
        
        val checkRunnable = object : Runnable {
            override fun run() {
                val isEnabled = permissionManager.isAccessibilityServiceEnabled()
                val isConnected = permissionManager.isAccessibilityServiceConnected()
                
                android.util.Log.d("TosifyLifecycle", "Retry check - Enabled in settings: $isEnabled, Connected instance: $isConnected")
                
                // Push latest states to webview
                if (::webView.isInitialized) {
                    webView.post {
                        webView.evaluateJavascript(
                            "if (typeof window.handleAccessibilityStatusChange === 'function') { " +
                            "window.handleAccessibilityStatusChange($isEnabled, $isConnected); }",
                            null
                        )
                    }
                }
                
                if (isConnected) {
                    android.util.Log.i("TosifyLifecycle", "Accessibility Service connection established during retry period.")
                    return
                }
                
                val elapsed = System.currentTimeMillis() - startTime
                if (elapsed < 5000L) { // Retry for up to 5 seconds
                    handler.postDelayed(this, 500)
                } else {
                    android.util.Log.w("TosifyLifecycle", "Accessibility Service connection initialization timed out (5s limit).")
                }
            }
        }
        handler.post(checkRunnable)
    }

    fun notifyAccessibilityConnected() {
        android.util.Log.i("TosifyLifecycle", "notifyAccessibilityConnected() invoked from service")
        val isEnabled = permissionManager.isAccessibilityServiceEnabled()
        val isConnected = permissionManager.isAccessibilityServiceConnected()
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "if (typeof window.handleAccessibilityStatusChange === 'function') { " +
                    "window.handleAccessibilityStatusChange($isEnabled, $isConnected); }",
                    null
                )
            }
        }
    }
}
