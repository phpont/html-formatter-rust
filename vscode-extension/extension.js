// Plain JS extension entry. Registers a formatter for HTML that pipes the
// current document content to the `htmlfmt` binary over stdin and replaces the
// buffer with stdout.

const vscode = require('vscode');
const { spawn } = require('child_process');
const { performance } = require('perf_hooks');
const fs = require('fs');
const path = require('path');
const https = require('https');

function expandPath(p) {
  if (!p) return p;
  if (p.startsWith('~')) {
    const home = process.env.HOME || process.env.USERPROFILE;
    if (home) p = path.join(home, p.slice(1));
  }
  p = p.replace(/%([^%]+)%/g, (_, n) => process.env[n] || '');
  p = p.replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, n) => process.env[n] || '');
  return p;
}

let globalBinaryPath = undefined;

function discoverHtmlfmtBinary(context) {
  const cfg = vscode.workspace.getConfiguration('rustHtmlFormatter');
  const configured = expandPath(cfg.get('binaryPath'));
  if (configured) return configured;

  if (globalBinaryPath && fs.existsSync(globalBinaryPath)) return globalBinaryPath;
  const saved = context.globalState.get('rustHtmlFormatter.binaryPath');
  if (saved && fs.existsSync(saved)) return (globalBinaryPath = saved);

  const isWin = process.platform === 'win32';
  const exe = isWin ? 'htmlfmt.exe' : 'htmlfmt';

  const auto = vscode.workspace.getConfiguration('rustHtmlFormatter').get('autoDiscoverWorkspace');
  if (auto) {
    const candidates = [];
    const home = process.env.HOME || process.env.USERPROFILE;
    if (process.env.HTMLFMT_PATH) candidates.push(expandPath(process.env.HTMLFMT_PATH));
    if (home) {
      candidates.push(path.join(home, '.cargo', 'bin', exe));
      candidates.push(path.join(home, 'htmlfmt', exe));
    }
    const folders = vscode.workspace.workspaceFolders || [];
    for (const f of folders) {
      candidates.push(path.join(f.uri.fsPath, '.vscode', 'htmlfmt', exe));
      candidates.push(path.join(f.uri.fsPath, 'target', 'release', exe));
      candidates.push(path.join(f.uri.fsPath, 'target', 'debug', exe));
    }
    // Prefer packaged platform-specific folder if present
    const plat = process.platform;
    const arch = process.arch;
    const folder = `${plat}-${arch}`;
    const extPlatBin = path.join(context.extensionPath, 'bin', folder, exe);
    const extRootBin = path.join(context.extensionPath, 'bin', exe);
    candidates.push(extPlatBin);
    candidates.push(extRootBin);

    for (const c of candidates) {
      try { if (c && fs.existsSync(c)) return c; } catch (_) {}
    }
  }

  return isWin ? 'htmlfmt.exe' : 'htmlfmt';
}

async function installOrSelectBinary(context) {
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: 'Select htmlfmt binary',
    filters: process.platform === 'win32' ? { Executable: ['exe'] } : undefined,
  });
  if (!picked || picked.length === 0) return;
  const src = picked[0].fsPath;
  try {
    const storageDir = path.join(context.globalStorageUri.fsPath, 'bin');
    await fs.promises.mkdir(storageDir, { recursive: true });
    const exeName = process.platform === 'win32' ? 'htmlfmt.exe' : 'htmlfmt';
    const dst = path.join(storageDir, exeName);
    await fs.promises.copyFile(src, dst);
    if (process.platform !== 'win32') {
      try { await fs.promises.chmod(dst, 0o755); } catch (_) {}
    }
    await context.globalState.update('rustHtmlFormatter.binaryPath', dst);
    globalBinaryPath = dst;
    vscode.window.showInformationMessage('htmlfmt installed for this user.');
  } catch (err) {
    vscode.window.showErrorMessage('Failed to install htmlfmt: ' + String(err));
  }
}

function expectedAssetNames() {
  const isWin = process.platform === 'win32';
  const isMac = process.platform === 'darwin';
  const isLinux = process.platform === 'linux';
  const arch = process.arch; // 'x64', 'arm64', etc.
  const names = [];
  if (isWin) {
    if (arch === 'arm64') names.push('htmlfmt-windows-arm64.exe');
    names.push('htmlfmt-windows-x86_64.exe');
  } else if (isMac) {
    if (arch === 'arm64') names.push('htmlfmt-macos-arm64');
    names.push('htmlfmt-macos-x86_64');
  } else if (isLinux) {
    if (arch === 'arm64' || arch === 'aarch64') names.push('htmlfmt-linux-aarch64');
    names.push('htmlfmt-linux-x86_64');
  }
  return names;
}

