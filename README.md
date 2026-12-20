# MultiGame Claimer

A Chrome extension (Manifest V3) that tracks free and 100%-off PC game offers across multiple stores, lets you search and filter them, and can claim them for you while you're logged in.

## Features

- **Multi-store offers:** Epic Games, Steam, GOG, itch.io, IndiGala, Microsoft Store, Fanatical, Amazon Luna and Ubisoft Store, plus GamerPower as an extra source.
- **Temporary and permanent freebies:** see time-limited 100% OFF giveaways as well as permanently free / free-to-play games.
- **Search and filters:** search by title, tags, developer or publisher; filter by store, genre and rating; sort by ending soon, price and more.
- **Claiming:** claim individual games or use Claim All. A "List only, don't claim" mode is available if you just want to browse.
- **Claim rules:** limit claiming to temporary 100% OFF offers and set a minimum rating.
- **Recommendations, wishlist, comparison:** personalized suggestions, a saved wishlist, and side-by-side comparison of up to three games.
- **Price history and dashboard:** deal timeline and a stats dashboard for your claimed games.
- **Scheduled checks:** automatic refresh every 30 minutes up to several hours (configurable).
- **Backup and sync:** local profiles, backup and restore.

## Install (from source)

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome (or any Chromium browser).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the project folder (the one containing `manifest.json`).
5. Pin the extension and click its icon to open the popup.

## Usage

- Log in to the stores you want to claim from in your browser. The popup shows your login status per store.
- Open **Settings** to choose which stores to check, which game types to skip, and how often to refresh.
- Use the **Games** tab to browse and claim offers.

## Permissions

| Permission | Why |
|---|---|
| `storage` | Save settings, wishlist and history locally |
| `alarms` | Run scheduled offer checks |
| `cookies` | Detect whether you're logged in to each store |
| `scripting` | Run the claim steps on store pages |
| Host permissions | Fetch offers from and claim on the supported stores |

All data stays in your browser. The extension doesn't collect or send personal data to any server of its own.

## Project structure

```
MultiGameClaimer/
├── manifest.json
├── assets/        # icons
├── background/    # service worker and claim runner
├── services/      # store sources and IndexedDB storage
├── popup/         # main UI
├── dashboard/     # stats dashboard
├── claimed/       # claimed games page
└── options/       # options page
```

## Disclaimer

**Please read before using.**

- **Not affiliated:** This project is an independent, open-source tool. It is not affiliated with, endorsed by, or sponsored by Epic Games, Valve (Steam), GOG, itch.io, IndieGala, Microsoft, Fanatical, Amazon, Ubisoft, or any other store. All trademarks and logos belong to their respective owners.
- **Account risk:** Stores may restrict or prohibit automated access in their terms of service, and these terms can change at any time. Using this extension, especially its automatic claiming, may violate a store's terms and could lead to warnings, restrictions, or suspension of your account. You are responsible for reading and following the terms of every store you use. If you're unsure, use the **List only, don't claim** mode, or avoid using the extension on accounts that matter to you.
- **No guarantees:** Store pages change often, so features may stop working without notice. The software is provided "as is", without warranty of any kind (see the [LICENSE](LICENSE)).
- **Only legitimate offers:** The extension is meant only to find and claim offers that stores give away for free. It doesn't bypass payments, DRM, or CAPTCHAs, and it must not be used for that.
- **Privacy:** The extension runs in your browser and stores its data locally. It doesn't send your data to any server of its own. It uses your existing logged-in sessions with the stores, and it never asks for your passwords.
- **Use at your own risk:** The author is not responsible for any loss, damage, or account action resulting from the use of this software.
## License

This project is licensed under the [MIT License](LICENSE).

## Optional notifications and regions

Enable wishlist desktop notifications in Settings. Chrome asks for the optional
notification permission at that point. Alerts require a saved game with a known
original price and a zero current price. Alerts are deduplicated locally.

The region setting controls Epic and Steam requests. Other sources retain their
own catalogs and availability rules. Store Compare shows recorded currencies
without converting them. Automation includes a preliminary eligibility preview.

## Development and releases

Run `node scripts/validate.js` and `node --test` from the project root using
Node.js 22 or later. The validation workflow runs on pull requests and pushes
to main. Publishing a GitHub release builds and attaches an extension ZIP
after validation succeeds.
