/**
 * app.js — 账号密码管理器主逻辑
 */

// ===================== 常量 =====================
const STORAGE_KEY   = 'pm_accounts_v2';
const MASTER_KEY    = 'pm_master_hash';
const VERSION_KEY   = 'pm_version';
const APP_VERSION   = '1.0.0';

// 分类图标映射
const CAT_EMOJI = { 社交: '💬', 购物: '🛒', 金融: '💰', 工作: '💼', 娱乐: '🎮', 其他: '📁' };

// ===================== 状态 =====================
let masterPassword  = '';
let accounts        = [];   // 解密后的账号数组
let filteredAccounts = [];  // 当前显示的账号
let currentCategory = 'all';
let searchQuery     = '';
let editingId       = null; // 编辑中的账号 id
let viewingId       = null; // 正在查看的账号 id

// ===================== 初始化 =====================
window.addEventListener('DOMContentLoaded', () => {
  // 检查是否已有主密码
  const existing = localStorage.getItem(MASTER_KEY);
  if (existing) {
    document.getElementById('firstTimeHint').textContent = '输入您的主密码以解锁数据';
  }
  // 回车解锁
  document.getElementById('masterPasswordInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') unlock();
  });
  // 密码强度监听
  document.getElementById('f-password').addEventListener('input', function() {
    showPasswordStrength(this.value);
  });
});

// ===================== 解锁 =====================
async function unlock() {
  const input  = document.getElementById('masterPasswordInput');
  const errBox = document.getElementById('lockError');
  const pwd    = input.value.trim();
  if (!pwd) { showError(errBox, '请输入主密码'); return; }

  const storedHash = localStorage.getItem(MASTER_KEY);
  const inputHash  = await CryptoHelper.hashPassword(pwd);

  if (!storedHash) {
    // 首次使用：保存哈希、设定主密码
    localStorage.setItem(MASTER_KEY, inputHash);
    localStorage.setItem(VERSION_KEY, APP_VERSION);
    masterPassword = pwd;
    await loadAccounts();
    switchToApp();
  } else if (storedHash === inputHash) {
    masterPassword = pwd;
    await loadAccounts();
    switchToApp();
  } else {
    showError(errBox, '密码错误，请重试');
    input.value = '';
    input.focus();
  }
}

function switchToApp() {
  document.getElementById('lockScreen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  renderAll();
}

function lockApp() {
  masterPassword = '';
  accounts = [];
  filteredAccounts = [];
  document.getElementById('app').classList.add('hidden');
  document.getElementById('lockScreen').classList.remove('hidden');
  document.getElementById('masterPasswordInput').value = '';
  document.getElementById('lockError').classList.add('hidden');
  document.getElementById('firstTimeHint').textContent = '输入您的主密码以解锁数据';
}

// ===================== 数据加载/保存 =====================
async function loadAccounts() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) { accounts = []; return; }
  try {
    const decrypted = await CryptoHelper.decrypt(raw, masterPassword);
    if (decrypted === null) { accounts = []; showToast('⚠️ 数据解密失败，可能主密码已更改'); return; }
    accounts = JSON.parse(decrypted);
  } catch { accounts = []; }
}

async function saveAccounts() {
  const json      = JSON.stringify(accounts);
  const encrypted = await CryptoHelper.encrypt(json, masterPassword);
  localStorage.setItem(STORAGE_KEY, encrypted);
}

// ===================== 渲染 =====================
function renderAll() {
  updateBadges();
  applyFilter();
}

function applyFilter() {
  let list = [...accounts];
  if (currentCategory !== 'all') list = list.filter(a => a.category === currentCategory);
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(a =>
      a.platform.toLowerCase().includes(q) ||
      a.username.toLowerCase().includes(q) ||
      (a.note && a.note.toLowerCase().includes(q))
    );
  }
  filteredAccounts = list;
  renderList(list);
  updateContentHeader(list.length);
}

function renderList(list) {
  const container = document.getElementById('accountList');
  const empty     = document.getElementById('emptyState');

  // 清除旧卡片
  Array.from(container.children).forEach(el => {
    if (!el.classList.contains('empty-state')) container.removeChild(el);
  });

  if (list.length === 0) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  list.forEach(acc => {
    const card = buildCard(acc);
    container.appendChild(card);
  });
}

