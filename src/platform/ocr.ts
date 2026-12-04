// 요금표 사진 → 글. 휴대폰 안에서만 읽는다(서버 전송 없음).
// - 라이브러리(tesseract.js)는 버튼을 누를 때만 불러온다. 첫 화면 크기에는 영향 없음.
// - 엔진·한국어 파일은 번들의 ocr/ 폴더에서 읽는다(scripts/copy-ocr-assets.mjs). CDN 사용 금지.
// - 저장소(IndexedDB) 캐시를 쓰지 않고, 끝나면 작업자를 닫아 메모리를 비운다.
// - 같은 사진을 여러 판(원본, 흑백 등)으로 읽을 때 작업자 하나를 다시 쓴다.

export type OcrResult = { ok: true; texts: string[] } | { ok: false; reason: 'timeout' | 'cancelled' | 'failed' };

export interface OcrJob {
  result: Promise<OcrResult>;
  cancel(): void;
}

/** 엔진 불러오기 + 모든 판 인식을 합친 제한 시간. 넘으면 멈추고 직접 입력으로 돌린다 */
export const OCR_TIMEOUT_MS = 40_000;

function assetUrl(path: string): string {
  // 작업자 안에서 fetch·importScripts를 하므로 절대 주소로 넘긴다
  return new URL(`ocr/${path}`, document.baseURI).href;
}

/**
 * images: 읽을 사진들(data URI). 앞에서부터 차례로 읽고, 읽은 글을 같은 순서로 돌려준다.
 * onProgress: 0~1 사이 전체 진행률
 */
export function readTextFromImages(images: string[], onProgress?: (p: number) => void): OcrJob {
  let finish: (r: OcrResult) => void = () => {};
  let terminate: (() => void) | null = null;
  let settled = false;

  const result = new Promise<OcrResult>((resolve) => {
    finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      terminate?.();
      resolve(r);
    };
  });
  const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), OCR_TIMEOUT_MS);

  void (async () => {
    try {
      const { createWorker, OEM } = (await import('tesseract.js')).default;
      if (settled) return;
      const dir = assetUrl('');
      let pass = 0;
      const share = 0.8 / Math.max(1, images.length);
      const worker = await createWorker('kor', OEM.LSTM_ONLY, {
        workerPath: assetUrl('worker.min.js'),
        corePath: dir,
        langPath: dir,
        gzip: true,
        cacheMethod: 'none',
        workerBlobURL: false,
        logger: (m) => {
          if (m.status === 'recognizing text') onProgress?.(0.2 + share * (pass + m.progress));
          else if (m.progress === 1) onProgress?.(0.2);
        },
      });
      terminate = () => void worker.terminate().catch(() => {});
      if (settled) return terminate();
      const texts: string[] = [];
      for (const image of images) {
        const { data } = await worker.recognize(image);
        if (settled) return;
        texts.push(data.text ?? '');
        pass += 1;
      }
      finish({ ok: true, texts });
    } catch {
      finish({ ok: false, reason: 'failed' });
    }
  })();

  return { result, cancel: () => finish({ ok: false, reason: 'cancelled' }) };
}
