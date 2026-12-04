// 요금표 사진 읽기(tesseract.js)에 필요한 파일을 public/ocr/로 복사한다.
// 외부 코드 실행 금지(비게임 출시 체크리스트) 때문에 CDN을 쓰지 않고 모두 번들에 넣는다.
// - worker.min.js: 글자 인식 작업자
// - tesseract-core-*lstm.wasm.js: 인식 엔진(기기 지원에 따라 하나만 불러옴, LSTM 전용판)
// - kor.traineddata.gz: 한국어 학습 파일(4.0.0_best_int, 약 1.5MB)
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const out = join(process.cwd(), 'public', 'ocr');
mkdirSync(out, { recursive: true });

const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const tess = pkgDir('tesseract.js');
const core = pkgDir('tesseract.js-core');
const kor = pkgDir('@tesseract.js-data/kor');

const files = [
  [join(tess, 'dist', 'worker.min.js'), 'worker.min.js'],
  [join(core, 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
  [join(core, 'tesseract-core-simd-lstm.wasm.js'), 'tesseract-core-simd-lstm.wasm.js'],
  [join(core, 'tesseract-core-relaxedsimd-lstm.wasm.js'), 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  [join(kor, '4.0.0_best_int', 'kor.traineddata.gz'), 'kor.traineddata.gz'],
];
for (const [from, name] of files) copyFileSync(from, join(out, name));
console.log(`ocr assets → public/ocr (${files.length} files)`);
