// popup.js - 弹出界面逻辑

let config = null;
let currentTab = 'global';
let currentSiteKey = null; // 当前识别到的网站域名
let editMode = { type: 'none', ruleId: null }; // none | add-global | edit-global | add-site | edit-site

// ---------- 工具函数 ----------
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
}

function loadConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get({ config: null }, (data) => {
      config = data.config || { enabled: true, global: [], sites: {} };
      resolve(config);
    });
  });
}

function saveConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.set({ config }, () => resolve());
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// 获取用户当前浏览的页面 tab
// popup 打开时，active+currentWindow 返回的就是用户点击插件图标时所在的 tab
async function getCurrentUserTab() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs.length > 0) {
      return tabs[0];
    }
    return null;
  } catch (e) {
    return null;
  }
}

// 获取当前站点 key（域名+端口）
// 有端口: hostname:port（如 localhost:3000）
// 无端口: hostname（如 www.baidu.com）
async function getCurrentSiteKey() {
  const tab = await getCurrentUserTab();
  if (!tab || !tab.url) return null;
  if (!tab.url.startsWith('http')) return null;
  try {
    const u = new URL(tab.url);
    return u.port ? u.hostname + ':' + u.port : u.hostname;
  } catch (e) {
    return null;
  }
}

// ---------- 渲染：全局规则 ----------
function renderGlobalRules() {
  const list = document.getElementById('globalRules');
  const rules = config.global || [];
  if (rules.length === 0) {
    list.innerHTML = '<div class="empty">暂无全局规则</div>';
    return;
  }
  list.innerHTML = rules.map(r => {
    const disabled = !r.enabled;
    const fromDisplay = r.from === '' ? '<span class="empty-mark">(空)</span>' : escapeHtml(r.from);
    const toDisplay = r.to === '' ? '<span class="empty-mark">(删除)</span>' : escapeHtml(r.to);
    const fromTitle = r.from === '' ? '(空字符串)' : r.from;
    const toTitle = r.to === '' ? '(删除，替换为空)' : r.to;
    return `
      <div class="rule-item ${disabled ? 'disabled' : ''}" data-id="${r.id}">
        <button title="${disabled ? '启用' : '禁用'}">${disabled ? '🔇' : '✅'}</button>
        <span class="rule-text" title="${escapeHtml(fromTitle)} → ${escapeHtml(toTitle)}">
          ${fromDisplay} <span class="arrow">→</span> ${toDisplay}
        </span>
        <button class="edit" title="编辑">✏️</button>
        <button class="delete" title="删除">🗑️</button>
      </div>`;
  }).join('');

  list.querySelectorAll('.rule-item').forEach(item => {
    const id = item.dataset.id;
    item.querySelector('button[title]').addEventListener('click', () => {
      const rule = config.global.find(r => r.id === id);
      if (rule) { rule.enabled = !rule.enabled; saveConfig().then(() => { renderGlobalRules(); updateCount(); }); }
    });
    item.querySelector('.edit').addEventListener('click', () => showForm('global', id));
    item.querySelector('.delete').addEventListener('click', () => {
      if (confirm('确定删除此规则？')) {
        config.global = config.global.filter(r => r.id !== id);
        saveConfig().then(() => { renderGlobalRules(); updateCount(); });
      }
    });
  });
}

