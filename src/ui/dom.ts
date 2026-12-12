// 작은 DOM 도우미 — 프레임워크 없이 화면을 만든다.
type Attrs = Record<string, string | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

type Kid = Node | string | null | undefined | false;
/** 비우고 넣기 (replaceChildren 은 사파리 13 에 없음, null 은 건너뜀) */
export function put(el: Element, ...kids: Kid[]): void {
  el.textContent = '';
  add(el, ...kids);
}
/** 뒤에 넣기 (null 은 건너뜀) */
export function add(el: Element, ...kids: Kid[]): void {
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
}
