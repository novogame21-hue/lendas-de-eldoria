
var fs = require('fs'),
    path = require('path'),
    Metrics = require('./metrics'),
    Items = require('../items'),
    Auth = require('../auth'),
    Admin = require('../admin'),
    Persistence = require('../persistence');


function main(config) {
    // Hosting platforms (Render, Koyeb, ...) expose the public port via PORT.
    config.port = Number(process.env.PORT || config.port);
    // Resolve the map relative to this server directory, regardless of cwd.
    config.map_filepath = path.join(__dirname, '..', 'maps',
                                    path.basename(config.map_filepath || 'world_server.json'));

    var ws = require("./ws"),
        WorldServer = require("./worldserver"),
        Log = require('./lib/log'),
        _ = require('underscore'),
        server = new ws.MultiVersionWebsocketServer(config.port),
        metrics = config.metrics_enabled ? new Metrics(config) : null;
        worlds = [];
    global.__BQ_WORLDS = worlds;
        lastTotalPlayers = 0,
        checkPopulationInterval = setInterval(function() {
            if(metrics && metrics.isReady) {
                metrics.getTotalPlayers(function(totalPlayers) {
                    if(totalPlayers !== lastTotalPlayers) {
                        lastTotalPlayers = totalPlayers;
                        _.each(worlds, function(world) {
                            world.updatePopulation(totalPlayers);
                        });
                    }
                });
            }
        }, 1000);
    
    switch(config.debug_level) {
        case "error":
            log = new Log(Log.ERROR); break;
        case "debug":
            log = new Log(Log.DEBUG); break;
        case "info":
            log = new Log(Log.INFO); break;
    };
    
    log.info("Starting Lendas de Eldoria game server...");

    var authRequired = process.env.AUTH_REQUIRED !== 'false' && config.auth_required !== false;
    server.onRequestApi(function(method, route, body, meta) {
        return Auth.handleApi(method, route, body, meta);
    });
    server.onAuthenticate(function(token) {
        return Auth.validateToken(token);
    });
    server.onActiveConnection(function(userId, activeConnection) {
        Auth.setActiveConnection(userId, activeConnection);
    });

    /* Periodically commit live player state (throttled saves also happen on events). */
    var saveInterval = setInterval(function() {
        Persistence.saveAll(worlds).catch(function(e) {
            log.error('Periodic save failed: ' + e.message);
        });
    }, 30000);

    server.onConnect(function(connection) {
        connection.authRequired = authRequired;
        var world, // the one in which the player will be spawned
            connect = function() {
                if(world) {
                    var player = new Player(connection, world);
                    world.connect_callback(player);
                    var previousExit = player.exit_callback;
                    player.onExit(function() {
                        if(previousExit) { previousExit(); }
                        if(player.account && player.account.id) {
                            Auth.clearActiveConnection(player.account.id, connection);
                        }
                        Persistence.saveNow(player).catch(function(e) {
                            log.error('Save on exit failed: ' + e.message);
                        });
                    });
                }
            };
        
        if(metrics) {
            metrics.getOpenWorldCount(function(open_world_count) {
                // choose the least populated world among open worlds
                world = _.min(_.first(worlds, open_world_count), function(w) { return w.playerCount; });
                connect();
            });
        }
        else {
            // simply fill each world sequentially until they are full
            world = _.detect(worlds, function(world) {
                return world.playerCount < config.nb_players_per_world;
            });
            world.updatePopulation();
            connect();
        }
    });

    server.onError(function() {
        log.error(Array.prototype.join.call(arguments, ", "));
    });
    
    var onPopulationChange = function() {
        metrics.updatePlayerCounters(worlds, function(totalPlayers) {
            _.each(worlds, function(world) {
                world.updatePopulation(totalPlayers);
            });
        });
        metrics.updateWorldDistribution(getWorldDistribution(worlds));
    };

    /* Admin and player actions are applied to online characters as well as to the database. */
    var applyToOnlinePlayer = function(userId, patch) {
        _.each(worlds, function(world) {
            _.each(world.players, function(player) {
                if(!player.account || String(player.account.id) !== String(userId)) { return; }
                if(patch.name) { player.name = patch.name; }
                if(patch.inventory) { player.inventory = Items.normalizeInventory(patch.inventory); }
                if(patch.armor) {
                    player.equipArmor(patch.armor,
                        patch.armor_uid !== undefined ? patch.armor_uid : null,
                        patch.armor_upgrade !== undefined ? patch.armor_upgrade : 0);
                } else if(patch.armor_uid !== undefined || patch.armor_upgrade !== undefined) {
                    player.equipArmor(player.armor,
                        patch.armor_uid !== undefined ? patch.armor_uid : player.armorUid,
                        patch.armor_upgrade !== undefined ? patch.armor_upgrade : player.armorUpgrade);
                }
                if(patch.weapon) {
                    player.equipWeapon(patch.weapon,
                        patch.weapon_uid !== undefined ? patch.weapon_uid : null,
                        patch.weapon_upgrade !== undefined ? patch.weapon_upgrade : 0);
                } else if(patch.weapon_uid !== undefined || patch.weapon_upgrade !== undefined) {
                    player.equipWeapon(player.weapon,
                        patch.weapon_uid !== undefined ? patch.weapon_uid : player.weaponUid,
                        patch.weapon_upgrade !== undefined ? patch.weapon_upgrade : player.weaponUpgrade);
                }
                if(patch.hit_points) { player.hitPoints = Math.min(patch.hit_points, player.maxHitPoints || patch.hit_points); }
                if(patch.mana !== undefined) { player.mana = patch.mana; }
                if(patch.introSeen !== undefined) { player.introSeen = patch.introSeen; }
                if(patch.attributes) {
                    player.attributes = patch.attributes;
                    player.powerCombat = patch.attributes.power_combat;
                }
                if(patch.level) { player.level = patch.level; }
                if(patch.x !== undefined && patch.y !== undefined &&
                   world.isValidPosition(patch.x, patch.y)) {
                    player.setPosition(patch.x, patch.y);
                }
                if(patch.armor || patch.weapon) {
                    player.broadcast(player.equip(player.armor));
                }
            });
        });
    };
    Admin.setOnlinePlayerUpdater(applyToOnlinePlayer);
    require('../gameapi').setLiveUpdater(function(userId, patch) {
        applyToOnlinePlayer(userId, patch);
        return null;
    });
    log.info('Módulos administrativos: ' + Admin.listModules().join(', '));

    _.each(_.range(config.nb_worlds), function(i) {
        var world = new WorldServer('world'+ (i+1), config.nb_players_per_world, server);
        world.run(config.map_filepath);
        worlds.push(world);
        if(metrics) {
            world.onPlayerAdded(onPopulationChange);
            world.onPlayerRemoved(onPopulationChange);
        }
    });
    
    server.onRequestStatus(function() {
        return JSON.stringify(getWorldDistribution(worlds));
    });
    
    if(config.metrics_enabled) {
        metrics.ready(function() {
            onPopulationChange(); // initialize all counters to 0 when the server starts
        });
    }
    
    process.on('uncaughtException', function (e) {
        log.error('uncaughtException: ' + e);
    });
}

