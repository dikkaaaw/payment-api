const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');

let historyInsertCount = 0;

// GET /api/history - get history
// filters: ?project= &q= &status=success|failed &endpoint= &kind= &from=YYYY-MM-DD &to=YYYY-MM-DD &limit=
router.get('/', async (req, res) => {
    try {
        const where = [];
        const params = [];

        if (req.query.project) {
            where.push('project_id = ?');
            params.push(req.query.project);
        }

        if (req.query.kind) {
            where.push('kind = ?');
            params.push(req.query.kind);
        }

        if (req.query.endpoint) {
            where.push('endpoint_id = ?');
            params.push(req.query.endpoint);
        }

        if (req.query.status === 'success') {
            where.push('success = 1');
        } else if (req.query.status === 'failed') {
            where.push('success = 0');
        }

        if (req.query.q) {
            const like = `%${req.query.q}%`;
            where.push(
                '(endpoint_name LIKE ? OR raw_params LIKE ? OR request_url LIKE ? OR response_raw LIKE ? OR response_decrypted LIKE ?)'
            );
            params.push(like, like, like, like, like);
        }

        if (req.query.from) {
            where.push('created_at >= ?');
            params.push(`${req.query.from} 00:00:00`);
        }

        if (req.query.to) {
            where.push('created_at <= ?');
            params.push(`${req.query.to} 23:59:59`);
        }

        let limit = parseInt(req.query.limit, 10);
        if (!Number.isFinite(limit) || limit <= 0) limit = 50;
        limit = Math.min(limit, 500);

        let query = 'SELECT * FROM request_history';
        if (where.length) query += ' WHERE ' + where.join(' AND ');
        query += ' ORDER BY created_at DESC LIMIT ?';
        params.push(limit);

        const [rows] = await db.query(query, params);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/history/:id - single entry by uuid or id
router.get('/:id', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM request_history WHERE uuid = ? OR id = ? LIMIT 1',
            [req.params.id, req.params.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'History entry not found' });
        }
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/history - add history entry
router.post('/', async (req, res) => {
    try {
        const {
            project_id, merchant_id, endpoint_id, endpoint_name,
            kind, success, raw_params, encrypted_key,
            request_url, request_method, request_body, meta,
            response_status, response_raw, response_decrypted, duration_ms
        } = req.body;

        const [result] = await db.query(
            `INSERT INTO request_history
             (uuid, project_id, merchant_id, endpoint_id, endpoint_name, kind, success, raw_params, encrypted_key, request_url, request_method, request_body, meta, response_status, response_raw, response_decrypted, duration_ms)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                uuidv4(),
                project_id, merchant_id || null, endpoint_id, endpoint_name,
                kind || 'encrypted',
                success ? 1 : 0, raw_params || null, encrypted_key || null,
                request_url || null, request_method || null,
                request_body ? JSON.stringify(request_body) : null,
                meta ? JSON.stringify(meta) : null,
                response_status || null,
                response_raw ? JSON.stringify(response_raw) : null,
                response_decrypted ? JSON.stringify(response_decrypted) : null,
                duration_ms || null
            ]
        );

        historyInsertCount = (historyInsertCount + 1) % 25;
        if (historyInsertCount === 0 && typeof db.maintenance === 'function') {
            db.maintenance().catch(() => {});
        }

        res.json({ id: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/history/:id - delete by uuid or id
router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM request_history WHERE uuid = ? OR id = ?', [req.params.id, req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/history - clear all
router.delete('/', async (req, res) => {
    try {
        await db.query('DELETE FROM request_history');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
