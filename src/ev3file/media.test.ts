// 그림 · 소리 파일 넣기 — 프로젝트에 넣고 블록에서 쓰면 브릭에 함께 보냄, 저장 · 다시 열어도 그대로
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../compiler/compile';
import { insertAfter, lastInChain } from './edit';
import { readProject } from './project';
import { packBytes, setParam } from './save';
import { addMediaFile, newProject } from './template';
import { mediaKindOf } from '../media/library';

describe('그림 · 소리 파일', () => {
  it('넣고 블록에서 고르면 함께 보냄', async () => {
    const proj = newProject();
    const e = proj.programs[0];
    const d = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'DisplayFile.vix' });
    const s = insertAfter(proj, e, e.program!.root.nodes.find((n) => n.id === d)!, { kind: 'block', vix: 'PlaySoundFile.vix' });
    const img = new Uint8Array([8, 2, 0xff, 0x81]);
    const snd = new Uint8Array([1, 0, 0, 4, 0x1f, 0x40, 0, 0, 128, 200, 60, 128]);
    expect(addMediaFile(proj, 'Smile.rgf', img)).toBe('Smile.rgf');
    expect(addMediaFile(proj, 'smile.rgf', img)).toBe('Smile.rgf'); // 같은 이름은 한 번만
    addMediaFile(proj, 'Hi there.rsf', snd);
    expect(() => addMediaFile(proj, 'x.png', img)).toThrow();
    const blk = (id: string) => e.program!.root.nodes.find((n) => n.id === id) as any;
    setParam(proj, e, blk(d).terms.find((t: any) => t.id === 'Filename'), 'Smile');
    setParam(proj, e, blk(s).terms.find((t: any) => t.id === 'Name'), 'Hi there');
    const r = compileProgram(proj, e.file);
    expect(r.errors.map((x) => x.text)).toEqual([]);
    expect([...r.files].sort()).toEqual(['Hi there.rsf', 'Smile.rgf']);
    const re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.images).toEqual(['Smile.rgf']);
    expect(re.sounds).toEqual(['Hi there.rsf']);
    expect(re.files.get('Smile.rgf')).toEqual(img);
    const lv = new TextDecoder().decode(re.files.get('Project.lvprojx')!);
    expect(lv).toContain('Name="Smile\\.rgf"');
    expect(lv).toContain('Name="Hi\\ there\\.rsf"');
    expect(lv).toContain('<RelativeStoragePath>Hi there.rsf</RelativeStoragePath>');
  });
  it('저장할 때 안 쓰는 그림 · 소리는 뺌', async () => {
    const proj = newProject();
    const e = proj.programs[0];
    const d = insertAfter(proj, e, lastInChain(e.program!)!, { kind: 'block', vix: 'DisplayFile.vix' });
    const img = new Uint8Array([8, 2, 0xff, 0x81]);
    addMediaFile(proj, 'Smile.rgf', img);
    addMediaFile(proj, 'Neutral.rgf', img); // 화면 표시 블록의 기본값
    addMediaFile(proj, 'Unused one.rgf', img);
    addMediaFile(proj, 'Hi.rsf', new Uint8Array([1, 0, 0, 0, 0x1f, 0x40, 0, 0]));
    let re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.images).toEqual(['Neutral.rgf']);
    expect(re.sounds).toEqual([]);
    const lv = new TextDecoder().decode(re.files.get('Project.lvprojx')!);
    expect(lv).toContain('Name="Neutral\\.rgf"');
    expect(lv).not.toContain('Unused');
    expect(lv).not.toContain('Hi\\.rsf');
    expect(lv).not.toContain('Smile');
    // 프로젝트 안에는 남아 있어 다시 고르면 저장됨
    expect(proj.images).toContain('Smile.rgf');
    const blk = e.program!.root.nodes.find((n) => n.id === d) as any;
    setParam(proj, e, blk.terms.find((t: any) => t.id === 'Filename'), 'smile');
    re = await readProject(await packBytes(proj), proj.fileName);
    expect(re.images).toEqual(['Smile.rgf']);
  });
  it('파일 종류', () => {
    expect(mediaKindOf('Eyes/Angry.RGF')).toBe('rgf');
    expect(mediaKindOf('Hello.rsf')).toBe('rsf');
    expect(mediaKindOf('a.wav')).toBeNull();
  });
});
