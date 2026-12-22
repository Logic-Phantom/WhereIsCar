// 홈: 인사 + 층 눌러 바로 저장(주차 중이면 진행 카드 + 차 찾았어요) + 최근 주차 기록 + 바로가기 4개 + 탭바(시안 2번 화면).
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../components/Icon';
import { HomeScene } from '../components/Illustrations';
import { useOverlay } from '../components/overlay';
import { Button, Card, Chip, Screen, SectionTitle, Thumb } from '../components/ui';
import { estimateFee, won } from '../domain/fee';
import { allRecords, floorOnlyDraft, placeTitle, spotSummary, startParking } from '../domain/records';
import { dateTimeLabel, durationLabel, elapsed } from '../domain/time';
import { FLOOR_OPTIONS } from '../domain/types';
import { logEvent, mapUrl, openExternal } from '../platform/toss';
import { useApp, useNow } from '../state/store';

export function Home() {
  const navigate = useNavigate();
  const { state } = useApp();
  const { toast } = useOverlay();
  const now = useNow(30_000);
  if (!state.onboarded) return <Navigate to="/intro" replace />;

  const active = state.active;
  const recent = allRecords(state)[0] ?? null;
  const withLocation = allRecords(state).find((r) => r.location) ?? null;
  const withPhoto = allRecords(state).find((r) => r.hasPhoto) ?? null;

  const quick: { icon: IconName; label: string; onClick: () => void }[] = [
    {
      icon: 'pin',
      label: '지도 보기',
      onClick: () => {
        if (!withLocation?.location) return toast('위치가 기록된 주차가 아직 없어요');
        openExternal(mapUrl(withLocation.location.lat, withLocation.location.lng, placeTitle(withLocation))).catch(() => toast('지도를 열 수 없어요. 기록 화면에서 좌표를 복사해 주세요'));
      },
    },
    {
      icon: 'camera',
      label: '사진 보기',
      onClick: () => (withPhoto ? navigate(`/record/${withPhoto.id}`) : toast('사진을 남긴 주차 기록이 아직 없어요')),
    },
    { icon: 'list', label: '기록 관리', onClick: () => navigate('/records') },
    { icon: 'chart', label: '통계', onClick: () => navigate('/stats') },
  ];

  return (
    <Screen tabbar>
      <header className="home-header">
        <h1>내 차 어딨지?</h1>
        <button className="icon-btn" aria-label="검색" onClick={() => navigate('/search')}>
          <Icon name="search" size={22} />
        </button>
        <button className="icon-btn" aria-label="설정" onClick={() => navigate('/settings')}>
          <Icon name="gear" size={22} />
        </button>
      </header>

      <section className="home-hero">
        <p className="home-greet">
          {active ? (
            <>
              주차 중이에요,
              <br />
              차는 잘 있어요! 🚗
            </>
          ) : (
            <>
              오늘도,
              <br />
              좋은 하루예요! 😊
            </>
          )}
        </p>
        <div className="home-scene">
          <HomeScene />
        </div>
      </section>

      {active ? (
        <>
          <ActiveCard now={now} />
          <Button onClick={() => navigate(`/record/${active.id}/end`)}>차 찾았어요</Button>
        </>
      ) : (
        <QuickStart />
      )}

      <SectionTitle
        right={
          <button className="link-btn" onClick={() => navigate('/records')}>
            더보기 <Icon name="chevron-right" size={14} />
          </button>
        }
      >
        최근 주차 기록
      </SectionTitle>
      {recent ? (
        <Card className="recent-card" onClick={() => navigate(`/record/${recent.id}`)}>
          <Thumb id={recent.id} hasPhoto={recent.hasPhoto} />
          <div className="recent-text">
            <strong>{placeTitle(recent)}</strong>
            <span>{spotSummary(recent) || '층·구역 미입력'}</span>
            <span className="muted">{dateTimeLabel(recent.startedAt)}</span>
          </div>
          {recent.status === 'ACTIVE' && <span className="badge">주차 중</span>}
        </Card>
      ) : (
        <Card className="recent-empty">
          <span>아직 주차 기록이 없어요. 주차하면 여기에 보여요.</span>
        </Card>
      )}

      <div className="quick-grid">
        {quick.map((q) => (
          <button key={q.label} type="button" className="quick" onClick={q.onClick}>
            <Icon name={q.icon} size={24} color="var(--c-primary)" />
            <span>{q.label}</span>
          </button>
        ))}
      </div>
    </Screen>
  );
}

/** 층을 누르면 그 층과 지금 시각만으로 바로 저장한다. 나머지는 나중에 채울 수 있다. */
function QuickStart() {
  const navigate = useNavigate();
  const { commit } = useApp();
  const { toast } = useOverlay();
  const busy = useRef(false);
  const [saving, setSaving] = useState<string | null>(null);

  const start = async (floor: string) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(floor);
    const nowIso = new Date().toISOString();
    const ok = await commit((s) => startParking(s, floorOnlyDraft(floor, nowIso), crypto.randomUUID(), nowIso));
    if (!ok) {
      busy.current = false;
      setSaving(null);
      return toast('저장하지 못했어요. 다시 눌러 주세요');
    }
    void logEvent('parking_started');
    toast(`${floor}에 주차한 걸로 저장했어요`);
    navigate('/timer');
  };

  return (
    <section className="quick-start" aria-label="주차 시작하기">
      <strong>몇 층에 주차했어요?</strong>
      <span className="quick-start-sub">층을 누르면 바로 저장돼요. 구역·번호는 나중에 적어도 돼요.</span>
      <div className="quick-floors">
        {FLOOR_OPTIONS.map((f) => (
          <Chip key={f} active={saving === f} onClick={() => start(f)}>
            {f}
          </Chip>
        ))}
      </div>
      <button type="button" className="quick-detail" onClick={() => navigate('/park/new')}>
        <Icon name="camera" size={18} color="var(--c-primary)" />
        다른 층이거나 사진·구역까지 적기
        <Icon name="chevron-right" size={16} color="var(--c-text-3)" />
      </button>
    </section>
  );
}

function ActiveCard({ now }: { now: number }) {
  const navigate = useNavigate();
  const { state } = useApp();
  const a = state.active!;
  const e = elapsed(a.startedAt, now);
  const fee = estimateFee(a.rate, e.totalMinutes);
  return (
    <Card className="start-card active" onClick={() => navigate('/timer')}>
      <div className="start-icon">
        <Icon name="clock" size={26} color="#fff" />
      </div>
      <div className="start-text">
        <strong>{e.invalid ? '주차 시간을 확인해 주세요' : `주차한 지 ${durationLabel(e.totalMinutes)}`}</strong>
        <span>
          {[spotSummary(a), a.placeName].filter(Boolean).join(' · ') || '층·구역 미입력'}
          {fee.status === 'OK' && ` · 예상 ${won(fee.amountWon)}`}
        </span>
      </div>
      <Icon name="chevron-right" size={20} color="var(--c-text-3)" />
    </Card>
  );
}
