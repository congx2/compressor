# AGENTS.md

## Project Overview

This is a vanilla JavaScript project for image compression in the browser. No build system or package manager is used.

- `image-compressor.js` - Compression library (ES5, browser-compatible)
- `image-compressor.html` - Test page for the compression functionality

## Development

### Running the Project

Open `image-compressor.html` directly in a browser to test.

```bash
# macOS
open image-compressor.html

# Or serve locally (if you want to test module imports, though current version uses ES5)
npx serve .
```

### Testing

No formal test framework exists. Manual testing via the HTML page.

## Code Style Guidelines

### General

- ES5 compatible JavaScript (no `const`/`let`, use `var`; no arrow functions, use `function() {}`; no template literals, use `+` concatenation or `String`)
- No external dependencies
- Browser environment only (no Node.js)

### File Structure

- One export: `compress` function available globally
- Helper constants: `COMPRESS_MODE`, `COMPRESS_QUALITY`, `COMPRESS_DIMENSION`, `DEFAULT`
- Utility: `formatSize` function

### Naming Conventions

- Constants: `UPPER_SNAKE_CASE` (e.g., `COMPRESS_MODE`)
- Variables: `camelCase` (e.g., `targetSize`)
- Functions: `camelCase` (e.g., `parseSize`)

### Function Structure

```javascript
var functionName = (function() {
    // Private functions

    return function(arg1, arg2) {
        // Public function logic
    }
})()
```

### Error Handling

- Use `try/catch` for async operations
- Throw `new Error('descriptive message')`
- Reject promises with errors

### Key Patterns

1. **IIFE** - Wrap modules in immediately-invoked function expressions
2. **Promise-based async** - Use `new Promise(function(resolve, reject) {})`
3. **Options object** - Accept options as object parameter with defaults
4. **Callbacks** - Use `function() {}` syntax, not arrow functions
5. **String concatenation** - Use `+` or `String()`, not template literals

### Compression API Usage

```javascript
var result = await compress(file, {
    targetSize: '1MB',    // Target file size
    epsilon: '-50KB',      // Tolerance (- below, + above, both)
    mode: COMPRESS_MODE.AUTO,
    timeout: 3000        // milliseconds
})

result.filePath
result.size
result.width
result.height
result.originalSize
result.originalWidth
result.originalHeight
result.blob()
result.base64()
```

## Constants Reference

| Constant | Values |
|----------|--------|
| `COMPRESS_MODE.AUTO` | `'auto'` |
| `COMPRESS_MODE.QUALITY` | `'quality'` |
| `COMPRESS_MODE.DIMENSION` | `'dimension'` |

## Common Tasks

- **Modify target size**: Change `DEFAULT.TARGET_SIZE` in `image-compressor.js`
- **Adjust quality range**: Modify `COMPRESS_QUALITY.MIN`/`MAX`
- **Change dimension threshold**: Edit `COMPRESS_DIMENSION.MIN`/`THRESHOLD`