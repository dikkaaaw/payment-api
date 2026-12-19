require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const { mountAuth, createRateLimiter } = require('./lib/security');
const projectsRouter = require('./routes/projects');
const configRouter = require('./routes/config');
const proxyRouter = require('./routes/proxy');
const serverControlRouter = require('./routes/server-control');
const merchantsRouter = require('./routes/merchants');
const historyRouter = require('./routes/history');
const customRouter = require('./routes/custom');
const customRequestsRouter = require('./routes/custom-requests');
const scriptPresetsRouter = require('./routes/script-presets');
const callbacksRouter = require('./routes/callbacks');
const callbackReceiver = require('./routes/callback-receiver');
const integrationsRouter = require('./routes/integrations');

const app = express();
const HOST = process.env.SERVER_HOST || '127.0.0.1';
const PORT = process.env.SERVER_PORT || 3001;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
});

const allowedOrigin = (process.env.ALLOWED_ORIGIN || '').trim();
app.use(
    cors(
        allowedOrigin
            ? { origin: allowedOrigin.split(',').map((s) => s.trim()), credentials: true }
            : {}
    )
);

const webhookLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: parseInt(process.env.WEBHOOK_RATE_LIMIT_MAX || '120', 10) || 120,
    message: 'Too many webhook requests.',
});

const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: parseInt(process.env.API_RATE_LIMIT_MAX || '240', 10) || 240,
    message: 'Too many API requests. Please slow down.',
});

// Webhook receiver must see the raw body, so it is mounted before express.json().
app.use('/cb', webhookLimiter, express.text({ type: '*/*', limit: '5mb' }), callbackReceiver);

app.use(express.json({ limit: '10mb' }));

// Optional password/token authentication (active when APP_ACCESS_TOKEN is set).
mountAuth(app, express);

// Clean URLs without .html extension
app.get('/integrasi.html', (req, res) => res.redirect(301, '/integrasi'));
app.get('/index.html', (req, res) => res.redirect(301, '/'));
app.get('/integrasi', (req, res) => {
    if (req.path === '/integrasi/') return res.redirect(301, '/integrasi');
    res.sendFile(path.join(__dirname, 'public', 'integrasi.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', apiLimiter);
app.use('/api/projects', projectsRouter);
app.use('/api/config', configRouter);
app.use('/api/proxy', proxyRouter);
app.use('/api/server', serverControlRouter);
app.use('/api/merchants', merchantsRouter);
app.use('/api/history', historyRouter);
app.use('/api/custom', customRouter);
app.use('/api/custom-requests', customRequestsRouter);
app.use('/api/script-presets', scriptPresetsRouter);
app.use('/api/callbacks', callbacksRouter);
app.use('/api/integrations', integrationsRouter);

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, HOST, () => {
    console.log(`API Client running at http://${HOST}:${PORT}`);

    // Initial DB retention prune + SQLite WAL checkpoint, then repeat every 30 minutes
    const runMaintenance = () => {
        if (typeof db.maintenance === 'function') {
            db.maintenance().catch((err) => console.error('[db/maintenance]', err.message));
        }
    };
    runMaintenance();
    const maintTimer = setInterval(runMaintenance, 30 * 60 * 1000);
    maintTimer.unref();
});
