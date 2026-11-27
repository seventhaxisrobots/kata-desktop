# Kata for Windows

The desktop app for [Kata](../kata): the Studio and the app (Program, Approvals, Robots, Cells, Runs, Team) as a Windows program, built with Electron.

## How it works

- `npm run web` builds the kata repository (at `../kata`, or `KATA_DIR`) and copies its `dist/` into `web/`.
- The app serves `web/` from the PC under its own address, `kata://local`, so pages open without the internet. The site's routes map to files as on Vercel (`/app`, `/studio`, `/demo`, `/admin`).
- Requests to `/api/...` go on to Kata's server (`KATA_API_ORIGIN`, default `https://kata-seventh-axis.vercel.app`). Offline, they answer `503 offline` with a sentence the pages show.
- Supabase (sign-in, data, live robot channels) is reached directly, as from the website.
- Each page's top bar is the window's title bar: drag it to move the window; Windows draws minimise, maximise and close over its right end. The desktop adds that styling itself, so the kata repository needs no changes.
- **The workspace on this PC** (`src/workspace.mjs`): every workspace query that succeeds online (Supabase `GET`/`HEAD` under `/rest/v1`) is kept on the PC, per person, in the app's data folder. Offline, the same query is answered from that copy, so cells, programs, runs, robots and the team open, and approvals can be reviewed, without a connection. While online, every recent query is re-run every 5 minutes and on reconnecting, so the copy stays current. A token refresh that fails offline gets the last good session back for a minute at a time, so a dropped connection doesn't sign anyone out. Changes need the internet: offline they're refused with a plain message, not queued. Signing out deletes that person's copy. A notice shows while the pages are reading the PC's copy.
- One window at a time; its size and place are kept between runs. Ctrl+1 Studio, Ctrl+2 Program, Ctrl+3 Approvals.
- **Claude, live:** Claude can drive the window while the user watches. It can open a page, play a plan or a saved program in the Studio's simulator, pause, restart or hold a step, and look at the window, screenshot included. It only shows things: no command approves, runs or changes anything, and the Studio checks each command again. A "Claude" notice says what it's doing. Commands reach the app two ways, and both run through `src/control.mjs` one at a time:
  - **From the Kata connector** (claude.ai, Claude Desktop, mobile, anywhere): while someone is signed in, `src/relay.mjs` listens on that person's private Realtime channel and checks in every 30 seconds so the connector knows a PC is there (see kata's `supabase/migrations/0019_desktop_control.sql`).
  - **From Claude on this PC**: `src/localmcp.mjs` is an MCP server at `http://127.0.0.1:47615/mcp` (`KATA_MCP_PORT` changes the port) that needs this PC's key. The tray's *Connect Claude on this PC…* copies the `claude mcp add` command, or the Claude Desktop settings. It refuses requests that come from web pages or name another host.
- **The tray:** closing the window leaves Kata in the tray, still listening; *Quit Kata* there ends it. Kata starts with Windows, hidden in the tray (installed app only; the tray can turn this off). *Let Claude control Kata* in the tray turns all of Claude's control off or on. Settings are kept in `settings.json` in the app's data folder.

## Security

- Pages run sandboxed, with context isolation and no Node. The preload exposes `window.kataDesktop`: `platform`, `session()` (the page passes its signed-in session up for the relay) and `handle()` (the Studio registers for Claude's commands). The main process accepts these messages only from `kata://local` pages in its own window.
- Pages get the web app's own content security policy.
- Only `kata://local` loads in the window; other links open in the browser.
- Permissions: the microphone (spoken instructions) and writing to the clipboard. Nothing else.

## Run and build

```bash
npm install
npm run dev        # build the web app, then start the desktop app
npm start          # start it with the web app already built
npm run dist       # Windows installer in release/ (Kata-Setup-<version>.exe)
```

The installer isn't code-signed yet, so Windows SmartScreen warns on first run. Signing needs a code-signing certificate.

## Phases

1. **Desktop app:** the Studio and the app in a native window, pages from the PC, the cloud for data and the API.
2. **Workspace on the PC (this):** the workspace kept on the PC and refreshed while online, so saved work opens and approvals can be reviewed without a connection. Not yet: changes made offline (they need the internet), and approving offline, which needs an approval key on the PC that the bridge trusts. That belongs with phase 3.
3. **Bridge built in:** the bridge from the kata repository running inside the app, so the desktop talks to the robot over the factory network with no separate bridge PC.
