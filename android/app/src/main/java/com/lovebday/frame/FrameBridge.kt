package com.lovebday.frame

import android.content.Intent
import android.webkit.JavascriptInterface

/** Exposed to the page as window.FrameNative. JS calls arrive on a background thread. */
class FrameBridge(private val activity: MainActivity) {

    @JavascriptInterface
    fun openWifiSettings() {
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
}
