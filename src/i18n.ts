// 화면 말 — 영어(기본) · 한국어. 문구마다 L('한국어', 'English') 로 두 말을 함께 둔다.
// 고른 말은 브라우저에 기억하고, 바꾸면 페이지를 다시 연다(모든 화면을 새 말로 다시 그림).

export type Lang = 'en' | 'ko';

const KEY = 'ev3.lang';

function initial(): Lang {
  const g = globalThis as { __EV3_LANG?: Lang; localStorage?: Storage };
  if (g.__EV3_LANG === 'en' || g.__EV3_LANG === 'ko') return g.__EV3_LANG;
  try {
    const v = g.localStorage?.getItem(KEY);
    if (v === 'en' || v === 'ko') return v;
  } catch {
    // 저장소를 못 쓰는 브라우저 — 기본값
  }
  return 'en';
}

/** 지금 화면 말 */
export let lang: Lang = initial();

/** 한국어 · 영어 중 지금 말 */
export function L(ko: string, en: string): string {
  return lang === 'ko' ? ko : en;
}

/** 말 바꾸기 — 기억하고 페이지를 다시 엶 */
export function setLang(l: Lang): void {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    // 기억 못 해도 이번엔 바꿈
  }
  lang = l;
  document.documentElement.lang = l;
  location.reload();
}

/** 시험용 — 페이지를 다시 열지 않고 말만 바꿈 */
export function setLangForTest(l: Lang): void {
  lang = l;
}
