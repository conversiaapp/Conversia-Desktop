// Bridge for a desktop pet window. The main process moves the window and
// decides what the pet does; the page draws it and reports the mouse.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("conversiaPet", {
  ready: () => ipcRenderer.send("pet:ready"),
  ignoreMouse: (ignore) => ipcRenderer.send("pet:ignore-mouse", !!ignore),
  grab: () => ipcRenderer.send("pet:grab"),
  drop: () => ipcRenderer.send("pet:drop"),
  pat: () => ipcRenderer.send("pet:pat"),
  menu: () => ipcRenderer.send("pet:menu"),
  onState: (cb) => ipcRenderer.on("pet:state", (_e, s) => cb(s)),
  onFx: (cb) => ipcRenderer.on("pet:fx", (_e, name) => cb(name)),
  onResized: (cb) => ipcRenderer.on("pet:resized", () => cb()),
});
