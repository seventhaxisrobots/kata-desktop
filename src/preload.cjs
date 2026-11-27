// Runs in each page before Kata's own scripts, sandboxed. Tells the pages they're in the
// desktop app; shows a notice while the pages are reading the workspace kept on this PC
// because there's no connection; and links the pages to Claude's live control
// (kata/src/app/desktop.ts): the signed-in session goes to the app so it can listen for
// Claude's commands, and a page that can carry them out (the Studio) registers for them.
const { contextBridge, ipcRenderer } = require("electron");

let handler = null;

contextBridge.exposeInMainWorld("kataDesktop", {
  platform: process.platform,
  /** The signed-in session (or null when signed out), for listening on the user's own channel. */
  session(info) {
    ipcRenderer.send("kata:session", info ?? null);
  },
  /** This page carries out Claude's commands with fn, which answers each one. */
  handle(fn) {
    if (typeof fn !== "function") return;
    handler = fn;
    ipcRenderer.send("kata:ready");
  },
});

ipcRenderer.on("kata:command", async (_event, { id, command }) => {
  let reply;
  try {
    reply = handler ? await handler(command) : { ok: false, error: "This page can't do that." };
  } catch (e) {
    reply = { ok: false, error: e && e.message ? e.message : String(e) };
  }
  ipcRenderer.send("kata:reply", { id, reply });
});

function whenBody(paint) {
  if (document.body) paint();
  else addEventListener("DOMContentLoaded", paint, { once: true });
}

function show(status) {
  whenBody(() => {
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
  });
}

// What Claude is doing in the window, for a few seconds, so the user knows who moved it.
let noticeTimer = null;
function notice(text) {
  whenBody(() => {
    let note = document.getElementById("kata-claude");
    if (!note) {
      note = document.createElement("div");
      note.id = "kata-claude";
      note.setAttribute("role", "status");
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = "Claude";
      const what = document.createElement("span");
      what.className = "what";
      note.append(who, what);
      document.body.append(note);
    }
    note.querySelector(".what").textContent = String(text).slice(0, 120);
    note.classList.add("on");
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => note.classList.remove("on"), 6000);
  });
}

ipcRenderer.on("kata:status", (_event, status) => show(status));
ipcRenderer.on("kata:notice", (_event, text) => notice(text));
