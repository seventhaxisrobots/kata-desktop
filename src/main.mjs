// Kata for Windows. The Studio and the app, built from the kata repository (web/), are
// served from this PC under kata://local, so they open without the internet; calls to
// /api go on to Kata's server. The top bar of each page is the window's title bar, with
// Windows' own buttons drawn over its right end.
//
// Claude can drive the window live, where the user watches (control.mjs): from the Kata
// connector over the user's own Realtime channel (relay.mjs), or from Claude on this PC
// through the MCP server here (localmcp.mjs). Closing the window leaves Kata in the tray,
// still listening, and Kata starts with Windows, so Claude can bring it up when it has
// something to show.

import { BrowserWindow, Menu, Tray, app, clipboard, dialog, ipcMain, net, protocol, session, shell } from "electron";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { installWorkspace } from "./workspace.mjs";
import { OFF, createControl } from "./control.mjs";
import { startLocalMcp } from "./localmcp.mjs";
import { createRelay } from "./relay.mjs";
import { loadSettings } from "./settings.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(here, "../web");
const ORIGIN = "kata://local";
/** Where /api requests go: Kata's server. */
const API = process.env.KATA_API_ORIGIN ?? "https://kata-seventh-axis.vercel.app";

/** The web app's own security policy (kata/vercel.json), for pages served from the PC. */
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "font-src 'self' data:; connect-src 'self' blob: data: https://*.supabase.co wss://*.supabase.co; media-src 'self' blob:; " +
  "worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".hdr": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
};

/** The site's routes (kata/vercel.json rewrites), as files in web/. */
const ROUTES = {
  "/": "app.html",
  "/app": "app.html",
  "/studio": "studio.html",
  "/demo": "studio.html",
  "/admin": "admin.html",
  "/oauth/consent": "app.html",
};

// The page's top bar becomes the window's title bar: drag it to move the window, keep its
// controls clickable, and leave room on the right for Windows' minimise, maximise and close.
const TITLE_BAR_CSS = `
  .bar, .app-bar { -webkit-app-region: drag; padding-right: 150px !important; user-select: none; }
  .bar a, .bar button, .bar select, .bar input, .bar label, .bar-nav, .user-menu,
  .app-bar a, .app-bar button, .app-bar select, .app-tabs { -webkit-app-region: no-drag; }
  #kata-offline {
    position: fixed; top: 56px; left: 50%; transform: translateX(-50%); z-index: 90;
    display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 4px;
    background: #16181b; color: #e6e7e9; font: 500 12px "IBM Plex Sans", system-ui, sans-serif;
    box-shadow: 0 2px 4px rgba(22, 24, 27, 0.06), 0 12px 32px rgba(22, 24, 27, 0.14); pointer-events: none;
  }
  #kata-offline::before { content: ""; width: 7px; height: 7px; border-radius: 2px; background: #b7791f; }
  #kata-claude {
    position: fixed; top: 60px; right: 16px; z-index: 91; display: flex; align-items: center; gap: 8px;
    padding: 7px 12px; border-radius: 4px; background: #16181b; color: #e6e7e9;
    font: 500 12px "IBM Plex Sans", system-ui, sans-serif; pointer-events: none;
    box-shadow: 0 2px 4px rgba(22, 24, 27, 0.06), 0 12px 32px rgba(22, 24, 27, 0.14);
    opacity: 0; transform: translateY(-4px); transition: opacity 160ms ease, transform 160ms ease;
  }
  #kata-claude.on { opacity: 1; transform: none; }
  #kata-claude .who { font-weight: 600; color: #f0a37a; }
  #kata-claude .who::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: #d97757; }
  @media (prefers-reduced-motion: reduce) { #kata-claude { transition: none; } }
`;

