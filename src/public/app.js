let projects = []
let currentProject = null
let currentConfig = null
let currentEndpoint = null
let currentMerchantId = null
let selectedCurrency = null
let merchantsCache = []
let apiMode = localStorage.getItem('apiClient_mode') || 'local'
let remoteUrl = localStorage.getItem('apiClient_remoteUrl') || ''
let currentExpectedFields = []
let flatpickrInstances = []

const API = {
    get: (url) => fetch(url).then((r) => r.json()),
    post: (url, data) =>
        fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }).then((r) => r.json()),
    put: (url, data) =>
        fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }).then((r) => r.json()),
    delete: (url) => fetch(url, { method: 'DELETE' }).then((r) => r.json()),
}

function getProjectRemoteUrl(projectId) {
    if (projectId) {
        const specific = localStorage.getItem(`apiClient_remoteUrl_${projectId}`)
        if (specific !== null) return specific
    }
    return localStorage.getItem('apiClient_remoteUrl') || ''
}

function getRemoteUrlHistory() {
    try {
        const list = JSON.parse(localStorage.getItem('apiClient_remoteUrlHistory') || '[]')
        return Array.isArray(list) ? list.filter((u) => typeof u === 'string' && u.trim()) : []
    } catch {
        return []
    }
}

function renderRemoteUrlHistory() {
    const dl = document.getElementById('remoteUrlHistory')
    if (!dl) return
    dl.innerHTML = getRemoteUrlHistory()
        .map((u) => `<option value="${escapeHtml(u)}"></option>`)
        .join('')
}

function saveProjectRemoteUrl(projectId, url) {
    const clean = String(url || '').trim()
    remoteUrl = clean
    if (projectId) {
        localStorage.setItem(`apiClient_remoteUrl_${projectId}`, clean)
    }
    localStorage.setItem('apiClient_remoteUrl', clean)
    if (clean && /^https?:\/\//i.test(clean)) {
        const next = [clean, ...getRemoteUrlHistory().filter((u) => u !== clean)].slice(0, 8)
        localStorage.setItem('apiClient_remoteUrlHistory', JSON.stringify(next))
        renderRemoteUrlHistory()
    }
}

function syncRemoteUrlForProject(projectId) {
    remoteUrl = getProjectRemoteUrl(projectId)
    const remoteInput = document.getElementById('remoteUrlInput')
    if (remoteInput) remoteInput.value = remoteUrl
    const hint = document.getElementById('modeHint')
    if (hint && apiMode === 'remote') {
        hint.textContent = remoteUrl ? '' : 'Enter remote base URL'
    }
}

function getBaseUrl() {
    if (apiMode === 'remote' && remoteUrl) {
        return remoteUrl.replace(/\/+$/, '')
    }
    return null
}

function renderHistoryFilters() {
    const sel = document.getElementById('historyEndpointFilter')
    if (!sel) return

    const endpoints = currentConfig?.endpoints || []
    const prev = sel.value
    sel.innerHTML =
        '<option value="">All endpoints</option>' +
        endpoints.map((e) => `<option value="${e.id}">${e.name}</option>`).join('')
    sel.value = endpoints.some((e) => e.id === prev) ? prev : ''
}

function setupModeSwitch() {
    const localBtn = document.getElementById('modeLocalBtn')
    const remoteBtn = document.getElementById('modeRemoteBtn')
    const remoteInput = document.getElementById('remoteUrlInput')
    const serverControls = document.querySelector('.server-controls')
    const topBar = document.querySelector('.top-bar')

    function applyMode() {
        const hint = document.getElementById('modeHint')
        if (apiMode === 'remote') {
            localBtn.classList.remove('active')
            remoteBtn.classList.add('active')
            localBtn.setAttribute('aria-pressed', 'false')
            remoteBtn.setAttribute('aria-pressed', 'true')
            remoteInput.classList.remove('hidden')
            remoteInput.value = remoteUrl
            serverControls.style.opacity = '0.4'
            serverControls.style.pointerEvents = 'none'
            if (hint) {
                hint.innerHTML = remoteUrl ? '' : 'Enter remote base URL'
            }
            topBar?.classList.add('mode-remote')
        } else {
            remoteBtn.classList.remove('active')
            localBtn.classList.add('active')
            remoteBtn.setAttribute('aria-pressed', 'false')
            localBtn.setAttribute('aria-pressed', 'true')
            remoteInput.classList.add('hidden')
            serverControls.style.opacity = ''
            serverControls.style.pointerEvents = ''
            if (hint) hint.innerHTML = ''
            topBar?.classList.remove('mode-remote')
        }
    }

    localBtn.onclick = () => {
        apiMode = 'local'
        localStorage.setItem('apiClient_mode', 'local')
        applyMode()
    }

    remoteBtn.onclick = () => {
        apiMode = 'remote'
        localStorage.setItem('apiClient_mode', 'remote')
        applyMode()
    }

    const commitRemoteUrl = () => {
        saveProjectRemoteUrl(currentProject?.id, remoteInput.value)
        const hint = document.getElementById('modeHint')
        if (hint && apiMode === 'remote') {
            hint.textContent = remoteUrl ? '' : 'Enter remote base URL'
        }
    }

    remoteInput.onchange = commitRemoteUrl
    remoteInput.onblur = commitRemoteUrl
    renderRemoteUrlHistory()

    applyMode()
}

async function loadHistory(filters = {}) {
    const qs = new URLSearchParams()
    if (filters.project) qs.set('project', filters.project)
    if (filters.q) qs.set('q', filters.q)
    if (filters.status) qs.set('status', filters.status)
    if (filters.endpoint) qs.set('endpoint', filters.endpoint)
    if (filters.limit) qs.set('limit', filters.limit)
    const query = qs.toString()
    const data = await API.get('/api/history' + (query ? `?${query}` : ''))
    return data || []
}

function getHistoryFilters() {
    return {
        project: currentProject?.id,
        q: document.getElementById('historySearch')?.value.trim() || '',
        status: document.getElementById('historyStatusFilter')?.value || '',
        endpoint: document.getElementById('historyEndpointFilter')?.value || '',
        limit: document.getElementById('historyLimitFilter')?.value || '50',
    }
}

async function saveHistory(entry) {
    const creds = getActiveCreds()
    await API.post('/api/history', {
        project_id: currentProject.id,
        merchant_id: creds?.uuid || null,
        endpoint_id: currentEndpoint.id,
        endpoint_name: currentEndpoint.name,
        success: entry.success,
        raw_params: entry.result?.request?.rawParams || null,
        encrypted_key: entry.result?.request?.encryptedKey || null,
        request_url: entry.result?.request?.url || null,
        request_method: entry.result?.request?.method || null,
        request_body: entry.result?.request?.body || null,
        response_status: entry.result?.response?.status || null,
        response_raw: entry.result?.response?.raw || null,
        response_decrypted: entry.result?.response?.decrypted || null,
        duration_ms: entry.result?.response?.durationMs || null,
    })
    renderHistory()
}

async function renderHistory() {
    const area = document.getElementById('historyArea')
    let history = []
    try {
        history = await loadHistory(getHistoryFilters())
    } catch (e) {
        area.innerHTML = '<div class="history-empty"><strong>Failed to load history</strong>Check that the local server and database are running, then retry.</div>'
        return
    }

    const countBadge = document.getElementById('historyCount')
    if (countBadge) countBadge.textContent = history.length ? `${history.length}` : ''

    if (!history.length) {
        const filters = getHistoryFilters()
        const isFiltered = !!(filters.q || filters.status || filters.endpoint)
        area.innerHTML = isFiltered
            ? '<div class="history-empty"><strong>No matching requests</strong>Adjust or clear the search and filter fields above.</div>'
            : '<div class="history-empty"><strong>No request history yet</strong>Send a request from the left panel and its request/response log will appear here.</div>'
        return
    }

    area.innerHTML = history
        .map((h) => {
            const method = String(h.request_method || 'POST').toUpperCase()
            const mCls = 'm-' + method.toLowerCase()
            const statusText = h.response_status ? String(h.response_status) : h.success ? 'OK' : 'ERR'
            const durText = h.duration_ms ? formatDuration(h.duration_ms) : '-'
            const timeText = new Date(h.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
            })
            const trxCode = extractTrxFromRequest({ rawParams: h.raw_params, body: null })
            return `
        <div class="history-row">
            <button type="button" class="history-item" data-id="${escapeHtml(h.uuid)}" onclick="showHistoryDetail('${escapeHtml(h.uuid)}')">
                <span class="history-method ${mCls}">${escapeHtml(method)}</span>
                <span class="history-ep">
                    <span class="history-ep-name">${escapeHtml(h.endpoint_name)}</span>
                    ${trxCode ? `<span class="history-ep-trx">${escapeHtml(trxCode)}</span>` : `<span class="history-ep-proj">${escapeHtml(h.project_id)}</span>`}
                </span>
                <span class="history-status ${h.success ? 'success' : 'error'}">${escapeHtml(statusText)}</span>
                <span class="duration-badge">${escapeHtml(durText)}</span>
                <span class="history-time">${escapeHtml(timeText)}</span>
            </button>
            <button type="button" class="history-del-btn" data-hist-del="${escapeHtml(h.uuid)}" title="Delete entry" aria-label="Delete history entry">&times;</button>
        </div>`
        })
        .join('')

    area.querySelectorAll('[data-hist-del]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation()
            const id = btn.dataset.histDel
            try {
                await API.delete('/api/history/' + encodeURIComponent(id))
                renderHistory()
            } catch (err) {
                toast('Failed to delete entry: ' + err.message, 'error')
            }
        })
    })
}

