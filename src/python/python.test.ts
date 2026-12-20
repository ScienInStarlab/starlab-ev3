// 파이썬 → .rbf — 시험 VM 으로 돌려 화면에 찍힌 줄을 봄. 계산 · 흐름은 컴퓨터의 진짜 python3 와도 견줌(없으면 건너뜀).
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { disasm } from '../compiler/disasm';
import { Vm, type VmIo } from '../compiler/vm';
import { compilePython } from './compile';

function vm(src: string, io?: Partial<VmIo>): Vm {
  const r = compilePython(src);
  expect(r.errors).toEqual([]);
  const v = new Vm(r.rbf!);
  if (io) v.io = { hw: () => undefined, ...io };
  v.run(3e6);
  expect(v.threads.every((t) => t.done)).toBe(true);
  return v;
}
/** print 로 찍힌 줄 */
function out(src: string, io?: Partial<VmIo>): string[] {
  return vm(src, io).hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => String(x.args[3]));
}
function errs(src: string): string[] {
  return compilePython(src).errors.map((e) => `${e.line}: ${e.text}`);
}
const HEAD = `from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, TouchSensor, ColorSensor, UltrasonicSensor, GyroSensor, InfraredSensor
from pybricks.parameters import Port, Stop, Direction, Button, Color
from pybricks.tools import wait, StopWatch
from pybricks.robotics import DriveBase
ev3 = EV3Brick()
`;

let py = false;
try {
  execFileSync('python3', ['-c', 'print(1)']);
  py = true;
} catch {
  /* 없음 */
}

