require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { mountAuth } = require('./lib/security');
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

app.set('trust proxy', 1);

const allowedOrigin = (process.env.ALLOWED_ORIGIN || '').trim();
app.use(
    cors(
        allowedOrigin
            ? { origin: allowedOrigin.split(',').map((s) => s.trim()), credentials: true }
            : {}
    )
);

// Webhook receiver must see the raw body, so it is mounted before express.json().
app.use('/cb', express.text({ type: '*/*', limit: '5mb' }), callbackReceiver);

app.use(express.json({ limit: '10mb' }));

// Optional password/token authentication (active when APP_ACCESS_TOKEN is set).
mountAuth(app, express);

app.use(express.static(path.join(__dirname, 'public')));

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
});
