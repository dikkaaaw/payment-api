const https = require('https');
const http = require('http');
const { assertSafeUrl } = require('./security');

async function fetchUrl(url, options = {}, _redirectsLeft = 5) {
    if (_redirectsLeft < 0) {
        throw new Error('Too many redirects');
    }

    const parsed = options.allowPrivate ? new URL(url) : await assertSafeUrl(url);

    return new Promise((resolve, reject) => {
        const isHttps = parsed.protocol === 'https:';
        const lib = isHttps ? https : http;

        const reqOptions = {
            hostname: parsed.hostname,
            port: parsed.port || (isHttps ? 443 : 80),
            path: parsed.pathname + parsed.search,
            method: options.method || 'GET',
            headers: options.headers || {},
            rejectUnauthorized: false,
            timeout: options.timeout || 15000,
        };

        const req = lib.request(reqOptions, (res) => {
            const status = res.statusCode;

            // Optional redirect following (used by docs fetcher; off by default
            // so proxy/playground keeps its exact status-echo behavior).
            if (options.followRedirect && status >= 300 && status < 400 && res.headers.location) {
                res.resume(); // drain
                const next = new URL(res.headers.location, url).toString();
                return fetchUrl(next, options, _redirectsLeft - 1).then(resolve, reject);
            }

            let body = '';
            res.on('data', (chunk) => (body += chunk));
            res.on('end', () => {
                let jsonBody = null;
                try {
                    jsonBody = JSON.parse(body);
                } catch (e) {
                    jsonBody = body;
                }
                resolve({
                    status,
                    text: body,
                    headers: res.headers,
                    json: () => Promise.resolve(jsonBody),
                });
            });
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error(`Request timeout (${options.timeout || 15000}ms)`));
        });

        if (options.body) req.write(options.body);
        req.end();
    });
}

module.exports = { fetchUrl };
