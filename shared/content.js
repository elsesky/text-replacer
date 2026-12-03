// content.js - 内容脚本
// 在页面中查找并替换文字，监听 DOM 变化

(function () {
  'use strict';

  let config = null;
  let observer = null;
  let isReplacing = false;

  // HTML 实体解码/编码表
  const ENTITY_MAP = {
    '&nbsp;': '\u00a0',
    '&ensp;': '\u2002',
    '&emsp;': '\u2003',
    '&thinsp;': '\u2009',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&apos;': "'",
    '&copy;': '\u00a9',
    '&reg;': '\u00ae',
    '&trade;': '\u2122',
    '&mdash;': '\u2014',
    '&ndash;': '\u2013',
    '&hellip;': '\u2026',
    '&bull;': '\u2022',
    '&prime;': '\u2032',
    '&Prime;': '\u2033',
    '&lsquo;': '\u2018',
    '&rsquo;': '\u2019',
    '&ldquo;': '\u201c',
    '&rdquo;': '\u201d',
    '&laquo;': '\u00ab',
    '&raquo;': '\u00bb',
    '&deg;': '\u00b0',
    '&plusmn;': '\u00b1',
    '&frac12;': '\u00bd',
    '&frac14;': '\u00bc',
    '&frac34;': '\u00be',
    '&times;': '\u00d7',
    '&divide;': '\u00f7',
    '&sup1;': '\u00b9',
    '&sup2;': '\u00b2',
    '&sup3;': '\u00b3',
    '&euro;': '\u20ac',
    '&pound;': '\u00a3',
    '&yen;': '\u00a5',
    '&cent;': '\u00a2',
    '&sect;': '\u00a7',
    '&para;': '\u00b6',
    '&dagger;': '\u2020',
    '&Dagger;': '\u2021',
    '&larr;': '\u2190',
    '&rarr;': '\u2192',
    '&uarr;': '\u2191',
    '&darr;': '\u2193',
  };

  const REVERSE_MAP = {};
  Object.keys(ENTITY_MAP).forEach(entity => {
    const char = ENTITY_MAP[entity];
    if (!REVERSE_MAP[char]) {
      REVERSE_MAP[char] = entity;
    }
  });

  // 解码 HTML 实体（把 &nbsp; 等转成实际字符）
  function decodeEntities(str) {
    if (!str) return str;
    // 先处理数字实体 &#123; 或 &#x1F600;
    let result = str.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch (e) { return _; }
    });
    result = result.replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch (e) { return _; }
    });
    // 再处理命名实体
    result = result.replace(/&[a-zA-Z]+;/g, (match) => {
      return ENTITY_MAP[match] !== undefined ? ENTITY_MAP[match] : match;
    });
    return result;
  }

  // 编码特殊字符回 HTML 实体
  function encodeEntities(str) {
    if (!str) return str;
    let result = str;
    // 先编码 & 防止二次编码
    result = result.replace(/&/g, '&amp;');
    // 编码特殊字符
    Object.keys(REVERSE_MAP).forEach(char => {
      if (char === '&') return; // 已处理
      result = result.split(char).join(REVERSE_MAP[char]);
    });
    return result;
  }

  // 预处理规则：解码 from 字段中的 HTML 实体
  function preprocessRules(rules) {
    return rules.map(r => ({
      from: decodeEntities(r.from),
      to: r.to, // to 保持原样，替换后编码
      source: r.source
    }));
  }

  // 获取当前 URL 对应的替换规则
  function getActiveRules(cfg) {
    if (!cfg || !cfg.enabled) return [];

    const rules = [];
    // 全局规则
    if (cfg.global) {
      cfg.global.forEach(r => {
        if (r.enabled && r.from !== undefined && r.from !== null) {
          rules.push({ from: r.from, to: r.to || '', source: 'global' });
        }
      });
    }

    // 站点规则：自动识别当前页面域名+端口
    const hostname = location.hostname;
    const port = location.port;
    const siteKey = port ? hostname + ':' + port : hostname;
    if (siteKey && cfg.sites) {
      // 精确匹配（含端口）
      const exactRules = cfg.sites[siteKey];
      if (exactRules) {
        exactRules.forEach(r => {
          if (r.enabled && r.from !== undefined && r.from !== null) {
            rules.push({ from: r.from, to: r.to || '', source: siteKey });
          }
        });
      }
      // 无端口的域名匹配（如 localhost:3000 的页面，也匹配 localhost 的规则）
      if (port) {
        const noPortRules = cfg.sites[hostname];
        if (noPortRules) {
          noPortRules.forEach(r => {
            if (r.enabled && r.from !== undefined && r.from !== null) {
              rules.push({ from: r.from, to: r.to || '', source: hostname });
            }
          });
        }
      }
      // 父域名匹配（如 sub.example.com → example.com）
      const parts = hostname.split('.');
      if (parts.length > 2) {
        const parentDomain = parts.slice(1).join('.');
        const parentKey = port ? parentDomain + ':' + port : parentDomain;
        const parentRules = cfg.sites[parentKey] || cfg.sites[parentDomain];
        if (parentRules) {
          parentRules.forEach(r => {
            if (r.enabled && r.from !== undefined && r.from !== null) {
              rules.push({ from: r.from, to: r.to || '', source: parentKey });
            }
          });
        }
      }
    }

    return rules;
  }

  // 替换一个文本节点的内容
  function replaceInTextNode(node, rules) {
    let text = node.nodeValue;
    if (!text) return false;

    let changed = false;
    for (const rule of rules) {
      if (!rule.from) continue; // 跳过空 from
      if (text.includes(rule.from)) {
        text = text.split(rule.from).join(rule.to);
        changed = true;
      }
    }

    if (changed) {
      node.nodeValue = text;
    }
    return changed;
  }

  // 遍历 DOM 树，替换所有文本节点
  function replaceInTree(root, rules) {
    if (!root) return;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function (node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName.toLowerCase();
          if (tag === 'script' || tag === 'style' || tag === 'textarea' || tag === 'input' || tag === 'select' || tag === 'option') {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.isContentEditable) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      textNodes.push(node);
    }

    for (const tn of textNodes) {
      replaceInTextNode(tn, rules);
    }
  }

  // 执行替换
  function doReplace() {
    if (isReplacing) return;
    isReplacing = true;

    try {
      const rawRules = getActiveRules(config);
      if (rawRules.length > 0) {
        const rules = preprocessRules(rawRules);
        replaceInTree(document.body, rules);
      }
    } finally {
      isReplacing = false;
    }
  }

  // 启动/重启 MutationObserver
  function startObserver() {
    if (observer) {
      observer.disconnect();
    }

    observer = new MutationObserver(function (mutations) {
      const rawRules = getActiveRules(config);
      if (rawRules.length === 0) return;
      const rules = preprocessRules(rawRules);

      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach(node => {
            if (node.nodeType === Node.TEXT_NODE) {
              replaceInTextNode(node, rules);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
              replaceInTree(node, rules);
            }
          });
        }
        if (mutation.type === 'characterData') {
          if (mutation.target.nodeType === Node.TEXT_NODE) {
            replaceInTextNode(mutation.target, rules);
          }
        }
      }
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
  }

  // 加载配置
  function loadConfig() {
    return new Promise((resolve) => {
      chrome.storage.local.get({ config: null }, (data) => {
        config = data.config || null;
        resolve(config);
      });
    });
  }

  // 初始化
  async function init() {
    await loadConfig();
    doReplace();
    startObserver();
    console.log('[TextReplacer] initialized');
  }

  // 监听来自 background/popup 的消息
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'RELOAD_CONFIG') {
      loadConfig().then(() => {
        doReplace();
        startObserver();
        sendResponse({ ok: true });
      });
      return true;
    }
  });

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
