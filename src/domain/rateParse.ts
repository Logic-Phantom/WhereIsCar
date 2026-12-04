// 요금표 글(사진에서 읽은 글, 붙여 넣은 글)에서 요금표 칸 값을 뽑는다. 순수 TS — DOM·SDK 의존 금지.
// 원칙: 확실한 값만 채우고, 애매하면 비워 둔다(틀린 값보다 빈칸이 낫다). 일 최대요금은 1회 최대로 넣지 않는다(D-015).
import { LIMITS } from './types';

export type RateField = 'freeMinutes' | 'baseMinutes' | 'baseFeeWon' | 'unitMinutes' | 'unitFeeWon' | 'maxFeeWon';

export interface ParsedRate {
  /** 읽은 칸만 들어 있다 */
  values: Partial<Record<RateField, number>>;
  /** 사용자에게 보여 줄 확인 안내 */
  warnings: string[];
}

const DUR = String.raw`\d+\s*시간(?:\s*\d+\s*분)?|\d+\s*분`;
const MON = String.raw`\d+\s*원`;
/** 낱말 사이에 끼는 공백·기호(줄바꿈, 표 테두리 |·ㅣ 포함) */
const SEP = String.raw`[\s:=~\-()\[\]·,./|、。「」『』]*`;

const re = (src: string) => new RegExp(src, 'g');
const FREE_BEFORE = re(`(${DUR})${SEP}(?:까지${SEP})?무료`);
const FREE_AFTER = re(`무료${SEP}(?:주차${SEP})?(?:시간${SEP})?(${DUR})`);
const BASE = re(`(?:기본|최초|처음)${SEP}(?:요금${SEP}|시간${SEP})?(${DUR})${SEP}(?:까지|이내|당|에)?${SEP}(${MON})`);
const UNIT = re(`(?:추가|주가|이후|초과|매)${SEP}(?:요금${SEP})?(?:매${SEP})?(${DUR})${SEP}(?:당|마다|에|초과\s*시)?${SEP}(${MON})`);
const PER = re(`(${DUR})${SEP}(?:당|마다)${SEP}(${MON})`);
const PLAIN = re(`(${DUR})${SEP}(${MON})`);
const MAX = re(`(1\s*회|회당|1\s*일|일일|하루|당일|일)?${SEP}최대${SEP}(?:요금${SEP})?(${MON})`);

/** OCR이 흔히 틀리는 글자와 숫자 표기를 정리한다 */
export function normalizeRateText(text: string): string {
  return text
    .normalize('NFKC')
    // 표 테두리로 자주 읽히는 모음 ㅣ(NFKC 뒤에는 U+1175)를 |로 통일
    .replace(/[\u3163\u1175]/g, '|')
    // 숫자가 섞인 덩어리 안의 O·l·I만 숫자로 바꾼다 (예: 1,OOO → 1,000 / l,000 → 1,000).
    // 표 테두리 '|'는 숫자 옆에 붙기 쉬워서 1로 바꾸지 않는다(|30분 → 130분 방지)
    .replace(/[\dOoIl](?:[\dOoIl,.]*[\dOoIl])?/g, (run) =>
      /\d/.test(run) ? run.replace(/[Oo]/g, '0').replace(/[Il]/g, '1') : run,
    )
    .replace(/(\d)\s*[,.]\s*(?=\d{3}(?!\d))/g, '$1')
    .replace(/[₩￦]\s*(\d+)/g, '$1원')
    .replace(/(\d)\s*won\b/gi, '$1원');
}

export function parseMinutes(s: string): number | null {
  const h = /(\d+)\s*시간/.exec(s);
  const m = /(\d+)\s*분/.exec(s);
  if (!h && !m) return null;
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
}

const parseWon = (s: string) => Number(s.replace(/\D/g, ''));
const okMinutes = (n: number | null, min = 0): n is number => n != null && Number.isInteger(n) && n >= min && n <= LIMITS.minutes;
const okWon = (n: number) => Number.isInteger(n) && n >= 0 && n <= LIMITS.won;

interface Hit {
  start: number;
  end: number;
  minutes: number;
  won: number;
}

function hits(rx: RegExp, text: string): Hit[] {
  const out: Hit[] = [];
  for (const m of text.matchAll(rx)) {
    const minutes = parseMinutes(m[1]);
    // '000원'처럼 0으로 시작하는 금액은 앞자리를 못 읽은 것(1,000원 → ,.000원)이라 버린다
    if (/^0\d/.test(m[2].replace(/\D/g, ''))) continue;
    const won = parseWon(m[2]);
    if (okMinutes(minutes) && okWon(won)) out.push({ start: m.index, end: m.index + m[0].length, minutes, won });
  }
  return out;
}