async function downloadLatestBinary(context) {
  const allow = vscode.workspace.getConfiguration('rustHtmlFormatter').get('enableAutoDownload');
  if (!allow) throw new Error('Auto-download is disabled by settings.');
  const storageDir = path.join(context.globalStorageUri.fsPath, 'bin');
  await fs.promises.mkdir(storageDir, { recursive: true });
  const exeName = process.platform === 'win32' ? 'htmlfmt.exe' : 'htmlfmt';
  const dst = path.join(storageDir, exeName);

  const apiUrl = 'https://api.github.com/repos/phpont/html-formatter-rust/releases/latest';
  const assetsWanted = expectedAssetNames();

  const release = await new Promise((resolve, reject) => {
    const req = https.get(apiUrl, {
      headers: {
        'User-Agent': 'rust-html-formatter-extension',
        'Accept': 'application/vnd.github+json'
      }
    }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error('GitHub API status ' + res.statusCode));
        res.resume();
        return;
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
  });

  const asset = (release.assets || []).find(a => assetsWanted.includes(a.name));
  if (!asset || !asset.browser_download_url) {
    throw new Error('No matching binary found in latest release');
  }

  async function downloadFollow(url, dest, redirects = 0) {
    return new Promise((resolve, reject) => {
      const req = https.get(url, { headers: { 'User-Agent': 'rust-html-formatter-extension' } }, (res) => {
        if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode)) {
          if (redirects > 5) { reject(new Error('Too many redirects')); res.resume(); return; }
          const loc = res.headers.location;
          if (!loc) { reject(new Error('Redirect without Location header')); res.resume(); return; }
          res.resume();
          downloadFollow(loc, dest, redirects + 1).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error('Download status ' + res.statusCode));
          res.resume();
          return;
        }
        const file = fs.createWriteStream(dest);
        res.pipe(file);
        file.on('finish', () => file.close(resolve));
      });
      req.on('error', (err) => {
        try { fs.unlinkSync(dest); } catch (_) {}
        reject(err);
      });
    });
  }

  await downloadFollow(asset.browser_download_url, dst);

  if (process.platform !== 'win32') {
    try { await fs.promises.chmod(dst, 0o755); } catch (_) {}
  }
  await context.globalState.update('rustHtmlFormatter.binaryPath', dst);
  globalBinaryPath = dst;
  return dst;
}

/**
 * Runs the htmlfmt process with given input, returns a Promise<string> of stdout.
 */
