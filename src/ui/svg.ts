// SVG 요소 만들기
const NS = 'http://www.w3.org/2000/svg';
type A = Record<string, string | number | undefined>;
export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: A = {}, ...kids: (Node | string | null | undefined)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v));
  for (const c of kids) if (c !== null && c !== undefined) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}
