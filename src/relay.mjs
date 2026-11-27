// Claude's commands from the Kata connector. While someone is signed in and Claude's control
// is on, this PC listens on that person's private Realtime channel, desktop:<user id>, which
// row-level security opens to that user alone (kata/supabase/migrations/0019_desktop_control.sql).
// Each command is carried out (control.mjs) and its answer written to desktop_replies, where
// the connector reads it. Every 30 seconds the PC checks in to desktops, so the connector can
// say straight away when no PC is listening.
//
// The session comes from the pages (kata/src/app/desktop.ts), which keep it refreshed; this
// only ever uses the latest access token and never refreshes it itself, so it can't sign the
// pages out by spending their refresh token.

import { hostname } from "node:os";
import { createClient } from "@supabase/supabase-js";

const CHECK_IN_EVERY_MS = 30_000;
/** Commands older than this are stale (a PC waking up from sleep, say) and are ignored. */
const FRESH_FOR_MS = 2 * 60_000;

export function createRelay({ execute, deviceId, version, enabled, log = () => {} }) {
  let session = null;
  let client = null;
  let channel = null;
  let timer = null;
  const done = new Set();

  async function checkIn() {
    if (!client || !session) return;
    const { error } = await client
      .from("desktops")
      .upsert({ user_id: session.userId, device_id: deviceId, name: hostname().slice(0, 100), version, seen_at: new Date().toISOString() });
    if (error) log(`relay: check-in failed: ${error.message}`);
  }

  async function onCommand(payload) {
    if (!payload || typeof payload.id !== "string" || done.has(payload.id)) return;
    if (typeof payload.at === "number" && Math.abs(Date.now() - payload.at) > FRESH_FOR_MS) return;
    done.add(payload.id);
    if (done.size > 500) done.delete(done.values().next().value);
    let reply;
    try {
      reply = await execute(payload.command);
    } catch (e) {
      reply = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    const { error } = await client.from("desktop_replies").insert({ id: payload.id, user_id: session.userId, reply });
    // Another of this user's PCs may have answered first: that one stands.
    if (error && error.code !== "23505") log(`relay: couldn't answer: ${error.message}`);
  }

  async function start() {
    if (client || !session || !enabled()) return;
    client = createClient(session.url, session.key, { accessToken: async () => session?.accessToken ?? null });
    // The channel is private: Realtime must have the user's token before it is joined, or it joins as anonymous and is refused.
    await client.realtime.setAuth(session.accessToken);
    if (!client) return; // stopped meanwhile
    channel = client
      .channel(`desktop:${session.userId}`, { config: { private: true } })
      .on("broadcast", { event: "command" }, ({ payload }) => void onCommand(payload))
      .subscribe((status, err) => {
        if (status === "SUBSCRIBED") void checkIn();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") log(`relay: ${status}${err ? `: ${err.message}` : ""}`);
      });
    timer = setInterval(() => void checkIn(), CHECK_IN_EVERY_MS);
  }

  async function stop() {
    clearInterval(timer);
    timer = null;
    const was = client;
    const who = session;
    client = null;
    channel = null;
    if (!was) return;
    // Say this PC has stopped listening, so the connector doesn't wait on it.
    if (who) await was.from("desktops").delete().eq("user_id", who.userId).eq("device_id", deviceId).then(() => {}, () => {});
    await was.removeAllChannels().catch(() => {});
  }

  return {
    /** The pages' latest session, or null when signed out. */
    async setSession(next) {
      const valid = next && typeof next.url === "string" && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(next.url) && typeof next.key === "string" && typeof next.userId === "string" && typeof next.accessToken === "string";
      if (!valid) {
        await stop();
        session = null;
        return;
      }
      if (client && session?.userId === next.userId && session.url === next.url) {
        session = next;
        void client.realtime.setAuth(next.accessToken);
        return;
      }
      await stop(); // as the person before, if someone else signed in
      session = next;
      await start();
    },
    /** Claude's control turned on or off. */
    async update() {
      if (enabled()) await start();
      else await stop();
    },
    stop,
  };
}
