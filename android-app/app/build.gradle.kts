plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Versionsnummer kommt aus android-app/VERSION (z. B. "0.1"), die Build-Nummer aus GitHub Actions.
val versionText = rootProject.file("VERSION").readText().trim()
val buildNummer = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "de.bimundcad.auftragsmanager"
    compileSdk = 35

    defaultConfig {
        applicationId = "de.bimundcad.auftragsmanager"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNummer
        versionName = "$versionText ($buildNummer)"
    }

    signingConfigs {
        create("release") {
            // Schlüssel aus GitHub-Secret (falls eingerichtet), sonst der Test-Schlüssel im Repository.
            val pfad = System.getenv("KEYSTORE_PFAD") ?: rootProject.file("signatur/test.jks").path
            storeFile = file(pfad)
            storePassword = System.getenv("KEYSTORE_PASSWORT") ?: "auftragsmanager"
            keyAlias = System.getenv("KEY_ALIAS") ?: "auftragsmanager"
            keyPassword = System.getenv("KEY_PASSWORT") ?: "auftragsmanager"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            signingConfig = signingConfigs.getByName("release")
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
        compose = true
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