const SAME: Record<string, string> = {
  '값 여러 개 돌려주기 · 튜플': `def polar(x, y):
    return x * x + y * y, x > y
def info(n):
    if n > 2:
        return 'big', n, 1.5
    return 'small', n, 0.5
def swap(a, b):
    return b, a
def turn(a, b):
    return b, a
d, ok = polar(3, 2)
print(d, ok)
name, n, f = info(5)
print(name, n, f, info(1))
a, b = swap(1, 2)
a, b = swap(a, b)
print(a, b, turn('x', 'y'))
r = info(3)
print(r, r[0], r[-1] + 1, len(r), r == info(3), r != info(1))
p = (1, 2, 3)
i = 1
print(p, p[i], p[0], sum(p), max(p), 2 in p, 5 in p, (7,), p + (4, 5), p[1:] == (2, 3), p[::-1], p[-2:], p[:-5], p[5:0:-1], p[::2], (1, 'a') * 2, 2 * (1,))
for k in (4, 5):
    print(k)
x, y = 'ab'
print(x, y, p.index(3), p.count(1), sorted((3, 1, 2)), list(p))
c = (1, 2) if i else (3, 4)
print(c)
class Pos:
    def __init__(self):
        self.at = (0, 0)
    def move(self, dx, dy):
        x, y = self.at
        self.at = (x + dx, y + dy)
        return self.at
q = Pos()
q.move(1, 2)
print(q.move(3, 4), q.at[0])
def fibs(n):
    if n == 0:
        return 0, 1
    a, b = fibs(n - 1)
    return b, a + b
print(fibs(10), fibs(10)[0])
def mm(v):
    return min(v), max(v)
lo, hi = mm([3, 1, 2])
print(lo, hi)
u = [1, 2]
w = [3, 4]
u, w = w, u
print(u, w)
for name, t in [('a', 1), ('b', 2)]:
    print(name, t)
`,
  'enumerate · zip · reversed': `names = ['go', 'left', 'stop']
times = [100, 250, 5]
for i, n in enumerate(names):
    print(i, n)
for i, n in enumerate(names, 1):
    if i == 2:
        continue
    print(i, n)
for n, t in zip(names, times):
    print(n, t)
for i, (n, t) in enumerate(zip(names, times), start=5):
    print(i, n, t)
for a, b, c in zip('abc', range(10, 0, -3), [True, False, True]):
    print(a, b, c)
for x in reversed(times):
    print(x)
for x in reversed(range(2, 11, 3)):
    print(x)
for x in reversed(range(9, 0, -4)):
    print(x)
for x in reversed(range(3, 3)):
    print('no')
for ch in reversed('abc'):
    print(ch)
print(list(reversed(times)), [i * t for i, t in enumerate(times)], [n + str(t) for n, t in zip(names, times)])
d = dict(zip(names, times))
print(d, {n: i for i, n in enumerate(names)})
for p in enumerate('xy'):
    print(p)
for i, (k, v) in enumerate(d.items()):
    print(i, k, v)
for kv in d.items():
    print(kv[0], kv[1])
def two():
    return [1, 2]
for g in two():
    for h in two():
        print(g, h)
for g in [n + 1 for n in two()]:
    z = [0 for n in two()]
    print(g, z)
m = 0
for i, x in enumerate(times):
    for j, y in enumerate(times):
        m += i * j
print(m)
`,
  'map · filter': `print(list(map(int, ['1', '23', '-4'])), list(map(str, [1, 2])), sum(map(int, '1 2 3'.split())))
def sq(x):
    return x * x
print(list(map(sq, range(4))), list(map(lambda a, b: a * b, [1, 2], [3, 4])), list(filter(lambda v: v > 1, [1, 2, 3])), list(filter(None, [0, 1, 2])))
for v in map(sq, [5, 6]):
    print(v)
a, b = map(int, '12,34'.split(','))
print(a + b, all([1, 1]), all([1, 0]), any([0, 0]), all(v > 0 for v in [1, 2]))
`,
  '목록 명령': `a = [1, 2, 3]
a.insert(0, 9)
a.insert(2, 8)
a.insert(100, 7)
a.insert(-1, 6)
a.insert(-50, 5)
print(a, a.index(8), a.count(3), a.count(100))
a.remove(8)
a.reverse()
print(a)
b = a.copy()
b.append(1)
print(a == b, a != b, a == a[:], a == [7, 6, 3, 2, 1, 9, 5], [] == [], a == [])
a.extend([4, 4])
a.extend(range(2))
a.extend((8, 8))
print(a, a.count(4))
w = ['b', 'a']
w.insert(1, 'c')
w.extend(['d'])
w.extend('ef')
print(w, w.index('a'), w == ['b', 'c', 'a', 'd', 'e', 'f'], w != w)
w.reverse()
w.remove('a')
print(w)
e = []
e.insert(0, 'x')
print(e, [0] * 3, [1, 2] * 2, 2 * [5], a[:2] * 2, [0] * -1, ['a', 'b'] * 2, (1, 2) == (1, 2), (1, 2) == [1, 2])
n = 3
z = [0] * n
z[1] = 4
print(z, [n] * n)
one = [5]
one.reverse()
print(one, (0,) * 2 == (0, 0))
`,
  '글자 명령': `s = '  Go Left 90  '
print(s.strip() + '|', s.lstrip() + '|', s.rstrip() + '|', 'xxaxx'.strip('x'), '..a,'.rstrip(',.'))
t = s.strip()
print(t.upper(), t.lower(), t.split(), t.split(' '), t.replace('Left', 'R'), t.replace('o', ''), t.find('Left'), t.find('zz'), t.count('e'), 'aaaa'.count('aa'))
print('a,b,,c'.split(','), ''.split(), ''.split(','), 'a--b'.split('--'), '   '.split())
print(', '.join(['x', 'y', 'z']), ''.join(['a', 'b']), '-'.join('abc'), '+'.join([str(n) for n in range(4)]), '/'.join([]) + '.', '-'.join(['q']))
print(t.startswith('Go'), t.startswith('go'), t.endswith('90'), t.endswith('longer than the text'), '12'.isdigit(), '1a'.isdigit(), ''.isdigit(), 'aZ'.isalpha(), 'a1'.isalpha())
print('Left' in t, 'x' in t, 'x' not in t, '' in t)
for c in 'abc':
    print(c, c.upper())
n = 0
for c in t:
    if c in 'aeiou':
        n += 1
print(n, [c for c in 'hey'], list('ab'), len(set('hello')))
k = 3
print('-' * 5, 'ab' * k, k * '.', 'x' * 0 + '|', '=' * (k - 5) + '|')
line = 'left 90'
cmd, num = line.split()
print(cmd, int(num) + 1)
w = t
w = w.replace('G', 'N').lower()
print(w, t.upper().lower().strip().split()[1])
print('7'.zfill(3), '-7'.zfill(4), 'ab'.ljust(4) + '|', 'ab'.rjust(4), 'ab'.center(5) + '|', 'abc'.center(6, '*'), 'abc'.center(8, '*'), 'ab'.center(7, '*'))
calls = 0
def get():
    global calls
    calls += 1
    return ' A b '
print(get().strip().lower().split(), calls)
for c in w:
    w = 'changed'
    print(c)
    if c == 'o':
        break
`,
  '너비 · 0 채우기 · format': `n = 7
m = -42
f = 3.14159
s = 'go'
print(f'{n:03d}|{n:03}|{n:3}|{n:3d}|{n:<3}|{n:>3}|{n:^4}|{m:05d}|{m:<5}|{m:6}|{n:d}')
print(f'{s:5}|{s:>5}|{s:^5}|{s:*^7}|{s:-<4}|{s:1}|{s:s}')
print(f'{f:.2f}|{f:6.1f}|{f:06.2f}|{f:<6.1f}|{-f:07.2f}|{n:+d}|{m:+d}|{f:+.1f}|{0:+d}|{n:+04d}|{0.25:.0%}|{0.125:6.1%}')
print(f'{5:>4}|{"a":>3}|{1.5:>6}|{True:3}|{n:0>4}|{n:_>4}')
print('{} {}'.format(n, s), '{1} {0}'.format('a', 'b'), '{x:.1f}{{}} {y}'.format(x=f, y='k'), '{:>4}|{:<4}|'.format(n, s))
for i in range(8, 12):
    print(f'{i:02d}:{i * 5:02d}')
`,
  '새 문법 섞어 쓰기': `def title(s):
    return ' '.join([w[0].upper() + w[1:].lower() for w in s.split()])
print(title('hello bIG robot'), title(''))
def parse(line):
    cmd, value = line.split(':')
    return cmd.strip(), int(value)
total = 0
for line in 'left : 90;go:100;right: -45'.split(';'):
    cmd, v = parse(line)
    total += v
    print(f'{cmd:<6}{v:>5}', cmd.upper() in ['LEFT', 'GO'])
print(total)
def walk(s, n):
    r = ''
    for i, c in enumerate(s):
        if n > 0:
            r += walk(s[:i], n - 1) + c
        else:
            r += c.upper()
    return r
print(walk('abc', 2))
def perms(a, k):
    if k == len(a):
        return 1, sum(a)
    n, t = 0, 0
    for i in range(k, len(a)):
        a[k], a[i] = a[i], a[k]
        x, y = perms(a, k + 1)
        n += x
        t += y
        a[k], a[i] = a[i], a[k]
    return n, t
print(perms([1, 2, 3], 0))
class Log:
    def __init__(self):
        self.names = []
        self.best = ('none', 0)
    def add(self, name, score):
        if name in self.names:
            self.names.remove(name)
        self.names.insert(0, name)
        if score > self.best[1]:
            self.best = (name, score)
        return len(self.names), self.best[0]
log = Log()
for name, score in zip(['a', 'b', 'a'], [5, 9, 7]):
    n, best = log.add(name, score)
    print(n, best, log.names)
a = [1, 2]
a += [3]
a.extend(a)
a *= 2
print(a, len(a), a[0:6] == a[6:], 'same' if a == [1] else 'not')
s = 'x'
s *= 4
s += '-' * 2
print(s, s.count('x') * 2, s.replace('x', 'xy'), s.replace('', '') == s)
def edge(v, lo=0, hi=10):
    if v < lo or v > hi:
        return v, False
    return v, True
vals = [edge(n)[0] for n in [-1, 5, 11] if edge(n)[1]]
print(vals, [x if ok else -x for x, ok in zip([1, 2], [True, False])])
for i, w in enumerate('one two'.split()):
    for j, c in enumerate(w):
        if j == i:
            print(i, j, c)
        if j > 1:
            break
words = 'the cat the dog'.split()
count = {}
for w in words:
    count[w] = count.get(w, 0) + 1
print(count, sorted(words, key=len), sorted([3, -5, 1], key=abs, reverse=True), words.count('the'))
grid = '#..#'
print([i for i, c in enumerate(grid) if c == '#'], grid.find('..'), grid[::-1].replace('#', '1').replace('.', '0'))
def pick(flag):
    return (1, 'x') if flag else (2, 'y')
n, t = pick(False)
print(n, t, pick(True))
b = None
print('done'.center(10, '=') + '>')
`,
  '재귀 — 숫자': `def fact(n):
    if n <= 1:
        return 1
    return n * fact(n - 1)
def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)
def gcd(a, b):
    if b == 0:
        return a
    return gcd(b, a % b)
def power(x, n):
    if n == 0:
        return 1.0
    half = power(x, n // 2)
    if n % 2:
        return half * half * x
    return half * half
def ack(m, n):
    if m == 0:
        return n + 1
    if n == 0:
        return ack(m - 1, 1)
    return ack(m - 1, ack(m, n - 1))
def big(n):
    if n == 0:
        return 2000000011
    return big(n - 1) + n
def deep(n):
    if n == 0:
        return 0
    return 1 + deep(n - 1)
print(2000000011, str(-5 - fact(12)))
print(fact(5), fact(12), fib(15), gcd(84, 36))
print(power(2, 10), power(1.5, 3), ack(2, 3), big(3), deep(900))
moves = 0
def hanoi(n, a, b, c):
    global moves
    if n == 0:
        return
    hanoi(n - 1, a, c, b)
    moves += 1
    if n == 3:
        print(n, a + '->' + b)
    hanoi(n - 1, c, b, a)
hanoi(5, 'A', 'B', 'C')
print(moves)
f = lambda n: 0 if n == 0 else n + f(n - 1)
print(f(10))
def tree(n, flag=True):
    total = 0
    if n == 0:
        return 1 if flag else 0
    for i in range(n):
        x = i * 0.5
        total += tree(n - 1, i % 2 == 0)
        if x != i * 0.5:
            print('bad')
    k = 2
    while k > 0:
        k -= 1
        total += tree(n - 1, not flag)
    return total
print(tree(4), tree(3, False))
def odd(n):
    return n > 0 and not odd(n - 1)
print(odd(7), odd(8), max(fact(3), fib(6)), fact(fact(3)))
def cost(a, b=2, c=3):
    if a == 0:
        return b * 10 + c
    return cost(a - 1, c=b, b=c) + (cost(0) if a == 2 else 0)
print(cost(3), cost(2, 5))
`,
  '재귀 — 글자 · 목록 · 안쪽 함수 · 메서드': `def rev(s):
    if len(s) == 0:
        return ''
    return rev(s[1:]) + s[0]
def binary(n):
    if n < 2:
        return str(n)
    return binary(n // 2) + str(n % 2)
def down(name, n):
    tag = name + str(n)
    if n > 0:
        down(name + '.', n - 1)
    print(tag, name)
print(rev('robot'), binary(10))
down('x', 2)
def total(l):
    if not l:
        return 0
    return l[0] + total(l[1:])
def search(l, x, lo, hi):
    if lo > hi:
        return -1
    mid = (lo + hi) // 2
    if l[mid] == x:
        return mid
    if l[mid] < x:
        return search(l, x, mid + 1, hi)
    return search(l, x, lo, mid - 1)
def quick(l):
    if len(l) < 2:
        return l
    p = l[0]
    a = [x for x in l[1:] if x < p]
    b = [x for x in l[1:] if x >= p]
    return quick(a) + [p] + quick(b)
def sort_in(l, lo, hi):
    if lo >= hi:
        return
    i = lo
    for j in range(lo, hi):
        if l[j] < l[hi]:
            l[i], l[j] = l[j], l[i]
            i += 1
    l[i], l[hi] = l[hi], l[i]
    sort_in(l, lo, i - 1)
    sort_in(l, i + 1, hi)
def add_all(n):
    mine = [n]
    for x in [1, 2]:
        if n > 0:
            mine.append(add_all(n - 1))
        mine.append(x)
    return sum(mine)
print(total([1, 2, 3, 4]), search([1, 3, 5, 7, 9], 7, 0, 4), search([1, 3], 4, 0, 1))
print(quick([5, 2, 8, 1, 9, 2]), quick([]))
q = [3, 1, 2, 9, 0]
sort_in(q, 0, 4)
print(q, add_all(3))
def perms(n):
    count = 0
    now = []
    def go():
        nonlocal count
        if len(now) == n:
            count += 1
            if count < 4:
                print(now)
            return
        for i in range(n):
            if i not in now:
                now.append(i)
                go()
                now.pop()
    go()
    return count
print(perms(3), perms(4))
class Tree:
    def __init__(self):
        self.seen = 0
    def walk(self, n):
        self.seen += 1
        if n == 0:
            return 1
        left = self.walk(n - 1)
        return left + self.walk(n - 1)
t = Tree()
print(t.walk(4), t.seen)
memo = {0: 0, 1: 1}
def fib(n):
    if n not in memo:
        memo[n] = fib(n - 1) + fib(n - 2)
    return memo[n]
print(fib(30), len(memo))
`,
  '함수 안의 함수': `x = 1
def outer(a):
    x = 10
    l = [a]
    def add(b, c=2):
        return a + b + c + x
    def push(v):
        l.append(v)
        def deep():
            return len(l) + x
        return deep()
    print(add(1), add(1, 5), push(7), l)
    x = 20
    return add(0)
print(outer(3), outer(100), x)
def count():
    n = 0
    s = ''
    def up(k=1):
        nonlocal n, s
        n += k
        s += 'x'
        def twice():
            nonlocal n
            n *= 2
        if n > 4:
            twice()
    for i in range(4):
        up()
    up(3)
    print(n, s)
count()
count()
def same():
    def add(a):
        return a * 100
    return add(2)
def other():
    def add(a, b):
        return a - b
    return add(2, 1)
print(same(), other())
def g():
    global x
    def h():
        return x + 1
    x = 50
    return h()
print(g(), x)
def total(l):
    t = 0
    def each(v):
        nonlocal t
        t += v
    for v in l:
        each(v)
    return t
print(total([1, 2, 3]), total([4]))
def far(l, to):
    def d(v):
        return abs(v - to)
    return sorted(l, key=d)
print(far([1, 5, 9], 8), far([1, 5, 9], 0))
`,
  '함수를 돌려주는 함수': `def times(k):
    def f(x):
        return x * k
    return f
a = times(2)
b = times(10)
print(a(3), b(3), a(4), times(5)(6))
def counter(start=0):
    n = start
    def step():
        nonlocal n
        n += 1
        return n
    return step
c = counter()
d = counter(100)
print(c(), c(), d(), c(), d())
def power(k):
    return lambda x: x ** k
sq = power(2)
cu = power(3)
print(sq(5), cu(5), sq(6))
def both(k):
    u = times(k)
    v = times(k + 1)
    def f(x):
        return u(x) + v(x)
    return f
p = both(1)
q = both(10)
print(p(2), q(2), p(3))
def pick(l, n):
    f = lambda v: abs(v - n)
    return f
print(sorted([1, 5, 9], key=pick([], 6)))
class Gain:
    def __init__(self, k):
        self.k = k
        def show():
            return self.k * 2
        self.two = show()
    def make(self, add):
        def f(x):
            return x * self.k + add
        return f
g1 = Gain(2)
g2 = Gain(3)
f1 = g1.make(1)
f2 = g2.make(1)
f3 = g1.make(5)
g1.k = 4
print(f1(10), f2(10), f3(10), g1.two, g2.two)
n = 5
def late(x=n, y=n + 1):
    return x + y
n = 100
print(late(), late(1))
def loop():
    n = 1
    def f(n=n):
        return n
    n = 9
    return f() + n
print(loop())
m = 3
h = lambda v, m=m: v * m
m = 7
print(h(2), h(2, 5))
`,
  '집합': `s = {3, 1, 3}
s.add(2)
s.add(1)
print(len(s), 2 in s, 9 in s, 9 not in s, sorted(s), sum(s), max(s))
s.remove(3)
s.discard(77)
print(sorted(s), bool(s))
a = {1, 2, 3, 4}
b = {3, 4, 5}
print(sorted(a | b), sorted(a & b), sorted(a - b), sorted(a ^ b))
print(a == {4, 3, 2, 1}, a != b, {3, 4} <= a, a <= a, a < a, a >= b, a > {1})
a |= {10}
a -= {1, 2}
print(sorted(a), a == b)
e = set()
print(e, len(e), bool(e), {5}, {'x'})
e.update([7, 7, 8])
e.update(range(2))
e.update({8, 9})
print(sorted(e))
e.clear()
print(e)
w = {'red', 'blue', 'red'}
w.add('gre' + 'en')
w.add('green')
print(len(w), 'green' in w, 'pink' in w)
n = 0
for x in w:
    n += len(x)
print(n, sorted(w, key=lambda t: len(t)))
print(len(set([1, 1, 2])), sorted(set(range(4))), len({k % 3 for k in range(10)}), len(set(w)))
d = {'p': 1, 'q': 2}
print(sorted([d[k] for k in set(d)]), any({0}), 4 in {1, 4})
def mark(t, v):
    t.add(v)
    return len(t)
print(mark(b, 99), mark(b, 99), 99 in b)
class Seen:
    def __init__(self):
        self.s = set()
    def see(self, c):
        new = c not in self.s
        self.s.add(c)
        return new
k = Seen()
print(k.see('a'), k.see('b'), k.see('a'), len(k.s))
`,
  '객체 — 동시에 도는 일마다 따로 · 밖의 것은 함께': `from threading import Thread
import time
class Sum:
    def __init__(self, n):
        self.n = n
        self.t = 0
    def add(self, k):
        self.t += k * self.n
class Holder:
    def __init__(self):
        self.s = Sum(1)
        self.r = {}
h = Holder()
out = [0, 0, 0]
def job(i, n):
    s = Sum(n)
    for k in range(6):
        s.add(k)
        time.sleep(0.003)
    out[i] = s.t
def one():
    h.s.add(5)
    h.r['done'] = 1
a = Thread(target=job, args=(0, 1))
b = Thread(target=job, args=(1, 10))
c = Thread(target=one)
d = Thread(target=h.s.add, args=(2,))
a.start()
b.start()
job(2, 100)
a.join()
b.join()
c.start()
c.join()
d.start()
d.join()
print(out, h.s.t, h.r)
g = h.s
print(g == h.s, g is not None, h == h, g.n)
`,
  '사전': `d = {'left': 90, 'right': -90}
print(d, len(d), d['left'], 'right' in d, 'up' in d, 'up' not in d)
d['up'] = 5
d['left'] += 10
d['left'] = d['left'] * 2
print(d)
for k in d:
    print(k, d[k])
for k, v in d.items():
    print(k + ':', v)
print(d.get('up', 0), d.get('zz', -1), d.get('zz', 7) + 1)
print(d.pop('right'), d)
print(d.pop('none', 99))
del d['up']
print(d, bool(d))
d.clear()
print(d, bool(d), len(d))
d['a'] = 1
d.update({'b': 2, 'a': 3})
print(list(d.keys()), list(d.values()), sum(d.values()), max(d.values()))
print(list(d))
`,
  '사전 — 숫자 키 · 글자 값 · 실수 · 참거짓': `names = {1: 'one', 2: 'two', 30: 'thirty'}
n = 2
print(names[n], names[30], names)
names[n] = names[1] + '!'
print(names[2], len(names[2]), names.get(5, 'none'), names.get(30, 'none'))
speed = {'slow': 1.5, 'fast': 2}
speed['mid'] = 1.75
print(speed['mid'], speed['slow'] * 2)
seen = {}
for x in [3, 1, 3, 3, 2, 1]:
    if x in seen:
        seen[x] += 1
    else:
        seen[x] = 1
print(seen)
for k in sorted(seen):
    print(k, seen[k])
on = {'a': True, 'b': False}
for m in on:
    if on[m]:
        print(m)
e = dict()
for c in ['x', 'y', 'x']:
    e[c] = e.get(c, 0) + 1
print(e)
`,
  '사전 — 한 줄 · 함수 · 쌓은 글자 키': `sq = {x: x * x for x in range(5) if x != 2}
print(sq)
up = {k: v + 1 for k, v in sq.items() if v}
print(up, [k for k in up], [v for v in up.values()])
def add(d, k, n):
    d[k] = d.get(k, 0) + n
    return len(d)
t = {}
for i in range(3):
    add(t, 'k' + str(i), i)
    add(t, 'k' + str(i), 10)
print(t)
print(add(t, 'k1', 5), t['k1'])
def total(d):
    s = 0
    for k, v in d.items():
        s += v
    return s
print(total(t), total({'q': 1, 'r': 2}))
a = 'k'
print(a + '2' in t, a + '9' in t)
`,
  '글자 목록': `w = ['cat', 'horse', 'ox']
print(w, w[1], len(w), w[-1], 'ox' in w, 'dog' in w, 'dog' not in w)
w.append('dog' + '!')
print(w, w[3])
w[0] = w[0] + w[1]
for x in w:
    print(x, len(x))
print(w.pop(), w.pop(0), w)
print([x + '?' for x in w if len(x) > 2], w[::-1], w + ['z'])
print(sorted(w, key=lambda s: len(s)))
del w[0]
print(w)
n = [5, 6, 7, 8]
print(n.pop(1), n.pop(-1), n)
del n[0]
print(n)
a, b = ['p', 'q']
a, b = b, a
print(a, b)
`,
  'class': `class Counter:
    """세는 것"""
    step = 1
    name: str = 'cnt'

    def __init__(self, start=0, label='c'):
        self.n = start
        self.label = label
        self.log = []

    def up(self, by=1):
        self.n += by * self.step
        self.log.append(self.n)
        return self.n

    def twice(self):
        self.up()
        self.up(by=2)
        return self.n * 2

    def __str__(self):
        return f'{self.label}={self.n}'

a = Counter()
b = Counter(10, label='b')
print(a.up(), a.up(5), b.up())
print(a.twice(), b.twice(), a.n, b.n)
print(a, b, str(a) + '!', f'<{b}>')
print(a.log, b.log, len(a.log))
a.step = 10
a.up()
Counter.step = 3
print(a.n, a.step, Counter.step, a.name)
b.n = 100
b.n -= 1
b.label = 'changed'
print(b, b.n > 50)
b.log[0] = -5
print(b.log)
`,
  'class — 물려받기': `class Animal:
    legs = 4
    def __init__(self, name):
        self.name = name
    def sound(self):
        return '...'
    def talk(self):
        return self.name + ' ' + self.sound() + ' ' + str(self.legs)

class Dog(Animal):
    def sound(self):
        return 'woof'

class Bird(Animal):
    legs = 2
    def __init__(self, name, fly):
        super().__init__(name)
        self.fly = fly
    def sound(self):
        return 'tweet'
    def talk(self):
        s = super().talk()
        return s + (' flies' if self.fly else ' walks')

class Duck(Bird):
    def sound(self):
        return 'quack/' + super().sound()

for_all = Animal('cow')
d = Dog('rex')
b = Bird('tit', True)
k = Duck('don', False)
print(for_all.talk())
print(d.talk(), d.legs)
print(b.talk())
print(k.talk(), k.fly)
`,
  'class — 안에 객체 · 사전 · 함수에 넘기기': `class Wheel:
    def __init__(self, size):
        self.size = size
        self.turns = 0
    def roll(self, n):
        self.turns += n
        return self.size * n

class Car:
    def __init__(self, size):
        self.left = Wheel(size)
        self.right = Wheel(size + 1)
        self.parts = {'door': 2}
        self.dist = 0.0
        self.f = lambda x: x * 2
    def go(self, n):
        self.dist += self.left.roll(n) / 2 + self.right.roll(n) / 2
        self.parts['go'] = self.parts.get('go', 0) + 1
        for k, v in self.parts.items():
            if k == 'go':
                print(k, v)

c = Car(5)
d = Car(50)
c.go(2)
c.go(3)
d.go(1)
print(c.dist, c.left.turns, c.right.turns, d.dist, d.left.turns)
print(c.parts, d.parts, c.right.size)
c.left.size = 9
print(c.left.roll(1), c.left.size)

class Box:
    def __init__(self):
        self.items = [1, 2]
    def add(self, x):
        self.items.append(x)
    def total(self):
        return sum(self.items)

def fill(box, n):
    for i in range(n):
        box.add(i * 10)
    return box.total()

box = Box()
print(fill(box, 3), box.items)
class Point:
    pass
p = Point()
p.x = 3
p.y = p.x + 0.5
p.x += 1
print(p.x, p.y)
for i in range(3):
    t = Wheel(i)
    t.roll(i)
    print(t.size, t.turns)
`,
  '정수 · 실수 계산': `a = 7
b = -2
print(a + b, a - b, a * b, a // b, a % b, -7 // 2, -7 % 2, 7 % -3)
print(a / 2, 6 / 3, 2 ** 10, 7.5 // 2, -7.5 % 2)
x = 7.5
y = -2
print(x // y, x % y, a ** 2, x + a, 1.0, x - 7.5)
print(a & 3, a | 8, a ^ 2, a << 3, -9 >> 1, b * b * b)
c = 5
c += 2
c *= 3
c -= 1
c //= 4
print(c)
`,
  '참 · 거짓 · 이어 비교': `a = 3
b = 10
print(a < b, a == 3 and b > 20, not a, 1 < a < 5, 1 < a < 3 or b == 10)
print(a if a > 5 else b, a and b, 0 or 7, a != 3)
t = a < b < 20
print(t, bool(0), bool('x'), True + 1)
if a > 1 and (b < 5 or b == 10) and not a == 4:
    print('yes')
elif a:
    print('no')
else:
    print('never')
z = 0 < a < b < 11
print(z)
`,
  '되풀이': `s = 0
for i in range(10):
    if i == 3:
        continue
    if i == 8:
        break
    s += i
print(s, i)
for k in range(5, 0, -2):
    print(k)
for k in range(2, 4): print('k', k)
n = 3
while n:
    n -= 1
    for q in range(2):
        if q == n:
            break
        print(n, q)
while True:
    n += 1
    if n > 4:
        break
print(n)
for name in ['up', 'down']:
    print(name)
for v in [1.5, 2.5, 4.0]:
    print(v * 2)
`,
  '자르기 · 더하기': `a = [5, 1, 4, 2, 3]
print(a[1:3], a[:2], a[2:], a[:], a[-2:], a[:-1], a[::2], a[::-1], a[4:0:-2], a[3:1], a[1:99], a[-99:2], a[9:], a[-9:-7])
a = a[1:]
print(a, len(a[1:3]), sum(a[:2]), a[1:][0:2][1])
b = a + [9, 8]
b += [1.5]
print(len(b), b[-1], max(b) > 8)
i = 1
j = -1
print(a[i:j], (a + a)[2:5])
s = 'hello ev3'
print(s[0], s[-1], s[1:4], s[:5], s[6:], s[::-1], s[i:j], 'abc'[2], s[20:])
w = ''
for k in range(len(s)):
    if s[k] != 'l':
        w += s[k]
print(w)
`,
  '한 줄 목록': `print([x * x for x in range(5)], [x for x in range(10) if x % 2 if x > 3])
a = [3, 1, 2]
x = 100
b = [x + 1 for x in a]
print(b, x)
print([i * 10 + j for i in range(3) for j in range(i)], sum(x * 2 for x in a), max([abs(v) for v in [-5, 3]]))
def twice(n):
    return n * 2
def f(l, k):
    x = 1
    r = [twice(x) + k for x in l if x != 2]
    return r[0] + r[1] + x
print(f(a, 5), any(v > 2 for v in a), any([v > 5 for v in a]))
c = [[p for p in range(q + 1)][-1] for q in range(3)]
print(c, list(range(2, 6)), list(a))
a = [v for v in a if v > 1]
print(a, [True for _ in a])
for v in [k + 0.5 for k in a]:
    print(v)
`,
  'lambda · 정렬': `double = lambda x: x * 2
add = lambda a, b=10: a + b
print(double(4), add(1), add(1, 2), (lambda: 7)())
a = [5, -1, 4, -2, 3]
print(sorted(a), sorted(a, reverse=True), a)
print(sorted(a, key=lambda v: abs(v)))
a.sort()
print(a)
a.sort(key=lambda v: v % 3, reverse=True)
print(a)
def near(l, target):
    return sorted(l, key=lambda v: abs(v - target))
print(near(a, 4), near(a, -1), sorted([2.5, 1.5]), sorted([]+[1]))
print(sorted([3, 1, 2])[0], [double(v) for v in sorted(a)[:2]])
`,
  '목록': `a = [3, 1, 2]
a.append(10)
a[0] = 7
a[-1] += 5
print(a, len(a), a[1], a[-1], sum(a), min(a), max(a))
b = [0] * 4
for i in range(len(b)):
    b[i] = i * i
print(b)
print(3 in a, 7 in a, 5 not in a, 2 in [1, 2])
print(b.pop(), len(b))
x, y, z = 1, 2, 3
x, y = y, x
print(x, y, z)
f = [1.5, 2.0]
for v in f:
    print(v)
t = []
for i in range(3):
    t.append(i * 2)
print(t)
t.clear()
if not t:
    print('empty')
print(any([False, True]), any([False, False]))
m = [True, False]
print(m)
`,
  '함수': `total = 0
def add(a, b=10):
    return a + b
def bump(n):
    global total
    total += n
def half(x):
    if x > 10:
        return x / 2
    return 0
def fill(l, v):
    for i in range(len(l)):
        l[i] = v
def biggest(l):
    m = l[0]
    for x in l:
        if x > m:
            m = x
    return m
def grade(n):
    if n >= 90:
        return 'A'
    elif n >= 80:
        return 'B'
    return 'C'
def nothing():
    return
print(add(1), add(1, 2), add(b=5, a=2), add(add(1, 2), add(3)))
bump(3)
bump(4)
print(total)
print(half(30), half(40.0))
q = [1, 2, 3]
fill(q, 9)
print(q, biggest([4, 8, 6]))
print(grade(95), grade(85), grade(10))
nothing()
g = 5
def ch():
    global g
    g = 100
    return 1
print(g + ch(), g)
`,
  '글자': `name = 'EV3'
n = 42
v = 3.14159
print('Hi ' + name + '!', str(n) + 'cm')
print(f'{name}: {n} {v:.2f} {n / 4} {{x}} {-0.5:.1f}')
print(f'{v:.0f} {-v:.3f} {n:d} {1.05:.1f} {10:.1f}')
print(name == 'EV3', name != 'EV3', len(name))
print('a', 'b', sep='-')
print()
print("quote's", 'two' 'parts')
print(int('12') + 1, float('1.5'), int(3.9), int(-3.9), round(2.6), round(-2.6), round(3.14159, 2), float(3))
`,
  '수학': `import math
import math as m
from math import pi, sqrt
print(round(math.sin(math.radians(30)), 3), round(math.cos(pi), 3), sqrt(16))
print(math.floor(-2.5), math.ceil(2.1), abs(-5), abs(-2.5), abs(3 - 8))
print(round(math.atan2(1, -1), 3), round(math.atan2(-1, -1), 3), round(math.atan2(-1, 0), 3), round(m.degrees(pi)))
print(min(3, 1, 2), max(1, 2.5), round(math.log(math.e), 3), round(math.log10(1000), 3))
r = 4
print(round(pi * r ** 2, 2))
`,
  '주석 · 줄 잇기 · 여러 줄': `"""설명
여러 줄"""
# 주석
a = (1 +
     2)
b = a + \\
    3   # 뒤 주석
l = [
    1,
    2,  # 둘
]
print(a, b, l); print('end')
if a: pass
x: int = 5
print(x)
`,
};

