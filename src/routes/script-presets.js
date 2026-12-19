const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');

// GET /api/script-presets - list saved scripts (optional ?scope=pre|post)
router.get('/', async (req, res) => {
    try {
        let sql = 'SELECT * FROM script_presets';
        const params = [];
        if (req.query.scope) {
            sql += ' WHERE scope = ?';
            params.push(req.query.scope);
        }
        sql += ' ORDER BY name';
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/script-presets - upsert by id, or by (name, scope)
router.post('/', async (req, res) => {
    try {
        const { id, name, scope, content } = req.body;
        if (!name || !content) {
            return res.status(400).json({ error: 'name and content are required' });
        }

        const finalScope = scope === 'post' ? 'post' : 'pre';

        if (id) {
            await db.query(
                'UPDATE script_presets SET name = ?, scope = ?, content = ? WHERE uuid = ? OR id = ?',
                [name, finalScope, content, id, id]
            );
            return res.json({ success: true });
        }

        await db.query(
            `INSERT INTO script_presets (uuid, name, scope, content)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE content = VALUES(content)`,
            [uuidv4(), name, finalScope, content]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/script-presets/:id
router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM script_presets WHERE uuid = ? OR id = ?', [req.params.id, req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
