// background.js - Service Worker (Firefox)
// Firefox 不支持 chrome.scripting，动态注入降级为 no-op
// 主要依赖 manifest 声明式 content_scripts 注入

const DEFAULT_CONFIG = {
  enabled: true,
  global: [],
  sites: {}
};

// 初始化默认配置
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get({ config: null }, (data) => {
    if (!data.config) {
      chrome.storage.local.set({ config: DEFAULT_CONFIG });
    }
  });
});

// 获取站点 key（域名+端口）
function getSiteKey(url) {
  try {
    const parsed = new URL(url);
    return parsed.port ? parsed.hostname + ':' + parsed.port : parsed.hostname;
  } catch (e) {
    return null;
  }
}

// 动态注入（Firefox 不支持 chrome.scripting，降级为 no-op）
// 声明式 content_scripts 已经覆盖了注入需求
async function injectIntoTab(tabId, url) {
  // Firefox: 不实现动态注入，依赖 manifest 声明式注入
  console.log('[TextReplacer] Firefox: dynamic injection not supported, relying on declarative content_scripts');
}

// 监听标签页更新
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading' && tab.url) {
    chrome.storage.local.get({ config: DEFAULT_CONFIG }, (data) => {
      const config = data.config || DEFAULT_CONFIG;
      if (!config.enabled) return;
      const globalRules = config.global || [];
      const sites = config.sites || {};

      const siteKey = getSiteKey(tab.url);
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

// 配置变更时通知 content script 重新加载
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.config) return;
  const newConfig = changes.config.newValue || DEFAULT_CONFIG;
  if (!newConfig.enabled) return;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs || !tabs[0] || !tabs[0].url) return;
    if (!tabs[0].url.startsWith('http')) return;

    chrome.tabs.sendMessage(tabs[0].id, { type: 'RELOAD_CONFIG' }, () => {
      if (chrome.runtime.lastError) {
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
    return true;
  }

  if (msg.type === 'SAVE_CONFIG') {
    chrome.storage.local.set({ config: msg.config }, () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'INJECT_TAB') {
    injectIntoTab(msg.tabId, msg.url);
    sendResponse({ ok: true });
    return true;
  }
});
