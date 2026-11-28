#!/bin/sh
# 브라우저에서 쓰는 PDF·OCR 엔진 파일을 public/ 으로 복사한다 (외부 CDN 없이 동작하도록)
set -e
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/
mkdir -p public/tesseract/lang
cp node_modules/tesseract.js/dist/worker.min.js public/tesseract/
for f in tesseract-core-lstm.wasm.js tesseract-core-simd-lstm.wasm.js tesseract-core-relaxedsimd-lstm.wasm.js; do cp node_modules/tesseract.js-core/$f public/tesseract/; done
cp node_modules/@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz public/tesseract/lang/
cp node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz public/tesseract/lang/
