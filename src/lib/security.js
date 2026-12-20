const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { URL } = require('url');

const COOKIE_NAME = 'api_client_session';
const MAX_TRACKED_IPS = 10000;

function getClientIp(req) {
    const raw = req.ip || req.socket?.remoteAddress || 'unknown';
    return String(raw).replace(/^::ffff:/i, '');
}

function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[ch]));
}

function sanitizeNextPath(raw) {
    const val = String(raw || '').trim();
    if (!val || !val.startsWith('/') || val.startsWith('//') || /[\\\r\n]/.test(val)) return '/';
    if (val === '/integrasi.html' || val === '/integrasi/') return '/integrasi';
    if (val === '/index.html') return '/';
    if (val === '/login' || val.startsWith('/auth/') || val.startsWith('/api/')) return '/';
    return val;
}

function formatDuration(seconds) {
    const secs = Math.max(1, Math.ceil(seconds));
    if (secs < 60) return `${secs} second${secs === 1 ? '' : 's'}`;
    const mins = Math.ceil(secs / 60);
    return `${mins} minute${mins === 1 ? '' : 's'}`;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function enforceMapCap(map) {
    if (map.size < MAX_TRACKED_IPS) return;
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
}

/* ----------------------------- Rate Limiter ----------------------------- */
function createRateLimiter({
    windowMs = 60 * 1000,
    max = 120,
    message = 'Too many requests. Please slow down and try again shortly.',
    keyGenerator = getClientIp,
} = {}) {
    const buckets = new Map();

    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of buckets) {
            if (entry.resetAt <= now) buckets.delete(key);
        }
    }, Math.min(windowMs, 5 * 60 * 1000));
    sweep.unref();

    return function rateLimitMiddleware(req, res, next) {
        const now = Date.now();
        const key = keyGenerator(req);
        let entry = buckets.get(key);

        if (!entry || entry.resetAt <= now) {
            enforceMapCap(buckets);
            entry = { count: 0, resetAt: now + windowMs };
            buckets.set(key, entry);
        }

        entry.count += 1;
        const remaining = Math.max(0, max - entry.count);
        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

        res.setHeader('X-RateLimit-Limit', String(max));
        res.setHeader('X-RateLimit-Remaining', String(remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

        if (entry.count > max) {
            res.setHeader('Retry-After', String(retryAfterSec));
            if (req.path.startsWith('/api/') || req.is('application/json') || !req.accepts('html')) {
                return res.status(429).json({ error: message, retryAfterSeconds: retryAfterSec });
            }
            return res.status(429).type('text/plain').send(`${message} Retry after ${formatDuration(retryAfterSec)}.`);
        }

        return next();
    };
}

/* --------------------------- Login Brute-Force Guard --------------------------- */
function createLoginGuard() {
    const maxAttempts = Math.max(1, parseInt(process.env.LOGIN_MAX_ATTEMPTS || '5', 10) || 5);
    const windowMs = Math.max(10000, parseInt(process.env.LOGIN_WINDOW_MS || String(15 * 60 * 1000), 10) || 15 * 60 * 1000);
    const baseLockoutMs = Math.max(10000, parseInt(process.env.LOGIN_LOCKOUT_MS || String(15 * 60 * 1000), 10) || 15 * 60 * 1000);
    const maxLockoutMs = baseLockoutMs * 4; // Progressive escalation up to 4x (default 60 min)

    const records = new Map();

    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [ip, rec] of records) {
            const inactiveUntil = Math.max(rec.windowEndsAt, rec.lockedUntil);
            if (inactiveUntil + windowMs <= now) records.delete(ip);
        }
    }, 5 * 60 * 1000);
    sweep.unref();

    function check(ip) {
        const now = Date.now();
        const rec = records.get(ip);
        if (!rec) {
            return { blocked: false, retryAfterSec: 0, remainingAttempts: maxAttempts };
        }
        if (rec.lockedUntil > now) {
            return {
                blocked: true,
                retryAfterSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
                remainingAttempts: 0,
            };
        }
        if (rec.windowEndsAt <= now) {
            rec.failures = 0;
            rec.windowEndsAt = now + windowMs;
        }
        return {
            blocked: false,
            retryAfterSec: 0,
            remainingAttempts: Math.max(0, maxAttempts - rec.failures),
        };
    }

    function recordFailure(ip) {
        const now = Date.now();
        let rec = records.get(ip);
        if (!rec) {
            enforceMapCap(records);
            rec = { failures: 0, windowEndsAt: now + windowMs, lockedUntil: 0, strikes: 0 };
            records.set(ip, rec);
        }

        if (rec.windowEndsAt <= now && rec.lockedUntil <= now) {
            rec.failures = 0;
            rec.windowEndsAt = now + windowMs;
        }

        rec.failures += 1;
        if (rec.failures >= maxAttempts) {
            rec.strikes = Math.min(rec.strikes + 1, 3);
            const lockoutMs = Math.min(baseLockoutMs * Math.pow(2, rec.strikes - 1), maxLockoutMs);
            rec.lockedUntil = now + lockoutMs;
            rec.failures = 0;
            rec.windowEndsAt = rec.lockedUntil + windowMs;
            return {
                blocked: true,
                retryAfterSec: Math.max(1, Math.ceil(lockoutMs / 1000)),
                remainingAttempts: 0,
            };
        }

        return {
            blocked: false,
            retryAfterSec: 0,
            remainingAttempts: Math.max(0, maxAttempts - rec.failures),
        };
    }

    function recordSuccess(ip) {
        records.delete(ip);
    }

    return { check, recordFailure, recordSuccess, maxAttempts };
}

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

