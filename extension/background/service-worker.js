/*
 * BrowserQuest Chrome extension - Manifest V3 service worker.
 * Clicking the toolbar icon opens the locally packaged game in its own tab.
 */
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});
