// 미리 만든 로봇 모양 — 조립도를 보고 three.js 상자 · 원통으로 단순하게 그림(부품 모양 받기 없이 바로 뜸).
// 좌표: 앞 = +x, 위 = +y, 오른쪽 = +z, 바닥 y = 0, 두 바퀴 축 가운데가 도는 중심. 단위 cm.
import * as THREE from 'three';
import type { Mount } from './drive';

export interface PresetRobot {
  id: string;
  obj: THREE.Object3D;
  mounts: { color?: Mount[]; ultra?: Mount[] };
  wheel: number;
  track: number;
  radius: number;
  /** 잡은 캔 가운데 — 로봇 가운데에서 앞으로 cm */
  hold?: number;
  ko: string;
  en: string;
  /** 집게(바퀴 아닌 첫 모터) 각도에 맞춰 모양을 움직임 — 있으면 기본 집게발은 그리지 않음 */
  grip?: (deg: number) => void;
}

const LEGO = {
  black: 0x1b1b1b,
  cyan: 0x3ec6d9,
  azure: 0x8fd8e8,
  white: 0xf2f2f2,
  yellow: 0xf6c82c,
  pink: 0xb03a7a,
  gray: 0x9aa0a6,
  dark: 0x4b5563,
};

function part(g: THREE.Object3D, size: [number, number, number], at: [number, number, number], color: number, round = false): THREE.Mesh {
  const m = new THREE.Mesh(
    round ? new THREE.CylinderGeometry(size[0], size[0], size[1], 28) : new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.55 }),
  );
  if (round) m.rotation.x = Math.PI / 2;
  m.position.set(...at);
  g.add(m);
  return m;
}

/**
 * 레스큐 베이직 Ver.라지모터 (스파이크 프라임) — 조립도 그대로의 짜임:
 * 큰 모터 두 개(A 왼쪽 · B 오른쪽)가 기어 줄로 한쪽 앞뒤 바퀴를 함께 돌림(네 바퀴 굴림),
 * 바닥에 컬러 센서 둘(D 왼쪽 · E 오른쪽), 앞 아래 거리 센서(F),
 * 세워 둔 큰 모터(C)가 노란 팔로 앞 우리(검은 틀 + 하늘색 빔)를 내려 캔을 가둠.
 */