function buildCard(acc) {
  const div = document.createElement('div');
  div.className = 'account-card';
  div.setAttribute('data-id', acc.id);

  const maskedPwd = '•'.repeat(Math.min(acc.password.length, 12));

  div.innerHTML = `
    <div class="card-top">
      <div class="card-avatar cat-avatar-${acc.category}">${CAT_EMOJI[acc.category] || '📁'}</div>
      <div class="card-info">
        <div class="card-platform">${escHtml(acc.platform)}</div>
        <div class="card-username">${escHtml(acc.username)}</div>
      </div>
    </div>
    <span class="card-tag cat-${acc.category}">${acc.category}</span>
    <div class="card-password-row">
      <span class="card-pwd-text" id="pwd-${acc.id}">${maskedPwd}</span>
      <button class="btn-icon" onclick="event.stopPropagation();toggleCardPwd('${acc.id}')" title="显示/隐藏密码">👁</button>
      <button class="btn-icon" onclick="event.stopPropagation();copyText('${escAttr(acc.password)}','密码已复制')" title="复制密码">📋</button>
    </div>
    <div class="card-actions">
      <button class="btn-icon" onclick="event.stopPropagation();copyText('${escAttr(acc.username)}','账号已复制')" title="复制账号">👤 复制账号</button>
      <button class="btn-icon" onclick="event.stopPropagation();openEditModal('${acc.id}')">✏️ 编辑</button>
      <button class="btn-icon danger" onclick="event.stopPropagation();deleteAccount('${acc.id}')">🗑 删除</button>
    </div>
  `;
  div.addEventListener('click', () => openViewModal(acc.id));
  return div;
}

function toggleCardPwd(id) {
  const el  = document.getElementById(`pwd-${id}`);
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  if (el.dataset.revealed === 'true') {
    el.textContent = '•'.repeat(Math.min(acc.password.length, 12));
    el.dataset.revealed = 'false';
  } else {
    el.textContent = acc.password;
    el.dataset.revealed = 'true';
  }
}

function updateBadges() {
  const cats = ['社交', '购物', '金融', '工作', '娱乐', '其他'];
  document.getElementById('badge-all').textContent = accounts.length;
  cats.forEach(c => {
    const el = document.getElementById(`badge-${c}`);
    if (el) el.textContent = accounts.filter(a => a.category === c).length;
  });
}

function updateContentHeader(count) {
  const titleEl = document.getElementById('contentTitle');
  const countEl = document.getElementById('contentCount');
  titleEl.textContent = currentCategory === 'all' ? '全部账号' : categoryLabel(currentCategory);
  countEl.textContent = `${count} 条`;
}

function categoryLabel(cat) {
  const map = { 社交: '社交媒体', 购物: '购物平台', 金融: '金融银行', 工作: '工作办公', 娱乐: '娱乐游戏', 其他: '其他' };
  return map[cat] || cat;
}

// ===================== 过滤 & 搜索 =====================
function filterByCategory(cat, el) {
  currentCategory = cat;
  document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
  el.classList.add('active');
  applyFilter();
}

function doSearch() {
  searchQuery = document.getElementById('searchInput').value.trim();
  const clearBtn = document.getElementById('clearSearch');
  searchQuery ? clearBtn.classList.remove('hidden') : clearBtn.classList.add('hidden');
  applyFilter();
}

function clearSearchInput() {
  document.getElementById('searchInput').value = '';
  searchQuery = '';
  document.getElementById('clearSearch').classList.add('hidden');
  applyFilter();
}

// ===================== 新增 / 编辑 Modal =====================
function openAddModal() {
  editingId = null;
  document.getElementById('modalTitle').textContent = '新增账号';
  clearForm();
  document.getElementById('formModal').classList.remove('hidden');
  document.getElementById('f-platform').focus();
}

