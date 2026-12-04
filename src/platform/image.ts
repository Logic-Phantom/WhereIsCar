// 사진을 저장 전에 줄인다(긴 변 720px, JPEG). 저장소 한도가 공식 문서에 없어 작은 크기(≈250KB 이하)로 제한한다.
export const PHOTO_MAX_CHARS = 350_000;

export async function compressPhoto(dataUri: string): Promise<string | null> {
  try {
    const img = await load(dataUri);
    const scale = Math.min(1, 720 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of [0.7, 0.55, 0.4]) {
      const out = canvas.toDataURL('image/jpeg', q);
      if (out.length <= PHOTO_MAX_CHARS) return out;
    }
    return null;
  } catch {
    return null;
  }
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * 요금표 글자 읽기용 두 번째 사진: 가로 1200px, 흑백, 대비 1.2배.
 * 원본만 읽을 때보다 나무·조명 같은 배경에 덜 흔들린다(실측: README 2026-12-04 정확도 표).
 * canvas filter는 iOS WebView에서 지원이 일정하지 않아 픽셀을 직접 바꾼다.
 */
export async function ocrVariant(dataUri: string, width = 1200, contrast = 1.2): Promise<string | null> {
  try {
    const img = await load(dataUri);
    const scale = width / img.width;
    const w = width;
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      const v = Math.max(0, Math.min(255, (y - 128) * contrast + 128));
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(data, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return null;
  }
}
