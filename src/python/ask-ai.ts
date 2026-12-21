// AI 에게 물어보기 — 코드 · 오류 · 이 앱이 되는 범위 · 부탁 문구를 한 번에 만들어
//   ① 복사해서 사용자 자신의 AI(ChatGPT · Claude · Gemini …) 대화창에 붙여 넣거나
//   ② (선택) 사용자가 넣은 자기 Claude API 키로 이 화면에서 바로 받는다.
// 키는 이 브라우저(localStorage)에만 두고, Anthropic 말고는 어디에도 보내지 않는다. 본사 키 · 서버는 쓰지 않는다.
import { L } from '../i18n';
import { h, put } from '../ui/dom';
import type { PyProblem } from './compile';

export type AskMode = 'hint' | 'fix' | 'explain';

export interface AskInput {
  name: string;
  src: string;
  errors: PyProblem[];
  warnings: PyProblem[];
}

const SCOPE_KO = `이 코드는 "STARLAB EV3 웹앱"의 파이썬이에요. Pybricks(EV3 MicroPython)와 같은 이름의 API 를 쓰지만, 실제로는 파이썬을 LEGO EV3 의 원래 펌웨어가 알아듣는 명령(.rbf)으로 바꿔서 돌려요(펌웨어 교체 · SD 카드 없음). 그래서 되는 범위가 정해져 있어요.
- 되는 것: pybricks 의 EV3Brick(screen · speaker · light · buttons · battery), Motor, DriveBase, TouchSensor · ColorSensor · UltrasonicSensor · GyroSensor · InfraredSensor, wait · StopWatch · DataLog, pybricks.messaging(블루투스 메시지), Port · Stop · Direction · Button · Color, Font · ImageFile · SoundFile / 변수, if · while · for(else 포함), break · continue, 함수 · 재귀 · 함수 안의 함수 · nonlocal · global · lambda, class · 상속 · super(), 목록 · 튜플 · 사전 · 집합(안에 목록 · 튜플도), 리스트 컴프리헨션, f"…" · % · format, match/case, :=, import math · random · threading.Thread
- 안 되는 것: try/except, yield, @데코레이터, *args · **kwargs, input(), say(말하기), NXT 센서, 브릭 화면에 한글
- 제약: 변수 하나 · 목록 하나에는 한 종류의 값만(숫자와 글자를 섞지 않음), 모터 · 센서 같은 객체를 목록에 담지 않음, 함수 안에서 만든 객체는 돌려줄 수 없음, 서로를 부르는 두 함수의 재귀는 안 됨, 정수는 21억까지
답할 때는 위 범위 안의 방법만 써 주세요.`;

const SCOPE_EN = `This code is Python for the "STARLAB EV3 Web App". It uses the same API names as Pybricks (EV3 MicroPython), but the app actually turns Python into commands the original LEGO EV3 firmware understands (.rbf) — no firmware change, no SD card. So what works is limited.
- Works: pybricks EV3Brick (screen, speaker, light, buttons, battery), Motor, DriveBase, TouchSensor, ColorSensor, UltrasonicSensor, GyroSensor, InfraredSensor, wait, StopWatch, DataLog, pybricks.messaging (Bluetooth messages), Port, Stop, Direction, Button, Color, Font, ImageFile, SoundFile / variables, if, while, for (with else), break, continue, functions, recursion, nested functions, nonlocal, global, lambda, class, inheritance, super(), lists, tuples, dicts, sets (also nested), list comprehensions, f"…", %, format, match/case, :=, import math, random, threading.Thread
- Does not work: try/except, yield, @decorators, *args and **kwargs, input(), say (speech), NXT sensors, Korean text on the brick screen
- Limits: one variable and one list hold only one kind of value (do not mix numbers and text), do not put objects like motors or sensors in a list, a function cannot return an object it made, two functions cannot call each other recursively, integers go up to about 2.1 billion
Please answer only with things inside this scope.`;