async function showHistoryDetail(uuid) {
    const h = await API.get(`/api/history/${uuid}`)
    if (!h || h.error) return

    const modal = document.getElementById('historyModal')
    const title = document.getElementById('historyModalTitle')
    const body = document.getElementById('historyModalBody')

    title.textContent = `${h.endpoint_name} (${h.project_id})`

    const parseJson = (val) => {
        if (!val) return null
        if (typeof val === 'object') return val
        try {
            return JSON.parse(val)
        } catch {
            return val
        }
    }

    const rawParams = parseJson(h.raw_params)
    const reqBody = parseJson(h.request_body)
    const resRaw = parseJson(h.response_raw)
    const resDecrypted = parseJson(h.response_decrypted)
    const meta = parseJson(h.meta) || {}

    const isResSuccess =
        resRaw?.status === 'success' ||
        resRaw?.success === true ||
        (h.response_status >= 200 && h.response_status < 300)
    const resClass = isResSuccess ? 'response-success' : 'response-error'

    const method = String(h.request_method || 'POST').toUpperCase()
    const mCls = 'm-' + method.toLowerCase()
    const statusText = h.response_status ? String(h.response_status) : h.success ? 'OK' : 'ERR'
    const timeText = new Date(h.created_at).toLocaleString()
    const durHtml = h.duration_ms ? `<span class="duration-badge">${formatDuration(h.duration_ms)}</span>` : ''

    const renderReqSubBlock = (blockTitle, copyVal, bodyHtml) => `
        <div class="req-block">
            <div class="req-block-head">
                <span class="req-block-title">${escapeHtml(blockTitle)}</span>
                <button class="copy-btn req-block-copy" type="button" data-copy="${escapeHtml(copyVal)}">Copy</button>
            </div>
            <div class="req-block-body">${bodyHtml}</div>
        </div>`

    if (h.kind === 'custom') {
        const resText =
            typeof resRaw === 'string' ? resRaw : resRaw ? JSON.stringify(resRaw, null, 2) : '-'
        const reqParts = []
        if (meta.headers && Object.keys(meta.headers).length) {
            const txt = JSON.stringify(meta.headers, null, 2)
            reqParts.push(renderReqSubBlock('Headers', txt, highlightJson(meta.headers)))
        }
        if (meta.query && Object.keys(meta.query).length) {
            const txt = JSON.stringify(meta.query, null, 2)
            reqParts.push(renderReqSubBlock('Query Params', txt, highlightJson(meta.query)))
        }
        if (meta.body) {
            reqParts.push(renderReqSubBlock('Body', String(meta.body), highlightJson(meta.body)))
        }
        if (meta.preScript) {
            reqParts.push(renderReqSubBlock('Pre-request Script', String(meta.preScript), escapeHtml(meta.preScript)))
        }
        if (!reqParts.length) {
            reqParts.push('<div class="history-empty">No request body or headers recorded.</div>')
        }

        const tabs = [
            {
                label: 'Response',
                meta: `${statusText}${h.duration_ms ? ' · ' + formatDuration(h.duration_ms) : ''}`,
                copyText: resText,
                html: highlightJson(resRaw ?? resText),
                preClass: resClass,
            },
            {
                label: 'Request',
                block: true,
                html: reqParts.join(''),
            },
        ]

        body.innerHTML = `
            <div class="hd-summary">
                <div class="hd-summary-url">
                    <span class="history-method ${mCls}">${escapeHtml(method)}</span>
                    <code class="detail-url">${escapeHtml(h.request_url || '-')}</code>
                </div>
                <div class="hd-summary-meta">
                    <span class="history-status ${h.success ? 'success' : 'error'}">${escapeHtml(statusText)}</span>
                    ${durHtml}
                    <span class="history-time">${escapeHtml(timeText)}</span>
                    <div class="hd-summary-actions">
                        <button class="copy-btn" type="button" data-copy="${escapeHtml(`${method} ${h.request_url || ''}`.trim())}">Copy URL</button>
                        <button class="btn btn-secondary btn-sm" type="button" id="loadCustomFromHistoryBtn">Load into editor</button>
                    </div>
                </div>
            </div>
            ${responseTabs(tabs)}
        `

        wireResponseTabs(body)
        attachCopyButtons(body)

        const loadBtn = body.querySelector('#loadCustomFromHistoryBtn')
        if (loadBtn && typeof loadCustomRequestFromHistory === 'function') {
            loadBtn.onclick = () => loadCustomRequestFromHistory(h, meta)
        }

        modal.classList.remove('hidden')
        document.body.classList.add('modal-open')
        return
    }

    const resRawText = resRaw ? JSON.stringify(resRaw, null, 2) : '-'
    const resDecText = resDecrypted
        ? typeof resDecrypted === 'string'
            ? resDecrypted
            : JSON.stringify(resDecrypted, null, 2)
        : null

    const reqParts = []
    if (reqBody) {
        const txt = JSON.stringify(reqBody, null, 2)
        reqParts.push(renderReqSubBlock('Request Body', txt, highlightJson(reqBody)))
    }
    if (rawParams) {
        const txt = typeof rawParams === 'string' ? rawParams : JSON.stringify(rawParams, null, 2)
        reqParts.push(renderReqSubBlock('Raw Params (before encryption)', txt, highlightJson(rawParams)))
    }
    if (h.encrypted_key) {
        reqParts.push(renderReqSubBlock('Encrypted Key', h.encrypted_key, `<span class="j-s">${escapeHtml(h.encrypted_key)}</span>`))
    }
    if (!reqParts.length) {
        reqParts.push('<div class="history-empty">No request payload recorded.</div>')
    }

    const tabs = [
        {
            label: 'Response',
            meta: `${statusText}${h.duration_ms ? ' · ' + formatDuration(h.duration_ms) : ''}`,
            copyText: resRawText,
            html: highlightJson(resRaw ?? resRawText),
            preClass: resClass,
        },
    ]
    if (resDecText !== null) {
        tabs.push({
            label: 'Decrypted',
            meta: '',
            copyText: resDecText,
            html: highlightJson(resDecrypted),
            preClass: resClass,
        })
    }
    tabs.push({
        label: 'Request',
        block: true,
        html: reqParts.join(''),
    })

    body.innerHTML = `
        <div class="hd-summary">
            <div class="hd-summary-url">
                <span class="history-method ${mCls}">${escapeHtml(method)}</span>
                <code class="detail-url">${escapeHtml(h.request_url || '-')}</code>
            </div>
            <div class="hd-summary-meta">
                <span class="history-status ${h.success ? 'success' : 'error'}">${escapeHtml(statusText)}</span>
                ${durHtml}
                <span class="history-time">${escapeHtml(timeText)}</span>
                <div class="hd-summary-actions">
                    <button class="copy-btn" type="button" data-copy="${escapeHtml(`${method} ${h.request_url || ''}`.trim())}">Copy URL</button>
                    <button class="btn btn-secondary btn-sm" type="button" id="loadHistoryIntoEditorBtn">Load into editor</button>
                </div>
            </div>
        </div>
        ${responseTabs(tabs)}
    `

    wireResponseTabs(body)
    attachCopyButtons(body)

    const loadEditBtn = body.querySelector('#loadHistoryIntoEditorBtn')
    if (loadEditBtn) {
        loadEditBtn.onclick = () => loadHistoryIntoEditor(h)
    }

    modal.classList.remove('hidden')
    document.body.classList.add('modal-open')
}

function loadHistoryIntoEditor(h) {
    const parseRawParams = (val) => {
        if (!val) return {}
        if (typeof val === 'object') return val
        if (typeof val === 'string') {
            try {
                return JSON.parse(val)
            } catch (e) {}
            if (val.includes('=')) {
                const out = {}
                for (const [k, v] of new URLSearchParams(val)) out[k] = v
                if (Object.keys(out).length) return out
            }
        }
        return { _raw: val }
    }

    const rawParams = parseRawParams(h.raw_params)

    const cred = merchantsCache.find((c) => c.merchant_code === rawParams.merchant_code)
    if (cred) {
        const merchantSel = document.getElementById('merchantSelect')
        if (merchantSel) merchantSel.value = cred.id
    }

    if (currentProject?.id === h.project_id && currentConfig?.endpoints) {
        const ep = currentConfig.endpoints.find((e) => e.id === h.endpoint_id)
        if (ep) {
            const endpointSel = document.getElementById('endpointSelect')
            if (endpointSel) endpointSel.value = ep.id
            selectEndpoint(ep.id)
        }
    }

    const currency = rawParams.currency_code
    if (currency) {
        const cs = document.getElementById('currencySelect')
        if (cs && Array.from(cs.options).some((o) => o.value === currency)) {
            cs.value = currency
            cs.dispatchEvent(new Event('change'))
        }
    }

    Object.entries(rawParams).forEach(([k, v]) => {
        if (k === 'merchant_code' || k === 'merchant_api_key' || k === 'currency_code') return
        if (
            k === 'transaction_code' &&
            typeof v === 'string' &&
            /^((DP|DS|DO)-[A-Z0-9]+)-\d+$/.test(v)
        ) {
            v = 'auto:' + v.replace(/^((DP|DS|DO)-[A-Z0-9]+)-\d+$/, '$1')
        }
        const el = document.getElementById('paramsForm').querySelector(`[name="${CSS.escape(k)}"]`)
        if (el) el.value = v
    })

    const modal = document.getElementById('historyModal')
    modal.classList.add('hidden')
    document.body.classList.remove('modal-open')
}

