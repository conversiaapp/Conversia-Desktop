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
  onAvatarProgress: (cb) => ipcRenderer.on("avatars:progress", (_e, p) => cb(p)),
});