function loginPageHtml(errorMsg = '', { nextPath = '/', locked = false } = {}) {
    const errBlock = errorMsg
        ? `<div class="error-box" role="alert">${escapeHtml(errorMsg)}</div>`
        : '';
    const safeNext = sanitizeNextPath(nextPath);
    const disabledAttr = locked ? 'disabled' : '';
    return `<!doctype html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Sign in: Payment API Client</title>
    <link rel="stylesheet" href="/theme.css" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <style>
        .login-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .login-box { width: min(380px, 100%); background: var(--bg-surface); border: 1px solid var(--hairline); border-radius: var(--radius-lg); padding: 26px; box-shadow: var(--shadow-overlay); }
        .login-brand { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
        .login-box h1 { font-size: 1.05rem; font-weight: 600; color: var(--text-main); letter-spacing: -0.015em; }
        .login-sub { font-size: 0.8125rem; color: var(--text-dim); margin-bottom: 18px; line-height: 1.5; }
        .login-box label { display: block; font-size: 0.78rem; font-weight: 500; color: var(--text-sub); margin-bottom: 6px; }
        .login-box input { width: 100%; margin-bottom: 14px; }
        .login-box button { width: 100%; height: 38px; }
    </style>
</head>
<body>
    <main class="login-wrap">
        <form class="login-box" method="POST" action="/auth/login">
            <div class="login-brand">
                <h1>Payment API Client</h1>
                <span class="version">v1.0</span>
            </div>
            <p class="login-sub">Enter your workspace access password to continue.</p>
            <input type="hidden" name="next" value="${escapeHtml(safeNext)}" />
            <label for="accessToken">Access Password</label>
            <input id="accessToken" name="token" type="password" autocomplete="current-password" required autofocus placeholder="Enter password" ${disabledAttr} />
            <button type="submit" class="btn btn-primary" ${disabledAttr}>Sign In</button>
            ${errBlock}
        </form>
    </main>
</body>
</html>`;
}

