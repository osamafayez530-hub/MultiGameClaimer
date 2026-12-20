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

This project is not affiliated with or endorsed by any of the stores listed. Store pages change often, so claiming may break without notice. Use it at your own risk and follow each store's terms of service.

## License

Add a license of your choice (for example MIT) by creating a `LICENSE` file.
