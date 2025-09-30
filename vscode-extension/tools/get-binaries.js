// Minimal fetcher to download prebuilt htmlfmt binaries for packaging into VSIX.
// Usage: node tools/get-binaries.js

const fs = require('fs');
const path = require('path');
const https = require('https');

const repo = process.env.HTMLFMT_REPO || 'phpont/html-formatter-rust';
const outDir = path.join(__dirname, '..', 'bin');

/** Return asset name patterns we want to download */
function wantedAssets() {
  return [
    'htmlfmt-windows-x86_64.exe',
    'htmlfmt-windows-arm64.exe',
    'htmlfmt-macos-x86_64',
    'htmlfmt-macos-arm64',
    'htmlfmt-linux-x86_64',
    'htmlfmt-linux-aarch64',
  ];
}

/** Map asset to folder + final filename */
function mapTarget(name) {
  if (name.includes('windows-x86_64')) return { folder: 'win32-x64', file: 'htmlfmt.exe' };
  if (name.includes('windows-arm64')) return { folder: 'win32-arm64', file: 'htmlfmt.exe' };
  if (name.includes('macos-arm64')) return { folder: 'darwin-arm64', file: 'htmlfmt' };
  if (name.includes('macos-x86_64')) return { folder: 'darwin-x64', file: 'htmlfmt' };
  if (name.includes('linux-aarch64')) return { folder: 'linux-arm64', file: 'htmlfmt' };
  if (name.includes('linux-x86_64')) return { folder: 'linux-x64', file: 'htmlfmt' };
  return null;
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'rust-html-formatter-fetcher', 'Accept': 'application/vnd.github+json' } }, res => {
      if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode)); res.resume(); return; }
      let s = ''; res.setEncoding('utf8');
      res.on('data', c => s += c); res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    const dir = path.dirname(dest);
    fs.mkdirSync(dir, { recursive: true });
    const req = https.get(url, { headers: { 'User-Agent': 'rust-html-formatter-fetcher' } }, res => {
      if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode)) {
        if (redirects > 5) { reject(new Error('Too many redirects')); res.resume(); return; }
        const loc = res.headers.location;
        if (!loc) { reject(new Error('Redirect without Location header')); res.resume(); return; }
        res.resume();
        download(loc, dest, redirects + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode)); res.resume(); return; }
      const f = fs.createWriteStream(dest);
      res.pipe(f);
      f.on('finish', () => f.close(resolve));
    });
    req.on('error', (err) => { try { fs.unlinkSync(dest); } catch (_) {} reject(err); });
  });
}

(async () => {
  const api = `https://api.github.com/repos/${repo}/releases/latest`;
  const latest = await getJson(api);
  const assets = latest.assets || [];
  const want = wantedAssets();
  for (const a of assets) {
    if (!want.includes(a.name)) continue;
    const map = mapTarget(a.name);
    if (!map) continue;
    const dest = path.join(outDir, map.folder, map.file);
    console.log('Downloading', a.name, '->', dest);
    await download(a.browser_download_url, dest);
    if (!dest.endsWith('.exe')) {
      try { fs.chmodSync(dest, 0o755); } catch (_) {}
    }
  }
  console.log('Done. Binaries saved under bin/ ready for vsce packaging.');
})().catch(e => { console.error(e); process.exit(1); });
