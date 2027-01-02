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
        versionCode = 300
        versionName = "3.0.0"

        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64")
        }
    }

    androidResources {
        noCompress += listOf("jpg", "jpeg", "png", "bin")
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

// Clean any legacy WebView www/ assets and bundle ONLY the 8 PBR terrain & ocean textures for Native Rust!
val cleanLegacyWebAssets by tasks.registering(Delete::class) {
    delete(layout.projectDirectory.dir("src/main/assets/www"))
}

val syncPbrTextures by tasks.registering(Sync::class) {
    dependsOn(cleanLegacyWebAssets)
    from(rootProject.file("../public/assets/tex")) {
        include(
            "sand_diff.jpg",
            "grass_diff.jpg",
            "mud_diff.jpg",
            "rock_diff.jpg",
            "forest_diff.jpg",
            "snow_diff.jpg",
            "dirt_diff.jpg",
            "waternormals.jpg"
        )
    }
    into(layout.projectDirectory.dir("src/main/assets/tex"))
}

tasks.named("preBuild") {
    dependsOn(syncPbrTextures)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.2")
}
