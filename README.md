# STARLAB EV3 웹앱

만든 사람: Sungho, Hong in KOREA

LEGO MINDSTORMS EV3 Lab 앱이 새 macOS 에서 돌지 않아, 기존 `.ev3` 프로젝트를 **크롬 · 엣지에서 열고, 보고, 실행하고, 수정**하려고 만드는 웹앱입니다.

- 서버 없음 — 정적 파일만, GitHub Pages 로 배포 (`main` 에 올리면 자동)
- 브릭은 순정 LEGO 펌웨어 그대로, USB(WebHID) · 블루투스(Web Serial)
- 학생 파일은 내 컴퓨터에서 열고 저장 (어디에도 올리지 않음)
- **파이썬**: 첫 화면 '새 프로젝트 → 🐍 파이썬' — Pybricks 와 같은 이름으로 쓰는 파이썬을 순정 펌웨어 그대로 브릭에서 실행(펌웨어 바꾸기 없음). API 안내서 · 예제 · 오류 쉬운 설명 · AI 에게 물어보기(내 API 키, 선택), 블록 프로젝트의 '🐍 파이썬으로 바꾸기'로 `.ev3` 프로그램을 파이썬 글로

## 쓰는 주소

https://scieninstarlab.github.io/starlab-ev3/ — 크롬 · 엣지(컴퓨터용)로 열기. 사파리 · 아이패드는 안내 화면이 나옵니다.

## 개발 환경 (iMac · 맥북에어 같은 방법)

1. Node.js 설치 — 관리자 권한 없이 내 폴더에:
   ```bash
   V=v26.15.0; F=node-$V-darwin-$(uname -m | sed s/x86_64/x64/).tar.gz
   cd /tmp && curl -fO https://nodejs.org/dist/$V/$F
   mkdir -p ~/.local/node && tar -xzf $F -C ~/.local/node --strip-components=1
   echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> ~/.zshrc   # 새 터미널부터 적용
   ```
2. 저장소 받기 (내 디스크에 — NAS 폴더는 느려서 쓰지 않음):
   ```bash
   gh repo clone ScienInStarlab/starlab-ev3 ~/starlab-ev3
   cd ~/starlab-ev3 && npm install
   ```
3. 작업:
   - `npm run dev` — 내 컴퓨터에서 보기 (http://localhost:5173/starlab-ev3/)
   - `npm test` — 단위 테스트
   - `npm run build` — 배포 파일 만들기 (`dist/`)
4. 맥을 바꿀 때: 끝낸 맥에서 `git push`, 시작하는 맥에서 `git pull`.

## 테스트용 `.ev3` 파일

수업 · 대회 파일은 저장소에 넣지 않습니다(`.gitignore`). 테스트할 때 경로를 환경 변수로:

```bash
EV3_FIXTURES="/Volumes/owner/연구자료/EV3" npm test
```

## 폴더

| 폴더 | 하는 일 | 단계 |
|---|---|---|
| `src/ev3file/` | `.ev3`(ZIP) 읽기 · 다시 저장 | 1 · 4 |
| `src/model/` | 프로그램 모델 | 1 |
| `src/blocks/` | 블록 레지스트리 (화면 · 컴파일 · 저장을 한곳에서) | 1 ~ |
| `src/compiler/` | `.rbf` 바이트코드 만들기 | 3 |
| `src/protocol/` | EV3 Direct · System Command | 2 |
| `src/transport/` | WebHID · Web Serial | 2 |
| `src/ui/` | 화면 | 0 ~ |
| `docs/findings.md` | 문서와 다르게 확인한 것 | — |

LEGO, MINDSTORMS 는 LEGO Group 의 상표이며, 이 앱은 LEGO Group 과 관계없습니다. LEGO 아이콘 · 그림은 쓰지 않고 새로 그립니다.

## 블록 정의 다시 만들기

`src/blocks/std.gen.ts` · `mutations.gen.ts` 는 EV3 Lab 참고 자료(`ev3-blocks-registry.json` · `blocksmutation.xml`, 저장소 밖)에서
**파일 호환에 필요한 사실 정보만**(블록 · 모드 · 파라미터 이름 · 타입 · 기본값) 뽑아 만든 것이에요. LEGO 의 한국어 문구 · 도움말 · 아이콘은 넣지 않고,
화면 이름은 `src/blocks/ko.ts` 에 우리 말로 따로 써요.

```bash
EV3_REF="/Volumes/owner/연구자료/EV3" npm run gen
```

## 브릭 없이 화면 보기

주소 끝에 `?sim=brick` 을 붙이면 가상 브릭에 연결된 브릭 화면이 열려요(센서 값이 저절로 바뀌고, 모터 단추 · 파일 삭제도 흉내 냄).
실제 브릭 점검은 [docs/hardware-test.md](docs/hardware-test.md).
