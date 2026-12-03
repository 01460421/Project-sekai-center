pluginManagement {
    repositories {
        google()
        // Maven Central 的 Google 鏡像：官方站對大量同時下載會回 429，先走鏡像，再退回官方站
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        // Maven Central 的 Google 鏡像：官方站對大量同時下載會回 429，先走鏡像，再退回官方站
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
rootProject.name = "SekaiCenter"
include(":app")
