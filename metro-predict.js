/* MMM-TWMetro - Copyright (C) 2026 Owensy. MIT License.
 *
 * Works out arrivals at a station from the Nexus live map
 * (https://metro-rti.nexus.org.uk/api/geo/traindirections.kml).
 *
 * The live map lists every train with where it was last seen
 * ("Departed Hebburn platform 2 at 15:58"), its destination and an ETA for one
 * nearby station. It has no departure boards, so arrivals further ahead are
 * worked out by following each train along its line, adding the usual time
 * between stations (learned from the live map as it runs), and assuming trains
 * turn round at the end of the line and come back.
 *
 * Times are handled as minutes since midnight, UK time, like the feed.
 * Same approach as the ha-twmetro Home Assistant integration.
 */
"use strict";

// Each line in its "forward" direction. Trains running forward use platform 1
// (platform 3 at Monument's low level); the other way, platform 2 (or 4).
const LINES = {
    Green: [
        "Airport", "Callerton Parkway", "Bank Foot", "Kingston Park", "Fawdon",
        "Wansbeck Road", "Regent Centre", "South Gosforth", "Ilford Road",
        "West Jesmond", "Jesmond", "Haymarket", "Monument", "Central Station",
        "Gateshead", "Gateshead Stadium", "Felling", "Heworth", "Pelaw",
        "Fellgate", "Brockley Whins", "East Boldon", "Seaburn",
        "Stadium of Light", "St Peter's", "Sunderland", "Park Lane",
        "University", "Millfield", "Pallion", "South Hylton"
    ],
    Yellow: [
        "St James", "Monument", "Manors", "Byker", "Chillingham Road",
        "Walkergate", "Wallsend", "Hadrian Road", "Howdon", "Percy Main",
        "Meadow Well", "North Shields", "Tynemouth", "Cullercoats",
        "Whitley Bay", "Monkseaton", "West Monkseaton", "Shiremoor",
        "Northumberland Park", "Palmersville", "Benton", "Four Lane Ends",
        "Longbenton", "South Gosforth", "Ilford Road", "West Jesmond",
        "Jesmond", "Haymarket", "Monument", "Central Station", "Gateshead",
        "Gateshead Stadium", "Felling", "Heworth", "Pelaw", "Hebburn",
        "Jarrow", "Bede", "Simonside", "Tyne Dock", "Chichester",
        "South Shields"
    ]
};

// Typical minutes from arriving at one station to arriving at the next.
const HOP_TABLE = [
    ["Airport", "Callerton Parkway", 3.6],
    ["Callerton Parkway", "Bank Foot", 3.3],
    ["Bank Foot", "Kingston Park", 2.0],
    ["Kingston Park", "Fawdon", 2.6],
    ["Fawdon", "Wansbeck Road", 1.6],
    ["Wansbeck Road", "Regent Centre", 2.1],
    ["Regent Centre", "South Gosforth", 2.2],
    ["South Gosforth", "Ilford Road", 2.3],
    ["Ilford Road", "West Jesmond", 1.7],
    ["West Jesmond", "Jesmond", 2.7],
    ["Jesmond", "Haymarket", 2.0],
    ["Haymarket", "Monument", 1.7],
    ["Monument", "Central Station", 1.6],
    ["Central Station", "Gateshead", 2.5],
    ["Gateshead", "Gateshead Stadium", 2.2],
    ["Gateshead Stadium", "Felling", 2.1],
    ["Felling", "Heworth", 2.0],
    ["Heworth", "Pelaw", 1.7],
    ["Pelaw", "Fellgate", 3.7],
    ["Fellgate", "Brockley Whins", 2.3],
    ["Brockley Whins", "East Boldon", 3.4],
    ["East Boldon", "Seaburn", 3.4],
    ["Seaburn", "Stadium of Light", 2.1],
    ["Stadium of Light", "St Peter's", 1.8],
    ["St Peter's", "Sunderland", 1.9],
    ["Sunderland", "Park Lane", 1.7],
    ["Park Lane", "University", 1.8],
    ["University", "Millfield", 1.6],
    ["Millfield", "Pallion", 2.2],
    ["Pallion", "South Hylton", 3.0],
    ["St James", "Monument", 1.8],
    ["Monument", "Manors", 1.8],
    ["Manors", "Byker", 2.7],
    ["Byker", "Chillingham Road", 2.4],
    ["Chillingham Road", "Walkergate", 1.8],
    ["Walkergate", "Wallsend", 2.4],
    ["Wallsend", "Hadrian Road", 2.2],
    ["Hadrian Road", "Howdon", 2.8],
    ["Howdon", "Percy Main", 2.4],
    ["Percy Main", "Meadow Well", 1.5],
    ["Meadow Well", "North Shields", 2.4],
    ["North Shields", "Tynemouth", 2.7],
    ["Tynemouth", "Cullercoats", 2.9],
    ["Cullercoats", "Whitley Bay", 1.6],
    ["Whitley Bay", "Monkseaton", 2.1],
    ["Monkseaton", "West Monkseaton", 2.1],
    ["West Monkseaton", "Shiremoor", 2.9],
    ["Shiremoor", "Northumberland Park", 2.2],
    ["Northumberland Park", "Palmersville", 2.7],
    ["Palmersville", "Benton", 2.4],
    ["Benton", "Four Lane Ends", 2.0],
    ["Four Lane Ends", "Longbenton", 1.8],
    ["Longbenton", "South Gosforth", 2.2],
    ["Pelaw", "Hebburn", 3.6],
    ["Hebburn", "Jarrow", 2.9],
    ["Jarrow", "Bede", 2.5],
    ["Bede", "Simonside", 2.0],
    ["Simonside", "Tyne Dock", 2.1],
    ["Tyne Dock", "Chichester", 4.0],
    ["Chichester", "South Shields", 2.9],
];

