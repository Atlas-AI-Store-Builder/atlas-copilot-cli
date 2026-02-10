import Conf from 'conf';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import os from 'node:os';

interface AtlasConfig {
  apiKey?: string; // legacy plaintext
  apiKeyEnc?: string;
  apiBase: string;
  keySalt?: string;
}

const DEFAULT_API_BASE =
  'https://shopify-dropshipt-88f8182c9e5f.herokuapp.com/api/auth';

const ALLOWED_INSECURE_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function normalizeApiBase(
  url: string,
  options: { allowInsecureLocalhost?: boolean } = {}
): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid API base URL. Provide a full URL including protocol.');
  }

  const allowInsecureLocalhost = options.allowInsecureLocalhost ?? true;
  const isInsecureLocalhost =
    parsed.protocol === 'http:' && ALLOWED_INSECURE_HOSTS.has(parsed.hostname);

  if (parsed.protocol !== 'https:' && !(allowInsecureLocalhost && isInsecureLocalhost)) {
    throw new Error('API base must use https (http is only allowed for localhost).');
  }

  return parsed.toString().replace(/\/$/, '');
}

function getKeySalt(config: Conf<AtlasConfig>): Buffer {
  let salt = config.get('keySalt');
  if (!salt) {
    salt = randomBytes(16).toString('hex');
    config.set('keySalt', salt);
  }
  return Buffer.from(salt, 'hex');
}

function deriveKey(config: Conf<AtlasConfig>): Buffer {
  let username = 'unknown';
  try {
    username = os.userInfo().username;
  } catch {
    username = process.env.USER || process.env.USERNAME || 'unknown';
  }
  const secret = `${username}:${os.hostname()}:${os.homedir()}`;
  return scryptSync(secret, getKeySalt(config), 32);
}

function encryptApiKey(config: Conf<AtlasConfig>, value: string): string {
  const key = deriveKey(config);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

function decryptApiKey(config: Conf<AtlasConfig>, payload: string): string | undefined {
  try {
    const data = Buffer.from(payload, 'base64');
    if (data.length < 28) return undefined;
    const iv = data.subarray(0, 12);
    const tag = data.subarray(12, 28);
    const ciphertext = data.subarray(28);
    const key = deriveKey(config);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return undefined;
  }
}

const config = new Conf<AtlasConfig>({
  projectName: 'atlas-cli',
  defaults: {
    apiBase: DEFAULT_API_BASE,
  },
});

export function getApiKey(): string | undefined {
  if (process.env.ATLAS_API_KEY) {
    return process.env.ATLAS_API_KEY;
  }

  const encrypted = config.get('apiKeyEnc');
  if (encrypted) {
    return decryptApiKey(config, encrypted);
  }

  const legacy = config.get('apiKey');
  if (legacy) {
    const migrated = encryptApiKey(config, legacy);
    config.set('apiKeyEnc', migrated);
    config.delete('apiKey');
    return legacy;
  }

  return undefined;
}

export function setApiKey(key: string): void {
  const encrypted = encryptApiKey(config, key);
  config.set('apiKeyEnc', encrypted);
  config.delete('apiKey');
}

export function clearApiKey(): void {
  config.delete('apiKeyEnc');
  config.delete('apiKey');
}

export function getApiBase(): string {
  const raw = process.env.ATLAS_API_BASE || config.get('apiBase');
  return normalizeApiBase(raw, { allowInsecureLocalhost: true });
}

export function setApiBase(
  url: string,
  options: { allowInsecureLocalhost?: boolean } = {}
): void {
  const normalized = normalizeApiBase(url, options);
  config.set('apiBase', normalized);
}

export { config, normalizeApiBase, DEFAULT_API_BASE };
