plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.cloudystorm.bengaldelta"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.cloudystorm.bengaldelta"
        minSdk = 26
        targetSdk = 35
        versionCode = 201
        versionName = "2.0.1"
    }

    // Store all 86.4 MB of 2K PBR textures, HDRI & 3D GLB assets uncompressed in the APK
    // so Android's C++ AssetManager memory-maps (mmap) them directly from flash storage
    // with ZERO decompression CPU overhead and ZERO extra RAM copy!
    androidResources {
        noCompress += listOf("jpg", "jpeg", "png", "glb", "hdr", "bin", "wasm")
    }

    val keystoreFile = rootProject.file("keystore/cloudystorm-release.p12")
    signingConfigs {
        if (keystoreFile.exists()) {
            create("release") {
                storeFile = keystoreFile
                storePassword = System.getenv("CS_KEYSTORE_PASS") ?: "cloudystorm2026"
                keyAlias = System.getenv("CS_KEY_ALIAS") ?: "cloudystorm"
                keyPassword = System.getenv("CS_KEY_PASS") ?: "cloudystorm2026"
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
        debug {
            isDebuggable = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

// Automatically bundle the complete Vite production build + 86.4 MB 3D/PBR assets into APK assets/www/
val syncOfflineAssets by tasks.registering(Sync::class) {
    val webDist = rootProject.file("../dist")
    from(webDist) {
        exclude("sw.js")
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

tasks.named("preBuild") {
    dependsOn(syncOfflineAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.12.1")
}
