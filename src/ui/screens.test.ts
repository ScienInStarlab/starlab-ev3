import { describe, expect, it } from 'vitest';
import type { Support } from '../support';
import { home } from './home';
import { unsupported } from './unsupported';

const base: Support = { hid: true, serial: true, ble: true, secure: true, saveAs: true, ok: true, browser: 'chrome' };

describe('첫 화면', () => {
  it('큰 단추 세 개 · 새 프로젝트에서 블록 / 파이썬을 고름', () => {
    const got: string[] = [];
    const el = home(base, { openFile() {}, newProject: () => got.push('blocks'), python: () => got.push('python'), connect: () => got.push('connect'), spike() {} });
    const titles = () => [...el.querySelectorAll('.action-title')].map((e) => e.textContent);
    expect(titles()).toEqual(['파일 열기', '새 프로젝트', '로봇 연결']);
    expect(el.querySelector('.action-desc')!.textContent).toContain('.py');
    (el.querySelectorAll('.action')[1] as HTMLButtonElement).click();
    expect(titles()).toEqual(['EV3', '스파이크 프라임']);
    (el.querySelectorAll('.action')[0] as HTMLButtonElement).click();
    expect(titles()).toEqual(['블록', '파이썬', 'C 언어']);
    expect((el.querySelectorAll('.action')[2] as HTMLButtonElement).disabled).toBe(true);
    expect(el.querySelector('.action-soon')!.textContent).toBe('곧 지원해요');
    (el.querySelectorAll('.action')[1] as HTMLButtonElement).click();
    expect(got).toEqual(['python']);
    (el.querySelector('.home-back button') as HTMLButtonElement).click();
    expect(titles()).toEqual(['EV3', '스파이크 프라임']);
    (el.querySelectorAll('.action')[1] as HTMLButtonElement).click();
    expect(titles()).toEqual(['워드 블록 (스크래치)', '파이썬']);
    (el.querySelector('.home-back button') as HTMLButtonElement).click();
    (el.querySelector('.home-back button') as HTMLButtonElement).click();
    expect(titles()).toEqual(['파일 열기', '새 프로젝트', '로봇 연결']);
    // 로봇 연결 → EV3 / 스파이크 고르기
    (el.querySelectorAll('.action')[2] as HTMLButtonElement).click();
    expect(titles()).toEqual(['EV3', '스파이크 프라임']);
    (el.querySelectorAll('.action')[0] as HTMLButtonElement).click();
    expect(got).toEqual(['python', 'connect']);
  });
  it('다른 이름으로 저장이 없으면 빨간 ✕ 가 아니라 회색', () => {
    const el = home({ ...base, saveAs: false }, { openFile() {}, newProject() {}, python() {}, connect() {}, spike() {} });
    expect(el.querySelectorAll('.checks .no').length).toBe(0);
    expect(el.querySelectorAll('.checks .opt').length).toBe(1);
  });
});

describe('안내 화면', () => {
  it('사파리', () => {
    const el = unsupported({ ...base, hid: false, serial: false, ok: false, browser: 'safari' });
    expect(el.querySelector('h1')!.textContent).toContain('사파리에서는');
  });
  it('크롬인데 http', () => {
    const el = unsupported({ ...base, secure: false, ok: false });
    expect(el.querySelector('h1')!.textContent).toContain('https');
  });
});
