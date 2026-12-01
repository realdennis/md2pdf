#!/usr/bin/env node
/**
 * Zero-dependency E2E smoke test for the built CRA bundle in ./build.
 * Verifies relative asset paths, local HTTP serving, and headless Chrome DOM rendering.
 */

'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT_DIR, 'build');
const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function findChromeBinary() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `No headless Chrome binary found. Checked: ${CHROME_CANDIDATES.join(', ')}`
  );
}

function readAttr(tag, attrName) {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']+)["']`, 'i');
  const match = tag.match(regex);
  return match ? match[1] : null;
}

function extractRelativeAssets(indexHtml) {
  const assets = [];

  for (const match of indexHtml.matchAll(/<script\b([^>]*)>/gi)) {
    const src = readAttr(match[1], 'src');
    if (src) {
      assets.push({ kind: 'script', ref: src });
    }
  }

  for (const match of indexHtml.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = match[1];
    const rel = (readAttr(attrs, 'rel') || '').toLowerCase();
    const href = readAttr(attrs, 'href');
    if (rel === 'stylesheet' && href) {
      assets.push({ kind: 'stylesheet', ref: href });
    }
  }

  return assets;
}

function verifyStaticBuildAssets() {
  const indexPath = path.join(BUILD_DIR, 'index.html');
  assert(fs.existsSync(indexPath), `Missing built index.html at ${indexPath}`);

  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  const assets = extractRelativeAssets(indexHtml);
  assert(assets.length > 0, 'No <script src> or stylesheet <link href> assets found in build/index.html');

  for (const asset of assets) {
    assert(
      asset.ref.startsWith('./'),
      `Expected relative "./" path for ${asset.kind} asset, got "${asset.ref}"`
    );
    const cleanRel = asset.ref.slice(2).split('?')[0];
    const filePath = path.resolve(BUILD_DIR, cleanRel);
    assert(
      filePath.startsWith(BUILD_DIR + path.sep),
      `Asset resolved outside build dir: ${filePath}`
    );
    assert(fs.existsSync(filePath), `Missing built ${asset.kind} file: ${filePath}`);
    assert(fs.statSync(filePath).size > 0, `Empty built ${asset.kind} file: ${filePath}`);
  }

  return assets.map((asset) => '/' + asset.ref.slice(2));
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    const relPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const filePath = path.resolve(BUILD_DIR, relPath);

    if (!filePath.startsWith(BUILD_DIR + path.sep) && filePath !== path.join(BUILD_DIR, 'index.html')) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.setTimeout(10000, () => req.destroy(new Error(`HTTP timeout for ${url}`)));
    req.on('error', reject);
  });
}

function runHeadlessChromeDom(chromeBin, url, userDataDir) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--user-data-dir=${userDataDir}`,
      '--virtual-time-budget=8000',
      '--dump-dom',
      url,
    ];
    execFile(
      chromeBin,
      args,
      { encoding: 'utf8', timeout: 20000, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(
            new Error(
              `Headless Chrome failed (${err.message}). stderr: ${(stderr || '').slice(0, 500)}`
            )
          );
          return;
        }
        resolve(stdout);
      }
    );
  });
}

async function main() {
  const assetUrls = verifyStaticBuildAssets();
  const chromeBin = findChromeBinary();
  const { server, baseUrl } = await startStaticServer();
  const tempProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-smoke-'));

  try {
    for (const relUrl of ['/', ...assetUrls]) {
      const res = await httpGet(`${baseUrl}${relUrl}`);
      assert(res.status === 200, `Expected HTTP 200 for ${relUrl}, got ${res.status}`);
      assert(res.body.length > 0, `Expected non-empty body for ${relUrl}`);
    }

    const dom = await runHeadlessChromeDom(chromeBin, `${baseUrl}/`, tempProfileDir);

    assert(!dom.includes('<div id="root"></div>'), 'Root container stayed empty after JS execution');
    assert(dom.includes('id="root"'), 'Rendered DOM missing #root container');
    assert(dom.includes('CodeMirror'), 'Rendered DOM missing CodeMirror editor markup');
    assert(dom.includes('markdown-body'), 'Rendered DOM missing lazy-loaded markdown-body preview');
    assert(
      dom.includes('Markdown2PDF') && dom.includes('Try Offline Web App!'),
      'Rendered DOM missing expected initial Markdown preview content'
    );
    assert(
      !dom.includes('Error occurs') && !dom.includes('Reload This Page'),
      'ErrorBoundary fallback rendered in smoke DOM'
    );

    console.log(
      `Smoke test passed (${assetUrls.length} static assets verified, Chrome DOM rendered cleanly).`
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`SMOKE TEST FAILED: ${err.message}`);
  process.exit(1);
});
