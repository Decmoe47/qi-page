const newTabUrl = chrome.runtime.getURL('newtab.html')
const menuItems = {
  previous: 'menuPreviousWallpaper',
  next: 'menuNextWallpaper',
  settings: 'menuSettings',
  'copy-wallpaper-path': 'menuCopyWallpaperPath',
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll()
  for (const [id, label] of Object.entries(menuItems)) {
    chrome.contextMenus.create(
      {
        id,
        title: chrome.i18n.getMessage(label),
        contexts: ['page', 'image', 'selection', 'link', 'editable'],
        documentUrlPatterns: [newTabUrl + '*'],
      },
      () => {
        if (chrome.runtime.lastError)
          console.error(chrome.runtime.lastError.message)
      },
    )
  }
})

chrome.contextMenus.onClicked.addListener(({ menuItemId, pageUrl }, tab) => {
  if (tab?.id === undefined || pageUrl?.split(/[?#]/, 1)[0] !== newTabUrl)
    return
  if (!Object.hasOwn(menuItems, menuItemId)) return
  void chrome.tabs
    .sendMessage(tab.id, { newTabMenu: menuItemId }, { frameId: 0 })
    .catch(() => {
      // The tab may have navigated away while the menu was open.
    })
})
