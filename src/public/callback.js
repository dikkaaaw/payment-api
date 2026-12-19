/* Callback Inbox — captured webhook payloads from the /cb receiver */

let callbackEvents = []
let callbackTimer = null

function callbackUrl() {
    return localStorage.getItem('apiClient_callbackUrl') || location.origin + '/cb'
}

function parseJsonSafe(val) {
    if (!val) return null
    if (typeof val === 'object') return val
    try {
        return JSON.parse(val)
    } catch {
        return null
    }
}

async function loadCallbacks() {
    try {
        callbackEvents = (await API.get('/api/callbacks?limit=50')) || []
        renderCallbacks()
    } catch (e) {
        callbackEvents = []
        const list = document.getElementById('callbackList')
        if (list) {
            list.innerHTML =
                '<div class="history-empty"><strong>Failed to load callbacks</strong>Verify that the server is running and refresh.</div>'
        }
    }
}

function renderCallbacks() {
    const list = document.getElementById('callbackList')
    if (!list) return

    if (!callbackEvents.length) {
        list.innerHTML =
            '<div class="history-empty"><strong>No callbacks received yet</strong>Copy the receiver URL above (or click Use Inbox on callback_url) and point your provider webhook to it.</div>'
        return
    }

    list.innerHTML = callbackEvents
        .map((e) => {
            const rawBody = e.body || ''
            const parsedBody = parseJsonSafe(rawBody)
            const prettyBodyText = parsedBody ? JSON.stringify(parsedBody, null, 2) : rawBody
            const bodyHtml = parsedBody
                ? typeof highlightJson === 'function'
                    ? highlightJson(parsedBody)
                    : escHtml(prettyBodyText)
                : escHtml(rawBody)

            const headersObj = parseJsonSafe(e.headers) || {}
            const headerEntries = Object.entries(headersObj)
            const queryObj = parseJsonSafe(e.query) || {}
            const queryEntries = Object.entries(queryObj)
            const method = String(e.method || 'POST').toUpperCase()
            const mCls = 'm-' + method.toLowerCase()

            const headersBlock = headerEntries.length
                ? `<details class="cb-details">
                    <summary>Headers <span class="cnt">${headerEntries.length}</span></summary>
                    <div class="cb-headers-body mono">${headerEntries
                        .map(([k, v]) => `<span class="hd-k">${escHtml(k)}</span>: ${escHtml(v)}`)
                        .join('<br>')}</div>
                   </details>`
                : ''

            const queryBlock = queryEntries.length
                ? `<details class="cb-details">
                    <summary>Query <span class="cnt">${queryEntries.length}</span></summary>
                    <div class="cb-headers-body mono">${queryEntries
                        .map(([k, v]) => `<span class="hd-k">${escHtml(k)}</span>: ${escHtml(v)}`)
                        .join('<br>')}</div>
                   </details>`
                : ''

            return `
        <div class="callback-item" data-cb-id="${escapeHtml(e.uuid || e.id)}">
            <div class="callback-head">
                <div class="callback-meta">
                    <span class="callback-method ${mCls}">${escHtml(method)}</span>
                    <code class="callback-path">${escHtml(e.path || '')}</code>
                </div>
                <div class="callback-head-actions">
                    <span class="callback-time">${new Date(e.received_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                    ${prettyBodyText ? `<button class="copy-btn" type="button" data-copy="${escapeHtml(prettyBodyText)}">Copy</button>` : ''}
                    <button class="cb-del-btn" type="button" data-cb-del="${escapeHtml(e.uuid || e.id)}" title="Delete event" aria-label="Delete callback event">&times;</button>
                </div>
            </div>
            <div class="callback-submeta">${escHtml(e.ip || '')}${e.content_type ? ' · ' + escHtml(e.content_type) : ''}</div>
            ${bodyHtml ? `<pre class="callback-body">${bodyHtml}</pre>` : '<div class="callback-empty-body">Empty body</div>'}
            ${queryBlock}
            ${headersBlock}
        </div>`
        })
        .join('')

    attachCopyButtons(list)
    list.querySelectorAll('[data-cb-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.cbDel
            try {
                await API.delete('/api/callbacks/' + encodeURIComponent(id))
                loadCallbacks()
            } catch (err) {
                if (typeof toast === 'function') toast('Failed to delete callback: ' + err.message, 'error')
            }
        })
    })
}

function setupCallbackPanel() {
    const urlInput = document.getElementById('callbackUrlInput')
    if (!urlInput) return

    urlInput.value = callbackUrl()
    urlInput.onchange = () => {
        const value = urlInput.value.trim()
        if (value && value !== location.origin + '/cb') localStorage.setItem('apiClient_callbackUrl', value)
        else localStorage.removeItem('apiClient_callbackUrl')
        urlInput.value = callbackUrl()
    }

    document.getElementById('copyCallbackUrlBtn').onclick = () =>
        copyToClipboard(urlInput.value, document.getElementById('copyCallbackUrlBtn'))

    document.getElementById('clearCallbacksBtn').onclick = async () => {
        const ok = await uiConfirm({
            title: 'Bersihkan semua callback?',
            message: 'Semua event yang diterima akan dihapus dari inbox.',
            confirmText: 'Bersihkan',
            danger: true,
        })
        if (!ok) return
        try {
            await API.delete('/api/callbacks')
        } catch (e) {
            /* ignore */
        }
        loadCallbacks()
    }

    const auto = document.getElementById('callbackAutoRefresh')
    const tick = () => {
        if (document.hidden) return
        loadCallbacks()
    }

    auto.onchange = () => {
        if (callbackTimer) clearInterval(callbackTimer)
        callbackTimer = auto.checked ? setInterval(tick, 5000) : null
        if (auto.checked) tick()
    }

    if (auto.checked) callbackTimer = setInterval(tick, 5000)

    loadCallbacks()
}

setupCallbackPanel()
