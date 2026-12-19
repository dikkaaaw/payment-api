let prdList = [];
let currentId = null;
let currentRow = null;
let docsSource = null;
let docsPreviewText = null;
let docsDirty = false;
let loading = false;
let genAbort = null;
let droppedPdfFile = null;
let listScope = localStorage.getItem('apiClient_integrasiScope') || 'project';

const CURRENCIES = ['THB', 'INR', 'VND', 'PKR', 'NPR', 'PHP', 'IDR', 'MYR', 'USD', 'BDT', 'BRL', 'JPY', 'KRW', 'EGP', 'COP'];
const FEATURES = ['Deposit', 'Payout', 'Balance', 'Callback'];

function methodClass(m) {
    m = (m || 'POST').toUpperCase();
    return { GET: 'm-get', POST: 'm-post', PUT: 'm-put', PATCH: 'm-patch', DELETE: 'm-delete' }[m] || 'm-post';
}

const $ = (id) => document.getElementById(id);

function toast(msg, type = 'info', duration = 3500) {
    const t = $('iToast');
    t.textContent = msg;
    t.className = 'i-toast show ' + type;
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.className = 'i-toast', duration);
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(path, opts = {}) {
    const res = await fetch(path, {
        headers: { 'Content-Type': 'application/json' },
        ...opts,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}

/* ---------- chips ---------- */
function buildChips(containerId, values, { single = false } = {}) {
    const el = $(containerId);
    el.dataset.single = single ? '1' : '0';
    el.innerHTML = values
        .map((v) => `<label class="chip" data-v="${v}"><input type="checkbox" value="${v}" />${v}</label>`)
        .join('');
    el.addEventListener('change', (e) => {
        const input = e.target;
        const label = input.closest('.chip');
        if (!label) return;
        if (single && input.checked) {
            el.querySelectorAll('input').forEach((other) => {
                if (other !== input) {
                    other.checked = false;
                    other.closest('.chip')?.classList.remove('on');
                }
            });
        }
        label.classList.toggle('on', input.checked);
    });
}

function chipValues(containerId) {
    return [...$(containerId).querySelectorAll('input:checked')].map((i) => i.value);
}

function setChips(containerId, values) {
    const el = $(containerId);
    const list = el.dataset.single === '1' ? (values || []).slice(0, 1) : values || [];
    el.querySelectorAll('input').forEach((i) => {
        i.checked = list.includes(i.value);
        i.closest('.chip').classList.toggle('on', i.checked);
    });
}

/* ---------- doc tabs ---------- */
document.querySelectorAll('.doc-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.doc-tab').forEach((t) => {
            t.classList.remove('active');
            t.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.doc-pane').forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');
        $(tab.dataset.pane).classList.add('active');
    });
});

function addUrlRow(value = '') {
    const row = document.createElement('div');
    row.className = 'url-row';
    row.innerHTML = `<input type="text" class="url-input" placeholder="https://docs.provider.com/api" value="${esc(value)}" />
        <button class="btn btn-ghost url-del" type="button">✕</button>`;
    row.querySelector('.url-del').addEventListener('click', () => row.remove());
    $('urlList').appendChild(row);
}
$('addUrlBtn').addEventListener('click', () => addUrlRow());
addUrlRow();

function getActivePdfFile() {
    return droppedPdfFile || $('fPdf').files[0] || null;
}

