/* Custom / Playground — free-form request builder + browser-side pre-request script */

/* ----------------------------- key/value editor ----------------------------- */

function addKvRow(container, key = '', value = '') {
    const row = document.createElement('div')
    row.className = 'kv-row'

    const keyInput = document.createElement('input')
    keyInput.className = 'kv-key'
    keyInput.placeholder = 'key'
    keyInput.value = key

    const valInput = document.createElement('input')
    valInput.className = 'kv-value'
    valInput.placeholder = 'value'
    valInput.value = value

    const removeBtn = document.createElement('button')
    removeBtn.type = 'button'
    removeBtn.className = 'kv-remove'
    removeBtn.innerHTML = '&times;'
    removeBtn.onclick = () => row.remove()

    row.append(keyInput, valInput, removeBtn)

    const addBtn = container.querySelector('.kv-add')
    container.insertBefore(row, addBtn)
}

function renderKvEditor(container, rows = []) {
    container.innerHTML = ''
    const addBtn = document.createElement('button')
    addBtn.type = 'button'
    addBtn.className = 'kv-add btn btn-ghost'
    addBtn.textContent = '+ Add'
    addBtn.onclick = () => addKvRow(container)
    container.appendChild(addBtn)
    rows.forEach(([k, v]) => addKvRow(container, k, v))
}

function collectKv(container) {
    const out = {}
    container.querySelectorAll('.kv-row').forEach((row) => {
        const k = row.querySelector('.kv-key').value.trim()
        const v = row.querySelector('.kv-value').value
        if (k) out[k] = v
    })
    return out
}

/* ------------------------------ crypto helpers ------------------------------ */

function bytesToHex(bytes) {
    return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
}
function textToBytes(text) {
    return new TextEncoder().encode(text)
}
function bytesToBase64(bytes) {
    let bin = ''
    bytes.forEach((b) => (bin += String.fromCharCode(b)))
    return btoa(bin)
}
function base64ToBytes(b64) {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
function hexToBytes(hex) {
    return new Uint8Array((hex.match(/.{1,2}/g) || []).map((h) => parseInt(h, 16)))
}

async function digest(algo, msg, format = 'hex') {
    const d = new Uint8Array(await crypto.subtle.digest(algo, textToBytes(msg)))
    return format === 'base64' ? bytesToBase64(d) : bytesToHex(d)
}

async function hmac(algo, key, msg, format = 'hex') {
    const k = await crypto.subtle.importKey(
        'raw',
        textToBytes(key),
        { name: 'HMAC', hash: algo },
        false,
        ['sign']
    )
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, textToBytes(msg)))
    return format === 'base64' ? bytesToBase64(sig) : bytesToHex(sig)
}

async function normalizeAesKey(key) {
    if (key instanceof Uint8Array) return key
    const s = String(key)
    if (/^[0-9a-fA-F]+$/.test(s) && [32, 48, 64].includes(s.length)) return hexToBytes(s)
    return hexToBytes(await digest('SHA-256', s))
}
function normalizeIv(iv) {
    if (iv instanceof Uint8Array) return iv.slice(0, 16)
    const s = String(iv)
    if (/^[0-9a-fA-F]+$/.test(s) && s.length === 32) return hexToBytes(s)
    const out = new Uint8Array(16)
    out.set(textToBytes(s).slice(0, 16))
    return out
}

async function aesEncrypt(plaintext, key, iv) {
    const keyBytes = await normalizeAesKey(key)
    const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['encrypt'])
    const enc = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: normalizeIv(iv) }, k, textToBytes(plaintext))
    return bytesToBase64(new Uint8Array(enc))
}
async function aesDecrypt(cipherB64, key, iv) {
    const keyBytes = await normalizeAesKey(key)
    const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['decrypt'])
    const dec = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: normalizeIv(iv) }, k, base64ToBytes(cipherB64))
    return new TextDecoder().decode(dec)
}

