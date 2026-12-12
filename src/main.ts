import './style.css';
import { detectSupport } from './support';
import { header } from './ui/header';
import { home } from './ui/home';
import { unsupported } from './ui/unsupported';

const app = document.getElementById('app')!;
const support = detectSupport();
// 주소 끝 ?sim=safari — 크롬에서도 사파리 안내 화면을 미리 봄
if (/[?&]sim=safari\b/.test(location.search)) {
  Object.assign(support, { hid: false, serial: false, ok: false, browser: 'safari' });
}

document.documentElement.dataset.support = support.ok ? 'ok' : 'no';
const main = document.createElement('main');
main.append(support.ok ? home(support) : unsupported(support));
app.textContent = '';
app.append(header(), main); // replaceChildren 은 사파리 13 에 없음

const foot = document.createElement('footer');
foot.textContent = `버전 ${__APP_VERSION__} · LEGO, MINDSTORMS 는 LEGO Group 의 상표이며, 이 앱은 LEGO Group 과 관계없어요.`;
app.append(foot);
