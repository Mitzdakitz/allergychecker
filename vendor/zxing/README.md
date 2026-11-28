# zxing-wasm 3.1.8 (reader only)

Barcode decoding for the scanner, copied unchanged from the npm package
[zxing-wasm](https://www.npmjs.com/package/zxing-wasm) 3.1.8 (MIT licence, see LICENSE):

- `zxing-reader.js` is `dist/iife/reader/index.js`
- `zxing_reader.wasm` is `dist/reader/zxing_reader.wasm`

Kept in the repository so scanning does not depend on a CDN. To update, run
`npm pack zxing-wasm@<version>`, copy the same two files, and update this note.
