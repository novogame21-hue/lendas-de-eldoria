define(['text!../config/config_build.json', 'text!../config/config_local.json'],
function(build, local) {
    var config = {
        dev: { host: "localhost", port: 8000, dispatcher: false, secure: false },
        build: JSON.parse(build)
    };

    try {
        config.local = JSON.parse(local);
    } catch(e) {
        // Exception triggered when config_local.json does not exist. Nothing to do here.
    }

    // The Chrome extension options page overrides the packaged defaults
    // without requiring a rebuild of the extension.
    if(window.BQ_SERVER_CONFIG) {
        config.local = window.BQ_SERVER_CONFIG;
    }

    return config;
});