/* MD5 has no WebCrypto support -> small pure-JS implementation (hex output) */
function md5(str) {
    function safeAdd(x, y) {
        const lsw = (x & 0xffff) + (y & 0xffff)
        const msw = (x >> 16) + (y >> 16) + (lsw >> 16)
        return (msw << 16) | (lsw & 0xffff)
    }
    function bitRol(num, cnt) {
        return (num << cnt) | (num >>> (32 - cnt))
    }
    function cmn(q, a, b, x, s, t) {
        return safeAdd(bitRol(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b)
    }
    function ff(a, b, c, d, x, s, t) {
        return cmn((b & c) | (~b & d), a, b, x, s, t)
    }
    function gg(a, b, c, d, x, s, t) {
        return cmn((b & d) | (c & ~d), a, b, x, s, t)
    }
    function hh(a, b, c, d, x, s, t) {
        return cmn(b ^ c ^ d, a, b, x, s, t)
    }
    function ii(a, b, c, d, x, s, t) {
        return cmn(c ^ (b | ~d), a, b, x, s, t)
    }

    function binlMD5(x, len) {
        x[len >> 5] |= 0x80 << (len % 32)
        x[(((len + 64) >>> 9) << 4) + 14] = len
        let a = 1732584193
        let b = -271733879
        let c = -1732584194
        let d = 271733878
        for (let i = 0; i < x.length; i += 16) {
            const oa = a
            const ob = b
            const oc = c
            const od = d
            a = ff(a, b, c, d, x[i], 7, -680876936)
            d = ff(d, a, b, c, x[i + 1], 12, -389564586)
            c = ff(c, d, a, b, x[i + 2], 17, 606105819)
            b = ff(b, c, d, a, x[i + 3], 22, -1044525330)
            a = ff(a, b, c, d, x[i + 4], 7, -176418897)
            d = ff(d, a, b, c, x[i + 5], 12, 1200080426)
            c = ff(c, d, a, b, x[i + 6], 17, -1473231341)
            b = ff(b, c, d, a, x[i + 7], 22, -45705983)
            a = ff(a, b, c, d, x[i + 8], 7, 1770035416)
            d = ff(d, a, b, c, x[i + 9], 12, -1958414417)
            c = ff(c, d, a, b, x[i + 10], 17, -42063)
            b = ff(b, c, d, a, x[i + 11], 22, -1990404162)
            a = ff(a, b, c, d, x[i + 12], 7, 1804603682)
            d = ff(d, a, b, c, x[i + 13], 12, -40341101)
            c = ff(c, d, a, b, x[i + 14], 17, -1502002290)
            b = ff(b, c, d, a, x[i + 15], 22, 1236535329)

            a = gg(a, b, c, d, x[i + 1], 5, -165796510)
            d = gg(d, a, b, c, x[i + 6], 9, -1069501632)
            c = gg(c, d, a, b, x[i + 11], 14, 643717713)
            b = gg(b, c, d, a, x[i], 20, -373897302)
            a = gg(a, b, c, d, x[i + 5], 5, -701558691)
            d = gg(d, a, b, c, x[i + 10], 9, 38016083)
            c = gg(c, d, a, b, x[i + 15], 14, -660478335)
            b = gg(b, c, d, a, x[i + 4], 20, -405537848)
            a = gg(a, b, c, d, x[i + 9], 5, 568446438)
            d = gg(d, a, b, c, x[i + 14], 9, -1019803690)
            c = gg(c, d, a, b, x[i + 3], 14, -187363961)
            b = gg(b, c, d, a, x[i + 8], 20, 1163531501)
            a = gg(a, b, c, d, x[i + 13], 5, -1444681467)
            d = gg(d, a, b, c, x[i + 2], 9, -51403784)
            c = gg(c, d, a, b, x[i + 7], 14, 1735328473)
            b = gg(b, c, d, a, x[i + 12], 20, -1926607734)

            a = hh(a, b, c, d, x[i + 5], 4, -378558)
            d = hh(d, a, b, c, x[i + 8], 11, -2022574463)
            c = hh(c, d, a, b, x[i + 11], 16, 1839030562)
            b = hh(b, c, d, a, x[i + 14], 23, -35309556)
            a = hh(a, b, c, d, x[i + 1], 4, -1530992060)
            d = hh(d, a, b, c, x[i + 4], 11, 1272893353)
            c = hh(c, d, a, b, x[i + 7], 16, -155497632)
            b = hh(b, c, d, a, x[i + 10], 23, -1094730640)
            a = hh(a, b, c, d, x[i + 13], 4, 681279174)
            d = hh(d, a, b, c, x[i], 11, -358537222)
            c = hh(c, d, a, b, x[i + 3], 16, -722521979)
            b = hh(b, c, d, a, x[i + 6], 23, 76029189)
            a = hh(a, b, c, d, x[i + 9], 4, -640364487)
            d = hh(d, a, b, c, x[i + 12], 11, -421815835)
            c = hh(c, d, a, b, x[i + 15], 16, 530742520)
            b = hh(b, c, d, a, x[i + 2], 23, -995338651)

            a = ii(a, b, c, d, x[i], 6, -198630844)
            d = ii(d, a, b, c, x[i + 7], 10, 1126891415)
            c = ii(c, d, a, b, x[i + 14], 15, -1416354905)
            b = ii(b, c, d, a, x[i + 5], 21, -57434055)
            a = ii(a, b, c, d, x[i + 12], 6, 1700485571)
            d = ii(d, a, b, c, x[i + 3], 10, -1894986606)
            c = ii(c, d, a, b, x[i + 10], 15, -1051523)
            b = ii(b, c, d, a, x[i + 1], 21, -2054922799)
            a = ii(a, b, c, d, x[i + 8], 6, 1873313359)
            d = ii(d, a, b, c, x[i + 15], 10, -30611744)
            c = ii(c, d, a, b, x[i + 6], 15, -1560198380)
            b = ii(b, c, d, a, x[i + 13], 21, 1309151649)
            a = ii(a, b, c, d, x[i + 4], 6, -145523070)
            d = ii(d, a, b, c, x[i + 11], 10, -1120210379)
            c = ii(c, d, a, b, x[i + 2], 15, 718787259)
            b = ii(b, c, d, a, x[i + 9], 21, -343485551)

            a = safeAdd(a, oa)
            b = safeAdd(b, ob)
            c = safeAdd(c, oc)
            d = safeAdd(d, od)
        }
        return [a, b, c, d]
    }

    function strToBinl(string) {
        const bytes = textToBytes(string)
        const binl = []
        for (let i = 0; i < bytes.length; i++) {
            binl[i >> 2] |= bytes[i] << ((i % 4) * 8)
        }
        return { binl, len: bytes.length * 8 }
    }

    function binl2hex(binarray) {
        const hexTab = '0123456789abcdef'
        let out = ''
        for (let i = 0; i < binarray.length * 4; i++) {
            out +=
                hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8 + 4)) & 0xf) +
                hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8)) & 0xf)
        }
        return out
    }

    const { binl, len } = strToBinl(str)
    return binl2hex(binlMD5(binl, len))
}

