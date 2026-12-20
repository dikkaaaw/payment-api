/* ui.js: themed confirmation/prompt dialogs and presentational UI helpers
   (theme toggle, workbench tabs, custom request tabs, active merchant pill, modal focus & dismiss). */
(function () {
    if (!window.uiConfirm) {
        let styleReady = false;
        function ensureStyle() {
            if (styleReady) return;
            styleReady = true;
            const css = `
.ui-backdrop{position:fixed;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(10,12,16,.72)}
.ui-card{width:min(430px,100%);background:var(--bg-surface,#16181c);border:1px solid var(--hairline,#262930);border-radius:var(--radius-lg,8px);padding:20px;box-shadow:var(--shadow-overlay,0 20px 50px rgba(0,0,0,.55))}
.ui-card h4{margin:0 0 8px;font-size:1rem;font-weight:600;color:var(--text-main,#eceef2)}
.ui-msg{font-size:.84rem;line-height:1.6;color:var(--text-sub,#b4bac6);word-break:break-word}
.ui-msg code{font-family:var(--mono,'IBM Plex Mono',monospace);font-size:.78rem;background:var(--bg-code,#0e1013);border:1px solid var(--hairline,#262930);padding:2px 6px;border-radius:4px;color:var(--accent-text,#7da8ff)}
.ui-input{width:100%;margin-top:14px;height:38px;font-size:.85rem;background:var(--bg-inset,#1d2026);border:1px solid var(--border-control,#636c7d);border-radius:6px;padding:0 11px;color:var(--text-main,#eceef2);font-family:inherit}
.ui-input:focus-visible{border-color:var(--accent-text,#7da8ff);outline:2px solid var(--accent-text,#7da8ff);outline-offset:0}
.ui-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
.ui-actions button{appearance:none;-webkit-appearance:none;min-height:36px;padding:0 14px;border-radius:6px;border:1px solid transparent;font-family:inherit;font-size:.8125rem;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .12s,border-color .12s,color .12s}
.ui-btn-ghost{background:transparent;color:var(--text-sub,#b4bac6)}
.ui-btn-ghost:hover{background:var(--bg-hover,#252932);color:var(--text-main,#eceef2)}
.ui-btn-primary{background:var(--accent,#c4451f);color:var(--on-accent,#ffffff);font-weight:600}
.ui-btn-primary:hover{background:var(--accent-hover,#ab3917)}
.ui-btn-danger{background:var(--red-soft,#2b1719);color:var(--red,#f27878);border-color:var(--red-border,#f27878);font-weight:600}
.ui-btn-danger:hover{background:var(--red,#f27878);color:#111214}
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
            const prevFocus = document.activeElement;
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
        <button type="button" class="ui-btn-ghost" data-act="cancel">${esc(opts.cancelText || 'Batal')}</button>
        <button type="button" class="${danger ? 'ui-btn-danger' : 'ui-btn-primary'}" data-act="ok">${esc(opts.confirmText || 'Lanjut')}</button>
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
                    if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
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
    const ICONS = {
        sun: '<svg class="ui-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.4M8 13.1v1.4M1.5 8h1.4M13.1 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1"/></svg>',
        moon: '<svg class="ui-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.3 9.7A5.5 5.5 0 0 1 6.3 2.7a5.5 5.5 0 1 0 7 7z"/></svg>',
        eye: '<svg class="ui-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"/><circle cx="8" cy="8" r="1.75"/></svg>',
        eyeOff: '<svg class="ui-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2l12 12M6.7 6.7a1.8 1.8 0 0 0 2.6 2.6M4.2 4.6C2.6 5.7 1.5 8 1.5 8s2.4 4 6.5 4c1.3 0 2.5-.4 3.5-1M6.4 4.2A6.9 6.9 0 0 1 8 4c4.1 0 6.5 4 6.5 4a11 11 0 0 1-1.9 2.4"/></svg>',
        logout: '<svg class="ui-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10.5 11l3-3-3-3M13.5 8H6"/></svg>',
    };

    function initThemeToggle() {
        const btn = document.getElementById('themeToggleBtn');
        if (!btn) return;

        const render = () => {
            const isLight = document.documentElement.dataset.theme === 'light';
            btn.innerHTML = isLight ? `${ICONS.moon}<span>Dark</span>` : `${ICONS.sun}<span>Light</span>`;
            btn.title = isLight ? 'Switch to dark theme' : 'Switch to light theme';
            btn.setAttribute('aria-label', btn.title);
            btn.setAttribute('aria-pressed', String(isLight));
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
            tabs.forEach((t) => {
                const on = t.dataset.subPane === paneId;
                t.classList.toggle('active', on);
                t.setAttribute('aria-selected', String(on));
            });
            document.querySelectorAll('#customSection .sub-pane').forEach((p) => {
                p.classList.toggle('active', p.id === paneId);
            });
            try {
                sessionStorage.setItem('apiClient_customSubTab', paneId);
            } catch (e) {}
        };

        tabs.forEach((t) => {
            t.addEventListener('click', () => activate(t.dataset.subPane));
        });

        try {
            const saved = sessionStorage.getItem('apiClient_customSubTab');
            if (saved && document.getElementById(saved)) activate(saved);
        } catch (e) {}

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
                sBadge.textContent = scriptEl.value.trim() ? '1' : '';
            }
        };

        if (headersEl) new MutationObserver(syncCounts).observe(headersEl, { childList: true });
        if (queryEl) new MutationObserver(syncCounts).observe(queryEl, { childList: true });
        if (scriptEl) scriptEl.addEventListener('input', syncCounts);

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

    function initModalAccessibility() {
        let lastTrigger = null;
        const focusableSel = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

        const closeModal = (modal) => {
            modal.classList.add('hidden');
            document.body.classList.remove('modal-open');
            if (lastTrigger && typeof lastTrigger.focus === 'function') {
                lastTrigger.focus();
                lastTrigger = null;
            }
        };

        document.querySelectorAll('.modal').forEach((modal) => {
            modal.addEventListener('mousedown', (e) => {
                if (e.target === modal) closeModal(modal);
            });

            new MutationObserver(() => {
                const isOpen = !modal.classList.contains('hidden');
                if (isOpen) {
                    if (!modal.contains(document.activeElement)) {
                        lastTrigger = document.activeElement;
                    }
                    const first = modal.querySelector(focusableSel);
                    if (first) setTimeout(() => first.focus(), 20);
                } else if (lastTrigger && typeof lastTrigger.focus === 'function') {
                    const prev = lastTrigger;
                    lastTrigger = null;
                    setTimeout(() => prev.focus(), 20);
                }
            }).observe(modal, { attributes: true, attributeFilter: ['class'] });
        });

        document.addEventListener('keydown', (e) => {
            if (document.querySelector('.ui-backdrop')) return;
            const openModal = document.querySelector('.modal:not(.hidden)');
            if (!openModal) return;

            if (e.key === 'Escape') {
                e.preventDefault();
                closeModal(openModal);
                return;
            }

            if (e.key === 'Tab') {
                const nodes = Array.from(openModal.querySelectorAll(focusableSel)).filter((el) => el.offsetParent !== null);
                if (!nodes.length) return;
                const first = nodes[0];
                const last = nodes[nodes.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });
    }

    function initSecretToggle() {
        const btn = document.getElementById('toggleSecretKeyBtn');
        const input = document.getElementById('merchantSecretKey');
        if (!btn || !input) return;

        const render = () => {
            const revealed = input.type === 'text';
            btn.innerHTML = revealed ? `${ICONS.eyeOff}<span>Hide</span>` : `${ICONS.eye}<span>Show</span>`;
            btn.setAttribute('aria-pressed', String(revealed));
            btn.setAttribute('aria-label', revealed ? 'Hide secret key' : 'Show secret key');
        };

        btn.addEventListener('click', () => {
            input.type = input.type === 'password' ? 'text' : 'password';
            render();
        });
        render();
    }

    function initCustomMethodColor() {
        const sel = document.getElementById('customMethod');
        if (!sel) return;
        const sync = () => {
            sel.classList.remove('m-get', 'm-post', 'm-put', 'm-patch', 'm-delete');
            sel.classList.add('m-' + String(sel.value || 'get').toLowerCase());
        };
        sel.addEventListener('change', sync);
        new MutationObserver(sync).observe(sel, { attributes: true, attributeFilter: ['value'] });
        sync();
    }

    async function initAuthLogout() {
        const navActions = document.querySelector('.nav-actions');
        if (!navActions || document.getElementById('logoutBtn')) return;
        try {
            const res = await fetch('/auth/status').then((r) => r.json());
            if (!res.enabled) return;
            const form = document.createElement('form');
            form.method = 'POST';
            form.action = '/auth/logout';
            form.style.display = 'inline';
            form.innerHTML = `<button id="logoutBtn" type="submit" class="theme-toggle">${ICONS.logout}<span>Sign out</span></button>`;
            navActions.appendChild(form);
        } catch (e) {}
    }

    function boot() {
        initThemeToggle();
        initWorkbenchTabs();
        initCustomSubTabs();
        initMerchantPillSync();
        initSecretToggle();
        initCustomMethodColor();
        initModalAccessibility();
        initAuthLogout();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
