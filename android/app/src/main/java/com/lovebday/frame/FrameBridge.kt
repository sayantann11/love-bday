package com.lovebday.frame

import android.content.Intent
import android.webkit.JavascriptInterface

/** Exposed to the frame and the built-in pages as window.FrameNative. Calls arrive off the UI thread. */
class FrameBridge(private val activity: MainActivity) {

    private val wifi = WifiController(activity)

    /** Opens the built-in Tulika OS Wi-Fi screen (the system screen when we can't join directly). */
    @JavascriptInterface
    fun openWifiSettings() {
        activity.runOnUiThread {
            if (wifi.canJoinDirectly()) activity.showWifiPage() else openSystemWifi()
        }
    }

    @JavascriptInterface
    fun openSystemWifi() {
        activity.runOnUiThread {
            for (intent in Kiosk.wifiIntents()) {
                try {
                    activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    return@runOnUiThread
                } catch (_: Exception) {
                    // Try the next intent.
                }
            }
        }
    }

    @JavascriptInterface
    fun setBrightness(level: Float) {
        val clamped = if (level.isNaN()) -1f else level.coerceIn(0.01f, 1f)
        activity.runOnUiThread {
            val lp = activity.window.attributes
            lp.screenBrightness = clamped
            activity.window.attributes = lp
        }
    }

    @JavascriptInterface
    fun getAppVersion(): String = "android-" + BuildConfig.VERSION_NAME

    // ----- Built-in pages -----

    @JavascriptInterface
    fun wifiPrepare() = activity.runOnUiThread { wifi.prepare(); wifi.scan() }

    @JavascriptInterface
    fun wifiScan() = wifi.scan()

    @JavascriptInterface
    fun wifiList(): String = wifi.list()

    @JavascriptInterface
    fun wifiStatus(): String = wifi.status()

    @JavascriptInterface
    fun wifiConnect(ssid: String, password: String, security: String): String =
        wifi.connect(ssid, password, security)

    /** Leaves a built-in page and returns to the frame. */
    @JavascriptInterface
    fun goHome() = activity.runOnUiThread { activity.loadFrame() }

    /** Called by the boot screen when its animation has finished. */
    @JavascriptInterface
    fun bootDone() = activity.runOnUiThread { activity.hideBootScreen() }
}
