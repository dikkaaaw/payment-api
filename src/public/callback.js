/* Callback Inbox — captured webhook payloads from the /cb receiver */

let callbackEvents = []
let callbackTimer = null

function callbackUrl() {
    return localStorage.getItem('apiClient_callbackUrl') || location.origin + '/cb'
}

async function loadCallbacks() {
    try {
        callbackEvents = (await API.get('/api/callbacks?limit=50')) || []
        renderCallbacks()
    } catch (e) {
        callbackEvents = []
        const list = document.getElementById('callbackList')
        if (list) {
            list.innerHTML = '<div class="history-empty"><strong>Failed to load callbacks</strong>Verify that the local server is running and refresh.</div>'
        }
    }
}

function renderCallbacks() {
    const list = document.getElementById('callbackList')
    if (!list) return

    if (!callbackEvents.length) {
        list.innerHTML = '<div class="history-empty"><strong>No callbacks received yet</strong>Copy the receiver URL above and point your provider webhook to it.</div>'
        return
    }

    list.innerHTML = callbackEvents
        .map((e) => {
            const body = e.body || ''
            const preview = body.length > 600 ? body.slice(0, 600) + '…' : body
            return `
        <div class="callback-item">
            <div class="callback-head">
                <span class="callback-method">${escHtml(e.method)}</span>
                <code class="callback-path">${escHtml(e.path || '')}</code>
                <span class="callback-time">${new Date(e.received_at).toLocaleTimeString()}</span>
                <button class="copy-btn" type="button" data-copy="${escapeHtml(body)}">Copy</button>
            </div>
            <div class="callback-meta">${escHtml(e.ip || '')}${
                e.content_type ? ' · ' + escHtml(e.content_type) : ''
            }</div>
            ${preview ? `<pre class="callback-body">${escHtml(preview)}</pre>` : ''}
        </div>`
        })
        .join('')

    attachCopyButtons(list)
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
