package com.lovebday.frame

import android.content.Context
import android.content.SharedPreferences

/** Small settings set once over adb: the device token and the exit PIN. */
class Prefs(context: Context) {
    private val sp: SharedPreferences =
        context.getSharedPreferences("frame", Context.MODE_PRIVATE)

    var deviceToken: String?
        get() = sp.getString(KEY_TOKEN, null)
        set(v) = sp.edit().putString(KEY_TOKEN, v).apply()

    var exitPin: String
        get() = sp.getString(KEY_PIN, null) ?: BuildConfig.EXIT_PIN
        set(v) = sp.edit().putString(KEY_PIN, v).apply()

    var frameUrl: String
        get() = sp.getString(KEY_URL, null) ?: BuildConfig.FRAME_URL
        set(v) = sp.edit().putString(KEY_URL, v).apply()

    private companion object {
        const val KEY_TOKEN = "device_token"
        const val KEY_PIN = "exit_pin"
        const val KEY_URL = "frame_url"
    }
}
