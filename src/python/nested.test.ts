// 목록 안의 목록 · 튜플, match · := · 반복문 else · % 글 — 진짜 python3 와 견줌
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { Vm } from '../compiler/vm';
import { compilePython } from './compile';

function out(src: string): string[] {
  const r = compilePython(src);
  expect(r.errors).toEqual([]);
  const v = new Vm(r.rbf!);
  v.run(3e6);
  expect(v.threads.every((t) => t.done)).toBe(true);
  return v.hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => String(x.args[3]));
}
const errs = (src: string) => compilePython(src).errors.map((e) => e.text);
let py = 0;
try {
  py = Number(execFileSync('python3', ['-c', 'import sys; print(sys.version_info[1])'], { encoding: 'utf8' }));
} catch {
  /* 없음 */
}
const SAME: Record<string, string> = {
  격자: `g = [[0] * 4 for _ in range(3)]
g[1][2] = 5
g[0][-1] = 7
g[2][0] += 3
print(g)
print(g[1][2], g[0][-1], g[-1][0], len(g), len(g[0]), sum(g[0]))
for row in g:
    print(row, max(row))
for y in range(3):
    for x in range(4):
        g[y][x] = y * 10 + x
print([r[1] for r in g], [v for r in g for v in r if v % 2])
print(5 in [1, 2], [0, 1, 2, 3] in g, [9] in g, g[1] == [10, 11, 12, 13], g == [[1]], g != [])
h = [[1, 2], [3, 4]]
print(h == [[1, 2], [3, 4]], h == [[1, 2], [3, 5]])
board = [['.' for _ in range(3)] for _ in range(3)]
board[1][1] = 'X'
for r in board:
    print(''.join(r))
def wins(b, p):
    for r in b:
        if all([c == p for c in r]):
            return True
    return False
board[0] = ['O', 'O', 'O']
print(wins(board, 'X'), wins(board, 'O'))
c = [[[0, 1], [2, 3]], [[4, 5], [6, 7]]]
c[1][0][1] = 9
print(c, c[1][0][1])`,
  '안쪽 목록 바꾸기': `a = []
for i in range(4):
    a.append([])
    for j in range(i):
        a[i].append(j * i)
print(a)
a[3].insert(1, 50)
a[3].reverse()
print(a[3])
print(a[3].pop(), a[3].pop(0), a[3])
a[2].extend([7, 8, 9, 10, 11, 12])
a[2].sort(reverse=True)
del a[2][0]
a[2].remove(7)
print(a, a[2].index(8), a[2].count(0))
a[0].clear()
d = {'a': [1], 'b': []}
d['a'].append(2)
d['b'].append(5)
d['c'] = [8, 9]
d['c'][0] = 1
print(d['a'], d['b'], d['c'], len(d['c']), d)
for k, v in d.items():
    print(k, v, sum(v))
s = [{1, 2}, {3}]
s[0].add(5)
print(len(s[0]), 5 in s[0], 5 in s[1])
m = [{'x': 1}, {'x': 2}]
m[1]['x'] = 10
m[0]['y'] = 3
print(m, m[1]['x'], [p['x'] for p in m])
def add(l, v):
    l.append(v)
add(a[1], 77)
print(a[1])
b = [1.5, 2.5]
t = [b, [3]]
t[1][0] = 4.5
print(t)
w = [r[:] for r in t]
w[0][0] = 9.5
print(t, w)`,
  '튜플의 목록': `path = [(100, 0), (50, 90), (30, -45)]
for d, a in path:
    print(d, a)
path.append((1, 2))
print(path, len(path), path[1], path[1][0], path[-1])
d, a = path[2]
print(d + a, (50, 90) in path, (50, 91) in path, path.index((30, -45)), path.count((1, 2)))
names = [('kim', 3), ('lee', 1), ('park', 2)]
names.sort(key=lambda p: p[1])
print(names)
for i, (n, s) in enumerate(names):
    print(i, n, s)
print(sorted(names, key=lambda p: -p[1])[0][0], [n for n, s in names if s > 1])
seen = set()
x, y = 0, 0
for dx, dy in [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 0)]:
    x += dx
    y += dy
    if (x, y) in seen:
        print('again', x, y)
    seen.add((x, y))
print(len(seen))
cost = {(0, 0): 5, (1, 2): 7}
cost[(1, 2)] += 1
cost[3, 4] = 2
print(cost[(1, 2)], (3, 4) in cost, cost.get((9, 9), -1))
z = list(zip([1, 2, 3], 'abc'))
print(z, list(enumerate(['p', 'q'])))
dd = {'b': 2, 'a': 9}
print(sorted(dd.items(), key=lambda kv: kv[1], reverse=True))
nn = ((1, 2), (3, 4))
print(nn, nn[1][0], nn == ((1, 2), (3, 4)))
def ends(l):
    return l[0], l[-1]
p, e = ends(path)
print(p, e, ends([(1, 1)]))
q = [(0, 0)]
done = []
while q:
    x, y = q.pop(0)
    if (x, y) in done or x > 2 or y > 2:
        continue
    done.append((x, y))
    q.append((x + 1, y))
    q.append((x, y + 1))
print(len(done), done[-1])
class Map:
    def __init__(self):
        self.cells = [[0, 0], [0, 0]]
        self.log = []
    def mark(self, x, y):
        self.cells[y][x] += 1
        self.log.append((x, y))
m = Map()
m.mark(1, 0)
m.mark(1, 0)
print(m.cells, m.log)
def fill(g, x, y):
    if x < 0 or y < 0 or x > 2 or y > 2 or g[y][x]:
        return 0
    g[y][x] = 1
    return 1 + fill(g, x + 1, y) + fill(g, x - 1, y) + fill(g, x, y + 1) + fill(g, x, y - 1)
g = [[0, 1, 0], [0, 1, 0], [0, 0, 1]]
print(fill(g, 0, 0), g)`,
  '반복문 else · % · 자르기 넣기': `for n in range(2, 12):
    for k in range(2, n):
        if n % k == 0:
            break
    else:
        print(n, 'prime')
i = 0
while i < 3:
    i += 1
else:
    print('done', i)
while True:
    if i > 5:
        i += 100
        break
    i += 1
else:
    print('no')
print(i)
def find(l, x):
    for v in l:
        if v == x:
            return 'yes'
    else:
        return 'no'
print(find([1, 2], 2), find([1, 2], 3))
print('%d cm' % 12.7, '%s=%d' % ('a', 3), '%.2f%%' % 45.678, '%5d|%-5d|%05.1f' % (42, 42, 3.14159))
print('%s' % 'hi', '%3s|' % 'a', '%+d' % 5, '%03d' % 7, 7 % 4)
a = [1, 2, 3, 4, 5]
a[1:3] = [9]
print(a)
a[:2] = [0, 0, 0]
a[-1:] = []
print(a)
del a[1:3]
print(a)
a[:] = [1]
print(a)`,
  ':=': `data = [3, 8, 12, 5]
i = 0
while (v := data[i]) < 10:
    print(v)
    i += 1
if (n := len(data)) > 3 and n < 10:
    print('n', n)
def f(x):
    if (y := x * 2) > 5:
        return y
    return -y
print(f(1), f(4), v)`,
};
const NEW: Record<string, string> = {
  match: `def what(c):
    match c:
        case 0:
            return 'zero'
        case 1 | 2:
            return 'small'
        case -5:
            return 'minus'
        case n if n > 100:
            return 'big'
        case _:
            return 'other'
print(what(0), what(2), what(-5), what(500), what(50))
def go(cmd):
    match cmd:
        case ('turn', a):
            print('turn', a)
        case ('move', 0):
            print('stay')
        case (name, d):
            print(name, d)
for c in [('turn', 90), ('move', 0), ('move', 5)]:
    go(c)
match 'a' + 'b':
    case 'ab':
        print('ok')
    case _:
        print('no')
match = 3
match += 1
print(match)`,
};
describe('진짜 파이썬과 같음', () => {
  for (const [set, min] of [[SAME, 8], [NEW, 10]] as const)
    for (const [name, src] of Object.entries(set))
      it.skipIf(py < min)(name, () => {
        const real = execFileSync('python3', ['-c', src], { encoding: 'utf8' }).replace(/\n$/, '').split('\n');
        expect(out(src)).toEqual(real);
      });
});
describe('진짜 파이썬이 없어도', () => {
  it('match', () => {
    expect(out(NEW.match)).toEqual(['zero small minus big other', 'turn 90', 'stay', 'move 5', 'ok', '4']);
    expect(out(`from pybricks.parameters import Color\nc = Color.RED\nmatch c:\n    case Color.BLUE:\n        print('b')\n    case Color.RED:\n        print('r')`)).toEqual(['r']);
  });
  it('자리를 오래 써도 — 새 목록 2000개', () => {
    expect(out(`g = [[0, 0], [0, 0]]\nfor i in range(2000):\n    g[i % 2] = [i, i + 1]\nprint(g)\nl = [[]]\nfor i in range(60):\n    l[0].append(i)\nprint(len(l[0]), l[0][59])`)).toEqual(['[[1998, 1999], [1999, 2000]]', '60 59']);
  });
  it('안 되는 것은 까닭을 알려 줌', () => {
    expect(errs(`a = [[1], [2]]\na.sort()\n`)[0]).toContain('key');
    expect(errs(`d = {[1]: 2}\n`)[0]).toContain('키');
    expect(errs(`a = [(1, 2), (1, 2, 3)]\n`)[0]).toContain('튜플');
    expect(errs(`a = [(1, 2), [1, 2]]\n`)[0]).toContain('섞여');
    expect(errs(`match 3:\n    case _:\n        print(1)\n    case 2:\n        print(2)\n`)[0]).toContain('맨 뒤');
    expect(errs(`print('%d %d' % 3)\n`)[0]).toContain('%d');
    const w = compilePython(`g = [[1], [2]]\nfor r in g:\n    r.append(3)\nprint(g)\n`).warnings.map((x) => x.text);
    expect(w[0]).toContain('복사');
  });
});