function detailSection(title, content, extraClass = '', durationLabel = '') {
    return `
        <div class="detail-section">
            <div class="detail-section-header">
                <h4>${title}</h4>
                <div class="response-header-right">
                    ${durationLabel ? `<span class="duration-badge">${durationLabel}</span>` : ''}
                    <button class="copy-btn" type="button">Copy</button>
                </div>
            </div>
            <pre class="detail-pre ${extraClass}">${escapeHtml(content)}</pre>
        </div>
    `
}

async function getCredentials(projectId) {
    const data = await API.get(`/api/merchants/${projectId}`)
    merchantsCache = data || []
    return merchantsCache
}

async function saveCredentials(projectId, creds) {
    await API.post('/api/merchants', {
        id: creds.id,
        project_id: projectId,
        name: creds.name,
        api_key: creds.api_key,
        secret_key: creds.secret_key,
        merchant_code: creds.merchant_code,
        currency: creds.currency || null,
    })
}

async function deleteCredentials(projectId, credId) {
    await API.delete(`/api/merchants/${projectId}/${credId}`)
}

function getActiveMerchant(projectId, currency = null) {
    if (currency) {
        const perCur = localStorage.getItem(`apiClient_activeMerchant_${projectId}_${currency}`)
        if (perCur) return perCur
    }
    return localStorage.getItem(`apiClient_activeMerchant_${projectId}`)
}

function setActiveMerchant(projectId, merchantId, currency = null) {
    if (currency) {
        localStorage.setItem(`apiClient_activeMerchant_${projectId}_${currency}`, merchantId)
    }
    localStorage.setItem(`apiClient_activeMerchant_${projectId}`, merchantId)
}

async function loadProjects() {
    projects = await API.get('/api/projects')
    const sel = document.getElementById('projectSelect')

    sel.innerHTML = projects.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')

    if (projects.length > 0) {
        const wanted = new URLSearchParams(location.search).get('project')
        const saved = localStorage.getItem('apiClient_activeProject')
        const pick =
            wanted && projects.some((p) => p.id === wanted)
                ? wanted
                : saved && projects.some((p) => p.id === saved)
                  ? saved
                  : projects[0].id
        sel.value = pick
        await selectProject(pick)
    }
}

async function selectProject(projectId) {
    currentProject = projects.find((p) => p.id === projectId)
    localStorage.setItem('apiClient_activeProject', projectId)
    syncRemoteUrlForProject(projectId)
    currentConfig = await API.get(`/api/config/${projectId}`)

    document.getElementById('branchIndicator').textContent = currentProject.defaultBranch

    const isCustom = projectId === 'custom'
    document.querySelector('.branch-group')?.classList.toggle('hidden', isCustom)
    document.getElementById('merchantSection').classList.toggle('hidden', isCustom)
    document.getElementById('endpointSection').classList.toggle('hidden', isCustom)
    document.getElementById('paramsSection').classList.toggle('hidden', isCustom)
    document.getElementById('customSection').classList.toggle('hidden', !isCustom)

    clearResponseChrome()
    renderDocsInfo()
    renderHistoryFilters()
    renderHistory()

    if (isCustom) {
        setupCustomPanel()
        checkServerStatus()
        return
    }

    await renderMerchants()
    renderEndpoints()
    checkServerStatus()
}

function populateMerchantCurrencyOptions() {
    const sel = document.getElementById('merchantCurrency')
    if (!sel) return
    const prev = sel.value
    const fromCfg = Object.keys(currentConfig?.currencyConfig || {})
    const fromDocs = Array.isArray(currentConfig?.docs?.currencies) ? currentConfig.docs.currencies : []
    const all = [...new Set([...fromCfg, ...fromDocs].map((c) => String(c).toUpperCase()))]

    sel.innerHTML =
        '<option value="">All currencies</option>' +
        all.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')

    if (prev && all.includes(prev)) sel.value = prev
}

function formatMerchantLabel(c) {
    const cur = String(c.currency || '').trim().toUpperCase()
    if (!cur) return c.name
    if (String(c.name || '').toUpperCase().includes(cur)) return c.name
    return `${c.name} (${cur})`
}

function applyMerchantFilter() {
    const sel = document.getElementById('merchantSelect')
    if (!sel) return

    const activeCur = selectedCurrency ? String(selectedCurrency).toUpperCase() : null
    const filtered = activeCur
        ? merchantsCache.filter((c) => !c.currency || String(c.currency).toUpperCase() === activeCur)
        : merchantsCache

    if (!filtered.length) {
        sel.innerHTML = `<option value="">${
            activeCur ? `No merchant for ${escapeHtml(activeCur)}` : 'No merchants (+ New)'
        }</option>`
        sel.value = ''
        clearMerchantForm(activeCur || '')
        sel.onchange = null
        return
    }

    sel.innerHTML = filtered
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(formatMerchantLabel(c))}</option>`)
        .join('')

    const active = getActiveMerchant(currentProject.id, activeCur)
    if (active && filtered.some((c) => c.id === active)) {
        sel.value = active
    } else {
        sel.value = filtered[0].id
    }

    const picked = filtered.find((c) => c.id === sel.value) || filtered[0]
    if (picked) loadMerchantForm(picked)

    sel.onchange = () => {
        const c = filtered.find((m) => m.id === sel.value)
        if (c) {
            loadMerchantForm(c)
            setActiveMerchant(currentProject.id, sel.value, activeCur)
        }
    }
}

async function renderMerchants() {
    populateMerchantCurrencyOptions()
    await getCredentials(currentProject.id)
    applyMerchantFilter()
}

function syncMerchantCodeBadge(code) {
    const badge = document.getElementById('merchantCodeBadge')
    if (!badge) return
    const val = String(code || '').trim()
    if (!val) {
        badge.textContent = ''
        badge.classList.add('hidden')
        badge.dataset.code = ''
        return
    }
    badge.textContent = val
    badge.dataset.code = val
    badge.classList.remove('hidden')
}

function loadMerchantForm(cred) {
    currentMerchantId = cred.id
    document.getElementById('merchantName').value = cred.name || ''
    document.getElementById('merchantApiKey').value = cred.api_key || ''
    document.getElementById('merchantSecretKey').value = cred.secret_key || ''
    document.getElementById('merchantCode').value = cred.merchant_code || ''
    const curSel = document.getElementById('merchantCurrency')
    if (curSel) {
        const val = String(cred.currency || '').toUpperCase()
        if (val && !Array.from(curSel.options).some((o) => o.value === val)) {
            curSel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(val)}">${escapeHtml(val)}</option>`)
        }
        curSel.value = val
    }
    syncMerchantCodeBadge(cred.merchant_code || '')
}

function clearMerchantForm(defaultCurrency = '') {
    currentMerchantId = null
    document.getElementById('merchantName').value = ''
    document.getElementById('merchantApiKey').value = ''
    document.getElementById('merchantSecretKey').value = ''
    document.getElementById('merchantCode').value = ''
    const curSel = document.getElementById('merchantCurrency')
    if (curSel) curSel.value = defaultCurrency || ''
    syncMerchantCodeBadge('')
}

function renderEndpoints() {
    const sel = document.getElementById('endpointSelect')

    sel.innerHTML = currentConfig.endpoints
        .map((e) => `<option value="${e.id}">${e.name}</option>`)
        .join('')

    if (currentConfig.docs?.url) {
        document.getElementById('docsLink').href = currentConfig.docs.url
    }

    sel.onchange = () => selectEndpoint(sel.value)

    const savedEp = localStorage.getItem(`apiClient_activeEndpoint_${currentProject.id}`)
    const pick =
        savedEp && currentConfig.endpoints.some((e) => e.id === savedEp)
            ? savedEp
            : currentConfig.endpoints[0].id
    sel.value = pick
    selectEndpoint(pick)
}

function selectEndpoint(endpointId) {
    currentEndpoint = currentConfig.endpoints.find((e) => e.id === endpointId)
    if (currentProject?.id && currentEndpoint?.id) {
        localStorage.setItem(`apiClient_activeEndpoint_${currentProject.id}`, currentEndpoint.id)
    }

    const methodBadge = document.getElementById('endpointMethod')
    methodBadge.textContent = currentEndpoint.method
    methodBadge.className = 'method-badge m-' + String(currentEndpoint.method || 'get').toLowerCase()
    document.getElementById('endpointPath').textContent = currentEndpoint.path

    if (currentEndpoint.docs) {
        document.getElementById('docsLink').href = currentEndpoint.docs
    }

    renderCurrencySelector()
    renderParams()
}