// ---------- 渲染：站点规则（当前网站） ----------
function renderSiteRules() {
  // 显示当前网站
  if (!currentSiteKey) {
    document.getElementById('currentSiteHint').textContent = '⚠️ 请先打开一个网页（http/https）';
    document.getElementById('siteRules').innerHTML = '';
    document.getElementById('addSiteRule').style.display = 'none';
    return;
  }

  document.getElementById('currentSiteHint').textContent = '🌐 ' + currentSiteKey;
  document.getElementById('addSiteRule').style.display = '';

  const rules = (config.sites && config.sites[currentSiteKey]) || [];
  const list = document.getElementById('siteRules');

  if (rules.length === 0) {
    list.innerHTML = '<div class="empty">该网站暂无规则</div>';
    return;
  }

  list.innerHTML = rules.map(r => {
    const disabled = !r.enabled;
    const fromDisplay = r.from === '' ? '<span class="empty-mark">(空)</span>' : escapeHtml(r.from);
    const toDisplay = r.to === '' ? '<span class="empty-mark">(删除)</span>' : escapeHtml(r.to);
    const fromTitle = r.from === '' ? '(空字符串)' : r.from;
    const toTitle = r.to === '' ? '(删除，替换为空)' : r.to;
    return `
      <div class="rule-item ${disabled ? 'disabled' : ''}" data-id="${r.id}">
        <button title="${disabled ? '启用' : '禁用'}">${disabled ? '🔇' : '✅'}</button>
        <span class="rule-text" title="${escapeHtml(fromTitle)} → ${escapeHtml(toTitle)}">
          ${fromDisplay} <span class="arrow">→</span> ${toDisplay}
        </span>
        <button class="edit" title="编辑">✏️</button>
        <button class="delete" title="删除">🗑️</button>
      </div>`;
  }).join('');

  list.querySelectorAll('.rule-item').forEach(item => {
    const id = item.dataset.id;
    const siteRules = config.sites[currentSiteKey];

    item.querySelector('button[title]').addEventListener('click', () => {
      const rule = siteRules.find(r => r.id === id);
      if (rule) { rule.enabled = !rule.enabled; saveConfig().then(() => { renderSiteRules(); updateCount(); }); }
    });
    item.querySelector('.edit').addEventListener('click', () => showForm('site', id));
    item.querySelector('.delete').addEventListener('click', () => {
      if (confirm('确定删除此规则？')) {
        config.sites[currentSiteKey] = siteRules.filter(r => r.id !== id);
        // 如果删完了，移除该站点
        if (config.sites[currentSiteKey].length === 0) {
          delete config.sites[currentSiteKey];
        }
        saveConfig().then(() => { renderSiteRules(); updateCount(); });
      }
    });
  });
}

function updateCount() {
  let total = 0;
  total += (config.global || []).length;
  Object.values(config.sites || {}).forEach(rules => total += rules.length);
  document.getElementById('ruleCount').textContent = `共 ${total} 条规则`;
}

function renderAll() {
  document.getElementById('globalToggle').checked = config.enabled;
  if (currentTab === 'global') {
    renderGlobalRules();
  } else {
    renderSiteRules();
  }
  updateCount();
}

// ---------- 编辑表单 ----------
function showForm(type, ruleId) {
  if (type === 'global') {
    const form = document.getElementById('globalForm');
    form.style.display = 'block';
    editMode = { type: ruleId ? 'edit-global' : 'add-global', ruleId: ruleId };
    document.getElementById('globalFrom').value = '';
    document.getElementById('globalTo').value = '';
    if (ruleId) {
      const rule = config.global.find(r => r.id === ruleId);
      if (rule) {
        document.getElementById('globalFrom').value = rule.from;
        document.getElementById('globalTo').value = rule.to;
      }
    }
    document.getElementById('globalFrom').focus();
  } else if (type === 'site') {
    if (!currentSiteKey) { alert('无法识别当前网站'); return; }
    const form = document.getElementById('siteForm');
    form.style.display = 'block';
    editMode = { type: ruleId ? 'edit-site' : 'add-site', ruleId: ruleId };
    document.getElementById('siteFrom').value = '';
    document.getElementById('siteTo').value = '';
    if (ruleId) {
      const rules = (config.sites && config.sites[currentSiteKey]) || [];
      const rule = rules.find(r => r.id === ruleId);
      if (rule) {
        document.getElementById('siteFrom').value = rule.from;
        document.getElementById('siteTo').value = rule.to;
      }
    }
    document.getElementById('siteFrom').focus();
  }
}

// ---------- 导入/导出 ----------
function showImportModal() {
  document.getElementById('modalTitle').textContent = '导入配置';
  document.getElementById('modalTextarea').value = '';
  document.getElementById('modalOverlay').classList.add('show');
  document.getElementById('modalConfirm').onclick = () => {
    try {
      const text = document.getElementById('modalTextarea').value.trim();
      if (!text) throw new Error('内容为空');
      const imported = JSON.parse(text);
      if (!imported.global && !imported.sites) throw new Error('格式不正确');
      config = {
        enabled: imported.enabled !== false,
        global: imported.global || [],
        sites: imported.sites || {}
      };
      saveConfig().then(() => { renderAll(); hideModal(); });
    } catch (e) {
      alert('导入失败：' + e.message);
    }
  };
  document.getElementById('modalCancel').onclick = hideModal;
}