export function rescueBasicLarge(): PresetRobot {
  const g = new THREE.Group();
  const AX = 5.6; // 앞뒤 바퀴 축이 가운데서 떨어진 거리
  const WR = 2.8; // 바퀴 반지름(56 mm)
  const WZ = 7.6; // 바퀴 가운데의 옆 자리
  // 바닥 틀 — 양옆 검은 빔(기어 줄이 들어 있음)과 가로 빔
  for (const s of [-1, 1]) {
    part(g, [17, 1.6, 0.8], [0, WR, s * 6.2], LEGO.black);
    part(g, [17, 0.8, 0.8], [0, WR + 1.4, s * 6.2], LEGO.black);
    // 기어 줄 — 회색 · 베이지 기어
    for (const x of [-AX, -AX / 2, 0, AX / 2, AX]) part(g, [x === 0 || Math.abs(x) === AX ? 2.2 : 1.1, 0.5, 0], [x, WR, s * 5.6], x === 0 ? LEGO.gray : 0xd9c08a, true);
    // 앞바퀴 — 하늘색 56 mm 휠
    part(g, [WR, 2.6, 0], [AX, WR, s * WZ], LEGO.azure, true);
    part(g, [WR * 0.55, 2.7, 0], [AX, WR, s * WZ], LEGO.black, true);
    // 뒷바퀴 — 58 mm 플라스틱 옴니휠(검은 판 둘 사이에 작은 롤러가 둘레로 돌아가며 엇갈려 붙음)
    const OR = 2.9;
    for (const dz of [-0.55, 0.55]) part(g, [OR - 0.7, 0.35, 0], [-AX, OR, s * WZ + dz], LEGO.dark, true);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 4, 10), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.8 }));
      roll.position.set(-AX + Math.cos(a) * (OR - 0.45), OR + Math.sin(a) * (OR - 0.45), s * WZ + (i % 2 ? 0.55 : -0.55));
      roll.rotation.z = a; // 롤러 축 = 바퀴 둘레 방향
      g.add(roll);
    }
  }
  part(g, [3, 0.8, 11.6], [AX + 1.5, 1.6, 0], LEGO.pink);
  part(g, [3, 0.8, 11.6], [-AX - 1, 2.4, 0], LEGO.black);
  // 바퀴 모터 둘(누운 큰 모터)
  for (const s of [-1, 1]) {
    part(g, [7.2, 3.6, 3.8], [-1, 6.2, s * 2.2], LEGO.cyan);
    part(g, [2.4, 3.6, 3.8], [-4.6, 6.2, s * 2.2], LEGO.white);
  }
  // 컬러 센서 둘 — 바닥 가까이(검은 몸 + 흰 눈)
  for (const s of [-1, 1]) {
    part(g, [2.2, 2.2, 2.2], [6.8, 1.6, s * 2.4], LEGO.black);
    part(g, [0.9, 0.3, 0], [6.8, 0.45, s * 2.4], LEGO.white, true).rotation.x = 0;
  }
  // 거리 센서 — 앞 아래 흰 몸 + 눈 둘
  part(g, [2.4, 2.4, 5.6], [9.4, 3.2, 0], LEGO.white);
  for (const s of [-1, 1]) part(g, [0.9, 0.4, 0], [10.7, 3.2, s * 1.4], LEGO.black, true).rotation.z = Math.PI / 2;
  // 허브 — 뒤 위(노랑 + 흰 판)
  part(g, [8.8, 3.2, 5.6], [-5.2, 9.9, 2.4], LEGO.yellow);
  part(g, [8.6, 0.6, 5.4], [-5.2, 11.7, 2.4], LEGO.white);
  part(g, [11, 1, 0.8], [-3.6, 8.2, 6.4], LEGO.black);
  // 우리 모터(세운 큰 모터) + 위 분홍 연결
  const PX = 2.6, PY = 13.2;
  part(g, [3.8, 7, 3.6], [PX, 8.6, -1.6], LEGO.cyan);
  part(g, [3.8, 2.6, 3.6], [PX, 13, -1.6], LEGO.white);
  for (const s of [-1, 1]) part(g, [2.4, 2.4, 1.6], [PX, PY, s * 3.8], LEGO.pink);

  // 우리 — 모터 축(PX, PY)을 중심으로 돌아 올라감
  const arm = new THREE.Group();
  arm.position.set(PX, PY, 0);
  g.add(arm);
  const A = (size: [number, number, number], at: [number, number, number], c: number) => part(arm, size, [at[0] - PX, at[1] - PY, at[2]], c);
  // 노란 팔 둘 — 축에서 앞 아래로 비스듬히
  for (const s of [-1, 1]) {
    const len = Math.hypot(10, 9.5);
    const bar = A([len, 0.8, 0.8], [PX + 5, PY - 4.75, s * 5.2], LEGO.yellow);
    bar.rotation.z = -Math.atan2(9.5, 10);
  }
  // 앞 틀 — 검은 네모 틀(앞) + 양옆 하늘색 빔 두 줄 + 위 하늘색 빔
  const FX = 15.6;
  A([0.8, 5.4, 15.6], [FX, 3.4, 0], LEGO.black);
  for (const s of [-1, 1]) {
    for (const y of [1.6, 3.6]) A([7.6, 0.8, 0.8], [FX - 3.8, y, s * 7.4], LEGO.cyan);
    A([0.8, 5.4, 0.8], [FX - 7.6, 3.4, s * 7.4], LEGO.black);
  }
  A([0.8, 0.8, 15.6], [FX - 7.6, 6.2, 0], LEGO.cyan);

  // 0° = 올림(선 따라갈 때), 집게 모터 + 90° = 바닥까지 내림(캔을 가둠)
  const grip = (deg: number) => {
    const t = Math.max(0, Math.min(1, deg / 90));
    arm.rotation.z = (1 - t) * 0.95;
  };
  grip(0);
  return {
    id: 'rescue-large',
    obj: g,
    mounts: { color: [{ fwd: 6.8, side: -2.4 }, { fwd: 6.8, side: 2.4 }], ultra: [{ fwd: 10.6, side: 0 }] },
    wheel: 5.6,
    track: 15.2,
    radius: 8.4,
    hold: 13.3,
    ko: '레스큐 베이직 Ver.라지모터',
    en: 'Rescue Basic (large motors)',
    grip,
  };
}

export const PRESETS: Record<string, () => PresetRobot> = { 'rescue-large': rescueBasicLarge };
