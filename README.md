<h1 align="center">Rust HTML Formatter</h1>
<p align="center">High‑performance HTML formatter for VS Code powered by a Rust binary.</p>

<p align="center">
  <a href="https://github.com/phpont/html-formatter-rust/actions/workflows/release.yml"><img alt="Release CI" src="https://github.com/phpont/html-formatter-rust/actions/workflows/release.yml/badge.svg"></a>
  <a href="https://github.com/phpont/html-formatter-rust/releases"><img alt="Latest Release" src="https://img.shields.io/github/v/release/phpont/html-formatter-rust?logo=github"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="https://github.com/phpont/html-formatter-rust/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/phpont/html-formatter-rust/total?logo=github"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-informational">
</p>

---

Overview
- Fast parsing with `html5ever` and pretty serialization that respects HTML semantics.
- No temp files: streams editor content via stdin/stdout.
- Drop‑in formatter for VS Code’s “Format Document” (Shift+Alt+F).
- Completion popup shows exact elapsed time.

Table of Contents
- Install
- Usage
- How It Works
- CLI Examples
- Benchmarks
- Troubleshooting
- Security
- Contributing
- License

Install
1) Binary
- Download from the GitHub Releases page and put it on your PATH.
- Or build from source:
  - Requirements: Rust (stable toolchain) and Cargo
  - Build: `cargo build --release`
  - Install to PATH:
    - Linux/macOS: `sudo cp target/release/htmlfmt /usr/local/bin/`
    - Windows (PowerShell): `Copy-Item target\release\htmlfmt.exe "$env:USERPROFILE\\.cargo\\bin\"` and ensure `%USERPROFILE%\.cargo\bin` is on PATH
  - Alternatively: `cargo install --path .`

2) VS Code extension
- VSIX (recommended):
  - `npm i -g @vscode/vsce`
  - `cd vscode-extension && vsce package && cd ..`
  - `code --install-extension vscode-extension/*.vsix`
- Dev Host: open `vscode-extension` in VS Code and press F5.

Usage
- Open a `.html` file in VS Code
- Run “Format Document” (Shift+Alt+F)
- The buffer is piped to `htmlfmt` and replaced with the formatted output.
- A popup confirms success with the elapsed time.

How It Works
- Parsing: `html5ever` builds a DOM from input HTML (via `kuchiki`).
- Pretty serializer: implements `html5ever::serialize::Serializer` to
  - Preserve text semantics (no changes inside `script`, `style`, etc.)
  - Insert line breaks and indentation between elements while keeping inline text intact
  - Handle void elements properly (`br`, `img`, `meta`, etc.)
- Streaming: the binary reads stdin and writes formatted HTML to stdout; no filesystem writes.

CLI Examples
- Unix-like shells (format in place):
  - `htmlfmt < in.html > out.html && mv out.html in.html`
- PowerShell:
  - `Get-Content in.html -Raw | htmlfmt | Set-Content in.html -NoNewline`

Benchmarks
- Run: `cargo bench`
- Uses Criterion with a large synthetic document.
- Public API used: `htmlfmt::format_html(&str) -> io::Result<String>`.

Troubleshooting
- htmlfmt not found in PATH
  - Confirm the binary is installed and the PATH that VS Code uses includes its directory. On macOS, VS Code may not inherit shell PATH; configure your shell integration or launch code from a terminal.
- Permission denied / cannot execute
  - `chmod +x /usr/local/bin/htmlfmt` (Unix). On macOS, allow the binary under System Settings → Privacy & Security if prompted.
- Conflicts with other formatters
  - Set the default formatter for HTML to “Rust HTML Formatter” in VS Code settings.
- Unexpected whitespace changes inside <script>/<style>
  - The serializer preserves rawtext elements. If you observe issues, open an issue with a minimal repro.
- Large files / memory
  - The entire document is held in memory. For very large HTML, ensure sufficient RAM.
- Newline normalization on Windows
  - Output uses `\n`. Configure VS Code to normalize line endings on save if CRLF is required.
- Remote / WSL
  - Install `htmlfmt` inside the same remote/WSL environment where the workspace is opened.

Security
- No network calls. Data stays local.
- The extension only launches the local `htmlfmt` process and communicates via stdin/stdout.

Contributing
- Issues and PRs are welcome. Please include minimal repro HTML when reporting formatting concerns.

License
- MIT License. See `LICENSE`.
