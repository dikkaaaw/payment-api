const express = require('express');
const router = express.Router();
const { fetchUrl } = require('../lib/fetch');

// POST /api/custom/send - raw passthrough for the Custom / Playground project
router.post('/send', async (req, res) => {
    const { method = 'GET', url, headers = {}, body = null } = req.body;

    if (!url) {
        return res.status(400).json({ error: 'url is required' });
    }

    const upperMethod = String(method).toUpperCase();
    const sendBody = ['GET', 'HEAD'].includes(upperMethod) ? null : body || null;

    const finalHeaders = { ...headers };
    if (sendBody && !Object.keys(finalHeaders).some((k) => k.toLowerCase() === 'content-length')) {
        finalHeaders['Content-Length'] = Buffer.byteLength(sendBody);
    }

    const startedAt = Date.now();
    try {
        const result = await fetchUrl(url, {
            method: upperMethod,
            headers: finalHeaders,
            body: sendBody
        });
        const parsed = await result.json();

        res.json({
            success: true,
            request: { method: upperMethod, url, headers: finalHeaders, body: sendBody },
            response: {
                status: result.status,
                raw: parsed,
                text: result.text,
                durationMs: Date.now() - startedAt
            }
        });
    } catch (err) {
        res.json({
            success: false,
            error: err.message,
            request: { method: upperMethod, url, headers: finalHeaders, body: sendBody },
            response: {
                status: 0,
                raw: { error: err.message },
                text: '',
                durationMs: Date.now() - startedAt
            }
        });
    }
});

module.exports = router;
