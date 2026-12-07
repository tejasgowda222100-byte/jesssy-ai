# JESSY AI Android app

This is a standalone Android app shell. It opens the JESSY AI chat inside its own app screen and does not launch Chrome for the chat. An internet connection is required because chat and the AI service run at `https://jesssy-ai.onrender.com`.

## Build in Android Studio

1. Open the `android` folder as a project.
2. Install JDK 17 and Android SDK Platform 36 when Android Studio prompts.
3. Sync with Android Gradle Plugin 9.5.3 and Gradle 9.6.
4. Create a signed Android App Bundle (AAB) from **Build > Generate Signed Bundle / APK**.

The app uses Android Credential Manager for Google account selection, then sends the returned ID token over HTTPS to JESSY's server for verification. The app never receives or stores a Google password. Guest access remains available.

## Google setup needed for Android

The web OAuth client ID is included as public app configuration. In Google Cloud, create an Android OAuth client for package `com.ubintze.jessyai` and add the signing certificate fingerprints for the debug and Play signing keys. Google sign-in will not work in the app until the Android client and the website's authorized origins are configured.

## Play Store publishing

Google requires the Play Console developer-account owner to be at least 18. A parent or guardian who is at least 18 must own the developer account and complete identity verification, app signing, Play declarations, store listing, privacy policy, content rating, and review submission. New apps must target Android 16 (API 36) or higher under the current Play target API rules. This repository contains app source; it does not contain a signed release bundle.
