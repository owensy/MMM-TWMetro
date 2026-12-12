const test = require("node:test");
const assert = require("node:assert");
const m = require("../metro-predict");

const placemark = (num, lastSeen, etaStation, eta, destination) =>
    `<Placemark id="${num}"><ExtendedData><Data name="details"><value><![CDATA[<table><tbody><tr>` +
    `<td data-title="Train running number">${num}</td><td data-title="Last seen">${lastSeen}</td>` +
    (etaStation ? `<td data-title="${etaStation} ETA">${eta}</td>` : "") +
    `<td data-title="Destination">${destination}</td></tr></tbody></table>]]></value></Data></ExtendedData></Placemark>`;
const kml = (...marks) => `<?xml version="1.0"?><kml><Document>${marks.join("")}</Document></kml>`;
const NOW = 16 * 60; // 16:00
const run = (marks, station) => m.predict(m.parseTrains(kml(...marks)), station, NOW, new m.HopLearner());

test("parses a train", () => {
    const [t] = m.parseTrains(kml(placemark("123", "Departed Hebburn platform 2 at 15:58", "Pelaw", "16:02", "St James")));
    assert.deepStrictEqual(
        [t.number, t.state, t.station, t.platform, t.seenAt, t.etaStation, t.eta, t.destination],
        ["123", "Departed", "Hebburn", 2, "15:58", "Pelaw", "16:02", "St James"]);
});

test("multi-word state and apostrophes", () => {
    const [t] = m.parseTrains(kml(placemark("1", "Ready to start St Peter&#39;s platform 1 at 15:59", "St Peter&#39;s", "Arrived", "South Hylton")));
    assert.deepStrictEqual([t.state, t.station], ["Ready to start", "St Peter's"]);
});

test("a junction counts as just past the station it's named after", () => {
    const [t] = m.parseTrains(kml(placemark("105", "Approaching Pelaw Junction platform 1 at 16:02", null, null, "South Hylton")));
    assert.deepStrictEqual([t.state, t.station, t.platform], ["Departed", "Pelaw", 1]);
});

test("uses the live map's ETA for the next station", () => {
    const [a] = run([placemark("126", "Approaching Hebburn platform 1 at 15:59", "Hebburn", "16:01", "South Shields")], "Hebburn");
    assert.deepStrictEqual([a.platform, a.minutes, a.estimated], [1, 1, false]);
});

test("follows a train to the end of the line and back", () => {
    const arr = run([placemark("124", "Departed Tyne Dock platform 1 at 15:59", "Chichester", "16:01", "South Shields")], "Hebburn");
    assert.deepStrictEqual(arr.map(a => [a.platform, a.destination, a.estimated]), [[2, "St James", true]]);
});

test("keeps a train waiting at the end of the line with its old destination", () => {
    const arr = run([placemark("126", "Ready to start South Shields platform 2 at 15:59", "South Shields", "Arrived", "South Shields")], "Hebburn");
    assert.deepStrictEqual(arr.map(a => [a.platform, a.destination]), [[2, "St James"]]);
});

test("a short working stops at its destination", () => {
    assert.deepStrictEqual(run([placemark("9", "Departed Felling platform 1 at 15:59", "Heworth", "16:01", "Pelaw")], "Hebburn"), []);
});

test("Monument's low-level platforms", () => {
    const [a] = run([placemark("133", "Departed St James platform 1 at 15:59", "Monument", "16:00", "South Shields")], "Monument");
    assert.strictEqual(a.platform, 3);
});

test("platforms at a station", () => {
    assert.deepStrictEqual(m.stationPlatforms("Hebburn"), { 1: ["South Shields"], 2: ["St James"] });
    assert.deepStrictEqual(Object.keys(m.stationPlatforms("Monument")), ["1", "2", "3", "4"]);
    assert.deepStrictEqual(m.stationPlatforms("Airport"), { 1: ["South Hylton"] });
});

test("station names ignore case and dots", () => {
    assert.strictEqual(m.findStation("hebburn"), "Hebburn");
    assert.strictEqual(m.findStation("St. James"), "St James");
    assert.strictEqual(m.findStation("Nowhere"), null);
});

test("learns hop times", () => {
    const hops = new m.HopLearner();
    hops.observe(m.parseTrains(kml(placemark("1", "Departed Hebburn platform 2 at 15:58", "Pelaw", "16:02", "St James"))), NOW);
    const mins = hops.minutes("Hebburn", "Pelaw");
    assert.ok(mins >= 4 && mins <= 5, String(mins));
});

test("every hop has a time", () => {
    for (const seq of Object.values(m.LINES)) {
        for (let i = 0; i + 1 < seq.length; i++) assert.ok(m.HOP_MINUTES.has(seq[i] + "|" + seq[i + 1]), seq[i] + " - " + seq[i + 1]);
    }
});

test("UK time across midnight", () => {
    const t = m.ukMinutes(new Date("2026-07-01T23:30:00Z")); // BST: 00:30
    assert.ok(Math.abs(t - 30) < 0.01, String(t));
});