function syncPdfDropzoneUi() {
    const file = getActivePdfFile();
    const promptEl = $('pdfDropPrompt');
    const infoEl = $('pdfFileInfo');
    if (!promptEl || !infoEl) return;
    if (!file) {
        promptEl.classList.remove('hidden');
        infoEl.classList.add('hidden');
        $('pdfFileName').textContent = '';
        $('pdfFileSize').textContent = '';
        return;
    }
    promptEl.classList.add('hidden');
    infoEl.classList.remove('hidden');
    $('pdfFileName').textContent = file.name;
    const kb = file.size / 1024;
    $('pdfFileSize').textContent = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(1)} KB`;
}

function setupPdfDropzone() {
    const dz = $('pdfDropzone');
    const input = $('fPdf');
    const clearBtn = $('pdfClearBtn');
    if (!dz || !input) return;

    dz.addEventListener('click', (e) => {
        if (e.target === clearBtn || clearBtn?.contains(e.target) || e.target === input) return;
        input.click();
    });
    dz.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            input.click();
        }
    });
    input.addEventListener('change', () => {
        droppedPdfFile = input.files[0] || null;
        syncPdfDropzoneUi();
        markDocsDirty();
    });
    clearBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        droppedPdfFile = null;
        input.value = '';
        syncPdfDropzoneUi();
        markDocsDirty();
    });
    ['dragenter', 'dragover'].forEach((ev) => {
        dz.addEventListener(ev, (e) => {
            e.preventDefault();
            dz.classList.add('drag-over');
        });
    });
    ['dragleave', 'drop'].forEach((ev) => {
        dz.addEventListener(ev, (e) => {
            e.preventDefault();
            dz.classList.remove('drag-over');
        });
    });
    dz.addEventListener('drop', (e) => {
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
            toast('Hanya file .pdf yang didukung', 'error');
            return;
        }
        droppedPdfFile = file;
        syncPdfDropzoneUi();
        markDocsDirty();
    });
}
setupPdfDropzone();

function currentSource() {
    const pane = document.querySelector('.doc-pane.active').id;
    if (pane === 'panePdf') {
        const file = getActivePdfFile();
        if (!file) return null;
        return { type: 'pdf', name: file.name, dataUrl: null, _file: file };
    }
    if (pane === 'paneUrl') {
        const urls = [...document.querySelectorAll('.url-input')].map((i) => i.value.trim()).filter(Boolean);
        if (!urls.length) return null;
        return { type: 'urls', urls };
    }
    const text = $('fDocsText').value.trim();
    if (!text) return null;
    return { type: 'text', text };
}

/* ---------- ingest ---------- */
function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('Gagal baca file'));
        r.readAsDataURL(file);
    });
}

async function readDocs() {
    const src = currentSource();
    const errBox = $('docsError');
    errBox.style.display = 'none';
    if (!src) {
        errBox.textContent = 'Isi dulu salah satu: PDF, link, atau text.';
        errBox.style.display = 'block';
        return false;
    }
    if (src.type === 'pdf') src.pdf = await readFileAsDataURL(src._file);

    const payload =
        src.type === 'pdf' ? { type: 'pdf', pdf: src.pdf, name: src.name } : src;
    $('readDocsBtn').disabled = true;
    $('readDocsBtn').innerHTML = '<span class="spinner"></span>Membaca...';
    try {
        const res = await api('/api/integrations/ingest', { method: 'POST', body: { source: payload } });
        // Store lightweight metadata (no duplicate base64 PDF upload on Generate)
        docsSource = src.type === 'pdf' ? { type: 'pdf', name: src.name } : payload;
        docsPreviewText = res.text;
        clearDocsDirty();
        $('docsPreview').style.display = 'block';
        $('docsPreview').textContent = res.text.slice(0, 6000) + (res.text.length > 6000 ? '\n…' : '');
        $('docsPreviewMeta').style.display = 'block';
        const from =
            Array.isArray(res.parts) && res.parts.length
                ? res.parts.map((p) => p.ref || p.kind).join(', ')
                : src.type === 'pdf'
                  ? src.name
                  : 'tempelan text';
        $('docsPreviewMeta').innerHTML = `Dibaca: <b>${res.text.length.toLocaleString()} karakter</b> (${esc(from)})`;
        toast('Docs provider siap', 'success');
        return true;
    } catch (e) {
        errBox.textContent = 'Gagal baca docs: ' + e.message;
        errBox.style.display = 'block';
        docsSource = null;
        docsPreviewText = null;
        return false;
    } finally {
        $('readDocsBtn').disabled = false;
        $('readDocsBtn').textContent = 'Baca Docs';
    }
}
$('readDocsBtn').addEventListener('click', readDocs);

/* ---------- dirty detection: docs & metadata ---------- */
function markDocsDirty() {
    if (!docsPreviewText || loading) return;
    docsDirty = true;
    $('docsDirtyWarn').style.display = 'block';
}
function clearDocsDirty() {
    docsDirty = false;
    $('docsDirtyWarn').style.display = 'none';
}
$('fDocsText').addEventListener('input', markDocsDirty);
$('fPdf').addEventListener('change', markDocsDirty);
$('urlList').addEventListener('input', markDocsDirty);

function metaIsDirty() {
    if (!currentRow) return false;
    const m = metaFromForm();
    const r = currentRow;
    return (
        m.provider_name !== (r.provider_name || '') ||
        m.base_url !== (r.base_url || '') ||
        m.environment !== (r.environment || '') ||
        m.notes !== (r.notes || '') ||
        $('fProject').value !== (r.project_id || '') ||
        JSON.stringify(m.currencies) !== JSON.stringify(r.currencies || []) ||
        JSON.stringify(m.features) !== JSON.stringify(r.features || [])
    );
}
function updateMetaBadge() {
    $('metaDirtyBadge').style.display = metaIsDirty() ? 'block' : 'none';
}
['fProject', 'fProvider', 'fBaseUrl', 'fEnv', 'fNotes'].forEach((id) => {
    $(id).addEventListener('input', updateMetaBadge);
    $(id).addEventListener('change', updateMetaBadge);
});
$('fCurrencies').addEventListener('change', updateMetaBadge);
$('fFeatures').addEventListener('change', updateMetaBadge);
$('fProject').addEventListener('change', () => {
    localStorage.setItem('apiClient_integrasiProject', $('fProject').value || '');
    loadList();
});
$('savedPrdSearch')?.addEventListener('input', () => renderList());

/* ---------- generate ---------- */
function metaFromForm() {
    return {
        provider_name: $('fProvider').value.trim(),
        base_url: $('fBaseUrl').value.trim(),
        currencies: chipValues('fCurrencies'),
        features: chipValues('fFeatures'),
        environment: $('fEnv').value,
        notes: $('fNotes').value.trim(),
    };
}

function fillForm(row) {
    $('fProject').value = row.project_id || '';
    $('fProvider').value = row.provider_name || '';
    $('fBaseUrl').value = row.base_url || '';
    $('fEnv').value = row.environment || 'Production';
    $('fNotes').value = row.notes || '';
    setChips('fCurrencies', row.currencies || []);
    setChips('fFeatures', row.features || []);

    docsSource = null;
    docsPreviewText = null;
    $('docsPreview').style.display = 'none';
    $('docsPreviewMeta').style.display = 'none';
    $('docsError').style.display = 'none';

    const src = row.docs_source;
    if (src && src.type === 'urls') {
        document.querySelector('[data-pane="paneUrl"]').click();
        $('urlList').innerHTML = '';
        src.urls.forEach((u) => addUrlRow(u));
    } else if (src && src.type === 'text') {
        document.querySelector('[data-pane="paneText"]').click();
        $('fDocsText').value = src.text || row.docs_text || '';
    } else if (src && src.type === 'pdf') {
        document.querySelector('[data-pane="panePdf"]').click();
        $('fDocsPreview') && ($('fDocsPreview').value = '');
    }
    if (row.docs_text) {
        docsPreviewText = row.docs_text;
        docsSource = null;
        $('docsPreview').style.display = 'block';
        $('docsPreview').textContent = row.docs_text.slice(0, 6000) + (row.docs_text.length > 6000 ? '\n…' : '');
        $('docsPreviewMeta').style.display = 'block';
        $('docsPreviewMeta').innerHTML = `Docs tersimpan: <b>${row.docs_text.length.toLocaleString()} karakter</b> (regenerate pakai ini, atau baca docs baru dulu)`;
    }
    clearDocsDirty();
    updateMetaBadge();
}

async function generate() {
    if (loading) return;
    const meta = metaFromForm();
    const errBox = $('genError');
    errBox.style.display = 'none';
    if (!meta.provider_name) {
        errBox.textContent = 'Nama provider wajib diisi.';
        errBox.style.display = 'block';
        return;
    }

    // 1-click Generate: auto-read docs if user skipped "Baca Docs" or edited docs
    if ((docsDirty || (!docsPreviewText && !currentId)) && currentSource()) {
        const ok = await readDocs();
        if (!ok) return;
    }

    const body = { project_id: $('fProject').value, meta };
    if (docsPreviewText && docsSource) {
        body.docs_text = docsPreviewText;
        body.docs_source = docsSource;
    }
    if (currentId) body.id = currentId;
    if (!body.docs_text && !currentId) {
        errBox.textContent = 'Isi docs provider dulu (PDF, link, atau text), atau buka PRD tersimpan.';
        errBox.style.display = 'block';
        return;
    }

    loading = true;
    genAbort = new AbortController();
    const btn = $('generateBtn');
    const hint = $('genHint');
    btn.disabled = true;
    $('cancelBtn').style.display = 'block';
    const t0 = Date.now();
    btn.innerHTML = '<span class="spinner"></span>Generate… 0s';
    $('leftPanel').classList.add('gen-lock');
    const timer = setInterval(() => {
        btn.innerHTML = `<span class="spinner"></span>Generate… ${Math.round((Date.now() - t0) / 1000)}s`;
    }, 1000);
    const prevHint = hint.textContent;
    hint.textContent = 'LLM lagi analisis docs provider + docs kita. Jangan close tab (biasanya 30–90 detik).';
    try {
        const res = await api('/api/integrations/generate', {
            method: 'POST',
            body,
            signal: genAbort.signal,
        });
        currentRow = res.row;
        currentId = res.row.id;
        localStorage.setItem('apiClient_integrasiLastId', currentId);
        renderPrd(currentRow);
        await loadList();
        highlightActive();
        updateMetaBadge();
        toast('PRD berhasil digenerate', 'success');
        document.querySelector('.right-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
        if (e.name === 'AbortError' || e.message === 'The user aborted a request.') {
            toast('Generate dibatalkan', 'info');
        } else {
            errBox.textContent = 'Generate gagal: ' + e.message;
            errBox.style.display = 'block';
        }
    } finally {
        clearInterval(timer);
        loading = false;
        genAbort = null;
        $('cancelBtn').style.display = 'none';
        $('leftPanel').classList.remove('gen-lock');
        btn.disabled = false;
        btn.textContent = 'Generate PRD';
        hint.textContent = prevHint;
    }
}
$('cancelBtn').addEventListener('click', () => {
    if (genAbort) genAbort.abort();
});
$('generateBtn').addEventListener('click', generate);

/* ---------- saved list ---------- */
function syncScopeButtons() {
    const isAll = listScope === 'all';
    $('scopeProjectBtn')?.classList.toggle('active', !isAll);
    $('scopeProjectBtn')?.setAttribute('aria-pressed', String(!isAll));
    $('scopeAllBtn')?.classList.toggle('active', isAll);
    $('scopeAllBtn')?.setAttribute('aria-pressed', String(isAll));
}

$('scopeProjectBtn')?.addEventListener('click', () => {
    listScope = 'project';
    localStorage.setItem('apiClient_integrasiScope', listScope);
    syncScopeButtons();
    loadList();
});

$('scopeAllBtn')?.addEventListener('click', () => {
    listScope = 'all';
    localStorage.setItem('apiClient_integrasiScope', listScope);
    syncScopeButtons();
    loadList();
});

async function loadList() {
    const projectId = listScope === 'all' ? '' : $('fProject').value;
    const q = projectId ? `?project_id=${encodeURIComponent(projectId)}` : '';
    try {
        prdList = (await api('/api/integrations' + q)) || [];
    } catch {
        prdList = [];
    }

    if (!prdList.length && projectId) {
        try {
            const all = (await api('/api/integrations')) || [];
            const others = all.filter((r) => r.project_id !== projectId);
            if (others.length) {
                const byProject = {};
                others.forEach((r) => {
                    byProject[r.project_id] = (byProject[r.project_id] || 0) + 1;
                });
                const where = Object.entries(byProject)
                    .map(([k, v]) => `${v} di <b>${esc(k)}</b>`)
                    .join(', ');
                renderList(`PRD ada di project lain (${where}). Klik "Semua" di atas untuk melihat semuanya.`);
                return;
            }
        } catch (e) { /* abaikan */ }
    }
    renderList();
}

function renderList(emptyMsg = 'Belum ada PRD untuk project ini.') {
    const el = $('savedList');
    const q = ($('savedPrdSearch')?.value || '').trim().toLowerCase();
    const visible = q
        ? prdList.filter(
              (r) =>
                  (r.provider_name || '').toLowerCase().includes(q) ||
                  (r.environment || '').toLowerCase().includes(q) ||
                  (r.base_url || '').toLowerCase().includes(q)
          )
        : prdList;

    if (!visible.length) {
        el.innerHTML = `<div class="hint-list">${q ? `Tidak ada PRD yang cocok dengan "${esc(q)}".` : emptyMsg}</div>`;
        return;
    }
    el.innerHTML = visible
        .map(
            (r) => `<div class="saved-item ${r.id === currentId ? 'active' : ''}" data-id="${esc(r.id)}">
                <button type="button" class="saved-item-btn" data-open="${esc(r.id)}">
                    <div class="nm">${esc(r.provider_name || '(tanpa nama)')}</div>
                    <div class="mt">${esc(r.project_name || r.project_id || '')} · ${esc(r.environment || '')} · ${new Date(r.updated_at || r.created_at).toLocaleString('id')}</div>
                </button>
                <button type="button" class="del" data-del="${esc(r.id)}" title="Hapus" aria-label="Hapus PRD ${esc(r.provider_name || '')}">&times;</button>
            </div>`
        )
        .join('');
}

function highlightActive() {
    document.querySelectorAll('.saved-item').forEach((el) => {
        el.classList.toggle('active', el.dataset.id === currentId);
    });
}

$('savedList').addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-del]');
    const delId = delBtn?.dataset?.del;
    if (delId) {
        e.stopPropagation();
        const ok = await uiConfirm({
            title: 'Hapus PRD ini?',
            message: `PRD **${esc(prdList.find((r) => r.id === delId)?.provider_name || delId)}** beserta docs dan PRD-nya akan dihapus permanen.`,
            confirmText: 'Hapus',
            danger: true,
        });
        if (!ok) return;
        try {
            await api('/api/integrations/' + delId, { method: 'DELETE' });
            if (currentId === delId) resetForm();
            await loadList();
            toast('PRD dihapus', 'success');
        } catch (er) {
            toast('Gagal hapus: ' + er.message, 'error');
        }
        return;
    }
    const item = e.target.closest('.saved-item');
    if (!item) return;
    if (metaIsDirty()) {
        const ok = await uiConfirm({
            title: 'Buang perubahan metadata?',
            message: 'Metadata PRD ini sudah diedit tapi belum di-regenerate. Membuka PRD lain akan membuang perubahannya.',
            confirmText: 'Buang & buka',
            danger: true,
        });
        if (!ok) return;
    }
    try {
        const row = await api('/api/integrations/' + item.dataset.id);
        currentId = row.id;
        currentRow = row;
        localStorage.setItem('apiClient_integrasiLastId', currentId);
        fillForm(row);
        renderPrd(row);
        highlightActive();
    } catch (er) {
        toast('Gagal buka PRD: ' + er.message, 'error');
    }
});

function resetForm() {
    currentId = null;
    currentRow = null;
    localStorage.removeItem('apiClient_integrasiLastId');
    docsSource = null;
    docsPreviewText = null;
    $('fProvider').value = '';
    $('fBaseUrl').value = '';
    $('fNotes').value = '';
    $('fEnv').value = 'Production';
    setChips('fCurrencies', []);
    setChips('fFeatures', []);
    $('fDocsText').value = '';
    droppedPdfFile = null;
    $('fPdf').value = '';
    syncPdfDropzoneUi();
    $('urlList').innerHTML = '';
    addUrlRow();
    $('docsPreview').style.display = 'none';
    $('docsPreviewMeta').style.display = 'none';
    $('docsError').style.display = 'none';
    $('genError').style.display = 'none';
    clearDocsDirty();
    updateMetaBadge();
    $('prdView').style.display = 'none';
    $('prdEmpty').style.display = '';
    highlightActive();
}
$('newPrdBtn').addEventListener('click', resetForm);

/* ---------- PRD render ---------- */
function parsePrd(row) {
    if (!row) return null;
    if (row.prd_json && typeof row.prd_json === 'object') return row.prd_json;
    try {
        return typeof row.prd_json === 'string' ? JSON.parse(row.prd_json) : row.prd_json;
    } catch {
        return null;
    }
}

function fieldTable(fields, kind) {
    if (!Array.isArray(fields) || !fields.length) return '';
    const meta = { request: 'Request fields', response: 'Response fields', callback: 'Callback fields' }[kind];
    if (!meta) return '';
    let table;
    if (kind === 'request') {
        table = `<table class="prd-tbl"><tr><th>Field</th><th>Tipe</th><th>Req provider</th><th>Mapping kita</th><th>Req kita</th><th>Contoh</th></tr>
        ${fields
            .map((f) => {
                const provReq = f.required ? 'Y' : '-';
                const localKnown = typeof f.required_local === 'boolean';
                const localReq = localKnown ? (f.required_local ? 'Y' : '-') : '-';
                const mismatch = localKnown && !!f.required !== !!f.required_local;
                return `<tr>
                <td class="mono">${esc(f.name)}</td>
                <td>${esc(f.type || '')}</td>
                <td class="${f.required ? 'req-yes' : 'req-no'}">${provReq}</td>
                <td class="map-to mono">${esc(f.map_to || '') || '-'}</td>
                <td class="${localKnown ? (f.required_local ? 'req-yes' : 'req-no') : 'req-no'} ${mismatch ? 'req-mismatch' : ''}" ${mismatch ? 'title="Required beda antara provider dan sisi kita"' : ''}>${localReq}${mismatch ? ' !=' : ''}</td>
                <td class="mono">${esc(f.example ?? '')}</td>
            </tr>`;
            })
            .join('')}
        </table>`;
    } else if (kind === 'response') {
        table = `<table class="prd-tbl"><tr><th>Field</th><th>Tipe</th><th>Contoh</th><th>Catatan</th></tr>
        ${fields
            .map(
                (f) => `<tr><td class="mono">${esc(f.name)}</td><td>${esc(f.type || '')}</td><td class="mono">${esc(f.example ?? '')}</td><td>${esc(f.note || '')}</td></tr>`
            )
            .join('')}
        </table>`;
    } else {
        table = `<table class="prd-tbl"><tr><th>Field</th><th>Tipe</th><th>Catatan</th></tr>
        ${fields.map((f) => `<tr><td class="mono">${esc(f.name)}</td><td>${esc(f.type || '')}</td><td>${esc(f.note || '')}</td></tr>`).join('')}
        </table>`;
    }
    if (fields.length > 12) table = `<div class="tbl-scroll">${table}</div>`;
    return `<details class="prd-collapse" ${kind === 'request' ? 'open' : ''}>
        <summary>${meta} <span class="cnt">${fields.length}</span></summary>
        ${table}
    </details>`;
}

function renderPrd(row) {
    const prd = parsePrd(row);
    const view = $('prdView');
    if (!prd) {
        view.innerHTML = '<div class="error-box" style="display:block">PRD JSON tidak valid / kosong.</div>';
        view.style.display = 'block';
        $('prdEmpty').style.display = 'none';
        return;
    }
    const meta = prd.meta || {};
    const auth = prd.auth || {};
    const limits = Array.isArray(prd.limits) ? prd.limits : [];
    const ourDocs = prd.our_docs || null;
    const eps = prd.endpoints || [];
    const notes = prd.notes || [];
    const reqFieldNames = new Set(eps.flatMap((e) => (e.request_fields || []).map((f) => f.name)));

    const ourDocsPill = ourDocs
        ? ourDocs.fetched
            ? `<span class="badge our-docs-ok" title="${esc(ourDocs.url || '')}">Docs internal: terhubung</span>`
            : `<span class="badge our-docs-warn" title="${esc(ourDocs.error || 'Gagal fetch docs internal')}">Docs internal tidak terambil</span>`
        : '';

    const limitsHtml = limits.length
        ? `<div class="limits-card">
            <div class="tbl-label" style="margin-top:0;margin-bottom:8px">Limits & Channels</div>
            <div class="tbl-scroll">
                <table class="prd-tbl">
                    <tr><th>Currency</th><th>Min</th><th>Max</th><th>Channels</th></tr>
                    ${limits
                        .map(
                            (l) => `<tr>
                                <td class="mono">${esc(l.currency || '-')}</td>
                                <td class="mono">${l.min != null ? esc(l.min) : '-'}</td>
                                <td class="mono">${l.max != null ? esc(l.max) : '-'}</td>
                                <td>${Array.isArray(l.channels) && l.channels.length ? l.channels.map((c) => `<span class="badge">${esc(c)}</span>`).join('') : '-'}</td>
                            </tr>`
                        )
                        .join('')}
                </table>
            </div>
          </div>`
        : '';

    const testPreviewHtml = (e) => {
        const t = e.test || {};
        const parts = [];
        const hasBody = t.body && typeof t.body === 'object' && Object.keys(t.body).length;
        const hasQuery = t.query && typeof t.query === 'object' && Object.keys(t.query).length;
        const hasScript = typeof t.pre_script === 'string' && t.pre_script.trim();
        if (!hasBody && !hasQuery && !hasScript) return '';

        if (hasBody) {
            const txt = JSON.stringify(t.body, null, 2);
            parts.push(`<div class="test-sub">
                <div class="test-sub-head"><span>Sample Body (${esc(t.content_type || e.content_type || 'json')})</span><button type="button" class="copy-btn prd-copy-val" data-copy="${esc(txt)}">Copy</button></div>
                <pre class="test-pre">${esc(txt)}</pre>
            </div>`);
        }
        if (hasQuery) {
            const txt = JSON.stringify(t.query, null, 2);
            parts.push(`<div class="test-sub">
                <div class="test-sub-head"><span>Sample Query</span><button type="button" class="copy-btn prd-copy-val" data-copy="${esc(txt)}">Copy</button></div>
                <pre class="test-pre">${esc(txt)}</pre>
            </div>`);
        }
        if (hasScript) {
            parts.push(`<div class="test-sub">
                <div class="test-sub-head"><span>Pre-request Script (JS)</span><button type="button" class="copy-btn prd-copy-val" data-copy="${esc(t.pre_script)}">Copy</button></div>
                <pre class="test-pre">${esc(t.pre_script)}</pre>
            </div>`);
        }
        return `<details class="prd-collapse">
            <summary>Preview Test Payload & Pre-Script</summary>
            <div class="test-preview-box">${parts.join('')}</div>
        </details>`;
    };

    const html = `
        <div class="prd-head">
            <div>
                <h2>${esc(meta.provider_name || row.provider_name || 'Provider')}</h2>
                <div style="font-size:0.8rem;color:var(--text-dim)">
                    ${esc(meta.base_url || row.base_url || '')}
                    ${row.updated_at ? ' · diperbarui ' + new Date(row.updated_at).toLocaleString('id') : ''}
                </div>
                <div style="margin-top:6px">
                    ${(meta.currencies || []).map((c) => `<span class="badge cur">${esc(c)}</span>`).join('')}
                    ${(meta.features || []).map((f) => `<span class="badge feat">${esc(f)}</span>`).join('')}
                    ${meta.environment ? `<span class="badge env">${esc(meta.environment)}</span>` : ''}
                    ${ourDocsPill}
                </div>
            </div>
            <div class="prd-actions">
                <button class="btn btn-secondary btn-sm" id="sqlBtn" type="button">Setup SQL</button>
                <button class="btn btn-ghost btn-sm" id="editJsonBtn" type="button">Edit JSON</button>
                <button class="btn btn-ghost btn-sm" id="copyMdBtn" type="button">Copy MD</button>
                <button class="btn btn-ghost btn-sm" id="dlMdBtn" type="button">Download .md</button>
                <button class="btn btn-ghost btn-sm" id="regenBtn" type="button">Regenerate</button>
                <button class="btn btn-ghost-danger btn-sm" id="delBtn" type="button">Hapus</button>
            </div>
        </div>
        ${meta.notes ? `<div class="ep-desc" style="margin-bottom:14px">Catatan: ${esc(meta.notes)}</div>` : ''}

        <div class="auth-card">
            <div class="auth-card-head">
                <div>
                    <b>Auth</b>: <span class="badge badge-auth">${esc(auth.type || 'none')}</span>
                    ${auth.where ? ` · <span class="auth-where">${esc(auth.where)}</span>` : ''}
                </div>
                ${auth.formula ? `<button type="button" class="copy-btn" id="copyFormulaBtn">Copy formula</button>` : ''}
            </div>
            ${auth.formula ? `<div class="formula">${esc(auth.formula)}</div>` : ''}
        </div>

        ${limitsHtml}

        <div class="tbl-label">Endpoints (${eps.length})</div>
        <select class="ep-select" id="epSelect">
            ${eps
                .map(
                    (e, i) =>
                        `<option value="${i}" ${i === 0 ? 'selected' : ''}>${esc((e.method || 'POST').toUpperCase())} ${esc(e.path || '')}${e.name ? ': ' + esc(e.name) : ''}</option>`
                )
                .join('')}
            <option value="all">Semua endpoint (${eps.length})</option>
        </select>
        ${eps
            .map(
                (e, i) => `<div class="ep-card" data-ep-idx="${i}" ${i !== 0 ? 'style="display:none"' : ''}>
                <div class="ep-head">
                    <span class="m ${methodClass(e.method)}">${esc((e.method || 'POST').toUpperCase())}</span>
                    <span class="p">${esc(e.path || '')}</span>
                    <span class="n">${esc(e.name || '')}</span>
                    <span class="grow"></span>
                    <button class="btn btn-ghost btn-curl" data-idx="${i}">Copy cURL</button>
                    <button class="btn btn-primary btn-test-ep" data-ep="${esc(e.key || i)}">Buka di Playground</button>
                </div>
                <div class="ep-body">
                    ${e.description ? `<div class="ep-desc">${esc(e.description)}</div>` : ''}
                    ${fieldTable(e.request_fields, 'request')}
                    ${fieldTable(e.response_fields, 'response')}
                    ${fieldTable(e.callback_fields, 'callback')}
                    ${testPreviewHtml(e)}
                </div>
            </div>`
            )
            .join('')}

        ${
            notes.length
                ? `<details class="prd-collapse"><summary>Catatan integrasi <span class="cnt">${notes.length}</span></summary><ul class="notes-list">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>`
                : ''
        }
    `;
    view.innerHTML = html;
    view.style.display = 'block';
    $('prdEmpty').style.display = 'none';

    $('copyMdBtn').addEventListener('click', copyMarkdown);
    $('dlMdBtn').addEventListener('click', downloadMarkdown);
    $('editJsonBtn').addEventListener('click', () => openJsonModal(prd, row));
    $('copyFormulaBtn')?.addEventListener('click', () => copyText(auth.formula || '', 'Formula tersalin'));
    $('sqlBtn').addEventListener('click', () => openSqlModal(prd, row));
    view.querySelectorAll('.prd-copy-val').forEach((btn) => {
        btn.addEventListener('click', () => copyText(btn.dataset.copy || '', 'Tersalin'));
    });
    const epSel = view.querySelector('#epSelect');
    if (epSel) {
        epSel.addEventListener('change', () => {
            const sel = epSel.value;
            view.querySelectorAll('.ep-card').forEach((c) => {
                c.style.display = sel === 'all' || c.dataset.epIdx === sel ? '' : 'none';
            });
        });
    }
    $('regenBtn').addEventListener('click', generate);
    $('delBtn').addEventListener('click', async () => {
        const ok = await uiConfirm({
            title: 'Hapus PRD ini?',
            message: `PRD **${esc(row.provider_name || '')}** beserta docs dan PRD-nya akan dihapus permanen.`,
            confirmText: 'Hapus',
            danger: true,
        });
        if (!ok) return;
        try {
            await api('/api/integrations/' + row.id, { method: 'DELETE' });
            resetForm();
            await loadList();
            toast('PRD dihapus', 'success');
        } catch (er) {
            toast('Gagal hapus: ' + er.message, 'error');
        }
    });
    view.querySelectorAll('.btn-test-ep').forEach((btn) => {
        btn.addEventListener('click', () => sendToPlayground(btn.dataset.ep, btn));
    });
    view.querySelectorAll('.btn-curl').forEach((btn) => {
        btn.addEventListener('click', () => {
            const ep = (prd.endpoints || [])[Number(btn.dataset.idx)];
            if (!ep) return;
            copyText(buildCurl(ep), 'cURL tersalin');
        });
    });
    void reqFieldNames;
}

/* ---------- cURL export ---------- */
function shq(s) {
    return String(s).replace(/'/g, `'\\''`);
}
function buildCurl(e) {
    const prd = parsePrd(currentRow) || {};
    const t = e.test || {};
    const base =
        (t.url && String(t.url)) ||
        `${(prd.meta && prd.meta.base_url) || currentRow?.base_url || ''}${e.path || ''}`;
    const method = (e.method || 'POST').toUpperCase();
    const ct = t.content_type || e.content_type || 'json';
    const q = t.query && Object.keys(t.query).length ? `?${new URLSearchParams(t.query).toString()}` : '';
    const headers = { ...(t.headers || {}) };
    if (ct === 'json') headers['Content-Type'] = 'application/json';
    if (ct === 'form') headers['Content-Type'] = 'application/x-www-form-urlencoded';

    let cmd = `curl -X ${method} '${shq(base + q)}'`;
    Object.entries(headers).forEach(([k, v]) => {
        cmd += ` \\\n  -H '${shq(`${k}: ${v}`)}'`;
    });
    const hasBody = t.body && typeof t.body === 'object' && Object.keys(t.body).length;
    if (hasBody && ct === 'json') cmd += ` \\\n  -d '${shq(JSON.stringify(t.body, null, 2))}'`;
    if (hasBody && ct === 'form') cmd += ` \\\n  --data '${shq(new URLSearchParams(t.body).toString())}'`;
    if (t.pre_script) cmd += `\n# Catatan: request ini butuh pre-script (sign) — jalankan lewat tombol Coba di Playground.`;
    return cmd;
}