function mountAuth(app, express) {
    const loginGuard = createLoginGuard();
    const authPageLimiter = createRateLimiter({
        windowMs: 60 * 1000,
        max: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '30', 10) || 30,
        message: 'Too many authentication requests. Please wait a moment.',
    });

    app.get('/login', authPageLimiter, (req, res) => {
        const nextPath = sanitizeNextPath(req.query?.next);
        if (isAuthenticated(req)) return res.redirect(nextPath);
        const status = loginGuard.check(getClientIp(req));
        if (status.blocked) {
            res.setHeader('Retry-After', String(status.retryAfterSec));
            return res
                .status(429)
                .type('html')
                .send(
                    loginPageHtml(
                        `Too many failed login attempts. Try again in ${formatDuration(status.retryAfterSec)}.`,
                        { nextPath, locked: true }
                    )
                );
        }
        res.status(200).type('html').send(loginPageHtml('', { nextPath }));
    });

    app.get('/auth/status', authPageLimiter, (req, res) => {
        res.json({ enabled: !!getAccessToken(), authenticated: isAuthenticated(req) });
    });

    app.post('/auth/login', authPageLimiter, express.urlencoded({ extended: false }), async (req, res) => {
        const expected = getAccessToken();
        const nextPath = sanitizeNextPath(req.body?.next || req.query?.next);
        if (!expected) return res.redirect(nextPath);

        const ip = getClientIp(req);
        const preCheck = loginGuard.check(ip);
        if (preCheck.blocked) {
            const msg = `Too many failed login attempts. Try again in ${formatDuration(preCheck.retryAfterSec)}.`;
            res.setHeader('Retry-After', String(preCheck.retryAfterSec));
            if (req.is('application/json')) {
                return res.status(429).json({ error: msg, retryAfterSeconds: preCheck.retryAfterSec });
            }
            return res.status(429).type('html').send(loginPageHtml(msg, { nextPath, locked: true }));
        }

        const submitted = String(req.body?.token || '').trim();
        if (!timingSafeEqualStr(submitted, expected)) {
            await sleep(250 + Math.floor(Math.random() * 100));
            const failState = loginGuard.recordFailure(ip);
            if (failState.blocked) {
                const msg = `Too many failed login attempts. Locked for ${formatDuration(failState.retryAfterSec)}.`;
                res.setHeader('Retry-After', String(failState.retryAfterSec));
                if (req.is('application/json')) {
                    return res.status(429).json({ error: msg, retryAfterSeconds: failState.retryAfterSec });
                }
                return res.status(429).type('html').send(loginPageHtml(msg, { nextPath, locked: true }));
            }
            const rem = failState.remainingAttempts;
            const msg = `Invalid access password. ${rem} attempt${rem === 1 ? '' : 's'} remaining.`;
            if (req.is('application/json')) {
                return res.status(401).json({ error: msg, remainingAttempts: rem });
            }
            return res.status(401).type('html').send(loginPageHtml(msg, { nextPath }));
        }

        loginGuard.recordSuccess(ip);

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
        return res.redirect(nextPath);
    });

    app.post('/auth/logout', authPageLimiter, (req, res) => {
        res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
        if (req.is('application/json')) return res.json({ ok: true });
        return res.redirect('/login');
    });

    app.use(async (req, res, next) => {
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

        const hasAuthHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.trim() !== '';
        const ip = getClientIp(req);

        // Protect Bearer-token endpoint guessing against brute force
        if (hasAuthHeader) {
            const preCheck = loginGuard.check(ip);
            if (preCheck.blocked) {
                res.setHeader('Retry-After', String(preCheck.retryAfterSec));
                return res.status(429).json({
                    error: `Too many failed authentication attempts. Try again in ${formatDuration(preCheck.retryAfterSec)}.`,
                    retryAfterSeconds: preCheck.retryAfterSec,
                });
            }
        }

        if (isAuthenticated(req)) {
            if (hasAuthHeader) loginGuard.recordSuccess(ip);
            return next();
        }

        if (hasAuthHeader) {
            await sleep(250 + Math.floor(Math.random() * 100));
            const failState = loginGuard.recordFailure(ip);
            if (failState.blocked) {
                res.setHeader('Retry-After', String(failState.retryAfterSec));
                return res.status(429).json({
                    error: `Too many failed authentication attempts. Locked for ${formatDuration(failState.retryAfterSec)}.`,
                    retryAfterSeconds: failState.retryAfterSec,
                });
            }
        }

        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const target = sanitizeNextPath(req.originalUrl || req.path);
        const loginUrl = target && target !== '/' ? `/login?next=${encodeURIComponent(target)}` : '/login';
        return res.redirect(loginUrl);
    });
}

module.exports = { assertSafeUrl, mountAuth, isAuthenticated, createRateLimiter };
