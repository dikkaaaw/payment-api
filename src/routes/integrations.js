const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');
const { ingest, fetchText } = require('../lib/docs');
const { fetchUrl } = require('../lib/fetch');

const LLM_BASE = process.env.LLM_BASE_URL || 'http://127.0.0.1:11434/v1';
const LLM_KEY = process.env.LLM_API_KEY || '';
const LLM_MODEL = process.env.LLM_MODEL || 'gpt-4o-mini';
const LLM_TIMEOUT = parseInt(process.env.LLM_TIMEOUT_MS || '180000', 10);

const OUR_DOCS_CAP = 60000;
const PROVIDER_DOCS_CAP = 150000;

const PRD_SCHEMA = `{
  "meta": { "provider": "", "base_url": "", "currencies": [], "features": [], "environment": "", "notes": "" },
  "limits": [ { "currency": "BDT", "min": 500, "max": 25000, "channels": ["bKash"] } ],
  "auth": { "type": "md5|sha256|hmac-sha256|rsa|apikey-header|apikey-query|none|other", "formula": "penjelasan singkat rumus sign, urutan field, dan tempat sign ditaruh (query/body/header)", "where": "query|body|header", "example": "contoh nilai sign kalau docs memberi contoh" },
  "endpoints": [
    {
      "key": "deposit",
      "name": "Deposit / Payment Request",
      "method": "POST",
      "path": "/api/v1/...",
      "description": "",
      "content_type": "json",
      "request_fields": [ { "name": "amount", "type": "string", "required": true, "map_to": "amount", "required_local": true, "example": "100.00", "note": "" } ],
      "response_fields": [ { "name": "code", "type": "string", "example": "0000", "note": "0000 = success" } ],
      "callback_fields": [ { "name": "order_number", "type": "string", "note": "dipakai untuk match transaksi" } ],
      "test": {
        "content_type": "json",
        "url": "",
        "headers": {},
        "body": {},
        "query": {},
        "pre_script": "kode JS pre-request"
      }
    }
  ],
  "notes": ["hal penting, ambiguitas docs, atau pertanyaan buat provider"]
}`;

function systemPrompt() {
    return `Kamu adalah analis integrasi payment gateway. Tugasmu: baca DOCS PROVIDER dan DOCS KAMI, lalu hasilkan PRD integrasi sebagai JSON.

Aturan output (WAJIB):
- Balas HANYA dengan satu objek JSON valid. Tanpa teks lain, tanpa penjelasan, tanpa code fence.
- Ikuti skema JSON persis di bawah. Jangan tambah/kurangi kunci.
- "map_to": petakan tiap field provider ke nama field dari DOCS KAMI yang paling cocok. Kosongkan "" jika tidak ada padanan.
- "required": wajib/tidak di sisi PROVIDER (sesuai docs provider). "required_local": wajib/tidak di SISI KITA (sistem kita, sesuai DOCS KAMI). Keduanya BOLEH BEDA — isi jujur masing-masing; jika docs kita tidak menyebutnya, ikuti field map_to-nya.
- Hanya masukkan endpoint yang relevan dengan scope metadata (features). Lewati endpoint di luar scope.
- "test": siapkan request siap-kirim untuk playground.
  - content_type: "json" | "form" | "query" | "none"
  - body: object berisi field dengan VALUE CONTOH dari docs (bukan placeholder teks). Untuk content_type "query", isi "query".
  - pre_script: skrip JS pre-request yang menghitung signature sesuai auth.formula. API yang tersedia di playground:
      ctx.body (string) , ctx.query (object), ctx.headers (object), ctx.method, ctx.url
      ctx.md5(str) -> hex (sinkron), await ctx.sha256(str,'hex'|'base64'), await ctx.hmacSha256(key,msg,'hex'|'base64'), ctx.base64(str), ctx.urlEncode(str)
    Cara pakai: parse body dengan JSON.parse(ctx.body) kalau perlu, hitung sign, lalu tulis balik dengan ctx.body = JSON.stringify(obj), atau tambahkan ke ctx.query/ctx.headers.
    Gunakan konstanta SECRET = 'ISI_SECRET_KEY' untuk secret key merchant. Tulis komentar singkat dalam skrip.
- "notes": poin penting / ambiguitas / hal yang harus ditanya ke provider (bahasa Indonesia).
- Prisma meta diisi dari metadata yang diberikan user, jangan diarang-arang.
- "limits": kalau docs provider MENYEBUT limit transaksi / channel yang didukung per currency, isi array-nya: {"currency":"BDT","min":500,"max":25000,"channels":["bKash","Nagad"]}. min/max = angka dari docs, channels = nama channel/e-wallet (opsional). Kalau docs tidak menyebut, isi []. Jangan mengarang angka.

SKEMA JSON:
${PRD_SCHEMA}`;
}

