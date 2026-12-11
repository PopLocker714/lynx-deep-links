plugins {
    id("com.android.library")
}

android {
    namespace = "dev.lynxlab.deeplinks"
    compileSdk = 34

    defaultConfig {
        minSdk = 23
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies {
    compileOnly("org.lynxsdk.lynx:lynx:3.9.0")
    compileOnly("androidx.annotation:annotation:1.1.0")
    testImplementation("junit:junit:4.13.2")
}