/* ------------------------------ script + send ------------------------------ */

function buildScriptContext() {
    return {
        method: document.getElementById('customMethod').value,
        url: document.getElementById('customUrl').value.trim(),
        headers: collectKv(document.getElementById('customHeaders')),
        query: collectKv(document.getElementById('customQuery')),
        body: document.getElementById('customBody').value,
        bodyType: document.getElementById('customBodyType').value,

        md5,
        sha1: (m, f) => digest('SHA-1', m, f),
        sha256: (m, f) => digest('SHA-256', m, f),
        hmacSha256: (k, m, f) => hmac('SHA-256', k, m, f),
        hmacSha512: (k, m, f) => hmac('SHA-512', k, m, f),
        base64: (s) => bytesToBase64(textToBytes(s)),
        base64decode: (s) => new TextDecoder().decode(base64ToBytes(s)),
        hex: bytesToHex,
        urlEncode: (s) => encodeURIComponent(s),
        urlDecode: (s) => decodeURIComponent(s),
        aesEncrypt,
        aesDecrypt,
    }
}

async function runPreRequestScript(ctx, script) {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
    const fn = new AsyncFunction(
        'ctx',
        `"use strict";\nreturn await (async () => {\n${script}\n})()`
    )
    const result = await fn(ctx)
    if (result && typeof result === 'object') Object.assign(ctx, result)
    return ctx
}

function saveCustomDraft() {
    try {
        localStorage.setItem(
            'apiClient_customDraft',
            JSON.stringify({
                method: document.getElementById('customMethod').value,
                url: document.getElementById('customUrl').value,
                body: document.getElementById('customBody').value,
                bodyType: document.getElementById('customBodyType').value,
                script: document.getElementById('customScript').value,
                headers: collectKv(document.getElementById('customHeaders')),
                query: collectKv(document.getElementById('customQuery')),
            })
        )
    } catch (e) {
        /* ignore */
    }
}

function setupCustomPanel() {
    const headers = document.getElementById('customHeaders')
    if (headers.dataset.ready) return

    let draft = null
    try {
        draft = JSON.parse(localStorage.getItem('apiClient_customDraft') || 'null')
    } catch (e) {
        draft = null
    }

    renderKvEditor(headers, draft?.headers ? Object.entries(draft.headers) : [['Content-Type', 'application/json']])
    renderKvEditor(document.getElementById('customQuery'), draft?.query ? Object.entries(draft.query) : [])

    if (draft) {
        document.getElementById('customMethod').value = draft.method || 'GET'
        document.getElementById('customUrl').value = draft.url || ''
        document.getElementById('customBody').value = draft.body || ''
        document.getElementById('customBodyType').value = draft.bodyType || 'none'
        document.getElementById('customScript').value = draft.script || ''
    }

    headers.dataset.ready = '1'

    loadScriptPresets()
    loadSavedRequests()
}