function openEditModal(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  editingId = id;
  document.getElementById('modalTitle').textContent = '编辑账号';
  document.getElementById('f-platform').value  = acc.platform;
  document.getElementById('f-url').value        = acc.url || '';
  document.getElementById('f-username').value   = acc.username;
  document.getElementById('f-password').value   = acc.password;
  document.getElementById('f-category').value   = acc.category;
  document.getElementById('f-note').value        = acc.note || '';
  showPasswordStrength(acc.password);
  document.getElementById('formModal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('formModal').classList.add('hidden');
  editingId = null;
  clearForm();
}

function closeModalOnOverlay(e) {
  if (e.target === document.getElementById('formModal')) closeModal();
}

function clearForm() {
  ['f-platform','f-url','f-username','f-password','f-note'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('f-category').value = '其他';
  document.getElementById('pwdStrength').innerHTML = '';
}

async function saveAccount() {
  const platform = document.getElementById('f-platform').value.trim();
  const username = document.getElementById('f-username').value.trim();
  const password = document.getElementById('f-password').value;
  const url      = document.getElementById('f-url').value.trim();
  const category = document.getElementById('f-category').value;
  const note     = document.getElementById('f-note').value.trim();

  if (!platform) { showToast('⚠️ 请填写平台名称'); return; }
  if (!username) { showToast('⚠️ 请填写账号'); return; }
  if (!password) { showToast('⚠️ 请填写密码'); return; }

  if (editingId) {
    const idx = accounts.findIndex(a => a.id === editingId);
    if (idx !== -1) {
      accounts[idx] = { ...accounts[idx], platform, username, password, url, category, note, updatedAt: Date.now() };
    }
    showToast('✅ 账号已更新');
  } else {
    accounts.push({ id: genId(), platform, username, password, url, category, note, createdAt: Date.now(), updatedAt: Date.now() });
    showToast('✅ 账号已保存');
  }

  await saveAccounts();
  closeModal();
  renderAll();
}

// ===================== 删除 =====================
function deleteAccount(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  if (!confirm(`确认删除「${acc.platform}」的账号信息？此操作不可撤销。`)) return;
  accounts = accounts.filter(a => a.id !== id);
  saveAccounts();
  renderAll();
  showToast('🗑 已删除');
}

// ===================== 查看详情 =====================
function openViewModal(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  viewingId = id;
  document.getElementById('viewTitle').textContent = acc.platform;

  const urlHtml = acc.url
    ? `<a href="${escAttr(acc.url)}" target="_blank" rel="noopener">${escHtml(acc.url)}</a>`
    : '<span style="color:var(--text-secondary)">—</span>';

  document.getElementById('viewBody').innerHTML = `
    <div class="view-row">
      <div class="view-label">平台名称</div>
      <div class="view-value">${escHtml(acc.platform)}</div>
    </div>
    ${acc.url ? `<div class="view-row"><div class="view-label">网址</div><div class="view-value">${urlHtml}</div></div>` : ''}
    <div class="view-row">
      <div class="view-label">账号 / 用户名</div>
      <div class="view-value">
        ${escHtml(acc.username)}
        <button class="copy-btn" onclick="copyText('${escAttr(acc.username)}','账号已复制')">复制</button>
      </div>
    </div>
    <div class="view-row">
      <div class="view-label">密码</div>
      <div class="view-value">
        <span id="viewPwd">•••••••••••</span>
        <button class="pwd-reveal-btn" id="viewPwdBtn" onclick="toggleViewPwd('${escAttr(acc.password)}')">显示</button>
        <button class="copy-btn" onclick="copyText('${escAttr(acc.password)}','密码已复制')">复制</button>
      </div>
    </div>
    <div class="view-row">
      <div class="view-label">分类</div>
      <div class="view-value"><span class="card-tag cat-${acc.category}">${acc.category}</span></div>
    </div>
    ${acc.note ? `<div class="view-row"><div class="view-label">备注</div><div class="view-value" style="white-space:pre-wrap">${escHtml(acc.note)}</div></div>` : ''}
    <div class="view-row">
      <div class="view-label">创建时间</div>
      <div class="view-value" style="font-size:13px;color:var(--text-secondary)">${formatDate(acc.createdAt)}</div>
    </div>
    ${acc.updatedAt !== acc.createdAt ? `<div class="view-row"><div class="view-label">更新时间</div><div class="view-value" style="font-size:13px;color:var(--text-secondary)">${formatDate(acc.updatedAt)}</div></div>` : ''}
  `;
  document.getElementById('viewModal').classList.remove('hidden');
}

function toggleViewPwd(pwd) {
  const el  = document.getElementById('viewPwd');
  const btn = document.getElementById('viewPwdBtn');
  if (btn.textContent === '显示') { el.textContent = pwd; btn.textContent = '隐藏'; }
  else { el.textContent = '•••••••••••'; btn.textContent = '显示'; }
}

function closeViewModal() {
  document.getElementById('viewModal').classList.add('hidden');
  viewingId = null;
}

function closeViewModalOnOverlay(e) {
  if (e.target === document.getElementById('viewModal')) closeViewModal();
}

function editFromView() {
  closeViewModal();
  if (viewingId) { openEditModal(viewingId); viewingId = null; }
}

// ===================== 密码生成 & 强度 =====================
function generatePassword() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{}';
  let pwd = '';
  const arr = crypto.getRandomValues(new Uint8Array(16));
  arr.forEach(b => { pwd += chars[b % chars.length]; });
  document.getElementById('f-password').value = pwd;
  showPasswordStrength(pwd);
  copyText(pwd, '随机密码已生成并复制');
}

function showPasswordStrength(pwd) {
  const container = document.getElementById('pwdStrength');
  if (!pwd) { container.innerHTML = ''; return; }

  let score = 0;
  if (pwd.length >= 8)  score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd)) score++;
  if (/[0-9]/.test(pwd)) score++;
  if (/[^a-zA-Z0-9]/.test(pwd)) score++;

  let level, label, color;
  if (score <= 2)      { level = 1; label = '弱'; color = 'weak'; }
  else if (score <= 3) { level = 2; label = '中'; color = 'medium'; }
  else                 { level = 3; label = '强'; color = 'strong'; }

  container.innerHTML = `
    <div class="pwd-bar ${level >= 1 ? color : ''}"></div>
    <div class="pwd-bar ${level >= 2 ? color : ''}"></div>
    <div class="pwd-bar ${level >= 3 ? color : ''}"></div>
    <span class="pwd-label" style="color:var(--${color === 'weak' ? 'danger' : color === 'medium' ? 'warning' : 'success'})">${label}</span>
  `;
}