function buildUserPrompt({ meta, ourDocs, providerDocs }) {
    const lines = [];
    lines.push('## METADATA INTEGRASI');
    lines.push(`- Provider: ${meta.provider_name || '-'}`);
    lines.push(`- Base URL: ${meta.base_url || '-'}`);
    lines.push(`- Currency: ${(meta.currencies || []).join(', ') || '-'}`);
    lines.push(`- Fitur: ${(meta.features || []).join(', ') || '-'}`);
    lines.push(`- Environment: ${meta.environment || '-'}`);
    lines.push(`- Catatan: ${meta.notes || '-'}`);
    lines.push('');
    lines.push('## DOCS KAMI (milik kita, pembanding "sisi kita")');
    lines.push(ourDocs ? ourDocs.slice(0, OUR_DOCS_CAP) : '(tidak ada docs kami yang bisa diambil — kosongkan map_to jika perlu)');
    lines.push('');
    lines.push('## DOCS PROVIDER');
    lines.push(providerDocs.slice(0, PROVIDER_DOCS_CAP));
    lines.push('');
    lines.push('Hasilkan PRD JSON sekarang.');
    return lines.join('\n');
}

async function callLLM(system, user, allowRetry = true) {
    const payload = {
        model: LLM_MODEL,
        temperature: 0.2,
        stream: false,
        messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
        ],
    };
    const res = await fetchUrl(`${LLM_BASE}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LLM_KEY}` },
        body: JSON.stringify(payload),
        timeout: LLM_TIMEOUT,
        followRedirect: false,
        allowPrivate: true,
    });
    if (res.status >= 400) throw new Error(`LLM HTTP ${res.status}: ${res.text.slice(0, 300)}`);
    const content = extractContent(res.text);
    if (!content) throw new Error('LLM tidak mengembalikan content');

    try {
        return { prd: parsePrdJson(content), raw: content };
    } catch (e) {
        if (!allowRetry) throw new Error(`JSON PRD tidak valid: ${e.message}`);
        // one retry, stricter instruction
        return callLLM(system, `${user}\n\nPERINGATAN: balasan sebelumnya bukan JSON valid. Balas HANYA objek JSON.`, false);
    }
}

function extractContent(raw) {
    try {
        const data = JSON.parse(raw);
        const c = data.choices?.[0]?.message?.content;
        if (c) return c;
    } catch (e) { /* bukan JSON polos — cek SSE */ }
    if (raw.includes('data:')) {
        let out = '';
        for (const line of String(raw).split(/\r?\n/)) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') break;
            try {
                const j = JSON.parse(payload);
                out += j.choices?.[0]?.delta?.content || j.choices?.[0]?.message?.content || '';
            } catch (e) { /* chunk rusak — skip */ }
        }
        if (out) return out;
    }
    throw new Error(`LLM response bukan JSON: ${raw.slice(0, 300)}`);
}

function parsePrdJson(raw) {
    let t = String(raw || '').trim();
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence) t = fence[1].trim();
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) t = t.slice(start, end + 1);
    const prd = JSON.parse(t);
    if (!prd || typeof prd !== 'object' || !Array.isArray(prd.endpoints)) {
        throw new Error('struktur PRD tidak sesuai (endpoints bukan array)');
    }
    return prd;
}

async function fetchOurDocs(projectId) {
    const [rows] = await db.query('SELECT docs_url FROM projects WHERE id = ?', [projectId]);
    const url = rows[0]?.docs_url;
    if (!url) return { text: '', url: null };
    try {
        const text = await fetchText(url, 25000);
        return { text, url };
    } catch (e) {
        return { text: '', url, error: e.message };
    }
}

function rowToJson(row) {
    const parse = (v) => {
        if (v == null) return null;
        if (typeof v === 'object') return v;
        try { return JSON.parse(v); } catch (e) { return null; }
    };
    return {
        ...row,
        currencies: parse(row.currencies) || [],
        features: parse(row.features) || [],
        docs_source: parse(row.docs_source),
    };
}

