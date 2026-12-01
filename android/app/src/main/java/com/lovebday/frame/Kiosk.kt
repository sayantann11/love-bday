package com.lovebday.frame

import android.app.Activity
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import android.util.Log

/** Device-owner lockdown. Every call is guarded, so the app still works without device owner. */
object Kiosk {
    private const val TAG = "Kiosk"

    private fun dpm(ctx: Context) =
        ctx.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

    fun isDeviceOwner(ctx: Context): Boolean = dpm(ctx).isDeviceOwnerApp(ctx.packageName)

    /** Packages allowed while locked: us, plus whatever app hosts the Wi-Fi screens. */
    private fun allowedPackages(ctx: Context): Array<String> {
        val pkgs = linkedSetOf(ctx.packageName, "com.android.settings")
        wifiIntents().forEach { intent ->
            ctx.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
                ?.activityInfo?.packageName?.let { pkgs.add(it) }
        }
        return pkgs.toTypedArray()
    }

    fun wifiIntents(): List<Intent> {
        val list = ArrayList<Intent>()
        if (Build.VERSION.SDK_INT >= 29) list.add(Intent(Settings.Panel.ACTION_WIFI))
        list.add(Intent(Settings.ACTION_WIFI_SETTINGS))
        return list
    }

    /** Applies all device-owner policies. Safe to call on every resume. */
    fun applyPolicies(activity: Activity) {
        if (!isDeviceOwner(activity)) return
        val dpm = dpm(activity)
        val admin = AdminReceiver.component(activity)
        guard("lockTaskPackages") { dpm.setLockTaskPackages(admin, allowedPackages(activity)) }
        if (Build.VERSION.SDK_INT >= 28) {
            // NONE blocks Home, Recents, the notification shade and the power menu.
            guard("lockTaskFeatures") {
                dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE)
            }
        }
        guard("homeActivity") {
            val filter = IntentFilter(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
                addCategory(Intent.CATEGORY_DEFAULT)
            }
            dpm.addPersistentPreferredActivity(
                admin, filter, ComponentName(activity, MainActivity::class.java)
            )
        }
        if (Build.VERSION.SDK_INT >= 23) {
            guard("keyguard") { dpm.setKeyguardDisabled(admin, true) }
            guard("statusBar") { dpm.setStatusBarDisabled(admin, true) }
        }
        guard("stayOn") {
            val plugged = BatteryManager.BATTERY_PLUGGED_AC or
                BatteryManager.BATTERY_PLUGGED_USB or BatteryManager.BATTERY_PLUGGED_WIRELESS
            dpm.setGlobalSetting(admin, Settings.Global.STAY_ON_WHILE_PLUGGED_IN, plugged.toString())
        }
    }

    fun startLock(activity: Activity) {
        if (!isDeviceOwner(activity) || isLocked(activity)) return
        guard("startLockTask") { activity.startLockTask() }
    }

    fun stopLock(activity: Activity) {
        guard("stopLockTask") { activity.stopLockTask() }
        if (isDeviceOwner(activity) && Build.VERSION.SDK_INT >= 23) {
            val dpm = dpm(activity)
            val admin = AdminReceiver.component(activity)
            guard("statusBar") { dpm.setStatusBarDisabled(admin, false) }
        }
    }

    /** As device owner, grants a runtime permission without a prompt (no-op otherwise). */
    fun grantPermission(activity: Activity, permission: String) {
        if (!isDeviceOwner(activity) || Build.VERSION.SDK_INT < 23) return
        guard("grant $permission") {
            dpm(activity).setPermissionGrantState(
                AdminReceiver.component(activity), activity.packageName, permission,
                DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED
            )
        }
    }

    /** Removes all policies and gives up device owner, so the phone is a normal phone again. */
    fun removeDeviceOwner(activity: Activity) {
        stopLock(activity)
        if (!isDeviceOwner(activity)) return
        val dpm = dpm(activity)
        val admin = AdminReceiver.component(activity)
        guard("clearHome") { dpm.clearPackagePersistentPreferredActivities(admin, activity.packageName) }
        if (Build.VERSION.SDK_INT >= 23) guard("keyguard") { dpm.setKeyguardDisabled(admin, false) }
        guard("stayOn") { dpm.setGlobalSetting(admin, Settings.Global.STAY_ON_WHILE_PLUGGED_IN, "0") }
        guard("lockTaskPackages") { dpm.setLockTaskPackages(admin, arrayOf()) }
        @Suppress("DEPRECATION")
        guard("clearDeviceOwner") { dpm.clearDeviceOwnerApp(activity.packageName) }
    }

    fun isLocked(ctx: Context): Boolean {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        return if (Build.VERSION.SDK_INT >= 23) {
            am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
        } else {
            @Suppress("DEPRECATION")
            am.isInLockTaskMode
        }
    }

    private inline fun guard(what: String, block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            Log.w(TAG, "$what failed: ${e.message}")
        }
    }
}