describe('파이썬 계산 · 흐름', () => {
  for (const [name, src] of Object.entries(SAME)) {
    it.skipIf(!py)(name + ' — 진짜 파이썬과 같음', () => {
      const real = execFileSync('python3', ['-c', src], { encoding: 'utf8' }).replace(/\n$/, '').split('\n');
      expect(out(src)).toEqual(real);
    });
  }
  it('진짜 파이썬 없이도 — 몇 줄', () => {
    expect(out(`def f(a, b=2):\n    return a * b\nfor i in range(3):\n    print(i, f(i))\n`)).toEqual(['0 0', '1 2', '2 4']);
    // 다른 점 — 한 변수에 정수와 실수를 섞으면 모두 실수
    expect(out(`def f(a, b=2):\n    return a * b\nprint(f(3), f(3, 0.5))\n`)).toEqual(['6.0 1.5']);
  });
  it('글자 명령도 127자를 넘지 않음', () => {
    const o = out(`s = 'ab' * 60\nprint(len(s), len(s.replace('a', 'xyz')), len(s.ljust(500)), len('x'.center(127)), len(','.join([s, s])))\nn = 300\nprint(len('x' * n), len(s.split('b')), s.endswith('ab'), s.find('zz'))\n`);
    expect(o).toEqual(['120 127 127 127 121', '127 61 True -1']);
  });
  it('섞기 — 같은 값이 그대로, 차례만 바뀜', () => {
    const o = out(`import random\na = [1, 2, 3, 4, 5]\nrandom.shuffle(a)\nprint(sorted(a), len(a))\nb = ['x']\nrandom.shuffle(b)\nprint(b)\n`);
    expect(o).toEqual(['[1, 2, 3, 4, 5] 5', "['x']"]);
  });
  it('없는 값 — 오류 대신', () => {
    expect(out(`a = [1]\na.remove(5)\nprint(a, a.index(5))\n`)).toEqual(['[1] -1']);
  });
  it('긴 글은 넘치지 않음', () => {
    const r = out(`s = ''\nfor i in range(60):\n    s = s + 'abcde'\nprint(len(s))\n`);
    expect(Number(r[0])).toBeLessThanOrEqual(127);
    expect(Number(r[0])).toBeGreaterThan(100);
  });
  it('12줄이 넘으면 화면을 밀어 올림', () => {
    const v = vm(`for i in range(20):\n    print(i)\n`);
    expect(v.hw.filter((x) => x.name === 'UI_DRAW.SCROLL').length).toBe(8);
    const t = v.hw.filter((x) => x.name === 'UI_DRAW.TEXT');
    expect(t[19].args.slice(1)).toEqual([0, 110, '19']);
  });
});

