// Kata for Windows. The Studio and the app, built from the kata repository (web/), are
// served from this PC under kata://local, so they open without the internet; calls to
// /api go on to Kata's server. The top bar of each page is the window's title bar, with
// Windows' own buttons drawn over its right end.

import { BrowserWindow, Menu, app, dialog, net, protocol, session, shell } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { installWorkspace } from "./workspace.mjs";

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
  main.once("ready-to-show", () => main.show());
  main.on("close", () => saveBounds(main));
  main.on("closed", () => (main = null));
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
        { role: "quit" },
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

// ---- Start -----------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!main) return;
    if (main.isMinimized()) main.restore();
    main.focus();
  });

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
    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