const ASK: Record<AskMode, () => string> = {
  hint: () => L('저는 이 프로그램을 만드는 학생이에요. 정답 코드를 통째로 주지 말고, 무엇이 문제인지와 스스로 고칠 수 있는 힌트를 쉬운 한국어로 단계별로 알려 주세요.', 'I am a student writing this program. Please do not give me the whole answer. Tell me what the problem is and give step-by-step hints in simple words so I can fix it myself.'),
  fix: () => L('무엇이 문제인지 쉬운 한국어로 설명하고, 고친 코드 전체와 무엇을 바꿨는지 알려 주세요.', 'Please explain the problem in simple words, then give the whole fixed code and say what you changed.'),
  explain: () => L('이 프로그램이 무엇을 하는지 학생이 이해할 수 있게 쉬운 한국어로 설명해 주세요. 중요한 줄은 줄 번호와 함께 알려 주세요.', 'Please explain what this program does in simple words a student can follow. Point out the important lines with their line numbers.'),
};

/** 붙여 넣을 부탁 글 전체 */
export function buildPrompt(i: AskInput, mode: AskMode, question: string): string {
  const width = String(i.src.split('\n').length).length;
  const numbered = i.src.replace(/\s+$/, '').split('\n').map((l, n) => `${String(n + 1).padStart(width)} | ${l}`).join('\n');
  const list = (ps: PyProblem[]) => ps.slice(0, 20).map((p) => L(`- ${p.line}줄: ${p.text}`, `- line ${p.line}: ${p.text}`)).join('\n');
  const parts = [
    L('# EV3 파이썬 도와주세요', '# Help with EV3 Python'),
    L('## 이 앱에서 되는 범위', '## What this app supports'),
    L(SCOPE_KO, SCOPE_EN),
    L(`## 코드 (${i.name}.py — 줄 번호는 설명용이에요)`, `## Code (${i.name}.py — line numbers are only for reference)`),
    '```python\n' + numbered + '\n```',
  ];
  if (i.errors.length) parts.push(L('## 앱이 알려 준 오류', '## Errors the app reported'), list(i.errors));
  if (i.warnings.length) parts.push(L('## 앱이 알려 준 경고', '## Warnings the app reported'), list(i.warnings));
  if (question.trim()) parts.push(L('## 궁금한 점', '## My question'), question.trim());
  parts.push(L('## 부탁', '## What I would like'), ASK[mode]());
  return parts.join('\n\n') + '\n';
}

// ── 자기 API 키(선택) ──
const KEY = 'ev3-ai';
export const MODELS: { id: string; name: string }[] = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
];
interface AiSet {
  key: string;
  model: string;
}
export function aiSet(): AiSet | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as AiSet | null;
    if (s && typeof s.key === 'string' && s.key) return { key: s.key, model: MODELS.some((m) => m.id === s.model) ? s.model : MODELS[0].id };
  } catch {
    /* 깨진 값은 없는 것으로 */
  }
  return null;
}
function saveSet(s: AiSet | null): void {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
}

const SYSTEM = () => L(
  '당신은 LEGO EV3 로봇으로 파이썬을 배우는 학생을 돕는 친절한 선생님이에요. 사용자의 글에 적힌 "이 앱에서 되는 범위" 안의 방법만 쓰고, 그 밖의 기능은 권하지 마세요. 쉬운 말로 짧게 답하세요.',
  'You are a friendly teacher helping a student learn Python with a LEGO EV3 robot. Only use what the "What this app supports" section of the message allows, and do not suggest features outside it. Answer briefly in simple words.',
);

