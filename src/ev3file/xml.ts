// XML 도우미 — 브라우저 내장 DOMParser (테스트는 jsdom)
import { L } from '../i18n';
export function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) throw new Error(L('XML 을 읽을 수 없어요: ', "Can't read XML: ") + (err.textContent || '').trim().slice(0, 200));
  return doc;
}

export function kids(el: Element, name?: string): Element[] {
  const out: Element[] = [];
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
  return out;
}

export function kid(el: Element, name: string): Element | undefined {
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c;
  return undefined;
}

export function find(root: Element | Document, name: string): Element | undefined {
  const all = root.getElementsByTagNameNS('*', name);
  return all[0];
}

export function findAll(root: Element | Document, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', name));
}
