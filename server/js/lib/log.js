/* Minimal drop-in replacement for the old 'log' npm package used by the
 * BrowserQuest server. Keeps the original API: new Log(level), Log.DEBUG,
 * Log.INFO, Log.ERROR and the global `log` assigned in main.js. */
'use strict';

function Log(level) {
    this.level = level === undefined ? Log.INFO : level;
}

Log.DEBUG = 10;
Log.INFO = 20;
Log.ERROR = 30;

function makeLogger(name, value) {
    Log.prototype[name] = function (message) {
        if (value >= this.level) {
            // eslint-disable-next-line no-console
            console.log('[' + name.toUpperCase() + '] ' +
                new Date().toISOString() + ' ' + message);
        }
    };
}

makeLogger('debug', Log.DEBUG);
makeLogger('info', Log.INFO);
makeLogger('error', Log.ERROR);

module.exports = Log;
