// The workspace on this PC. Kata's pages read Supabase directly; this sits between them and
// the network:
//
// - Every workspace query that succeeds online (GET or HEAD under /rest/v1) is kept on the
//   PC, per person. Offline, the same query is answered from that copy, so cells, programs,
//   runs, robots and the team open, and approvals can be reviewed, without a connection.
// - While online, every query the app has made is refreshed in the background every few
//   minutes and on reconnecting, so the copy is current for screens not opened lately.
// - A token refresh that fails offline gets the last good session back with a short expiry,
//   so nobody is signed out by a dropped connection; online, a real refresh follows.
// - Changes (anything but a read) need the internet; offline they get a clear answer and
//   nothing is saved or queued. Signing out deletes that person's copy from the PC.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { net } from "electron";

const SUPABASE_HOST = /^[a-z0-9]+\.supabase\.co$/;
const REFRESH_EVERY = 5 * 60_000;
/** Queries not used for this long stop being refreshed (they stay readable until signed out). */
const KEEP_FRESH_FOR = 14 * 24 * 3600_000;
const MAX_REFRESH = 300;
/** Between the parts of a saved query's key; none of them (method, path, headers) can hold a newline. */
const KEY_SEP = "\n";

const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 40);

/** The signed-in person behind a request, from its access token; "anon" without one. */
function personOf(headers) {
  const token = headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return "anon";
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof claims.sub === "string" ? sha(claims.sub) : "anon";
  } catch {
    return "anon";
  }
}

export function installWorkspace({ session, dir, onStatus }) {
  mkdirSync(dir, { recursive: true });
  let online = true;
  let lastSync = null;
  /** The latest headers a signed-in page sent, kept in memory only, for background refreshes. */
  let auth = null;
  /** The last good token response, so a refresh that fails offline doesn't sign anyone out. */
  let lastToken = null;

  const setOnline = (value) => {
    if (value === online) return;
    online = value;
    onStatus({ online, lastSync });
    if (online) void refreshAll();
  };

  const personDir = (person) => join(dir, person);
  const entryPath = (person, key) => join(personDir(person), `${sha(key)}.json`);

  async function save(person, key, res) {
    const body = Buffer.from(await res.arrayBuffer()).toString("base64");
    const headers = {};
    for (const name of ["content-type", "content-range", "preference-applied"]) {
      const v = res.headers.get(name);
      if (v) headers[name] = v;
    }
    mkdirSync(personDir(person), { recursive: true });
    await writeFile(entryPath(person, key), JSON.stringify({ key, status: res.status, headers, body, savedAt: Date.now(), usedAt: Date.now() }));
    lastSync = Date.now();
  }

  async function load(person, key) {
    try {
      return JSON.parse(await readFile(entryPath(person, key), "utf8"));
    } catch {
      return null;
    }
  }

  const offlineAnswer = (message) =>
    Response.json({ code: "offline", message, error: "offline", error_description: message }, { status: 503, headers: { "x-kata-offline": "1" } });

  /** Answers one https request from a page. Only Supabase is touched; everything else passes. */
  async function handle(request) {
    const url = new URL(request.url);
    const pass = () => net.fetch(request, { bypassCustomProtocolHandlers: true });
    if (!SUPABASE_HOST.test(url.hostname)) return pass();

    const read = request.method === "GET" || request.method === "HEAD";
    const person = personOf(request.headers);
    if (person !== "anon") auth = { headers: new Headers(request.headers), person, host: url.host };

    // Workspace reads: from the network when we can, from the PC when we can't.
    if (read && url.pathname.startsWith("/rest/v1/")) {
      // Newline-separated: none of the parts can contain one.
      const key = [request.method, `${url.pathname}${url.search}`, request.headers.get("prefer") ?? "", request.headers.get("accept-profile") ?? ""].join(KEY_SEP);
      try {
        const res = await pass();
        setOnline(true);
        if (res.ok) void save(person, key, res.clone()).catch(() => {});
        return res;
      } catch {
        setOnline(false);
        const kept = await load(person, key);
        if (!kept) return offlineAnswer("You're offline, and this hasn't been opened on this PC before.");
        void writeFile(entryPath(person, key), JSON.stringify({ ...kept, usedAt: Date.now() })).catch(() => {});
        return new Response(request.method === "HEAD" ? null : Buffer.from(kept.body, "base64"), {
          status: kept.status,
          headers: { ...kept.headers, "x-kata-offline": "1" },
        });
      }
    }

    // Token refresh: keep the session through a dropped connection.
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const sent = await request.clone().text();
      try {
        const res = await net.fetch(url.toString(), { method: "POST", headers: request.headers, body: sent, bypassCustomProtocolHandlers: true });
        setOnline(true);
        if (res.ok) lastToken = await res.clone().json().catch(() => lastToken);
        return res;
      } catch {
        setOnline(false);
        let asked = null;
        try {
          asked = JSON.parse(sent).refresh_token;
        } catch {
          // Not JSON: nothing to match against.
        }
        if (lastToken && asked && asked === lastToken.refresh_token) {
          // The same session, valid for a minute: online again, a real refresh replaces it.
          const now = Math.floor(Date.now() / 1000);
          return Response.json({ ...lastToken, expires_in: 60, expires_at: now + 60 });
        }
        return offlineAnswer("You're offline. Sign in again once you're connected.");
      }
    }

    // Signing out: this person's copy leaves the PC with them.
    if (url.pathname === "/auth/v1/logout") {
      rmSync(personDir(person), { recursive: true, force: true });
      if (auth?.person === person) auth = null;
      lastToken = null;
    }

    // Everything else (writes, sign-in, functions): the network, or a plain answer offline.
    try {
      const res = await pass();
      setOnline(true);
      return res;
    } catch {
      setOnline(false);
      return offlineAnswer(read ? "You're offline." : "You're offline, so this wasn't saved. Changes need the internet.");
    }
  }

  /** Re-runs every recent query the signed-in person has made, keeping the PC's copy current. */
  async function refreshAll() {
    if (!auth || !online) return;
    const { headers, person, host } = auth;
    const folder = personDir(person);
    if (!existsSync(folder)) return;
    const entries = [];
    for (const name of readdirSync(folder)) {
      const e = await readFile(join(folder, name), "utf8").then(JSON.parse).catch(() => null);
      if (e && Date.now() - (e.usedAt ?? e.savedAt) < KEEP_FRESH_FOR) entries.push(e);
    }
    entries.sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0));
    for (const e of entries.slice(0, MAX_REFRESH)) {
      const [method, path, prefer, profile] = e.key.split(KEY_SEP);
      const h = new Headers(headers);
      h.delete("content-type");
      if (prefer) h.set("prefer", prefer);
      else h.delete("prefer");
      if (profile) h.set("accept-profile", profile);
      try {
        const res = await net.fetch(`https://${host}${path}`, { method, headers: h, bypassCustomProtocolHandlers: true });
        if (res.status === 401) break; // token expired: the page refreshes it, the next round uses it
        if (res.ok) await save(person, e.key, res);
      } catch {
        setOnline(false);
        return;
      }
    }
    lastSync = Date.now();
    onStatus({ online, lastSync });
  }

  session.protocol.handle("https", handle);
  setInterval(() => void refreshAll(), REFRESH_EVERY);
  return { status: () => ({ online, lastSync }) };
}
