// Carries out Claude's commands in the window (the protocol is the kata repository's
// src/shared/desktop.ts). Commands come from the Kata connector over the user's own Realtime
// channel (relay.mjs) or from the MCP server on this PC (localmcp.mjs). They only show: open
// a page, play a plan in the Studio's simulator, control the playback, look at the window.
// None approves, runs or changes anything, and the Studio checks each command again itself.

const PAGES = ["studio", "program", "approvals", "runs", "robots", "cells", "team"];
const ID = /^[A-Za-z0-9-]{1,64}$/;
/** How long a page may take to open and start listening for commands. */
const READY_WITHIN_MS = 15_000;
const ANSWER_WITHIN_MS = 15_000;

export const OFF = "Claude's control of Kata is turned off on this PC. The user can turn it on in the tray menu: Let Claude control Kata.";

function pagePath(page, id) {
  if (page === "studio") return "/studio";
  if ((page === "approvals" || page === "cells") && id && ID.test(id)) return `/app#/${page}/${id}`;
  return `/app#/${page}`;
}

/** The page a window address is showing, as Claude names pages. */
function pageOf(href) {
  try {
    const url = new URL(href);
    if (url.pathname === "/studio" || url.pathname === "/demo") return "studio";
    const page = url.hash.replace(/^#\//, "").split(/[/?]/)[0];
    return PAGES.includes(page) ? page : "program";
  } catch {
    return "unknown";
  }
}

function describe(c) {
  if (c.kind === "open") return `Opening ${c.page[0].toUpperCase()}${c.page.slice(1)}`;
  if (c.kind === "play") return c.instruction ? `Playing “${c.instruction.length > 60 ? `${c.instruction.slice(0, 57)}…` : c.instruction}”` : "Playing a saved program";
  if (c.kind === "playback") return c.action === "step" ? `Showing step ${c.step}` : `${c.action[0].toUpperCase()}${c.action.slice(1)}`;
  return "Looking at the window";
}

/**
 * window(): the main window, created if needed. pages: the page-side link (ready(), ask()).
 * enabled(): whether Claude's control is on.
 */
export function createControl({ window, origin, pages, enabled }) {
  /** Brings the window to the front where the user sees it, even from the tray. */
  function bringForward(win) {
    if (win.isMinimized()) win.restore();
    // Windows only lets a program take the foreground in some cases; being on top for a moment does it.
    win.setAlwaysOnTop(true);
    win.show();
    win.focus();
    win.setAlwaysOnTop(false);
    win.flashFrame(false);
  }

  async function go(win, path) {
    const target = new URL(path, origin);
    const now = new URL(win.webContents.getURL() || `${origin}/`);
    if (now.origin === target.origin && now.pathname === target.pathname && target.hash) {
      // The same page with another hash: the app's router moves, no reload.
      if (now.hash !== target.hash) await win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(target.hash)}`);
      return;
    }
    await win.loadURL(target.toString());
  }

  async function screenshot(win) {
    let image = await win.webContents.capturePage();
    const { width } = image.getSize();
    if (width > 1280) image = image.resize({ width: 1280, quality: "good" });
    return image.toJPEG(65).toString("base64");
  }

  async function execute(c) {
    if (!enabled()) return { ok: false, error: OFF };
    if (!c || typeof c !== "object" || !["open", "play", "playback", "view"].includes(c.kind)) return { ok: false, error: "Unknown command." };

    const win = window();
    const onStudio = () => pageOf(win.webContents.getURL()) === "studio";

    if (c.kind === "view") {
      if (!win.isVisible()) win.showInactive();
      const here = { page: pageOf(win.webContents.getURL()), title: win.webContents.getTitle() };
      let result = here;
      if (onStudio() && pages.isReady()) {
        const answer = await pages.ask(c, ANSWER_WITHIN_MS).catch(() => null);
        if (answer?.ok) result = { ...here, ...answer.result };
      }
      // A moment for the window to paint if it has only just been shown.
      await new Promise((r) => setTimeout(r, 120));
      return { ok: true, result, ...(c.screenshot ? { image: await screenshot(win) } : {}) };
    }

    bringForward(win);
    // The notice goes up once the page is there: one shown before a page loads goes with the old page.

    if (c.kind === "open") {
      if (!PAGES.includes(c.page)) return { ok: false, error: `page must be one of ${PAGES.join(", ")}.` };
      await go(win, pagePath(c.page, typeof c.id === "string" ? c.id : undefined));
      pages.notice(describe(c));
      return { ok: true, result: { page: c.page } };
    }

    if (c.kind === "playback" && !onStudio()) return { ok: false, error: "The Studio isn't open, so nothing is playing: play a plan first." };
    if (!onStudio()) await go(win, "/studio");
    if (!(await pages.whenReady(READY_WITHIN_MS))) {
      return { ok: false, error: "The Studio didn't open in Kata for Windows. Is the user signed in there? They may need to sign in, then try again." };
    }
    const answer = await pages.ask(c, ANSWER_WITHIN_MS);
    if (answer?.ok) pages.notice(describe(c));
    return answer;
  }

  return { execute };
}