function getWorldDistribution(worlds) {
    var distribution = [];
    
    _.each(worlds, function(world) {
        distribution.push(world.playerCount);
    });
    return distribution;
}

function getConfigFile(path, callback) {
    fs.readFile(path, 'utf8', function(err, json_string) {
        if(err) {
            console.error("Could not open config file:", err.path);
            callback(null);
        } else {
            callback(JSON.parse(json_string));
        }
    });
}

var serverDir = path.join(__dirname, '..'),
    defaultConfigPath = path.join(serverDir, 'config.json'),
    customConfigPath = path.join(serverDir, 'config_local.json');

process.argv.forEach(function (val, index, array) {
    if(index === 2) {
        customConfigPath = val;
    }
});

/* Render/Koyeb stop the process with SIGTERM; shut down cleanly. */
process.on('SIGTERM', function () {
    console.log('SIGTERM received, saving players and shutting down.');
    var Persistence = require('../persistence'),
        Db = require('../db');
    Promise.resolve(Persistence.saveAll(global.__BQ_WORLDS || []))
        .catch(function (e) { console.error('Shutdown save failed: ' + e.message); })
        .then(function () { return Db.close(); })
        .catch(function () { })
        .then(function () { process.exit(0); });
});

getConfigFile(defaultConfigPath, function(defaultConfig) {
    getConfigFile(customConfigPath, function(localConfig) {
        var config = localConfig || defaultConfig;
        if (!config) {
            console.error("Server cannot start without any configuration file.");
            process.exit(1);
            return;
        }
        require('../db').init().then(function() {
            return require('../admin').bootstrapFromEnv();
        }).then(function() {
            main(config);
        }).catch(function(e) {
            console.error('Database initialization failed: ' + e.message);
            process.exit(1);
        });
    });
});
