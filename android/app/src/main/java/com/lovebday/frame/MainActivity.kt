package com.lovebday.frame

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.Manifest
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.text.InputType
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.Toast

class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private var webView: WebView? = null
    private var bootView: WebView? = null
    private lateinit var root: FrameLayout
    private val handler = Handler(Looper.getMainLooper())
    private var showingOffline = false
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    /** After the secret exit, the kiosk stays unlocked until this time (or a reboot). */
    private var pausedUntil = 0L

    private val retry = Runnable { if (showingOffline) loadFrame() }

    // Secret exit: hold the top-left corner for 5 s.
    private val cornerHold = Runnable { askPin() }
    private var cornerDown = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        readSetupExtras(intent)

        requestedOrientation = when (BuildConfig.ORIENTATION) {
            "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            "sensor" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR
            else -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_FULLSCREEN
        )
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        setContentView(root)
        createWebView()
        loadFrame()
        if (savedInstanceState == null) showBootScreen()
        watchNetwork()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (readSetupExtras(intent)) loadFrame()
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        webView?.onResume()
        if (!isPaused()) {
            Kiosk.applyPolicies(this)
            Kiosk.startLock(this)
        }
    }

    override fun onPause() {
        webView?.onPause()
        super.onPause()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        networkCallback?.let {
            try {
                connectivity().unregisterNetworkCallback(it)
            } catch (_: Exception) {
            }
        }
        bootView?.destroy()
        bootView = null
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    @Deprecated("Back does nothing on the frame.")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        // Swallowed on purpose.
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) return true
        return super.onKeyDown(keyCode, event)
    }

    // ----- Setup over adb -----

    /**
     * `adb shell am start -n com.lovebday.frame/.MainActivity --es token <T> --es pin <P>`
     * Returns true if anything changed.
     */
    private fun readSetupExtras(intent: Intent?): Boolean {
        if (readPairLink(intent)) return true
        val extras = intent?.extras ?: return false
        var changed = false
        extras.getString("token")?.trim()?.takeIf { it.isNotEmpty() }?.let {
            prefs.deviceToken = it; changed = true
        }
        extras.getString("pin")?.trim()?.takeIf { it.length >= 4 }?.let {
            prefs.exitPin = it; changed = true
        }
        // https only, except the emulator test server in debug builds.
        extras.getString("url")?.trim()?.takeIf {
            it.startsWith("https://") ||
                (BuildConfig.DEBUG && (it.startsWith("http://10.0.2.2:") || it.startsWith("http://localhost:")))
        }?.let {
            prefs.frameUrl = it; changed = true
        }
        if (changed) {
            intent.replaceExtras(Bundle())
            Toast.makeText(this, "Frame settings saved", Toast.LENGTH_SHORT).show()
        }
        return changed
    }

    /**
     * Pairing without a computer: the dashboard's "Pair this phone" link,
     * `tulikaos://pair?token=<T>&pin=<P>`, tapped in the phone's own browser.
     * Accepted only while the app isn't yet paired, or isn't the locked kiosk (device owner), so a
     * stray link can never re-pair the finished frame. Re-pairing it goes through adb as before.
     */
    private fun readPairLink(intent: Intent?): Boolean {
        val uri = intent?.data ?: return false
        if (uri.scheme != "tulikaos" || uri.host != "pair") return false
        intent.data = null
        if (prefs.deviceToken != null && Kiosk.isDeviceOwner(this)) {
            Toast.makeText(this, "Already paired. Use the setup guide to pair it again.", Toast.LENGTH_LONG).show()
            return false
        }
        val token = uri.getQueryParameter("token")?.trim()?.takeIf { it.length >= 20 } ?: return false
        prefs.deviceToken = token
        uri.getQueryParameter("pin")?.trim()?.takeIf { it.length >= 4 && it.all(Char::isDigit) }?.let { prefs.exitPin = it }
        Toast.makeText(this, "Paired ❤", Toast.LENGTH_SHORT).show()
        return true
    }

    // ----- WebView -----

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun newWebView(): WebView {
        val wv = WebView(this)
        wv.setBackgroundColor(Color.BLACK)
        wv.overScrollMode = View.OVER_SCROLL_NEVER
        wv.isVerticalScrollBarEnabled = false
        wv.isHorizontalScrollBarEnabled = false
        wv.isHapticFeedbackEnabled = false
        wv.setOnLongClickListener { true } // no text-selection popups

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = "$userAgentString OurLittleWindow/${BuildConfig.VERSION_NAME}"
        }
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)

        wv.addJavascriptInterface(FrameBridge(this), "FrameNative")
        wv.webChromeClient = FrameChromeClient()
        return wv
    }

    // ----- Camera for the frame's selfie screen -----

    private var pendingCamera: PermissionRequest? = null

    /** Lets only the frame's own page use the camera (the selfie screen), never microphone or other sites. */
    private inner class FrameChromeClient : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) {
            runOnUiThread {
                val wantsCamera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                val ours = request.origin?.host == Uri.parse(prefs.frameUrl).host
                if (!wantsCamera || !ours) { request.deny(); return@runOnUiThread }
                if (hasCamera()) { request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)); return@runOnUiThread }
                if (Build.VERSION.SDK_INT >= 23) {
                    Kiosk.grantPermission(this@MainActivity, Manifest.permission.CAMERA)
                    if (hasCamera()) { request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)); return@runOnUiThread }
                    pendingCamera?.deny()
                    pendingCamera = request
                    requestPermissions(arrayOf(Manifest.permission.CAMERA), REQ_CAMERA)
                } else {
                    request.deny()
                }
            }
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (pendingCamera == request) pendingCamera = null
        }
    }

    private fun hasCamera(): Boolean =
        Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_CAMERA) return
        val req = pendingCamera ?: return
        pendingCamera = null
        if (hasCamera()) req.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else req.deny()
    }

    private fun createWebView() {
        val wv = newWebView()
        wv.webViewClient = FrameClient()
        root.addView(wv, 0, matchParent())
        webView = wv
    }

    private fun matchParent() = FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
    )

    // ----- Tulika OS boot screen -----

    /** Plays the boot animation on top while the frame loads underneath. */
    private fun showBootScreen() {
        val boot = newWebView()
        boot.webViewClient = object : WebViewClient() {
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                hideBootScreen(); return true
            }
        }
        root.addView(boot, matchParent())
        boot.loadUrl("file:///android_asset/boot.html")
        bootView = boot
        handler.postDelayed({ hideBootScreen() }, BOOT_MAX_MS) // never get stuck on it
    }

    fun hideBootScreen() {
        val boot = bootView ?: return
        bootView = null
        boot.animate().alpha(0f).setDuration(700).withEndAction {
            root.removeView(boot)
            boot.destroy()
        }.start()
    }

    /** The built-in Wi-Fi screen. It is a local page, so it works with no internet. */
    fun showWifiPage() {
        handler.removeCallbacks(retry)
        showingOffline = false
        webView?.loadUrl("file:///android_asset/wifi.html")
    }

    private fun frameUrl(): String {
        val base = prefs.frameUrl
        val token = prefs.deviceToken ?: return base
        // The page stores the token in localStorage and removes it from the address bar.
        return base.substringBefore('#') + "#token=" + Uri.encode(token)
    }

    fun loadFrame() {
        handler.removeCallbacks(retry)
        showingOffline = false
        webView?.loadUrl(frameUrl())
    }

    private fun showOffline() {
        if (showingOffline) return
        showingOffline = true
        webView?.loadUrl("file:///android_asset/offline.html")
        handler.removeCallbacks(retry)
        handler.postDelayed(retry, RETRY_MS)
    }

    private inner class FrameClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            handleUrl(request.url)

        @Deprecated("Needed for API < 24")
        @Suppress("DEPRECATION")
        override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean =
            handleUrl(Uri.parse(url))

        override fun onReceivedError(
            view: WebView, request: WebResourceRequest, error: WebResourceError
        ) {
            if (request.isForMainFrame) showOffline()
        }

        @Deprecated("Needed for API < 23")
        @Suppress("DEPRECATION")
        override fun onReceivedError(view: WebView, code: Int, desc: String?, url: String?) {
            if (Build.VERSION.SDK_INT < 23) showOffline()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // The WebView renderer died (low memory on old phones). Start fresh instead of crashing.
            (view.parent as? ViewGroup)?.removeView(view)
            view.destroy()
            webView = null
            createWebView()
            loadFrame()
            return true
        }
    }

    /** Returns true when the WebView should NOT navigate to [url]. */
    private fun handleUrl(url: Uri): Boolean {
        if (url.scheme == "olw") {
            when (url.host) {
                "retry" -> loadFrame()
                "wifi" -> FrameBridge(this).openWifiSettings()
                "home" -> loadFrame()
            }
            return true
        }
        // Stay on the frame's own site; ignore links anywhere else.
        return url.host != Uri.parse(prefs.frameUrl).host
    }

    // ----- Connectivity -----

    private fun connectivity() =
        getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    private fun watchNetwork() {
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                handler.post { if (showingOffline) loadFrame() }
            }
        }
        try {
            val req = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            connectivity().registerNetworkCallback(req, cb)
            networkCallback = cb
        } catch (_: Exception) {
            // Retry timer still covers it.
        }
    }

    // ----- Full screen -----

    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let {
                it.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    View.SYSTEM_UI_FLAG_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                )
        }
    }

    // ----- Secret exit -----

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        val corner = CORNER_DP * resources.displayMetrics.density
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (ev.x < corner && ev.y < corner) {
                    cornerDown = true
                    handler.postDelayed(cornerHold, HOLD_MS)
                }
            }
            MotionEvent.ACTION_MOVE -> {
                if (cornerDown && (ev.x > corner * 1.5f || ev.y > corner * 1.5f)) cancelCorner()
            }
            MotionEvent.ACTION_POINTER_DOWN,
            MotionEvent.ACTION_UP,
            MotionEvent.ACTION_CANCEL -> cancelCorner()
        }
        return super.dispatchTouchEvent(ev)
    }

    private fun cancelCorner() {
        if (!cornerDown) return
        cornerDown = false
        handler.removeCallbacks(cornerHold)
    }

    private fun askPin() {
        cornerDown = false
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            hint = "PIN"
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Frame settings")
            .setView(input)
            .setPositiveButton("OK") { _, _ ->
                if (input.text.toString() == prefs.exitPin) showExitMenu()
                else Toast.makeText(this, "Wrong PIN", Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton("Cancel", null)
            .create()
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        dialog.setOnDismissListener { hideSystemBars() }
        dialog.show()
    }

    private fun showExitMenu() {
        val items = arrayOf(
            "Open Android settings (unlocks for 10 minutes)",
            "Reload the frame",
            "Remove kiosk mode (device owner)",
        )
        AlertDialog.Builder(this)
            .setTitle("Frame settings")
            .setItems(items) { _, which ->
                when (which) {
                    0 -> exitToSettings()
                    1 -> loadFrame()
                    2 -> confirmRemove()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun exitToSettings() {
        pausedUntil = SystemClock.elapsedRealtime() + PAUSE_MS
        Kiosk.stopLock(this)
        try {
            startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
        }
    }

    private fun confirmRemove() {
        AlertDialog.Builder(this)
            .setTitle("Remove kiosk mode?")
            .setMessage("The phone becomes a normal phone again. To lock it again you need adb (see the setup guide).")
            .setPositiveButton("Remove") { _, _ ->
                pausedUntil = Long.MAX_VALUE
                Kiosk.removeDeviceOwner(this)
                Toast.makeText(this, "Kiosk mode removed", Toast.LENGTH_LONG).show()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun isPaused() = SystemClock.elapsedRealtime() < pausedUntil

    private companion object {
        private const val REQ_CAMERA = 8
        const val RETRY_MS = 15_000L
        const val HOLD_MS = 5_000L
        const val PAUSE_MS = 10 * 60_000L
        const val CORNER_DP = 72f
        const val BOOT_MAX_MS = 12_000L
    }
}
