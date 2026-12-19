const express = require('express');
const router = express.Router();
const db = require('../db');

// GET /api/callbacks - list recent captured events
router.get('/', async (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
        const [rows] = await db.query(
            'SELECT * FROM callback_events ORDER BY received_at DESC LIMIT ?',
            [limit]
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/callbacks/:id - delete by uuid or id
router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM callback_events WHERE uuid = ? OR id = ?', [
            req.params.id,
            req.params.id,
        ]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/callbacks - clear all
router.delete('/', async (req, res) => {
    try {
        await db.query('DELETE FROM callback_events');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