const DEFAULT_HOP = 2.0;
const TURNAROUND = 6.0;
const HORIZON = 90;

const ALL_STATIONS = [...new Set(Object.values(LINES).flat())].sort();
const BY_LENGTH = [...ALL_STATIONS].sort((a, b) => b.length - a.length);
const LINE_ENDS = new Set(Object.values(LINES).flatMap((s) => [s[0], s[s.length - 1]]));
const HOP_MINUTES = new Map();
for (const [a, b, m] of HOP_TABLE) {
    HOP_MINUTES.set(a + "|" + b, m);
    HOP_MINUTES.set(b + "|" + a, m);
}

function platformFor(line, index, forward) {
    if (line === "Yellow" && index === 1) return forward ? 3 : 4; // Monument low level
    return forward ? 1 : 2;
}

function decode(text) {
    return text
        .replace(/<[^>]+>/g, " ")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, "\"")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}

/** Find a station by name, ignoring case ("hebburn" -> "Hebburn"). */
function findStation(name) {
    const want = String(name || "").trim().toLowerCase().replace(/\./g, "");
    return ALL_STATIONS.find((s) => s.toLowerCase().replace(/\./g, "") === want) || null;
}

function splitLastSeen(text) {
    for (const name of BY_LENGTH) {
        const marker = " " + name + " platform ";
        const pos = text.indexOf(marker);
        if (pos < 0) continue;
        const m = /^(\d+)(?: at (\d{1,2}:\d{2}))?/.exec(text.slice(pos + marker.length));
        return {
            state: text.slice(0, pos).trim(),
            station: name,
            platform: m ? Number(m[1]) : null,
            seenAt: m && m[2] ? m[2] : null
        };
    }
    // Somewhere that isn't a station but is named after one, such as
    // "Approaching Pelaw Junction platform 1": count it as just past it.
    const m = /^(.*?) platform (\d+)(?: at (\d{1,2}:\d{2}))?$/.exec(text);
    if (m) {
        const place = " " + m[1] + " ";
        for (const name of BY_LENGTH) {
            if (place.includes(" " + name + " ")) {
                return { state: "Departed", station: name, platform: Number(m[2]), seenAt: m[3] || null };
            }
        }
    }
    return { state: text, station: null, platform: null, seenAt: null };
}

