/**
 * crypto.js — 基于 Web Crypto API 的 AES-GCM 加密/解密工具
 * 主密码 → PBKDF2 派生密钥 → AES-256-GCM 加解密
 */

const CryptoHelper = (() => {
  const ITERATIONS = 100000;
  const KEY_LEN    = 256;
  const HASH       = 'SHA-256';
  const SALT_KEY   = 'pm_salt_v1';

  // 获取或生成持久化 salt
  function getSalt() {
    let saltHex = localStorage.getItem(SALT_KEY);
    if (!saltHex) {
      const arr = crypto.getRandomValues(new Uint8Array(16));
      saltHex = Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(SALT_KEY, saltHex);
    }
    return hexToBytes(saltHex);
  }

  function hexToBytes(hex) {
    const arr = new Uint8Array(hex.length / 2);
    for (let i = 0; i < arr.length; i++) arr[i] = parseInt(hex.substr(i * 2, 2), 16);
    return arr;
  }

  function bytesToHex(buf) {
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function deriveKey(password) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: getSalt(), iterations: ITERATIONS, hash: HASH },
      keyMaterial,
      { name: 'AES-GCM', length: KEY_LEN },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encrypt(plaintext, password) {
    const key = await deriveKey(password);
    const iv  = crypto.getRandomValues(new Uint8Array(12));
    const enc = new TextEncoder();
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
    // 格式: iv(12B) + ciphertext, 全部 hex
    return bytesToHex(iv) + bytesToHex(cipherBuf);
  }

  async function decrypt(hex, password) {
    try {
      const key = await deriveKey(password);
      const iv  = hexToBytes(hex.slice(0, 24));
      const ct  = hexToBytes(hex.slice(24));
      const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return new TextDecoder().decode(dec);
    } catch {
      return null; // 密码错误或数据损坏
    }
  }

  // 对主密码做哈希用于验证（存储哈希而非明文）
  async function hashPassword(password) {
    const enc  = new TextEncoder();
    const buf  = await crypto.subtle.digest(HASH, enc.encode(password + bytesToHex(getSalt())));
    return bytesToHex(buf);
  }

  return { encrypt, decrypt, hashPassword };
})();
