// @vitest-environment jsdom
// 핵심 행동을 화면에서 끝냈을 때 통계 이벤트가 정확한 이름·모양으로 한 번만 나가는지 확인한다(토스 SDK는 흉내).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { log, kv, share } = vi.hoisted(() => {
  window.ReactNativeWebView = {};
  window.scrollTo = () => {};
  return { log: vi.fn<(v: unknown) => Promise<void>>(async () => {}), kv: new Map<string, string>(), share: { createLink: vi.fn<(v: unknown) => Promise<string>>(async () => 'https://toss.test/x'), sendMessage: vi.fn<(v: unknown) => Promise<void>>(async () => {}) } };
});
vi.mock('@apps-in-toss/web-framework', () => ({
  Analytics: { log },
  Storage: { getItem: async (k: string) => kv.get(k) ?? null, setItem: async (k: string, v: string) => void kv.set(k, v), removeItem: async (k: string) => void kv.delete(k) },
  Environment: { initialURL: '' },
  Review: { request: Object.assign(async () => {}, { isSupported: () => false }) },
  Share: share,

}));

import { App } from '../src/App';
import { go, mount, tap, until } from './ui';

const event = (name: string) => ({ log_name: name, log_type: 'event', params: {} });
/** 지금까지 나간 행동 이벤트(화면 이벤트 제외) */
const events = () => log.mock.calls.map((c) => c[0] as { log_type: string }).filter((e) => e.log_type === 'event');

let unmount = () => {};
// 여러 곳에서 동시에 처음 부르면 흉내 대신 진짜 SDK가 섞이는 일이 있어 먼저 한 번 불러 둔다.
await import('@apps-in-toss/web-framework');
beforeEach(async () => {
  log.mockClear();
  unmount = await mount(App);
});
afterEach(() => unmount());

it('층을 눌러 시작하면 parking_started, 끝내면 parking_ended', async () => {
  await go('/');
  await tap('시작하기'); // 첫 진입 소개
  expect(events()).toEqual([]);
  await tap('B2');
  await until(() => events().length, '시작 이벤트');
  expect(events()).toEqual([event('parking_started')]);
  await go('/');
  await tap('차 찾았어요');
  await tap('주차 끝내기');
  await until(() => events().length >= 2, '종료 이벤트');
  expect(events()).toEqual([event('parking_started'), event('parking_ended')]);
});

it('자세히 적고 시작해도 parking_started는 한 번만 나간다', async () => {
  await go('/park/new');
  await tap('주차 시작 및 저장');
  await until(() => events().length, '시작 이벤트');
  expect(events()).toEqual([event('parking_started')]);
});
