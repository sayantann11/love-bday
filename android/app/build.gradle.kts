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
        versionCode = 4
        versionName = "1.3.0"

        buildConfigField("String", "FRAME_URL", "\"${cfg("frameUrl", "https://ishu-turns-26.vercel.app/frame")}\"")
        // Fallback only. Set your own PIN over adb (see docs/android-setup.md).
        buildConfigField("String", "EXIT_PIN", "\"${cfg("exitPin", "2580")}\"")
        // portrait | landscape | sensor
        buildConfigField("String", "ORIENTATION", "\"${cfg("orientation", "portrait")}\"")
    }

    buildFeatures { buildConfig = true }

    // One fixed key for every build, so a new APK installs over the old one as an update. (The
    // default debug key is made fresh on each CI machine, which forces an uninstall every time.)
    // This key guards nothing secret: the app holds no keys, and only someone with the phone in hand
    // could install anything on it.
    signingConfigs {
        create("frame") {
            storeFile = rootProject.file("signing/tulika-os.jks")
            storePassword = "tulika-os"
            keyAlias = "tulika-os"
            keyPassword = "tulika-os"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("frame")
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("frame")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
