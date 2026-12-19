const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { URL } = require('url');

const COOKIE_NAME = 'api_client_session';

/* ----------------------------- SSRF Protection ----------------------------- */
function isPrivateIpv4(ip) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10/8, loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
}

function isPrivateIp(ip) {
    if (!ip) return true;
    const clean = ip.replace(/^::ffff:/i, '');
    if (net.isIPv4(clean)) return isPrivateIpv4(clean);
    if (net.isIPv6(clean)) {
        const low = clean.toLowerCase();
        if (low === '::1' || low === '::') return true;
        if (low.startsWith('fc') || low.startsWith('fd')) return true; // unique local
        if (low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true; // link-local
        return false;
    }
    return true;
}

async function assertSafeUrl(rawUrl) {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error(`Unsupported protocol: ${parsed.protocol}`);
    }

    if (process.env.BLOCK_PRIVATE_TARGETS !== 'true') {
        return parsed;
    }

    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
        throw new Error('Blocked private/local target host');
    }

    if (net.isIP(host)) {
        if (isPrivateIp(host)) throw new Error('Blocked private/internal IP target');
        return parsed;
    }

    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
        throw new Error('Target resolves to a blocked private/internal IP');
    }
    return parsed;
}

/* ----------------------------- Auth Middleware ----------------------------- */
function getAccessToken() {
    return (process.env.APP_ACCESS_TOKEN || '').trim();
}

function signSession(token) {
    return crypto.createHmac('sha256', token).update('api-client-session-v1').digest('hex');
}

function timingSafeEqualStr(a, b) {
    const ba = Buffer.from(String(a || ''));
    const bb = Buffer.from(String(b || ''));
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
}

function parseCookies(header) {
    const out = {};
    if (!header) return out;
    header.split(';').forEach((part) => {
        const eq = part.indexOf('=');
        if (eq > 0) {
            out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
        }
    });
    return out;
}

function isAuthenticated(req) {
    const token = getAccessToken();
    if (!token) return true;

    const auth = String(req.headers.authorization || '');
    if (auth.startsWith('Bearer ') && timingSafeEqualStr(auth.slice(7).trim(), token)) {
        return true;
    }

    const cookies = parseCookies(req.headers.cookie);
    if (cookies[COOKIE_NAME] && timingSafeEqualStr(cookies[COOKIE_NAME], signSession(token))) {
        return true;
    }

    return false;
}

function loginPageHtml(errorMsg = '') {
    const errBlock = errorMsg
        ? `<div class="error-box" role="alert">${String(errorMsg).replace(/[<>&"']/g, '')}</div>`
        : '';
    return `<!doctype html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Sign in: Payment API Client</title>
    <link rel="stylesheet" href="/theme.css" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <style>
        .login-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .login-box { width: min(380px, 100%); background: var(--bg-surface); border: 1px solid var(--border-control); border-radius: var(--radius-lg); padding: 24px; }
        .login-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; }
        .login-box h1 { font-size: 1rem; font-weight: 600; color: var(--text-main); }
        .login-sub { font-size: 0.8125rem; color: var(--text-dim); margin-bottom: 16px; }
        .login-box label { display: block; font-size: 0.78rem; font-weight: 500; color: var(--text-sub); margin-bottom: 6px; }
        .login-box input { width: 100%; margin-bottom: 14px; }
        .login-box button { width: 100%; height: 38px; }
    </style>
</head>
<body>
    <main class="login-wrap">
        <form class="login-box" method="POST" action="/auth/login">
            <div class="login-brand">
                <span class="brand-rule" aria-hidden="true"></span>
                <h1>Payment API Client</h1>
            </div>
            <p class="login-sub">Enter your workspace access password to continue.</p>
            <label for="accessToken">Access Password</label>
            <input id="accessToken" name="token" type="password" autocomplete="current-password" required autofocus placeholder="Enter password" />
            <button type="submit" class="btn btn-primary">Sign In</button>
            ${errBlock}
        </form>
    </main>
</body>
</html>`;
}

function mountAuth(app, express) {
    app.get('/login', (req, res) => {
        if (isAuthenticated(req)) return res.redirect('/');
        res.status(200).type('html').send(loginPageHtml());
    });

    app.get('/auth/status', (req, res) => {
        res.json({ enabled: !!getAccessToken(), authenticated: isAuthenticated(req) });
    });

    app.post('/auth/login', express.urlencoded({ extended: false }), (req, res) => {
        const expected = getAccessToken();
        if (!expected) return res.redirect('/');

        const submitted = String(req.body?.token || '').trim();
        if (!timingSafeEqualStr(submitted, expected)) {
            if (req.is('application/json')) return res.status(401).json({ error: 'Invalid access password' });
            return res.status(401).type('html').send(loginPageHtml('Invalid access password.'));
        }

        const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
        const sig = signSession(expected);
        const parts = [
            `${COOKIE_NAME}=${encodeURIComponent(sig)}`,
            'Path=/',
            'HttpOnly',
            'SameSite=Lax',
            'Max-Age=2592000',
        ];
        if (isSecure) parts.push('Secure');
        res.setHeader('Set-Cookie', parts.join('; '));

        if (req.is('application/json')) return res.json({ ok: true });
        return res.redirect('/');
    });

    app.post('/auth/logout', (req, res) => {
        res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
        if (req.is('application/json')) return res.json({ ok: true });
        return res.redirect('/login');
    });

    app.use((req, res, next) => {
        if (!getAccessToken()) return next();

        // Allow login page, auth routes, webhook receiver, and base stylesheet
        if (
            req.path === '/login' ||
            req.path.startsWith('/auth/') ||
            req.path === '/theme.css' ||
            req.path === '/cb' ||
            req.path.startsWith('/cb/')
        ) {
            return next();
        }

        if (isAuthenticated(req)) return next();

        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        return res.redirect('/login');
    });
}

module.exports = { assertSafeUrl, mountAuth, isAuthenticated };
