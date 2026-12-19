const express = require('express');
const router = express.Router();
const db = require('../db');
const { fetchUrl } = require('../lib/fetch');
const { encrypt, decrypt, buildRawParams, generateTransactionCode } = require('../encrypt');

router.post('/:project', async (req, res) => {
    try {
        const { project } = req.params;
        const { endpointId, merchantId, params, baseUrlOverride } = req.body;

        // Get project from DB
        const [projects] = await db.query('SELECT * FROM projects WHERE id = ?', [project]);
        if (projects.length === 0) {
            return res.status(404).json({ error: 'Project not found' });
        }
        const projectData = projects[0];

        // Get endpoint from DB
        const [endpoints] = await db.query('SELECT * FROM endpoints WHERE id = ? AND project_id = ?', [endpointId, project]);
        if (endpoints.length === 0) {
            return res.status(404).json({ error: 'Endpoint not found' });
        }
        const endpoint = endpoints[0];

        const credentials = req.body.credentials || {};
        const { api_key, secret_key, merchant_code } = credentials;

        if (!api_key || !secret_key || !merchant_code) {
            return res.status(400).json({ error: 'Missing credentials' });
        }

        const finalParams = { ...params };

        console.log(`[PROXY] baseUrlOverride: ${baseUrlOverride || '(none)'}`);
        console.log(`[PROXY] project base_url: ${projectData.base_url}`);

        finalParams.merchant_code = merchant_code;
        finalParams.merchant_api_key = api_key;

        if (finalParams.transaction_code && finalParams.transaction_code.startsWith('auto:')) {
            const prefix = finalParams.transaction_code.replace('auto:', '') || 'DP-V1';
            finalParams.transaction_code = generateTransactionCode(prefix);
        }

        if (!finalParams.transaction_timestamp) {
            finalParams.transaction_timestamp = Math.floor(Date.now() / 1000);
        }

        const rawParams = buildRawParams(finalParams);
        const encryptedKey = encrypt(rawParams, api_key, secret_key);

        let requestUrl = endpoint.path.replace(/\{(\w+)\}/g, (match, name) => {
            const value = finalParams[name];
            return value !== undefined && value !== null && value !== '' ? encodeURIComponent(value) : match;
        });
        if (endpoint.use_key_param) {
            requestUrl += `?key=${encryptedKey}`;
        }

        const fullUrl = `${baseUrlOverride || projectData.base_url}${requestUrl}`;

        const requestBody = endpoint.use_key_param ? null : JSON.stringify({ key: encryptedKey });

        const requestOptions = {
            method: endpoint.method,
            headers: {
                'Content-Type': 'application/json'
            },
            signal: AbortSignal.timeout(15000)
        };

        if (requestBody) {
            requestOptions.body = requestBody;
        }

        let response;
        const startedAt = Date.now();
        try {
            console.log(`[PROXY] ${endpoint.method} ${fullUrl}`);
            response = await fetchUrl(fullUrl, requestOptions);
            console.log(`[PROXY] Response: ${response.status} (${Date.now() - startedAt}ms)`);
        } catch (fetchErr) {
            const durationMs = Date.now() - startedAt;
            console.error(`[PROXY] Fetch error: ${fetchErr.message}`);
            return res.json({
                success: false,
                request: {
                    rawParams,
                    encryptedKey,
                    url: fullUrl,
                    method: endpoint.method,
                    headers: { 'Content-Type': 'application/json' },
                    body: { key: encryptedKey }
                },
                response: {
                    status: 0,
                    raw: { error: fetchErr.message },
                    decrypted: null,
                    durationMs
                }
            });
        }
        const durationMs = Date.now() - startedAt;
        const responseData = await response.json().catch(() => null);

        const resHeaders = {};
        if (response.headers && typeof response.headers === 'object') {
            const entries =
                typeof response.headers.forEach === 'function'
                    ? (() => {
                          const out = [];
                          response.headers.forEach((value, key) => out.push([key, value]));
                          return out;
                      })()
                    : Object.entries(response.headers);
            entries.forEach(([key, value]) => {
                resHeaders[key] = value;
            });
        }

        let decryptedData = null;
        if (responseData && responseData.data) {
            try {
                decryptedData = decrypt(responseData.data, api_key, secret_key);
                try {
                    decryptedData = JSON.parse(decryptedData);
                } catch (e) {
                    // Keep as string if not JSON
                }
            } catch (e) {
                decryptedData = 'Failed to decrypt';
            }
        }

        res.json({
            success: true,
            request: {
                rawParams,
                encryptedKey,
                url: fullUrl,
                method: endpoint.method,
                headers: { 'Content-Type': 'application/json' },
                body: endpoint.use_key_param ? { key: encryptedKey } : { key: encryptedKey }
            },
            response: {
                status: response.status,
                raw: responseData,
                decrypted: decryptedData,
                headers: resHeaders,
                durationMs
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
