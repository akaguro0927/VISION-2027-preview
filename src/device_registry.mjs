// 配列の順序は既定のホイールのスロット。機能キーと配列順は保存済みの操作値にも使う。
// 画面で使う既定値。実機への割当と送信間隔は、機材で確認してから決める。
/**
 * @typedef {{k: 't', v: 0 | 1}} Toggle
 * @typedef {{k: 'e', v: number, o: string[], readOptions?: string[]}} Options
 * @typedef {{k: 'r', v: number, min: number, max: number, st: number, u: string}} Range
 * @typedef {{k: 'd', v?: never}} Detail
 * @typedef {{c: string, main?: boolean, cmd?: string, cap?: string, offset?: number, model?: string, cloudField?: string} & (Toggle | Options | Range | Detail)} DeviceFunction
 */
/** @typedef {'ble' | 'cloud'} Link */
/** @typedef {{sendIntervalMs?: Partial<Record<Link, number | null>>}} DeviceTiming */
/** @typedef {{id: Lowercase<string>, code: string, controls: DeviceFunction[], localControls?: DeviceFunction[]} & DeviceTiming} RegistryDevice */
/** @satisfies {RegistryDevice[]} */
export const DEVICE_REGISTRY = [
  {
    id: 'light', code: 'LIGHT', controls: [
      { c: 'POWER', k: 't', v: 1, model: 'power', cloudField: 'power' },
      { c: 'SCENE', k: 'e', v: 1, o: ['READ', 'FOCUS', 'RELAX', 'NIGHT'] },
      { c: 'TEMP', k: 'r', v: 4200, min: 2700, max: 6500, st: 100, u: 'K', cmd: 'setColorTemperature', model: 'colorTemperature', cloudField: 'colorTemperature' },
      { c: 'BRIGHT', k: 'r', v: 72, min: 0, max: 100, st: 5, u: '%', cmd: 'setBrightness', main: true, model: 'brightness', cloudField: 'brightness' },
      { c: 'TIMER', k: 'r', v: 30, min: 0, max: 120, st: 10, u: 'm' },
      { c: 'AUTO', k: 't', v: 1 },
      { c: 'DETAIL', k: 'd' },
    ],
    localControls: [
      { c: 'POWER', k: 't', v: 1, cap: 'power' },
      { c: 'TEMP', k: 'r', v: 4200, min: 2700, max: 6500, st: 1, u: 'K', cmd: 'setColorTemperature', cap: 'colorTemperature' },
      { c: 'BRIGHT', k: 'r', v: 72, min: 1, max: 100, st: 1, u: '%', cmd: 'setBrightness', main: true, cap: 'brightness' },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'plug', code: 'PLUG', controls: [
      { c: 'POWER', k: 't', v: 1, main: true, model: 'power', cloudField: 'power' },
      { c: 'TIMER', k: 'r', v: 0, min: 0, max: 120, st: 10, u: 'm' },
      { c: 'LIMIT', k: 'r', v: 800, min: 0, max: 1500, st: 50, u: 'W' },
      { c: 'SCHED', k: 't', v: 0 },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'curtain', code: 'CURTAIN', controls: [
      { c: 'OPEN', k: 'r', v: 60, min: 0, max: 100, st: 5, u: '%', cmd: 'setPosition', main: true, model: 'opening' },
      { c: 'SPEED', k: 'e', v: 1, o: ['SLOW', 'STD', 'FAST'] },
      { c: 'SCHED', k: 't', v: 1 },
      { c: 'AUTO', k: 't', v: 0 },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'fan', code: 'FAN', controls: [
      { c: 'POWER', k: 't', v: 1, model: 'power', cloudField: 'power' },
      { c: 'SPEED', k: 'r', v: 3, min: 1, max: 8, st: 1, u: '', main: true, model: 'speed', cloudField: 'fanSpeed' },
      { c: 'SWING', k: 't', v: 0, model: 'oscillation' },
      { c: 'TIMER', k: 'r', v: 60, min: 0, max: 240, st: 15, u: 'm' },
      { c: 'DETAIL', k: 'd' },
    ],
    localControls: [
      { c: 'POWER', k: 't', v: 1, cap: 'power' },
      { c: 'SPEED', k: 'r', v: 38, min: 1, max: 100, st: 1, u: '%', cap: 'fanSpeed', main: true },
      { c: 'MODE', k: 'e', v: 0, o: ['NORMAL', 'NATURAL', 'SLEEP', 'BABY'], cap: 'fanMode', offset: 1 },
      { c: 'SWING', k: 't', v: 0, cap: 'horizontalOscillation' },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'aircon', code: 'AIR', controls: [
      { c: 'POWER', k: 't', v: 1, model: 'power' },
      { c: 'MODE', k: 'e', v: 0, o: ['COOL', 'HEAT', 'DRY', 'AUTO'], model: 'mode' },
      { c: 'TEMP', k: 'r', v: 24, min: 16, max: 30, st: 0.5, u: '°', main: true },
      { c: 'SPEED', k: 'e', v: 3, o: ['LOW', 'MID', 'HIGH', 'AUTO'], model: 'speed' },
      { c: 'SWING', k: 't', v: 1, model: 'oscillation' },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'tv', code: 'TV', controls: [
      { c: 'POWER', k: 't', v: 0, model: 'power' },
      { c: 'VOL', k: 'r', v: 18, min: 0, max: 50, st: 1, u: '', main: true, model: 'volume' },
      { c: 'CH', k: 'r', v: 4, min: 1, max: 12, st: 1, u: '', model: 'channel' },
      { c: 'INPUT', k: 'e', v: 0, o: ['TV', 'HDMI1', 'HDMI2'] },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'humid', code: 'HUMID', controls: [
      { c: 'POWER', k: 't', v: 1, model: 'power', cloudField: 'power' },
      { c: 'LEVEL', k: 'r', v: 50, min: 30, max: 70, st: 5, u: '%', main: true, model: 'mist' },
      { c: 'MODE', k: 'e', v: 1, o: ['QUIET', 'STD', 'BOOST'], model: 'mode' },
      { c: 'TIMER', k: 'r', v: 0, min: 0, max: 240, st: 30, u: 'm' },
      { c: 'DETAIL', k: 'd' },
    ],
    localControls: [
      { c: 'POWER', k: 't', v: 1, cap: 'power' },
      { c: 'LEVEL', k: 'r', v: 50, min: 1, max: 100, st: 1, u: '%', cap: 'mistLevel', main: true },
      { c: 'MODE', k: 'e', v: 1, o: ['MANUAL 50%', 'AUTO'], readOptions: ['MANUAL', 'AUTO'], cap: 'humidifierMode' },
      { c: 'DETAIL', k: 'd' },
    ],
  },
  {
    id: 'lock', code: 'LOCK', controls: [
      { c: 'LOCK', k: 't', v: 1, main: true, model: 'lock', cloudField: 'lockState' },
      { c: 'AUTO', k: 't', v: 1 },
      { c: 'DELAY', k: 'r', v: 30, min: 0, max: 180, st: 15, u: 's' },
      { c: 'DETAIL', k: 'd' },
    ],
  },
];

// セッションの登録情報と機種別の台帳は別々に扱う。未登録の端末は旧 scene と同様に動く。
/** @type {Map<string, RegistryDevice>} */
export const DEVICE_BY_ID = new Map(DEVICE_REGISTRY.map(d => [d.id, d]));

/** @param {{c: string}} f */
export const powerControl = f => f.c === 'POWER' || f.c === 'LOCK';

/** @param {{switchbotId?: string, target?: string}} dev @param {{c: string, cap?: string, cmd?: string}} f @param {boolean} local @param {string} mode */
export function writeRoute(dev, f, local, mode) {
  if (dev.target === 'model') return 'model';
  if (local) return f.cap ? 'ble' : 'unsupported';
  return mode === 'api' && dev.switchbotId?.trim() && (powerControl(f) || f.cmd) ? 'cloud' : 'model';
}

/** @param {{switchbotStatusType?: string, switchbotId?: string, target?: string}} dev @param {DeviceFunction} f @param {Record<string, string[]>} models */
export function cloudReadField(dev, f, models) {
  if (dev.target === 'model' || !dev.switchbotId?.trim()) return null;
  const fields = dev.switchbotStatusType && models[dev.switchbotStatusType];
  return f.cloudField && fields && fields.includes(f.cloudField) ? f.cloudField : null;
}

/** @param {{id: string} & DeviceTiming} dev @param {Link} link */
export function sendIntervalMs(dev, link) {
  const measured = dev.sendIntervalMs?.[link] ?? DEVICE_BY_ID.get(dev.id)?.sendIntervalMs?.[link];
  return typeof measured === 'number' && Number.isSafeInteger(measured) && measured >= 0 ? measured : 510;
}
