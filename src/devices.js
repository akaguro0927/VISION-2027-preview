import { cloudControlField, cloudControlValue, cloudReader, cloudSnapshot } from './cloud_observation.mjs';
import { DEVICE_BY_ID, powerControl, sendIntervalMs, writeRoute } from './device_registry.mjs';
import { visitorResetGeneration, visitorResetting } from './visitor_session.js';

// These cloud remote buttons move one step per command, with no numeric parameter.
const STEP_COMMANDS = new Set(['brightnessUp', 'brightnessDown', 'volumeAdd', 'volumeSub', 'channelAdd', 'channelSub']);
const LOCAL_PATH = '/api/local-devices';
export const LOCAL_OBSERVATION_MS = 5000;
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export async function localDeviceIds() {
  if (location.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(location.hostname)) return [];
  // A static host has no local adapter. An unavailable registry may still contain bindings.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(LOCAL_PATH, { cache: 'no-store', signal: AbortSignal.timeout(2000) });
      if (response.status === 404) return [];
      if (response.ok) {
        const { devices } = await response.json();
        if (Array.isArray(devices) && devices.every(id => typeof id === 'string')) return devices;
      }
    } catch { /* Retry a transient discovery failure before choosing a read route. */ }
  }
  return null;
}

export async function requestLocal(device, operation = 'read', data) {
  const path = `${LOCAL_PATH}/${encodeURIComponent(device)}${operation === 'bind' ? '/bind' : ''}`;
  try {
    const options = { signal: AbortSignal.timeout(18000), cache: 'no-store' };
    if (operation !== 'read') {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(data ?? {});
    }
    const response = await fetch(path, options);
    const result = await response.json();
    return { ...result, ok: response.ok && result.ok === true };
  } catch {
    return { ok: false, code: operation === 'set' ? 'sentUnknown' : 'adapterUnavailable' };
  }
}

export function deviceResultText(result) {
  if (result.ok) return result.simulated ? '3D' : result.code === 'verified' ? 'VERIFIED' : 'ACK';
  if (['sentUnknown', 'readbackMismatch', 'readbackUnavailable'].includes(result.code)) return 'UNCONFIRMED';
  return result.code === 'busy' ? 'BUSY' : 'ERROR';
}

// Visitors see definitive failures. The diagnostic view retains the full receipt.
export function visibleDeviceStatus(status, diagnostics) {
  return diagnostics || status === 'ERROR' ? status : null;
}

export class Devices extends EventTarget {
  constructor(getConfig, local = []) {
    super();
    this.getConfig = getConfig;
    const slots = this.list();
    const modelOnly = new Set(slots.filter(dev => dev.target === 'model').map(dev => dev.id));
    this.localRegistryKnown = local !== null;
    this.local = new Set((local ?? []).filter(id => !modelOnly.has(id)));
    this.state = {};
    this.busy = {};
    this.lanes = new Map();
    this.observations = new Map();
    this.cloudReaders = new Map();
    for (const dev of slots) {
      if (slots.filter(slot => slot.id === dev.id).length !== 1) continue;
      const reader = cloudReader(dev);
      if (reader && !this.isLocal(dev.id)) this.cloudReaders.set(dev.id, reader);
    }
  }

  list() { return this.getConfig().devices || []; }

  bySlot(slot) { return this.list().find(d => d.slot === slot); }

  isLocal(id) { return this.local.has(id); }

  linkMode(id) {
    if (id ? this.isLocal(id) : this.local.size) return id ? 'BLUETOOTH' : 'LOCAL';
    const mode = this.getConfig().switchbot?.mode;
    const cloud = this.list().some(dev => (!id || dev.id === id) && writeRoute(dev, { c: 'POWER' }, false, mode) === 'cloud');
    if (!cloud) return 'MOCK';
    return this.localRegistryKnown ? 'SWITCHBOT' : 'UNKNOWN';
  }

