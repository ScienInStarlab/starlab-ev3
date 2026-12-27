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

/** 작은 펼침 메뉴 — '파일 ▾' 처럼, 항목을 누르면 닫힘 (밖을 눌러도 닫힘) */
export function menu(label: string, title: string, items: [string, string, () => void][]): HTMLElement {
  const box = h('details', { class: 'menu' });
  const pop = h('div', { class: 'menu-pop', role: 'menu' });
  for (const [text, tip, f] of items)
    pop.append(h('button', { type: 'button', class: 'menu-item', role: 'menuitem', title: tip, onclick: () => { box.removeAttribute('open'); f(); } }, text));
  box.append(h('summary', { class: 'btn btn-sm btn-ghost', title }, label), pop);
  document.addEventListener('click', (e) => { if (!box.contains(e.target as Node)) box.removeAttribute('open'); });
  return box;
}

/** 오른쪽 칸 넓이 끌어 바꾸기 — 칸 왼쪽 끝을 잡고 끎, 넓이는 기억(key).
 *  매트가 열리면(window 'rw-open') 화면 반쯤으로 넓히고, 닫히면(window 'rw-close') 되돌림 */
export function sideResizer(side: HTMLElement, key: string, min = 280): HTMLElement {
  const bar = h('div', { class: 'side-drag', role: 'separator', 'aria-orientation': 'vertical', title: '↔' });
  const saved = () => +(localStorage.getItem(key) || 0);
  const setW = (w: number) => {
    side.style.width = w ? Math.round(Math.max(min, Math.min(window.innerWidth - 320, w))) + 'px' : '';
    window.dispatchEvent(new Event('resize'));
  };
  if (saved()) setW(saved());
  let wide = false;
  bar.addEventListener('pointerdown', (e: Event) => {
    const pe = e as PointerEvent;
    pe.preventDefault();
    bar.setPointerCapture(pe.pointerId);
    const right = side.getBoundingClientRect().right;
    document.documentElement.classList.add('side-dragging');
    const mv = (ev: Event) => setW(right - (ev as PointerEvent).clientX);
    const up = () => {
      bar.removeEventListener('pointermove', mv);
      document.documentElement.classList.remove('side-dragging');
      if (!wide) localStorage.setItem(key, String(side.getBoundingClientRect().width | 0));
    };
    bar.addEventListener('pointermove', mv);
    bar.addEventListener('pointerup', up, { once: true });
    bar.addEventListener('pointercancel', up, { once: true });
  });
  window.addEventListener('rw-open', () => {
    if (!side.isConnected) return;
    wide = true;
    if (side.getBoundingClientRect().width < window.innerWidth * 0.5) setW(window.innerWidth * 0.5);
  });
  window.addEventListener('rw-close', () => {
    if (!side.isConnected || !wide) return;
    wide = false;
    setW(saved());
  });
  return bar;
}
