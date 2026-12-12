import { describe, expect, it } from 'vitest';
import { detectBrowser, detectSupport } from './support';

const UA = {
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
};

const nav = (ua: string, extra: object = {}) => ({ userAgent: ua, ...extra }) as unknown as Navigator;

describe('detectBrowser', () => {
  it('브라우저 이름을 알아본다', () => {
    expect(detectBrowser(UA.chrome)).toBe('chrome');
    expect(detectBrowser(UA.edge)).toBe('edge');
    expect(detectBrowser(UA.safari)).toBe('safari');
    expect(detectBrowser(UA.firefox)).toBe('firefox');
    expect(detectBrowser('')).toBe('other');
  });
});

describe('detectSupport', () => {
  it('크롬 + https 면 통과', () => {
    const s = detectSupport(nav(UA.chrome, { hid: {}, serial: {} }), { isSecureContext: true, showSaveFilePicker: () => 0 });
    expect(s).toMatchObject({ hid: true, serial: true, secure: true, saveAs: true, ok: true, browser: 'chrome' });
  });
  it('사파리는 hid · serial 이 없어 통과 못 함', () => {
    const s = detectSupport(nav(UA.safari), { isSecureContext: true });
    expect(s.ok).toBe(false);
    expect(s.hid).toBe(false);
    expect(s.serial).toBe(false);
  });
  it('http 주소면 크롬이어도 통과 못 함', () => {
    const s = detectSupport(nav(UA.chrome, { hid: {}, serial: {} }), { isSecureContext: false });
    expect(s.ok).toBe(false);
  });
});
