import { describe, expect, it } from 'vitest';
import { mergeParsed, normalizeRateText, parseMinutes, parseRateText } from '../src/domain/rateParse';

describe('parseRateText', () => {
  it('흔한 요금표 한 줄을 모두 읽는다', () => {
    const r = parseRateText('최초 30분 무료 / 기본 30분 1,000원 / 추가 10분당 500원 / 1회 최대 15,000원');
    expect(r.values).toEqual({ freeMinutes: 30, baseMinutes: 30, baseFeeWon: 1000, unitMinutes: 10, unitFeeWon: 500, maxFeeWon: 15000 });
    expect(r.warnings).toEqual([]);
  });

  it('여러 줄·시간 단위·표 형태를 읽는다', () => {
    const r = parseRateText('주차요금 안내\n무료주차: 1시간\n기본요금(1시간) 2,000원\n초과 30분마다 1,000원');
    expect(r.values).toMatchObject({ freeMinutes: 60, baseMinutes: 60, baseFeeWon: 2000, unitMinutes: 30, unitFeeWon: 1000 });
  });

  it('하루 최대 요금은 1회 최대 칸에 넣지 않고 안내한다', () => {
    const r = parseRateText('10분당 500원\n1일 최대 20,000원');
    expect(r.values.maxFeeWon).toBeUndefined();
    expect(r.warnings.join()).toContain('하루 최대');
  });

  it('기준 없는 최대 요금은 비워 두고 확인을 부탁한다', () => {
    const r = parseRateText('기본 30분 1000원 추가 10분 500원 최대요금 10000원');
    expect(r.values.maxFeeWon).toBeUndefined();
    expect(r.warnings.join()).toContain('1회 기준인지');
  });

  it('10분당 요금만 있으면 기본 요금도 같은 단위로 채운다', () => {
    const r = parseRateText('10분당 300원');
    expect(r.values).toEqual({ baseMinutes: 10, baseFeeWon: 300, unitMinutes: 10, unitFeeWon: 300 });
  });

  it('키워드 없는 기본 요금과 10분당 요금을 구분한다', () => {
    const r = parseRateText('30분 1,000원\n10분당 500원');
    expect(r.values).toMatchObject({ baseMinutes: 30, baseFeeWon: 1000, unitMinutes: 10, unitFeeWon: 500 });
  });

  it('평일·주말 요금이 다르면 처음 것을 넣고 알린다', () => {
    const r = parseRateText('평일 기본 1시간 2,000원 추가 10분당 500원\n주말 기본 1시간 3,000원 추가 10분당 700원');
    expect(r.values).toMatchObject({ baseFeeWon: 2000, unitFeeWon: 500 });
    expect(r.warnings[0]).toContain('요일·시간대별');
  });

  it('OCR이 자주 틀리는 글자를 고친다', () => {
    expect(normalizeRateText('1,OOO원 ₩500 1.000원')).toBe('1000원 500원 1000원');
    const r = parseRateText('기본 3O분 l,000원');
    expect(r.values).toMatchObject({ baseMinutes: 30, baseFeeWon: 1000 });
  });

  it('표 테두리(|)가 숫자에 붙어도 값을 바꾸지 않는다', () => {
    const r = parseRateText(`|무료주차 |30분|
|기본요금(30분)|1,000원|
|추가요금|10분마다 500원|`);
    expect(r.values).toMatchObject({ freeMinutes: 30, baseMinutes: 30, baseFeeWon: 1000, unitMinutes: 10, unitFeeWon: 500 });
  });

  it('실제 OCR 결과처럼 잡음이 많은 글도 읽는다', () => {
    const ocr = `00빌딩 주차요금표
.5252369395 소니
ㅣ 요금 |
、 무료주차 30분
|
、 기본요금(30분) 1,000원 |
ㅣ 추가요금 10분마다 500원
、 1일최대 20,000원 |
| 월정기권 150,000원 ㅣ
、 경차-장애인 5096 할인 |`;
    const r = parseRateText(ocr);
    expect(r.values).toEqual({ freeMinutes: 30, baseMinutes: 30, baseFeeWon: 1000, unitMinutes: 10, unitFeeWon: 500 });
    expect(r.warnings.join()).toContain('하루 최대');
  });

  it('실제 사진 OCR 결과: 오타(주가·죄초)와 ㅣ 테두리가 있어도 읽는다', () => {
    const r = parseRateText(`ㅣ 기본 30분 . 2000원
| 주가 15분당 1.000원
ㅣ 일최대요금 30000원`);
    expect(r.values).toEqual({ baseMinutes: 30, baseFeeWon: 2000, unitMinutes: 15, unitFeeWon: 1000 });
    const r2 = parseRateText(`、”개ㅣ 죄초30분         무료 ㅣ [
ㅣ、 초과 10분당 1,000원
| 1만원 이상 1시간 ㅣ
10만원 이상 무료`);
    expect(r2.values).toEqual({ freeMinutes: 30, baseMinutes: 10, baseFeeWon: 1000, unitMinutes: 10, unitFeeWon: 1000 });
  });

  it('기본 요금 줄을 못 읽었으면 추가 요금으로 대신 채우지 않는다', () => {
    const r = parseRateText(`| 기본30분20008
| 추가 15분당 1,000원`);
    expect(r.values).toEqual({ unitMinutes: 15, unitFeeWon: 1000 });
  });

  it('앞자리를 못 읽은 금액(,.000원)은 0원으로 채우지 않는다', () => {
    const r = parseRateText(`최초30분 、 무료
ㅣ 초과 10분당 ,.000원 ㅣ`);
    expect(r.values).toEqual({ freeMinutes: 30 });
  });

  it('요금과 관계없는 글이면 아무것도 채우지 않는다', () => {
    expect(parseRateText('출구는 왼쪽입니다. 감사합니다.')).toEqual({ values: {}, warnings: [] });
    expect(parseRateText('')).toEqual({ values: {}, warnings: [] });
  });

  it('범위를 벗어난 값은 버린다', () => {
    const r = parseRateText('기본 30분 99999999999원');
    expect(r.values.baseFeeWon).toBeUndefined();
  });
});

describe('parseMinutes', () => {
  it('시간과 분을 분으로 바꾼다', () => {
    expect(parseMinutes('1시간 30분')).toBe(90);
    expect(parseMinutes('2시간')).toBe(120);
    expect(parseMinutes('15분')).toBe(15);
    expect(parseMinutes('무료')).toBeNull();
  });
});

describe('mergeParsed', () => {
  it('한쪽만 읽은 칸은 채우고, 서로 다르게 읽은 칸은 비운다', () => {
    const a = { values: { freeMinutes: 30, baseMinutes: 30, baseFeeWon: 1000 }, warnings: ['하루 최대'] };
    const b = { values: { baseMinutes: 10, baseFeeWon: 500, unitMinutes: 10, unitFeeWon: 500 }, warnings: ['하루 최대'] };
    const r = mergeParsed([a, b]);
    expect(r.values).toEqual({ freeMinutes: 30, unitMinutes: 10, unitFeeWon: 500 });
    expect(r.warnings).toEqual(['하루 최대', '사진에서 서로 다르게 읽힌 칸은 비워 뒀어요. 사진을 보고 입력해 주세요.']);
  });

  it('둘 다 같은 값이면 그대로 쓴다', () => {
    const a = { values: { unitMinutes: 15, unitFeeWon: 1000 }, warnings: [] };
    expect(mergeParsed([a, { values: {}, warnings: [] }, a])).toEqual({ values: { unitMinutes: 15, unitFeeWon: 1000 }, warnings: [] });
  });
});
