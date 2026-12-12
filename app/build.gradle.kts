import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) {
        keystorePropsFile.inputStream().use { load(it) }
    }
}

fun resolveReleaseSigningValue(propKey: String, envKey: String): String? =
    keystoreProps.getProperty(propKey)?.takeIf { it.isNotBlank() }
        ?: System.getenv(envKey)?.takeIf { it.isNotBlank() }

val releaseStorePath = resolveReleaseSigningValue("storeFile", "MORYONGO_KEYSTORE_PATH")
val releaseStorePassword = resolveReleaseSigningValue("storePassword", "MORYONGO_KEYSTORE_PASSWORD")
val releaseKeyAlias = resolveReleaseSigningValue("keyAlias", "MORYONGO_KEY_ALIAS")
val releaseKeyPassword = resolveReleaseSigningValue("keyPassword", "MORYONGO_KEY_PASSWORD")
val hasCustomReleaseKeystore =
    releaseStorePath != null &&
        file(releaseStorePath).exists() &&
        releaseStorePassword != null &&
        releaseKeyAlias != null &&
        releaseKeyPassword != null
val hasInjectedReleaseSigning = project.hasProperty("android.injected.signing.store.file")
val isCiBuild = System.getenv("CI") == "true"

android {
    namespace = "com.example"
    compileSdk = 36

    defaultConfig {
        applicationId = "moryonGoPh.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 6
        versionName = "2.7"
    }

    signingConfigs {
        if (hasCustomReleaseKeystore) {
            create("release") {
                storeFile = file(releaseStorePath!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            isDebuggable = false
            if (hasCustomReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            } else if (isCiBuild && !hasInjectedReleaseSigning) {
                signingConfig = signingConfigs.getByName("debug")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    bundle {
        language {
            enableSplit = true
        }
        density {
            enableSplit = true
        }
        abi {
            enableSplit = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.google.identity.googleid)
}