// ===================== 导入 / 导出 =====================
function exportData() {
  if (accounts.length === 0) { showToast('⚠️ 没有可导出的数据'); return; }

  // 导出为明文 JSON（用户可自行加密保存）
  const data = {
    version: APP_VERSION,
    exportTime: new Date().toISOString(),
    accounts: accounts.map(({ id, platform, username, password, url, category, note, createdAt, updatedAt }) =>
      ({ id, platform, username, password, url, category, note, createdAt, updatedAt })
    )
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = `passwords_backup_${formatDate(Date.now(), true)}.json`;
  a.click();
  showToast(`📤 已导出 ${accounts.length} 条账号`);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async e => {
    try {
      const data = JSON.parse(e.target.result);
      const imported = (data.accounts || data);
      if (!Array.isArray(imported)) throw new Error('格式错误');

      let added = 0;
      imported.forEach(item => {
        if (!item.platform || !item.username || !item.password) return;
        const exists = accounts.find(a => a.platform === item.platform && a.username === item.username);
        if (!exists) {
          accounts.push({ id: genId(), platform: item.platform, username: item.username,
            password: item.password, url: item.url || '', category: item.category || '其他',
            note: item.note || '', createdAt: item.createdAt || Date.now(), updatedAt: Date.now() });
          added++;
        }
      });

      await saveAccounts();
      renderAll();
      showToast(`📥 成功导入 ${added} 条（跳过 ${imported.length - added} 条重复）`);
    } catch (err) {
      showToast('❌ 导入失败：文件格式不正确');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

// ===================== 工具函数 =====================
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
}

function formatDate(ts, compact = false) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (compact) return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}`;
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function pad(n) { return String(n).padStart(2, '0'); }

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escAttr(str) {
  return String(str).replace(/'/g,'&#39;').replace(/"/g,'&quot;');
}

async function copyText(text, msg = '已复制') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`📋 ${msg}`);
  } catch {
    // Fallback
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    showToast(`📋 ${msg}`);
  }
}

let toastTimer;
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 2500);
}

function togglePwd(inputId, btn) {
  const input = document.getElementById(inputId);
  if (input.type === 'password') { input.type = 'text'; btn.textContent = '🙈'; }
  else { input.type = 'password'; btn.textContent = '👁'; }
}

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3000);
}

// 键盘快捷键
document.addEventListener('keydown', e => {
  if (!document.getElementById('app').classList.contains('hidden')) {
    if (e.key === 'Escape') { closeModal(); closeViewModal(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); openAddModal(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'f') { e.preventDefault(); document.getElementById('searchInput').focus(); }
  }
});