/** 자기 키로 바로 묻기 — 글자가 올 때마다 onText, 끝나면 전체 */
async function askHere(s: AiSet, prompt: string, onText: (all: string) => void, signal: AbortSignal): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: s.key, dangerouslyAllowBrowser: true });
  // Haiku 는 거절 때 이어받는 모델(fallbacks)이 없음
  const fb = s.model === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
  const stream = client.beta.messages.stream({
    model: s.model,
    max_tokens: 16000,
    system: SYSTEM(),
    messages: [{ role: 'user', content: prompt }],
    ...fb,
  }, { signal });
  let all = '';
  stream.on('text', (_d, snap) => {
    all = snap;
    onText(all);
  });
  try {
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new Error(L('AI 가 이 부탁에는 답하지 않았어요. 질문을 바꿔 다시 해 보세요.', 'The AI declined to answer this. Try rephrasing the question.'));
    if (msg.stop_reason === 'max_tokens') all += L('\n\n(답이 길어서 여기서 끊겼어요)', '\n\n(The answer was cut off because it was too long)');
    return all;
  } catch (err) {
    if (signal.aborted) return all;
    if (err instanceof Anthropic.AuthenticationError) throw new Error(L('API 키가 맞지 않아요. 키를 다시 확인해 주세요.', 'The API key is not valid. Please check it.'));
    if (err instanceof Anthropic.PermissionDeniedError) throw new Error(L('이 키로는 그 모델을 쓸 수 없어요. 다른 모델을 골라 보세요.', 'This key cannot use that model. Try another model.'));
    if (err instanceof Anthropic.RateLimitError) throw new Error(L('요청이 너무 많아요. 잠시 뒤에 다시 해 보세요.', 'Too many requests. Please try again in a moment.'));
    if (err instanceof Anthropic.APIConnectionError) throw new Error(L('AI 서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.', 'Could not reach the AI server. Please check the internet connection.'));
    if (err instanceof Anthropic.APIError) throw new Error(L('AI 가 오류를 돌려줬어요: ', 'The AI returned an error: ') + (err.message || String(err.status)));
    throw err;
  }
}

