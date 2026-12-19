const { fetchUrl } = require('./fetch');
const { PDFParse } = require('pdf-parse');

const MAX_TEXT = 400000; // hard cap ~ chars kept per source

function stripHtml(html) {
    let t = String(html || '');
    t = t.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    // block-ish tags become newlines so tables/paragraphs don't glue together
    t = t.replace(/<\/?(p|div|br|li|tr|h[1-6]|section|article|pre|td|th)[^>]*>/gi, '\n');
    t = t.replace(/<[^>]+>/g, ' ');
    t = t
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
    t = t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
    return t.trim();
}

function isGoogleDocs(url) {
    return /^https?:\/\/(docs\.google\.com|drive\.google\.com)\//i.test(url);
}

function googleExportUrl(url) {
    const m = String(url).match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
    if (m) return `https://docs.google.com/document/d/${m[1]}/export?format=txt`;
    const f = String(url).match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (f) return `https://docs.google.com/document/d/${f[1]}/export?format=txt`;
    return null;
}

async function fetchText(url, timeout = 20000) {
    const google = isGoogleDocs(url) ? googleExportUrl(url) : null;
    const target = google || url;
    const res = await fetchUrl(target, { method: 'GET', timeout, followRedirect: true });
    if (res.status >= 400) throw new Error(`HTTP ${res.status} untuk ${url}`);
    let text = res.text;
    // Google export comes back as plain text; web docs as HTML.
    if (!google && /<html|<!doctype|<body/i.test(text.slice(0, 2000))) {
        text = stripHtml(text);
    }
    if (!text || text.trim().length < 40) {
        throw new Error(`Konten kosong/terlalu pendek dari ${url} (Google Docs privat? Coba paste text manual.)`);
    }
    return text.trim();
}

async function extractPdf(buffer) {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
        const result = await parser.getText();
        const text = (result && (result.text || result.pages?.map((p) => p.text).join('\n'))) || '';
        if (!text.trim()) throw new Error('PDF tidak mengandung teks (scanned image?)');
        return text.trim();
    } finally {
        await parser.destroy().catch(() => {});
    }
}

// source: { type: 'text'|'urls'|'pdf', text?, urls?, pdf? (base64) }
async function ingest(source) {
    const type = source && source.type;
    if (type === 'text') {
        const text = String(source.text || '').trim();
        if (!text) throw new Error('Text kosong');
        return { text: text.slice(0, MAX_TEXT), parts: [{ kind: 'text', chars: text.length }] };
    }

    if (type === 'urls') {
        const urls = Array.isArray(source.urls) ? source.urls.map((u) => String(u).trim()).filter(Boolean) : [];
        if (!urls.length) throw new Error('Tidak ada URL');
        const parts = [];
        const chunks = [];
        for (const url of urls) {
            const t = await fetchText(url);
            chunks.push(`===== DOC: ${url} =====\n${t}`);
            parts.push({ kind: 'url', ref: url, chars: t.length });
        }
        return { text: chunks.join('\n\n').slice(0, MAX_TEXT), parts };
    }

    if (type === 'pdf') {
        const b64 = String(source.pdf || '');
        const comma = b64.indexOf(',');
        const buf = Buffer.from(comma >= 0 ? b64.slice(comma + 1) : b64, 'base64');
        if (!buf.length) throw new Error('PDF kosong');
        const t = await extractPdf(buf);
        return { text: t.slice(0, MAX_TEXT), parts: [{ kind: 'pdf', chars: t.length }] };
    }

    throw new Error('Tipe docs tidak dikenal (harus text | urls | pdf)');
}

module.exports = { ingest, fetchText, stripHtml, isGoogleDocs, MAX_TEXT };
