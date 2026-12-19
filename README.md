# Payment API Client

Local developer workbench for testing encrypted payment gateway APIs, running free-form requests with pre-request signing scripts, capturing webhooks, and generating integration PRDs from provider documentation.

## Features

- **Payment API Client**: Project/branch switcher, merchant credential manager, currency-aware parameter builder, AES-256-CBC request encryption & response decryption, cURL export, and searchable request history.
- **Custom / Playground**: Free-form HTTP client with cURL import, saved requests, key/value headers & query editors, and browser-side JS pre-request scripts (`md5`, `sha1`, `sha256`, `hmacSha256`, `hmacSha512`, `aesEncrypt`, `aesDecrypt`).
- **Callback Inbox**: Built-in `/cb` webhook receiver with live auto-refresh.
- **Integrasi — PRD Generator**: Ingest provider docs (PDF, URLs, or pasted text) and generate structured integration PRDs, field mappings, setup SQL templates, and one-click Playground requests via an OpenAI-compatible LLM endpoint.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   ```
   Fill in your local MySQL credentials and (optional) LLM endpoint settings in `.env`.

3. **Initialize database**
   Import [src/schema.sql](src/schema.sql) into MySQL, then seed provider configs:
   ```bash
   cp src/config/provider.example.json src/config/my-provider.json
   node src/migrate.js
   ```
   > Provider config files (`src/config/*.json` except `custom.json` and `*.example.json`) are gitignored by default so internal endpoints, paths, and docs URLs stay local.

4. **Run the app**
   ```bash
   npm start
   ```
   Open `http://127.0.0.1:3001`.

## Security Notice

This tool is designed for **local development only** and binds to `127.0.0.1` by default (`SERVER_HOST`). Do **not** expose it directly to the public internet without adding authentication and restricting outbound proxy targets.