  hasCloudReadback(id) {
    const reader = this.cloudReaders.get(id);
    if (!reader || this.getConfig().switchbot?.mode !== 'api') return false;
    const dev = this.list().find(item => item.id === id);
    return !!dev && dev.target !== 'model' && dev.switchbotId === reader.deviceId && dev.switchbotStatusType === reader.model &&
      dev.statusIntervalMs === reader.interval && Array.isArray(dev.switchbotStatusFields) &&
      reader.fields.every(field => dev.switchbotStatusFields.includes(field));
  }

  tracksCloudControl(id, f) {
    const field = cloudControlField(f);
    return !!field && this.hasCloudReadback(id) && this.cloudReaders.get(id).fields.includes(field);
  }

  status(id) {
    if (this.busy[id]) return 'PENDING';
    return this.currentObservation(id) ? 'READ BACK' : 'UNKNOWN';
  }

  currentObservation(id) {
    const observation = this.observations.get(id);
    if (!observation) return undefined;
    if (observation.fields) return this.hasCloudReadback(id) && Date.now() < observation.expiresAt ? observation : undefined;
    const age = Date.now() - observation.observedAt * 1000;
    if (age >= 0 && age < LOCAL_OBSERVATION_MS) return observation;
  }

  // The animation can retain its last pose while a missing/stale report is shown as unknown.
  observed(id, f) {
    if (!f) return undefined;
    const observation = this.currentObservation(id);
    if (observation?.fields) return cloudControlValue(observation.fields, f);
    const value = observation?.values[f.cap];
    return value == null ? undefined : value - (f.offset ?? 0);
  }

  updatePower(id, value) {
    const previous = this.state[id];
    if (value == null) delete this.state[id];
    else this.state[id] = !!value;
    if (previous !== this.state[id]) this.dispatchEvent(new Event('powerchange'));
  }

  readSnapshot(id, result) {
    if (result.code === 'busy') return false;
    if (result.values && Number.isInteger(result.observedAt)) {
      this.observations.set(id, { observedAt: result.observedAt, values: result.values });
      this.updatePower(id, result.values.power);
      return true;
    }
    this.observations.delete(id);
    this.updatePower(id, undefined);
    return true;
  }

  async readLocal(id) {
    if (!this.isLocal(id)) return { ok: false, code: 'unbound' };
    const lane = this.lane(id);
    if (lane.running) return { ok: false, code: 'busy' };
    // Explicit queries can use the read already started by the background poll.
    if (!lane.reading) {
      const revision = lane.revision;
      lane.reading = requestLocal(id).then(result => {
        if (lane.revision !== revision) return { ok: false, code: 'busy' };
        if (this.readSnapshot(id, result)) this.onChange?.(id);
        return result;
      }).finally(() => { lane.reading = null; });
    }
    return lane.reading;
  }

  replaceCloudObservation(id, snapshot) {
    const lane = this.lane(id);
    clearTimeout(lane.expiry);
    if (snapshot) {
      this.observations.set(id, snapshot);
      // The next GET can be slow or the tab may be hidden when the last report expires.
      lane.expiry = setTimeout(() => {
        if (this.observations.get(id) !== snapshot) return;
        this.replaceCloudObservation(id, null);
        this.onChange?.(id);
      }, Math.max(0, snapshot.expiresAt - Date.now()));
      lane.expiry.unref?.();
    } else {
      this.observations.delete(id);
    }
    const control = DEVICE_BY_ID.get(id)?.controls.find(powerControl);
    if (this.tracksCloudControl(id, control)) this.updatePower(id, this.observed(id, control));
  }

