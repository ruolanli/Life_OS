const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('lifeOS', {
  query: (request) => ipcRenderer.invoke('workspace:query', request),
  replaceTurn: (args) => ipcRenderer.invoke('workspace:replace-turn', args),
  getModel: () => ipcRenderer.invoke('model:get'),
  saveModel: (settings) => ipcRenderer.invoke('model:save', settings),
  chat: (id, body) => ipcRenderer.invoke('model:chat', id, body),
  stopChat: (id) => ipcRenderer.send('model:stop', id),
  exportBackup: () => ipcRenderer.invoke('workspace:export'),
  restoreBackup: () => ipcRenderer.invoke('workspace:restore'),
  boards: {
    list: (archived) => ipcRenderer.invoke('boards:list', archived),
    read: (id) => ipcRenderer.invoke('boards:read', id),
    plans: () => ipcRenderer.invoke('boards:plans'),
    draft: (draft) => ipcRenderer.invoke('boards:draft', draft),
    save: (draft) => ipcRenderer.invoke('boards:save', draft),
    setPlan: (id, projectId) => ipcRenderer.invoke('boards:plan', id, projectId),
    archive: (id, revision, archived) => ipcRenderer.invoke('boards:archive', id, revision, archived),
    putEntry: (boardId, blockId, fields, id) => ipcRenderer.invoke('boards:entry', boardId, blockId, fields, id),
    addRows: (boardId, blockId, rows) => ipcRenderer.invoke('boards:add-rows', boardId, blockId, rows),
    remove: (boardId, id, attachment) => ipcRenderer.invoke('boards:remove', boardId, id, attachment),
    attach: (boardId, blockId, files) => ipcRenderer.invoke('boards:attach', boardId, blockId, files?.map(file => webUtils.getPathForFile(file))),
    openFile: (boardId, id) => ipcRenderer.invoke('boards:open-file', boardId, id),
    openLink: (url) => ipcRenderer.invoke('boards:open-link', url),
  },
  companion: {
    list: () => ipcRenderer.invoke('companion:list'),
    active: () => ipcRenderer.invoke('companion:active'),
    save: (item) => ipcRenderer.invoke('companion:save', item),
    setActive: (id) => ipcRenderer.invoke('companion:setActive', id),
    remove: (id) => ipcRenderer.invoke('companion:remove', id),
  },
})
