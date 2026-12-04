# MCR Mahjong Scorekeeper

[简体中文](README.md) · **English**

A scorekeeper for four-player Mahjong Competition Rules (MCR) matches on Android and WeChat Mini Program. Enter the result of each hand to track points, running totals, and player rankings.

[Use the scorekeeper](#use-the-scorekeeper) · [Build and run](#build-and-run) · [Project layout](#project-layout) · [Data and tests](#data-and-tests)

## Use the scorekeeper

1. Select **New match**, enter four player names, and select **Start**.
2. Open the next hand to record a discard win, a self-draw, or a draw. For a winning hand, enter the fan total or select patterns. Add individual point adjustments if needed.
3. Review hand scores and running totals on the scoreboard. The match finishes after 16 hands. Open **Match history** to resume an unfinished match or view a completed one.

The scoreboard shows shared ranks for ties and includes a **Chase** view for comparing point gaps between players. When a hand has several fan notes, each appears on its own line. Use the **English / 中文** button below **Match history** to switch languages.

## Build and run

Run these commands from the repository root. The shared interface builds and tests use Node.js and npm and have been verified with Node.js 24.

| Target | Build command | Output |
| --- | --- | --- |
| Android debug build (Windows) | `.\gradlew.bat :app:assembleDebug` | `app/build/outputs/apk/debug/app-debug.apk` |
| WeChat Mini Program | `npm --prefix h5 run build:mp-weixin` | `h5/dist/build/mp-weixin/` |
| H5 | `npm --prefix h5 run build:h5` | `h5/dist/build/h5/` |

### Android

Open the repository root in Android Studio, install Android SDK Platform 37, and sync Gradle. Run the `app` configuration on a device or emulator with API level 26 or newer. The project configures a JetBrains JDK 25 Gradle daemon and a Java 17 compilation toolchain.

Gradle installs the JavaScript dependencies and bundles the compiled interface in the APK. The Android app serves those assets locally in a WebView. On macOS or Linux, build the debug APK with `./gradlew :app:assembleDebug`.

### WeChat Mini Program

```powershell
npm --prefix h5 ci
npm --prefix h5 run build:mp-weixin
```

Import `h5/dist/build/mp-weixin/` in WeChat DevTools. The checked-in manifest uses the guest AppID. Use your own AppID when setting up a registered Mini Program project.

### Browser development

```powershell
npm --prefix h5 ci
npm --prefix h5 run dev:h5
```

Open the local URL printed by the development server.

## Project layout

| Path | Contents |
| --- | --- |
| [`app/`](app/) | Android app and WebView entry point |
| [`h5/src/pages/`](h5/src/pages/) and [`h5/src/components/`](h5/src/components/) | Shared Vue and uni-app interface |
| [`h5/src/core/`](h5/src/core/) | Match data model, hand settlement, totals, and rankings |
| [`h5/src/adapters/`](h5/src/adapters/) | Platform storage, navigation, feedback, and language preferences |
| [`h5/packages/rules-core/`](h5/packages/rules-core/) | Hand analysis library with its own tests |

## Data and tests

Match names, player names, scores, and language preferences are saved by the current client. Android, WeChat, and the browser each have a separate match history. The repository tests use fictional players, hand-built tile sets, and simulated storage.

Run the type check and scoreboard tests after installing the H5 dependencies.

```powershell
npm --prefix h5 run typecheck
npm --prefix h5 run test:matches
```

The hand analysis library tests can also run on their own.

```powershell
npm --prefix h5/packages/rules-core ci
npm --prefix h5/packages/rules-core test
```

The interface uses [Master Icons](https://github.com/master-co/icons). [Icon license notices](h5/src/static/master-icons-LICENSE.txt)
