import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);

// GitHub Pages 주소가 https://<계정>.github.io/starlab-ev3/ 이므로 base 를 맞춘다.
export default defineConfig({
  base: process.env.PAGES_BASE ?? '/starlab-ev3/',
  define: {
    __APP_VERSION__: JSON.stringify(sha ? `${pkg.version} (${sha})` : pkg.version),
  },
  build: {
    // 앱은 크롬 · 엣지용이지만, 사파리(구형 포함)에서도 '안내 화면'은 떠야 하므로 문법을 낮춰 둔다.
    target: ['chrome100', 'edge100', 'safari13'],
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
  },
});