async function sendCustomRequest() {
    const errBox = document.getElementById('customScriptError')
    errBox.classList.add('hidden')

    const ctx = buildScriptContext()
    if (!ctx.url) {
        toast('URL is required', 'error')
        return
    }

    const script = document.getElementById('customScript').value
    if (script.trim()) {
        try {
            await runPreRequestScript(ctx, script)
        } catch (e) {
            errBox.textContent = 'Script error: ' + e.message
            errBox.classList.remove('hidden')
            return
        }
    }

    const hasContentType = Object.keys(ctx.headers).some((k) => k.toLowerCase() === 'content-type')
    if (!hasContentType && ctx.bodyType === 'json') ctx.headers['Content-Type'] = 'application/json'
    if (!hasContentType && ctx.bodyType === 'form') ctx.headers['Content-Type'] = 'application/x-www-form-urlencoded'

    let finalUrl = ctx.url
    const qs = new URLSearchParams(ctx.query).toString()
    if (qs) finalUrl += (finalUrl.includes('?') ? '&' : '?') + qs

    saveCustomDraft()

    const btn = document.getElementById('customSendBtn')
    btn.disabled = true
    btn.textContent = 'Sending...'

    try {
        const result = await API.post('/api/custom/send', {
            method: ctx.method,
            url: finalUrl,
            headers: ctx.headers,
            body: ctx.bodyType === 'none' ? '' : ctx.body,
        })

        renderCustomResponse(result)
        saveCustomHistory(ctx, finalUrl, result)
    } catch (e) {
        const area = document.getElementById('responseArea')
        area.innerHTML = responseSection('Error', e.message)
        attachCopyButtons(area)
    } finally {
        btn.disabled = false
        btn.textContent = 'Send'
    }
}

async function saveCustomHistory(reqCtx, finalUrl, result) {
    const res = result.response || {}
    const bodyType = document.getElementById('customBodyType').value
    try {
        await API.post('/api/history', {
            project_id: 'custom',
            endpoint_id: 'custom-request',
            endpoint_name: currentRequestName || 'Custom Request',
            kind: 'custom',
            success: res.status >= 200 && res.status < 400,
            request_url: finalUrl,
            request_method: reqCtx.method,
            response_status: res.status || null,
            response_raw: res.text !== undefined && res.text !== '' ? res.text : res.raw || null,
            duration_ms: res.durationMs || null,
            meta: {
                name: currentRequestName || null,
                headers: reqCtx.headers,
                query: reqCtx.query,
                body: bodyType === 'none' ? '' : reqCtx.body,
                bodyType,
                preScript: document.getElementById('customScript').value,
            },
        })
        renderHistory()
    } catch (e) {
        /* history save is best-effort */
    }
}

function renderCustomResponse(result) {
    const area = document.getElementById('responseArea')
    const req = result.request || {}
    const res = result.response || {}

    const reqText = `${req.method || ''} ${req.url || ''}\n\nHeaders:\n${JSON.stringify(
        req.headers || {},
        null,
        2
    )}\n\nBody:\n${req.body || '(empty)'}`

    let resText = ''
    if (res.text !== undefined && res.text !== '') resText = res.text
    else if (res.raw !== undefined) resText = JSON.stringify(res.raw, null, 2)
    else resText = result.error || '(empty)'

    area.innerHTML = [
        responseSection('Request', reqText),
        responseSection(`Response (${res.status ?? 0})`, resText, formatDuration(res.durationMs)),
    ].join('')

    attachCopyButtons(area)
}

const escHtml = (s) =>
    typeof escapeHtml === 'function'
        ? escapeHtml(String(s ?? ''))
        : String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/* --------------------------- script templates --------------------------- */

