# 파이썬 버전 (비공개 개발 중)

파이썬 글 → EV3 기본 펌웨어 바이트코드(.rbf). SD 카드 · 펌웨어 교체 없음. 이름은 Pybricks(EV3)를 따름.

- `src/python/parse.ts` 글 → AST · `compile.ts` 꼴 정하기 + 코드 만들기 · `api.ts` 쓸 수 있는 이름 표 · `guide.ts` API 안내서 · `view.ts` 화면
- 새 명령을 더할 때: `api.ts` 에 이름 → `compile.ts` `callApi()` → `guide.ts` 에 설명 · 예시(빠지면 시험이 알려 줌)

## 파이썬과 다른 점
- 변수 하나에는 한 가지 종류만(숫자 / 글자 / 목록 …). 정수와 실수를 섞으면 모두 실수(2 → 2.0).
- 정수 32비트, 실수 32비트(유효 숫자 약 7자리). 글자 127바이트까지(넘치면 뒤를 버림). 화면은 영어 · 숫자만.
- 목록에는 숫자 · 참/거짓 · 색만. `b = a` 는 복사. 함수에 준 목록은 같은 목록.
- 안 되는 것: class · try · lambda · 사전 · 자르기 · 목록 내포 · 되부르기(재귀) · 함수 안의 함수 · 소리/그림 파일 · 스레드.

## 실제 브릭에서 확인할 것
- 모터 최고 속도 값(큰 1050 · 중간 1560 도/초), 중간 모터 알아보기(GET_TYPEMODE), run_until_stalled 기준
- DriveBase 돌기 정확도, print 화면 밀기(UI_DRAW.SCROLL), 긴 글 이어 붙이기
- 자이로 · 초음파(cm → mm) 값

## 공개
`.git/hooks/pre-push` 가 `src/python/` 이 든 커밋을 막음. 공개할 때만 `PUBLISH_PYTHON=1 git push …`.