function renderCurrencySelector() {
    const container = document.getElementById('currencyContainer')
    const hasCurrencyConfig = currentEndpoint.hasCurrencyConfig || currentEndpoint.currencyParams

    if (hasCurrencyConfig && currentConfig.currencyConfig) {
        const currencies = Object.keys(currentConfig.currencyConfig)
        const savedCur = localStorage.getItem(`apiClient_activeCurrency_${currentProject.id}`)
        const pickCur = savedCur && currencies.includes(savedCur) ? savedCur : currencies[0]

        container.innerHTML = `
            <div class="currency-selector">
                <label>Currency</label>
                <select id="currencySelect">
                    ${currencies.map((c) => `<option value="${c}">${c}</option>`).join('')}
                </select>
                <span id="currencyNotes" class="currency-notes">${currentConfig.currencyConfig[pickCur]?.notes || ''}</span>
            </div>
        `

        const sel = document.getElementById('currencySelect')
        sel.value = pickCur
        selectedCurrency = pickCur

        sel.onchange = () => {
            selectedCurrency = sel.value
            localStorage.setItem(`apiClient_activeCurrency_${currentProject.id}`, selectedCurrency)
            const notes = currentConfig.currencyConfig[selectedCurrency]?.notes || ''
            document.getElementById('currencyNotes').textContent = notes
            applyMerchantFilter()
            renderParams()
        }
    } else {
        container.innerHTML = ''
        selectedCurrency = null
    }
    applyMerchantFilter()
}

function getCurrencyParams() {
    if (!selectedCurrency) return { required: [], optional: [] }

    // Check endpoint-specific currencyParams first (e.g., payout per currency)
    if (currentEndpoint.currencyParams && currentEndpoint.currencyParams[selectedCurrency]) {
        const cfg = currentEndpoint.currencyParams[selectedCurrency]
        return {
            required: (cfg.required || []).map((p) => ({ ...p, required: true })),
            optional: (cfg.optional || []).map((p) => ({ ...p, required: false })),
        }
    }

    // Fall back to project-level currencyConfig
    if (!currentEndpoint.hasCurrencyConfig || !currentConfig.currencyConfig) {
        return { required: [], optional: [] }
    }

    const config = currentConfig.currencyConfig[selectedCurrency]
    if (!config) return { required: [], optional: [] }

    const fieldValidation = config.validation || {}
    const build = (name, isRequired) => {
        let placeholder = ''
        if (name === 'email') placeholder = 'test@mail.com'
        else if (name.includes('phone') && selectedCurrency === 'PKR') placeholder = '03123456789'
        else if (name.includes('phone') && selectedCurrency === 'IDR') placeholder = '08123456789'
        else if (name.includes('phone') && selectedCurrency === 'BDT') placeholder = '01234567890'
        else if (/callback_url|notify_url|webhook_url/i.test(name)) placeholder = 'https://witty-storm-37.webhook.cool'
        else if (/^(return_url|redirect_url)$/i.test(name)) placeholder = 'https://www.google.com/'

        return {
            name,
            label: name.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
            type: 'string',
            desc: `${isRequired ? 'Required' : 'Optional'} for ${selectedCurrency}`,
            required: isRequired,
            ...(placeholder ? { placeholder } : {}),
            ...(fieldValidation[name] ? { validation: fieldValidation[name] } : {}),
        }
    }

    return {
        required: config.required.map((name) => build(name, true)),
        optional: (config.optional || []).map((name) => build(name, false)),
    }
}

function fakeDigits(len) {
    return String(Math.floor(Math.random() * Math.pow(10, len))).padStart(len, '0')
}

function fakeByPattern(pattern) {
    if (!pattern) return null
    let body = String(pattern).replace(/^\^/, '').replace(/\$$/, '')
    const fixed = /^(\d+)\\d\{(\d+)\}$/.exec(body)
    if (fixed) return fixed[1] + fakeDigits(Number(fixed[2]))
    const range = /^\\d\{(\d+)(?:,(\d+))?\}$/.exec(body)
    if (range) {
        const lo = Number(range[1])
        const hi = range[2] ? Math.min(Number(range[2]), 15) : lo
        const len = lo + Math.floor(Math.random() * (hi - lo + 1))
        return fakeDigits(len)
    }
    return null
}

function fakeValue(name, validation = {}) {
    const n = (name || '').toLowerCase()
    if (n.includes('phone')) {
        if (selectedCurrency === 'PKR') return '03123456789'
        if (selectedCurrency === 'IDR') return '08123456789'
        if (selectedCurrency === 'BDT') return '01234567890'
        return fakeByPattern(validation.pattern)
    }
    if (n === 'bank_account_number') return fakeDigits(10 + Math.floor(Math.random() * 5))
    if (n === 'account_name') return 'JOHN DOE ' + fakeDigits(2)
    if (n.includes('email')) return 'test@mail.com'
    if (n.includes('timestamp')) return String(Math.floor(Date.now() / 1000))
    return null
}

function renderParams() {
    const form = document.getElementById('paramsForm')
    if (flatpickrInstances.length) {
        flatpickrInstances.forEach((inst) => {
            try {
                inst.destroy()
            } catch (e) {}
        })
        flatpickrInstances = []
    }

    let baseParams = []
    if (currentEndpoint.hasCurrencyConfig || currentEndpoint.currencyParams) {
        baseParams = (currentEndpoint.baseParams?.required || []).map((p) => ({
            ...p,
            required: true,
        }))
        baseParams = baseParams.concat(
            (currentEndpoint.baseParams?.optional || []).map((p) => ({ ...p, required: false }))
        )
    } else {
        baseParams = (currentEndpoint.params?.required || []).map((p) => ({ ...p, required: true }))
        baseParams = baseParams.concat(
            (currentEndpoint.params?.optional || []).map((p) => ({ ...p, required: false }))
        )
    }

    const currencyParams = getCurrencyParams()
    const allCurrencyRequired = currencyParams.required.map((p) => ({ ...p, required: true }))
    const allCurrencyOptional = currencyParams.optional.map((p) => ({ ...p, required: false }))

    const allParams = [...baseParams, ...allCurrencyRequired, ...allCurrencyOptional]

    const filteredParams = allParams.filter((p) => {
        if (p.name === 'currency_code' && p.selector) return false
        if (p.source === 'credential') return false
        if (p.name === 'merchant_code' || p.name === 'merchant_api_key') return false
        return true
    })

    form.innerHTML = filteredParams
        .map((p) => {
            if (Array.isArray(p.options) && p.options.length) {
                const current = p.default || (p.options[0] && (p.options[0].value ?? p.options[0]))
                const options = p.options
                    .map((opt) => {
                        const val = typeof opt === 'object' ? opt.value : opt
                        const label = typeof opt === 'object' ? opt.label : opt
                        return `<option value="${val}" ${val === current ? 'selected' : ''}>${label}</option>`
                    })
                    .join('')

                return `
            <div class="param-item param-select">
                <div class="param-label">
                    <span class="${p.required ? 'required' : 'optional'}">${p.required ? '*' : 'o'}</span>
                    <span>${p.label}</span>
                </div>
                <select name="${p.name}" title="${p.desc || ''}">${options}</select>
            </div>
        `
            }

            if (p.inputType === 'datetime') {
                return `
            <div class="param-item param-datetime">
                <div class="param-label">
                    <span class="${p.required ? 'required' : 'optional'}">${p.required ? '*' : 'o'}</span>
                    <span>${p.label}</span>
                </div>
                <input type="text"
                    name="${p.name}"
                    data-input-type="datetime"
                    placeholder="MM/DD/YYYY HH:mm"
                    title="${p.desc || ''}">
                ${p.desc ? `<span class="param-hint">${p.desc}</span>` : ''}
            </div>
        `
            }

            const isAuto = p.auto
            const isFixed = p.value
            const isSelector = p.selector
            const v = p.validation || {}
            let value = ''

            if (isFixed) {
                value = p.value
            } else if (isAuto) {
                if (p.auto === 'trx-code' || p.auto === 'trx-code-payout') {
                    const isPayout =
                        p.auto === 'trx-code-payout' || currentEndpoint.id.includes('payout')
                    const versionMatch = currentEndpoint.id.match(/v(\d+)/)
                    const version = versionMatch ? versionMatch[1] : '1'
                    const prefix = isPayout ? `WD-V${version}` : `DP-V${version}`
                    value = `auto:${prefix}`
                } else if (p.auto === 'timestamp') {
                    value = Math.floor(Date.now() / 1000)
                }
            } else if (isSelector && p.name === 'currency_code') {
                value = selectedCurrency || ''
            } else if (p.name === 'email') {
                value = 'test@mail.com'
            } else if ((p.name === 'phone' || p.name === 'phone_number') && selectedCurrency === 'PKR') {
                value = '03123456789'
            } else if ((p.name === 'phone' || p.name === 'phone_number') && selectedCurrency === 'IDR') {
                value = '08123456789'
            } else if ((p.name === 'phone' || p.name === 'phone_number') && selectedCurrency === 'BDT') {
                value = '01234567890'
            } else if (/callback_url|notify_url|webhook_url/i.test(p.name)) {
                value = 'https://witty-storm-37.webhook.cool'
            } else if (/^(return_url|redirect_url)$/i.test(p.name)) {
                value = 'https://www.google.com/'
            }

            const className = [
                'param-item',
                isAuto ? 'auto' : '',
                isFixed || isSelector ? 'readonly' : '',
            ]
                .filter(Boolean)
                .join(' ')

            const validationAttrs = [
                v.maxLength ? `maxlength="${v.maxLength}"` : '',
                v.inputMode ? `inputmode="${v.inputMode}"` : '',
                v.pattern ? `data-pattern="${v.pattern}"` : '',
                v.message ? `data-message="${v.message}"` : '',
                v.inputMode === 'numeric' ? 'data-numeric="1"' : '',
            ]
                .filter(Boolean)
                .join(' ')

            const isCallbackField = !isAuto && !isFixed && !isSelector && /callback_url|notify_url|webhook_url/i.test(p.name)
            const faked = isAuto || isFixed || isSelector ? null : fakeValue(p.name, p.validation)

            return `
            <div class="${className}">
                <div class="param-label">
                    <span class="${p.required ? 'required' : 'optional'}">${p.required ? '*' : 'o'}</span>
                    <span>${p.label}</span>
                </div>
                <div class="param-input-row">
                    <input type="text"
                        name="${p.name}"
                        value="${value}"
                        placeholder="${p.placeholder || ''}"
                        title="${p.desc || ''}"
                        ${validationAttrs}
                        ${isAuto || isFixed || isSelector ? 'readonly' : ''}>
                    ${faked !== null ? `<button class="faker-btn" type="button" data-field="${p.name}" data-validation="${escapeHtml(JSON.stringify(p.validation || {}))}" title="Generate sample value" aria-label="Generate sample value for ${escapeHtml(p.label)}">auto</button>` : ''}
                    ${isCallbackField ? `<button class="faker-btn use-inbox-btn" type="button" data-inbox-field="${p.name}" title="Fill with this app's Callback Inbox URL (/cb)">Use Inbox</button>` : ''}
                </div>
                ${v.message ? `<span class="param-hint">${v.message}</span>` : ''}
            </div>
        `
        })
        .join('')

    form.querySelectorAll('input[data-numeric]').forEach((input) => {
        input.addEventListener('input', () => {
            const cleaned = input.value.replace(/\D/g, '')
            if (cleaned !== input.value) input.value = cleaned
            validateInput(input)
        })
    })

    form.querySelectorAll('input[data-pattern]').forEach((input) => {
        input.addEventListener('input', () => validateInput(input))
    })

    form.querySelectorAll('.faker-btn[data-field]').forEach((btn) => {
        btn.onclick = () => {
            const input = form.querySelector(`input[name="${CSS.escape(btn.dataset.field)}"]`)
            if (!input) return
            let validation = {}
            try {
                validation = JSON.parse(btn.dataset.validation || '{}')
            } catch (e) {}
            const val = fakeValue(btn.dataset.field, validation)
            if (val === null) return
            input.value = val
            validateInput(input)
        }
    })

    form.querySelectorAll('.use-inbox-btn').forEach((btn) => {
        btn.onclick = () => {
            const input = form.querySelector(`input[name="${CSS.escape(btn.dataset.inboxField)}"]`)
            if (!input) return
            const url = typeof callbackUrl === 'function' ? callbackUrl() : location.origin + '/cb'
            input.value = url
            validateInput(input)
            toast('Callback URL set to Inbox (/cb)', 'success')
        }
    })

    // auto button tooltip handles sample value hint without adding an extra banner row
    renderExpectedFields()
    initDateTimePickers(form)
}

