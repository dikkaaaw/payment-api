const crypto = require('crypto');

/**
 * AES-256-CBC Encryption/Decryption (Compatible with CryptoJS)
 * Key = SHA-256(apiKey) → 32 bytes
 * IV = SHA-256(secretKey) → hex → first 16 chars → UTF-8 bytes
 */

function encrypt(data, apiKey, secretKey) {
    const key = crypto.createHash('sha256').update(apiKey).digest();
    const ivHex = crypto.createHash('sha256').update(secretKey, 'utf8').digest('hex');
    const iv = Buffer.from(ivHex.substring(0, 16), 'utf8');

    const cipher = crypto.createCipheriv('AES-256-CBC', key, iv);
    const encrypted = cipher.update(data, 'utf8', 'base64') + cipher.final('base64');
    return encodeURIComponent(encrypted);
}

function decrypt(data, apiKey, secretKey) {
    const key = crypto.createHash('sha256').update(apiKey).digest();
    const ivHex = crypto.createHash('sha256').update(secretKey, 'utf8').digest('hex');
    const iv = Buffer.from(ivHex.substring(0, 16), 'utf8');

    const decipher = crypto.createDecipheriv('AES-256-CBC', key, iv);
    const decrypted = decipher.update(Buffer.from(decodeURIComponent(data), 'base64')) + decipher.final('utf8');
    return decrypted;
}

/**
 * Build raw parameter string (sorted by key)
 * Excludes empty/null/undefined values
 */
function buildRawParams(params) {
    const sortedKeys = Object.keys(params).sort();
    const parts = [];

    for (const key of sortedKeys) {
        const value = params[key];
        if (value !== '' && value !== null && value !== undefined) {
            parts.push(`${key}=${value}`);
        }
    }

    return parts.join('&');
}

/**
 * Auto-generate transaction code
 * Format: {prefix}-{timestamp}
 * Examples: DP-V3-{ts}, DP-V4-{ts}, WD-V1-{ts}
 */
function generateTransactionCode(prefix = 'DP-V1') {
    const now = Math.floor(Date.now() / 1000);
    return `${prefix}-${now}`;
}

module.exports = {
    encrypt,
    decrypt,
    buildRawParams,
    generateTransactionCode
};
