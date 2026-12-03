// background.js - Service Worker
// 管理全局配置，处理动态注入

const DEFAULT_CONFIG = {
  enabled: true,
  global: [],          // [{id, from, to, enabled}]
  sites: {}            // { "https://example.com": [{id, from, to, enabled}] }
};

// 初始化默认配置
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get({ config: null }, (data) => {
    if (!data.config) {
      chrome.storage.local.set({ config: DEFAULT_CONFIG });
    }
  });
});

// 获取某个 URL 适用的站点 key（域名+端口）
function getSiteKey(url) {
  try {
    const parsed = new URL(url);
    return parsed.port ? parsed.hostname + ':' + parsed.port : parsed.hostname;
  } catch (e) {
    return null;
  }
}

// 在指定 tab 上注入 content script（用于新打开的页面）
async function injectIntoTab(tabId, url) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
    console.log('[TextReplacer] injected into tab', tabId);
  } catch (e) {
    // 某些页面（chrome://, web store 等）不允许注入
    console.warn('[TextReplacer] inject failed:', e.message);
  }
}

// 监听标签页更新（页面加载完成后注入）
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading' && tab.url) {
    // 检查是否启用了替换
    chrome.storage.local.get({ config: DEFAULT_CONFIG }, (data) => {
      const config = data.config || DEFAULT_CONFIG;
      if (!config.enabled) return;
      const globalRules = config.global || [];
      const sites = config.sites || {};

      const siteKey = getSiteKey(tab.url);
      // 检查是否有匹配的规则
      const hasGlobalRules = globalRules.some(r => r.enabled);
      let hasSiteRules = false;
      if (siteKey && sites[siteKey]) {
        hasSiteRules = sites[siteKey].some(r => r.enabled);
      }

      if (hasGlobalRules || hasSiteRules) {
        injectIntoTab(tabId, tab.url);
      }
    });
  }
});

// 配置变更时，刷新当前活动 tab（让 content script 重新应用）
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.config) return;
  const newConfig = changes.config.newValue || DEFAULT_CONFIG;
  if (!newConfig.enabled) return;

  // 获取当前活动 tab
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs || !tabs[0] || !tabs[0].url) return;
    // 不刷新 chrome:// 等内部页面
    if (!tabs[0].url.startsWith('http')) return;

    // 通过消息通知 content script 重新应用
    chrome.tabs.sendMessage(tabs[0].id, { type: 'RELOAD_CONFIG' }, () => {
      if (chrome.runtime.lastError) {
        // content script 可能还没注入，尝试注入
        injectIntoTab(tabs[0].id, tabs[0].url);
      }
    });
  });
});

// 消息处理
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_CONFIG') {
    chrome.storage.local.get({ config: DEFAULT_CONFIG }, (data) => {
      sendResponse(data.config);
    });
    return true; // async
  }

  if (msg.type === 'SAVE_CONFIG') {
    chrome.storage.local.set({ config: msg.config }, () => {
      sendResponse({ ok: true });
    });
    return true; // async
  }

  if (msg.type === 'INJECT_TAB') {
    injectIntoTab(msg.tabId, msg.url);
    sendResponse({ ok: true });
    return true;
  }
});