/** 명령만 도는 가짜 모터 */
function robot() {
  const deg = [0, 0, 0, 0];
  const io: VmIo = {
    hw: (n, a) => {
      const x = a.map(Number);
      const each = (f: (p: number) => void) => [0, 1, 2, 3].forEach((p) => x[1] & (1 << p) && f(p));
      if (n === 'OUTPUT_STEP_SPEED') each((p) => (deg[p] += Math.sign(x[2]) * (x[3] + x[4] + x[5])));
      if (n === 'OUTPUT_STEP_SYNC') {
        let first = true;
        each((p) => {
          deg[p] += Math.sign(x[2]) * x[4] * (first || x[3] === 0 ? 1 : -1);
          first = false;
        });
      }
    },
    count: (p) => deg[p],
    speed: () => 50,
  };
  return { deg, io };
}

describe('EV3 장치', () => {
  it('모터 — 각도만큼 · 목표까지 · 방향 · 각도 읽기', () => {
    const r = robot();
    const o = out(
      HEAD +
        `m = Motor(Port.A)
r = Motor(Port.D, Direction.COUNTERCLOCKWISE)
m.run_angle(500, 360)
m.run_angle(500, -90)
m.run_angle(-500, 90)
m.run_angle(500, 0)
print(m.angle())
m.run_target(300, 0)
print(m.angle())
r.run_angle(500, 100, then=Stop.COAST, wait=False)
print(r.angle(), r.speed())
m.reset_angle(45)
print(m.angle())
`,
      r.io,
    );
    expect(o).toEqual(['180', '0', '100 -525', '45']);
    expect(r.deg).toEqual([0, 0, 0, -100]);
  });
  it('모터 속도 — 큰 모터 1050도/초, 중간 모터 1560도/초 = 100%', () => {
    const src = HEAD + `m = Motor(Port.B)\nm.run(525)\nm.run(5000)\nm.dc(-30)\nm.stop()\nm.hold()\nm.run_time(-1050, 2000)\n`;
    const hw = (v: Vm) => v.hw.filter((x) => /^OUTPUT_(SPEED|POWER|STOP|TIME)/.test(x.name)).map((x) => [x.name.slice(7), ...x.args.slice(2)]);
    expect(hw(vm(src, { type: () => 7 }))).toEqual([['SPEED', 50], ['SPEED', 100], ['POWER', -30], ['STOP', 0], ['STOP', 1], ['TIME_SPEED', -100, 0, 2000, 0, 1], ['STOP', 0]]);
    expect(hw(vm(src, { type: () => 8 }))[0]).toEqual(['SPEED', 34]);
  });
  it('주행 — 직진 · 돌기 · 거리 · 각도, 왼쪽 모터가 뒤 포트 · 거꾸로 달린 모터도', () => {
    for (const [l, rr, d] of [
      ['Port.B', 'Port.C', ''],
      ['Port.C', 'Port.B', ''],
      ['Port.A', 'Port.D', ', Direction.COUNTERCLOCKWISE'],
    ]) {
      const r = robot();
      const o = out(
        HEAD +
          `l = Motor(${l}${d})
r = Motor(${rr}${d})
bot = DriveBase(l, r, wheel_diameter=56, axle_track=120)
bot.settings(200, 90)
bot.straight(200)
print(bot.distance(), bot.angle())
bot.straight(-50)
print(bot.distance(), l.angle() == r.angle(), l.angle() > 0)
bot.turn(90)
print(bot.distance(), bot.angle(), l.angle() > r.angle())
bot.turn(-90)
bot.reset()
bot.drive(100, 45)
bot.stop()
print(bot.distance(), bot.angle())
`,
        r.io,
      );
      expect(o).toEqual(['200 0', '150 True True', '150 90 True', '0 0']);
    }
  });
  // 자이로는 만들 때의 방향이 0
  it('센서 · 버튼 · 색', () => {
    const r = compilePython(
      HEAD +
        `t = TouchSensor(Port.S1)
c = ColorSensor(Port.S3)
u = UltrasonicSensor(Port.S4)
g = GyroSensor(Port.S2)
if t.pressed():
    print('touch')
k = c.color()
print(k, k == Color.RED, k in [Color.BLUE, Color.RED], k == None)
print(c.reflection(), u.distance(), g.angle())
g.reset_angle(0)
print(g.angle())
print(Button.CENTER in ev3.buttons.pressed(), Button.UP in ev3.buttons.pressed(), any(ev3.buttons.pressed()))
p = ev3.buttons.pressed()
if Button.CENTER in p and Button.UP not in p:
    print('center', len(p))
`,
    );
    expect(r.errors).toEqual([]);
    expect(r.sensors).toEqual(['touch', 'gyro', 'color', 'ultra']);
    const v = new Vm(r.rbf!);
    v.sensor = (p, m) => [1, 30, m === 2 ? 5 : 44, 25.5][p];
    v.io = { hw: () => undefined, button: (id) => id === 2 };
    v.run(1e6);
    expect(v.hw.filter((x) => x.name === 'UI_DRAW.TEXT').map((x) => x.args[3])).toEqual(['touch', 'Color.RED True True False', '44 255 0', '0', 'True False True', 'center 1']);
  });
  it('화면 · 소리 · 불빛 · 시간', () => {
    const v = vm(
      HEAD +
        `import time
ev3.screen.clear()
ev3.screen.draw_text(10, 20, 'Hi')
ev3.screen.draw_box(0, 0, 9, 19)
ev3.screen.draw_circle(50, 60, 10, fill=True)
ev3.screen.draw_line(0, 0, 177, 127, color=Color.WHITE)
ev3.screen.draw_text(0, 0, 12.5, Color.BLACK)
ev3.speaker.set_volume(80)
ev3.speaker.beep()
ev3.speaker.beep(frequency=440, duration=200)
ev3.speaker.play_notes(['A4/4', 'R/8', 'C5/8.'], tempo=120)
ev3.light.on(Color.RED)
ev3.light.off()
w = StopWatch()
wait(500)
w.pause()
time.sleep(0.5)
print(w.time())
w.resume()
wait(100)
print(w.time())
`,
    );
    const a = (n: string) => v.hw.filter((x) => x.name === n).map((x) => x.args);
    expect(a('UI_DRAW.RECT')).toEqual([[1, 0, 0, 10, 20]]);
    expect(a('UI_DRAW.FILLCIRCLE')).toEqual([[1, 50, 60, 10]]);
    expect(a('UI_DRAW.LINE')[0][0]).toBe(0);
    expect(a('UI_DRAW.TEXT').map((x) => x[3])).toEqual(['Hi', '12.5', '500', '600'].map((x, i) => (i < 2 ? x : expect.stringMatching(i === 2 ? /^50\d$/ : /^60\d$/))));
    expect(a('SOUND.TONE')[0]).toEqual([80, 500, 100]);
    expect(a('SOUND.TONE')[2][1]).toBe(440);
    expect(a('UI_WRITE.LED')).toEqual([[2], [0]]);
  });
  it('동시 실행 — 같은 함수를 함께 불러도 값이 섞이지 않고 줄도 온전함', () => {
    const T = 'from threading import Thread\n' + HEAD;
    const o = out(T + `total = 0
def sq(n):
    wait(3)
    return n * n
def work(name, k):
    global total
    for i in range(5):
        v = sq(i + k)
        total += v
        print(name, i, sq(i + k))
        wait(5)
a = Thread(target=work, args=('a', 1))
b = Thread(target=work, args=('b', 10))
a.start()
b.start()
work('m', 100)
a.join()
b.join()
print(a.is_alive(), total)
`);
    const want = ([['a', 1], ['b', 10], ['m', 100]] as const).flatMap(([n, k]) => [0, 1, 2, 3, 4].map((i) => `${n} ${i} ${(i + k) ** 2}`));
    expect(o.length).toBe(16);
    expect([...o.slice(0, 15)].sort()).toEqual([...want].sort());
    expect(o[15]).toBe('False ' + (1 + 4 + 9 + 16 + 25 + 100 + 121 + 144 + 169 + 196 + 10000 + 10201 + 10404 + 10609 + 10816));
  });
  it('동시 실행 — 안쪽 함수가 바깥 함수의 변수 · 객체를 함께 씀', () => {
    const T = 'from threading import Thread\n' + HEAD;
    expect(out(T + `def go(k):
    n = 0
    l = []
    sw = StopWatch()
    def work(step, times=k):
        nonlocal n
        mine = 0
        for i in range(times):
            n += step
            mine += 1
            wait(3)
        l.append(mine)
    wait(50)
    a = Thread(target=work, args=(1,))
    b = Thread(target=work, args=(10, 3))
    a.start()
    b.start()
    a.join()
    b.join()
    print(n, sorted(l), sw.time() >= 50)
go(5)
def timer():
    sw = StopWatch()
    wait(100)
    def look():
        print(sw.time() >= 100)
    t = Thread(target=look)
    t.start()
    t.join()
u = Thread(target=timer)
u.start()
u.join()
def say(w):
    def f():
        print(w)
    return f
x = Thread(target=say('x'))
y = Thread(target=say('y'))
x.start()
x.join()
y.start()
y.join()
`)).toEqual(['35 [3, 5] True', 'True', 'x', 'y']);
  });
  it('재귀 — 동시에 돌아도 섞이지 않고, 너무 깊으면 모터를 멈추고 알림', () => {
    const T = 'from threading import Thread\n' + HEAD;
    const o = out(T + `def fib(n):
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)
def work(n):
    print(n, fib(n))
a = Thread(target=work, args=(10,))
b = Thread(target=fib, args=(12,))
a.start()
b.start()
work(9)
a.join()
work(8)
`);
    expect(o.sort()).toEqual(['10 55', '8 21', '9 34']);
    const r = compilePython(HEAD + `def f(n):\n    return f(n + 1) + 1 if n >= 0 else 0\nprint(f(0))\nprint('no')\n`);
    expect(r.errors).toEqual([]);
    const v = new Vm(r.rbf!);
    v.run(3e6);
    expect(v.stopped).toBe(true);
    const hw = v.hw.filter((x) => x.name === 'UI_DRAW.TEXT' || x.name === 'OUTPUT_STOP');
    expect(hw[0].name).toBe('OUTPUT_STOP');
    expect(hw.slice(1).map((x) => x.args[3])).toEqual(['RecursionError']);
  });
  it('동시 실행 — 글자 명령 · 튜플도 섞이지 않음', () => {
    const o = out(HEAD + `from threading import Thread\ndef job(name, n):\n    for i, w in enumerate((name + ' x y').split()):\n        a, b = w.upper(), i + n\n        wait(3)\n        print(f'{a}{b:03d}')\nt = Thread(target=job, args=('p', 10))\nu = Thread(target=job, args=('q', 20))\nt.start()\nu.start()\nt.join()\nu.join()\n`);
    expect([...o].sort()).toEqual(['P010', 'Q020', 'X011', 'X021', 'Y012', 'Y022']);
  });
  it('동시 실행 — 본문이 먼저 끝나면 기다리고, 다시 시작 · daemon 도 됨', () => {
    const T = 'from threading import Thread\n' + HEAD;
    const m = vm(T + `def go():\n    wait(500)\n    print('end')\nm = Motor(Port.A)\nm.run(100)\nThread(target=go).start()\n`).hw;
    const i = (n: string) => m.findIndex((x) => x.name === n);
    expect(i('UI_DRAW.TEXT')).toBeLessThan(i('OUTPUT_STOP'));
    expect(out(T + `def go():\n    print('x')\nt = Thread(target=go)\nfor i in range(3):\n    t.start()\n    t.join()\n`)).toEqual(['x', 'x', 'x']);
    const r = compilePython(T + `def go():\n    while True:\n        wait(10)\nThread(target=go, daemon=True).start()\nprint('bye')\n`);
    expect(r.errors).toEqual([]);
    const v = new Vm(r.rbf!);
    v.run(1e5);
    expect(v.stopped).toBe(true);
  });
  it('소리 · 그림 — 파일 목록 · 가운데 놓기 · 변수로 넘긴 이름', () => {
    const M = 'from pybricks.media.ev3dev import SoundFile, ImageFile\n' + HEAD;
    const src = M + `ev3.speaker.set_volume(30)
ev3.speaker.play_file(SoundFile.HELLO)
ev3.speaker.play_file('Good job.rsf')
ev3.screen.load_image(ImageFile.SMILE)
ev3.screen.draw_image(5, 6, 'Dot')
for f in ['One', 'Two']:
    ev3.screen.load_image(f)
`;
    const r = compilePython(src, { media: (_, n) => (n === 'SMILE' ? new Uint8Array([78, 28]) : undefined) });
    expect(r.errors).toEqual([]);
    const key = (x: { kind: string; name: string }) => x.name + '.' + x.kind;
    expect(r.media.filter((x) => !x.maybe).map(key)).toEqual(['HELLO.rsf', 'Good job.rsf', 'SMILE.rgf', 'Dot.rgf']);
    expect(r.media.filter((x) => x.maybe).map(key)).toEqual(expect.arrayContaining(['One.rgf', 'Two.rgf']));
    const v = new Vm(r.rbf!);
    v.run();
    expect(v.hw.filter((x) => x.name === 'SOUND.PLAY').map((x) => x.args)).toEqual([[30, 'HELLO'], [30, 'Good job']]);
    expect(v.hw.filter((x) => x.name === 'UI_DRAW.BMPFILE').map((x) => x.args)).toEqual([[1, 50, 50, 'SMILE'], [1, 5, 6, 'Dot'], [1, 0, 0, 'One'], [1, 0, 0, 'Two']]);
  });
  it('펌웨어 코드로 다시 풀림 · 첫 오브젝트가 본문', () => {
    const r = compilePython(HEAD + `def f(x):\n    print(x)\nf(1)\n`);
    const img = disasm(r.rbf!);
    expect(img.objs[0].sub).toBe(false);
    expect(img.objs.slice(1).every((o) => o.sub)).toBe(true);
  });
});

