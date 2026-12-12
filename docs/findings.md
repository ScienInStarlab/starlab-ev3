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
| 2026-12-12 | 다이렉트 · 시스템 명령 꼴 | 지시서 4장 | 펌웨어 소스 `c_com.h` 와 같음. 그 파일의 예시 바이트(OUTPUT_POWER/START · OUTPUT_STOP · INPUT_READ · GET_NAME · INPUT_DEVICE_LIST · 지역 변수 머리 · BEGIN_DOWNLOAD)로 시험 | `src/protocol/protocol.test.ts` |
| 2026-12-12 | 모터 각도 읽기 | — | 모터 포트는 입력 장치 번호 16~19(A~D)로 `INPUT_DEVICE READY_SI` — 펌웨어 `cInputGetDevice` = 번호 + 층 × 입력 포트 수. **실제 브릭으로 확인할 것** | `c_input.c` |
| 2026-12-12 | 파일 경로 | 지시서: 다운로드는 `lms2012/sys` 기준 | LIST_FILES · DELETE_FILE 도 받은 경로를 그대로 `scandir` · `remove` 에 넘김 → 같은 기준(`../prjs/`). 목록은 '폴더/' 또는 'MD5 크기(16진 8자) 이름', 다 읽으면 상태 0x08(파일 끝)도 성공 | `c_com.c` |
| 2026-12-12 | USB 리포트 | 1024바이트(공개 자료) | 리포트 번호 0 · 1024바이트로 채워 보냄, 응답은 앞 2바이트 크기만큼 읽음. **실제 브릭으로 확인 전** | `src/transport/hid.ts` |
| 2026-12-12 | 블루투스 포트 | macOS 페어링 → 시리얼 포트 | 크롬 포트 고르기 창에 블루투스 포트가 보이도록 SPP(00001101-…) 를 허용 목록에 넣음. **실제 브릭으로 확인 전** | `src/transport/serial.ts` |
| 2026-12-12 | 블루투스 끊김 | — | 실기기(맥 · 블루투스)에서 연결은 되나 자주 끊김. 고친 것: Web Serial 읽기 중 '다시 읽으면 되는' 오류(BufferOverrun · Framing · Parity · Break)에도 끊던 것 → 새 reader 로 이어 읽음, 메시지가 어긋나면 응답 타입(0x02~0x05)으로 다시 맞추고 시간 초과 때 받던 조각을 버림, 블루투스는 5번 연달아 응답이 없을 때만 끊음. 끊긴 이유 · 연결 기록을 화면에 남김. **고친 뒤 실기기로 다시 확인할 것** | `src/transport/serial.ts` · `framer.ts` |
| 2026-12-12 | 블루투스 포트 열기 실패 | — | 실기기(맥): 다시 연결할 때 `Failed to open serial port` (NetworkError). 고친 것: 끊길 때 포트를 닫지 않던 것 → 끊기면 포트를 놓아 줌, 열기는 3번까지 다시 시도(1.5초 · 3초 간격), 앞 연결이 쥔 포트는 먼저 닫음. **실기기로 다시 확인할 것** | `src/transport/serial.ts` |
