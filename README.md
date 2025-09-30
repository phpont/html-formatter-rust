# Rust HTML Formatter

High‑performance HTML formatter for VS Code powered by a Rust binary (`htmlfmt`). It streams the active editor content over stdin to the Rust formatter and applies the stdout result back into the editor. Works on Windows, Linux, and macOS.

Key features
- Fast parsing via `html5ever` and pretty serialization with correct HTML semantics.
- Zero temp files: pure stdin/stdout flow.
- Drop‑in formatter for VS Code’s “Format Document” (Shift+Alt+F).
- Completion popup shows “Formatting completed in X.XXXs”.

Contents
- Rust binary: `src/` (crate name `htmlfmt`).
- VS Code extension: `vscode-extension/`.
- Benchmarks: `benches/format_bench.rs` (Criterion).
- CI workflow: `.github/workflows/release.yml`.

Install
1) Get the `htmlfmt` binary
- Download: From the GitHub “Releases” page for your OS, then place the binary on your PATH.
- Or build from source:
  - Requirements: Rust (stable toolchain) and Cargo
  - Build: `cargo build --release`
  - Install to PATH:
    - Linux/macOS: `sudo cp target/release/htmlfmt /usr/local/bin/`
    - Windows (PowerShell): `Copy-Item target\release\htmlfmt.exe "$env:USERPROFILE\\.cargo\\bin\"` and ensure `%USERPROFILE%\.cargo\bin` is on PATH
  - Alternatively: `cargo install --path .` will place the binary in Cargo’s bin dir (usually `~/.cargo/bin`).

2) Install the VS Code extension locally
- Using VSIX (recommended):
  - Install CLI: `npm i -g @vscode/vsce`
  - Package: `cd vscode-extension && vsce package && cd ..`
  - Install: `code --install-extension vscode-extension/*.vsix`
- Development host: open `vscode-extension` in VS Code and press F5 to launch an Extension Development Host.

Usage
- Open a `.html` file in VS Code
- Run “Format Document” (Shift+Alt+F)
- The extension pipes the buffer to `htmlfmt` and replaces the editor with the formatted output.
- A popup confirms success and shows the elapsed time.

How it works
- Parsing: `html5ever` builds a DOM from the input HTML (via `kuchiki`).
- Pretty serializer: custom implementation of `html5ever::serialize::Serializer` that
  - Preserves text semantics (does not alter text/whitespace within `script`, `style`, etc.)
  - Inserts line breaks and indentation between elements while keeping inline text intact
  - Correctly handles void elements (e.g., `br`, `img`, `meta`)
- Streaming: `htmlfmt` reads from stdin and writes formatted HTML to stdout; the extension never touches the filesystem.

CLI quick examples
- Format a file into place (Unix-like shells):
  - `htmlfmt < in.html > out.html && mv out.html in.html`
- Format via PowerShell:
  - `Get-Content in.html -Raw | htmlfmt | Set-Content in.html -NoNewline`

Benchmarks
- `cargo bench` runs Criterion benchmarks using the public API `htmlfmt::format_html(&str) -> io::Result<String>`.
- The dataset includes a large synthetic document to stress parser/serializer throughput. Results vary by machine.

Troubleshooting
- “htmlfmt binary not found in PATH”
  - Ensure the binary is installed and accessible from the same shell VS Code uses. On Windows, verify `%USERPROFILE%\.cargo\bin` or the folder containing `htmlfmt.exe` is on PATH. On macOS, VS Code may not inherit shell profiles; set PATH in your shell integration or use code command’s environment.
- Permission denied / cannot execute
  - `chmod +x /usr/local/bin/htmlfmt` on Unix; on macOS with Gatekeeper, allow execution in Security & Privacy if prompted.
- Conflicts with other formatters
  - In VS Code settings, set “Default Formatter” for HTML to “Rust HTML Formatter”. You can also disable other HTML formatters.
- Formatting changes whitespace inside <script>/<style>
  - The serializer preserves rawtext elements; if you observe unexpected changes, please open an issue with a minimal repro.
- Large files or memory usage
  - `htmlfmt` processes the entire document in memory; for extremely large files, ensure sufficient RAM or consider chunking workflows.
- Windows newline handling (CRLF)
  - The formatter outputs `\n` line endings. Configure VS Code to normalize line endings on save if you require CRLF.
- Remote / WSL
  - Install `htmlfmt` inside the same remote/WSL environment where the workspace is opened so the PATH resolves correctly.

Security and privacy
- No network calls; data never leaves your machine.
- The extension only launches a local process (`htmlfmt`) and communicates via stdin/stdout.

Contributing
- Issues and pull requests are welcome. Please include example HTML that demonstrates the behavior you want to improve.

License
- MIT License. This repository depends on crates that are MIT/Apache‑2.0 compatible. MIT is chosen for simplicity and broad reuse.