const PRE_SCRIPT_TEMPLATES = [
    [
        'hmac',
        'HMAC-SHA256 sign',
        `// Sign request with HMAC-SHA256
const secret = 'YOUR_SECRET_KEY'
const timestamp = Math.floor(Date.now() / 1000).toString()

ctx.headers['X-Timestamp'] = timestamp
ctx.headers['X-Signature'] = await ctx.hmacSha256(secret, timestamp + ctx.body)
`,
    ],
    [
        'md5',
        'MD5 sign',
        `// Sign with MD5(secret + body), uppercase hex
const secret = 'YOUR_SECRET_KEY'

ctx.headers['X-Sign'] = ctx.md5(ctx.body + secret).toUpperCase()
`,
    ],
    [
        'aes',
        'AES-256-CBC encrypt',
        `// Encrypt body with AES-256-CBC, send as { key }
// key = SHA-256(apiKey) as 32 raw bytes, iv = first 16 chars of SHA-256(secretKey) as UTF-8
// output is URL-encoded base64
const apiKey = 'YOUR_API_KEY'
const secretKey = 'YOUR_SECRET_KEY'

const keyHash = await ctx.sha256(apiKey)
const iv = (await ctx.sha256(secretKey)).slice(0, 16)

ctx.body = JSON.stringify({ key: ctx.urlEncode(await ctx.aesEncrypt(ctx.body, keyHash, iv)) })
ctx.headers['Content-Type'] = 'application/json'
`,
    ],
    [
        'timestamp',
        'Timestamp + nonce',
        `// Add timestamp + nonce to query params
ctx.query.ts = Math.floor(Date.now() / 1000).toString()
ctx.query.nonce = Math.random().toString(36).slice(2, 12)
`,
    ],
]

let scriptPresets = []

async function loadScriptPresets() {
    try {
        const all = (await API.get('/api/script-presets')) || []
        scriptPresets = all.filter((p) => p.scope !== 'post')
    } catch (e) {
        scriptPresets = []
    }
    populateInsertSelect('preScriptInsert')
}

function populateInsertSelect(selectId) {
    const sel = document.getElementById(selectId)
    if (!sel) return

    let html = '<option value="">Insert…</option>'
    html +=
        '<optgroup label="Templates">' +
        PRE_SCRIPT_TEMPLATES.map(
            ([key, label]) => `<option value="tpl:${key}">${escHtml(label)}</option>`
        ).join('') +
        '</optgroup>'

    if (scriptPresets.length) {
        html +=
            '<optgroup label="Saved presets">' +
            scriptPresets.map((p) => `<option value="preset:${p.uuid}">${escHtml(p.name)}</option>`).join('') +
            '</optgroup>'
    }

    sel.innerHTML = html
}

async function insertScript(content) {
    const ta = document.getElementById('customScript')
    if (ta.value.trim() && ta.value.trim() !== content.trim()) {
        const ok = await uiConfirm({
            title: 'Ganti script?',
            message: 'Script yang sekarang ada akan diganti dengan isi preset/template.',
            confirmText: 'Ganti',
        })
        if (!ok) return
    }
    ta.value = content
    document.getElementById('preScriptInsert').value = ''
    saveCustomDraft()
}

function handleInsertChange() {
    const sel = document.getElementById('preScriptInsert')
    const val = sel.value
    if (!val) return

    let content = ''
    if (val.startsWith('tpl:')) {
        const found = PRE_SCRIPT_TEMPLATES.find(([key]) => key === val.slice(4))
        if (!found) return
        content = found[2]
    } else if (val.startsWith('preset:')) {
        const found = scriptPresets.find((p) => p.uuid === val.slice(7))
        if (!found) return
        content = found.content
    }

    insertScript(content)
}

async function saveScriptPreset() {
    const content = document.getElementById('customScript').value
    if (!content.trim()) return toast('Script is empty', 'error')

    const name = await uiPrompt({
        title: 'Simpan script preset',
        message: 'Nama untuk preset ini:',
        value: 'My script',
        confirmText: 'Simpan',
    })
    if (!name) return

    try {
        await API.post('/api/script-presets', { name, scope: 'pre', content })
        await loadScriptPresets()
    } catch (e) {
        toast('Save failed: ' + e.message, 'error')
    }
}

/* ----------------------------- saved requests ----------------------------- */

let savedRequests = []
let currentRequestId = null
let currentRequestName = ''

function parseJsonField(value) {
    if (!value) return null
    if (typeof value === 'object') return value
    try {
        return JSON.parse(value)
    } catch (e) {
        return null
    }
}

async function loadSavedRequests() {
    try {
        savedRequests = (await API.get('/api/custom-requests')) || []
    } catch (e) {
        savedRequests = []
    }
    renderSavedRequests()

    const params = new URLSearchParams(location.search)
    const loadReq = params.get('loadReq')
    if (loadReq) {
        params.delete('loadReq')
        history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params.toString() : ''))
        const found = savedRequests.find((r) => r.uuid === loadReq)
        if (found) {
            applyCustomRequest(found)
            renderSavedRequests()
            toast('Request dari PRD siap di Playground', 'success')
        } else {
            toast('Request PRD tidak ditemukan di saved list', 'error')
        }
    }
}

