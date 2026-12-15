# STARLAB EV3 연결 도우미 (맥)

맥에서 크롬만으로는 EV3 블루투스가 안 된다. 그래서 이 작은 메뉴 막대 앱이 블루투스를 맡고, 웹앱은 이 컴퓨터 안의 WebSocket(`ws://127.0.0.1:48230`)으로 도우미와 이야기한다.

## 왜 크롬만으로는 안 되나 (2026-12-15 실제 브릭으로 확인)

- 크롬 Web Serial 의 블루투스 기기 항목(`POP - Paired`)은 먼저 SDP(어떤 통로가 있나)를 묻는다. 그런데 EV3 는 맥의 SDP 질문에 30초가 지나도 대답하지 않는다. 그래서 약 10초 뒤 `NetworkError`가 난다.
- 맥 시리얼 포트 항목(`cu.POP`, `cu.Bluetooth-Incoming-Port`)은 열리고 보내기도 성공으로 나오지만, 브릭과 데이터가 오가지 않는다. 터미널에서 직접 써 봐도 같다. 다른 EV3 프로젝트에서도 같은 증상이 보고됐다(99LevelsUp/ev3-cockpit issue #1).
- IOBluetooth 로 RFCOMM **1번 채널**을 SDP 없이 바로 열면 양방향으로 된다. 연결에 4~14초 걸리고, 그 뒤 대답은 0.1초 안에 온다.

## 주고받는 말

- 글 메시지(JSON)
  - 웹앱 → 도우미: `{op:'list'}` · `{op:'open', address}` · `{op:'close'}`
  - 도우미 → 웹앱: `{op:'hello', version}` · `{op:'list', devices:[{name, address, ev3, connected}]}` · `{op:'open', ok, name?, error?}` · `{op:'closed', why}`
- 이진 메시지: EV3 바이트 그대로 (양쪽 모두).
- 그림 · 소리(1.0.2~): 웹앱 → `{op:'media'}`, 도우미 → `{op:'media-file', kind, cat, file, data(base64)}` 여러 개 · `{op:'media-done', count, app}`. 이 맥의 `/Applications` · `~/Applications`에 있는 EV3 Lab(이름에 MINDSTORMS 또는 EV3) 앱 안 `Contents/MonoBundle/Resources/BrickResources`의 .rgf · .rsf 를 읽어 넘긴다. 이 질문은 브릭을 쓰는 탭을 빼앗지 않는다. LEGO 파일은 웹앱 · 저장소에 넣지 않고, 사용자 맥에 깔린 EV3 Lab 에서만 읽는다.
- 허락한 주소에서 온 연결만 받는다(`ALLOWED_ORIGINS` — GitHub Pages 와 개발 서버). 127.0.0.1 에만 열린다.
- 웹앱 탭은 하나가 주인이다. 새 탭은 붙기만 해서는 아무것도 빼앗지 않고(hello 의 `busy`), 말을 하면 주인이 되며 브릭 연결은 그대로 넘겨받는다.
- 주인 웹앱이 떠나도(새로 고침 · 탭 닫기) 브릭 연결을 60초 붙잡는다. hello 의 `brick` 이 있으면 웹앱이 `{op:"adopt"}` 로 이어받는다(웹앱은 열 때 저절로).
- `starlab-ev3://start` 주소를 열면 도우미가 켜진다. 웹앱은 도우미가 꺼져 있을 때 이 주소를 한 번 열어 본다.

## 빌드 · 배포

```bash
sh helper/macos/build.sh
```

- 결과는 `dist/STARLAB-EV3-Bridge-mac.zip`이다. arm64 와 x86_64 를 함께 넣고, 임시 서명을 한다(git 밖).
- 배포는 GitHub Release `helper-mac-<버전>`에 zip 을 올린다. 웹앱의 `HELPER_VERSION`(`src/transport/helper.ts`)과 `Info.plist` 버전을 같이 올린다.
- 임시 서명이라 처음 열 때는 오른쪽 클릭 › 열기, 또는 시스템 설정 › 개인정보 보호 및 보안 › 그래도 열기.
- 시험할 때 `--no-prime`을 주면 켜자마자 블루투스 권한을 묻지 않는다(웹앱 쪽만 시험할 때).
