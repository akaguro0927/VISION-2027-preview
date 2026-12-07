import { DEVICE_REGISTRY } from './device_registry.mjs';

// 2重目に並ぶ「機器ごとの機能」。k: t=ON/OFF, r=範囲, e=選択肢, d=詳細（3Dウィンドウを開く）
// cmd は SwitchBot に送るコマンド名（api モードのとき）。無い物は画面の中だけで動く。
/** @typedef {import('./device_registry.mjs').DeviceFunction} DeviceFunction */
/**
 * @typedef {{c: string, k: 'color', cap: string}} ColorControl
 * @typedef {import('./device_registry.mjs').Options & {c: string, dev: string}} MapDeviceOption
 */
// wheel_map.js が初期化時に MAP の扇を登録する。未知の機器 ID は呼び出し元で扱う。
/** @typedef {typeof DEVICE_REGISTRY[number]['id']} DeviceId */
/** @typedef {Record<DeviceId, DeviceFunction[]> & Partial<Record<string, DeviceFunction[]>> & {map?: MapDeviceOption[]}} DeviceMenus */
export const FUNCTIONS = /** @type {DeviceMenus} */ (
  Object.fromEntries(DEVICE_REGISTRY.map(device => [device.id, device.controls]))
);

// Bluetooth で使える機能。3D のアニメーションと同じキー c を使う。
/** @param {string[]} ids */
export function useLocalFunctions(ids) {
  for (const device of DEVICE_REGISTRY) {
    if (device.localControls && ids.includes(device.id)) FUNCTIONS[device.id] = device.localControls;
  }
}

export const LOCAL_DEVICE_NAMES = {
  light: 'フロアライト', fan: 'サーキュレーター', humid: '加湿器', warmer: 'キャンドルウォーマー', soundcore: 'SoundCore 2',
};
export const LOCAL_CONTROL_LABELS = {
  POWER: '電源', BRIGHT: '明るさ', TEMP: '色温度', RGB: 'RGB カラー', SPEED: '風量', MODE: '運転モード',
  SWING: '水平首振り', LEVEL: '加湿量', HEAT: '出力', VOL: '音量',
};
/** @type {Partial<Record<string, Array<{c: string, cap: string, k: 'color' | 't' | 'r', min?: number, max?: number, st?: number, u?: string}>>>} */
const PANEL_CONTROLS = {
  light: [{ c: 'RGB', k: 'color', cap: 'rgbColor' }],
  warmer: [{ c: 'POWER', k: 't', cap: 'power' }, { c: 'HEAT', k: 'r', min: 1, max: 100, u: '%', st: 1, cap: 'heatLevel' }],
  soundcore: [{ c: 'VOL', k: 'r', min: 0, max: 100, u: '%', st: 1, cap: 'volume' }],
};
/** @param {string} id */
export function localDeviceControls(id) {
  return [...(FUNCTIONS[id] ?? []).filter(f => f.cap), ...(PANEL_CONTROLS[id] ?? [])];
}

/** @type {Partial<Record<string, string>>} */
const ICON_OF = { OPEN: 'OPEN', SCHED: 'SCHED' };
/** @param {DeviceFunction} f */
export const iconOf = (f) => ICON_OF[f.c] || f.c;

/**
 * @param {DeviceFunction} f
 * @param {number} v
 */
export function frac(f, v) {
  if (f.k === 't') return v ? 1 : 0;
  if (f.k === 'e') return (v + 1) / f.o.length;
  if (f.k === 'r') return (v - f.min) / (f.max - f.min);
  return 0;
}
/**
 * @param {DeviceFunction | ColorControl} f
 * @param {number} v
 */
export function fmt(f, v) {
  if (f.k === 't') return v ? 'ON' : 'OFF';
  if (f.k === 'e') return (f.readOptions ?? f.o)[v];
  if (f.k === 'r') return (f.st < 1 ? Number(v).toFixed(1) : String(Math.round(v))) + f.u;
  if (f.k === 'color') return `#${v.toString(16).padStart(6, '0')}`;
  return 'OPEN';
}
/**
 * @param {DeviceFunction} f
 * @param {number} x 弧の上の位置（0〜1）
 */
export function fromFrac(f, x) {
  x = Math.min(1, Math.max(0, x));
  if (f.k === 't') return x > 0.5 ? 1 : 0;
  if (f.k === 'e') return Math.min(f.o.length - 1, Math.floor(x * f.o.length));
  if (f.k === 'r') return Math.round((f.min + (f.max - f.min) * x) / f.st) * f.st;
  return 0;
}
/**
 * @param {DeviceFunction} f
 * @param {number} v
 * @param {number} d
 */
export function stepVal(f, v, d) {
  if (f.k === 't') return v ? 0 : 1;
  if (f.k === 'e') return (v + d + f.o.length) % f.o.length;
  if (f.k === 'r') return Math.max(f.min, Math.min(f.max, Math.round((v + d * f.st) * 100) / 100));
  return v;
}

/** Summary of the selected cloud controls. A slot may report its main value without reporting power.
 * @param {{tracksCloudControl(id: string, f: DeviceFunction): boolean, observed(id: string, f: DeviceFunction): number | undefined}} devices
 * @param {string} id
 * @param {DeviceFunction[]} controls
 */
export function cloudState(devices, id, controls) {
  const p = controls.find(f => f.c === 'POWER');
  const main = controls.find(f => f.main);
  const tracksPower = p && devices.tracksCloudControl(id, p);
  const tracksMain = main && devices.tracksCloudControl(id, main);
  if (!tracksPower && !tracksMain) return null;
  const power = tracksPower ? devices.observed(id, p) : undefined;
  const v = tracksMain ? devices.observed(id, main) : undefined;
  if (power === 0) return { on: false, text: 'OFF', frac: 0 };
  const unknown = { on: false, text: 'UNKNOWN', frac: 0 };
  if (tracksPower && power == null) return unknown;
  if (!tracksMain || main.c === 'POWER') return { on: true, text: 'ON', frac: 1 };
  if (v == null) return unknown;
  if (main.c === 'LOCK') return { on: !!v, text: v ? 'LOCKED' : 'OPEN', frac: v ? 1 : 0 };
  return { on: true, text: (tracksPower ? 'ON  ' : '') + fmt(main, v), frac: frac(main, v) };
}
