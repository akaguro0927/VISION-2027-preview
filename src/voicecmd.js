// 声の命令を画面の動きにつなぐ係。
// 声のサーバー（tools/voice/commands.py）が言葉を命令に変えて {"type":"cmd", action, ...} を送ってくる（voice.js が vw-voice で配る）。
// ここでは action の名前ごとに「係」を登録しておき、届いたら呼ぶ。
//
// これから作る物を声に対応させる時（docs/声で動かす決まり.md）:
//   1) config/voice_commands.json の custom.list に言葉と action を足す（ready は消すか true）
//   2) その物の JS で  import { onVoice } from './voicecmd.js';  onVoice('city.rain', ({ args }) => { ... });
//   3) 画面を開いてコンソールに "voice: no handler" が出ないか見る（辞書にあって係が無い action を起動時に知らせる）
//   文字から試す：window.__voice.ask('エアコンを25度にして')   命令だけ試す：window.__vcmd.run({action:'wheel.open'})
import { deviceResultText, LOCAL_OBSERVATION_MS, visibleDeviceStatus } from './devices.js';
import { fmt, LOCAL_CONTROL_LABELS, LOCAL_DEVICE_NAMES, localDeviceControls, stepVal } from './functions.js';

const handlers = {};
export function onVoice(action, fn) { handlers[action] = fn; }

export async function runVoice(cmd, signal) {
  const fn = handlers[cmd.action];
  if (!fn) { console.warn('voice: no handler for', cmd.action, cmd); return false; }
  if (signal?.aborted) return false;
  try { return (await fn(cmd, signal)) !== false; } catch (e) { console.warn('voice: handler failed', cmd.action, e); return false; }
}

addEventListener('vw-voice', (e) => { if (e.detail?.type === 'cmd' && e.detail.applied === undefined) runVoice(e.detail); });
window.__vcmd = { run: runVoice, handlers };

const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function until(ok, ms = 3000) {
  const t0 = performance.now();
  while (!ok() && performance.now() - t0 < ms) await new Promise(r => requestAnimationFrame(r));
  return ok();
}

// 起動の時に、辞書にあるのに係が無い action を知らせる（作り忘れの見張り）
async function checkCoverage() {
  try {
    const d = await (await fetch('config/voice_commands.json', { cache: 'no-store' })).json();
    const want = ['wheel.open', 'wheel.close', 'wheel.back', 'wheel.page', 'device.select', 'device.set', 'device.local.set',
      'device.status', 'detail.open', 'stage.fire',
      ...(d.custom?.list || []).filter(c => c.ready !== false).map(c => c.action)];
    const miss = [...new Set(want)].filter(a => !handlers[a]);
    const trainOnly = new Set((d.custom?.list || []).filter(c => c.scene === 'train').map(c => c.action));
    const missingHere = miss.filter(action => !trainOnly.has(action));
    if (missingHere.length) console.warn('voice: no handler for', missingHere.join(', '));
    const later = (d.custom?.list || []).filter(c => c.ready === false).map(c => c.action);
    if (later.length) console.info('voice: waiting for handlers (ready:false)', [...new Set(later)].join(', '));
  } catch (e) { console.warn('voice: coverage check failed', e); }
}

