// Runs in each page before Kata's own scripts, sandboxed. Tells the pages they're in the
// desktop app; later phases add the local workspace and the built-in bridge here.
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("kataDesktop", {
  platform: process.platform,
});
