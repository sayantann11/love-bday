package com.lovebday.frame

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Starts the frame after a reboot. As the home app it usually starts anyway;
 * this covers phones where another launcher is still the default.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val launch = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        try {
            context.startActivity(launch)
        } catch (_: Exception) {
            // Background starts can be refused on some ROMs; the HOME filter still applies.
        }
    }
}
