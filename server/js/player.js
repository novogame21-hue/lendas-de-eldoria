
var cls = require("./lib/class"),
    _ = require("underscore"),
    Messages = require("./message"),
    Utils = require("./utils"),
    Properties = require("./properties"),
    Formulas = require("./formulas"),
    check = require("./format").check,
    Persistence = require("../persistence"),
    Items = require("../items"),
    Attributes = require("../attributes"),
    Combat = require("../combat"),
    Types = require("../shared/js/gametypes");

function parseJson(value, fallback) {
    if(value == null) { return fallback; }
    if(typeof value !== 'string') { return value; }
    try { return JSON.parse(value); } catch(e) { return fallback; }
}

module.exports = Player = Character.extend({
    init: function(connection, worldServer) {
        var self = this;
        
        this.server = worldServer;
        this.connection = connection;

        this._super(this.connection.id, "player", Types.Entities.WARRIOR, 0, 0, "");

        this.hasEnteredGame = false;
        this.isDead = false;
        this.haters = {};
        this.lastCheckpoint = null;
        this.formatChecker = new FormatChecker();
        this.disconnectTimeout = null;
        
        this.connection.listen(function(message) {
            var action = parseInt(message[0]);
            
            log.debug("Received: "+message);
            if(!check(message)) {
                self.connection.close("Invalid "+Types.getMessageTypeAsString(action)+" message format: "+message);
                return;
            }
            
            if(!self.hasEnteredGame && action !== Types.Messages.HELLO) { // HELLO must be the first message
                self.connection.close("Invalid handshake message: "+message);
                return;
            }
            if(self.hasEnteredGame && !self.isDead && action === Types.Messages.HELLO) { // HELLO can be sent only once
                self.connection.close("Cannot initiate handshake twice: "+message);
                return;
            }
            
            self.resetTimeout();
            
            if(action === Types.Messages.HELLO) {
                (async function() {
                    var account = self.connection.account;
                    if(self.connection.authRequired && !account) {
                        self.connection.close('Autenticação necessária para entrar no jogo.');
                        return;
                    }

                    var saved = account ? await Persistence.load(account.id) : null,
                        name = Utils.sanitize(message[1]),
                        armor = saved ? Number(saved.armor) : 0,
                        weapon = saved ? Number(saved.weapon) : 0;

                    self.account = account;
                    self.serverAchievements = parseJson(saved && saved.achievements, []);
                    self.serverProgress = parseJson(saved && saved.progress, {});
                    self.clientAchievements = parseJson(saved && saved.client_achievements, []);
                    self.serverExtra = parseJson(saved && saved.extra, {});
                    self.level = saved ? Math.max(1, Number(saved.level) || 1) : 1;
                    self.xp = saved ? Math.max(0, Number(saved.xp) || 0) : 0;
                    self.introSeen = saved ? !!saved.intro_seen : false;
                    self.inventory = Items.normalizeInventory(parseJson(saved && saved.inventory, []));
                    self.adminBonuses = parseJson(saved && saved.admin_bonuses, {});
                    var savedArmorUid = saved ? saved.armor_uid : null,
                        savedWeaponUid = saved ? saved.weapon_uid : null;
                    var armorEntry = Items.equippedEntry(self.inventory, savedArmorUid, armor),
                        weaponEntry = Items.equippedEntry(self.inventory, savedWeaponUid, weapon);
                    self.armorUid = savedArmorUid === '' ? '' : (armorEntry ? armorEntry.uid : null);
                    self.weaponUid = savedWeaponUid === '' ? '' : (weaponEntry ? weaponEntry.uid : null);
                    if (!saved) {
                        // Personagem novo: os equipamentos iniciais não são
                        // instâncias do inventário; marca os slots como vazios.
                        self.armorUid = '';
                        self.weaponUid = '';
                    }
                    self.armorUpgrade = armorEntry ? Items.levelOf(armorEntry) : 0;
                    self.weaponUpgrade = weaponEntry ? Items.levelOf(weaponEntry) : 0;
                    self.mana = saved && saved.mana != null
                        ? Math.max(0, Number(saved.mana))
                        : null;
                    self.attributes = Attributes.compute({
                        level: self.level, armor: armor, weapon: weapon,
                        armor_upgrade: self.armorUpgrade,
                        weapon_upgrade: self.weaponUpgrade,
                        admin_bonuses: self.adminBonuses
                    });
                    self.powerCombat = self.attributes.power_combat;
                    if (self.mana == null) { self.mana = self.attributes.max_mana; }
                    self.mana = Math.min(self.mana, self.attributes.max_mana);

                    // Equipment is always validated and, for returning players,
                    // taken from the database instead of the browser message.
                    self.equipArmor(armor > 0 && Types.isArmor(armor) ? armor : Types.Entities.CLOTHARMOR,
                        self.armorUid, self.armorUpgrade);
                    self.equipWeapon(weapon > 0 && Types.isWeapon(weapon) ? weapon : Types.Entities.SWORD1,
                        self.weaponUid, self.weaponUpgrade);
                    self.name = (saved && saved.character_name)
                        ? String(saved.character_name).substr(0, 15)
                        : ((name === "") ? "lorem ipsum" : name.substr(0, 15));
                    self.kind = Types.Entities.WARRIOR;
                    self.orientation = Utils.randomOrientation();
                    self.updateHitPoints();

                    var hp = saved ? Number(saved.hit_points) : self.maxHitPoints;
                    self.hitPoints = Number.isFinite(hp) && hp > 0
                        ? Math.min(Math.round(hp), self.maxHitPoints)
                        : self.maxHitPoints;

                    var x = saved ? Number(saved.x) : null,
                        y = saved ? Number(saved.y) : null;
                    if(Number.isFinite(x) && Number.isFinite(y) && self.server.isValidPosition(x, y)) {
                        self.setPosition(Math.round(x), Math.round(y));
                    } else {
                        self.updatePosition();
                    }

                    if(account && !saved) {
                        await Persistence.save(account.id, Persistence.snapshotFromPlayer(self));
                    }

                    self.server.addPlayer(self);
                    self.server.enter_callback(self);

                    self.send([Types.Messages.WELCOME, self.id, self.name, self.x, self.y, self.hitPoints]);
                    self.hasEnteredGame = true;
                    self.isDead = false;
                })().catch(function(error) {
                    log.error('Falha ao carregar personagem: ' + (error && error.stack ? error.stack : error));
                    self.connection.close('Não foi possível carregar seu personagem.');
                });
            }
            else if(action === Types.Messages.WHO) {
                message.shift();
                self.server.pushSpawnsToPlayer(self, message);
            }
            else if(action === Types.Messages.ZONE) {
                self.zone_callback();
            }
            else if(action === Types.Messages.CHAT) {
                var msg = Utils.sanitize(message[1]);
                
                // Sanitized messages may become empty. No need to broadcast empty chat messages.
                if(msg && msg !== "") {
                    msg = msg.substr(0, 60); // Enforce maxlength of chat input
                    self.broadcastToZone(new Messages.Chat(self, msg), false);
                }
            }
            else if(action === Types.Messages.MOVE) {
                if(self.move_callback) {
                    var x = message[1],
                        y = message[2];
                    
                    if(self.server.isValidPosition(x, y)) {
                        self.setPosition(x, y);
                        self.clearTarget();
                        
                        self.broadcast(new Messages.Move(self));
                        self.move_callback(self.x, self.y);
                    }
                }
            }
            else if(action === Types.Messages.LOOTMOVE) {
                if(self.lootmove_callback) {
                    self.setPosition(message[1], message[2]);
                    
                    var item = self.server.getEntityById(message[3]);
                    if(item) {
                        self.clearTarget();

                        self.broadcast(new Messages.LootMove(self, item));
                        self.lootmove_callback(self.x, self.y);
                    }
                }
            }
            else if(action === Types.Messages.AGGRO) {
                if(self.move_callback) {
                    self.server.handleMobHate(message[1], self.id, 5);
                }
            }
            else if(action === Types.Messages.ATTACK) {
                var mob = self.server.getEntityById(message[1]);
                
                if(mob) {
                    self.setTarget(mob);
                    self.server.broadcastAttacker(self);
                }
            }
            else if(action === Types.Messages.HIT) {
                var mob = self.server.getEntityById(message[1]);
                if(mob) {
                    var roll = Combat.resolve(self, mob),
                        dmg = roll.hit ? roll.damage : 0;

                    if(dmg > 0) {
                        mob.receiveDamage(dmg, self.id);
                        self.server.handleMobHate(mob.id, self.id, dmg);
                        self.server.handleHurtEntity(mob, self, dmg);
                    }
                }
            }
            else if(action === Types.Messages.HURT) {
                var mob = self.server.getEntityById(message[1]);
                if(mob && self.hitPoints > 0) {
                    var incoming = Combat.resolve(mob, self);
                    self.hitPoints -= incoming.hit ? incoming.damage : 0;
                    self.server.handleHurtEntity(self);
                    
                    if(self.hitPoints <= 0) {
                        self.isDead = true;
                        if(self.firepotionTimeout) {
                            clearTimeout(self.firepotionTimeout);
                        }
                    }
                }
            }
            else if(action === Types.Messages.LOOT) {
                var item = self.server.getEntityById(message[1]);
                
                if(item) {
                    var kind = item.kind;
                    
                    if(Types.isItem(kind)) {
                        self.broadcast(item.despawn());
                        self.server.removeEntity(item);
                        
                        if(kind === Types.Entities.FIREPOTION) {
                            self.updateHitPoints();
                            self.broadcast(self.equip(Types.Entities.FIREFOX));
                            self.firepotionTimeout = setTimeout(function() {
                                self.broadcast(self.equip(self.armor)); // return to normal after 15 sec
                                self.firepotionTimeout = null;
                            }, 15000);
                            self.send(new Messages.HitPoints(self.maxHitPoints).serialize());
                        } else if(Types.isHealingItem(kind)) {
                            var amount;
                            
                            switch(kind) {
                                case Types.Entities.FLASK: 
                                    amount = 40;
                                    break;
                                case Types.Entities.BURGER: 
                                    amount = 100;
                                    break;
                            }
                            
                            if(!self.hasFullHealth()) {
                                self.regenHealthBy(amount);
                                self.server.pushToPlayer(self, self.health());
                            }
                        } else if(Items.byKind(kind)) {
                            // Equipamentos coletados entram no inventário; o jogador
                            // decide quando equipá-los pelo painel do inventário.
                            var catalogItem = Items.byKind(kind),
                                added = Items.addItem(self.inventory || [], catalogItem.id, 1);
                            if(added.ok) {
                                self.inventory = added.inventory;
                                Persistence.scheduleSave(self);
                            }
                        }
                    }
                }
            }
            else if(action === Types.Messages.TELEPORT) {
                var x = message[1],
                    y = message[2];
                
                if(self.server.isValidPosition(x, y)) {
                    self.setPosition(x, y);
                    self.clearTarget();
                    
                    self.broadcast(new Messages.Teleport(self));
                    
                    self.server.handlePlayerVanish(self);
                    self.server.pushRelevantEntityListTo(self);
                }
            }
            else if(action === Types.Messages.OPEN) {
                var chest = self.server.getEntityById(message[1]);
                if(chest && chest instanceof Chest) {
                    self.server.handleOpenedChest(chest, self);
                }
            }
            else if(action === Types.Messages.CHECK) {
                var checkpoint = self.server.map.getCheckpoint(message[1]);
                if(checkpoint) {
                    self.lastCheckpoint = checkpoint;
                }
            }
            else {
                if(self.message_callback) {
                    self.message_callback(message);
                }
            }

            if(self.hasEnteredGame && action !== Types.Messages.CHAT) {
                Persistence.scheduleSave(self);
            }
        });
        
        this.connection.onClose(function() {
            if(self.firepotionTimeout) {
                clearTimeout(self.firepotionTimeout);
            }
            clearTimeout(self.disconnectTimeout);
            if(self.exit_callback) {
                self.exit_callback();
            }
        });
        
        this.connection.sendUTF8("go"); // Notify client that the HELLO/WELCOME handshake can start
    },
    
    destroy: function() {
        var self = this;
        
        this.forEachAttacker(function(mob) {
            mob.clearTarget();
        });
        this.attackers = {};
        
        this.forEachHater(function(mob) {
            mob.forgetPlayer(self.id);
        });
        this.haters = {};
    },
    
    getState: function() {
        var basestate = this._getBaseState(),
            state = [this.name, this.orientation, this.armor, this.weapon];

        if(this.target) {
            state.push(this.target);
        }
        
        return basestate.concat(state);
    },
    
    send: function(message) {
        this.connection.send(message);
    },
    
    broadcast: function(message, ignoreSelf) {
        if(this.broadcast_callback) {
            this.broadcast_callback(message, ignoreSelf === undefined ? true : ignoreSelf);
        }
    },
    
    broadcastToZone: function(message, ignoreSelf) {
        if(this.broadcastzone_callback) {
            this.broadcastzone_callback(message, ignoreSelf === undefined ? true : ignoreSelf);
        }
    },
    
    onExit: function(callback) {
        this.exit_callback = callback;
    },
    
    onMove: function(callback) {
        this.move_callback = callback;
    },
    
    onLootMove: function(callback) {
        this.lootmove_callback = callback;
    },
    
    onZone: function(callback) {
        this.zone_callback = callback;
    },
    
    onOrient: function(callback) {
        this.orient_callback = callback;
    },
    
    onMessage: function(callback) {
        this.message_callback = callback;
    },
    
    onBroadcast: function(callback) {
        this.broadcast_callback = callback;
    },
    
    onBroadcastToZone: function(callback) {
        this.broadcastzone_callback = callback;
    },
    
    equip: function(item) {
        return new Messages.EquipItem(this, item);
    },
    
    addHater: function(mob) {
        if(mob) {
            if(!(mob.id in this.haters)) {
                this.haters[mob.id] = mob;
            }
        }
    },
    
    removeHater: function(mob) {
        if(mob && mob.id in this.haters) {
            delete this.haters[mob.id];
        }
    },
    
    forEachHater: function(callback) {
        _.each(this.haters, function(mob) {
            callback(mob);
        });
    },
    
    equipArmor: function(kind, uid, upgrade) {
        this.armor = kind;
        this.armorLevel = Properties.getArmorLevel(kind);
        if (uid !== undefined) { this.armorUid = uid === '' ? '' : (uid || null); }
        if (upgrade !== undefined) { this.armorUpgrade = Math.max(0, Number(upgrade) || 0); }
        this.refreshAttributes();
    },

    equipWeapon: function(kind, uid, upgrade) {
        this.weapon = kind;
        this.weaponLevel = Properties.getWeaponLevel(kind);
        if (uid !== undefined) { this.weaponUid = uid === '' ? '' : (uid || null); }
        if (upgrade !== undefined) { this.weaponUpgrade = Math.max(0, Number(upgrade) || 0); }
        this.refreshAttributes();
    },

    refreshAttributes: function() {
        this.attributes = Attributes.compute({
            level: this.level || 1,
            armor: this.armor,
            weapon: this.weapon,
            armor_upgrade: this.armorUpgrade || 0,
            weapon_upgrade: this.weaponUpgrade || 0,
            admin_bonuses: this.adminBonuses || {}
        });
        this.powerCombat = this.attributes.power_combat;
        if (this.mana == null) { this.mana = this.attributes.max_mana; }
        this.mana = Math.min(this.mana, this.attributes.max_mana);
        Persistence.scheduleSave(this);
    },
    
    equipItem: function(item) {
        if(item) {
            log.debug(this.name + " equips " + Types.getKindAsString(item.kind));
            
            if(Types.isArmor(item.kind)) {
                this.equipArmor(item.kind);
                this.updateHitPoints();
                this.send(new Messages.HitPoints(this.maxHitPoints).serialize());
            } else if(Types.isWeapon(item.kind)) {
                this.equipWeapon(item.kind);
            }
        }
    },
    
    updateHitPoints: function() {
        this.resetHitPoints(Formulas.hp(this.armorLevel));
    },
    
    updatePosition: function() {
        if(this.requestpos_callback) {
            var pos = this.requestpos_callback();
            this.setPosition(pos.x, pos.y);
        }
    },
    
    onRequestPosition: function(callback) {
        this.requestpos_callback = callback;
    },
    
    resetTimeout: function() {
        clearTimeout(this.disconnectTimeout);
        this.disconnectTimeout = setTimeout(this.timeout.bind(this), 1000 * 60 * 15); // 15 min.
    },
    
    timeout: function() {
        this.connection.sendUTF8("timeout");
        this.connection.close("Player was idle for too long");
    }
});