# 확인한 사항 (findings)

프로토콜 · 블록 동작이 문서와 다르게 보일 때, 추측으로 구현하지 않고 실제로 확인한 내용을 여기에 적는다.

| 날짜 | 항목 | 문서 내용 | 실제 확인 | 근거 |
|---|---|---|---|---|
| 2026-12-12 | 테스트 파일 수 | 19개 | 21개 (`.ev3`), 프로그램 273 · 내 블록 222 | `EV3_FIXTURES` 폴더 전체 |
| 2026-12-12 | 블록 레지스트리 | 표준 블록 240개 | 240개 중 vix 있는 것 238 (서로 다른 vix 232). RotationValue · RotationValueRotations · MotorSpeedSensor 는 Action · Sensor 두 그룹에 같은 vix → 센서 쪽을 씀 | `ev3-blocks-registry.json` |
| 2026-12-12 | 레지스트리 밖 블록 | — | 테스트 파일의 Target 125종 중 3종만 없음: `ConfigurableMegaAccessor`(내 블록 입력 · 출력 칸 — 블록이 아니라 구조), `HTAngleSensorAccum`(HiTechnic 각도 센서), `ColorSensorRGBValue`(추가 설치 RGB 블록) → 뒤 둘은 '미지원'으로 표시 | 파서 전수 조사 |
| 2026-12-12 | 이름 변환 규칙 vs 레지스트리 이름 | 부록 B: 둘 다 기준 | `blocksmutation.xml` 의 새 이름(예: `X3PairVisible_…_Mailbox`)과 레지스트리 params 이름(`Message Title`)이 다른 경우가 있음 → 파일의 터미널 Id 는 그대로 두고(저장 때 원본 유지) 바꾼 이름은 따로(`canon`), 파라미터는 Id → 바뀐 이름 → 순서로 맞춤 | `src/blocks/registry.ts` `matchParam` |
| 2026-12-12 | 변환 규칙 파일 꼴 | — | 일부 속성이 `VIFileName ="…"` 처럼 `=` 앞뒤에 빈칸 | `tools/gen-blocks.mjs` |
| 2026-12-12 | 좌표 · 와이어 | — | 반복 · 스위치 안 블록의 Bounds 는 부모(반복 상자 · 스위치 칸) 기준. 노드 Id 는 겹마다 다시 쓰임(n1 이 여러 번) → 와이어는 그 겹 안에서 찾고, `N(b24:n26)` 은 터널 b24 의 n26 쪽. 273개 프로그램 와이어 10,960개 끝점 모두 찾음 | `src/model/layout.ts`, `src/fixtures.test.ts` |
