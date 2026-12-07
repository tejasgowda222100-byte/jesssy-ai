plugins {
    id("com.android.application")
}

android {
    namespace = "com.ubintze.jessyai"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.ubintze.jessyai"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"933755775515-kf7oo2mjm4er3udtnmadalh1npsrh585.apps.googleusercontent.com\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.2.1")
}
