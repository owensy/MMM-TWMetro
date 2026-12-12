/* MMM-TWMetro - Copyright (C) 2026 Owensy. Based on MMM-NexusMetroRTI, Copyright (C) 2024 jcktwd. MIT License. */
const NodeHelper = require("node_helper");
const xml2js = require("xml2js");

// Data comes from the public KML feeds behind Nexus's live Metro map (https://metro-rti.nexus.org.uk/MapEmbedded).
const USER_AGENT = "MMM-TWMetro (MagicMirror module; +https://github.com/owensy/MMM-TWMetro)";

module.exports = NodeHelper.create({
    start: function() {
        console.log("MMM-TWMetro: helper started.");
        
        this.yellowLine = [
            "south shields", "chichester", "tyne dock", "simonside", "bede", "jarrow", "hebburn", 
            "pelaw", "heworth", "felling", "gateshead stadium", "gateshead", "central station", 
            "monument", "haymarket", "jesmond", "ilford road", "south gosforth", "longbenton", 
            "four lane ends", "benton", "palmersville", "northumberland park", "shiremoor", 
            "west monkseaton", "monkseaton", "whitley bay", "cullercoats", "tynemouth", 
            "north shields", "percy main", "howdon", "hadrian road", "wallsend", "walkergate", 
            "chillingham road", "byker", "manors", "monument (loop)", "st james"
        ];

        this.greenLine = [
            "south hylton", "pallion", "millfield", "university", "park lane", "sunderland", 
            "st peter's", "stadium of light", "seaburn", "east boldon", "brockley whins", "fellgate", 
            "pelaw", "heworth", "felling", "gateshead stadium", "gateshead", "central station", 
            "monument", "haymarket", "jesmond", "ilford road", "south gosforth", "wansbeck road", 
            "fawdon", "kingston park", "bank foot", "callerton parkway", "airport"
        ];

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
        const reqStation = config.stationName.toLowerCase();
        const allStations = [...new Set([...this.yellowLine, ...this.greenLine])];

        if (!allStations.includes(reqStation)) {
            this.sendSocketNotification("METRO_DATA_RESULT", {
                stationName: config.stationName,
                error: `⚠️ Station '${config.stationName}' is not recognized.`
            });
            return; 
        }

        const url = "https://metro-rti.nexus.org.uk/api/geo/traindirections.kml";
        
        this.makeNexusRequest(url)
        .then(xml => {
            const parser = new xml2js.Parser();
            return parser.parseStringPromise(xml);
        })
        .then(result => {
            let trains = [];
            const placemarks = result?.kml?.Document?.[0]?.Placemark;

            if (placemarks && Array.isArray(placemarks)) {
                placemarks.forEach(pm => {
                    const details = pm?.ExtendedData?.[0]?.Data?.[0]?.value?.[0];
                    if (!details) return;

                    const lastSeenMatch = /data-title="Last seen">(.*?)<\/td>/.exec(details);
                    const destMatch = /data-title="Destination">(.*?)<\/td>/.exec(details);
                    const trainIdMatch = /data-title="Train running number">(.*?)<\/td>/.exec(details);

                    if (lastSeenMatch && destMatch) {
                        const status = lastSeenMatch[1].trim().toLowerCase();
                        const destination = destMatch[1].trim();
                        const trainId = trainIdMatch ? trainIdMatch[1].trim() : Math.random();
                        let lastSeenStation = this.extractStationFromStatus(status);
                        
                        if (lastSeenStation) {
                            config.platforms.forEach(plat => {
                                let wait = this.calculateUniversalWait(lastSeenStation, destination, reqStation, plat);
                                if (wait !== null) {
                                    trains.push({ 
                                        id: trainId, 
                                        platform: plat,
                                        destination: destination, 
                                        status: lastSeenMatch[1].trim(), 
                                        wait: wait 
                                    });
                                }
                            });
                        }
                    }
                });
            }

            const uniqueTrains = Array.from(new Map(trains.map(t => [t.id + "-" + t.platform, t])).values());
            let groupedData = {};
            config.platforms.forEach(p => {
                groupedData[p] = uniqueTrains.filter(t => t.platform === p).sort((a,b) => a.wait - b.wait);
            });

            this.sendSocketNotification("METRO_DATA_RESULT", {
                stationName: config.stationName,
                data: groupedData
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
    },

    extractStationFromStatus: function(statusText) {
        const allStations = [...new Set([...this.yellowLine, ...this.greenLine])];
        for (const station of allStations) {
            if (statusText.includes(station)) return station;
        }
        return null;
    },

    calculateUniversalWait: function(lastSeen, destination, myStation, platform) {
        const dest = destination.toLowerCase();
        let lineMap = this.yellowLine;
        if (dest.includes("airport") || dest.includes("south hylton")) {
            lineMap = this.greenLine;
        }

        const myIndex = lineMap.indexOf(myStation);
        const trainIndex = lineMap.indexOf(lastSeen);

        if (myIndex === -1 || trainIndex === -1) return null;

        const stopsAway = myIndex - trainIndex;
        let estimatedMinutes = Math.abs(stopsAway) * 2.5;
        
        if (myStation === "hebburn" || myStation === "jarrow" || myStation === "pelaw") {
             if (Math.abs(stopsAway) === 1) estimatedMinutes = 3;
             if (Math.abs(stopsAway) === 2) estimatedMinutes = 6;
             if (Math.abs(stopsAway) === 3) estimatedMinutes = 8;
        }

        if (platform == 1) {
            if (stopsAway >= 0) return null; 
            if (!dest.includes("south shields") && !dest.includes("south hylton")) return null;
            return Math.round(estimatedMinutes);
        }

        if (platform == 2) {
            if (stopsAway <= 0) return null; 
            if (dest.includes("south shields") || dest.includes("south hylton")) return null;
            return Math.round(estimatedMinutes);
        }

        return null;
    }
});