function initDateTimePickers(form) {
    if (typeof window.flatpickr !== 'function') return
    const inputs = form.querySelectorAll('input[data-input-type="datetime"]')
    if (!inputs.length) return

    const base = { enableTime: true, time_24hr: true, dateFormat: 'm/d/Y H:i', allowInput: true }
    const pickers = {}
    inputs.forEach((el) => {
        const picker = window.flatpickr(el, { ...base })
        pickers[el.name] = picker
        flatpickrInstances.push(picker)
    })

    if (pickers.start_date && pickers.end_date) {
        pickers.start_date.config.onChange.push(() => {
            const s = pickers.start_date.selectedDates[0]
            if (!s) return
            pickers.end_date.set('minDate', s)
            const max = new Date(s)
            max.setDate(max.getDate() + 3)
            pickers.end_date.set('maxDate', max)
        })
    }
}

function renderExpectedFields() {
    const box = document.getElementById('responseFields')
    if (!box) return

    currentExpectedFields = []

    if (
        !currentEndpoint?.hasResponseFields ||
        !selectedCurrency ||
        !currentConfig?.currencyConfig
    ) {
        box.innerHTML = ''
        return
    }

    const expected = currentConfig.currencyConfig[selectedCurrency]?.response || []
    if (!expected.length) {
        box.innerHTML = ''
        return
    }

    currentExpectedFields = expected
    box.innerHTML = `
        <div class="response-fields-header">
            <span>Response fields (${selectedCurrency})</span>
            <span id="responseFieldSummary" class="response-field-summary"></span>
        </div>
        <div class="response-field-chips">
            ${expected.map((f) => `<span class="response-field-chip" data-field="${escapeHtml(f)}">${escapeHtml(f)}</span>`).join('')}
        </div>
    `
}

function getResponsePayload(response) {
    if (response.decrypted && typeof response.decrypted === 'object') return response.decrypted
    const raw = response.raw
    if (raw && typeof raw === 'object') {
        if (raw.data && typeof raw.data === 'object') return raw.data
        return raw
    }
    return null
}

function validateResponseFields(result) {
    if (!currentExpectedFields.length) return

    const chips = document.querySelectorAll('#responseFields .response-field-chip')
    const summary = document.getElementById('responseFieldSummary')
    if (!chips.length) return

    chips.forEach((chip) => chip.classList.remove('found', 'missing'))

    if (!result || !result.success || !result.response) {
        if (summary) summary.textContent = ''
        return
    }

    const payload = getResponsePayload(result.response)
    if (!payload || typeof payload !== 'object') {
        if (summary) summary.textContent = 'tidak bisa divalidasi'
        return
    }

    const missing = []
    chips.forEach((chip) => {
        const field = chip.dataset.field
        if (Object.prototype.hasOwnProperty.call(payload, field)) {
            chip.classList.add('found')
        } else {
            chip.classList.add('missing')
            missing.push(field)
        }
    })

    if (summary) {
        const ok = currentExpectedFields.length - missing.length
        summary.textContent = missing.length
            ? `${ok}/${currentExpectedFields.length} matched (missing: ${missing.join(', ')})`
            : `${ok}/${currentExpectedFields.length} matched`
        summary.classList.toggle('bad', missing.length > 0)
    }
}

function validateInput(input) {
    const pattern = input.dataset.pattern
    if (!pattern) return true
    const re = new RegExp(pattern)
    const ok = input.value === '' || re.test(input.value)
    input.classList.toggle('invalid', !ok)
    return ok
}

function validateParams() {
    const invalid = []
    document.querySelectorAll('#paramsForm input').forEach((input) => {
        if (input.dataset.pattern && input.value !== '' && !validateInput(input)) {
            invalid.push(input)
        }
    })
    if (invalid.length > 0) {
        const first = invalid[0]
        const label = first
            .closest('.param-item')
            ?.querySelector('.param-label span:last-child')?.textContent
        toast(first.dataset.message || `Format ${label || first.name} tidak valid`, 'error')
        first.focus()
        return false
    }
    return true
}

function getParams() {
    const params = {}
    document.querySelectorAll('#paramsForm input, #paramsForm select').forEach((el) => {
        const name = el.name
        const isCredential = name === 'merchant_code' || name === 'merchant_api_key'
        if (!isCredential) {
            params[name] = el.value
        }
    })
    return params
}

function getActiveCreds() {
    const sel = document.getElementById('merchantSelect')
    return merchantsCache.find((c) => c.id === sel.value)
}

