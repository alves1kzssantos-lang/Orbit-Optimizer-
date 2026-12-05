plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.orbit.keys"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.orbit.keys"
        minSdk = 24
        targetSdk = 35
        versionCode = 2
        versionName = "3.0"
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
    implementation(project(":license"))
}