const overlaps = (h: Hit, others: Hit[]) => others.some((o) => h.start < o.end && o.start < h.end);
const differs = (list: Hit[]) => list.some((h) => h.minutes !== list[0].minutes || h.won !== list[0].won);

export function parseRateText(raw: string): ParsedRate {
  const text = normalizeRateText(raw);
  const values: ParsedRate['values'] = {};
  const warnings: string[] = [];
  let mixed = false;

  // 무료 시간
  const frees = [...text.matchAll(FREE_BEFORE), ...text.matchAll(FREE_AFTER)]
    .map((m) => parseMinutes(m[1]))
    .filter((n): n is number => okMinutes(n));
  if (frees.length) {
    values.freeMinutes = frees[0];
    if (frees.some((n) => n !== frees[0])) mixed = true;
  }

  // 추가 요금: '추가·이후' 낱말이 있는 것 → 없으면 '10분당 500원'
  let units = hits(UNIT, text).filter((h) => h.minutes > 0);
  if (!units.length) units = hits(PER, text).filter((h) => h.minutes > 0);

  // 기본 요금: '기본·최초' 낱말이 있는 것 → 없으면 추가 요금과 겹치지 않는 '30분 1,000원'
  let bases = hits(BASE, text);
  if (!bases.length) bases = hits(PLAIN, text).filter((h) => !overlaps(h, units) && h.minutes > 0);
  bases = bases.filter((h) => !overlaps(h, units) || units.length === 0);

  if (units.length) {
    values.unitMinutes = units[0].minutes;
    values.unitFeeWon = units[0].won;
    if (differs(units)) mixed = true;
  }
  if (bases.length) {
    values.baseMinutes = bases[0].minutes;
    values.baseFeeWon = bases[0].won;
    if (differs(bases)) mixed = true;
  } else if (units.length && !/기본/.test(text)) {
    // '10분당 500원'만 있으면 기본 요금도 같은 단위로 보면 계산이 같다.
    // '기본' 줄이 있는데 못 읽었다면 추가 요금으로 대신 채우지 않는다(틀린 값보다 빈칸)
    values.baseMinutes = units[0].minutes;
    values.baseFeeWon = units[0].won;
  }

  // 최대 요금: '1회' 최대만 채운다. 하루 최대·기준이 없는 최대는 안내만
  for (const m of text.matchAll(MAX)) {
    const won = parseWon(m[2]);
    if (!okWon(won) || won <= 0) continue;
    const kind = (m[1] ?? '').replace(/\s/g, '');
    if (kind === '1회' || kind === '회당') {
      values.maxFeeWon ??= won;
    } else if (kind) {
      pushOnce(warnings, '하루 최대 요금은 계산하지 않아요. 1회 최대 요금 칸은 비워 뒀어요.');
    } else {
      pushOnce(warnings, '최대 요금이 하루 기준인지 1회 기준인지 확인해 주세요. 칸은 비워 뒀어요.');
    }
  }

  if (mixed) warnings.unshift('요일·시간대별로 다른 요금이 있어요. 처음 나온 요금을 넣었으니 확인해 주세요.');
  return { values, warnings };
}

function pushOnce(list: string[], s: string) {
  if (!list.includes(s)) list.push(s);
}

/** 짝으로 다루는 칸. 한 짝은 같은 읽기 결과에서만 가져온다(기본 시간과 기본 요금이 서로 다른 사진판에서 섞이지 않게) */
const GROUPS: RateField[][] = [['freeMinutes'], ['baseMinutes', 'baseFeeWon'], ['unitMinutes', 'unitFeeWon'], ['maxFeeWon']];

/**
 * 같은 사진을 여러 방식으로 읽은 결과를 합친다.
 * - 한쪽만 읽은 칸은 그 값을 쓴다.
 * - 둘 다 읽었는데 값이 다르면 비우고 확인을 부탁한다(틀린 값보다 빈칸).
 */
export function mergeParsed(list: ParsedRate[]): ParsedRate {
  const values: ParsedRate['values'] = {};
  const warnings: string[] = [];
  let conflict = false;
  for (const group of GROUPS) {
    const found = list.map((p) => group.map((k) => p.values[k])).filter((vals) => vals.every((v) => v != null));
    if (!found.length) continue;
    const same = found.every((vals) => vals.every((v, i) => v === found[0][i]));
    if (!same) {
      conflict = true;
      continue;
    }
    group.forEach((k, i) => (values[k] = found[0][i]));
  }
  for (const p of list) for (const w of p.warnings) pushOnce(warnings, w);
  if (conflict) warnings.push('사진에서 서로 다르게 읽힌 칸은 비워 뒀어요. 사진을 보고 입력해 주세요.');
  return { values, warnings };
}