async function sendRequest() {
    const creds = getActiveCreds()
    if (!creds) {
        toast(
            selectedCurrency
                ? `No merchant configured for ${selectedCurrency}. Click + New to add one.`
                : 'Please add and select a merchant first',
            'error'
        )
        return
    }

    if (!validateParams()) return

    const params = getParams()
    params.merchant_code = creds.merchant_code
    params.merchant_api_key = creds.api_key
    if (selectedCurrency) {
        params.currency_code = selectedCurrency
    }

    const btn = document.getElementById('sendRequestBtn')
    const btnLabel = btn.querySelector('span') || btn
    btnLabel.textContent = 'Sending...'
    btn.disabled = true

    try {
        const result = await API.post(`/api/proxy/${currentProject.id}`, {
            endpointId: currentEndpoint.id,
            merchantId: creds.id,
            credentials: {
                api_key: creds.api_key,
                secret_key: creds.secret_key,
                merchant_code: creds.merchant_code,
            },
            params,
            baseUrlOverride: getBaseUrl(),
        })

        renderResponse(result)

        await saveHistory({
            project: currentProject.name,
            endpoint: currentEndpoint.name,
            timestamp: Date.now(),
            success: result.success,
            result,
        })
    } catch (err) {
        renderResponse({ success: false, error: err.message })
    } finally {
        btnLabel.textContent = 'Send Request'
        btn.disabled = false
    }
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function toast(message, type = 'info', duration = 3000) {
    let container = document.getElementById('toastContainer')
    if (!container) {
        container = document.createElement('div')
        container.id = 'toastContainer'
        document.body.appendChild(container)
    }
    const el = document.createElement('div')
    el.className = `toast toast-${type}`
    el.textContent = message
    container.appendChild(el)
    requestAnimationFrame(() => el.classList.add('show'))
    const remove = () => {
        el.classList.remove('show')
        setTimeout(() => el.remove(), 250)
    }
    el.addEventListener('click', remove)
    setTimeout(remove, duration)
}

function responseSection(title, content, durationLabel = '') {
    return `
        <div class="response-section">
            <div class="response-header">
                <h4>${title}</h4>
                <div class="response-header-right">
                    ${durationLabel ? `<span class="duration-badge">${durationLabel}</span>` : ''}
                    <button class="copy-btn" type="button">Copy</button>
                </div>
            </div>
            <pre>${escapeHtml(content)}</pre>
        </div>
    `
}

function attachCopyButtons(container) {
    container.querySelectorAll('.copy-btn').forEach((btn) => {
        btn.onclick = () => {
            let text = btn.dataset.copy
            if (text === undefined) {
                const target = btn
                    .closest('.response-section, .detail-section')
                    ?.querySelector('pre')
                if (!target) return
                text = target.textContent
            }
            navigator.clipboard.writeText(text).then(() => {
                const original = btn.textContent
                btn.textContent = 'Copied'
                btn.classList.add('copied')
                setTimeout(() => {
                    btn.textContent = original
                    btn.classList.remove('copied')
                }, 1200)
            })
        }
    })
}

function formatDuration(ms) {
    if (ms === null || ms === undefined) return ''
    if (ms < 1000) return `${ms} ms`
    return `${(ms / 1000).toFixed(2)} s`
}

function highlightJson(input) {
    let text = ''
    if (typeof input === 'string') {
        text = input
    } else {
        try {
            text = JSON.stringify(input, null, 2)
        } catch (e) {
            text = String(input)
        }
    }

    const regex =
        /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g
    let html = ''
    let last = 0
    let m
    while ((m = regex.exec(text)) !== null) {
        const token = m[0]
        let cls
        if (token.endsWith(':')) cls = 'j-k'
        else if (/^-?\d/.test(token)) cls = 'j-n'
        else if (/^(true|false|null)$/.test(token)) cls = 'j-b'
        else cls = 'j-s'
        html += escapeHtml(text.slice(last, m.index))
        html += `<span class="${cls}">${escapeHtml(token)}</span>`
        last = m.index + token.length
    }
    html += escapeHtml(text.slice(last))
    return html
}

function responseTabs(tabs) {
    const items = tabs
        .map(
            (t, i) =>
                `<button class="resp-tab${i === 0 ? ' active' : ''}" data-tab="${i}" type="button">${t.label}</button>`
        )
        .join('')
    const panes = tabs
        .map((t, i) => {
            const hasHead = Boolean(t.meta || !t.block || t.copyText)
            const headHtml = hasHead
                ? `<div class="resp-pane-head">
                    ${t.meta ? `<span class="resp-pane-meta">${escapeHtml(t.meta)}</span>` : '<span></span>'}
                    <div class="resp-pane-tools">
                        ${!t.block ? `<input type="search" class="resp-search-input" placeholder="Filter JSON..." aria-label="Filter ${escapeHtml(t.label)}" /><span class="resp-search-count"></span>` : ''}
                        ${t.copyText ? `<button class="copy-btn resp-copy" type="button" data-copy="${escapeHtml(t.copyText)}">Copy</button>` : ''}
                    </div>
                </div>`
                : ''
            return `
            <div class="resp-pane${i === 0 ? ' active' : ''}">
                ${headHtml}
                ${
                    t.block
                        ? `<div class="resp-pane-body mono">${t.html}</div>`
                        : `<pre class="${t.preClass || ''}">${t.html}</pre>`
                }
            </div>`
        })
        .join('')
    return `<div class="resp-tabs">
        <div class="resp-tabbar">${items}</div>
        ${panes}
    </div>`
}

function wireResponseTabs(area) {
    const bar = area.querySelector('.resp-tabbar')
    if (!bar) return
    bar.addEventListener('click', (e) => {
        const btn = e.target.closest('.resp-tab')
        if (!btn) return
        const idx = Number(btn.dataset.tab)
        bar.querySelectorAll('.resp-tab').forEach((b) => b.classList.toggle('active', b === btn))
        area.querySelectorAll('.resp-pane').forEach((p, i) =>
            p.classList.toggle('active', i === idx)
        )
    })

    // Wire live JSON line search inside each non-block pane
    area.querySelectorAll('.resp-pane').forEach((pane) => {
        const input = pane.querySelector('.resp-search-input')
        const countEl = pane.querySelector('.resp-search-count')
        const pre = pane.querySelector('pre')
        if (!input || !pre) return
        const fullHtml = pre.innerHTML
        const fullText = pre.textContent || ''
        const lines = fullText.split('\n')

        input.addEventListener('input', () => {
            const q = input.value.trim()
            if (!q) {
                pre.innerHTML = fullHtml
                if (countEl) countEl.textContent = ''
                return
            }
            const lowQ = q.toLowerCase()
            const matched = []
            for (const line of lines) {
                if (line.toLowerCase().includes(lowQ)) matched.push(line)
            }
            if (countEl) countEl.textContent = matched.length ? `${matched.length} lines` : '0'
            if (!matched.length) {
                pre.innerHTML = `<span class="resp-search-empty">No lines matching "${escapeHtml(q)}"</span>`
                return
            }
            const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
            pre.innerHTML = matched
                .map((l) => escapeHtml(l).replace(re, (m) => `<mark class="resp-mark">${m}</mark>`))
                .join('\n')
        })
    })
}

function updateSendStatus(result) {
    const btn = document.getElementById('sendRequestBtn')
    if (!btn) return
    btn.classList.remove('result-ok', 'result-fail')
    const res = result.response
    if (result.success && res && res.status) {
        const ok = res.status >= 200 && res.status < 300
        btn.classList.add(ok ? 'result-ok' : 'result-fail')
        btn.title = `Last: HTTP ${res.status} (${formatDuration(res.durationMs)})`
    } else {
        btn.classList.add('result-fail')
        btn.title = `Last: ${result.error || 'Error'}`
    }
}

function buildRequestBlocks(req, reqBodyText) {
    const blocks = []
    blocks.push({
        title: 'Request',
        copyText: `${req.method || ''} ${req.url || ''}`,
        body: `<span class="req-method">${escapeHtml(req.method || '')}</span> <span class="req-url">${escapeHtml(req.url || '')}</span>`,
    })
    if (reqBodyText) {
        blocks.push({
            title: 'Body',
            copyText: reqBodyText,
            body: highlightJson(reqBodyText),
        })
    }
    blocks.push({
        title: 'Raw Params (before encrypt)',
        copyText: req.rawParams || '',
        body: escapeHtml(req.rawParams || ''),
    })
    if (req.encryptedKey) {
        blocks.push({
            title: 'Encrypted Key',
            copyText: req.encryptedKey,
            body: `<span class="j-s">${escapeHtml(req.encryptedKey)}</span>`,
        })
    }
    return blocks
        .map(
            (b) => `
        <div class="req-block">
            <div class="req-block-head">
                <span class="req-block-title">${escapeHtml(b.title)}</span>
                <button class="copy-btn req-block-copy" type="button" data-copy="${escapeHtml(b.copyText)}">Copy</button>
            </div>
            <div class="req-block-body">${b.body}</div>
        </div>`
        )
        .join('')
}

function errorAssist(result) {
    const msgs = []
    const status = result.response ? result.response.status : null
    const text = JSON.stringify(result.response ? result.response.raw : result.error || '') || ''
    const low = text.toLowerCase()

    if (!result.success || status === 0 || /timeout/i.test(low)) {
        msgs.push(
            'Request failed or timed out. Check connectivity to the core API and ensure the Remote URL uses the registered merchant domain (e.g. api.sandbox.example.com).'
        )
    } else if (status === 401) {
        msgs.push(
            '401: authentication rejected. Check api_key, secret_key, and merchant_code. Ensure the Host matches the registered merchant domain (use the Remote URL override if needed).'
        )
    } else if (status === 422) {
        msgs.push(
            '422: validation rejected by server. Common causes: currency_code must be UPPERCASE (PKR, not pkr), a required field is empty, or bank_code is not listed by the bank-list endpoint.'
        )
    } else if (status === 404) {
        msgs.push(
            '404: endpoint path not found. Check the endpoint path for this project/branch, or a missing/wrong base_url.'
        )
    } else if (status === 429) {
        msgs.push(
            '429: rate limited. Wait a bit and slow down; check the x-ratelimit-remaining header in the Headers tab.'
        )
    } else if (status >= 500) {
        msgs.push(
            '5xx: server error (likely an exception). Compare this payload with a previously successful request and verify which branch is running.'
        )
    }
    return msgs
}

function clearResponseChrome() {
    const meta = document.getElementById('responseStatusMeta')
    if (meta) {
        meta.innerHTML = ''
        meta.classList.add('hidden')
    }
    const qa = document.getElementById('responseQuickActions')
    if (qa) {
        qa.innerHTML = ''
        qa.classList.add('hidden')
    }
}

function renderResponseStatusMeta(result) {
    const meta = document.getElementById('responseStatusMeta')
    if (!meta) return
    if (!result) {
        meta.innerHTML = ''
        meta.classList.add('hidden')
        return
    }
    const res = result.response
    if (result.success && res && res.status) {
        const ok = res.status >= 200 && res.status < 300
        meta.innerHTML = `
            <span class="history-status ${ok ? 'success' : 'error'}">${escapeHtml(String(res.status))}</span>
            ${res.durationMs !== undefined && res.durationMs !== null ? `<span class="duration-badge">${escapeHtml(formatDuration(res.durationMs))}</span>` : ''}
        `
    } else {
        meta.innerHTML = `<span class="history-status error">ERR</span>`
    }
    meta.classList.remove('hidden')
}

function findDeepField(obj, keys, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 4) return null
    for (const k of keys) {
        if (typeof obj[k] === 'string' && obj[k].trim()) return obj[k].trim()
    }
    for (const v of Object.values(obj)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            const hit = findDeepField(v, keys, depth + 1)
            if (hit) return hit
        }
    }
    return null
}