async function copyText(text, okMsg) {
    try {
        await navigator.clipboard.writeText(text);
        toast(okMsg, 'success');
    } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        toast(okMsg, 'success');
    }
}

/* ---------- bridge ke playground ---------- */
async function sendToPlayground(endpointKey, btn) {
    if (!currentId) return;
    const old = btn.textContent;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Menyiapkan...';
    try {
        const res = await api(`/api/integrations/${currentId}/test-request`, {
            method: 'POST',
            body: { endpoint_key: endpointKey },
        });
        window.location.href = `/?project=custom&loadReq=${encodeURIComponent(res.request_uuid)}`;
    } catch (e) {
        toast('Gagal bikin request: ' + e.message, 'error');
        btn.disabled = false;
        btn.textContent = old;
    }
}

/* ---------- markdown export ---------- */
function prdToMarkdown() {
    const row = currentRow;
    const prd = parsePrd(row);
    if (!prd) return '';
    const meta = prd.meta || {};
    const auth = prd.auth || {};
    const lines = [];
    lines.push(`# PRD Integrasi — ${meta.provider_name || row.provider_name || 'Provider'}`);
    lines.push('');
    lines.push(`- Project: ${row.project_name || row.project_id || '-'}`);
    lines.push(`- Base URL: ${meta.base_url || row.base_url || '-'}`);
    lines.push(`- Currency: ${(meta.currencies || []).join(', ') || '-'}`);
    lines.push(`- Fitur: ${(meta.features || []).join(', ') || '-'}`);
    lines.push(`- Environment: ${meta.environment || '-'}`);
    if (meta.notes) lines.push(`- Catatan: ${meta.notes}`);
    lines.push(`- Dibuat: ${new Date(row.created_at).toLocaleString('id')}`);
    lines.push('');
    lines.push(`## Auth`);
    lines.push(`- Tipe: ${auth.type || 'none'}`);
    if (auth.where) lines.push(`- Penempatan: ${auth.where}`);
    if (auth.formula) {
        lines.push('- Formula:');
        lines.push('```');
        lines.push(auth.formula);
        lines.push('```');
    }
    lines.push('');
    lines.push('## Endpoints');
    (prd.endpoints || []).forEach((e) => {
        lines.push('');
        lines.push(`### ${(e.method || 'POST').toUpperCase()} ${e.path || ''} — ${e.name || ''}`);
        if (e.description) lines.push(e.description);
        if ((e.request_fields || []).length) {
            lines.push('');
            lines.push('| Field | Tipe | Req provider | → Sisi kita | Req kita | Contoh |');
            lines.push('| --- | --- | --- | --- | --- | --- |');
            e.request_fields.forEach((f) => {
                const localKnown = typeof f.required_local === 'boolean';
                const localReq = localKnown ? (f.required_local ? 'Y' : '-') : '—';
                const mismatch = localKnown && !!f.required !== !!f.required_local;
                lines.push(`| ${f.name} | ${f.type || ''} | ${f.required ? 'Y' : '-'} | ${f.map_to || ''} | ${localReq}${mismatch ? ' ≠' : ''} | ${f.example ?? ''} |`);
            });
        }
        if ((e.response_fields || []).length) {
            lines.push('');
            lines.push('| Response field | Tipe | Contoh | Catatan |');
            lines.push('| --- | --- | --- | --- |');
            e.response_fields.forEach((f) => lines.push(`| ${f.name} | ${f.type || ''} | ${f.example ?? ''} | ${f.note || ''} |`));
        }
        if ((e.callback_fields || []).length) {
            lines.push('');
            lines.push('| Callback field | Tipe | Catatan |');
            lines.push('| --- | --- | --- |');
            e.callback_fields.forEach((f) => lines.push(`| ${f.name} | ${f.type || ''} | ${f.note || ''} |`));
        }
    });
    if ((prd.notes || []).length) {
        lines.push('');
        lines.push('## Catatan integrasi');
        prd.notes.forEach((n) => lines.push(`- ${n}`));
    }
    return lines.join('\n');
}

