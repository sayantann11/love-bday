import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Optional overrides live in android/local.properties (git-ignored) or -P flags.
// Nothing secret is baked in: the device token is given to the app once over adb.
val local = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun cfg(key: String, default: String): String =
    (project.findProperty(key) as String?) ?: local.getProperty(key) ?: default

android {
    namespace = "com.lovebday.frame"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.lovebday.frame"
        minSdk = 21
        targetSdk = 35
        versionCode = 2
        versionName = "1.1.0"

        buildConfigField("String", "FRAME_URL", "\"${cfg("frameUrl", "https://love-bday-nine.vercel.app/frame")}\"")
        // Fallback only. Set your own PIN over adb (see docs/android-setup.md).
        buildConfigField("String", "EXIT_PIN", "\"${cfg("exitPin", "2580")}\"")
        // portrait | landscape | sensor
        buildConfigField("String", "ORIENTATION", "\"${cfg("orientation", "portrait")}\"")
    }

    buildFeatures { buildConfig = true }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Signed with the debug key so `assembleRelease` is installable without a keystore.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