function extractTrxFromRequest(req) {
    if (!req) return null
    if (req.rawParams && typeof req.rawParams === 'string') {
        try {
            const parsed = JSON.parse(req.rawParams)
            const hit = findDeepField(parsed, ['transaction_code', 'trx_code', 'order_no', 'merchant_order_no', 'reference_id'])
            if (hit) return hit
        } catch {}
        const sp = new URLSearchParams(req.rawParams)
        for (const k of ['transaction_code', 'trx_code', 'order_no', 'merchant_order_no', 'reference_id']) {
            const v = sp.get(k)
            if (v && v.trim()) return v.trim()
        }
    }
    return findDeepField(req.body, ['transaction_code', 'trx_code', 'order_no', 'merchant_order_no', 'reference_id'])
}

function jumpToEndpointWithTrx(endpointId, trxCode) {
    if (!currentConfig?.endpoints) return
    const ep = currentConfig.endpoints.find((e) => e.id === endpointId)
    if (!ep) return
    const sel = document.getElementById('endpointSelect')
    if (sel) sel.value = ep.id
    selectEndpoint(ep.id)

    const fields = ['transaction_code', 'trx_code', 'order_no', 'merchant_order_no', 'reference_id']
    for (const name of fields) {
        const input = document.querySelector(`#paramsForm [name="${name}"]`)
        if (input) {
            input.value = trxCode
            input.focus()
            break
        }
    }
    toast(`Switched to ${ep.name} with ${trxCode}`, 'success')
}

function renderResponseQuickActions(result) {
    const qa = document.getElementById('responseQuickActions')
    if (!qa) return
    if (!result || !result.success || !result.response) {
        qa.innerHTML = ''
        qa.classList.add('hidden')
        return
    }

    const payload = getResponsePayload(result.response) || result.response.raw
    const payUrl = findDeepField(payload, ['pay_url', 'payment_url', 'redirect_url', 'checkout_url', 'cashier_url', 'url'])
    const safePayUrl = payUrl && /^https?:\/\//i.test(payUrl) ? payUrl : null

    const trxCode =
        findDeepField(payload, ['transaction_code', 'trx_code', 'order_no', 'merchant_order_no', 'reference_id']) ||
        extractTrxFromRequest(result.request)

    const actions = []
    if (safePayUrl) {
        actions.push(
            `<a href="${escapeHtml(safePayUrl)}" target="_blank" rel="noopener noreferrer" class="quick-action-btn quick-action-primary">Open Pay URL</a>`
        )
        actions.push(
            `<button type="button" class="quick-action-btn copy-btn" data-copy="${escapeHtml(safePayUrl)}">Copy Pay URL</button>`
        )
    }

    if (trxCode) {
        actions.push(
            `<button type="button" class="quick-action-btn copy-btn" data-copy="${escapeHtml(trxCode)}" title="${escapeHtml(trxCode)}">Copy Trx: <span class="mono">${escapeHtml(trxCode)}</span></button>`
        )

        const eps = currentConfig?.endpoints || []
        const isCurrentQuery = /query|status|check|detail/i.test(currentEndpoint?.id || '')
        const queryEp = eps.find(
            (e) =>
                e.id !== currentEndpoint?.id &&
                /query|status|check|detail/i.test(e.id + ' ' + e.name) &&
                !/kyc|bank|balance/i.test(e.id + ' ' + e.name)
        )
        if (queryEp && !isCurrentQuery) {
            actions.push(
                `<button type="button" class="quick-action-btn" data-jump-ep="${escapeHtml(queryEp.id)}" data-jump-trx="${escapeHtml(trxCode)}">Check Status</button>`
            )
        }

        const isCurrentRef = /utr|ref/i.test(currentEndpoint?.id || '')
        const refEp = eps.find(
            (e) => e.id !== currentEndpoint?.id && /utr|ref/i.test(e.id + ' ' + e.name)
        )
        if (refEp && !isCurrentRef) {
            actions.push(
                `<button type="button" class="quick-action-btn" data-jump-ep="${escapeHtml(refEp.id)}" data-jump-trx="${escapeHtml(trxCode)}">Submit Ref / UTR</button>`
            )
        }
    }

    if (!actions.length) {
        qa.innerHTML = ''
        qa.classList.add('hidden')
        return
    }

    qa.innerHTML = actions.join('')
    qa.classList.remove('hidden')
    attachCopyButtons(qa)
    qa.querySelectorAll('[data-jump-ep]').forEach((btn) => {
        btn.addEventListener('click', () => jumpToEndpointWithTrx(btn.dataset.jumpEp, btn.dataset.jumpTrx))
    })
}

function renderResponse(result) {
    const area = document.getElementById('responseArea')
    renderResponseStatusMeta(result)
    renderResponseQuickActions(result)

    if (!result.success) {
        area.innerHTML = `
            <div class="response-section response-error">
                <div class="response-header">
                    <h4>Error</h4>
                    <div class="response-header-right">
                        <button class="copy-btn" type="button">Copy</button>
                    </div>
                </div>
                <pre>${escapeHtml(result.error || 'Request failed')}</pre>
            </div>`
        attachCopyButtons(area)
        updateSendStatus(result)
        validateResponseFields(result)
        revealResponse(area)
        return
    }

    const res = result.response
    const rawText = typeof res.raw === 'string' ? res.raw : JSON.stringify(res.raw ?? null, null, 2)
    const decryptedText =
        res.decrypted === null || res.decrypted === undefined
            ? null
            : typeof res.decrypted === 'string'
              ? res.decrypted
              : JSON.stringify(res.decrypted, null, 2)
    const headers = res.headers || {}
    const headerLines = Object.entries(headers)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n')
    const req = result.request || {}
    const reqBodyText = req.body ? JSON.stringify(req.body, null, 2) : ''

    const tabs = []
    tabs.push({
        label: 'Response',
        meta: `${res.status} · ${formatDuration(res.durationMs)}`,
        copyText: rawText,
        html: highlightJson(res.raw),
        preClass: res.status >= 400 ? 'response-error-text' : 'response-success-text',
    })
    if (decryptedText !== null) {
        tabs.push({
            label: 'Decrypted',
            meta: '',
            copyText: decryptedText,
            html: highlightJson(res.decrypted),
        })
    }
    tabs.push({
        label: 'Headers',
        meta: `${Object.keys(headers).length}`,
        copyText: headerLines,
        block: true,
        html: Object.entries(headers)
            .map(([k, v]) => `<span class="hd-k">${escapeHtml(k)}</span>: ${escapeHtml(v)}`)
            .join('<br>\n'),
    })
    tabs.push({
        label: 'Request',
        block: true,
        html: buildRequestBlocks(req, reqBodyText),
    })

    area.innerHTML = responseTabs(tabs)

    const assist = errorAssist(result)
    if (assist.length) {
        const box = document.createElement('div')
        box.className = 'err-assist'
        box.innerHTML = `<div class="err-assist-title">Possible causes</div><ul>${assist
            .map((m) => `<li>${escapeHtml(m)}</li>`)
            .join('')}</ul>`
        area.insertBefore(box, area.firstChild)
    }

    wireResponseTabs(area)
    attachCopyButtons(area)
    updateSendStatus(result)
    validateResponseFields(result)
    revealResponse(area)
}

/* response baru sampai: scroll ke sini + flash border accent biar mata langsung nyangkut */
function revealResponse(area) {
    const section = area?.closest('.section')
    if (!section) return
    section.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    area.classList.remove('just-arrived')
    void area.offsetWidth // restart animasi
    area.classList.add('just-arrived')
    setTimeout(() => area.classList.remove('just-arrived'), 1200)
}

function renderDocsInfo() {
    const area = document.getElementById('docsInfo')
    const docs = currentConfig.docs

    if (!docs) {
        area.innerHTML = '<div>No documentation available</div>'
        return
    }

    let html = ''
    if (docs.url) {
        html += `<div><a href="${docs.url}" target="_blank" class="doc-url">Documentation</a></div>`
    }
    if (docs.currencies) {
        html += `<div>Currencies: ${docs.currencies.join(', ')}</div>`
    }
    if (docs.notes && docs.notes.length > 0) {
        html += '<ul>'
        docs.notes.forEach((note) => {
            html += `<li>${note}</li>`
        })
        html += '</ul>'
    }
    area.innerHTML = html
}

function generateCurl() {
    const creds = getActiveCreds()
    if (!creds) return ''

    const params = getParams()
    let path = currentEndpoint.path.replace(/\{(\w+)\}/g, (match, name) => {
        const value = name === 'merchant_code' ? creds.merchant_code : params[name]
        return value !== undefined && value !== null && value !== '' ? value : match
    })
    let body = ''

    if (currentEndpoint.useKeyParam) {
        path += '?key={encrypted_key}'
    } else {
        body = `\n  -H 'Content-Type: application/json' \\\n  -d '{"key": "{encrypted_key}"}'`
    }

    const baseUrl = getBaseUrl() || currentConfig.baseUrl

    return `curl -X ${currentEndpoint.method} \\
    '${baseUrl}${path}'${body}`
}