/** 클립보드 — 보안 연결이 아니면 옛 방식 */
async function copyText(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0' }) as HTMLTextAreaElement;
    ta.value = t;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** 창 띄우기 — get() 은 열 때 · 바꿀 때마다 지금 코드 · 오류를 줌 */
export function askAiDialog(get: () => AskInput, first: AskMode): void {
  const dlg = h('dialog', { class: 'ai-dialog' }) as HTMLDialogElement;
  let mode: AskMode = first;
  const modeBox = h('div', { class: 'ai-modes', role: 'radiogroup' });
  const MODES: [AskMode, string, string][] = [
    ['hint', L('힌트만', 'Hints only'), L('스스로 고칠 수 있게 힌트만 받아요', 'Get hints so you can fix it yourself')],
    ['fix', L('고친 코드까지', 'Fixed code too'), L('무엇이 틀렸는지와 고친 코드를 받아요', 'Get the problem and the fixed code')],
    ['explain', L('프로그램 설명', 'Explain program'), L('이 프로그램이 무엇을 하는지 설명을 받아요', 'Get an explanation of what the program does')],
  ];
  const drawModes = () => put(modeBox, ...MODES.map(([m, t, tip]) => h('button', { type: 'button', class: 'btn btn-sm ' + (m === mode ? '' : 'btn-ghost'), role: 'radio', 'aria-checked': String(m === mode), title: tip, onclick: () => { mode = m; drawModes(); drawPreview(); } }, t)));
  const q = h('textarea', { class: 'input ai-q', rows: '2', placeholder: L('궁금한 점 (선택) — 예: 왜 로봇이 돌지 않아요?', 'Your question (optional) — e.g. Why does the robot not turn?') }) as HTMLTextAreaElement;
  const pre = h('pre', { class: 'ai-preview' });
  const prompt = () => buildPrompt(get(), mode, q.value);
  const drawPreview = () => { pre.textContent = prompt(); };
  q.addEventListener('input', drawPreview);
  const note = h('p', { class: 'hint ai-note', role: 'status' });
  const copyBtn = h('button', { type: 'button', class: 'btn btn-sm btn-run' }, L('📋 복사하기', '📋 Copy'));
  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(prompt());
    note.textContent = ok
      ? L('복사했어요. ChatGPT · Claude · Gemini 같은 AI 대화창에 붙여 넣으세요(⌘V / Ctrl+V).', 'Copied. Paste it into an AI chat such as ChatGPT, Claude or Gemini (⌘V / Ctrl+V).')
      : L('복사하지 못했어요. 아래 "보낼 글 보기" 에서 글을 골라 직접 복사해 주세요.', 'Could not copy. Open "Show the text" below, select it and copy it yourself.');
  });

  // 자기 키로 바로 받기
  const answer = h('div', { class: 'ai-answer', hidden: true });
  const hereBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('✨ 여기서 바로 받기', '✨ Ask here'));
  let ctl: AbortController | null = null;
  hereBtn.addEventListener('click', async () => {
    const s = aiSet();
    if (!s) return;
    if (ctl) {
      ctl.abort();
      return;
    }
    ctl = new AbortController();
    hereBtn.textContent = L('■ 그만 받기', '■ Stop');
    answer.hidden = false;
    answer.className = 'ai-answer busy';
    answer.textContent = L('AI 가 생각하는 중…', 'The AI is thinking…');
    try {
      const all = await askHere(s, prompt(), (t) => { answer.className = 'ai-answer'; answer.textContent = t; }, ctl.signal);
      answer.className = 'ai-answer';
      if (all) answer.textContent = all;
    } catch (err) {
      answer.className = 'ai-answer err';
      answer.textContent = (err as Error).message || L('받지 못했어요.', 'Could not get an answer.');
    } finally {
      ctl = null;
      hereBtn.textContent = L('✨ 여기서 바로 받기', '✨ Ask here');
    }
  });
  const keyInp = h('input', { type: 'password', class: 'input input-sm', autocomplete: 'off', placeholder: 'sk-ant-…', 'aria-label': L('Claude API 키', 'Claude API key') }) as HTMLInputElement;
  const modelSel = h('select', { class: 'input input-sm', 'aria-label': L('모델', 'Model') }, ...MODELS.map((m) => h('option', { value: m.id }, m.name))) as HTMLSelectElement;
  const keyState = h('p', { class: 'hint' });
  const keyBox = h('details', { class: 'ai-key' },
    h('summary', {}, L('내 API 키로 이 화면에서 바로 받기 (선택)', 'Get answers right here with my own API key (optional)')),
    h('p', { class: 'hint' }, L('Claude API 키가 있는 사람만 써요. 키는 이 브라우저에만 저장되고, 물어볼 때 Anthropic 에만 보내요. 요금은 키 주인에게 나와요. 여러 사람이 쓰는 컴퓨터에서는 넣지 마세요.', 'Only for people who have a Claude API key. The key is saved only in this browser and sent only to Anthropic when you ask. Usage is billed to the key owner. Do not enter it on a shared computer.')),
    h('div', { class: 'ai-keyrow' }, keyInp, modelSel,
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => {
        const k = keyInp.value.trim();
        const cur = aiSet();
        if (!k && !cur) return;
        saveSet({ key: k || cur!.key, model: modelSel.value });
        keyInp.value = '';
        drawKey();
      } }, L('저장', 'Save')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { saveSet(null); keyInp.value = ''; drawKey(); } }, L('키 지우기', 'Remove key'))),
    keyState,
  );
  const drawKey = () => {
    const s = aiSet();
    hereBtn.hidden = !s;
    modelSel.value = s?.model ?? MODELS[0].id;
    keyState.textContent = s
      ? L(`저장한 키가 있어요 (…${s.key.slice(-4)}) · ${MODELS.find((m) => m.id === s.model)?.name}. 바꾸려면 새 키를 넣고 저장해요.`, `A key is saved (…${s.key.slice(-4)}) · ${MODELS.find((m) => m.id === s.model)?.name}. Enter a new key and save to change it.`)
      : L('저장한 키가 없어요.', 'No key saved.');
  };

  const close = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('닫기', 'Close'));
  close.addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => { ctl?.abort(); dlg.remove(); });
  dlg.append(
    h('h2', {}, L('🤖 AI 에게 물어보기', '🤖 Ask an AI')),
    h('p', { class: 'muted' }, L('지금 코드 · 오류 · 이 앱에서 되는 범위를 한 번에 정리해요. 복사해서 내가 쓰는 AI 에 붙여 넣으면 돼요. 이 앱은 글을 어디에도 보내지 않아요.', 'This puts your code, the errors and what this app supports into one message. Copy it and paste it into the AI you use. This app does not send it anywhere.')),
    modeBox, q,
    h('div', { class: 'mb-btns ai-btns' }, copyBtn, hereBtn, close),
    note, answer,
    h('details', { class: 'ai-show' }, h('summary', {}, L('보낼 글 보기', 'Show the text')), pre),
    keyBox,
  );
  drawModes();
  drawPreview();
  drawKey();
  document.body.append(dlg);
  dlg.showModal();
  copyBtn.focus();
}
