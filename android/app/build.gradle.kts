plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.tosify.aiagent"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.tosify.aiagent"
        minSdk = 26
        targetSdk = 34
        versionCode = 100
        versionName = "1.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("androidx.appcompat:appcompat:1.6.1")
    implementation("com.google.android.material:material:1.11.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")
    
    // EncryptedSharedPreferences for securing LLM API Keys in Keystore
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    
    // Gson for JSON Parsing (Automation plans)
    implementation("com.google.code.gson:gson:2.10.1")

    // ML Kit Text Recognition for on-device OCR fallback automation
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.0")

    // Android Webkit Support Library for secure WebViewAssetLoader
    implementation("androidx.webkit:webkit:1.11.0")
}
