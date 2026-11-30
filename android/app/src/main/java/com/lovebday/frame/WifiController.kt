package com.lovebday.frame

import android.Manifest
import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiConfiguration
import android.net.wifi.WifiManager
import android.os.Build
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/**
 * Joins Wi-Fi from inside the app. Android only lets a device-owner app add networks
 * directly (API 29+), so without device owner the page falls back to the system panel.
 */
@Suppress("DEPRECATION")
class WifiController(private val activity: Activity) {

    private val wifi = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager

    fun canJoinDirectly(): Boolean =
        Build.VERSION.SDK_INT < 29 || Kiosk.isDeviceOwner(activity)

    /** Grants location (needed to see scan results) and turns location and Wi-Fi on. */
    fun prepare() {
        if (Kiosk.isDeviceOwner(activity) && Build.VERSION.SDK_INT >= 23) {
            val dpm = activity.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val admin = AdminReceiver.component(activity)
            for (p in locationPermissions()) {
                guard("grant $p") {
                    dpm.setPermissionGrantState(
                        admin, activity.packageName, p,
                        DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED
                    )
                }
            }
            if (Build.VERSION.SDK_INT >= 30) guard("location on") { dpm.setLocationEnabled(admin, true) }
        }
        if (Build.VERSION.SDK_INT >= 23) {
            val missing = locationPermissions().filter {
                activity.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
            }
            if (missing.isNotEmpty()) guard("request") { activity.requestPermissions(missing.toTypedArray(), 7) }
        }
        if (!wifi.isWifiEnabled) guard("wifi on") { wifi.setWifiEnabled(true) }
    }

    private fun locationPermissions(): List<String> {
        val list = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        if (Build.VERSION.SDK_INT >= 33) list.add(Manifest.permission.NEARBY_WIFI_DEVICES)
        return list
    }

    fun scan() {
        guard("scan") { wifi.startScan() }
    }

    /** JSON array of {ssid, level 0-4, security: open|psk|sae|wep|eap, current}. */
    fun list(): String {
        val current = currentSsid()
        val best = LinkedHashMap<String, JSONObject>()
        val results = try { wifi.scanResults } catch (_: Exception) { emptyList() }
        for (r in results.sortedByDescending { it.level }) {
            val ssid = r.SSID ?: continue
            if (ssid.isBlank() || best.containsKey(ssid)) continue
            best[ssid] = JSONObject()
                .put("ssid", ssid)
                .put("level", WifiManager.calculateSignalLevel(r.level, 5))
                .put("security", securityOf(r.capabilities ?: ""))
                .put("current", ssid == current)
        }
        return JSONArray(best.values).toString()
    }

    private fun securityOf(caps: String): String = when {
        caps.contains("EAP") -> "eap"
        caps.contains("PSK") -> "psk" // WPA2, or WPA2/WPA3 transition
        caps.contains("SAE") -> "sae" // WPA3 only
        caps.contains("WEP") -> "wep"
        else -> "open"
    }

    /** {enabled, connected, ssid, direct} */
    fun status(): String = JSONObject()
        .put("enabled", wifi.isWifiEnabled)
        .put("connected", isOnline())
        .put("ssid", currentSsid() ?: "")
        .put("direct", canJoinDirectly())
        .toString()

    private fun currentSsid(): String? {
        val info = try { wifi.connectionInfo } catch (_: Exception) { null } ?: return null
        val s = info.ssid?.trim('"') ?: return null
        return if (s.isEmpty() || s == "<unknown ssid>") null else s
    }

    private fun isOnline(): Boolean {
        val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        if (Build.VERSION.SDK_INT >= 23) {
            val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
            return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        }
        return cm.activeNetworkInfo?.isConnected == true
    }

    /** Returns "ok" or "error:<reason>". Connection itself completes asynchronously. */
    fun connect(ssid: String, password: String, security: String): String {
        if (!canJoinDirectly()) return "error:not_device_owner"
        if (ssid.isBlank()) return "error:no_ssid"
        if (security != "open" && password.isEmpty()) return "error:no_password"
        if (!wifi.isWifiEnabled) guard("wifi on") { wifi.setWifiEnabled(true) }

        val quoted = "\"" + ssid + "\""
        // Replace any saved copy so a new password takes effect.
        guard("remove old") {
            wifi.configuredNetworks?.filter { it.SSID == quoted }?.forEach { wifi.removeNetwork(it.networkId) }
        }

        val conf = WifiConfiguration().apply {
            SSID = quoted
            when (security) {
                "open" -> allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE)
                "wep" -> {
                    allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE)
                    allowedAuthAlgorithms.set(WifiConfiguration.AuthAlgorithm.OPEN)
                    allowedAuthAlgorithms.set(WifiConfiguration.AuthAlgorithm.SHARED)
                    wepKeys[0] = if (isHex(password)) password else "\"" + password + "\""
                    wepTxKeyIndex = 0
                }
                "sae" -> {
                    if (Build.VERSION.SDK_INT >= 30) {
                        setSecurityParams(WifiConfiguration.SECURITY_TYPE_SAE)
                    } else {
                        allowedKeyManagement.set(WifiConfiguration.KeyMgmt.WPA_PSK)
                    }
                    preSharedKey = "\"" + password + "\""
                }
                else -> {
                    allowedKeyManagement.set(WifiConfiguration.KeyMgmt.WPA_PSK)
                    preSharedKey = "\"" + password + "\""
                }
            }
        }
        val id = try { wifi.addNetwork(conf) } catch (e: Exception) { -1 }
        if (id == -1) return "error:add_failed"
        guard("disconnect") { wifi.disconnect() }
        val ok = try { wifi.enableNetwork(id, true) } catch (_: Exception) { false }
        guard("reconnect") { wifi.reconnect() }
        return if (ok) "ok" else "error:enable_failed"
    }

    private fun isHex(s: String) =
        (s.length == 10 || s.length == 26 || s.length == 58) && s.all { it.isDigit() || it.lowercaseChar() in 'a'..'f' }

    private inline fun guard(what: String, block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            Log.w("Wifi", "$what failed: ${e.message}")
        }
    }
}
