// 両ローカルサーバーと同じ公開の機種表。端末の登録情報・認証情報は含まない。
import schema from '../config/switchbot_status.json' with { type: 'json' };

export function cloudReader(dev) {
  const interval = dev.statusIntervalMs;
  if (dev.target === 'model' || typeof dev.switchbotId !== 'string' || !/^[A-Za-z0-9-]+$/.test(dev.switchbotId) ||
      !Number.isSafeInteger(interval) || interval <= 0 || interval > 2147483647 ||
      !Object.hasOwn(schema.models, dev.switchbotStatusType) || !Array.isArray(dev.switchbotStatusFields)) return null;
  const allowed = schema.models[dev.switchbotStatusType];
  const fields = [...new Set(dev.switchbotStatusFields.filter(field => allowed.includes(field)))];
  return fields.length ? { interval, fields, deviceId: dev.switchbotId, model: dev.switchbotStatusType } : null;
}

function validField(field, value) {
  const rule = schema.fields[field];
  if (rule.oneOf) return rule.oneOf.includes(value);
  if (rule.type === 'boolean') return typeof value === 'boolean';
  return Number.isFinite(value) && (rule.type !== 'integer' || Number.isInteger(value)) &&
    value >= (rule.min ?? -Infinity) && value <= (rule.max ?? Infinity);
}

export function cloudSnapshot(reader, reply, now) {
  if (reply?.ok !== true || reply.code !== 'received' || !Number.isSafeInteger(reply.receivedAt) ||
      !reply.fields || typeof reply.fields !== 'object') return null;
  const stamp = reply.receivedAt * 1000;
  // サーバー時刻は秒単位。端数による誤差は1秒未満。前の周期よりも古い返信は採用しない。
  const expiresAt = Math.min(now + reader.interval, stamp + 1000 + reader.interval);
  if (stamp > now || expiresAt <= now) return null;
  const fields = Object.fromEntries(reader.fields.filter(key => validField(key, reply.fields[key]))
    .map(key => [key, reply.fields[key]]));
  return Object.keys(fields).length ? { observedAt: reply.receivedAt, expiresAt, fields } : null;
}

export function cloudControlField(f) {
  const key = f?.cloudField ?? (f?.cap === 'power' ? 'power' : undefined);
  // fanSpeed の実機1–100と模型1–8の対応は未確定。生の観測値は fields に保持する。
  return key === 'fanSpeed' ? undefined : key;
}

export function cloudControlValue(fields, f) {
  const key = cloudControlField(f);
  if (!key) return undefined;
  const value = fields[key];
  if (key === 'power') return value === 'on' ? 1 : value === 'off' ? 0 : undefined;
  if (key === 'lockState') return value === 'locked' ? 1 : value === 'unlocked' ? 0 : undefined;
  return f.k === 'r' && Number.isFinite(value) && value >= f.min && value <= f.max ? value : undefined;
}
