# MCR Mahjong Scorekeeper

[简体中文](README.md) · **English**

A bilingual Android scorekeeper for four-player Mahjong Competition Rules (MCR) matches. Record discard wins, self-draws, and draws across 16 hands. The scoreboard tracks totals and rankings, and **Chase** shows how many fan each player needs to overtake a rival.

[Download the Android debug build](https://github.com/JackieWang61916/mahjong-scorekeeper/releases) · Android 8.0 or later · Matches are saved on your device

[Use the scorekeeper](#use-the-scorekeeper) · [Build and run](#build-and-run) · [Project layout](#project-layout) · [Data and tests](#data-and-tests)

## Android v0.1.5

Open **Penalties** in the hand editor. Choose the ruling, select the penalized player, and enter four signed integers in the displayed player order. Use **+/−** to switch signs. All four amounts start at zero. No distribution or zero-sum rule is applied. Keeping all four at zero only bars the selected player from winning this hand. They can still deal in.

**Save draft** keeps your changes on the device without counting a hand or changing confirmed totals. Add a separate entry for each penalized player. Editing replaces that player's entry. Undo removes only its four changes.

Confirm the hand to settle play points, manual adjustments, and penalties. A draw still counts adjustments and penalties. Tap a recorded hand or score to review the breakdown and each ruling. Confirming a correction recalculates subsequent totals and ranks while preserving the original end time.

## Android v0.1.4

Digits in scores, input fields, chase calculations, match history, and timestamps use a Roman serif typeface. The app uses Times New Roman or Noto Serif when available on the device. Chinese and English labels keep their original styling. Hand scores and running totals use centered, tabular digits, with bold text for the totals.

## Android v0.1.3

- **Scoreboard** — Seat rotations and long scores fit the existing grid. Two or three Chinese fan notes in a cell share one font size, with one note per line.
- **Score entry** — Confirming a score immediately after typing now saves the last digit.
- **Match history** — The list renders cards near the viewport and restores your position when you return. If a saved archive cannot be read or parsed, the app stops the write to protect existing records.

## Use the scorekeeper

1. Select **New match**, enter four player names, and select **Start**.
2. Open the next hand to record a discard win, a self-draw, or a draw. For a winning hand, enter the fan total or select patterns. Add individual point adjustments if needed.
3. Review hand scores and running totals on the scoreboard. The match finishes after 16 hands. Open **Match history** to resume an unfinished match or view a completed one.

The scoreboard shows shared ranks for ties and includes a **Chase** view for comparing point gaps between players. When a hand has several fan notes, each appears on its own line. Use the **English / 中文** button below **Match history** to switch languages.

## Build and run

This repository maintains the Android app only. The APK bundles the interface from `h5/` and loads it locally in an Android WebView. The app version is defined in `app/build.gradle.kts`.

### Build the APK

Open the repository root in Android Studio and install Android SDK Platform 37. Gradle uses a JetBrains JDK 25 daemon and a Java 17 compilation toolchain. The interface build requires Node.js and npm and has been tested with Node.js 24.

From the repository root, run the command for your system. Gradle installs the locked dependencies, builds the interface in `app/build/generated/androidH5/`, and packages it into the APK.

| System | Build command |
| --- | --- |
| Windows | `.\gradlew.bat :app:assembleDebug` |
| macOS / Linux | `./gradlew :app:assembleDebug` |

The debug APK is at `app/build/outputs/apk/debug/app-debug.apk`. You can also run the `app` configuration in Android Studio on a device or emulator with Android 8.0 (API 26) or later.

### Preview the scoreboard locally

```bash
npm --prefix h5 ci
npm --prefix h5 run dev:h5
```

Open the URL printed in the terminal. The browser preview and the Android app use separate local storage.

## Project layout

| Path | Contents |
| --- | --- |
| [`app/`](app/) | Android app and WebView entry point |
| [`h5/src/pages/`](h5/src/pages/) and [`h5/src/components/`](h5/src/components/) | Vue and uni-app interface for the WebView |
| [`h5/src/core/`](h5/src/core/) | Match data model, hand settlement, totals, and rankings |
| [`h5/src/android/`](h5/src/android/) | Android input, history rendering, and archive validation |
| [`h5/src/adapters/`](h5/src/adapters/) | Platform storage, navigation, feedback, and language preferences |
| [`h5/packages/rules-core/`](h5/packages/rules-core/) | Hand analysis library with its own tests |

## Data and tests

Match names, player names, scores, and language preferences stay on the device. The app does not sync matches across devices. The repository tests use fictional players, hand-built tile sets, and simulated storage.

After installing the H5 dependencies, run the type check and the scoring, input, storage, and history tests.

```powershell
npm --prefix h5 run typecheck
npm --prefix h5 run test:android
```

The hand analysis library tests can also run on their own.

```powershell
npm --prefix h5/packages/rules-core ci
npm --prefix h5/packages/rules-core test
```

The interface uses [Master Icons](https://github.com/master-co/icons). [Icon license notices](h5/src/static/master-icons-LICENSE.txt)