/** Parse traindirections.kml into trains. */
function parseTrains(kml) {
    const trains = [];
    const placemark = /<Placemark id="([^"]*)">([\s\S]*?)<\/Placemark>/g;
    let pm;
    while ((pm = placemark.exec(kml))) {
        const cdata = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(pm[2]);
        if (!cdata) continue;
        let lastSeen = "", destination = "", etaStation = null, eta = null;
        const cell = /<td data-title="([^"]*)">([\s\S]*?)<\/td>/g;
        let c;
        while ((c = cell.exec(cdata[1]))) {
            const key = decode(c[1]);
            const value = decode(c[2]);
            if (key === "Last seen") lastSeen = value;
            else if (key === "Destination") destination = value;
            else if (key.endsWith(" ETA")) {
                etaStation = key.slice(0, -4);
                eta = value;
            }
        }
        const seen = splitLastSeen(lastSeen);
        if (!seen.station && ALL_STATIONS.includes(etaStation)) {
            // Seen somewhere that isn't a station: treat it as approaching the
            // station it has an ETA for, and let the destination give direction.
            Object.assign(seen, { state: "Approaching", station: etaStation, platform: null });
        }
        trains.push({ number: decode(pm[1]), ...seen, etaStation, eta, destination, lastSeen });
    }
    return trains;
}

/** Minutes since midnight, UK time, for a Date. */
function ukMinutes(date) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    return get("hour") * 60 + get("minute") + get("second") / 60;
}

/** "HH:MM" as minutes, placed within 12 hours of now (handles midnight). */
function clock(value, now) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value || "");
    if (!m) return null;
    let t = Number(m[1]) * 60 + Number(m[2]);
    if (t - now > 720) t -= 1440;
    else if (now - t > 720) t += 1440;
    return t;
}

function adjacent(a, b) {
    return Object.values(LINES).some((seq) =>
        seq.some((s, i) => i + 1 < seq.length && ((s === a && seq[i + 1] === b) || (s === b && seq[i + 1] === a))));
}

/** Keeps a running average of how long each hop really takes. */
class HopLearner {
    constructor() { this.learned = new Map(); }

    minutes(a, b) {
        return this.learned.get(a + "|" + b) ?? HOP_MINUTES.get(a + "|" + b) ?? DEFAULT_HOP;
    }

    observe(trains, now) {
        for (const t of trains) {
            if (t.state !== "Departed" || !t.station || !t.etaStation || !adjacent(t.station, t.etaStation)) continue;
            const dep = clock(t.seenAt, now);
            const arr = clock(t.eta, now);
            if (dep === null || arr === null) continue;
            const mins = arr - dep;
            if (mins < 0.5 || mins > 12) continue;
            const key = t.station + "|" + t.etaStation;
            const sample = mins + 0.4; // ETA is arrival; hops count arrival to arrival
            const old = this.learned.get(key);
            this.learned.set(key, old === undefined ? sample : old * 0.8 + sample * 0.2);
        }
    }
}

function ahead(line, i, forward, station) {
    const seq = LINES[line];
    for (let k = i; forward ? k < seq.length : k >= 0; k += forward ? 1 : -1) {
        if (seq[k] === station) return k;
    }
    return null;
}

/** Where a train is: [line, index, forward] for each reading that fits. */
function positions(train) {
    if (!train.station) return [];
    const found = [];
    for (const [line, seq] of Object.entries(LINES)) {
        seq.forEach((name, i) => {
            if (name !== train.station) return;
            const lowLevel = line === "Yellow" && i === 1;
            if ([3, 4].includes(train.platform) && !lowLevel) return;
            if ([1, 2].includes(train.platform) && lowLevel) return;
            let dirs = [true, false];
            if ([1, 3].includes(train.platform)) dirs = [true];
            else if ([2, 4].includes(train.platform)) dirs = [false];
            for (const forward of dirs) found.push([line, i, forward]);
        });
    }
    if (found.length <= 1) return found;
    // A station on both lines: prefer the line the destination is on, ahead.
    const goingThere = found.filter(([l, i, f]) => ahead(l, i, f, train.destination) !== null);
    if (goingThere.length) return goingThere;
    const onLine = found.filter(([l]) => LINES[l].includes(train.destination));
    return onLine.length ? onLine : found;
}

