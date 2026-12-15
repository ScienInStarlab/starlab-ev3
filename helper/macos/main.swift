// STARLAB EV3 연결 도우미 (맥) — 크롬 웹 시리얼이 맥에서 EV3 블루투스를 못 여는 것을 대신함
//
// 왜: EV3 는 맥의 SDP 질문(어떤 통로가 있나)에 대답하지 않아, 크롬의 블루투스 연결은 시간 초과로 끝나고
//     /dev/cu.* 포트는 열려도 데이터가 흐르지 않음. IOBluetooth 로 RFCOMM 1번 채널을 직접 열면 양방향으로 됨.
// 어떻게: 이 컴퓨터 안(127.0.0.1)에서만 WebSocket 으로 웹앱과 이야기함. 허락한 웹앱 주소에서 온 연결만 받음.
//   글 메시지(JSON):  웹앱 → {op:'list'} · {op:'open', address} · {op:'close'}
//                    도우미 → {op:'hello', version} · {op:'list', devices:[{name, address, ev3, connected}]}
//                             · {op:'open', ok, name?, error?} · {op:'closed', why}
//   이진 메시지: EV3 바이트 그대로 (양쪽 모두)
//   그림 · 소리(1.0.2): 웹앱 → {op:'media'} — 브릭을 쓰는 탭을 빼앗지 않고 물은 연결에만 대답
//                    도우미 → {op:'media-file', kind, cat, file, data(base64)} … {op:'media-done', count, app}
//     이 맥에 깔린 EV3 Lab 의 BrickResources 에서 .rgf · .rsf 를 읽어 넘김(이 컴퓨터 안에서만, 어디에도 올리지 않음)
import AppKit
import IOBluetooth
import Network

let VERSION = "1.0.2"
/// 웹앱이 떠나도(새로 고침 · 탭 닫기) 브릭 연결을 붙잡아 두는 시간 — 그 안에 웹앱이 다시 오면 이어받음
let GRACE: TimeInterval = 60
let PORT: UInt16 = 48230
let ALLOWED_ORIGINS = ["https://scieninstarlab.github.io", "http://localhost:5179", "http://127.0.0.1:5179"]

final class Bridge: NSObject, IOBluetoothRFCOMMChannelDelegate, NSApplicationDelegate {
  var listener: NWListener?
  var client: NWConnection?
  var chan: IOBluetoothRFCOMMChannel?
  var dev: IOBluetoothDevice?
  var opening = false
  var openTimer: Timer?
  var graceTimer: Timer?
  var item: NSStatusItem!
  let stateLine = NSMenuItem(title: "준비 중…", action: nil, keyEquivalent: "")

  // starlab-ev3://start — 웹앱이 도우미를 켤 때(이미 켜져 있으면 할 일 없음)
  func application(_ app: NSApplication, open urls: [URL]) {}

  func applicationDidFinishLaunching(_ n: Notification) {
    item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    item.button?.title = "EV3"
    let m = NSMenu()
    m.addItem(NSMenuItem(title: "STARLAB EV3 연결 도우미 \(VERSION)", action: nil, keyEquivalent: ""))
    m.addItem(stateLine)
    m.addItem(.separator())
    m.addItem(withTitle: "브릭 연결 끊기", action: #selector(cut), keyEquivalent: "").target = self
    m.addItem(withTitle: "웹앱 열기", action: #selector(openWeb), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: "도우미 끝내기", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    item.menu = m
    startListener()
    // 블루투스 권한을 처음에 물어 둠(처음 연결 때 묻느라 늦지 않게) — 웹앱 서버를 먼저 연 뒤
    // (--no-prime: 시험용 — 권한 창 없이 웹앱 쪽만 시험)
    if !CommandLine.arguments.contains("--no-prime") {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { _ = IOBluetoothDevice.pairedDevices() }
    }
  }

  func setState(_ s: String) {
    stateLine.title = s
    item.button?.title = chan != nil ? "EV3 ●" : "EV3"
  }

  @objc func cut() { closeChannel(why: "도우미 메뉴에서 끊음") }
  @objc func openWeb() { NSWorkspace.shared.open(URL(string: "https://scieninstarlab.github.io/starlab-ev3/")!) }

  // ── WebSocket 서버
  func startListener() {
    let ws = NWProtocolWebSocket.Options()
    ws.autoReplyPing = true
    ws.maximumMessageSize = 1 << 20
    ws.setClientRequestHandler(.main) { _, headers in
      let origin = headers.first { $0.name.lowercased() == "origin" }?.value ?? ""
      let ok = ALLOWED_ORIGINS.contains(origin)
      if !ok { NSLog("거절한 연결: origin=\(origin)") }
      return NWProtocolWebSocket.Response(status: ok ? .accept : .reject, subprotocol: nil)
    }
    let params = NWParameters.tcp
    params.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
    params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: PORT)!)
    params.allowLocalEndpointReuse = true
    do {
      let l = try NWListener(using: params)
      l.newConnectionHandler = { [weak self] c in self?.accept(c) }
      l.stateUpdateHandler = { [weak self] st in
        switch st {
        case .ready: self?.setState("웹앱 기다리는 중")
        case .failed(let e): self?.setState("열지 못함: \(e) — 도우미가 이미 켜져 있나요?")
        default: break
        }
      }
      l.start(queue: .main)
      listener = l
    } catch {
      setState("열지 못함: \(error)")
    }
  }