function renderSavedRequests() {
    const sel = document.getElementById('savedRequestSelect')
    if (!sel) return

    sel.innerHTML =
        '<option value="">Saved requests…</option>' +
        savedRequests.map((r) => `<option value="${r.uuid}">${escHtml(r.name)}</option>`).join('')

    if (currentRequestId && savedRequests.some((r) => r.uuid === currentRequestId)) {
        sel.value = currentRequestId
    }
}

async function saveCustomRequest() {
    const url = document.getElementById('customUrl').value.trim()
    if (!url) return toast('URL is required', 'error')

    const name = await uiPrompt({
        title: 'Simpan request',
        message: 'Nama untuk request ini:',
        value: currentRequestName || 'My Request',
        confirmText: 'Simpan',
    })
    if (!name) return

    try {
        const res = await API.post('/api/custom-requests', {
            id: currentRequestId,
            name,
            method: document.getElementById('customMethod').value,
            url,
            headers: collectKv(document.getElementById('customHeaders')),
            query: collectKv(document.getElementById('customQuery')),
            body: document.getElementById('customBody').value,
            body_type: document.getElementById('customBodyType').value,
            pre_script: document.getElementById('customScript').value,
        })
        currentRequestId = res.id
        currentRequestName = name
        await loadSavedRequests()
    } catch (e) {
        toast('Save failed: ' + e.message, 'error')
    }
}

async function deleteCustomRequest() {
    const sel = document.getElementById('savedRequestSelect')
    const id = sel.value || currentRequestId
    if (!id) return toast('Pick a saved request first', 'error')
    const ok = await uiConfirm({
        title: 'Hapus request tersimpan?',
        message: `Request \`${(sel.selectedOptions[0]?.textContent || id).trim()}\` akan dihapus permanen.`,
        confirmText: 'Hapus',
        danger: true,
    })
    if (!ok) return

    try {
        await API.delete(`/api/custom-requests/${id}`)
        if (currentRequestId === id) {
            currentRequestId = null
            currentRequestName = ''
        }
        await loadSavedRequests()
    } catch (e) {
        toast('Delete failed: ' + e.message, 'error')
    }
}

function setCustomMethod(method) {
    const sel = document.getElementById('customMethod')
    if (!method) return
    if (!Array.from(sel.options).some((o) => o.value === method)) {
        const opt = document.createElement('option')
        opt.value = method
        opt.textContent = method
        sel.appendChild(opt)
    }
    sel.value = method
}

function applyCustomRequest(data) {
    const r = data.request || data
    const meta = data.meta || {}

    setCustomMethod(r.method || meta.method || 'GET')
    document.getElementById('customUrl').value = r.url || ''
    document.getElementById('customBodyType').value = meta.bodyType || r.body_type || 'none'
    document.getElementById('customBody').value = meta.body ?? r.body ?? ''
    document.getElementById('customScript').value = r.pre_script || meta.preScript || ''
    renderKvEditor(document.getElementById('customHeaders'), Object.entries(parseJsonField(meta.headers || r.headers) || {}))
    renderKvEditor(document.getElementById('customQuery'), Object.entries(parseJsonField(meta.query || r.query) || {}))

    currentRequestId = r.uuid || currentRequestId
    currentRequestName = r.name || meta.name || 'Custom Request'
    saveCustomDraft()
}

async function loadCustomRequestFromHistory(h, meta) {
    if (typeof currentProject !== 'undefined' && currentProject?.id !== 'custom') {
        document.getElementById('projectSelect').value = 'custom'
        await selectProject('custom')
    }

    applyCustomRequest({
        request: { method: h.request_method, url: h.request_url, name: meta?.name },
        meta: meta || {},
    })

    const modal = document.getElementById('historyModal')
    if (modal) modal.classList.add('hidden')
    document.body.classList.remove('modal-open')
}

/* ------------------------------- curl import ------------------------------- */

function tokenizeCurl(input) {
    const tokens = []
    let cur = ''
    let quote = null
    let started = false

    for (let i = 0; i < input.length; i++) {
        const ch = input[i]

        if (quote) {
            if (ch === quote) {
                quote = null
            } else if (ch === '\\' && quote === '"' && i + 1 < input.length) {
                const next = input[++i]
                if (next === 'n') cur += '\n'
                else if (next === 't') cur += '\t'
                else if (next === 'r') cur += '\r'
                else cur += next
            } else {
                cur += ch
            }
        } else if (ch === '"' || ch === "'") {
            quote = ch
            started = true
        } else if (/\s/.test(ch)) {
            if (started) {
                tokens.push(cur)
                cur = ''
                started = false
            }
        } else if (ch === '\\' && i + 1 < input.length) {
            const next = input[++i]
            if (next !== '\n' && next !== '\r') cur += next
            started = true
        } else {
            cur += ch
            started = true
        }
    }

    if (started) tokens.push(cur)
    return tokens
}

