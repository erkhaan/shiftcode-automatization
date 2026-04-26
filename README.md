# SHiFT Code Automatization

This project contains a Tampermonkey userscript that automates the redemption of SHiFT codes on the Gearbox SHiFT website (https://shift.gearboxsoftware.com/). SHiFT codes are used for Borderlands and other Gearbox games to unlock golden keys, skins, and other content.

## Features

- **Multi-Platform Support**: Automatically handles codes that can be redeemed on multiple platforms (PC, Xbox, PlayStation, etc.).
- **Progress Persistence**: Remembers the current code and platform across page reloads, so you don't lose progress.
- **User Interface**: Provides an on-page UI with start/pause buttons, progress display, and a status table for all codes.
- **Error Handling**: Detects expired, invalid, already used, or non-existent codes and skips them automatically.
- **Loop Fix**: Reloads after a "code does not exist" error to prevent infinite retry loops.
- **Manual Controls**: Allows pausing, skipping current code, or resetting progress.

## Installation

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension for your browser (Chrome, Firefox, Safari, etc.).

2. Open Tampermonkey and create a new script.

3. Copy the contents of `script.js` and paste it into the new script.

4. Save the script.

## Usage

1. Edit the `CODES` array in the script with your SHiFT codes. Replace the placeholder codes with your actual ones.

   ```javascript
   const CODES = [
       "YOUR-CODE-1",
       "YOUR-CODE-2",
       // Add more codes here
   ];
   ```

2. Navigate to [https://shift.gearboxsoftware.com/](https://shift.gearboxsoftware.com/) in your browser.

3. Log in to your SHiFT account if not already logged in.

4. The script's UI panel will appear in the top-right corner of the page.

5. Click the **▶ Старт** (Start) button to begin the automation.

6. The script will:
   - Enter each code in sequence.
   - Detect the number of available platforms for each code.
   - Click the redeem button for each platform one by one.
   - Handle page reloads automatically and continue from where it left off.

7. Monitor the progress in the UI panel. It shows the current code and platform being processed.

8. If needed, use the **⏸ Пауза** (Pause) button to stop, **⏩ Пропустить код** (Skip Code) to skip the current code, or **↻ Сброс прогресса** (Reset Progress) to start over.

## Important Notes

- Ensure you have the necessary games installed and linked to your SHiFT account for platform-specific redemptions.
- The script may require launching a SHiFT-enabled game if prompted by the website.
- Codes that are expired, invalid, or already fully redeemed will be automatically skipped.
- The script uses browser storage (via Tampermonkey's GM_setValue/GM_getValue) to save progress.

## Version

Current version: 30.1

## License

This script is provided as-is for personal use. Please use responsibly and in accordance with Gearbox's terms of service.