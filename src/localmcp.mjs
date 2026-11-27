// An MCP server on this PC, for Claude Code and Claude Desktop running here: the same live
// control the Kata connector gives (control.mjs), with no round trip through the cloud.
// Planning, simulating and saving stay with the Kata connector; this only shows things.
//
// It listens on 127.0.0.1 only and needs this PC's key (settings.mjs) as a bearer token.
// Requests from web pages (with an Origin) or for another host name are refused, so a
// website can't reach it through the browser or by DNS rebinding.

import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

export const LOCAL_PORT = Number(process.env.KATA_MCP_PORT ?? 47615);
const MAX_BODY = 1_000_000;
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const PAGES = ["studio", "program", "approvals", "runs", "robots", "cells", "team"];

const INSTRUCTIONS =
  "Kata for Windows, on this PC. These tools show the user things in the Kata window, live: play_in_kata plays a plan or a saved program in the Studio's simulator while they watch, control_kata_playback pauses, restarts or jumps to a step, show_in_kata opens a page, and look_at_kata tells you (and shows you) what the window shows. Write and check plans with the Kata connector's tools (planning_guide, describe_cell, simulate_plan). Nothing here reaches a robot or approves anything.";

const onScreen = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOLS = [
  {
    name: "show_in_kata",
    title: "Open a page in Kata for Windows",
    description: `Brings Kata to the front and opens a page for the user to see: ${PAGES.join(", ")}. With id, approvals opens that program's review and cells opens that cell. Only shows: it changes nothing.`,
    inputSchema: { type: "object", properties: { page: { type: "string", enum: PAGES }, id: { type: "string" } }, required: ["page"], additionalProperties: false },
    annotations: onScreen,
    command: (a) => ({ kind: "open", page: a.page, ...(typeof a.id === "string" ? { id: a.id } : {}) }),
  },
  {
    name: "play_in_kata",
    title: "Play a plan in Kata for Windows",
    description:
      "Plays a plan in Kata's Studio, live, so the user watches the arm do it in the simulator, each step lit as it runs, with any problem the simulator finds. Give cell_id (\"demo\", \"bench\" or a workspace cell's id) and steps in Kata's step language, or program_id for a saved program. Simulation only: nothing reaches a robot.",
    inputSchema: {
      type: "object",
      properties: {
        cell_id: { type: "string" },
        steps: { type: "array", items: { type: "object" } },
        max_speed_mm_s: { type: "integer", minimum: 50, maximum: 1000 },
        instruction: { type: "string", maxLength: 2000, description: "What the plan does, in a sentence: the Studio shows it to the user." },
        program_id: { type: "string" },
      },
      additionalProperties: false,
    },
    annotations: onScreen,
    command: (a) =>
      typeof a.program_id === "string"
        ? { kind: "play", program_id: a.program_id, instruction: typeof a.instruction === "string" ? a.instruction : "" }
        : {
            kind: "play",
            cell: { id: typeof a.cell_id === "string" ? a.cell_id : "demo" },
            steps: a.steps,
            ...(typeof a.max_speed_mm_s === "number" ? { max_speed_mm_s: a.max_speed_mm_s } : {}),
            instruction: typeof a.instruction === "string" ? a.instruction : "",
          },
  },
  {
    name: "control_kata_playback",
    title: "Control the simulation in Kata for Windows",
    description: "Plays, pauses or restarts the plan in Kata's Studio, or jumps to a step (action step, with step counting from 1) and holds it there. rate: 0.5, 1, 2 or 4.",
    inputSchema: {
      type: "object",
      properties: { action: { type: "string", enum: ["play", "pause", "restart", "step"] }, step: { type: "integer", minimum: 1 }, rate: { type: "number", enum: [0.5, 1, 2, 4] } },
      required: ["action"],
      additionalProperties: false,
    },
    annotations: onScreen,
    command: (a) => ({ kind: "playback", action: a.action, ...(a.step !== undefined ? { step: a.step } : {}), ...(a.rate !== undefined ? { rate: a.rate } : {}) }),
  },
  {
    name: "look_at_kata",
    title: "Look at Kata for Windows",
    description: "What the Kata window shows right now: the page, and in the Studio the cell, the plan, its problems, whether it is playing and which step. With screenshot (the default) it also sends a picture of the window.",
    inputSchema: { type: "object", properties: { screenshot: { type: "boolean" } }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    command: (a) => ({ kind: "view", screenshot: a.screenshot !== false }),
  },
];

const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });

