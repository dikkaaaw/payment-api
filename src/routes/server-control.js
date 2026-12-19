const express = require('express');
const router = express.Router();
const { exec, execFile, spawn } = require('child_process');
const net = require('net');
const fs = require('fs');
const path = require('path');

const configDir = path.join(__dirname, '..', 'config');
const ENABLED = process.env.ENABLE_SERVER_CONTROL !== 'false';
let serverProcess = null;

function checkPort(port) {
    return new Promise((resolve) => {
        const server = net.createServer();
        server.once('error', () => resolve(true));
        server.once('listening', () => {
            server.close();
            resolve(false);
        });
        server.listen(port);
    });
}

router.get('/status', async (req, res) => {
    if (!ENABLED) {
        return res.json({ port: 8001, running: false, pid: null, disabled: true });
    }
    const inUse = await checkPort(8001);
    res.json({ port: 8001, running: inUse, pid: serverProcess ? serverProcess.pid : null });
});

router.post('/start/:project', async (req, res) => {
    if (!ENABLED) {
        return res.status(403).json({ error: 'Local server control is disabled in this environment' });
    }
    try {
        const project = String(req.params.project || '');
        if (!/^[a-zA-Z0-9_-]+$/.test(project)) {
            return res.status(400).json({ error: 'Invalid project identifier' });
        }

        const configFile = path.resolve(configDir, `${project}.json`);
        if (!configFile.startsWith(path.resolve(configDir) + path.sep) || !fs.existsSync(configFile)) {
            return res.status(404).json({ error: 'Project not found' });
        }

        const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
        const inUse = await checkPort(8001);

        if (inUse) {
            return res.json({ success: true, message: 'Port 8001 already in use', alreadyRunning: true });
        }

        const branch = String(req.body.branch || config.defaultBranch || '').trim();
        const allowedBranches = Object.values(config.branches || {});
        const isSafeBranch =
            branch.length > 0 &&
            !branch.startsWith('-') &&
            /^[a-zA-Z0-9._\/-]+$/.test(branch) &&
            (allowedBranches.length === 0 || allowedBranches.includes(branch) || branch === config.defaultBranch);

        if (!isSafeBranch) {
            return res.status(400).json({ error: 'Invalid or disallowed branch name' });
        }

        execFile('git', ['checkout', branch], { cwd: config.path }, (err) => {
            if (err) {
                return res.status(500).json({ error: `Failed to switch branch: ${err.message}` });
            }

            serverProcess = spawn('php', ['artisan', 'serve', '--port=8001'], {
                cwd: config.path,
                detached: true,
                stdio: 'ignore'
            });

            serverProcess.unref();

            setTimeout(async () => {
                const nowRunning = await checkPort(8001);
                res.json({
                    success: true,
                    message: `Server started on port 8001 (branch: ${branch})`,
                    running: nowRunning,
                    pid: serverProcess.pid
                });
            }, 2000);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/stop', (req, res) => {
    if (!ENABLED) {
        return res.status(403).json({ error: 'Local server control is disabled in this environment' });
    }
    if (serverProcess) {
        serverProcess.kill();
        serverProcess = null;
        res.json({ success: true, message: 'Server stopped' });
    } else {
        exec('lsof -ti:8001 | xargs kill -9', (err) => {
            if (err && !err.message.includes('No such process')) {
                return res.status(500).json({ error: err.message });
            }
            res.json({ success: true, message: 'Process on port 8001 killed' });
        });
    }
});

module.exports = router;
