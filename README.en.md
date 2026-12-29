# MCR Mahjong Scorekeeper

[简体中文](README.md) · **English**

Score a four-player Mahjong Competition Rules (MCR) match on one Android device. See all four players’ scores, running totals and ranks across 16 hands. The app works offline in English and Simplified Chinese, with no account required.

[**Download the v0.1.8 debug APK**](https://github.com/JackieWang61916/mahjong-scorekeeper/releases/download/v0.1.8/mahjong-v0.1.8-debug.apk) · Android 8.0 or later · 1.70 MiB · [Release notes](https://github.com/JackieWang61916/mahjong-scorekeeper/releases/tag/v0.1.8) · [Changelog](CHANGELOG.en.md)

To upgrade from this repository’s v0.1.4, install the APK over the existing app. Do not uninstall or clear its data first. If your build supports export, back up important games before upgrading.

## Scoring and review

<table>
  <tr>
    <th width="35%">Scoreboard</th>
    <th width="34%">Fan selection</th>
    <th width="31%">Player statistics</th>
  </tr>
  <tr>
    <td width="35%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/en-scoreboard.png"><img src="docs/screenshots/v0.1.8/en-scoreboard.png" alt="Scores, totals and rankings across 16 hands" width="100%"></a></td>
    <td width="34%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/en-fan-check.png"><img src="docs/screenshots/v0.1.8/en-fan-check.png" alt="Upper Tiles and Upper Four selected, with one excluded for a total of 24 fan" width="100%"></a></td>
    <td width="31%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/en-player-stats.png"><img src="docs/screenshots/v0.1.8/en-player-stats.png" alt="Placements, win rate, fan frequency and head-to-head results" width="100%"></a></td>
  </tr>
</table>

**Start a match.** Choose **New match**, enter the four names and select **Start**. Use different player IDs for namesakes. Keep the same ID when renaming a player.

**Record a hand.** Select the winner and the player who dealt in. For a self-draw, choose the winner twice. Enter the fan total directly or choose from 82 tags. Crossed-out tags remain in the notes. For example, Upper Tiles and Upper Four together count as 24 fan.

**Confirm the score.** Tap a recorded hand to review play points, adjustments and individual penalties. Correcting an earlier hand updates later totals and rankings. **Chase** shows the fan needed to overtake another player by self-draw or discard win.

<table>
  <tr>
    <th width="33%">Hand details</th>
    <th width="33%">Score trend</th>
    <th width="34%">Import preview</th>
  </tr>
  <tr>
    <td width="33%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/en-penalties.png"><img src="docs/screenshots/v0.1.8/en-penalties.png" alt="Play points, adjustments and penalties with deductions highlighted in red" width="100%"></a></td>
    <td width="33%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/en-score-trend.png"><img src="docs/screenshots/v0.1.8/en-score-trend.png" alt="Running score for each of the four players after every hand" width="100%"></a></td>
    <td width="34%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/en-restore.png"><img src="docs/screenshots/v0.1.8/en-restore.png" alt="Preview of new matches and duplicates before a JSON import" width="100%"></a></td>
  </tr>
</table>

Screenshots show v0.1.8 on an Android 15 emulator using fictional matches. Select any image to enlarge it.

## What changed in v0.1.8

| Feature | Where to find it |
| --- | --- |
| Score checks and drafts | The editor checks for whole numbers of at least 8 fan and for conflicts between tags and win type. It saves drafts automatically and keeps manual points when a note leaves the subtotal unchanged. |
| Player statistics | Open **History → Stats** and search by name or ID. Compare average scores, first-place finishes, streaks, win rates, deal-ins, common patterns and head-to-head results. |
| Score trends | Select **More → Score trend** beside a game. Step through hands or tap a player to highlight one line. |
| Filters and Excel | Filter by player, game name, creation date or status. Export one match, the filtered results or all games. Workbooks separate counted and excluded tags and include player stats, match results and fan frequency. |
| Backup and recovery | Open **History → Data** to back up all games or preview a JSON import. Existing IDs are skipped. The app keeps five previous versions per game and a recycle bin for deleted matches. |

**Use a JSON backup when moving to another device.** Excel workbooks are for review and analysis. JSON restores current games and drafts. Older versions and recycled games stay on the original device.

[Build and run](#build-and-run) · [Project layout](#project-layout) · [Data and tests](#data-and-tests) · [All releases](https://github.com/JackieWang61916/mahjong-scorekeeper/releases)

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
| [`app/`](app/) | Android app, WebView entry point, file storage, and system document picker |
| [`h5/src/pages/`](h5/src/pages/) and [`h5/src/components/`](h5/src/components/) | Vue and uni-app interface for the WebView |
| [`h5/src/core/`](h5/src/core/) | Match data model, hand settlement, totals, and rankings |
| [`h5/src/android/`](h5/src/android/) | Android input, history rendering, storage migration and validation, and Excel reports |
| [`h5/src/adapters/`](h5/src/adapters/) | Platform storage, navigation, feedback, and language preferences |
| [`h5/packages/rules-core/`](h5/packages/rules-core/) | Fan exclusion rules shared with the hand editor, partial tile recognition and tests |

## Data and tests

The Android app stores UTF-8 JSON files in its private `files/matches/` directory. Filenames combine a sequence number with a digest of the match ID. The search index can be rebuilt. The browser preview uses separate browser storage. The app runs offline and does not sync matches across devices.

If a file cannot be read, the history page flags it and leaves it untouched. You can still open and export individual readable matches. The combined export is disabled to avoid silently omitting records. The repository tests use fictional players, hand-built tile sets, and simulated storage.

After installing the H5 dependencies, run the type check and the scoring, input, storage migration, history, and Excel export tests.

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
