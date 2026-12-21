#!/usr/bin/env node
'use strict';

// Exercise the actual stylesheet in Chrome's print media, where the browser
// can omit backgrounds. No new browser automation dependencies are needed.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const chrome = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean).find(candidate => fs.existsSync(candidate));

async function main() {
  assert(chrome, 'No headless Chrome binary found');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-print-'));
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--remote-debugging-pipe', `--user-data-dir=${profile}`,
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const exited = new Promise(resolve => child.once('close', resolve));
  const pending = new Map();
  let id = 0;
  let buffer = '';
  let launchError;
  child.on('error', error => { launchError = error; });
  child.stdio[3].on('error', error => { launchError = error; });
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const response = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const complete = pending.get(response.id);
      if (complete) complete(response);
    }
  });

  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      const timeout = setTimeout(() => {
        pending.delete(request);
        reject(launchError || new Error(`Chrome timed out: ${method}`));
      }, 10000);
      pending.set(request, response => {
        clearTimeout(timeout);
        pending.delete(request);
        if (response.error) reject(new Error(response.error.message));
        else resolve(response.result);
      });
      child.stdio[3].write(JSON.stringify({ id: request, method, params, sessionId }) + '\0');
    });
  }

  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const run = (method, params) => send(method, params, sessionId);
    const appCss = fs.readFileSync(path.join(__dirname, '../src/styles.css'), 'utf8');
    const markdownCss = fs.readFileSync(
      require.resolve('github-markdown-css/github-markdown.css'), 'utf8'
    );
    const html = '<style>' + appCss + '\n' + markdownCss +
      '</style><div class="preview markdown-body"><p>Before</p><hr><p>After</p></div>';
    const { frameTree } = await run('Page.getFrameTree');
    await run('Page.setDocumentContent', { frameId: frameTree.frame.id, html });

    async function style(media) {
      await run('Emulation.setEmulatedMedia', { media });
      const { result } = await run('Runtime.evaluate', {
        expression: `(() => {
          const hr = document.querySelector('hr');
          const style = getComputedStyle(hr);
          return {
            height: hr.getBoundingClientRect().height,
            background: style.backgroundColor,
            border: style.borderTopStyle,
            borderWidth: parseFloat(style.borderTopWidth),
            borderColor: style.borderTopColor,
          };
        })()`,
        returnByValue: true,
      });
      return result.value;
    }

    const screen = await style('screen');
    assert.strictEqual(screen.borderWidth, 0, 'Screen rule must keep the original background-only styling');
    const print = await style('print');
    assert.strictEqual(print.border, 'solid', 'Print rule must have a visible border, independent of background graphics');
    assert(print.borderWidth > 0, 'Print rule must not rely on a background fill');
    assert.strictEqual(print.borderColor, screen.background, 'Print rule should preserve the divider color');
    assert.strictEqual(print.height, screen.height, 'Print rule should preserve the divider thickness');
    console.log('Print media horizontal rule regression passed.');
  } finally {
    child.kill();
    await exited;
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
