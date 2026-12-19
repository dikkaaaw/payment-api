const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');

// GET /api/merchants/:project - list merchants by project
router.get('/:project', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT uuid, id, project_id, name, api_key, secret_key, merchant_code, currency, is_active, created_at, updated_at FROM merchants WHERE project_id = ? ORDER BY created_at DESC',
            [req.params.project]
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/merchants - add or update merchant
router.post('/', async (req, res) => {
    try {
        const { id, uuid: existingUuid, project_id, name, api_key, secret_key, merchant_code, currency } = req.body;
        if (!project_id || !name || !api_key || !secret_key || !merchant_code) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        const merchantId = id || `merchant-${Date.now()}`;
        const merchantUuid = existingUuid || uuidv4();
        const normCurrency = String(currency || '').trim().toUpperCase() || null;

        await db.query(
            `INSERT INTO merchants (id, uuid, project_id, name, api_key, secret_key, merchant_code, currency)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE uuid=VALUES(uuid), name=VALUES(name), api_key=VALUES(api_key), secret_key=VALUES(secret_key), merchant_code=VALUES(merchant_code), currency=VALUES(currency)`,
            [merchantId, merchantUuid, project_id, name, api_key, secret_key, merchant_code, normCurrency]
        );

        const [rows] = await db.query('SELECT * FROM merchants WHERE id = ?', [merchantId]);
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/merchants/:project/:id - delete by uuid or id
router.delete('/:project/:id', async (req, res) => {
    try {
        await db.query(
            'DELETE FROM merchants WHERE project_id = ? AND (uuid = ? OR id = ?)',
            [req.params.project, req.params.id, req.params.id]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
