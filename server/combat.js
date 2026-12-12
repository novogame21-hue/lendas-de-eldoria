/* Integração do combate existente com os atributos calculados no servidor. */
'use strict';

const Attributes = require('./attributes');

function attrs(entity) {
    return entity && entity.attributes
        ? entity.attributes
        : { physical_attack: (entity && entity.weaponLevel || 1) * 7,
            physical_defense: (entity && entity.armorLevel || 1) * 4,
            accuracy: 80, evasion: 5, crit_chance: 0, critical_damage: 50 };
}

function resolve(attacker, defender) {
    return Attributes.combatRoll(attrs(attacker), attrs(defender));
}

module.exports = { resolve };
