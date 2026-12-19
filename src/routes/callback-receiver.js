const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');

let cbInsertCount = 0;

// Catch-all webhook receiver: any method, any path under /cb
router.use(async (req, res) => {
    const rawBody = typeof req.body === 'string' ? req.body : '';
    const body = rawBody || (req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '');
    const forwardHeader = String(req.headers['x-forwarded-for'] || '')
        .split(',')[0]
        .trim();
    const ip = forwardHeader || req.socket.remoteAddress || null;

    try {
        await db.query(
            `INSERT INTO callback_events (uuid, method, path, query, headers, body, content_type, ip)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                uuidv4(),
                (req.method || 'GET').toUpperCase(),
                req.originalUrl || req.url,
                JSON.stringify(req.query || {}),
                JSON.stringify(req.headers || {}),
                body || null,
                req.headers['content-type'] || null,
                ip,
            ]
        );
        cbInsertCount = (cbInsertCount + 1) % 25;
        if (cbInsertCount === 0 && typeof db.maintenance === 'function') {
            db.maintenance().catch(() => {});
        }
    } catch (err) {
        console.error('callback receive failed:', err.message);
        return res.status(500).json({ error: err.message });
    }

    res.json({ ok: true, received: true, at: new Date().toISOString() });
});

module.exports = router;
