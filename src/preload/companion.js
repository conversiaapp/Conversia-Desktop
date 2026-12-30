// Bridge for the companion avatar window (sandboxed renderer).
const { contextBridge, ipcRenderer } = require("electron");

const on = (channel) => (cb) => {
  const handler = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld("conversia", {
  ask: (text) => ipcRenderer.invoke("assistant:ask", text),
  stt: (bytes, mime) => ipcRenderer.invoke("voice:stt", bytes, mime),
  tts: (text) => ipcRenderer.invoke("voice:tts", text),
  state: () => ipcRenderer.invoke("companion:state"),
  opener: () => ipcRenderer.invoke("companion:opener"),
  cursor: () => ipcRenderer.invoke("companion:cursor"),
  firstRunDone: () => ipcRenderer.send("companion:first-run-done"),
  ignoreMouse: (ignore) => ipcRenderer.send("companion:ignore-mouse", ignore),
  musicState: (on) => ipcRenderer.send("companion:music", !!on),
  moveBy: (dx, dy) => ipcRenderer.send("companion:move-by", dx, dy),
  menu: () => ipcRenderer.send("companion:menu"),
  login: () => ipcRenderer.send("companion:login"),
  avatarMenu: () => ipcRenderer.send("companion:avatar-menu"),
  openSettings: () => ipcRenderer.send("companion:open-settings"),
  openBilling: () => ipcRenderer.send("companion:open-billing"),
  micStatus: () => ipcRenderer.invoke("companion:mic-status"),
  openMicSettings: () => ipcRenderer.send("companion:open-mic-settings"),
  openSoundSettings: () => ipcRenderer.send("companion:open-sound-settings"),
  idleHide: () => ipcRenderer.send("companion:idle-hide"),
  onListen: on("companion:listen"),
  onSay: on("companion:say"),
  onAuth: on("companion:auth"),
  onAction: on("companion:action"),
  onSettings: on("companion:settings"),
  onResized: on("companion:resized"),
  onAvatar: on("companion:avatar"),
  onDownload: on("companion:download"),
  onHud: on("companion:hud"),
  onWake: on("companion:wake"),
});
