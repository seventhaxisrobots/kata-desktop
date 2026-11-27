# Kata for Windows

The desktop app for [Kata](../kata): the Studio and the app (Program, Approvals, Robots, Cells, Runs, Team) as a Windows program, built with Electron.

## How it works

- `npm run web` builds the kata repository (at `../kata`, or `KATA_DIR`) and copies its `dist/` into `web/`.
- The app serves `web/` from the PC under its own address, `kata://local`, so pages open without the internet. The site's routes map to files as on Vercel (`/app`, `/studio`, `/demo`, `/admin`).
- Requests to `/api/...` go on to Kata's server (`KATA_API_ORIGIN`, default `https://kata-seventh-axis.vercel.app`). Offline, they answer `503 offline` with a sentence the pages show.
- Supabase (sign-in, data, live robot channels) is reached directly, as from the website.
- Each page's top bar is the window's title bar: drag it to move the window; Windows draws minimise, maximise and close over its right end. The desktop adds that styling itself, so the kata repository needs no changes.
- One window at a time; its size and place are kept between runs. Ctrl+1 Studio, Ctrl+2 Program, Ctrl+3 Approvals.

## Security

- Pages run sandboxed, with context isolation and no Node. The preload exposes only `window.kataDesktop.platform`.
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

1. **Desktop app (this):** the Studio and the app in a native window, pages from the PC, the cloud for data and the API.
2. **Workspace on the PC:** a local database of cells, programs and runs, synced with Supabase when online, so saved work opens and approvals can be reviewed without a connection.
3. **Bridge built in:** the bridge from the kata repository running inside the app, so the desktop talks to the robot over the factory network with no separate bridge PC.
