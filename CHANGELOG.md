Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog, and this project adheres to Semantic Versioning.

## [0.1.1] - 2025-09-30
### Fixed
- Unify dependency versions to match `kuchiki` (use `html5ever = 0.25`) to eliminate multiple `markup5ever` versions and fix `Serialize` trait mismatches.
- Import macros/types from a single crate line (`html5ever`) to resolve namespace macro errors.

### Added
- Criterion benchmarks (`benches/format_bench.rs`) and public API `htmlfmt::format_html(&str) -> io::Result<String>` for benchmarking and reuse.
- VS Code popup showing elapsed time: “Formatting completed in X.XXXs”.
- Polished README with installation, usage, troubleshooting, and CLI examples.

## [0.1.0] - 2025-09-30
### Added
- Initial release with Rust `htmlfmt` binary, VS Code extension, and GitHub Actions workflow for multi-OS releases.
## [0.1.4] - 2025-09-30
### Added
- VS Code status bar integration with elapsed time and quick action.
- Format on Save support via `rustHtmlFormatter.formatOnSave`.
- Auto-download of the appropriate `htmlfmt` binary from the latest GitHub Release on first run (configurable via `enableAutoDownload`).
- Support for bundling platform binaries inside the VSIX for fully offline installs; discovery prefers packaged `bin/<platform>-<arch>/htmlfmt(.exe)`.
- Extension README, Marketplace metadata (icon, keywords, banner, repo links).

### Changed
- Discovery order expanded and persisted user-level installed path.
- UX improvements: prompt to select/install when binary is missing.
## [0.1.5] - 2025-09-30
### Added
- CI builds multi-arch artifacts (Linux x86_64/aarch64, macOS x86_64/arm64, Windows x86_64/arm64) with names consumed by the extension and tools.

### Changed
- Extension publisher set to `phpont` and repository metadata corrected for Marketplace display.
- Robust redirect handling for GitHub asset downloads in both the extension and the fetch script.