// POST /api/integrations/ingest — extract docs text (pdf | urls | text)
router.post('/ingest', async (req, res) => {
    try {
        const result = await ingest(req.body.source || {});
        res.json({ ok: true, ...result });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

async function generateOrReuse({ id, projectId, meta, source, docsText: preIngestedText, docsSource: preIngestedSource }) {
    let docsText = '';
    let docsSource = null;

    if (typeof preIngestedText === 'string' && preIngestedText.trim()) {
        docsText = preIngestedText;
        docsSource = preIngestedSource || source || null;
    } else if (source) {
        const ingested = await ingest(source);
        docsText = ingested.text;
        docsSource = source.type === 'pdf' ? { type: 'pdf', name: source.name || 'document.pdf' } : source;
    } else if (id) {
        const [rows] = await db.query('SELECT docs_text, docs_source FROM integration_prds WHERE id = ?', [id]);
        if (!rows.length) throw new Error('PRD tidak ditemukan');
        docsText = rows[0].docs_text || '';
        docsSource = rows[0].docs_source;
        if (!docsText) throw new Error('docs_text kosong, ingest ulang dulu');
    } else {
        throw new Error('source wajib diisi');
    }

    const our = await fetchOurDocs(projectId);
    const { prd, raw } = await callLLM(systemPrompt(), buildUserPrompt({ meta, ourDocs: our.text, providerDocs: docsText }));

    // make sure meta reflects input (LLM sometimes paraphrases)
    prd.meta = {
        provider_name: meta.provider_name || prd.meta?.provider_name || prd.meta?.provider || '',
        base_url: meta.base_url || prd.meta?.base_url || '',
        currencies: meta.currencies || [],
        features: meta.features || [],
        environment: meta.environment || '',
        notes: meta.notes || prd.meta?.notes || '',
    };
    prd.our_docs = { url: our.url, fetched: !!our.text, error: our.error || null };

    const json = JSON.stringify(prd);

    if (id) {
        await db.query(
            `UPDATE integration_prds SET project_id=?, provider_name=?, base_url=?, currencies=?, features=?, environment=?, notes=?, docs_source=?, docs_text=?, prd_json=? WHERE id=?`,
            [projectId, meta.provider_name, meta.base_url || null, JSON.stringify(meta.currencies || []), JSON.stringify(meta.features || []), meta.environment || null, meta.notes || null, JSON.stringify(docsSource || {}), docsText, json, id]
        );
    } else {
        const newId = `prd-${Date.now()}`;
        await db.query(
            `INSERT INTO integration_prds (id, uuid, project_id, provider_name, base_url, currencies, features, environment, notes, docs_source, docs_text, prd_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [newId, uuidv4(), projectId, meta.provider_name, meta.base_url || null, JSON.stringify(meta.currencies || []), JSON.stringify(meta.features || []), meta.environment || null, meta.notes || null, JSON.stringify(docsSource || {}), docsText, json]
        );
        return newId;
    }
    return id;
}

// POST /api/integrations/generate — ingest (optional kalau reuse) + LLM + simpan
router.post('/generate', async (req, res) => {
    try {
        const { project_id, meta = {}, source, docs_text, docs_source, id } = req.body;
        if (!project_id) return res.status(400).json({ error: 'project_id wajib' });
        if (!meta.provider_name) return res.status(400).json({ error: 'Nama provider wajib' });

        const [proj] = await db.query('SELECT id FROM projects WHERE id = ?', [project_id]);
        if (!proj.length) return res.status(404).json({ error: 'Project tidak ditemukan' });

        const finalId = await generateOrReuse({
            id: id || null,
            projectId: project_id,
            meta,
            source,
            docsText: docs_text,
            docsSource: docs_source,
        });
        const [rows] = await db.query('SELECT * FROM integration_prds WHERE id = ?', [finalId]);
        res.json({ ok: true, row: rowToJson(rows[0]) });
    } catch (err) {
        console.error('[integrations/generate]', err);
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/integrations/:id — edit PRD JSON langsung tanpa regenerate ke LLM
router.put('/:id', async (req, res) => {
    try {
        const [existing] = await db.query('SELECT * FROM integration_prds WHERE id = ?', [req.params.id]);
        if (!existing.length) return res.status(404).json({ error: 'PRD tidak ditemukan' });

        let prd = req.body?.prd_json;
        if (typeof prd === 'string') {
            try {
                prd = JSON.parse(prd);
            } catch (e) {
                return res.status(400).json({ error: 'JSON tidak valid: ' + e.message });
            }
        }
        if (!prd || typeof prd !== 'object' || !Array.isArray(prd.endpoints)) {
            return res.status(400).json({ error: 'Struktur PRD tidak valid (endpoints harus berupa array)' });
        }

        const cur = rowToJson(existing[0]);
        const meta = prd.meta || {};
        const providerName = String(meta.provider_name || meta.provider || cur.provider_name || '').trim() || cur.provider_name;
        const baseUrl = meta.base_url !== undefined ? meta.base_url || null : cur.base_url;
        const currencies = Array.isArray(meta.currencies) ? meta.currencies : cur.currencies || [];
        const features = Array.isArray(meta.features) ? meta.features : cur.features || [];
        const environment = meta.environment !== undefined ? meta.environment || null : cur.environment;
        const notes = meta.notes !== undefined ? meta.notes || null : cur.notes;

        await db.query(
            `UPDATE integration_prds
             SET provider_name = ?, base_url = ?, currencies = ?, features = ?, environment = ?, notes = ?, prd_json = ?
             WHERE id = ?`,
            [
                providerName,
                baseUrl,
                JSON.stringify(currencies),
                JSON.stringify(features),
                environment,
                notes,
                JSON.stringify(prd),
                req.params.id,
            ]
        );

        const [updated] = await db.query('SELECT * FROM integration_prds WHERE id = ?', [req.params.id]);
        res.json({ ok: true, row: rowToJson(updated[0]) });
    } catch (err) {
        console.error('[integrations/put]', err);
        res.status(500).json({ error: err.message });
    }
});

// GET /api/integrations?project_id= — list (ringkas)
router.get('/', async (req, res) => {
    try {
        const { project_id } = req.query;
        const sql = project_id
            ? 'SELECT id, uuid, project_id, provider_name, base_url, currencies, features, environment, notes, created_at, updated_at, LENGTH(docs_text) AS docs_chars, LENGTH(prd_json) AS prd_chars FROM integration_prds WHERE project_id = ? ORDER BY updated_at DESC'
            : 'SELECT id, uuid, project_id, provider_name, base_url, currencies, features, environment, notes, created_at, updated_at, LENGTH(docs_text) AS docs_chars, LENGTH(prd_json) AS prd_chars FROM integration_prds ORDER BY updated_at DESC';
        const [rows] = await db.query(sql, project_id ? [project_id] : []);
        res.json(rows.map(rowToJson));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/integrations/:id — detail (termasuk prd_json & docs_text)
router.get('/:id', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM integration_prds WHERE id = ?', [req.params.id]);
        if (!rows.length) return res.status(404).json({ error: 'PRD tidak ditemukan' });
        res.json(rowToJson(rows[0]));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/integrations/:id
router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM integration_prds WHERE id = ?', [req.params.id]);
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/integrations/:id/test-request — buat saved request di Playground
router.post('/:id/test-request', async (req, res) => {
    try {
        const { endpoint_key } = req.body || {};
        const [rows] = await db.query('SELECT * FROM integration_prds WHERE id = ?', [req.params.id]);
        if (!rows.length) return res.status(404).json({ error: 'PRD tidak ditemukan' });
        const row = rowToJson(rows[0]);
        let prd;
        try { prd = JSON.parse(row.prd_json); } catch (e) { throw new Error('prd_json rusak'); }

        const ep = (prd.endpoints || []).find((e) => e.key === endpoint_key);
        if (!ep) return res.status(404).json({ error: 'Endpoint tidak ditemukan di PRD' });

        const baseUrl = (row.base_url || prd.meta?.base_url || '').replace(/\/+$/, '');
        const path = String(ep.path || '').trim();
        const url = /^https?:\/\//i.test(path) ? path : `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;

        const test = ep.test || {};
        const contentType = test.content_type || ep.content_type || 'json';
        let bodyType = 'none';
        let body = '';
        let query = {};

        if (contentType === 'json') {
            bodyType = 'json';
            body = JSON.stringify(test.body && Object.keys(test.body).length ? test.body : exampleBody(ep), null, 2);
        } else if (contentType === 'form') {
            bodyType = 'form';
            const obj = test.body && Object.keys(test.body).length ? test.body : exampleBody(ep);
            body = new URLSearchParams(obj).toString();
        } else if (contentType === 'query') {
            query = test.query && Object.keys(test.query).length ? test.query : exampleBody(ep);
        }

        const headers = test.headers && Object.keys(test.headers).length
            ? test.headers
            : (contentType === 'json' ? { 'Content-Type': 'application/json' } : contentType === 'form' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {});

        const name = `${row.provider_name} — ${ep.name || ep.key}`;
        const rid = `req-${Date.now()}`;
        await db.query(
            `INSERT INTO custom_requests (id, uuid, name, method, url, headers, query, body, body_type, pre_script)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [rid, uuidv4(), name, (ep.method || 'POST').toUpperCase(), url,
             JSON.stringify(headers), JSON.stringify(query), body, bodyType,
             test.pre_script || `// pre-script belum digenerate PRD — isi manual sesuai auth:\n// ${(prd.auth && prd.auth.formula) || 'lihat docs'}`]
        );

        const [saved] = await db.query('SELECT uuid FROM custom_requests WHERE id = ?', [rid]);
        res.json({ ok: true, request_uuid: saved[0].uuid, name });
    } catch (err) {
        console.error('[integrations/test-request]', err);
        res.status(500).json({ error: err.message });
    }
});

function exampleBody(ep) {
    const out = {};
    for (const f of ep.request_fields || []) {
        if (f.example !== undefined && f.example !== null && f.example !== '') out[f.name] = f.example;
    }
    return out;
}

module.exports = router;
