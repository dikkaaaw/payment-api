const db = require('./db');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const CONFIG_DIR = path.join(__dirname, 'config');
const PROJECTS = fs
    .readdirSync(CONFIG_DIR)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.example.json'))
    .map((f) => f.replace(/\.json$/, ''));

async function migrate() {
    console.log('Starting migration (non-destructive)...');
    console.log('Merchants and request history are preserved.');

    // Ensure merchants.currency column exists (idempotent for MySQL & SQLite).
    if (db.driver === 'mysql') {
        const [cols] = await db.query("SHOW COLUMNS FROM merchants LIKE 'currency'");
        if (!cols.length) {
            await db.query('ALTER TABLE merchants ADD COLUMN currency varchar(20) DEFAULT NULL AFTER merchant_code');
            console.log('Added merchants.currency column.');
        }
    }

    // Ensure integration_prds exists (idempotent).
    await db.query(
        `CREATE TABLE IF NOT EXISTS integration_prds (
            id varchar(50) NOT NULL,
            uuid char(36) NOT NULL,
            project_id varchar(50) NOT NULL,
            provider_name varchar(255) NOT NULL,
            base_url varchar(500) DEFAULT NULL,
            currencies json DEFAULT NULL,
            features json DEFAULT NULL,
            environment varchar(50) DEFAULT NULL,
            notes text,
            docs_source json DEFAULT NULL,
            docs_text mediumtext,
            prd_json mediumtext,
            created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uuid (uuid),
            KEY project_id (project_id),
            CONSTRAINT integration_prds_ibfk_1 FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    for (const projectId of PROJECTS) {
        const configPath = path.join(CONFIG_DIR, `${projectId}.json`);
        if (!fs.existsSync(configPath)) {
            console.log(`Config not found: ${configPath}, skipping`);
            continue;
        }

        const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        console.log(`Migrating ${config.name}...`);

        // 1. Upsert project (never delete -> merchants & history stay intact)
        const projectUuid = uuidv4();
        await db.query(
            `INSERT INTO projects (id, uuid, name, path, default_branch, base_url, docs_url, docs_currencies, docs_notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                path = VALUES(path),
                default_branch = VALUES(default_branch),
                base_url = VALUES(base_url),
                docs_url = VALUES(docs_url),
                docs_currencies = VALUES(docs_currencies),
                docs_notes = VALUES(docs_notes)`,
            [
                config.id,
                projectUuid,
                config.name,
                config.path,
                config.defaultBranch,
                config.baseUrl,
                config.docs?.url || null,
                JSON.stringify(config.docs?.currencies || []),
                JSON.stringify(config.docs?.notes || [])
            ]
        );

        // 2. Replace branches (safe, nothing depends on them)
        await db.query('DELETE FROM project_branches WHERE project_id = ?', [config.id]);
        if (config.branches) {
            for (const [type, branchName] of Object.entries(config.branches)) {
                await db.query(
                    'INSERT INTO project_branches (uuid, project_id, type, branch_name) VALUES (?, ?, ?, ?)',
                    [uuidv4(), config.id, type, branchName]
                );
            }
        }

        // 3. Upsert currency configs
        const currencyCodes = Object.keys(config.currencyConfig || {});
        for (const [currency, cfg] of Object.entries(config.currencyConfig || {})) {
            await db.query(
                `INSERT INTO currency_configs (uuid, project_id, currency_code, required_fields, optional_fields, response_fields, notes, field_validation)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    required_fields = VALUES(required_fields),
                    optional_fields = VALUES(optional_fields),
                    response_fields = VALUES(response_fields),
                    notes = VALUES(notes),
                    field_validation = VALUES(field_validation)`,
                [
                    uuidv4(),
                    config.id,
                    currency,
                    JSON.stringify(cfg.required || []),
                    JSON.stringify(cfg.optional || []),
                    JSON.stringify(cfg.response || []),
                    cfg.notes || '',
                    cfg.validation ? JSON.stringify(cfg.validation) : null
                ]
            );
        }
        if (currencyCodes.length > 0) {
            await db.query(
                'DELETE FROM currency_configs WHERE project_id = ? AND currency_code NOT IN (?)',
                [config.id, currencyCodes]
            );
        }

        // 4. Upsert endpoints + params
        const endpointIds = (config.endpoints || []).map((ep) => `${config.id}-${ep.id}`);
        let sortIdx = 0;

        for (const ep of config.endpoints || []) {
            const epId = `${config.id}-${ep.id}`;

            await db.query(
                `INSERT INTO endpoints (id, uuid, project_id, name, method, path, use_key_param, has_currency_config, has_response_fields, currency_params, docs_url, sort_order)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    name = VALUES(name),
                    method = VALUES(method),
                    path = VALUES(path),
                    use_key_param = VALUES(use_key_param),
                    has_currency_config = VALUES(has_currency_config),
                    has_response_fields = VALUES(has_response_fields),
                    currency_params = VALUES(currency_params),
                    docs_url = VALUES(docs_url),
                    sort_order = VALUES(sort_order)`,
                [
                    epId,
                    uuidv4(),
                    config.id,
                    ep.name,
                    ep.method,
                    ep.path,
                    ep.useKeyParam ? 1 : 0,
                    ep.hasCurrencyConfig ? 1 : 0,
                    ep.hasResponseFields ? 1 : 0,
                    ep.currencyParams ? JSON.stringify(ep.currencyParams) : null,
                    ep.docs || null,
                    sortIdx++
                ]
            );

            const paramSource = ep.baseParams || ep.params;
            if (paramSource) {
                await db.query('DELETE FROM endpoint_params WHERE endpoint_id = ?', [epId]);
                let pSortIdx = 0;

                const insertParam = async (p, isRequired) => {
                    await db.query(
                        `INSERT INTO endpoint_params (uuid, endpoint_id, name, label, param_type, description, placeholder, is_required, is_credential, is_auto, auto_type, fixed_value, is_selector, is_readonly, input_type, options, validation, sort_order)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            uuidv4(),
                            epId,
                            p.name,
                            p.label || p.name,
                            p.type || 'string',
                            p.desc || '',
                            p.placeholder || null,
                            isRequired ? 1 : 0,
                            p.source === 'credential' ? 1 : 0,
                            !!p.auto ? 1 : 0,
                            p.auto || null,
                            p.default || p.value || null,
                            p.selector ? 1 : 0,
                            p.readonly ? 1 : 0,
                            p.inputType || null,
                            p.options ? JSON.stringify(p.options) : null,
                            p.validation ? JSON.stringify(p.validation) : null,
                            pSortIdx++
                        ]
                    );
                };

                for (const p of paramSource.required || []) {
                    await insertParam(p, true);
                }
                for (const p of paramSource.optional || []) {
                    await insertParam(p, false);
                }
            }
        }

        if (endpointIds.length > 0) {
            await db.query(
                'DELETE FROM endpoints WHERE project_id = ? AND id NOT IN (?)',
                [config.id, endpointIds]
            );
        }

        console.log(`  ${config.name} migrated (uuid: ${projectUuid})`);
    }

    console.log('\nMigration complete!');
    process.exit(0);
}

migrate().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
});
