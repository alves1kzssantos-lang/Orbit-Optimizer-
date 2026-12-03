plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Chave PRIVADA de assinatura das keys. Vem do segredo ORBIT_SIGNING_KEY do GitHub
// (Settings › Secrets and variables › Actions). Nunca coloque essa chave no código.
val signingKey: String = (System.getenv("ORBIT_SIGNING_KEY") ?: "").trim()

android {
    namespace = "com.orbit.keys"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.orbit.keys"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "SIGNING_KEY", "\"$signingKey\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
}