// ---- 今ある物（ホイール・機器・詳細の窓・背景の物）の係。main.js から一度だけ呼ぶ ----
export function bindVoice({ wheel, gesture, devices, stage, onStage, toast }) {
  const list = () => devices.list().slice().sort((a, b) => a.slot - b.slot);
  const per = () => wheel.segs.length;                     // 1ページのコマの数

  async function openWheel() {
    if (!gesture.open) gesture.setOpen(true);
    return until(() => wheel.reveal > 0.97, 4000);
  }
  async function toRing1() {
    for (let i = 0; i < 2 && wheel.stage !== 'ring1'; i++) { wheel.back(); await wait(250); }
  }
  // その機器の2重目を開いて見せる（開いていればそのまま）
  async function showDevice(id) {
    const idx = list().findIndex(d => d.id === id);
    if (idx < 0) { toast('NO DEVICE'); return null; }
    await openWheel();
    if (wheel.stage !== 'ring1' && wheel.dev?.id === id) return wheel.dev;
    await toRing1();
    const page = Math.floor(idx / per());
    if (wheel.page !== page) {
      wheel.turnPage(page - wheel.page, devices);
      await until(() => wheel.page === page && !(wheel.swapT > 0), 3000);
    }
    wheel.openRing2(idx - page * per(), devices);
    await wait(450);                                       // 2重目が開く演出を見せてから値を動かす
    return wheel.dev?.id === id ? wheel.dev : null;
  }
  // 命令の機器を決める：言われた機器 > 今開いている機器（その機能があれば）> 辞書の guess
  function pickDevice(c) {
    if (c.device) return c.device;
    const cur = wheel.stage !== 'ring1' ? wheel.dev : null;
    if (cur) {
      const fns = wheel.fnsOf(cur);
      if (!c.func && !c.option) return cur.id;
      if (c.func && fns.some(f => f.c === c.func || (c.func === 'MIST' && cur.id === 'humid' && f.c === 'LEVEL'))) return cur.id;
      if (c.option && fns.some(f => f.o?.includes(c.option))) return cur.id;
    }
    return c.guess || null;
  }
  // 値を決める（数字・選択肢・上げる/下げる・最大/最小）
  function nextValue(f, now, c) {
    if (c.option != null && f.k === 'e') return Math.max(0, f.o.indexOf(c.option));
    if (c.value != null) {
      if (f.k === 't') return c.value ? 1 : 0;
      if (f.k === 'e') return Math.min(f.o.length - 1, Math.max(0, Math.round(c.value)));
      return Math.min(f.max, Math.max(f.min, Math.round(c.value / f.st) * f.st));
    }
    if (c.op === 'max') return f.k === 'r' ? f.max : f.k === 't' ? 1 : f.o.length - 1;
    if (c.op === 'min') return f.k === 'r' ? f.min : 0;
    if (c.op === 'up' || c.op === 'down') {
      const d = c.op === 'up' ? 1 : -1;
      if (f.k === 't') return d > 0 ? 1 : 0;
      if (f.k === 'e') return stepVal(f, now, d);
      const n = Math.max(1, Math.round((f.max - f.min) / 10 / f.st));   // 1回で幅の1割くらい
      let v = now; for (let i = 0; i < n; i++) v = stepVal(f, v, d);
      return v;
    }
    return now;
  }

  onVoice('wheel.open', () => openWheel());
  onVoice('wheel.close', () => gesture.setOpen(false));
  onVoice('wheel.back', () => wheel.back());
  onVoice('wheel.page', async (c) => { await openWheel(); await toRing1(); wheel.turnPage(c.dir || 1, devices); });
  onVoice('device.select', async (c) => { const id = pickDevice(c); if (id) await showDevice(id); });

  onVoice('device.set', async (c, signal) => {
    const id = pickDevice(c);
    if (!id) { toast('WHICH DEVICE?'); return; }
    const local = devices.isLocal(id);
    if (local && !c.device && (wheel.stage === 'ring1' || wheel.dev?.id !== id)) { toast('WHICH DEVICE?'); return; }
    const dev = await showDevice(id);
    if (!dev || signal?.aborted) return false;
    const fns = wheel.fnsOf(dev), vals = wheel.valsOf(dev);
    const code = c.func === 'MIST' && id === 'humid' ? 'LEVEL' : c.func;
    if (local && id === 'humid' && c.func === 'LEVEL') { toast('USE 加湿量'); return; }
    let i = -1;
    if (c.option) i = fns.findIndex(f => f.o?.includes(c.option));
    if (i < 0 && code) i = fns.findIndex(f => f.c === code);
    if (i < 0 && c.func === 'POWER') i = fns.findIndex(f => f.k === 't' && f.main);   // 鍵など POWER が無い機器
    if (i < 0 && local && (code || c.option)) { toast('UNSUPPORTED'); return; }
    if (i < 0) i = Math.max(0, fns.findIndex(f => f.main));
    const f = fns[i];
    if (!f || f.k === 'd') return;
    const reported = devices.observed(id, f);
    if (local && (c.op === 'up' || c.op === 'down') && reported == null) { toast('UNKNOWN'); return; }
    if (local && c.value != null && (!Number.isInteger(c.value) ||
        c.value < (f.min ?? 0) || c.value > (f.max ?? (f.o ? f.o.length - 1 : 1)))) { toast('OUT OF RANGE'); return; }
    wheel.m.focus = i;
    vals[i] = nextValue(f, reported ?? vals[i], c);
    wheel.send(f, vals[i]);
    if (!local && wheel.showDeviceDiagnostics) toast(`${dev.code}  ${f.c}  ${fmt(f, vals[i])}`, undefined, true);
  });

  onVoice('device.local.set', async ({ device, capability, value }) => {
    const valid = (device === 'soundcore' && capability === 'volume' && Number.isInteger(value) && value >= 0 && value <= 100)
      || (device === 'warmer' && capability === 'power' && value === 0);
    if (!valid) return;
    const name = LOCAL_DEVICE_NAMES[device];
    if (!devices.isLocal(device)) { toast(`${name}の実機設定を確認してください。`); return; }
    const control = localDeviceControls(device).find(f => f.cap === capability);
    const result = await devices.setValue({ id: device }, control, value);
    if (result.skipped) return;
    const setting = result.ok ? `${LOCAL_CONTROL_LABELS[control.c]} ${fmt(control, value)}　` : '';
    const status = visibleDeviceStatus(deviceResultText(result), wheel.showDeviceDiagnostics);
    if (status) toast(`${name}　${setting}${status}`, undefined, status !== 'ERROR');
  });

  onVoice('device.status', async ({ device }) => {
    if (!Object.hasOwn(LOCAL_DEVICE_NAMES, device)) return;
    const name = LOCAL_DEVICE_NAMES[device];
    if (!devices.isLocal(device)) { toast(`${name}の実機設定を確認してください。`); return; }
    const result = await devices.readLocal(device);
    const remaining = result.observedAt * 1000 + LOCAL_OBSERVATION_MS - Date.now();
    const mode = devices.status(device);
    if (result.code === 'busy' || mode === 'PENDING') { toast(`${name}と通信中です。`); return; }
    const values = [];
    if (result.ok && mode === 'READ BACK' && remaining > 0) {
      for (const f of localDeviceControls(device)) {
        const v = devices.observed(device, f);
        if (v != null) values.push(`${LOCAL_CONTROL_LABELS[f.c]} ${fmt(f, v)}`);
      }
    }
    if (values.length) toast(`${name}　${values.join(' / ')}`, remaining);
    else toast(`${name}の状態を確認できませんでした。`);
  });

  onVoice('detail.open', async (c) => {
    const id = pickDevice(c) || wheel.dev?.id;
    if (!id) { toast('WHICH DEVICE?'); return; }
    const dev = await showDevice(id); if (!dev) return;
    // 選ぶ印（focus）は今の機能のまま。DETAIL のコマに置くと文字盤が描けない（手で開く時も置かない）
    wheel.stage = 'detail'; wheel.sfx?.play('detail'); wheel.onStage?.('detail', dev);
  });

  // 背景の動く物：ホイールを閉じて見せてから動かす。lamp は望む状態（want）と同じなら何もしない
  onVoice('stage.fire', async (c, signal) => {
    if (gesture.open) { gesture.setOpen(false); await until(() => wheel.reveal < 0.05, 3000); }
    if (signal?.aborted) return false;
    const all = Object.values(stage.items || {});
    for (const name of c.items || []) {
      // 名前で探し、無ければ種類で探す（アーマーの部品は helmet / plate_L … で、種類が armor）
      let its = stage.items[name] ? [stage.items[name]] : all.filter(it => it.name.startsWith(name));
      if (!its.length) its = all.filter(it => it.kind === name);
      if (!its.length) console.warn('voice: no stage item', name);
      for (const it of its) {
        if (it.kind === 'lamp' && c.want && (c.want === 'dark') === stage.isDark()) continue;
        stage.fire(it); onStage?.(it);
        if (it.kind === 'armor') break;                   // 組み立ては1回始めれば全部動く
      }
    }
  });

  setTimeout(checkCoverage, 3000);   // ほかの物が係を登録し終えてから見る
}