function parseCurl(input) {
    let raw = input.replace(/\\\r?\n/g, ' ').trim()
    if (raw.toLowerCase().startsWith('curl')) raw = raw.slice(4)

    const tokens = tokenizeCurl(raw)
    const out = { method: '', url: '', headers: {}, query: {}, body: '', bodyType: 'none' }
    let i = 0

    const readValue = () => tokens[++i] || ''
    const bodyParts = []

    for (; i < tokens.length; i++) {
        const tok = tokens[i]
        if (!tok.startsWith('-')) {
            if (!out.url) out.url = tok
            continue
        }

        let name = tok.replace(/^--?/, '')
        let inline = null
        const eq = name.indexOf('=')
        if (eq !== -1) {
            inline = name.slice(eq + 1)
            name = name.slice(0, eq)
        }
        const value = () => (inline !== null ? inline : readValue())

        switch (name) {
            case 'request':
            case 'X':
                out.method = value().toUpperCase()
                break
            case 'header':
            case 'H': {
                const h = value()
                const idx = h.indexOf(':')
                if (idx !== -1) out.headers[h.slice(0, idx).trim()] = h.slice(idx + 1).trim()
                break
            }
            case 'data':
            case 'data-raw':
            case 'data-binary':
            case 'data-urlencode':
            case 'd':
                bodyParts.push(value())
                if (out.bodyType === 'none') out.bodyType = 'raw'
                if (!out.method) out.method = 'POST'
                break
            case 'form':
            case 'form-string':
            case 'F':
                bodyParts.push(value())
                out.bodyType = 'form'
                if (!out.method) out.method = 'POST'
                break
            case 'user':
            case 'u': {
                const [user, pass] = value().split(':')
                out.headers['Authorization'] =
                    'Basic ' + bytesToBase64(textToBytes(`${user}:${pass || ''}`))
                break
            }
            case 'user-agent':
            case 'A':
                out.headers['User-Agent'] = value()
                break
            case 'cookie':
            case 'b':
                out.headers['Cookie'] = value()
                break
            case 'get':
            case 'G':
                out.method = 'GET'
                break
            case 'compressed':
                break
            case 'location':
            case 'L':
            case 'insecure':
            case 'k':
            case 'silent':
            case 's':
            case 'verbose':
            case 'v':
            case 'include':
            case 'i':
            case 'head':
            case 'I':
                break
            default:
                break
        }
    }

    out.body = bodyParts.join('&')
    if (!out.method) out.method = out.body ? 'POST' : 'GET'

    if (out.method === 'GET' && out.body) {
        out.body = ''
        out.bodyType = 'none'
    }

    const contentTypeKey = Object.keys(out.headers).find((k) => k.toLowerCase() === 'content-type')
    if (contentTypeKey) {
        const ct = out.headers[contentTypeKey]
        if (/json/i.test(ct)) out.bodyType = 'json'
        else if (/x-www-form-urlencoded/i.test(ct)) out.bodyType = 'form'
    } else if (out.bodyType === 'raw') {
        const trimmed = out.body.trim()
        if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && (() => {
            try {
                JSON.parse(trimmed)
                return true
            } catch (e) {
                return false
            }
        })()) {
            out.bodyType = 'json'
        } else {
            out.bodyType = 'form'
        }
    }

    try {
        const u = new URL(out.url)
        u.searchParams.forEach((v, k) => {
            out.query[k] = v
        })
        out.url = u.origin + u.pathname
    } catch (e) {
        /* relative or schemeless url — keep as is */
    }

    return out
}

function applyParsedCurl(parsed) {
    setCustomMethod(parsed.method)
    document.getElementById('customUrl').value = parsed.url || ''
    document.getElementById('customBodyType').value = parsed.bodyType || 'none'
    document.getElementById('customBody').value = parsed.body || ''
    renderKvEditor(document.getElementById('customHeaders'), Object.entries(parsed.headers || {}))
    renderKvEditor(document.getElementById('customQuery'), Object.entries(parsed.query || {}))
    saveCustomDraft()
}

function openCurlImport() {
    document.getElementById('curlImportInput').value = ''
    document.getElementById('curlImportModal').classList.remove('hidden')
}

