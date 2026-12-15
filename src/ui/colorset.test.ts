// 컬러 센서 색 모음 — 체크로 여러 개, 파일 꼴 '[1,5]'
import { describe, expect, it } from 'vitest';
import { colorSetEditor, formatColorSet, parseColorSet } from './param-edit';

describe('색 모음', () => {
  it('읽기 · 쓰기', () => {
    expect(parseColorSet('[1,7]')).toEqual([1, 7]);
    expect(parseColorSet('[4;5;6]')).toEqual([4, 5, 6]);
    expect(parseColorSet('[]')).toEqual([]);
    expect(formatColorSet([5, 1, 5])).toBe('[1,5]');
    expect(formatColorSet([])).toBe('[]');
  });
  it('체크하면 값이 바뀜 — 여러 개, 거절되면 되돌림', () => {
    const got: string[] = [];
    let ok = true;
    const el = colorSetEditor('[5]', (v) => { got.push(v); return ok; });
    const cbs = [...el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(cbs.length).toBe(8);
    expect(cbs.map((c) => c.checked)).toEqual([false, false, false, false, false, true, false, false]);
    cbs[1].checked = true; cbs[1].dispatchEvent(new Event('change'));
    cbs[3].checked = true; cbs[3].dispatchEvent(new Event('change'));
    cbs[5].checked = false; cbs[5].dispatchEvent(new Event('change'));
    expect(got).toEqual(['[1,5]', '[1,3,5]', '[1,3]']);
    ok = false;
    cbs[0].checked = true; cbs[0].dispatchEvent(new Event('change'));
    expect(cbs[0].checked).toBe(false);
  });
});
