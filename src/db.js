const fs = require('fs');
const path = require('path');
require('dotenv').config();

const DRIVER = (process.env.DB_DRIVER || 'mysql').toLowerCase();

if (DRIVER === 'sqlite') {
    const { DatabaseSync } = require('node:sqlite');
    const sqlitePath = path.resolve(process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'api-client.sqlite'));
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });

    const sqlite = new DatabaseSync(sqlitePath);
    sqlite.exec('PRAGMA journal_mode = WAL;');
    sqlite.exec('PRAGMA wal_autocheckpoint = 200;');
    sqlite.exec('PRAGMA foreign_keys = ON;');

    // Idempotent SQLite schema mirroring src/schema.sql
    sqlite.exec(`
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            uuid TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            path TEXT NOT NULL,
            default_branch TEXT DEFAULT NULL,
            base_url TEXT DEFAULT 'http://127.0.0.1:8001',
            docs_url TEXT,
            docs_currencies TEXT DEFAULT NULL,
            docs_notes TEXT DEFAULT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS project_branches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL,
            type TEXT NOT NULL,
            branch_name TEXT NOT NULL,
            UNIQUE (project_id, type),
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS merchants (
            id TEXT PRIMARY KEY,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL,
            name TEXT NOT NULL,
            api_key TEXT NOT NULL,
            secret_key TEXT NOT NULL,
            merchant_code TEXT NOT NULL,
            currency TEXT DEFAULT NULL,
            is_active INTEGER DEFAULT 1,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS currency_configs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL,
            currency_code TEXT NOT NULL,
            required_fields TEXT DEFAULT NULL,
            optional_fields TEXT DEFAULT NULL,
            response_fields TEXT DEFAULT NULL,
            notes TEXT,
            field_validation TEXT DEFAULT NULL,
            UNIQUE (project_id, currency_code),
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS endpoints (
            id TEXT PRIMARY KEY,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL,
            name TEXT NOT NULL,
            method TEXT NOT NULL,
            path TEXT NOT NULL,
            use_key_param INTEGER DEFAULT 0,
            has_currency_config INTEGER DEFAULT 0,
            has_response_fields INTEGER DEFAULT 0,
            currency_params TEXT DEFAULT NULL,
            docs_url TEXT,
            sort_order INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS endpoint_params (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uuid TEXT NOT NULL UNIQUE,
            endpoint_id TEXT NOT NULL,
            name TEXT NOT NULL,
            label TEXT DEFAULT NULL,
            param_type TEXT DEFAULT 'string',
            description TEXT,
            placeholder TEXT DEFAULT NULL,
            is_required INTEGER DEFAULT 1,
            is_credential INTEGER DEFAULT 0,
            is_auto INTEGER DEFAULT 0,
            auto_type TEXT DEFAULT NULL,
            fixed_value TEXT DEFAULT NULL,
            is_selector INTEGER DEFAULT 0,
            is_readonly INTEGER DEFAULT 0,
            input_type TEXT DEFAULT NULL,
            options TEXT DEFAULT NULL,
            validation TEXT DEFAULT NULL,
            sort_order INTEGER DEFAULT 0,
            UNIQUE (endpoint_id, name),
            FOREIGN KEY (endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS request_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL,
            merchant_id TEXT DEFAULT NULL,
            endpoint_id TEXT NOT NULL,
            endpoint_name TEXT DEFAULT NULL,
            kind TEXT NOT NULL DEFAULT 'encrypted',
            success INTEGER NOT NULL DEFAULT 0,
            raw_params TEXT,
            encrypted_key TEXT,
            request_url TEXT,
            request_method TEXT DEFAULT NULL,
            request_body TEXT DEFAULT NULL,
            meta TEXT DEFAULT NULL,
            response_status INTEGER DEFAULT NULL,
            response_raw TEXT DEFAULT NULL,
            response_decrypted TEXT DEFAULT NULL,
            duration_ms INTEGER DEFAULT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_history_project ON request_history(project_id);
        CREATE INDEX IF NOT EXISTS idx_history_created ON request_history(created_at);

        CREATE TABLE IF NOT EXISTS custom_requests (
            id TEXT PRIMARY KEY,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL DEFAULT 'custom',
            name TEXT NOT NULL,
            method TEXT NOT NULL DEFAULT 'GET',
            url TEXT NOT NULL,
            headers TEXT DEFAULT NULL,
            query TEXT DEFAULT NULL,
            body TEXT,
            body_type TEXT DEFAULT 'none',
            pre_script TEXT,
            post_script TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS script_presets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uuid TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            scope TEXT NOT NULL DEFAULT 'pre',
            content TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (name, scope)
        );

        CREATE TABLE IF NOT EXISTS integration_prds (
            id TEXT PRIMARY KEY,
            uuid TEXT NOT NULL UNIQUE,
            project_id TEXT NOT NULL,
            provider_name TEXT NOT NULL,
            base_url TEXT DEFAULT NULL,
            currencies TEXT DEFAULT NULL,
            features TEXT DEFAULT NULL,
            environment TEXT DEFAULT NULL,
            notes TEXT,
            docs_source TEXT DEFAULT NULL,
            docs_text TEXT,
            prd_json TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_prd_project ON integration_prds(project_id);

        CREATE TABLE IF NOT EXISTS callback_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uuid TEXT NOT NULL UNIQUE,
            method TEXT NOT NULL,
            path TEXT,
            query TEXT DEFAULT NULL,
            headers TEXT DEFAULT NULL,
            body TEXT,
            content_type TEXT DEFAULT NULL,
            ip TEXT DEFAULT NULL,
            received_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_cb_received ON callback_events(received_at);
    `);

    // Idempotent column migrations for existing SQLite databases
    const merchantCols = sqlite.prepare('PRAGMA table_info(merchants)').all();
    if (!merchantCols.some((c) => c.name === 'currency')) {
        sqlite.exec('ALTER TABLE merchants ADD COLUMN currency TEXT DEFAULT NULL;');
    }

    const CONFLICT_TARGETS = {
        projects: '(id)',
        currency_configs: '(project_id, currency_code)',
        endpoints: '(id)',
        merchants: '(id)',
        custom_requests: '(id)',
        script_presets: '(name, scope)',
    };

    function translateQuery(rawSql, rawParams = []) {
        let sql = String(rawSql).trim();
        const params = [];

        // Expand array parameters for MySQL-style `IN (?)` / `NOT IN (?)`
        let pIdx = 0;
        sql = sql.replace(/\?/g, () => {
            const val = rawParams[pIdx++];
            if (Array.isArray(val)) {
                val.forEach((v) => params.push(v === undefined ? null : v));
                return val.map(() => '?').join(', ');
            }
            if (typeof val === 'boolean') {
                params.push(val ? 1 : 0);
            } else {
                params.push(val === undefined ? null : val);
            }
            return '?';
        });

        // Translate MySQL `ON DUPLICATE KEY UPDATE ... VALUES(col)` -> SQLite `ON CONFLICT(...) DO UPDATE SET ... excluded.col`
        if (/ON\s+DUPLICATE\s+KEY\s+UPDATE/i.test(sql)) {
            const tblMatch = sql.match(/INSERT\s+INTO\s+[`"]?(\w+)[`"]?/i);
            const table = tblMatch ? tblMatch[1] : '';
            const target = CONFLICT_TARGETS[table] || '(id)';
            sql = sql.replace(/ON\s+DUPLICATE\s+KEY\s+UPDATE/i, `ON CONFLICT${target} DO UPDATE SET`);
            sql = sql.replace(/VALUES\s*\(\s*([a-zA-Z0-9_]+)\s*\)/gi, 'excluded.$1');
            if (['projects', 'merchants', 'endpoints', 'custom_requests', 'script_presets', 'integration_prds'].includes(table)) {
                sql += ', updated_at = CURRENT_TIMESTAMP';
            }
        }

        // Touch updated_at on explicit UPDATE integration_prds
        if (/^UPDATE\s+integration_prds\s+SET/i.test(sql) && !/updated_at/i.test(sql)) {
            sql = sql.replace(/\s+WHERE\s+/i, ', updated_at = CURRENT_TIMESTAMP WHERE ');
        }

        return { sql, params };
    }

    const adapter = {
        driver: 'sqlite',
        async query(rawSql, rawParams = []) {
            // Skip MySQL-specific CREATE TABLE ... ENGINE=InnoDB from migrate.js
            if (/^CREATE\s+TABLE/i.test(String(rawSql).trim()) && /ENGINE\s*=\s*InnoDB/i.test(rawSql)) {
                return [{ affectedRows: 0 }];
            }

            const { sql, params } = translateQuery(rawSql, rawParams);
            const stmt = sqlite.prepare(sql);
            if (/^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql)) {
                const rows = stmt.all(...params);
                return [rows];
            }
            const info = stmt.run(...params);
            return [{ insertId: Number(info.lastInsertRowid || 0), affectedRows: Number(info.changes || 0) }];
        },
        async maintenance() {
            const maxHistory = parseInt(process.env.MAX_HISTORY_ROWS ?? '500', 10);
            const maxCallbacks = parseInt(process.env.MAX_CALLBACK_ROWS ?? '200', 10);
            let prunedHistory = 0;
            let prunedCallbacks = 0;

            if (Number.isFinite(maxHistory) && maxHistory > 0) {
                const res = sqlite
                    .prepare(
                        'DELETE FROM request_history WHERE id NOT IN (SELECT id FROM request_history ORDER BY id DESC LIMIT ?)'
                    )
                    .run(maxHistory);
                prunedHistory = Number(res.changes || 0);
            }
            if (Number.isFinite(maxCallbacks) && maxCallbacks > 0) {
                const res = sqlite
                    .prepare(
                        'DELETE FROM callback_events WHERE id NOT IN (SELECT id FROM callback_events ORDER BY id DESC LIMIT ?)'
                    )
                    .run(maxCallbacks);
                prunedCallbacks = Number(res.changes || 0);
            }

            try {
                sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE);');
            } catch (e) {}

            return { prunedHistory, prunedCallbacks, checkpointed: true };
        },
    };

    module.exports = adapter;
} else {
    const mysql = require('mysql2/promise');

    const pool = mysql.createPool({
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT, 10),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
    });

    pool.driver = 'mysql';
    pool.maintenance = async function maintenance() {
        const maxHistory = parseInt(process.env.MAX_HISTORY_ROWS ?? '500', 10);
        const maxCallbacks = parseInt(process.env.MAX_CALLBACK_ROWS ?? '200', 10);
        let prunedHistory = 0;
        let prunedCallbacks = 0;

        if (Number.isFinite(maxHistory) && maxHistory > 0) {
            const [res] = await pool.query(
                'DELETE FROM request_history WHERE id NOT IN (SELECT id FROM (SELECT id FROM request_history ORDER BY id DESC LIMIT ?) t)',
                [maxHistory]
            );
            prunedHistory = Number(res.affectedRows || 0);
        }
        if (Number.isFinite(maxCallbacks) && maxCallbacks > 0) {
            const [res] = await pool.query(
                'DELETE FROM callback_events WHERE id NOT IN (SELECT id FROM (SELECT id FROM callback_events ORDER BY id DESC LIMIT ?) t)',
                [maxCallbacks]
            );
            prunedCallbacks = Number(res.affectedRows || 0);
        }

        return { prunedHistory, prunedCallbacks, checkpointed: false };
    };
    module.exports = pool;
}