function doCurlImport() {
    const raw = document.getElementById('curlImportInput').value.trim()
    if (!raw) return
    try {
        applyParsedCurl(parseCurl(raw))
        document.getElementById('curlImportModal').classList.add('hidden')
    } catch (e) {
        toast('Could not parse cURL: ' + e.message, 'error')
    }
}

async function copyToClipboard(text, btn) {
    try {
        await navigator.clipboard.writeText(text)
    } catch (e) {
        const ta = document.createElement('textarea')
        ta.value = text
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
    }
    if (btn) {
        const original = btn.textContent
        btn.textContent = 'Copied'
        btn.classList.add('copied')
        setTimeout(() => {
            btn.textContent = original
            btn.classList.remove('copied')
        }, 1200)
    }
}

document.getElementById('copyScriptBtn').onclick = () => {
    copyToClipboard(document.getElementById('customScript').value, document.getElementById('copyScriptBtn'))
}

document.getElementById('preScriptInsert').onchange = handleInsertChange
document.getElementById('savePrePresetBtn').onclick = saveScriptPreset

document.getElementById('savedRequestSelect').onchange = (e) => {
    const found = savedRequests.find((r) => r.uuid === e.target.value)
    if (found) applyCustomRequest(found)
}
document.getElementById('saveRequestBtn').onclick = saveCustomRequest
document.getElementById('deleteRequestBtn').onclick = deleteCustomRequest

function formatCustomJson() {
    const ta = document.getElementById('customBody')
    if (!ta) return
    const raw = ta.value.trim()
    if (!raw) {
        toast('Body is empty', 'info')
        return
    }
    try {
        const parsed = JSON.parse(raw)
        ta.value = JSON.stringify(parsed, null, 2)
        const bt = document.getElementById('customBodyType')
        if (bt && bt.value === 'none') bt.value = 'json'
        saveCustomDraft()
        toast('JSON formatted', 'success')
    } catch (e) {
        toast('Invalid JSON: ' + e.message, 'error')
    }
}

function exportCustomCurl() {
    const method = (document.getElementById('customMethod')?.value || 'GET').toUpperCase()
    const rawUrl = (document.getElementById('customUrl')?.value || '').trim()
    if (!rawUrl) {
        toast('Enter a URL first', 'error')
        return
    }
    const headers = collectKv(document.getElementById('customHeaders'))
    const query = collectKv(document.getElementById('customQuery'))
    const bodyType = document.getElementById('customBodyType')?.value || 'none'
    const body = document.getElementById('customBody')?.value || ''

    let finalUrl = rawUrl
    const qs = new URLSearchParams(query).toString()
    if (qs) finalUrl += (finalUrl.includes('?') ? '&' : '?') + qs

    const sq = (s) => String(s).replace(/'/g, "'\\''")
    let cmd = `curl -X ${method} '${sq(finalUrl)}'`
    Object.entries(headers).forEach(([k, v]) => {
        cmd += ` \\\n  -H '${sq(`${k}: ${v}`)}'`
    })
    if (bodyType !== 'none' && body.trim() && method !== 'GET') {
        cmd += ` \\\n  -d '${sq(body)}'`
    }

    document.getElementById('curlOutput').textContent = cmd
    document.getElementById('curlModal').classList.remove('hidden')
}

document.getElementById('formatCustomJsonBtn')?.addEventListener('click', formatCustomJson)
document.getElementById('exportCustomCurlBtn')?.addEventListener('click', exportCustomCurl)

document.getElementById('importCurlBtn').onclick = openCurlImport
document.getElementById('confirmCurlImportBtn').onclick = doCurlImport
document.getElementById('cancelCurlImportBtn').onclick = () =>
    document.getElementById('curlImportModal').classList.add('hidden')
document.getElementById('closeCurlImportBtn').onclick = () =>
    document.getElementById('curlImportModal').classList.add('hidden')

document.getElementById('customSendBtn').onclick = sendCustomRequest
document.getElementById('customClearBtn').onclick = () => {
    document.getElementById('customUrl').value = ''
    document.getElementById('customBody').value = ''
    document.getElementById('customScript').value = ''
    document.getElementById('customScriptError').classList.add('hidden')
    currentRequestId = null
    currentRequestName = ''
    renderSavedRequests()
    renderKvEditor(document.getElementById('customHeaders'), [['Content-Type', 'application/json']])
    renderKvEditor(document.getElementById('customQuery'), [])
    document.getElementById('responseArea').innerHTML =
        '<div class="response-placeholder">Send a request to see the response</div>'
    saveCustomDraft()
}
