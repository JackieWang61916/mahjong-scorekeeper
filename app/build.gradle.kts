plugins {
  alias(libs.plugins.android.application)
}

val h5Project = rootProject.layout.projectDirectory.dir("h5")
val h5Dist = h5Project.dir("dist/build/h5")
val npmCommand = if (System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
  listOf("cmd.exe", "/d", "/c", "npm.cmd")
} else {
  listOf("npm")
}

android {
  sourceSets.getByName("main").assets.setSrcDirs(listOf(h5Dist))
  namespace = "com.example.mcrmahjong"
  compileSdk = 37

  defaultConfig {
    applicationId = "com.example.mcrmahjong"
    minSdk = 26
    targetSdk = 37
    versionCode = 1
    versionName = "0.1.0"
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      proguardFiles(
        getDefaultProguardFile("proguard-android-optimize.txt"),
        "proguard-rules.pro",
      )
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    buildConfig = false
  }
}

kotlin {
  jvmToolchain(17)
}

dependencies {
  implementation("androidx.webkit:webkit:1.14.0")
}

val installH5Dependencies by tasks.registering(Exec::class) {
  workingDir(h5Project)
  commandLine(npmCommand + listOf("ci", "--prefer-offline", "--no-audit", "--no-fund"))
  inputs.files(h5Project.file("package.json"), h5Project.file("package-lock.json"))
  outputs.file(h5Project.file("node_modules/.package-lock.json"))
}

val buildH5 by tasks.registering(Exec::class) {
  dependsOn(installH5Dependencies)
  workingDir(h5Project)
  commandLine(npmCommand + listOf("run", "build:h5"))
  inputs.dir(h5Project.dir("src"))
  inputs.files(
    h5Project.file("index.html"),
    h5Project.file("package.json"),
    h5Project.file("package-lock.json"),
    h5Project.file("tsconfig.json"),
    h5Project.file("vite.config.ts"),
  )
  outputs.dir(h5Dist)
}

tasks.named("preBuild").configure {
  dependsOn(buildH5)
}
