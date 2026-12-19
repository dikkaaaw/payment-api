const express = require('express');
const router = express.Router();
const db = require('../db');

const parseJson = (val, fallback) => {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'object') return val;
    try { return JSON.parse(val); } catch { return fallback; }
};

// GET /api/config/:project - full config from DB
router.get('/:project', async (req, res) => {
    try {
        const projectId = req.params.project;

        const [projects] = await db.query('SELECT * FROM projects WHERE id = ?', [projectId]);
        if (projects.length === 0) {
            return res.status(404).json({ error: 'Project not found' });
        }

        const project = projects[0];

        // Branches
        const [branches] = await db.query('SELECT uuid, type, branch_name FROM project_branches WHERE project_id = ?', [projectId]);
        const branchMap = {};
        branches.forEach(b => { branchMap[b.type] = b.branch_name; });

        // Currency configs
        const [currencies] = await db.query('SELECT * FROM currency_configs WHERE project_id = ?', [projectId]);
        const currencyConfig = {};
        currencies.forEach(c => {
            currencyConfig[c.currency_code] = {
                uuid: c.uuid,
                required: parseJson(c.required_fields, []),
                optional: parseJson(c.optional_fields, []),
                response: parseJson(c.response_fields, []),
                notes: c.notes || '',
                validation: parseJson(c.field_validation, {})
            };
        });

        // Endpoints
        const [endpoints] = await db.query('SELECT * FROM endpoints WHERE project_id = ? ORDER BY sort_order, id', [projectId]);
        const endpointsResult = [];

        for (const ep of endpoints) {
            const [params] = await db.query(
                'SELECT * FROM endpoint_params WHERE endpoint_id = ? ORDER BY sort_order, id',
                [ep.id]
            );

            const required = [];
            const optional = [];

            params.forEach(p => {
                const paramObj = {
                    uuid: p.uuid,
                    name: p.name,
                    label: p.label,
                    type: p.param_type,
                    desc: p.description,
                    placeholder: p.placeholder
                };

                if (p.fixed_value) paramObj.value = p.fixed_value;
                if (p.options) {
                    paramObj.options = parseJson(p.options, null);
                    if (p.fixed_value) paramObj.default = p.fixed_value;
                }
                if (p.is_credential) paramObj.source = 'credential';
                if (p.is_auto) paramObj.auto = p.auto_type;
                if (p.is_selector) paramObj.selector = true;
                if (p.is_readonly) paramObj.readonly = true;
                if (p.input_type) paramObj.inputType = p.input_type;
                if (p.validation) paramObj.validation = parseJson(p.validation, null);

                if (p.is_required) {
                    required.push(paramObj);
                } else {
                    optional.push(paramObj);
                }
            });

            const epObj = {
                uuid: ep.uuid,
                id: ep.id,
                name: ep.name,
                method: ep.method,
                path: ep.path,
                useKeyParam: !!ep.use_key_param,
                docs: ep.docs_url
            };

            if (ep.has_currency_config) {
                epObj.hasCurrencyConfig = true;
                epObj.baseParams = { required, optional };
            } else {
                epObj.params = { required, optional };
            }

            if (ep.has_response_fields) {
                epObj.hasResponseFields = true;
            }

            if (ep.currency_params) {
                epObj.currencyParams = parseJson(ep.currency_params, null);
            }

            endpointsResult.push(epObj);
        }

        const config = {
            uuid: project.uuid,
            id: project.id,
            name: project.name,
            path: project.path,
            branches: branchMap,
            defaultBranch: project.default_branch,
            baseUrl: project.base_url,
            docs: {
                url: project.docs_url,
                currencies: parseJson(project.docs_currencies, []),
                notes: parseJson(project.docs_notes, [])
            },
            currencyConfig,
            endpoints: endpointsResult
        };

        res.json(config);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/config/:project - update project config
router.put('/:project', async (req, res) => {
    try {
        const projectId = req.params.project;
        const { defaultBranch } = req.body;

        if (defaultBranch) {
            await db.query('UPDATE projects SET default_branch = ? WHERE id = ?', [defaultBranch, projectId]);
        }

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