function sameKey(given, key) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function startLocalMcp({ execute, key, version, enabled, log = () => {} }) {
  async function dispatch(msg) {
    const params = msg.params ?? {};
    switch (msg.method) {
      case "initialize": {
        const asked = typeof params.protocolVersion === "string" && PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
        return rpcResult(msg.id, { protocolVersion: asked, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "kata-desktop", title: "Kata for Windows", version }, instructions: INSTRUCTIONS });
      }
      case "ping":
        return rpcResult(msg.id, {});
      case "tools/list":
        return rpcResult(msg.id, { tools: TOOLS.map(({ command: _c, ...t }) => t) });
      case "tools/call": {
        const tool = TOOLS.find((t) => t.name === params.name);
        if (!tool) return rpcError(msg.id, -32602, `Unknown tool: ${String(params.name)}`);
        const reply = await execute(tool.command(params.arguments ?? {})).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
        if (!reply?.ok) return rpcResult(msg.id, { content: [{ type: "text", text: reply?.error ?? "Kata couldn't do that." }], isError: true });
        const data = reply.result ?? {};
        const content = [{ type: "text", text: JSON.stringify(data, null, 1) }];
        if (reply.image) content.push({ type: "image", data: reply.image, mimeType: "image/jpeg" });
        return rpcResult(msg.id, { content, structuredContent: data });
      }
      default:
        return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
    }
  }

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { ...(body === null ? {} : { "Content-Type": "application/json" }), "Cache-Control": "no-store", ...headers });
    res.end(body === null ? undefined : JSON.stringify(body));
  };

  const server = createServer(async (req, res) => {
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${LOCAL_PORT}` && host !== `localhost:${LOCAL_PORT}`) return send(res, 403, { error: "forbidden_host" });
    if (req.headers.origin) return send(res, 403, { error: "forbidden_origin" });
    if (new URL(req.url ?? "/", "http://x").pathname !== "/mcp") return send(res, 404, { error: "not_found" });
    if (!sameKey(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1], key())) return send(res, 401, { error: "invalid_token", error_description: "Copy this PC's setup from Kata's tray menu: Connect Claude on this PC." });
    if (req.method !== "POST") return send(res, 405, null, { Allow: "POST" });
    if (!enabled()) return send(res, 503, { error: "off", error_description: "Claude's control of Kata is turned off in its tray menu." });

    let text = "";
    for await (const chunk of req) {
      text += chunk;
      if (text.length > MAX_BODY) return send(res, 413, rpcError(null, -32600, "Request too large"));
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return send(res, 400, rpcError(null, -32700, "Parse error"));
    }
    const answers = [];
    for (const msg of Array.isArray(body) ? body : [body]) {
      if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") answers.push(rpcError(msg?.id, -32600, "Invalid request"));
      else if (msg.id !== undefined) answers.push(await dispatch(msg));
    }
    if (!answers.length) return send(res, 202, null);
    send(res, 200, Array.isArray(body) ? answers : answers[0]);
  });

  server.on("error", (e) => log(`local MCP: ${e.code === "EADDRINUSE" ? `port ${LOCAL_PORT} is in use, so Claude on this PC can't connect` : e.message}`));
  server.listen(LOCAL_PORT, "127.0.0.1");
  return { url: `http://127.0.0.1:${LOCAL_PORT}/mcp`, close: () => server.close() };
}
