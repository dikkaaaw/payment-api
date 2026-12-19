const https = require('https');
const http = require('http');
const { URL } = require('url');

function fetchUrl(url, options = {}, _redirectsLeft = 5) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(url);
        const isHttps = parsed.protocol === 'https:';
        const lib = isHttps ? https : http;

        const reqOptions = {
            hostname: parsed.hostname,
            port: parsed.port || (isHttps ? 443 : 80),
            path: parsed.pathname + parsed.search,
            method: options.method || 'GET',
            headers: options.headers || {},
            rejectUnauthorized: false,
            timeout: options.timeout || 15000
        };

        const req = lib.request(reqOptions, (res) => {
            const status = res.statusCode;

            // Optional redirect following (used by docs fetcher; off by default
            // so proxy/playground keeps its exact status-echo behavior).
            if (options.followRedirect && status >= 300 && status < 400 && res.headers.location) {
                res.resume(); // drain
                const next = new URL(res.headers.location, url).toString();
                return resolve(fetchUrl(next, options, _redirectsLeft - 1));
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
                    json: () => Promise.resolve(jsonBody)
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
