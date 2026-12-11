/* Local replacement for the unmaintained 'sanitizer' npm package.
 * Provides the two functions used by the original server: sanitize() strips
 * HTML tags, escape() converts the remaining special characters to entities. */
'use strict';

function sanitize(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/<[^>]*>/g, '');
}

function escape(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

module.exports = { sanitize: sanitize, escape: escape };
