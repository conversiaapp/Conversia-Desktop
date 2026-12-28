// Bridge for the settings window.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("conversiaSettings", {
  get: () => ipcRenderer.invoke("settings:get"),
  save: (patch) => ipcRenderer.invoke("settings:save", patch),
  login: () => ipcRenderer.send("settings:login"),
  logout: () => ipcRenderer.send("settings:logout"),
  onAuth: (cb) => ipcRenderer.on("settings:auth", (_e, s) => cb(s)),
  avatars: () => ipcRenderer.invoke("avatars:list"),
  selectAvatar: (id) => ipcRenderer.invoke("avatars:select", id),
  onSynced: (cb) => ipcRenderer.on("settings:synced", () => cb()),
  onTab: (cb) => ipcRenderer.on("settings:tab", (_e, tab) => cb(tab)),
  pets: () => ipcRenderer.invoke("pets:list"),
  onAvatarProgress: (cb) => ipcRenderer.on("avatars:progress", (_e, p) => cb(p)),
  // API keys: write-only; the answer is masked ("••••last4")
  setKey: (name, value) => ipcRenderer.invoke("secrets:set", name, value),
  testLlm: (provider) => ipcRenderer.invoke("llm:test", provider),
  listModels: (provider) => ipcRenderer.invoke("llm:models", provider),
  testVoice: (provider) => ipcRenderer.invoke("voice:test", provider),
  listVoices: (provider) => ipcRenderer.invoke("voice:voices", provider),
  addFolder: (mode) => ipcRenderer.invoke("folders:add", mode),
  updateFolder: (path, mode) => ipcRenderer.invoke("folders:update", path, mode),
  clearHistory: () => ipcRenderer.invoke("history:clear"),
  resetAll: () => ipcRenderer.invoke("settings:reset"),
  billing: () => ipcRenderer.invoke("billing:get"),
  openBilling: () => ipcRenderer.send("settings:open-billing"),
});
