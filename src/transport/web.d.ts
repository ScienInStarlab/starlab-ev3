// WebHID · Web Serial 에서 쓰는 부분만 (외부 타입 패키지 없이)
interface HIDInputReportEvent extends Event {
  readonly device: HIDDevice;
  readonly reportId: number;
  readonly data: DataView;
}
interface HIDDevice extends EventTarget {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener(type: 'inputreport', listener: (e: HIDInputReportEvent) => void): void;
  removeEventListener(type: 'inputreport', listener: (e: HIDInputReportEvent) => void): void;
}
interface HIDConnectionEvent extends Event {
  readonly device: HIDDevice;
}
interface HID extends EventTarget {
  requestDevice(o: { filters: { vendorId?: number; productId?: number }[] }): Promise<HIDDevice[]>;
  getDevices(): Promise<HIDDevice[]>;
  addEventListener(type: 'disconnect', listener: (e: HIDConnectionEvent) => void): void;
  removeEventListener(type: 'disconnect', listener: (e: HIDConnectionEvent) => void): void;
}
interface SerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
  bluetoothServiceClassId?: number | string;
}
interface SerialPort extends EventTarget {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  getInfo(): SerialPortInfo;
  setSignals?(s: { dataTerminalReady?: boolean; requestToSend?: boolean; break?: boolean }): Promise<void>;
}
interface Serial extends EventTarget {
  requestPort(o?: { filters?: SerialPortInfo[]; allowedBluetoothServiceClassIds?: (number | string)[] }): Promise<SerialPort>;
  getPorts(): Promise<SerialPort[]>;
}
interface Navigator {
  readonly hid?: HID;
  readonly serial?: Serial;
}
