// Plain JS extension entry. Registers a formatter for HTML that pipes the
// current document content to the `htmlfmt` binary over stdin and replaces the
// buffer with stdout.

const vscode = require('vscode');
const { spawn } = require('child_process');
const { performance } = require('perf_hooks');

/**
 * Runs the htmlfmt process with given input, returns a Promise<string> of stdout.
 */
function runHtmlFmt(input, token) {
  return new Promise((resolve, reject) => {
    const cmd = process.platform === 'win32' ? 'htmlfmt.exe' : 'htmlfmt';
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
    child.on('error', (err) => {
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
  const provider = {
    provideDocumentFormattingEdits: async (document, options, token) => {
      const fullText = document.getText();
      const t0 = performance.now();
      let formatted;
      try {
        formatted = await runHtmlFmt(fullText, token);
      } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        if (/ENOENT/i.test(msg)) {
          vscode.window.showErrorMessage(
            'htmlfmt binary not found in PATH. Build it with Cargo and ensure it is accessible.'
          );
        } else {
          vscode.window.showErrorMessage(`htmlfmt failed: ${msg}`);
        }
        return [];
      }
      const t1 = performance.now();
      const seconds = ((t1 - t0) / 1000).toFixed(3);
      vscode.window.showInformationMessage(`Formatting completed in ${seconds}s`);

      const end = document.lineAt(Math.max(0, document.lineCount - 1)).range.end;
      const fullRange = new vscode.Range(new vscode.Position(0, 0), end);
      return [vscode.TextEdit.replace(fullRange, formatted)];
    },
  };

  const disposable = vscode.languages.registerDocumentFormattingEditProvider('html', provider);
  context.subscriptions.push(disposable);
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
