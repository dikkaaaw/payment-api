const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');

// GET /api/custom-requests - list saved playground requests
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM custom_requests ORDER BY updated_at DESC');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/custom-requests - upsert a saved request
router.post('/', async (req, res) => {
    try {
        const { id, name, method, url, headers, query, body, body_type, pre_script, post_script } = req.body;
        if (!name || !url) {
            return res.status(400).json({ error: 'name and url are required' });
        }

        const rid = id || `req-${Date.now()}`;
        await db.query(
            `INSERT INTO custom_requests (id, uuid, name, method, url, headers, query, body, body_type, pre_script, post_script)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                method = VALUES(method),
                url = VALUES(url),
                headers = VALUES(headers),
                query = VALUES(query),
                body = VALUES(body),
                body_type = VALUES(body_type),
                pre_script = VALUES(pre_script),
                post_script = VALUES(post_script)`,
            [
                rid,
                uuidv4(),
                name,
                method || 'GET',
                url,
                headers ? JSON.stringify(headers) : null,
                query ? JSON.stringify(query) : null,
                body || null,
                body_type || 'none',
                pre_script || null,
                post_script || null
            ]
        );

        res.json({ id: rid });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/custom-requests/:id - delete by uuid or id
router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM custom_requests WHERE uuid = ? OR id = ?', [req.params.id, req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
