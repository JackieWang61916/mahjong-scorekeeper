# Android changelog

[Back to the project](README.en.md) · [简体中文](CHANGELOG.md) · [Releases](https://github.com/JackieWang61916/mahjong-scorekeeper/releases)

## Android v0.1.8

The four-player scoreboard keeps its dimensions. The editor validates whole-number fan entries of at least 8 and checks the win type against counted tags. Adding or removing notes without changing the subtotal preserves a manual entry. The editor saves pending changes after a 300 ms pause, on close, and when leaving the app. Confirming a hand commits the score.

Open **History → Stats** to search by name or ID. Select a player for averages, placement, streaks, fan frequencies, penalties and head-to-head comparisons. Open **More → Score trend** on a match to view cumulative points and isolate a player's line. Match averages, first places, streaks and head-to-head results use completed matches. Tied leaders share first. Win and deal-in rates use all confirmed hands. Self-draw rate uses winning hands.

Names in old records are grouped by their original spelling. Use **Edit** to assign IDs to different people with the same name or retain an ID when renaming. Players with identical names at the same table require different IDs and are distinguished by starting seat.

History loads 32 games at a time. Filter by player, match name, creation date (UTC+8) or status. **Data** backs up all current games and drafts and imports a single game or an archive. Review the preview before importing. Existing game IDs are skipped. Interrupted imports can be retried. The import limit is 32 × 1024 × 1024 UTF-16 code units.

**More → Saved versions** keeps five prior versions per match. Restoring creates a checkpoint first. **Data → Recycle bin** restores removed games. Older versions and recycled games stay in app storage and are excluded from exported archives. Back up outside the app before uninstalling. Excel exports support current filters and include **Player stats**, **Match results**, **Fan frequency** and separate counted and excluded tags. Earlier records show estimates without changing confirmed points.

## Android v0.1.7

The hand editor supports 82 fan tags. Dark tags count toward the subtotal. Crossed-out tags stay in the notes. Removing a higher pattern restores any eligible tags. Suggested points start at 8 fan before flowers.

Upper Tiles with Upper Four and Lower Tiles with Lower Four each score 24 fan. Removing the higher tag restores the selected 12-fan tag. Between Pure Triple Chow and Pure Shifted Pungs, the app uses the compatible combination with the higher subtotal. The first selection breaks a tie.

Tap **Details** to review the calculation. **Options** appears when the tags need more information. You can set the flower count, distinguish a win on flower replacement from one on a kong, specify the Nine Gates winning tile, identify a separate terminal or honor pung, or set the number of chows and wait type. A flower tag starts at one flower. The pairwise chow limit assumes four chows unless you select three. Nine Gates adds one terminal pung only for a winning 2, 5, or 8.

Previously confirmed scores and manual entries are preserved. Changing tags or conditions recalculates the suggestion. To apply it to a past hand, open the details, choose **Edit hand**, open **Details** or **Options**, apply the suggested value, and confirm. The picker scores the supplied tags and conditions without validating a complete hand.

## Android v0.1.6

The app saves each match in its own JSON file. On the first launch after an upgrade, it validates the previous archive and verifies every new file before switching to the new directory. The old archive remains a read-only snapshot. Editing or deleting a match affects only its own file.

In **Match history**, tap **Export** beside a match to save an Excel workbook (.xlsx) or a JSON file. Select **Export all to Excel** to combine all matches in one workbook. Choose a destination in the Android document picker.

The history controls and export menu use neutral shades of gray. The workbook contains Summary, Scoreboard, Details, and Penalties. An optional Drafts sheet keeps unconfirmed hands separate from totals. Sheets use white backgrounds, light gray headers, and red for negative penalty amounts only. Ordinary losses, adjustments, and running totals stay dark. The app also highlights negative penalties in red during entry and review.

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