async function checkServerStatus() {
    try {
        const status = await API.get('/api/server/status')
        const badge = document.getElementById('serverStatus')
        const controls = document.querySelector('.server-controls')
        if (status.disabled) {
            if (controls) controls.classList.add('hidden')
            if (apiMode === 'local') {
                apiMode = 'remote'
                document.getElementById('modeRemoteBtn')?.click()
            }
            return
        }
        if (controls) controls.classList.remove('hidden')
        if (status.running) {
            badge.textContent = `Running (${status.pid || '?'})`
            badge.className = 'status-badge status-running'
        } else {
            badge.textContent = 'Stopped'
            badge.className = 'status-badge status-stopped'
        }
    } catch (e) {
        document.getElementById('serverStatus').textContent = 'Unknown'
    }
}

async function startServer() {
    const btn = document.getElementById('startServerBtn')
    btn.textContent = '...'
    btn.disabled = true

    try {
        const result = await API.post(`/api/server/start/${currentProject.id}`, {
            branch: currentProject.defaultBranch,
        })
        toast(
            result.message,
            result.message && /start|started|Running/i.test(result.message) ? 'success' : 'info'
        )
        setTimeout(checkServerStatus, 1000)
    } catch (e) {
        toast('Failed to start server', 'error')
    } finally {
        btn.textContent = 'Start'
        btn.disabled = false
    }
}

async function stopServer() {
    const btn = document.getElementById('stopServerBtn')
    btn.textContent = '...'
    btn.disabled = true

    try {
        await API.post('/api/server/stop')
        setTimeout(checkServerStatus, 1000)
    } catch (e) {
        toast('Failed to stop server', 'error')
    } finally {
        btn.textContent = 'Stop'
        btn.disabled = false
    }
}

function showBranchModal() {
    const modal = document.getElementById('branchModal')
    const list = document.getElementById('branchList')

    const branches = currentProject.branches
    list.innerHTML = Object.entries(branches)
        .map(
            ([type, name]) => `
        <button type="button" class="branch-option ${type === 'prod' ? 'prod' : ''}" data-branch="${escapeHtml(name)}">
            <span>${escapeHtml(name)}</span>
            <span>${type === 'prod' ? 'PROD' : escapeHtml(type)}</span>
        </button>
    `
        )
        .join('')

    list.querySelectorAll('.branch-option').forEach((opt) => {
        opt.onclick = async () => {
            const branch = opt.dataset.branch
            if (branch.includes('master')) {
                const ok = await uiConfirm({
                    title: 'Pindah ke branch production?',
                    message: `Branch \`${branch}\` adalah production. Lanjut pindah?`,
                    confirmText: 'Pindah',
                    danger: true,
                })
                if (!ok) return
            }
            document.getElementById('branchIndicator').textContent = branch
            currentProject.defaultBranch = branch
            modal.classList.add('hidden')
            document.body.classList.remove('modal-open')
        }
    })

    modal.classList.remove('hidden')
    document.body.classList.add('modal-open')
}

function showCurlModal() {
    const curl = generateCurl()
    document.getElementById('curlOutput').textContent = curl
    document.getElementById('curlModal').classList.remove('hidden')
    document.body.classList.add('modal-open')
}

document.getElementById('projectSelect').onchange = (e) => selectProject(e.target.value)
document.getElementById('endpointSelect').onchange = (e) => selectEndpoint(e.target.value)

const historySearchInput = document.getElementById('historySearch')
let historySearchTimer = null
historySearchInput.oninput = () => {
    clearTimeout(historySearchTimer)
    historySearchTimer = setTimeout(renderHistory, 300)
}
document.getElementById('historyStatusFilter').onchange = renderHistory
document.getElementById('historyEndpointFilter').onchange = renderHistory
document.getElementById('historyLimitFilter').onchange = renderHistory
document.getElementById('sendRequestBtn').onclick = sendRequest

document.addEventListener('keydown', (e) => {
    if (!(e.key === 'Enter' && e.ctrlKey)) return
    if (document.body.classList.contains('modal-open')) return
    const t = e.target
    if (t && (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return
    e.preventDefault()
    const customSection = document.getElementById('customSection')
    if (customSection && !customSection.classList.contains('hidden')) {
        document.getElementById('customSendBtn')?.click()
    } else {
        document.getElementById('sendRequestBtn')?.click()
    }
})
document.getElementById('startServerBtn').onclick = startServer
document.getElementById('stopServerBtn').onclick = stopServer
document.getElementById('switchBranchBtn').onclick = showBranchModal
document.getElementById('cancelBranchBtn').onclick = () => {
    document.getElementById('branchModal').classList.add('hidden')
    document.body.classList.remove('modal-open')
}
document.getElementById('exportCurlBtn').onclick = showCurlModal
document.getElementById('closeCurlBtn').onclick = () => {
    document.getElementById('curlModal').classList.add('hidden')
    document.body.classList.remove('modal-open')
}
document.getElementById('closeHistoryBtn').onclick = () => {
    document.getElementById('historyModal').classList.add('hidden')
    document.body.classList.remove('modal-open')
}
document.getElementById('copyCurlBtn').onclick = () => {
    navigator.clipboard.writeText(document.getElementById('curlOutput').textContent)
    toast('Copied!', 'success')
}

document.getElementById('merchantCodeBadge').onclick = (e) => {
    const btn = e.currentTarget
    const code = btn.dataset.code
    if (!code) return
    navigator.clipboard.writeText(code).then(() => {
        btn.textContent = 'Copied'
        btn.classList.add('copied')
        toast(`Merchant code copied: ${code}`, 'success')
        setTimeout(() => {
            btn.textContent = btn.dataset.code || code
            btn.classList.remove('copied')
        }, 1200)
    })
}

document.getElementById('addMerchantBtn').onclick = () => {
    const section = document.getElementById('merchantSection')
    const toggle = document.getElementById('merchantToggleBtn')
    if (section.classList.contains('collapsed')) {
        section.classList.remove('collapsed')
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'true')
            toggle.textContent = 'Done'
        }
    }
    clearMerchantForm(selectedCurrency || '')
    document.getElementById('merchantName').focus()
}

document.getElementById('saveMerchantBtn').onclick = async () => {
    const name = document.getElementById('merchantName').value.trim()
    const api_key = document.getElementById('merchantApiKey').value.trim()
    const secret_key = document.getElementById('merchantSecretKey').value.trim()
    const merchant_code = document.getElementById('merchantCode').value.trim()
    const currency = (document.getElementById('merchantCurrency')?.value || '').trim().toUpperCase() || null

    if (!name || !api_key || !secret_key || !merchant_code) {
        toast('Please fill all fields', 'error')
        return
    }

    const id = currentMerchantId || `merchant-${Date.now()}`
    const creds = { id, name, api_key, secret_key, merchant_code, currency }

    await saveCredentials(currentProject.id, creds)
    setActiveMerchant(currentProject.id, id, currency || selectedCurrency)
    await renderMerchants()
    toast('Merchant credentials saved', 'success')
}

document.getElementById('deleteMerchantBtn').onclick = async () => {
    if (!currentMerchantId) return
    const ok = await uiConfirm({
        title: 'Hapus merchant?',
        message: 'Credential merchant ini akan dihapus dan tidak bisa dipakai lagi.',
        confirmText: 'Hapus',
        danger: true,
    })
    if (!ok) return

    await deleteCredentials(currentProject.id, currentMerchantId)
    await renderMerchants()
}

/* merchant collapsible: fokus ke endpoint+params, merchant jadi secondary */
document.getElementById('merchantToggleBtn').onclick = (e) => {
    const section = document.getElementById('merchantSection')
    section.classList.toggle('collapsed')
    const collapsed = section.classList.contains('collapsed')
    e.currentTarget.setAttribute('aria-expanded', String(!collapsed))
    e.currentTarget.textContent = collapsed ? 'Edit' : 'Done'
    localStorage.setItem('apiClient_merchantCollapsed', collapsed ? '1' : '0')
    if (collapsed) document.getElementById('endpointSelect')?.focus()
}

document.getElementById('clearHistoryBtn').onclick = async () => {
    const ok = await uiConfirm({
        title: 'Hapus semua history?',
        message: 'Seluruh request yang tercatat akan dihapus permanen.',
        confirmText: 'Hapus semua',
        danger: true,
    })
    if (!ok) return
    try {
        await API['delete']('/api/history')
        await renderHistory()
        toast('History cleared', 'success')
    } catch (e) {
        toast('Gagal hapus history: ' + e.message, 'error')
    }
}

document.getElementById('generateTrxBtn').onclick = () => {
    const input = document.querySelector('#paramsForm input[name="transaction_code"]')
    if (input) {
        const isPayout = currentEndpoint.id.includes('payout')
        const versionMatch = currentEndpoint.id.match(/v(\d+)/)
        const version = versionMatch ? versionMatch[1] : '1'
        const prefix = isPayout ? `WD-V${version}` : `DP-V${version}`
        input.value = `auto:${prefix}`
    }
}

setInterval(checkServerStatus, 10000)

loadProjects()
renderHistory()
setupModeSwitch()

// merchant default collapsed agar parameter langsung terlihat di atas fold
const merchantExpandedPref = localStorage.getItem('apiClient_merchantCollapsed') === '0'
document.getElementById('merchantSection').classList.toggle('collapsed', !merchantExpandedPref)
const merchantToggleEl = document.getElementById('merchantToggleBtn')
if (merchantToggleEl) {
    merchantToggleEl.setAttribute('aria-expanded', String(merchantExpandedPref))
    merchantToggleEl.textContent = merchantExpandedPref ? 'Done' : 'Edit'
}