  /// 붙었지만 아직 아무 말도 안 한 웹앱(열 때 이어받을 수 있는지 살펴보는 탭) — 말을 하면 그 탭이 주인이 됨
  var guests: [NWConnection] = []

  func accept(_ c: NWConnection) {
    guests.append(c)
    c.stateUpdateHandler = { [weak self] st in
      guard let self else { return }
      switch st {
      case .ready:
        // hello: 지금 붙잡고 있는 브릭 · 다른 탭이 쓰는 중인지
        var brick: Any = NSNull()
        if self.chan != nil, let d = self.dev { brick = ["name": d.name ?? "브릭", "address": d.addressString ?? ""] }
        self.send(c, json: ["op": "hello", "version": VERSION, "brick": brick, "busy": self.client != nil])
        self.receive(c)
      case .failed, .cancelled:
        self.guests.removeAll { $0 === c }
        if self.client === c {
          self.client = nil
          self.left()
        }
      default: break
      }
    }
    c.start(queue: .main)
  }

  /// 이 탭을 주인으로 — 앞 탭은 놓음(브릭 연결은 그대로 넘겨줌)
  func promote(_ c: NWConnection) {
    if client === c { return }
    guests.removeAll { $0 === c }
    if let old = client {
      client = nil
      old.cancel()
    }
    client = c
    graceTimer?.invalidate()
    graceTimer = nil
  }

  /// 주인 웹앱이 떠남 — 브릭 연결은 GRACE 초 붙잡아 둠
  func left() {
    if chan == nil && !opening {
      closeChannel(why: nil)
      setState("웹앱 기다리는 중")
      return
    }
    setState("\(dev?.name ?? "브릭") 연결 유지 중 — 웹앱을 기다려요")
    graceTimer?.invalidate()
    graceTimer = Timer.scheduledTimer(withTimeInterval: GRACE, repeats: false) { [weak self] _ in
      guard let self, self.client == nil else { return }
      self.closeChannel(why: nil)
      self.setState("웹앱 기다리는 중")
    }
  }

