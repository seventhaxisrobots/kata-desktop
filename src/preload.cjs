// Runs in each page before Kata's own scripts, sandboxed. Tells the pages they're in the
// desktop app, and shows a notice while the pages are reading the workspace kept on this PC
// because there's no connection.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kataDesktop", {
  platform: process.platform,
});

function show(status) {
  const paint = () => {
    let note = document.getElementById("kata-offline");
    if (status.online) {
      note?.remove();
      return;
    }
    if (!note) {
      note = document.createElement("div");
      note.id = "kata-offline";
      note.setAttribute("role", "status");
      document.body.append(note);
    }
    const asOf = status.lastSync ? ` as of ${new Date(status.lastSync).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "";
    note.textContent = `Offline · showing your workspace${asOf}. Changes need the internet.`;
  };
  if (document.body) paint();
  else addEventListener("DOMContentLoaded", paint, { once: true });
}

ipcRenderer.on("kata:status", (_event, status) => show(status));