function showExportModal() {
  document.getElementById('modalTitle').textContent = '导出配置';
  const exportData = {
    global: config.global || [],
    sites: config.sites || {},
    enabled: config.enabled
  };
  document.getElementById('modalTextarea').value = JSON.stringify(exportData, null, 2);
  document.getElementById('modalTextarea').readOnly = true;
  document.getElementById('modalOverlay').classList.add('show');
  document.getElementById('modalConfirm').onclick = () => {
    navigator.clipboard.writeText(document.getElementById('modalTextarea').value).then(() => {
      alert('已复制到剪贴板');
      hideModal();
    }).catch(() => {
      document.getElementById('modalTextarea').select();
      alert('请手动复制（Ctrl+C）');
    });
  };
  document.getElementById('modalCancel').onclick = hideModal;
}

function hideModal() {
  document.getElementById('modalOverlay').classList.remove('show');
  document.getElementById('modalTextarea').readOnly = false;
}

// ---------- 事件绑定 ----------
function bindEvents() {
  // 全局开关
  document.getElementById('globalToggle').addEventListener('change', (e) => {
    config.enabled = e.target.checked;
    saveConfig().then(() => {
      document.getElementById('statusText').textContent = config.enabled ? '已启用' : '已禁用';
    });
  });

  // Tab 切换
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', async () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentTab = tab.dataset.tab;
      document.getElementById('panel-global').style.display = currentTab === 'global' ? 'block' : 'none';
      document.getElementById('panel-sites').style.display = currentTab === 'sites' ? 'block' : 'none';

      // 切到站点 tab 时，自动识别当前网站
      if (currentTab === 'sites') {
        currentSiteKey = await getCurrentSiteKey();
      }
      renderAll();
    });
  });

  // 添加全局规则
  document.getElementById('addGlobalRule').addEventListener('click', () => showForm('global', null));
  document.getElementById('globalSave').addEventListener('click', () => {
    const from = document.getElementById('globalFrom').value;
    const to = document.getElementById('globalTo').value;
    if (from === '') { alert('原文不能为空（如果要替换空格，请手动输入空格字符）'); return; }
    if (editMode.type === 'edit-global') {
      const rule = config.global.find(r => r.id === editMode.ruleId);
      if (rule) { rule.from = from; rule.to = to; }
    } else {
      if (!config.global) config.global = [];
      config.global.push({ id: genId(), from, to, enabled: true });
    }
    document.getElementById('globalForm').style.display = 'none';
    saveConfig().then(() => { renderGlobalRules(); updateCount(); });
  });
  document.getElementById('globalCancel').addEventListener('click', () => {
    document.getElementById('globalForm').style.display = 'none';
  });

  // 添加站点规则（直接对当前网站）
  document.getElementById('addSiteRule').addEventListener('click', () => showForm('site', null));
  document.getElementById('siteSave').addEventListener('click', () => {
    if (!currentSiteKey) { alert('无法识别当前网站'); return; }
    const from = document.getElementById('siteFrom').value;
    const to = document.getElementById('siteTo').value;
    if (from === '') { alert('原文不能为空（如果要替换空格，请手动输入空格字符）'); return; }

    if (!config.sites) config.sites = {};
    if (!config.sites[currentSiteKey]) config.sites[currentSiteKey] = [];

    if (editMode.type === 'edit-site') {
      const rule = config.sites[currentSiteKey].find(r => r.id === editMode.ruleId);
      if (rule) { rule.from = from; rule.to = to; }
    } else {
      config.sites[currentSiteKey].push({ id: genId(), from, to, enabled: true });
    }
    document.getElementById('siteForm').style.display = 'none';
    saveConfig().then(() => { renderSiteRules(); updateCount(); });
  });
  document.getElementById('siteCancel').addEventListener('click', () => {
    document.getElementById('siteForm').style.display = 'none';
  });

  // 导入/导出
  document.getElementById('importBtn').addEventListener('click', showImportModal);
  document.getElementById('exportBtn').addEventListener('click', showExportModal);

  // 模态框点击背景关闭
  document.getElementById('modalOverlay').addEventListener('click', (e) => {
    if (e.target.id === 'modalOverlay') hideModal();
  });
}

// ---------- 初始化 ----------
(async function init() {
  await loadConfig();
  bindEvents();

  // 自动识别当前网站
  currentSiteKey = await getCurrentSiteKey();

  renderAll();
})();
