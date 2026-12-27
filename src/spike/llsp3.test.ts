import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { readLlsp3, writeLlsp3 } from './llsp3';

describe('llsp3', () => {
  it('writes a SPIKE App 3 python project and reads it back', async () => {
    const code = "from hub import light_matrix\nimport runloop\n\nasync def main():\n    light_matrix.write('한글 OK')\n\nrunloop.run(main())\n";
    const blob = await writeLlsp3('시험', code, 3);
    const buf = new Uint8Array(await blob.arrayBuffer());
    const z = await JSZip.loadAsync(buf);
    expect(Object.keys(z.files)).toEqual(['manifest.json', 'projectbody.json', 'icon.svg']);
    const m = JSON.parse(await z.file('manifest.json')!.async('string'));
    expect(m).toMatchObject({ type: 'python', appType: 'llsp3', name: '시험', slotIndex: 3 });
    expect(m.id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    const r = await readLlsp3(buf);
    expect(r).toMatchObject({ type: 'python', name: '시험', code, slot: 3, id: m.id });
  });
  it('keeps id and created date when saving again', async () => {
    const b = await writeLlsp3('a', 'x = 1', 0, { id: 'abcdefghijkl', created: '2026-01-01T00:00:00.000Z' });
    const r = await readLlsp3(new Uint8Array(await b.arrayBuffer()));
    expect(r).toMatchObject({ id: 'abcdefghijkl', created: '2026-01-01T00:00:00.000Z' });
  });
});
