const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
    try {
        const [projects] = await db.query('SELECT id, uuid, name, path, default_branch, base_url FROM projects ORDER BY id');
        const result = [];

        for (const p of projects) {
            const [branches] = await db.query('SELECT type, branch_name FROM project_branches WHERE project_id = ?', [p.id]);
            const branchMap = {};
            branches.forEach(b => { branchMap[b.type] = b.branch_name; });

            result.push({
                id: p.id,
                uuid: p.uuid,
                name: p.name,
                path: p.path,
                branches: branchMap,
                defaultBranch: p.default_branch
            });
        }

        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