async function copyMarkdown() {
    const md = prdToMarkdown();
    if (!md) return toast('Tidak ada PRD untuk diexport', 'error');
    try {
        await navigator.clipboard.writeText(md);
        toast('Markdown PRD tersalin. Tinggal tempel ke opencode.', 'success', 4000);
    } catch {
        const ta = document.createElement('textarea');
        ta.value = md;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        toast('Markdown PRD tersalin', 'success');
    }
}

function downloadMarkdown() {
    const md = prdToMarkdown();
    if (!md) return toast('Tidak ada PRD untuk didownload', 'error');
    const name = (currentRow?.provider_name || 'provider').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `prd-${name}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`Downloaded prd-${name}.md`, 'success');
}

/* ---------- setup SQL (template, tanpa koneksi DB) ---------- */
function buildSetupSql(prd) {
    const meta = prd.meta || {};
    const prov = String(meta.provider_name || 'Provider').trim();
    const slug = prov.toLowerCase().replace(/[^a-z0-9]/g, '') || 'provider';
    const currencies = (meta.currencies || []).map((c) => String(c).toUpperCase());
    const curList = currencies.length ? currencies : ['USD'];
    const limits = Array.isArray(prd.limits) ? prd.limits : [];
    const L = [];
    L.push('-- =================================================================');
    L.push(`-- SETUP PROVIDER: ${prov}`);
    L.push('-- Digenerate dari PRD Integrasi (api-client) — hanya data public dari docs provider.');
    L.push('-- INSTRUKSI:');
    L.push("--   1) Isi semua nilai berupa tanda tanya ('?') dengan credential kamu.");
    L.push('--   2) Jalankan SEMUA langkah dalam SATU sesi MySQL (SET @bank_id harus sekuens).');
    L.push('--   3) Hapus langkah sub_bank untuk currency yang bukan is_sub_bank.');
    L.push('--   4) Cek dulu SELECT sebelum INSERT di tiap langkah (seperti template standar).');
    L.push('-- =================================================================');

    curList.forEach((c) => {
        const fn = `${slug}_${c.toLowerCase()}`;
        const lim = limits.find((l) => String(l.currency || '').toUpperCase() === c);
        const min = lim && lim.min != null ? lim.min : '?';
        const max = lim && lim.max != null ? lim.max : '?';
        const chans =
            lim && Array.isArray(lim.channels) && lim.channels.length
                ? lim.channels.map((x) => `'${String(x).replace(/'/g, "''")}'`).join(', ')
                : null;

        L.push('');
        L.push(`-- =============================================================`);
        L.push(`-- CURRENCY ${c}   fungsi: ${fn}`);
        L.push(`-- =============================================================`);
        if (!lim || lim.min == null) {
            L.push(`-- CATATAN: PRD tidak punya limit transaksi untuk ${c} — isi transaction_min/max dari docs provider (atau Regenerate PRD).`);
        }
        L.push('');
        L.push(`-- LANGKAH 1 (${c}): Provider di tabel master_banks`);
        L.push('SELECT id, bank_code, bank_name FROM master_banks;');
        L.push(`-- bank_code = urutan numerik terakhir + 1 (kolom campur, jadi pakai CAST)`);
        L.push(`INSERT INTO master_banks (bank_code, bank_name, deposit_function, withdraw_function, balance_function, is_maintance, created_at)`);
        L.push(`VALUES ((SELECT COALESCE(MAX(CAST(bank_code AS UNSIGNED)), 0) + 1 FROM master_banks), '${prov} ${c}', '${fn}', '${fn}', '${fn}', 0, NOW());`);
        L.push(`SET @bank_id = LAST_INSERT_ID();   -- id provider ${prov} ${c}`);
        L.push('');
        L.push(`-- LANGKAH 2 (${c}): Akun bank / credential di tabel master_bank_accounts`);
        L.push('SELECT id, currency_name, currency_code FROM master_currencies;');
        L.push('SELECT id, email, user_id FROM master_merchants ORDER BY id ASC;');
        L.push(`INSERT INTO master_bank_accounts (merchant_id, bank_id, currency_id, account_number, account_name, account_qr, account_sub, type, is_account_active, created_at)`);
        L.push(`VALUES (1, @bank_id, (SELECT id FROM master_currencies WHERE currency_code = '${c}' LIMIT 1), '?', '${prov} ${c} Account', '?', '?', 'deposit', 1, NOW());`);
        L.push(`-- '?' = account_number (MID/merchant code), account_qr (API key), account_sub (secret key)`);
        L.push(`-- merchant_id 1 = akun BO admin default`);
        L.push('');
        L.push(`-- LANGKAH 3 (${c}): Sub bank di tabel master_sub_banks (HAPUS kalau ${c} bukan is_sub_bank)`);
        L.push(`SELECT msb.code, msb.name, msb.transaction_min, msb.transaction_max FROM master_sub_banks msb WHERE msb.currency_id = (SELECT id FROM master_currencies WHERE currency_code = '${c}' LIMIT 1) AND msb.master_bank_id = 0 AND msb.deleted_at IS NULL;`);
        L.push(`INSERT INTO master_sub_banks (master_bank_id, code, name, transaction_min, transaction_max, bank_type, currency_id, created_at)`);
        L.push(`SELECT @bank_id, r.code, r.name, ${min}, ${max}, 1, r.currency_id, NOW()`);
        L.push(`FROM master_sub_banks r`);
        L.push(`WHERE r.currency_id = (SELECT id FROM master_currencies WHERE currency_code = '${c}' LIMIT 1)`);
        L.push(`  AND r.master_bank_id = 0 AND r.deleted_at IS NULL${chans ? `\n  AND r.code IN (${chans})` : ''};`);
        if (!chans) {
            L.push(`-- Query di atas menyalin SEMUA channel referensi ${c} — hapus channel yang gak didukung provider (filter: AND r.code IN (...)).`);
        }
        if (min === '?') {
            L.push(`-- transaction_min/max masih '?' — isi angka dari docs provider.`);
        }
    });
    return L.join('\n');
}

