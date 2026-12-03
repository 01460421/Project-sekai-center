plugins {
    id("com.android.application")
}

// 簽章金鑰不放在專案裡：從環境變數讀（見 android/README.md）。沒給就產出未簽章的 release。
val ksPath: String? = System.getenv("SEKAI_KEYSTORE")

android {
    namespace = "com.projectsekaicenter.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.projectsekaicenter.app"
        minSdk = 24   // androidbrowserhelper 2.8 最低 Android 7.0
        // 35 起 Android 15 強制畫到狀態列底下（edge-to-edge）；沒有 Chrome、改用 WebView 開的手機
        // 舊版 WebView 不會回報狀態列高度，網頁標題列就被蓋住半截。不上 Google Play，先用 34 避開。
        targetSdk = 34
        versionCode = 2
        versionName = "1.0.1"
    }

    signingConfigs {
        if (ksPath != null) {
            create("release") {
                storeFile = file(ksPath)
                storePassword = System.getenv("SEKAI_KEYSTORE_PASS")
                keyAlias = System.getenv("SEKAI_KEY_ALIAS") ?: "sekai"
                keyPassword = System.getenv("SEKAI_KEY_PASS") ?: System.getenv("SEKAI_KEYSTORE_PASS")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (ksPath != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    dependenciesInfo {
        // 不是上架 Google Play，APK 裡不需要相依套件清單區塊
        includeInApk = false
        includeInBundle = false
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
