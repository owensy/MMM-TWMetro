# Changelog

## [1.1.0] - 2026-12-12

- First public release.
- Uses Node's built-in `fetch` (no `node-fetch` dependency) and identifies itself honestly to Nexus.
- Shows a message on the mirror if the Nexus live map can't be reached, instead of staying on "Initializing".
- Nexus fonts are now optional (`useNexusFonts`); by default the module uses Roboto Condensed and MagicMirror's built-in Font Awesome icons.
- Quieter logging.

## [1.0.0] - 2026-03-11

- Private version: live departures for Yellow and Green line stations, per platform, with service alerts.