  func receive(_ c: NWConnection) {
    c.receiveMessage { [weak self] data, ctx, _, err in
      guard let self, self.client === c || self.guests.contains(where: { $0 === c }) else { return }
      if err != nil { c.cancel(); return }
      if let md = ctx?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata {
        switch md.opcode {
        case .text:
          if let d = data {
            if let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any], (o["op"] as? String) == "media" {
              self.sendMedia(c)
            } else {
              self.promote(c)
              self.handle(d)
            }
          }
        case .binary: if let d = data, self.client === c { self.write(d) }
        case .close: c.cancel(); return
        default: break
        }
      }
      self.receive(c)
    }
  }

  func sendJSON(_ o: [String: Any]) {
    guard let c = client else { return }
    send(c, json: o)
  }

  func send(_ c: NWConnection, json o: [String: Any]) {
    guard let d = try? JSONSerialization.data(withJSONObject: o) else { return }
    let md = NWProtocolWebSocket.Metadata(opcode: .text)
    c.send(content: d, contentContext: .init(identifier: "t", metadata: [md]), isComplete: true, completion: .contentProcessed { _ in })
  }

  func sendBytes(_ d: Data) {
    guard let c = client else { return }
    let md = NWProtocolWebSocket.Metadata(opcode: .binary)
    c.send(content: d, contentContext: .init(identifier: "b", metadata: [md]), isComplete: true, completion: .contentProcessed { _ in })
  }

  func handle(_ d: Data) {
    guard let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let op = o["op"] as? String else { return }
    switch op {
    case "list":
      let all = (IOBluetoothDevice.pairedDevices() as? [IOBluetoothDevice]) ?? []
      let devs = all.map { dv -> [String: Any] in
        // EV3 = 장치 종류 '장난감'(8) 또는 이름에 EV3
        let ev3 = dv.deviceClassMajor == 0x08 || (dv.name ?? "").uppercased().contains("EV3")
        return ["name": dv.name ?? "?", "address": dv.addressString ?? "", "ev3": ev3, "connected": dv.isConnected()]
      }
      sendJSON(["op": "list", "devices": devs])
    case "adopt":
      // 새로 고친 웹앱이 붙잡아 둔 브릭 연결을 이어받음
      if chan != nil {
        sendJSON(["op": "adopt", "ok": true, "name": dev?.name ?? "브릭"])
        setState("\(dev?.name ?? "브릭") 연결됨")
      } else {
        sendJSON(["op": "adopt", "ok": false])
      }
    case "open":
      open(address: o["address"] as? String ?? "")
    case "close":
      closeChannel(why: "웹앱이 끊음")
    default: break
    }
  }

  // ── 그림 · 소리 — 이 맥의 EV3 Lab 에서
  /// EV3 Lab 앱 안의 BrickResources 폴더들(/Applications · ~/Applications, 이름에 MINDSTORMS 또는 EV3)
  func ev3LabResources() -> [(app: String, dir: URL)] {
    let fm = FileManager.default
    var out: [(String, URL)] = []
    let roots = [URL(fileURLWithPath: "/Applications"), fm.homeDirectoryForCurrentUser.appendingPathComponent("Applications")]
    for r in roots {
      guard let apps = try? fm.contentsOfDirectory(at: r, includingPropertiesForKeys: nil) else { continue }
      for a in apps where a.pathExtension == "app" {
        let n = a.deletingPathExtension().lastPathComponent
        if !(n.uppercased().contains("MINDSTORMS") || n.uppercased().contains("EV3")) || n.contains("STARLAB") { continue }
        let d = a.appendingPathComponent("Contents/MonoBundle/Resources/BrickResources")
        var isDir: ObjCBool = false
        if fm.fileExists(atPath: d.path, isDirectory: &isDir), isDir.boolValue { out.append((n, d)) }
      }
    }
    return out
  }

  func sendMedia(_ c: NWConnection) {
    DispatchQueue.global(qos: .userInitiated).async {
      var seen = Set<String>()
      var files: [[String: Any]] = []
      var apps: [String] = []
      for (app, dir) in self.ev3LabResources() {
        apps.append(app)
        guard let en = FileManager.default.enumerator(at: dir, includingPropertiesForKeys: nil) else { continue }
        for case let f as URL in en {
          let ext = f.pathExtension.lowercased()
          guard ext == "rgf" || ext == "rsf" else { continue }
          let k = ext + ":" + f.lastPathComponent.lowercased()
          if seen.contains(k) { continue }
          guard let d = try? Data(contentsOf: f), d.count <= 256 * 1024 else { continue }
          seen.insert(k)
          var cat = f.deletingLastPathComponent().lastPathComponent
          if cat == "files" { cat = "" }
          files.append(["op": "media-file", "kind": ext, "cat": cat, "file": f.lastPathComponent, "data": d.base64EncodedString()])
        }
      }
      DispatchQueue.main.async {
        for o in files { self.send(c, json: o) }
        self.send(c, json: ["op": "media-done", "count": files.count, "app": apps.first ?? NSNull()])
      }
    }
  }

  // ── 블루투스
  func open(address: String) {
    if opening { sendJSON(["op": "open", "ok": false, "error": "이미 연결하는 중이에요"]); return }
    closeChannel(why: nil)
    guard let dv = IOBluetoothDevice(addressString: address) else {
      sendJSON(["op": "open", "ok": false, "error": "브릭 주소가 잘못됐어요"]); return
    }
    dev = dv
    opening = true
    setState("\(dv.name ?? "브릭")에 연결하는 중…")
    var ch: IOBluetoothRFCOMMChannel?
    // EV3 는 SDP 질문에 대답하지 않아 채널 번호를 묻지 않고 1번으로 바로 엶
    let r = dv.openRFCOMMChannelAsync(&ch, withChannelID: 1, delegate: self)
    if r != kIOReturnSuccess {
      opening = false
      sendJSON(["op": "open", "ok": false, "error": "블루투스 채널을 열지 못했어요 (\(r))"])
      setState("웹앱 연결됨 · 브릭 연결 안 됨")
      return
    }
    openTimer?.invalidate()
    openTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in
      guard let self, self.opening else { return }
      self.opening = false
      ch?.close()
      self.sendJSON(["op": "open", "ok": false, "error": "30초 안에 브릭과 연결하지 못했어요 — 브릭이 켜져 있고 가까이 있는지 확인하세요"])
      self.setState("웹앱 연결됨 · 브릭 연결 안 됨")
    }
  }

  func rfcommChannelOpenComplete(_ ch: IOBluetoothRFCOMMChannel!, status e: IOReturn) {
    guard opening else { ch?.close(); return }
    opening = false
    openTimer?.invalidate()
    if e == kIOReturnSuccess, let ch {
      chan = ch
      let name = dev?.name ?? "브릭"
      sendJSON(["op": "open", "ok": true, "name": name])
      setState("\(name) 연결됨")
      if client == nil { left() }
    } else {
      sendJSON(["op": "open", "ok": false, "error": "브릭과 연결하지 못했어요 (\(e)) — 브릭이 켜져 있고, 다른 프로그램과 연결돼 있지 않은지 확인하세요"])
      setState("웹앱 연결됨 · 브릭 연결 안 됨")
    }
  }

  func rfcommChannelData(_ ch: IOBluetoothRFCOMMChannel!, data p: UnsafeMutableRawPointer!, length n: Int) {
    guard ch === chan else { return }
    sendBytes(Data(bytes: p, count: n))
  }

  func rfcommChannelClosed(_ ch: IOBluetoothRFCOMMChannel!) {
    guard ch === chan else { return }
    chan = nil
    sendJSON(["op": "closed", "why": "브릭과의 블루투스 연결이 끊겼어요 (브릭이 꺼졌거나 멀어졌어요)"])
    setState(client != nil ? "웹앱 연결됨 · 브릭 연결 안 됨" : "웹앱 기다리는 중")
  }

  func write(_ d: Data) {
    guard let ch = chan else { sendJSON(["op": "closed", "why": "브릭이 연결돼 있지 않아요"]); return }
    let mtu = max(Int(ch.getMTU()), 64)
    var bytes = [UInt8](d)
    var at = 0
    while at < bytes.count {
      let n = min(mtu, bytes.count - at)
      let r = bytes.withUnsafeMutableBytes { buf in ch.writeSync(buf.baseAddress! + at, length: UInt16(n)) }
      if r != kIOReturnSuccess {
        closeChannel(why: "브릭에 보내지 못했어요 (\(r))")
        return
      }
      at += n
    }
  }

  func closeChannel(why: String?) {
    graceTimer?.invalidate()
    graceTimer = nil
    if opening { opening = false; openTimer?.invalidate() }
    if let ch = chan {
      chan = nil
      ch.close()
      if let why { sendJSON(["op": "closed", "why": why]) }
    }
    dev?.closeConnection()
    dev = nil
    if item != nil { setState(client != nil ? "웹앱 연결됨 · 브릭 연결 안 됨" : "웹앱 기다리는 중") }
  }

  func applicationWillTerminate(_ n: Notification) { closeChannel(why: "도우미를 끝냄") }
}

let app = NSApplication.shared
let bridge = Bridge()
app.delegate = bridge
app.setActivationPolicy(.accessory)
app.run()
