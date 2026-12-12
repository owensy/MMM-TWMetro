Module.register("MMM-TWMetro", {
    defaults: {
        stationName: "Hebburn", 
        platforms: [1, 2],      
        updateInterval: 60000,
        maxEntries: 3,
        useNexusFonts: false
    },

    getStyles: function() { return ["MMM-TWMetro.css"]; },

    getTemplate: function() { return "MMM-TWMetro.njk"; },

    getTemplateData: function() {
        const now = new Date();
        const hour = now.getHours();
        const isOutOfHours = (hour >= 1 && hour < 5);

        return {
            loaded: this.loaded,
            error: this.error,
            alertMessage: this.alertMessage,
            config: this.config,
            platformData: this.platformData || {},
            towards: this.towards || {},
            isOutOfHours: isOutOfHours
        };
    },

    start: function() {
        Log.info("Starting module: " + this.name);
        this.platformData = {}; 
        this.error = null;
        this.alertMessage = null;
        this.loaded = false;
        this.getData();
        setInterval(() => { this.getData(); }, this.config.updateInterval);
    },

    getData: function() {
        this.alertMessage = null; 
        this.sendSocketNotification("GET_METRO_DATA", this.config);
    },

    socketNotificationReceived: function(notification, payload) {
        if (payload && payload.stationName === this.config.stationName) {
            if (notification === "METRO_DATA_RESULT") {
                if (payload.error) {
                    this.error = payload.error;
                } else {
                    this.error = null;
                    this.platformData = payload.data;
                    this.towards = payload.towards || {};
                }
                this.loaded = true;
                this.updateDom();
            }
            
            if (notification === "METRO_ALERT_RESULT") {
                this.alertMessage = payload.alert;
                this.updateDom();
            }
        }
    }
});
