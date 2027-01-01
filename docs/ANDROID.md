# The Android app

The same game, inside an app made with Capacitor 9. Nothing is loaded from the internet: the app does not even ask for it.

## Make it
Needs Node 24, Java 21, Rust and the Android SDK (platform 37), or just Android Studio.

    npm ci
    npm run app            # builds the game and copies it into android/
    cd android && ./gradlew assembleDebug

The finished app is `android/app/build/outputs/apk/debug/app-debug.apk`. CI builds it on every pull request; it is kept there for 30 days as `red-clay-run-app`.

## What the app adds to the page
| What | Where |
| --- | --- |
| Whole screen, lying, also beside the camera | `MainActivity.java`, `AndroidManifest.xml` |
| Vibration that follows the truck: stones, digging tyres, an axle near its limit | `src/view/feel.ts` decides, `PhonePlugin.java` shakes |
| Results kept with the app and taken along to a new phone | `store.ts`, `PhonePlugin.java`, `data_extraction_rules.xml` |
| Back button: pause, first screen, away | `main.ts` |
| A call or another app in front pauses the drive at once | `PhonePlugin.java`, `main.ts` |
| Screen stays on while driving | `main.ts` |
| Fewer dots when pictures come late, or when the phone gets hot | `src/view/pace.ts` |

`src/view/phone.ts` is the only file that talks to the app side. In a browser it does the little a page can do.

## Tests
- `tests/phone.test.ts`: what is felt and when, and when the picture gets softer.
- `tests/ui`: the page with a stand-in for the phone.
- `tests/app/drive.mjs`: the real app on a virtual phone, without internet, with the phone's own buttons. CI runs it. A virtual phone that dies halfway (it stops answering altogether) gets a replacement, twice at most, and the test starts again; a step that the app fails is never repeated.

A virtual phone paints without a graphics chip, so it says nothing about smoothness. That has to be measured on a real one: in a test build the pause card shows pictures a second, how many came late, and the sharpness.

## Before the first upload to Google Play
- The app's id `com.rxstack.redclayrun` can never change after the first upload.
- A signing key is needed. It stays out of the repository.