protocol.registerSchemesAsPrivileged([
  { scheme: "kata", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

/** Serves web/ for kata://local, and passes /api on to the server. */
async function handle(request) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return forward(request, url);

  const file = ROUTES[url.pathname] ?? decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const path = resolve(WEB, file);
  if (path !== WEB && !path.startsWith(WEB + sep)) return new Response("Not found", { status: 404 });
  try {
    const body = await readFile(path);
    const type = MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
    const headers = { "Content-Type": type, "X-Content-Type-Options": "nosniff" };
    if (type.startsWith("text/html")) Object.assign(headers, { "Content-Security-Policy": CSP, "Referrer-Policy": "strict-origin-when-cross-origin" });
    return new Response(body, { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

async function forward(request, url) {
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("origin");
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  try {
    return await net.fetch(`${API}${url.pathname}${url.search}`, { method: request.method, headers, body });
  } catch {
    // No connection: answer the way the API does, so the pages say what needs the internet.
    return Response.json(
      { error: "offline", detail: "You're offline. Planning, saving and approving need the internet; the cell and saved work are still here." },
      { status: 503 },
    );
  }
}

// ---- Window size and place, kept between runs ----------------------------------------

const stateFile = () => join(app.getPath("userData"), "window.json");

function loadBounds() {
  try {
    return JSON.parse(readFileSync(stateFile(), "utf8"));
  } catch {
    return { width: 1440, height: 900 };
  }
}

function saveBounds(win) {
  try {
    writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch {
    // Not being able to remember the window's place isn't worth failing over.
  }
}

// ---- Window ----------------------------------------------------------------------------

let main = null;
/** The workspace on this PC (workspace.mjs): saved queries, sync, offline answers. */
let workspace = null;

function createWindow() {
  const bounds = loadBounds();
  const icon = resolve(here, "../build/icon.ico");
  main = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: "#fbfbfa",
    title: "Kata",
    icon: existsSync(icon) ? icon : undefined,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#ffffff", symbolColor: "#16181b", height: 47 },
    webPreferences: {
      preload: resolve(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  if (bounds.maximized) main.maximize();
  // Started with Windows: stay in the tray until someone (or Claude) opens the window.
  main.once("ready-to-show", () => {
    if (!startedHidden) main.show();
  });
  main.on("close", (event) => {
    saveBounds(main);
    if (quitting) return;
    // Closing keeps Kata in the tray, listening for Claude; Quit in the tray menu ends it.
    event.preventDefault();
    main.hide();
    if (!toldAboutTray && tray) {
      toldAboutTray = true;
      tray.displayBalloon({ title: "Kata is still running", content: "It stays in the tray so Claude can show you things. Quit from here.", iconType: "info" });
    }
  });
  main.on("closed", () => (main = null));
  main.webContents.on("did-start-navigation", (details, _url, isInPlace, isMainFrame) => {
    // A new page: it registers for Claude's commands again once its scripts are running.
    if ((details?.isMainFrame ?? isMainFrame) && !(details?.isSameDocument ?? isInPlace)) pageReady = false;
  });
  main.webContents.on("did-finish-load", () => {
    void main?.webContents.insertCSS(TITLE_BAR_CSS);
    // Each page learns straight away whether it's showing the PC's copy.
    if (workspace) main?.webContents.send("kata:status", workspace.status());
  });

  // Kata's own pages stay in the window; anything else opens in the browser.
  const external = (target) => {
    if (/^(https?|mailto):/i.test(target)) void shell.openExternal(target);
  };
  main.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(`${ORIGIN}/`)) {
      event.preventDefault();
      external(target);
    }
  });
  main.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${ORIGIN}/`)) void main.loadURL(url);
    else external(url);
    return { action: "deny" };
  });

  void main.loadURL(`${ORIGIN}/app`);
}

function menu() {
  const go = (path) => () => void main?.loadURL(`${ORIGIN}${path}`);
  return Menu.buildFromTemplate([
    {
      label: "File",
      submenu: [
        { label: "Studio", accelerator: "CmdOrCtrl+1", click: go("/studio") },
        { label: "Program", accelerator: "CmdOrCtrl+2", click: go("/app#/program") },
        { label: "Approvals", accelerator: "CmdOrCtrl+3", click: go("/app#/approvals") },
        { type: "separator" },
        { label: "Quit", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        { label: "Seventh Axis website", click: () => void shell.openExternal("https://seventh-axis.vercel.app") },
        {
          label: "About Kata",
          click: () =>
            void dialog.showMessageBox(main, {
              type: "info",
              title: "About Kata",
              message: `Kata ${app.getVersion()}`,
              detail: "Plan, simulate, approve and run Universal Robots programs.\nSeventh Axis",
            }),
        },
      ],
    },
  ]);
}

// ---- Tray ------------------------------------------------------------------------------

let tray = null;
let quitting = false;
let toldAboutTray = false;
const startedHidden = process.argv.includes("--hidden");

function showWindow(path) {
  if (!main) createWindow();
  if (path) void main.loadURL(`${ORIGIN}${path}`);
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

/**
 * Starting with Windows needs the installed app: in development it would register electron.exe.
 * The Microsoft Store package can't register itself this way (Windows manages startup for
 * Store apps under Settings > Apps > Startup), so there the tray option is off.
 */
const canStartAtLogin = app.isPackaged && !process.windowsStore;

function applyStartAtLogin() {
  if (!canStartAtLogin) return;
  app.setLoginItemSettings({ openAtLogin: settings.get().startAtLogin, args: ["--hidden"] });
}

function trayMenu() {
  const s = settings.get();
  return Menu.buildFromTemplate([
    { label: "Open Kata", click: () => showWindow() },
    { label: "Studio", click: () => showWindow("/studio") },
    { label: "Approvals", click: () => showWindow("/app#/approvals") },
    { type: "separator" },
    {
      label: "Let Claude control Kata",
      type: "checkbox",
      checked: s.claudeControl,
      click: (item) => {
        settings.set({ claudeControl: item.checked });
        void relay.update();
        tray.setContextMenu(trayMenu());
      },
    },
    { label: "Connect Claude on this PC…", click: () => void connectLocalClaude() },
    { type: "separator" },
    {
      label: "Start Kata when Windows starts",
      type: "checkbox",
      checked: canStartAtLogin && s.startAtLogin,
      enabled: canStartAtLogin,
      click: (item) => {
        settings.set({ startAtLogin: item.checked });
        applyStartAtLogin();
      },
    },
    { type: "separator" },
    { label: "Quit Kata", click: () => app.quit() },
  ]);
}

function createTray() {
  const icon = resolve(here, "../build/icon.ico");
  tray = new Tray(existsSync(icon) ? icon : process.execPath);
  tray.setToolTip("Kata");
  tray.setContextMenu(trayMenu());
  tray.on("click", () => showWindow());
}

/** How to add the MCP server on this PC to Claude Code and Claude Desktop; the Claude Code command goes on the clipboard. */
async function connectLocalClaude() {
  const { url } = local;
  const token = settings.get().localToken;
  const code = `claude mcp add --transport http kata-desktop ${url} --header "Authorization: Bearer ${token}"`;
  const desktopConfig = JSON.stringify({ mcpServers: { "kata-desktop": { command: "npx", args: ["-y", "mcp-remote", url, "--header", `Authorization: Bearer ${token}`] } } }, null, 2);
  clipboard.writeText(code);
  const { response } = await dialog.showMessageBox(main?.isVisible() ? main : undefined, {
    type: "info",
    title: "Connect Claude on this PC",
    message: "The Claude Code command is on the clipboard.",
    detail:
      `Run it in a terminal to let Claude Code on this PC show you things in Kata:\n\n${code}\n\n` +
      "For Claude Desktop, copy its settings instead and add them to claude_desktop_config.json.\n\n" +
      "The key in these is this PC's own. Anyone with it can drive this window (only to show things: nothing here approves or runs), so don't share it.\n\n" +
      "From claude.ai or Claude on another device, add the Kata connector instead: it reaches this window through your account.",
    buttons: ["Done", "Copy Claude Desktop settings"],
    defaultId: 0,
    noLink: true,
  });
  if (response === 1) clipboard.writeText(desktopConfig);
}

// ---- Claude's live control ---------------------------------------------------------------

let settings = null;
let relay = null;
let local = null;
/** Whether the page in the window has registered for Claude's commands. */
let pageReady = false;
let readyWaiters = [];
const waiting = new Map();

/** Messages only count from Kata's own pages in the main window. */
const fromKata = (event) => event.sender === main?.webContents && (event.senderFrame?.url ?? "").startsWith(`${ORIGIN}/`);

const pages = {
  isReady: () => pageReady,
  whenReady(ms) {
    if (pageReady) return Promise.resolve(true);
    return new Promise((done) => {
      const timer = setTimeout(() => {
        readyWaiters = readyWaiters.filter((w) => w !== finish);
        done(false);
      }, ms);
      const finish = () => {
        clearTimeout(timer);
        done(true);
      };
      readyWaiters.push(finish);
    });
  },
  ask(command, ms) {
    const id = randomUUID();
    return new Promise((done) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        done({ ok: false, error: "The Kata window didn't answer in time." });
      }, ms);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        done(reply && typeof reply === "object" ? reply : { ok: false, error: "No answer." });
      });
      main?.webContents.send("kata:command", { id, command });
    });
  },
  notice: (text) => main?.webContents.send("kata:notice", text),
};

function startClaudeControl() {
  settings = loadSettings(app.getPath("userData"));
  applyStartAtLogin();
  const enabled = () => settings.get().claudeControl;
  const log = (line) => console.warn(line);

  // One command at a time, in the order they came, whichever way they came.
  const control = createControl({ window: () => (main ?? (createWindow(), main)), origin: ORIGIN, pages, enabled });
  let queue = Promise.resolve();
  const execute = (command) => {
    const next = queue.then(() => (enabled() ? control.execute(command) : { ok: false, error: OFF }));
    queue = next.catch(() => {});
    return next;
  };

  relay = createRelay({ execute, deviceId: settings.get().deviceId, version: app.getVersion(), enabled, log });
  local = startLocalMcp({ execute, key: () => settings.get().localToken, version: app.getVersion(), enabled, log });

  ipcMain.on("kata:session", (event, info) => {
    if (fromKata(event)) void relay.setSession(info);
  });
  ipcMain.on("kata:ready", (event) => {
    if (!fromKata(event)) return;
    pageReady = true;
    for (const w of readyWaiters.splice(0)) w();
  });
  ipcMain.on("kata:reply", (event, message) => {
    if (!fromKata(event) || !message || typeof message.id !== "string") return;
    const resolveReply = waiting.get(message.id);
    waiting.delete(message.id);
    resolveReply?.(message.reply);
  });
}

// ---- Start -----------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => showWindow());

  app.whenReady().then(() => {
    protocol.handle("kata", handle);
    workspace = installWorkspace({
      session: session.defaultSession,
      dir: join(app.getPath("userData"), "workspace"),
      onStatus: (status) => main?.webContents.send("kata:status", status),
    });
    // The microphone for spoken instructions and copying to the clipboard; nothing else.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === "media" || permission === "clipboard-sanitized-write"));
    Menu.setApplicationMenu(menu());
    startClaudeControl();
    createWindow();
    createTray();
  });

  app.on("before-quit", () => {
    quitting = true;
    void relay?.stop();
  });
  // The window only hides, so this runs only on the way out.
  app.on("window-all-closed", () => app.quit());
}
