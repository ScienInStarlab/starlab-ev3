// 자동 완성 — 내가 만든 class · 사전
import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { complete } from './view';

/** | 자리에서 나오는 이름들 */
function at(src: string): string[] {
  const pos = src.indexOf('|');
  const r = complete(new CompletionContext(EditorState.create({ doc: src.replace('|', '') }), pos, true));
  return r ? r.options.map((o) => o.label) : [];
}
const CLS = `class Arm:
    def __init__(self, port):
        self.motor = Motor(port)
        self.log = {}
    def up(self):
        self.count = 1
class Claw(Arm):
    def grab(self):
        pass
`;
describe('자동 완성', () => {
  it('객체의 메서드 · 칸 — 물려받은 것까지', () => {
    expect(at(CLS + 'a = Arm(Port.A)\na.|')).toEqual(['motor', 'log', 'up', 'count']);
    expect(at(CLS + 'c = Claw(Port.A)\nc.|')).toEqual(['motor', 'log', 'up', 'count', 'grab']);
  });
  it('self. · self.모터.', () => {
    expect(at(CLS + '    def go(self):\n        self.|')).toContain('grab');
    expect(at(CLS + '    def go(self):\n        self.motor.|')).toContain('run_angle');
    expect(at(CLS + '    def go(self):\n        self.log.|')).toContain('items');
  });
  it('사전 · 목록', () => {
    expect(at(`d = {'a': 1}\nd.|`)).toEqual(['get', 'keys', 'values', 'items', 'pop', 'update', 'clear']);
    expect(at(`s = {'a:', 'b'}\ns.|`)).toEqual(['add', 'remove', 'discard', 'update', 'clear']);
    expect(at('s = set()\ns.|')).toContain('add');
    expect(at('s = {}\ns.|')).toContain('items');
    expect(at('a = []\na.|')).toContain('append');
    expect(at("s = 'go 1'\ns.|")).toContain('split');
  });
});