function runHtmlFmt(context, input, token) {
  return new Promise((resolve, reject) => {
    let cmd = discoverHtmlfmtBinary(context);
    const child = spawn(cmd, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });

    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);

    const onCancel = () => {
      try { child.kill(); } catch (_) {}
      reject(new Error('Canceled'));
    };
    if (token) {
      if (token.isCancellationRequested) onCancel();
      token.onCancellationRequested(onCancel);
    }

    child.stdout.on('data', (chunk) => {
      stdout = Buffer.concat([stdout, chunk]);
    });
    child.stderr.on('data', (chunk) => {
      stderr = Buffer.concat([stderr, chunk]);
    });
    child.on('error', async (err) => {
      // Try on-demand download for a plug-and-play experience
      if (err && err.code === 'ENOENT') {
        try {
          const dl = await downloadLatestBinary(context);
          cmd = dl;
          const retry = spawn(cmd, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false });
          retry.stdout.on('data', (chunk) => { stdout = Buffer.concat([stdout, chunk]); });
          retry.stderr.on('data', (chunk) => { stderr = Buffer.concat([stderr, chunk]); });
          retry.on('close', (code) => {
            if (code === 0) { resolve(stdout.toString('utf8')); }
            else { reject(new Error(stderr.toString('utf8') || `htmlfmt exited with code ${code}`)); }
          });
          try { retry.stdin.write(input, 'utf8'); retry.stdin.end(); } catch (e) { reject(e); }
          return;
        } catch (e) {
          return reject(e);
        }
      }
      reject(err);
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolve(stdout.toString('utf8'));
      } else {
        const msg = stderr.toString('utf8') || `htmlfmt exited with code ${code}`;
        reject(new Error(msg));
      }
    });

    try {
      child.stdin.write(input, 'utf8');
      child.stdin.end();
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  console.log('[rust-html-formatter] activating');
  // Status bar item (right-aligned). Shows last format time and acts as a button.
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.name = 'Rust HTML Formatter';
  status.text = 'HTMLFmt';
  status.tooltip = 'Rust HTML Formatter: Format Document';
  status.command = 'rust-html-formatter.format';
  if (vscode.workspace.getConfiguration('rustHtmlFormatter').get('statusBar')) {
    status.show();
  }

  function setStatusIdle() {
    status.text = 'HTMLFmt';
    status.tooltip = 'Rust HTML Formatter: Format Document';
  }
  function setStatusRunning() {
    status.text = 'HTMLFmt …';
    status.tooltip = 'Formatting…';
  }
  function setStatusDone(seconds) {
    status.text = `HTMLFmt ${seconds}s`;
    status.tooltip = `Last format: ${seconds}s`;
  }
  function setStatusError(msg) {
    status.text = 'HTMLFmt !';
    status.tooltip = `Formatting failed: ${msg}`;
  }
  const provider = {
    provideDocumentFormattingEdits: async (document, options, token) => {
      const fullText = document.getText();
      const t0 = performance.now();
      let formatted;
      try {
        setStatusRunning();
        formatted = await runHtmlFmt(context, fullText, token);
      } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        if (/ENOENT/i.test(msg)) {
          const choose = 'Select Binary';
          const res = await vscode.window.showErrorMessage(
            'htmlfmt not found. Select an existing binary or configure rustHtmlFormatter.binaryPath.',
            choose
          );
          if (res === choose) {
            await installOrSelectBinary(context);
          }
        } else {
          vscode.window.showErrorMessage(`htmlfmt failed: ${msg}`);
        }
        setStatusError(msg);
        return [];
      }
      const t1 = performance.now();
      const seconds = ((t1 - t0) / 1000).toFixed(3);
      vscode.window.showInformationMessage(`Formatting completed in ${seconds}s`);
      setStatusDone(seconds);

      const end = document.lineAt(Math.max(0, document.lineCount - 1)).range.end;
      const fullRange = new vscode.Range(new vscode.Position(0, 0), end);
      return [vscode.TextEdit.replace(fullRange, formatted)];
    },
  };

  const disposable = vscode.languages.registerDocumentFormattingEditProvider('html', provider);
  context.subscriptions.push(disposable);

  const cmd = vscode.commands.registerCommand('rust-html-formatter.format', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'html') {
      vscode.window.showInformationMessage('Open an HTML file to format.');
      return;
    }
    const edits = await provider.provideDocumentFormattingEdits(editor.document, {}, undefined);
    if (Array.isArray(edits) && edits.length > 0) {
      await editor.edit((builder) => {
        for (const e of edits) builder.replace(e.range, e.newText);
      });
    }
  });
  context.subscriptions.push(cmd);

  const installCmd = vscode.commands.registerCommand('rust-html-formatter.installBinary', async () => {
    await installOrSelectBinary(context);
  });
  context.subscriptions.push(installCmd);

  context.subscriptions.push(status);

  // Format on save handler
  const willSave = vscode.workspace.onWillSaveTextDocument((e) => {
    const cfg = vscode.workspace.getConfiguration('rustHtmlFormatter');
    if (!cfg.get('formatOnSave')) return;
    if (e.document.languageId !== 'html') return;
    const editsPromise = provider.provideDocumentFormattingEdits(e.document, {}, undefined);
    if (Array.isArray(editsPromise)) {
      e.waitUntil(Promise.resolve(editsPromise));
    } else {
      e.waitUntil(editsPromise);
    }
  });
  context.subscriptions.push(willSave);

  // React to configuration changes (status bar toggle)
  const cfgListener = vscode.workspace.onDidChangeConfiguration((ev) => {
    if (ev.affectsConfiguration('rustHtmlFormatter.statusBar')) {
      const visible = vscode.workspace.getConfiguration('rustHtmlFormatter').get('statusBar');
      if (visible) status.show(); else status.hide();
    }
  });
  context.subscriptions.push(cfgListener);
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
