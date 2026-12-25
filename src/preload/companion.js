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
  cursor: () => ipcRenderer.invoke("companion:cursor"),
  firstRunDone: () => ipcRenderer.send("companion:first-run-done"),
  ignoreMouse: (ignore) => ipcRenderer.send("companion:ignore-mouse", ignore),
  moveBy: (dx, dy) => ipcRenderer.send("companion:move-by", dx, dy),
  menu: () => ipcRenderer.send("companion:menu"),
  login: () => ipcRenderer.send("companion:login"),
  openWebapp: () => ipcRenderer.send("companion:open-webapp"),
  onListen: on("companion:listen"),
  onSay: on("companion:say"),
  onAuth: on("companion:auth"),
  onAction: on("companion:action"),
  onSettings: on("companion:settings"),
  onResized: on("companion:resized"),
  onAvatar: on("companion:avatar"),
});
