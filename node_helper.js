/* MMM-TWMetro - Copyright (C) 2026 Owensy. Based on MMM-NexusMetroRTI, Copyright (C) 2024 jcktwd. MIT License. */
const NodeHelper = require("node_helper");
const xml2js = require("xml2js");
const metro = require("./metro-predict");

// Data comes from the public KML feeds behind Nexus's live Metro map (https://metro-rti.nexus.org.uk/MapEmbedded).
const USER_AGENT = "MMM-TWMetro (MagicMirror module; +https://github.com/owensy/MMM-TWMetro)";

module.exports = NodeHelper.create({
    start: function() {
        console.log("MMM-TWMetro: helper started.");
        
        // Learns real journey times between stations from the live map.
        this.hops = new metro.HopLearner();

        this.stationCache = null; 
        this.scheduleCacheRefresh();
    },

    scheduleCacheRefresh: function() {
        const now = new Date();
        let next1AM = new Date();
        next1AM.setHours(1, 0, 0, 0);
        
        if (now.getTime() >= next1AM.getTime()) {
            next1AM.setDate(next1AM.getDate() + 1);
        }
        
        const delay = next1AM.getTime() - now.getTime();
        
        setTimeout(() => {
            console.log("MMM-TWMetro: 1:00 AM routine. Clearing station cache.");
            this.stationCache = null; 
            this.scheduleCacheRefresh(); 
        }, delay);
    },

    socketNotificationReceived: function(notification, payload) {
        if (notification === "GET_METRO_DATA") {
            this.fetchKML(payload);
            this.fetchAlerts(payload.stationName);
        }
    },

    fetchKML: function(config) {
        const station = metro.findStation(config.stationName);

        if (!station) {
            this.sendSocketNotification("METRO_DATA_RESULT", {
                stationName: config.stationName,
                error: `⚠️ Station '${config.stationName}' is not recognized.`
            });
            return;
        }

        this.makeNexusRequest("https://metro-rti.nexus.org.uk/api/geo/traindirections.kml")
        .then(kml => {
            const now = metro.ukMinutes(new Date());
            const trains = metro.parseTrains(kml);
            if (trains.length === 0 && !kml.includes("<kml")) throw new Error("unexpected reply from the live map");
            this.hops.observe(trains, now);

            const arrivals = metro.predict(trains, station, now, this.hops);
            const towards = metro.stationPlatforms(station);
            const groupedData = {};
            config.platforms.forEach(p => {
                groupedData[p] = arrivals
                    .filter(a => a.platform === Number(p))
                    .map(a => ({
                        id: a.train,
                        platform: a.platform,
                        destination: a.destination,
                        status: a.lastSeen,
                        wait: a.minutes,
                        estimated: a.estimated,
                        line: a.line
                    }));
            });

            this.sendSocketNotification("METRO_DATA_RESULT", {
                stationName: config.stationName,
                data: groupedData,
                towards: towards
            });
        })
        .catch(error => {
            console.error("MMM-TWMetro: Helper Train Error -", error.message || error);
            this.sendSocketNotification("METRO_DATA_RESULT", {
                stationName: config.stationName,
                error: "⚠️ Couldn't reach the Nexus live map. Retrying…"
            });
        });
    },

    buildStationCache: function() {
        return new Promise((resolve, reject) => {
            if (this.stationCache) {
                resolve(this.stationCache);
                return;
            }

            this.makeNexusRequest("https://metro-rti.nexus.org.uk/api/geo/metrostations.kml")
            .then(xml => new xml2js.Parser().parseStringPromise(xml))
            .then(data => {
                this.stationCache = {};
                const placemarks = data?.kml?.Document?.[0]?.Placemark;
                
                if (placemarks && Array.isArray(placemarks)) {
                    placemarks.forEach(pm => {
                        let stationName = "";
                        const id = pm?.$?.id;
                        
                        let rawHtml = pm?.ExtendedData?.[0]?.Data?.[0]?.value?.[0];
                        if (typeof rawHtml === "object" && rawHtml._) rawHtml = rawHtml._;
                        
                        if (typeof rawHtml === "string") {
                            const match = /<td>(.*?)<\/td>/i.exec(rawHtml);
                            if (match) {
                                stationName = match[1].toLowerCase().trim();
                            }
                        }

                        if (stationName && id) {
                            this.stationCache[stationName] = { id: id };
                        }
                    });
                }
                console.log("MMM-TWMetro: Station dictionary successfully cached.");
                resolve(this.stationCache);
            })
            .catch(err => {
                console.error("MMM-TWMetro: Failed to build station cache.", err);
                reject(err);
            });
        });
    },

    fetchAlerts: function(stationName) {
        const normalizedName = stationName.toLowerCase().trim();

        this.buildStationCache()
        .then(cache => {
            let targetId = null;
            
            for (const key in cache) {
                if (key === normalizedName || key.includes(normalizedName)) {
                    targetId = cache[key].id;
                    break;
                }
            }

            return this.makeNexusRequest("https://metro-rti.nexus.org.uk/api/geo/alerts.kml")
            .then(xml => new xml2js.Parser().parseStringPromise(xml))
            .then(alertsData => {
                let alertText = null;
                const alerts = alertsData?.kml?.Document?.[0]?.Placemark;

                if (alerts && Array.isArray(alerts)) {
                    for (let i = 0; i < alerts.length; i++) {
                        const alertId = alerts[i]?.$?.id;
                        const rawString = JSON.stringify(alerts[i]).toLowerCase(); 
                        
                        // Match by ID or literal string fallback
                        if ((targetId && alertId === targetId) || rawString.includes(normalizedName)) {
                            
                            // Safely extract the HTML string from the object hierarchy
                            let rawHtml = alerts[i]?.ExtendedData?.[0]?.Data?.[0]?.value?.[0];
                            if (typeof rawHtml === "object" && rawHtml._) rawHtml = rawHtml._;

                            if (typeof rawHtml === "string") {
                                let clean = rawHtml;
                                
                                // Clean up the HTML
                                clean = clean.replace(/(<([^>]+)>)/gi, " "); // Remove all tags
                                clean = clean.replace(/Message\s*Details/i, " "); // Strip standard table headers
                                clean = clean.replace(/\s\s+/g, ' ').trim(); // Collapse spaces

                                if (clean.length > 5) {
                                    alertText = clean;
                                    break;
                                }
                            }
                        }
                    }
                }

                if (alertText) {
                    this.sendSocketNotification("METRO_ALERT_RESULT", {
                        stationName: stationName,
                        alert: alertText
                    });
                }
            });
        })
        .catch(error => { console.error("MMM-TWMetro: Helper Alert Error -", error); });
    },

    makeNexusRequest: function(url) {
        // Built-in fetch (Node 18+), so no node-fetch dependency is needed.
        return fetch(url, { headers: { "User-Agent": USER_AGENT } })
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
            return res.text();
        });
    }

});