describe('잘못 알려 주기', () => {
  const cases: [string, string, RegExp][] = [
    ['가져오지 않은 이름', `m = Motor(Port.A)\n`, /^1: .*from pybricks\.ev3devices import Motor/],
    ['오타', `count = 1\nprint(cuont)\n`, /^2: .*'count'/],
    ['콜론 빠짐', `if True\n    print(1)\n`, /^1: .*':'/],
    ['들여쓰기', `if True:\nprint(1)\n`, /^2: .*들여/],
    ['들여쓰기 어긋남', `if True:\n    a = 1\n  b = 2\n`, /^3: /],
    ['조건에 =', `a = 1\nif a = 1:\n    pass\n`, /^2: .*==/],
    ['따옴표', `print('hi)\n`, /^1: .*따옴표/],
    ['괄호', `print(1\n`, /닫|\)/],
    ['글자 + 숫자', `print('a' + 1)\n`, /str\(/],
    ['꼴이 섞임', `a = 1\na = 'x'\n`, /^2: .*'a'/],
    ['센서 포트', HEAD + `t = TouchSensor(Port.A)\n`, /Port\.S1/],
    ['없는 명령', HEAD + `m = Motor(Port.A)\nm.rum(100)\n`, /'run'/],
    ['값 빠짐', HEAD + `m = Motor(Port.A)\nm.run()\n`, /'speed'/],
    ['멈추는 조건이 없는 재귀', `def f(n):\n    return n * f(n - 1)\nprint(f(3))\n`, /^2: .*멈추는 조건/],
    ['번갈아 부르는 재귀', `def a(n):\n    if n > 0:\n        b(n - 1)\ndef b(n):\n    a(n)\na(3)\n`, /^5: .*다른 함수를 거쳐/],
    ['재귀 함수 안의 객체', `class A:\n    def hi(self):\n        print(1)\ndef f(n):\n    a = A()\n    if n > 0:\n        f(n - 1)\n    a.hi()\nf(3)\n`, /^5: .*객체를 만들 수 없어요/],
    ['집합에 순번', `s = {1, 2}\nprint(s[0])\n`, /^2: .*차례/],
    ['집합에 다른 꼴', `s = {1, 2}\nprint('a' in s)\n`, /^2: /],
    ['집합과 사전 섞음', `s = {1, 'a': 2}\n`, /^1: .*섞여/],
    ['사전에 값 빠짐', `s = {'a': 2, 3}\n`, /^1: .*키: 값/],
    ['빈 사전에 add', `s = {}\ns.add(3)\n`, /^2: .*set\(/],
    ['사전에 다른 꼴', `d = {'a': 1}\nd['b'] = 'x'\n`, /^2: /],
    ['사전 키가 다른 꼴', `d = {'a': 1}\nprint(d[3])\n`, /^2: .*키는 글자/],
    ['묶음의 개수', `d = {'a': 1}\nfor x, y, z in d.items():\n    print(x)\n`, /^2: .*3개.*2개/],
    ['돌려준 값의 개수', `def f():\n    return 1, 2\na, b, c = f()\n`, /^3: .*3개.*2개/],
    ['튜플 바꾸기', `a = (1, 2)\na[0] = 3\n`, /^2: .*튜플/],
    ['튜플에 append', `a = (1, 2)\na.append(3)\n`, /^2: .*append/],
    ['튜플 순번', `a = (1, 2)\nprint(a[2])\n`, /^2: .*2개만/],
    ['섞인 튜플을 되풀이', `a = (1, 'b')\nfor x in a:\n    print(x)\n`, /^2: .*섞인/],
    ['섞인 목록', `a = [1, 'b']\n`, /^1: .*한 종류/],
    ['for 밖의 enumerate', `a = enumerate([1])\n`, /^1: .*for/],
    ['for 밖의 zip', `a = zip([1], [2])\n`, /^1: .*for/],
    ['칸 수가 다른 튜플의 목록', `a = [(1, 2), (1, 2, 3)]\n`, /^1: .*튜플/],
    ['join 에 숫자', `print(','.join([1, 2]))\n`, /^1: .*str\(x\)/],
    ['글자에 없는 명령', `a = 'x'\na.uper()\n`, /^2: .*'upper'/],
    ['모르는 꼴', `print(f'{3:x}')\n`, /^1: .*:03d/],
    ['format 값 모자람', `print('{} {}'.format(1))\n`, /^1: .*빠졌/],
    ['목록에 없는 꼴 찾기', `a = [1]\na.remove('x')\n`, /^2: .*찾을 수 없/],
    ['사전에 없는 명령', `d = {'a': 1}\nd.remove('a')\n`, /^2: .*get, keys/],
    ['self 빠짐', `class A:\n    def go():\n        pass\n`, /^2: .*self/],
    ['없는 메서드', `class A:\n    def go(self):\n        pass\na = A()\na.goo()\n`, /^5: .*'go'/],
    ['없는 칸', `class A:\n    def __init__(self):\n        self.speed = 1\na = A()\nprint(a.sped)\n`, /^5: .*'speed'/],
    ['값 빠진 객체', `class A:\n    def __init__(self, n):\n        self.n = n\na = A()\n`, /^4: .*'n'/],
    ['__init__ 없는데 값', `class A:\n    pass\na = A(3)\n`, /^3: .*__init__/],
    ['객체를 목록에', `class A:\n    pass\na = A()\nb = [a]\n`, /^4: .*목록/],
    ['변수 하나에 객체 둘', `class A:\n    def go(self):\n        pass\na = A()\na = A()\na.go()\n`, /^5: .*객체 두 개/],
    ['물려받을 수 없는 것', HEAD + `class A(Motor):\n    pass\n`, /내 class/],
    ['자기를 또 만듦', `class A:\n    def __init__(self):\n        self.a = A()\na = A()\n`, /^3: .*또 만들/],
    ['보여 줄 글 없는 객체', `class A:\n    pass\na = A()\nprint(a)\n`, /^4: .*__str__/],
    ['객체 돌려주기', `class A:\n    pass\ndef f():\n    a = A()\n    return a\nb = f()\n`, /^5: /],
    ['class 안의 문장', `class A:\n    print(1)\n`, /^2: /],
    ['데코레이터', `class A:\n    @property\n    def x(self):\n        return 1\n`, /^2: /],
    ['괄호 빠진 조건', HEAD + `t = TouchSensor(Port.S1)\nif t.pressed:\n    pass\n`, /괄호/],
    ['0 으로 나누기', `print(1 / 0)\n`, /0/],
    ['range 실수', `for i in range(2.5):\n    pass\n`, /정수/],
    ['없는 모듈', `import numpy\n`, /numpy/],
    ['return 밖', `return 1\n`, /def/],
    ['자르기 간격', `a = [1]\ni = 2\nprint(a[::i])\n`, /간격/],
    ['간격을 두고 자른 자리에 넣기', `a = [1]\na[::2] = [2]\n`, /^2: .*간격/],
    ['글자 목록을 그냥 정렬', `a = sorted(['b', 'a'])\n`, /^1: .*key/],
    ['Thread 괄호', HEAD + `from threading import Thread\ndef f():\n    pass\nThread(target=f()).start()\n`, /괄호/],
    ['Thread 값 빠짐', HEAD + `from threading import Thread\ndef f(x):\n    print(x)\nThread(target=f).start()\n`, /'x'/],
    ['그림 자리에 소리', HEAD + `from pybricks.media.ev3dev import SoundFile\nev3.screen.load_image(SoundFile.A)\n`, /ImageFile/],
    ['안쪽 함수 — nonlocal 빠짐', `def a():\n    n = 0\n    def b():\n        n += 1\n    b()\na()\n`, /^4: .*nonlocal n/],
    ['함수 — global 빠짐', `n = 0\ndef b():\n    n += 1\nb()\n`, /^3: .*global n/],
    ['nonlocal — 바깥 함수에 없음', `n = 0\ndef a():\n    def b():\n        nonlocal n\n        n = 1\n    b()\na()\n`, /^4: .*바깥 함수에 'n'.*global n/],
    ['nonlocal — 함수 밖', `def a():\n    nonlocal n\n    n = 1\na()\n`, /^2: .*바깥 함수에 'n'/],
    ['안쪽 함수 두 번', `def a():\n    def b():\n        pass\n    def b():\n        pass\n    b()\na()\n`, /^4: .*두 번/],
    ['안쪽 함수를 밖에서', `def a():\n    def inner():\n        pass\n    inner()\na()\ninner()\n`, /^6: .*'inner'/],
    ['안쪽 함수가 바깥 함수를 다시 부름', `def a():\n    def b():\n        a()\n    b()\na()\n`, /^3: .*자기 자신/],
    ['함수를 돌려주는 함수가 자기를 부름', `def a(n):\n    def b():\n        return 1\n    a(n)\n    return b\na(1)()\n`, /^4: .*자기 자신/],
    ['만든 함수를 다시 돌려줌', `def a(n):\n    def b():\n        return n\n    return b\ndef c(n):\n    return a(n)\nprint(c(1)())\n`, /^6: .*바로 돌려줘야/],
    ['한 이름에 함수 두 개', `def t(k):\n    def f(x):\n        return x * k\n    return f\na = t(1)\na = t(2)\nprint(a(1))\n`, /^6: .*서로 다른 함수 두 개/],
    ['lambda 안의 모르는 이름', `f = lambda x: x + zz\nprint(f(1))\n`, /^1: .*'zz'/],
    ['숫자 되풀이', `for i in 10:\n    pass\n`, /range/],
  ];
  for (const [n, src, re] of cases) {
    it(n, () => {
      const e = errs(src);
      expect(e.length).toBeGreaterThan(0);
      expect(e[0]).toMatch(re);
    });
  }
  it('잘못이 여러 줄이면 모두', () => {
    expect(errs(`print(a)\nprint(b)\nx = 1\nprint(x, c)\n`).map((x) => x[0])).toEqual(['1', '2', '4']);
  });
  it('알림 — 한글 화면 · 안 부른 함수 · 괄호 없는 줄', () => {
    const r = compilePython(HEAD + `def f():\n    pass\nprint('안녕')\nm = Motor(Port.A)\nm.stop\n`);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.line)).toEqual([7, 9, 11]);
  });
});
