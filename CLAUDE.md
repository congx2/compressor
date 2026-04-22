# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Browser-based image compression library written in vanilla ES5 JavaScript. No build system, no package manager, no external dependencies.

## Running

Open `image-compressor.html` directly in a browser, or serve locally with `npx serve .`.

No formal test framework — manual testing via the HTML page.

## Code Style

- **ES5 only**: Use `var` (not `const`/`let`), `function() {}` (not arrow functions), string concatenation with `+` (not template literals)
- **Naming**: `UPPER_SNAKE_CASE` for constants, `camelCase` for variables and functions
- **Module pattern**: IIFE wrapping with private functions, returning the public API
- **Async**: `new Promise(function(resolve, reject) {})` — no async/await in library code
- **No Node.js**: Browser environment only

## Architecture

- `image-compressor.js` — The compression library. Exports globals: `compress`, `COMPRESS_MODE`, `COMPRESS_QUALITY`, `COMPRESS_DIMENSION`, `DEFAULT`, `formatSize`
- `image-compressor.html` — Test page that loads the library via `<script>` tag

### Compression flow

The `compress` function (IIFE) uses binary search to hit a target file size within an epsilon tolerance:

1. **Quality mode** (`qualityCompress`): Binary searches JPEG quality between `COMPRESS_QUALITY.MIN` (0.5) and `MAX` (0.92)
2. **Dimension mode** (`dimensionCompress`): Binary searches image dimensions between `COMPRESS_DIMENSION.MIN` (1440px) and original size
3. **Auto mode** (`autoCompress`): Tries quality-only first (range `AUTO_MIN`–`INITIAL`), falls back to dimension compression on failure

Target range is computed from `targetSize` and `epsilon` (prefix `-`, `+`, or none controls whether tolerance is below, above, or both sides).

### Result object

`compress()` returns a Promise resolving to `{ filePath, size, width, height, originalSize, originalWidth, originalHeight, blob(), base64() }`.
