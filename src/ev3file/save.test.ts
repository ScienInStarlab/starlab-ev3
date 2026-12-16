// 4-1 저장 시험 — 값만 바뀌고 나머지 글자는 그대로인지
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readProject, buildProject } from './project';
import { escAttr, packBytes, setAttrInText, setParam, startTags } from './save';
import { walkBlocks } from './program';
import { filesForSave } from './prune';
import { parseXml } from './xml';

const XML = `﻿<?xml version="1.0" encoding="utf-8"?>
<!-- <Fake A="1"> -->
<Root>
  <A x='1' y="a>b"/>
  <![CDATA[<B ConfiguredValue="no">]]>
  <B ConfiguredValue="50"><T Id="Speed"/></B>
  <B ConfiguredValue="&lt;x&gt;"/>
</Root>`;

describe('원본 글 고치기', () => {
  const body = XML.slice(1);
  const doc = parseXml(body);
  it('시작 태그 순서 = DOM 문서 순서', () => {
    const tags = startTags(body);
    expect(tags.length).toBe(doc.getElementsByTagName('*').length);
    expect(body.slice(tags[1], tags[1] + 2)).toBe('<A');
  });
  it('그 속성 값만 바뀜', () => {
    const b = doc.getElementsByTagName('B');
    const out = setAttrInText(body, b[0], 'ConfiguredValue', '-30');
    expect(out).toBe(body.replace('ConfiguredValue="50"', 'ConfiguredValue="-30"'));
    const out2 = setAttrInText(body, b[1], 'ConfiguredValue', 'a<b & "c"');
    expect(out2).toContain('ConfiguredValue="a&lt;b &amp; &quot;c&quot;"/>');
    expect(parseXml(out2).getElementsByTagName('B')[1].getAttribute('ConfiguredValue')).toBe('a<b & "c"');
  });
  it('속성이 없으면 넣음', () => {
    const a = doc.getElementsByTagName('A')[0];
    expect(setAttrInText(body, a, 'ConfiguredValue', '1')).toContain(`<A ConfiguredValue="1" x='1' y="a>b"/>`);
  });
  it('이스케이프', () => expect(escAttr('<&>"')).toBe('&lt;&amp;&gt;&quot;'));
});

const DIR = process.env.EV3_FIXTURES;
function* walk(d: string): Generator<string> {
  for (const f of readdirSync(d).sort()) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.ev3$/i.test(f)) yield p;
  }
}

describe.skipIf(!DIR)('EV3_FIXTURES — 모든 값 바꿔 저장하고 다시 읽기', () => {
  it('바꾼 값만 달라지고, 다시 열면 그대로 보임', async () => {
    let n = 0;
    for (const f of walk(DIR!)) {
      const p = await readProject(readFileSync(f), f);
      // 아무것도 안 바꾸고 저장 → 안 쓰는 그림 · 소리만 빠지고(그 줄을 지운 lvprojx 빼고) 나머지는 바이트까지 같음
      const same = await readProject(await packBytes(p), f);
      const drop = new Set(filesForSave(p).dropped);
      for (const [k, v] of p.files) {
        if (drop.has(k)) expect(same.files.has(k), `${f} ${k}`).toBe(false);
        else if (!(drop.size && k === 'Project.lvprojx')) expect(Buffer.compare(Buffer.from(same.files.get(k)!), Buffer.from(v)), `${f} ${k}`).toBe(0);
      }
      for (const e of p.programs) {
        if (!e.program) continue;
        const before = new Map<string, string | undefined>();
        let i = 0;
        for (const b of walkBlocks(e.program.root))
          for (const t of b.terms)
            if (t.param && t.value !== undefined && !t.wire) {
              const v = `${t.value}~${i++}`;
              setParam(p, e, t, v);
              before.set(`${b.id}/${t.id}/${i}`, v);
              n++;
            }
        // 다시 읽어 같은 차례의 값이 모두 바뀐 값인지
        const again = buildProject(p.files, f).programs.find((x) => x.file === e.file)!;
        const got: string[] = [];
        for (const b of walkBlocks(again.program!.root)) for (const t of b.terms) if (t.param && t.value !== undefined && !t.wire && /~\d+$/.test(t.value)) got.push(t.value);
        expect(got, `${f} ${e.file}`).toEqual([...before.values()]);
      }
    }
    expect(n).toBeGreaterThan(1000);
  }, 300000);
});
