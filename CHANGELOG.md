# Changelog

## [1.2.0] - 2026-12-12

- Much better arrival times. Trains are followed along their line using real journey times between stations (learned from the live map as it runs), and the live map's own ETA is used for trains one stop away. Before, every stop counted as 2.5 minutes.
- Trains that turn round at the end of the line now appear on the return platform, e.g. at Hebburn, trains coming back from South Shields towards St James. Before, that platform often showed only one train.
- Works properly at every station: platforms are worked out from each train's direction, including Monument's four platforms, and the "Towards" line shows where each platform's trains go. West Jesmond and Regent Centre were missing and are now included.
- Trains seen at Pelaw Junction are no longer lost.
- "Due" is only shown when a train is actually due.
- Added tests (`npm test`).

## [1.1.0] - 2026-12-12

- First public release.
- Uses Node's built-in `fetch` (no `node-fetch` dependency) and identifies itself honestly to Nexus.
- Shows a message on the mirror if the Nexus live map can't be reached, instead of staying on "Initializing".
- Nexus fonts are now optional (`useNexusFonts`); by default the module uses Roboto Condensed and MagicMirror's built-in Font Awesome icons.
- Quieter logging.

## [1.0.0] - 2026-03-11

- Private version: live departures for Yellow and Green line stations, per platform, with service alerts.
