/* ===========================
   BioBuddy — Shared utilities
   =========================== */

// ---- Toast system ----
function ensureToastContainer() {
  let c = document.querySelector('.toast-container');
  if (!c) {
    c = document.createElement('div');
    c.className = 'toast-container';
    document.body.appendChild(c);
  }
  return c;
}

function showToast(message, type = 'success') {
  const c = ensureToastContainer();
  const toast = document.createElement('div');
  toast.className = 'toast' + (type === 'error' ? ' toast-error' : type === 'info' ? ' toast-info' : '');
  const icon = type === 'error' ? '❌' : type === 'info' ? 'ℹ️' : '✅';
  toast.innerHTML = `<span>${icon}</span><span>${message}</span>`;
  c.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

// ---- Loading overlay ----
function setLoading(active, title = 'Working on it...', subtitle = '') {
  let overlay = document.querySelector('.loading-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'loading-overlay';
    overlay.innerHTML = `
      <div class="spinner" style="width:56px;height:56px;border-width:5px;"></div>
      <h3 class="loading-title">${title}</h3>
      <p class="loading-subtitle">${subtitle}</p>
    `;
    document.body.appendChild(overlay);
  } else {
    overlay.querySelector('.loading-title').textContent = title;
    overlay.querySelector('.loading-subtitle').textContent = subtitle;
  }
  overlay.classList.toggle('active', active);
}

// ---- API helpers ----
const api = {
  async list(table, params = {}) {
    const qs = new URLSearchParams({ limit: 500, ...params }).toString();
    const r = await fetch(`tables/${table}?${qs}`);
    if (!r.ok) throw new Error(`Failed to list ${table}`);
    return r.json();
  },
  async get(table, id) {
    const r = await fetch(`tables/${table}/${id}`);
    if (!r.ok) throw new Error(`Failed to get ${table}/${id}`);
    return r.json();
  },
  async create(table, data) {
    const r = await fetch(`tables/${table}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!r.ok) throw new Error(`Failed to create ${table}`);
    return r.json();
  },
  async update(table, id, data) {
    const r = await fetch(`tables/${table}/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!r.ok) throw new Error(`Failed to update ${table}/${id}`);
    return r.json();
  },
  async remove(table, id) {
    const r = await fetch(`tables/${table}/${id}`, { method: 'DELETE' });
    return r.ok;
  }
};

// ---- Navbar mobile toggle ----
function initNavbar() {
  const toggle = document.querySelector('.menu-toggle');
  const links = document.querySelector('.nav-links');
  if (toggle && links) {
    toggle.addEventListener('click', () => links.classList.toggle('open'));
  }
}

// ---- Helpers ----
function uid(prefix = '') {
  return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function formatDate(ts) {
  if (!ts) return '—';
  const d = new Date(typeof ts === 'number' ? ts : ts);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatRelative(ts) {
  if (!ts) return '—';
  const diff = Date.now() - (typeof ts === 'number' ? ts : new Date(ts).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(ts);
}

function fileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function escapeHtml(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Initialize
document.addEventListener('DOMContentLoaded', initNavbar);
