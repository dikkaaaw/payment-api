/* ui.js — dialog konfirmasi & input bertema + presentational UI helpers
   (theme toggle, workbench tabs, custom request tabs, active merchant pill, modal UX).
   Pure presentational: logika pemanggil & seluruh API functionality tetap sama. */
(function () {
    if (!window.uiConfirm) {
        let styleReady = false;
        function ensureStyle() {
            if (styleReady) return;
            styleReady = true;
            const css = `
.ui-backdrop{position:fixed;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(4,4,8,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:uiFade .14s ease}
.ui-card{width:min(430px,100%);background:var(--bg-panel,#111114);border:1px solid var(--border-strong,rgba(255,255,255,.12));border-radius:var(--radius-lg,14px);padding:20px;box-shadow:var(--shadow-pop,0 20px 50px rgba(0,0,0,.65));animation:uiPop .16s ease}
.ui-card h4{margin:0 0 8px;font-size:.95rem;font-weight:600;letter-spacing:-.02em;color:var(--text-main,#f4f4f6)}
.ui-msg{font-size:.82rem;line-height:1.6;color:var(--text-sub,#a1a1aa);word-break:break-word}
.ui-msg code{font-family:var(--mono,'JetBrains Mono',monospace);font-size:.76rem;background:var(--bg-inset,#0c0c0f);border:1px solid var(--border,rgba(255,255,255,.07));padding:2px 6px;border-radius:5px;color:var(--accent-text,#a5b4fc)}
.ui-input{width:100%;margin-top:14px;height:36px;font-size:.84rem;background:var(--bg-inset,#0c0c0f);border:1px solid var(--border-strong,rgba(255,255,255,.12));border-radius:var(--radius-sm,7px);padding:0 11px;color:var(--text-main,#f4f4f6);font-family:inherit}
.ui-input:focus{outline:none;border-color:var(--accent,#6366f1);box-shadow:0 0 0 3px var(--accent-ring,rgba(99,102,241,.28))}
.ui-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
.ui-actions button{appearance:none;-webkit-appearance:none;height:32px;padding:0 14px;border-radius:7px;border:1px solid transparent;font-family:inherit;font-size:.78rem;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .15s,border-color .15s,color .15s}
.ui-btn-ghost{background:var(--bg-elevated,#17171c);color:var(--text-sub,#a1a1aa);border-color:var(--border,rgba(255,255,255,.07))}
.ui-btn-ghost:hover{background:var(--bg-subtle,#1f1f26);color:var(--text-main,#f4f4f6);border-color:var(--border-strong,rgba(255,255,255,.12))}
.ui-btn-primary{background:var(--accent,#6366f1);color:var(--on-accent,#ffffff);font-weight:600}
.ui-btn-primary:hover{background:var(--accent-hover,#7c7ff5)}
.ui-btn-danger{background:var(--red-soft,rgba(251,113,133,.12));color:var(--red,#fb7185);border-color:var(--red-border,rgba(251,113,133,.32));font-weight:600}
.ui-btn-danger:hover{background:rgba(251,113,133,.22)}
@keyframes uiFade{from{opacity:0}to{opacity:1}}
@keyframes uiPop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}
`;
            const tag = document.createElement('style');
            tag.textContent = css;
            document.head.appendChild(tag);
        }

        function esc(s) {
            return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        }
        function fmt(msg) {
            return esc(msg)
                .replace(/`([^`]+)`/g, '<code>$1</code>')
                .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
        }

        function open(opts) {
            ensureStyle();
            return new Promise((resolve) => {
                const backdrop = document.createElement('div');
                backdrop.className = 'ui-backdrop';
                const isPrompt = opts.kind === 'prompt';
                const danger = opts.danger && !isPrompt;
                backdrop.innerHTML = `
<div class="ui-card" role="dialog" aria-modal="true">
    <h4>${esc(opts.title || 'Konfirmasi')}</h4>
    ${opts.message ? `<div class="ui-msg">${fmt(opts.message)}</div>` : ''}
    ${isPrompt ? `<input class="ui-input" id="uiPromptInput" type="text" value="${esc(opts.value || '')}" placeholder="${esc(opts.placeholder || '')}" />` : ''}
    <div class="ui-actions">
        <button class="ui-btn-ghost" data-act="cancel">${esc(opts.cancelText || 'Batal')}</button>
        <button class="${danger ? 'ui-btn-danger' : 'ui-btn-primary'}" data-act="ok">${esc(opts.confirmText || 'Lanjut')}</button>
    </div>
</div>`;

                const input = backdrop.querySelector('#uiPromptInput');
                const okBtn = backdrop.querySelector('[data-act="ok"]');
                const cancelBtn = backdrop.querySelector('[data-act="cancel"]');

                let done = false;
                const finish = (value) => {
                    if (done) return;
                    done = true;
                    document.removeEventListener('keydown', onKey, true);
                    backdrop.remove();
                    resolve(value);
                };
                function onKey(e) {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        finish(isPrompt ? null : false);
                    }
                }
                document.addEventListener('keydown', onKey, true);

                okBtn.addEventListener('click', () => finish(isPrompt ? (input.value.trim() || null) : true));
                cancelBtn.addEventListener('click', () => finish(isPrompt ? null : false));
                backdrop.addEventListener('mousedown', (e) => {
                    if (e.target === backdrop) finish(isPrompt ? null : false);
                });
                if (isPrompt) {
                    input.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            finish(input.value.trim() || null);
                        }
                    });
                    setTimeout(() => {
                        input.focus();
                        input.select();
                    }, 30);
                } else {
                    setTimeout(() => okBtn.focus(), 30);
                }

                document.body.appendChild(backdrop);
            });
        }

        window.uiConfirm = (opts = {}) => open({ ...opts, kind: 'confirm' });
        window.uiPrompt = (opts = {}) => open({ ...opts, kind: 'prompt' });
    }

    /* ---------------------- Pure-UI Shell Enhancements ---------------------- */
    function initThemeToggle() {
        const btn = document.getElementById('themeToggleBtn');
        if (!btn) return;

        const sunSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
        const moonSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;

        const render = () => {
            const isLight = document.documentElement.dataset.theme === 'light';
            btn.innerHTML = isLight ? moonSvg : sunSvg;
            btn.title = isLight ? 'Switch to dark mode' : 'Switch to light mode';
            btn.setAttribute('aria-label', btn.title);
        };

        btn.addEventListener('click', () => {
            const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
            if (next === 'light') document.documentElement.dataset.theme = 'light';
            else delete document.documentElement.dataset.theme;
            localStorage.setItem('apiClient_theme', next);
            render();
        });

        render();
    }

    function initWorkbenchTabs() {
        const tabs = document.querySelectorAll('.workbench-tab');
        if (!tabs.length) return;

        const activate = (targetId) => {
            tabs.forEach((t) => {
                const on = t.dataset.wbTarget === targetId;
                t.classList.toggle('active', on);
                t.setAttribute('aria-selected', String(on));
            });
            document.querySelectorAll('.workbench-pane').forEach((p) => {
                p.classList.toggle('active', p.id === targetId);
            });
            try {
                sessionStorage.setItem('apiClient_wbTab', targetId);
            } catch (e) {}
        };

        tabs.forEach((t) => {
            t.addEventListener('click', () => activate(t.dataset.wbTarget));
        });

        try {
            const saved = sessionStorage.getItem('apiClient_wbTab');
            if (saved && document.getElementById(saved)) activate(saved);
        } catch (e) {}

        // Live badge sync for Callback Inbox
        const cbList = document.getElementById('callbackList');
        const cbBadge = document.getElementById('callbackCountBadge');
        if (cbList && cbBadge) {
            const syncCb = () => {
                const n = cbList.querySelectorAll('.callback-item').length;
                cbBadge.textContent = n ? String(n) : '';
            };
            new MutationObserver(syncCb).observe(cbList, { childList: true });
            syncCb();
        }

        const cbAuto = document.getElementById('callbackAutoRefresh');
        const cbLive = document.getElementById('callbackLiveDot');
        if (cbAuto && cbLive) {
            const syncDot = () => cbLive.classList.toggle('off', !cbAuto.checked);
            cbAuto.addEventListener('change', syncDot);
            syncDot();
        }
    }

    function initCustomSubTabs() {
        const tabs = document.querySelectorAll('#customSection .sub-tab');
        if (!tabs.length) return;

        const activate = (paneId) => {
            tabs.forEach((t) => t.classList.toggle('active', t.dataset.subPane === paneId));
            document.querySelectorAll('#customSection .sub-pane').forEach((p) => {
                p.classList.toggle('active', p.id === paneId);
            });
        };

        tabs.forEach((t) => {
            t.addEventListener('click', () => activate(t.dataset.subPane));
        });

        const headersEl = document.getElementById('customHeaders');
        const queryEl = document.getElementById('customQuery');
        const scriptEl = document.getElementById('customScript');
        const scriptErr = document.getElementById('customScriptError');
        const hBadge = document.getElementById('customHeadersBadge');
        const qBadge = document.getElementById('customQueryBadge');
        const sBadge = document.getElementById('customScriptBadge');

        const syncCounts = () => {
            if (headersEl && hBadge) {
                const n = headersEl.querySelectorAll('.kv-row').length;
                hBadge.textContent = n ? String(n) : '';
            }
            if (queryEl && qBadge) {
                const n = queryEl.querySelectorAll('.kv-row').length;
                qBadge.textContent = n ? String(n) : '';
            }
            if (scriptEl && sBadge) {
                sBadge.textContent = scriptEl.value.trim() ? '●' : '';
            }
        };

        if (headersEl) new MutationObserver(syncCounts).observe(headersEl, { childList: true });
        if (queryEl) new MutationObserver(syncCounts).observe(queryEl, { childList: true });
        if (scriptEl) scriptEl.addEventListener('input', syncCounts);

        // If script error pops up, reveal the Pre-Script pane automatically
        if (scriptErr) {
            new MutationObserver(() => {
                if (!scriptErr.classList.contains('hidden')) activate('customPaneScript');
            }).observe(scriptErr, { attributes: true, attributeFilter: ['class'] });
        }

        syncCounts();
    }

    function initMerchantPillSync() {
        const sel = document.getElementById('merchantSelect');
        const pill = document.getElementById('activeMerchantPill');
        if (!sel || !pill) return;

        const sync = () => {
            const label = sel.selectedOptions?.[0]?.textContent?.trim() || '';
            pill.textContent = label;
        };

        sel.addEventListener('change', sync);
        new MutationObserver(sync).observe(sel, { childList: true, subtree: true });
        sync();
    }

    function initModalDismiss() {
        document.querySelectorAll('.modal').forEach((modal) => {
            modal.addEventListener('mousedown', (e) => {
                if (e.target === modal) {
                    modal.classList.add('hidden');
                    document.body.classList.remove('modal-open');
                }
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (document.querySelector('.ui-backdrop')) return;
            const openModal = document.querySelector('.modal:not(.hidden)');
            if (openModal) {
                openModal.classList.add('hidden');
                document.body.classList.remove('modal-open');
            }
        });
    }

    function boot() {
        initThemeToggle();
        initWorkbenchTabs();
        initCustomSubTabs();
        initMerchantPillSync();
        initModalDismiss();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
