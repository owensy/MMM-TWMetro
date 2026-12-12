# MMM-TWMetro

[![MagicMirror² Module](https://img.shields.io/badge/MagicMirror%C2%B2-Module-blue)](https://github.com/MagicMirrorOrg/MagicMirror)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

A MagicMirror² module that shows the next Tyne and Wear Metro trains at your station, for each platform, with Nexus service alerts scrolling underneath.

![MMM-TWMetro](screenshots/MMM-TWMetro.png)

## Features

- **Live trains per platform:** the next trains heading each way from your station, with destination, where each train was last seen, and minutes until it arrives (or "Due").
- **Line colours:** Green line trains (Airport / South Hylton) and Yellow line trains are coloured to match.
- **Service alerts:** any Nexus alert for your station scrolls along the bottom.
- **Night mode:** shows "End of service" between 1am and 5am instead of a warning.
- **No API key needed.**

## How it works

The module reads the same public feeds as Nexus's [live Metro map](https://metro-rti.nexus.org.uk/MapEmbedded): where each train was last seen and where it is going. It works out how many stops away each train is and estimates the wait at about 2.5 minutes per stop. Times are estimates, not official departure times.

This module is not made by or affiliated with Nexus.

## Installation

```bash
cd ~/MagicMirror/modules && git clone https://github.com/owensy/MMM-TWMetro.git && cd MMM-TWMetro && npm install
```

Requires Node.js 18 or newer (any current MagicMirror² install).

## Update

```bash
cd ~/MagicMirror/modules/MMM-TWMetro && git pull && npm install
```

## Configuration

Add this to the modules array in `config/config.js`:

```javascript
{
    module: "MMM-TWMetro",
    position: "bottom_left",
    config: {
        stationName: "Hebburn",
        platforms: [1, 2],
        maxEntries: 3
    }
},
```

## Configuration options

| Option | Default | Description |
| :--- | :--- | :--- |
| `stationName` | `"Hebburn"` | Your station's name as it appears on the Metro map, e.g. `"Central Station"`, `"Haymarket"`, `"St James"`. |
| `platforms` | `[1, 2]` | Which directions to show. `1` = towards South Shields / South Hylton, `2` = towards Airport / St James. Use `[1]` or `[2]` for one only. |
| `maxEntries` | `3` | Trains shown per platform. |
| `updateInterval` | `60000` | How often to refresh, in milliseconds. Please don't set this below 30 seconds. |
| `useNexusFonts` | `false` | Use the Nexus Calvert typeface and Metro icons (see below). |

You can add the module more than once to show several stations.

## Optional: Nexus fonts

For the look of the real station displays, put your own copies of `Calvert-MT.woff` and `TW-Metro-Icons.woff` in a `fonts` folder inside the module and set `useNexusFonts: true`. These fonts aren't included: Calvert is a commercial typeface and the icon font belongs to Nexus. Without them the module uses Roboto Condensed and MagicMirror's built-in icons.

## Limitations

- Covers the Yellow and Green line stations. Wait times are estimated from the train's last reported station.
- If Nexus changes its live map feeds, the module may stop working until it's updated.

## Credits

Based on [MMM-NexusMetroRTI](https://github.com/jcktwd/MMM-NexusMetroRTI) by [jcktwd](https://github.com/jcktwd) (MIT). That module used Nexus's times API, which now needs authorisation; MMM-TWMetro was reworked to use the public live map feeds instead, and adds both platforms, Green line support, service alerts and night mode.

## License

MIT. See [LICENSE](LICENSE). Includes code from MMM-NexusMetroRTI, © 2024 jcktwd, under the MIT License.