function walk(train, line, i, forward, station, now, hops) {
    const seq = LINES[line];
    const last = seq.length - 1;
    let step = forward ? 1 : -1;
    const seen = clock(train.seenAt, now);
    let k, t, fromFeedAt = null;

    if (train.state === "Departed") {
        k = i + step;
        if (k < 0 || k > last) return [];
        const eta = train.etaStation === seq[k] ? clock(train.eta, now) : null;
        if (eta !== null) {
            t = eta;
            fromFeedAt = k;
        } else {
            t = Math.max((seen ?? now) + hops.minutes(seq[i], seq[k]) - 0.4, now);
        }
    } else {
        k = i;
        const eta = train.etaStation === seq[k] ? clock(train.eta, now) : null;
        if (train.state === "Approaching") t = eta ?? now + 0.5;
        else t = now; // Arrived, Ready to start, ...: it's there now
        if (eta !== null || train.eta === "Arrived") fromFeedAt = k;
        t = Math.max(t, now);
    }

    let dest = seq.includes(train.destination) ? train.destination : null;
    let heading = train.destination;
    if (dest !== null && dest === seq[k] && (k === 0 || k === last)) {
        // Waiting at the end of the line, still showing the trip it just
        // finished. It's about to head back the other way.
        dest = null;
        heading = forward ? seq[last] : seq[0];
    }
    let stopAt = dest ? ahead(line, k, forward, dest) : null;
    let stops = 0, turned = false;
    const out = [];
    const add = (estimated) => out.push({
        train: train.number, destination: heading, platform: platformFor(line, k, forward),
        line, due: t, estimated, lastSeen: train.lastSeen, stopsAway: stops
    });

    for (;;) {
        if (seq[k] === station && !(k === i && train.state === "Departed")) add(fromFeedAt !== k);
        if (stopAt !== null && k === stopAt && k !== 0 && k !== last) break; // short working ends here
        let next = k + step;
        if (next < 0 || next > last) {
            // End of the line: trains turn round and head back. Follow one turn.
            if (turned) break;
            turned = true;
            forward = !forward;
            step = -step;
            const backTo = dest && dest !== seq[k] ? ahead(line, k + step, forward, dest) : null;
            stopAt = backTo;
            heading = backTo !== null ? seq[backTo] : (forward ? seq[last] : seq[0]);
            t += TURNAROUND;
            if (seq[k] === station) add(true); // leaving from the end of the line, where we are
            next = k + step;
        }
        t += hops.minutes(seq[k], seq[next]);
        k = next;
        stops += 1;
        if (t - now > HORIZON + 1e-6) break;
    }
    return out;
}

/** Predict arrivals at a station, soonest first. "due" and "minutes" are in minutes. */
function predict(trains, station, now, hops) {
    const best = new Map();
    for (const train of trains) {
        if (train.destination === train.station && train.state !== "Departed" && !LINE_ENDS.has(train.station)) {
            continue; // a short working that ends here
        }
        for (const [line, i, forward] of positions(train)) {
            for (const a of walk(train, line, i, forward, station, now, hops)) {
                const key = a.train + "|" + a.platform;
                if (!best.has(key) || a.due < best.get(key).due) best.set(key, a);
            }
        }
    }
    return [...best.values()]
        .filter((a) => a.due - now <= HORIZON + 1e-6)
        .sort((a, b) => a.due - b.due)
        .map((a) => ({ ...a, minutes: Math.max(0, Math.round(a.due - now)) }));
}

/** Platforms at a station that trains arrive at, with where they head. */
function stationPlatforms(station) {
    const platforms = {};
    for (const [line, seq] of Object.entries(LINES)) {
        seq.forEach((name, i) => {
            if (name !== station) return;
            for (const forward of [true, false]) {
                const towards = forward ? seq[seq.length - 1] : seq[0];
                if (towards === station) continue;
                const p = platformFor(line, i, forward);
                platforms[p] = platforms[p] || [];
                if (!platforms[p].includes(towards)) platforms[p].push(towards);
            }
        });
    }
    return platforms;
}

module.exports = { LINES, ALL_STATIONS, HOP_MINUTES, HopLearner, findStation, parseTrains, predict, stationPlatforms, ukMinutes };
