// 요금표 입력의 '요금표 사진으로 채우기'. 사진(카메라·앨범) 또는 붙여 넣은 글에서 값을 읽어 칸을 채운다.
// 자동 저장하지 않는다. 사진은 글자를 읽는 데만 쓰고 저장하지 않는다(화면을 나가면 사라짐).
import { useEffect, useRef, useState } from 'react';
import { mergeParsed, parseRateText, type ParsedRate } from '../domain/rateParse';
import { ocrVariant } from '../platform/image';
import { readTextFromImages, type OcrJob } from '../platform/ocr';
import { pickAlbumPhoto, takePhoto, type PhotoResult } from '../platform/toss';
import { useOverlay } from './overlay';
import { Button } from './ui';

/** 요금표 사진은 글자를 읽어야 해서 주차 사진(1024)보다 크게 받는다 */
const OCR_PHOTO_WIDTH = 1600;

type Mode = 'closed' | 'menu' | 'paste' | 'reading';

export function RateFill({ onFill }: { onFill: (parsed: ParsedRate) => void }) {
  const { toast } = useOverlay();
  const [mode, setMode] = useState<Mode>('closed');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [warnings, setWarnings] = useState<string[]>([]);
  const job = useRef<OcrJob | null>(null);

  // 화면을 나가면 읽기를 멈춘다
  useEffect(() => () => job.current?.cancel(), []);

  const apply = (parsed: ParsedRate) => {
    const count = Object.keys(parsed.values).length;
    setWarnings(parsed.warnings);
    if (count === 0) {
      toast('요금을 읽지 못했어요. 직접 입력해 주세요');
      return false;
    }
    onFill(parsed);
    toast(`${count}칸을 채웠어요. 확인한 뒤 저장해 주세요`);
    return true;
  };

  const fromPhoto = async (pick: (w: number) => Promise<PhotoResult>) => {
    const r = await pick(OCR_PHOTO_WIDTH);
    if (!r.ok) {
      if (r.reason === 'denied') toast('사진 권한이 없어요. 직접 입력하거나 글을 붙여 넣어 주세요');
      else if (r.reason === 'unavailable') toast('사진을 불러올 수 없어요');
      return;
    }
    setPhoto(r.dataUri);
    setWarnings([]);
    setProgress(0);
    setMode('reading');
    // 원본과 흑백판을 둘 다 읽고 합친다(한 방식만 쓰면 사진에 따라 놓치는 칸이 많음)
    const gray = await ocrVariant(r.dataUri);
    const j = readTextFromImages(gray ? [r.dataUri, gray] : [r.dataUri], setProgress);
    job.current = j;
    const res = await j.result;
    if (job.current !== j) return;
    job.current = null;
    setMode('closed');
    if (res.ok) apply(mergeParsed(res.texts.map(parseRateText)));
    else if (res.reason === 'timeout') toast('읽는 데 너무 오래 걸려서 멈췄어요. 직접 입력해 주세요');
    else if (res.reason === 'failed') toast('이 기기에서는 사진을 읽지 못했어요. 글 붙여넣기를 써 보세요');
  };

  const cancel = () => {
    job.current?.cancel();
    job.current = null;
    setMode('closed');
  };

  const fromText = () => {
    if (apply(parseRateText(text))) {
      setText('');
      setMode('closed');
    }
  };

  return (
    <div className="rate-fill">
      {mode === 'closed' && (
        <Button variant="soft" icon="image" onClick={() => setMode('menu')}>
          요금표 사진으로 채우기
        </Button>
      )}

      {mode === 'menu' && (
        <div className="rate-fill-panel">
          <p className="rate-fill-title">요금표를 어떻게 넣을까요?</p>
          <div className="rate-fill-actions">
            <Button variant="soft" small icon="camera" onClick={() => fromPhoto(takePhoto)}>
              사진 찍기
            </Button>
            <Button variant="soft" small icon="image" onClick={() => fromPhoto(pickAlbumPhoto)}>
              앨범에서 고르기
            </Button>
            <Button variant="soft" small icon="doc" onClick={() => setMode('paste')}>
              글 붙여넣기
            </Button>
          </div>
          <p className="hint">사진은 휴대폰 안에서만 읽고 저장하지 않아요. 읽은 값은 꼭 확인해 주세요.</p>
          <button type="button" className="link-btn" onClick={() => setMode('closed')}>
            닫기
          </button>
        </div>
      )}

      {mode === 'paste' && (
        <div className="rate-fill-panel">
          <p className="rate-fill-title">요금표 글을 붙여 넣어 주세요</p>
          <p className="hint">사진 속 글자를 길게 눌러 복사할 수 있어요(아이폰 라이브 텍스트, 구글 렌즈 등).</p>
          <textarea
            className="rate-fill-text"
            rows={4}
            value={text}
            maxLength={2000}
            placeholder={'예) 최초 30분 무료\n추가 10분당 500원\n1회 최대 15,000원'}
            aria-label="요금표 글"
            onChange={(e) => setText(e.target.value)}
          />
          <div className="rate-fill-actions">
            <Button small onClick={fromText} disabled={!text.trim()}>
              값 채우기
            </Button>
            <Button small variant="ghost" onClick={() => setMode('menu')}>
              뒤로
            </Button>
          </div>
        </div>
      )}

      {mode === 'reading' && (
        <div className="rate-fill-panel" role="status" aria-live="polite">
          <p className="rate-fill-title">요금표를 읽는 중이에요 {Math.round(progress * 100)}%</p>
          <div className="rate-fill-bar">
            <span style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="hint">처음에는 읽기 준비에 몇 초 걸려요.</p>
          <Button small variant="ghost" onClick={cancel}>
            취소
          </Button>
        </div>
      )}

      {warnings.map((w) => (
        <p key={w} className="loc-warn">
          {w}
        </p>
      ))}

      {photo && mode !== 'reading' && (
        <figure className="rate-fill-photo">
          <img src={photo} alt="읽은 요금표 사진" />
          <figcaption className="hint">
            사진을 보면서 값을 확인해 주세요.{' '}
            <button type="button" className="link-btn" onClick={() => setPhoto(null)}>
              사진 닫기
            </button>
          </figcaption>
        </figure>
      )}
    </div>
  );
}