  async readCloud(id) {
    if (!this.hasCloudReadback(id)) return { ok: false, code: 'unbound' };
    if (!this.localRegistryKnown) return { ok: false, code: 'registryUnavailable' };
    const lane = this.lane(id);
    if (lane.running || document.hidden) return { ok: false, code: 'busy' };
    const revision = lane.revision;
    if (lane.reading) {
      if (lane.readRevision === revision) return lane.reading;
      await lane.reading;
      if (lane.revision !== revision) return { ok: false, code: 'busy' };
      return this.readCloud(id);
    }
    lane.readRevision = revision;
    const reader = this.cloudReaders.get(id);
    lane.reading = (async () => {
      let reply;
      try {
        const response = await fetch('/api/switchbot/status/' + encodeURIComponent(id),
          { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        reply = response.ok ? await response.json() : null;
      } catch { /* 通信できなかった時の値をシミュレーションで補わない。 */ }
      if (lane.revision !== revision || document.hidden || !this.hasCloudReadback(id)) return { ok: false, code: 'busy' };
      // A saved slot may now name a different device than this tab's command target.
      // An older relay without a source identity cannot supply a verified observation.
      if (reply?.deviceId !== reader.deviceId || reply.deviceType !== reader.model) reply = null;
      const previous = this.currentObservation(id);
      if (previous && reply?.ok === true && reply.code === 'received' && Number.isSafeInteger(reply.receivedAt) &&
          reply.receivedAt < previous.observedAt) return { ok: false, code: 'stale' };
      const snapshot = cloudSnapshot(reader, reply, Date.now());
      this.replaceCloudObservation(id, snapshot);
      this.onChange?.(id);
      return snapshot ? { ok: true, code: 'received', ...snapshot } : { ok: false, code: 'unknown' };
    })().finally(() => { lane.reading = null; });
    return lane.reading;
  }

  watch(onChange) {
    this.stopWatching?.();
    this.onChange = onChange;
    const schedules = [];
    const local = this.list().filter(d => this.isLocal(d.id));
    if (local.length) schedules.push({ interval: 4000, refresh: () => local.forEach(d => this.readLocal(d.id)) });
    for (const [id, reader] of this.cloudReaders) {
      if (this.localRegistryKnown && this.hasCloudReadback(id)) schedules.push({ interval: reader.interval, refresh: () => this.readCloud(id) });
    }
    if (!schedules.length) return;
    const timers = [];
    const pause = () => {
      for (const timer of timers.splice(0)) clearInterval(timer);
      this.lanes.forEach(lane => { lane.revision++; this.cancelPending(lane); });
    };
    const visibility = () => {
      pause();
      if (!document.hidden) for (const { interval, refresh } of schedules) {
        refresh();
        timers.push(setInterval(refresh, interval));
      }
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    const stop = () => {
      if (this.stopWatching !== stop) return;
      pause();
      document.removeEventListener('visibilitychange', visibility);
      this.stopWatching = undefined;
      this.onChange = undefined;
    };
    this.stopWatching = stop;
    return this.stopWatching;
  }

  lane(id) {
    if (!this.lanes.has(id)) this.lanes.set(id, { pending: [], running: false, reading: null, revision: 0, lastSend: -Infinity });
    return this.lanes.get(id);
  }

  cancelPending(lane) {
    for (const { resolve } of lane.pending) resolve({ ok: false, skipped: true });
    lane.pending.length = 0;
  }

  async toggle(dev) {
    const control = DEVICE_BY_ID.get(dev.id)?.controls.find(powerControl);
    const tracked = this.tracksCloudControl(dev.id, control);
    const power = tracked ? control : { c: 'POWER', cap: 'power' };
    const readback = this.isLocal(dev.id) || tracked;
    const current = readback ? this.observed(dev.id, power) : this.state[dev.id];
    if (current == null && readback) return { ok: false, code: this.localRegistryKnown ? 'readbackUnavailable' : 'registryUnavailable' };
    return this.setValue(dev, power, Number(!current));
  }

  setValue(dev, f, value) {
    const v = Number(value);
    if (!['number', 'boolean'].includes(typeof value) || !Number.isFinite(v)) return Promise.resolve({ ok: false, code: 'invalidRequest' });
    const route = writeRoute(dev, f, this.isLocal(dev.id), this.getConfig().switchbot?.mode);
    // A local BLE binding takes precedence over a saved cloud ID for the same slot.
    if (route === 'cloud' && !this.localRegistryKnown) return Promise.resolve({ ok: false, code: 'registryUnavailable' });
    if (route === 'cloud' && f.cmd === 'setPosition' && (v < 0 || v > 100)) return Promise.resolve({ ok: false, code: 'invalidRequest' });
    if (route === 'unsupported') return Promise.resolve({ ok: false, code: 'invalidRequest' });
    if (route === 'model') {
      if (powerControl(f)) this.updatePower(dev.id, v);
      return Promise.resolve({ ok: true, simulated: true, on: this.state[dev.id] });
    }
    if (visitorResetting) return Promise.resolve({ ok: false, skipped: true });
    const lane = this.lane(dev.id);
    lane.revision++;
    return new Promise(resolve => {
      const step = route === 'cloud' && STEP_COMMANDS.has(f.cmd);
      if (!step) {
        // Coalesce absolute values only after the last step on this control.
        const index = lane.pending.findLastIndex(entry => entry.f.c === f.c);
        if (index >= 0 && !lane.pending[index].step) {
          const [superseded] = lane.pending.splice(index, 1);
          superseded.resolve({ ok: false, skipped: true });
        }
      }
      lane.pending.push({ dev, f, v, route, step, visitorResetGeneration, deadline: performance.now() + 5000, resolve });
      if (!lane.running) this.drain(dev.id, lane);
    });
  }

  async drain(id, lane) {
    lane.running = this.busy[id] = true;
    let changed = false;
    while (lane.pending.length) {
      const entry = lane.pending[0];
      if (entry.visitorResetGeneration !== visitorResetGeneration) {
        lane.pending.shift();
        entry.resolve({ ok: false, skipped: true });
        continue;
      }
      const now = performance.now();
      if (document.hidden || now >= entry.deadline) {
        lane.pending.shift();
        entry.resolve({ ok: false, code: 'expired' });
        continue;
      }
      const { dev, f, v, route } = entry;
      const pause = lane.lastSend + sendIntervalMs(dev, route) - now;
      if (pause > 0) {
        await wait(Math.min(pause, entry.deadline - now));
        continue; // 待っている間に置き換わった最新の値と期限を確認する。
      }
      lane.pending.shift();
      const local = route === 'ble';
      lane.lastSend = performance.now();
      const result = local
        ? await requestLocal(id, 'set', { capability: f.cap, value: v + (f.offset ?? 0) })
        : await this.sendCloud(dev, f, v);
      if (local) changed = this.readSnapshot(id, result) || changed;
      else if (this.hasCloudReadback(id) && !result.skipped) {
        // An ACK is not a readback. A failed request may also have changed the device.
        this.replaceCloudObservation(id, null);
        if (!result.ok && powerControl(f)) this.updatePower(id, undefined);
        changed = true;
      } else if (!result.ok && powerControl(f)) this.updatePower(id, undefined);
      entry.resolve(result);
      if (!result.ok) this.cancelPending(lane);
    }
    lane.running = this.busy[id] = false;
    if (changed) this.onChange?.(id);
  }

  async sendCloud(dev, f, v) {
    const isPower = powerControl(f);
    const previous = this.tracksCloudControl(dev.id, f) ? this.observed(dev.id, f) : this.state[dev.id];
    if (isPower && previous != null && !!previous === !!v) return { ok: true, skipped: true, on: !!v };
    const payload = { deviceId: dev.switchbotId.trim(), command: isPower ? (v ? dev.on : dev.off) : f.cmd };
    if (!isPower && !STEP_COMMANDS.has(f.cmd)) payload.parameter = f.cmd === 'setPosition' ? `0,ff,${100 - Math.round(v)}` : String(Math.round(v));
    try {
      const response = await fetch('/api/switchbot/command', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(10000),
      });
      const json = await response.json();
      if (json?.code === 'sentUnknown' || (response.ok && !Number.isInteger(json?.statusCode))) {
        return { ok: false, code: 'sentUnknown' };
      }
      if (!response.ok || json.statusCode !== 100) return { ok: false, error: json?.message || `HTTP ${response.status}` };
      if (isPower && !this.tracksCloudControl(dev.id, f)) this.updatePower(dev.id, v);
      return { ok: true, on: this.state[dev.id] };
    } catch {
      return { ok: false, code: 'sentUnknown' };
    }
  }
}