function openSqlModal(prd, row) {
    const sql = buildSetupSql(prd);
    $('sqlTitle').textContent = (prd.meta && prd.meta.provider_name) || row.provider_name || 'Provider';
    $('sqlText').value = sql;
    $('sqlModal').style.display = 'flex';
}
function closeSqlModal() {
    $('sqlModal').style.display = 'none';
}
$('sqlClose').addEventListener('click', closeSqlModal);
$('sqlClose2').addEventListener('click', closeSqlModal);
$('sqlModal').addEventListener('click', (e) => {
    if (e.target === $('sqlModal')) closeSqlModal();
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('sqlModal').style.display === 'flex') closeSqlModal();
    if (e.key === 'Escape' && $('jsonModal')?.style.display === 'flex') closeJsonModal();
});

/* ---------- edit PRD JSON modal ---------- */
function openJsonModal(prd, row) {
    $('jsonTitle').textContent = (prd.meta && prd.meta.provider_name) || row.provider_name || 'Provider';
    $('jsonText').value = JSON.stringify(prd, null, 2);
    $('jsonError').style.display = 'none';
    $('jsonModal').style.display = 'flex';
}
function closeJsonModal() {
    $('jsonModal').style.display = 'none';
}
$('jsonClose')?.addEventListener('click', closeJsonModal);
$('jsonClose2')?.addEventListener('click', closeJsonModal);
$('jsonModal')?.addEventListener('click', (e) => {
    if (e.target === $('jsonModal')) closeJsonModal();
});
$('jsonFormat')?.addEventListener('click', () => {
    const err = $('jsonError');
    err.style.display = 'none';
    try {
        const parsed = JSON.parse($('jsonText').value);
        $('jsonText').value = JSON.stringify(parsed, null, 2);
        toast('JSON dirapikan', 'success');
    } catch (e) {
        err.textContent = 'JSON tidak valid: ' + e.message;
        err.style.display = 'block';
    }
});
$('jsonSave')?.addEventListener('click', async () => {
    if (!currentId) return;
    const err = $('jsonError');
    err.style.display = 'none';
    let parsed;
    try {
        parsed = JSON.parse($('jsonText').value);
    } catch (e) {
        err.textContent = 'JSON tidak valid: ' + e.message;
        err.style.display = 'block';
        return;
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.endpoints)) {
        err.textContent = 'Struktur PRD tidak valid (endpoints harus berupa array).';
        err.style.display = 'block';
        return;
    }
    const saveBtn = $('jsonSave');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
        const res = await api('/api/integrations/' + encodeURIComponent(currentId), {
            method: 'PUT',
            body: { prd_json: parsed },
        });
        currentRow = res.row;
        fillForm(currentRow);
        renderPrd(currentRow);
        await loadList();
        highlightActive();
        closeJsonModal();
        toast('Perubahan PRD tersimpan', 'success');
    } catch (e) {
        err.textContent = 'Gagal simpan: ' + e.message;
        err.style.display = 'block';
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Perubahan';
    }
});
$('sqlCopy').addEventListener('click', () => copyText($('sqlText').value, 'Setup SQL tersalin'));
$('sqlDl').addEventListener('click', () => {
    const blob = new Blob([$('sqlText').value], { type: 'text/sql' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `setup-${($('sqlTitle').textContent || 'provider').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.sql`;
    a.click();
    URL.revokeObjectURL(a.href);
});

/* ---------- init ---------- */
async function init() {
    buildChips('fCurrencies', CURRENCIES, { single: true });
    buildChips('fFeatures', FEATURES);
    syncScopeButtons();
    try {
        const res = await api('/api/projects');
        const projects = (res.rows || res || []).filter((p) => p.id !== 'custom');
        $('fProject').innerHTML = projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('');
        if (!projects.length) {
            $('fProject').innerHTML = '<option value="">(tidak ada project)</option>';
        } else {
            const savedProj = localStorage.getItem('apiClient_integrasiProject');
            if (savedProj && projects.some((p) => p.id === savedProj)) {
                $('fProject').value = savedProj;
            }
        }
    } catch {
        $('fProject').innerHTML = '<option value="">(gagal load project)</option>';
    }
    await loadList();

    // Restore last opened PRD if still in current project list
    const lastId = localStorage.getItem('apiClient_integrasiLastId');
    if (lastId && prdList.some((r) => r.id === lastId)) {
        try {
            const row = await api('/api/integrations/' + lastId);
            currentId = row.id;
            currentRow = row;
            fillForm(row);
            renderPrd(row);
            highlightActive();
        } catch {
            localStorage.removeItem('apiClient_integrasiLastId');
        }
    }
}
init();
