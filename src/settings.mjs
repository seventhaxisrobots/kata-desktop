// The desktop app's own settings, kept in its data folder: whether Claude may drive the
// window, whether Kata starts with Windows, this PC's id, and the key for the MCP server
// on this PC (localmcp.mjs).

import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function loadSettings(dir) {
  const file = join(dir, "settings.json");
  let saved = {};
  try {
    saved = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // First run, or unreadable: start from the defaults.
  }
  const settings = {
    claudeControl: true,
    startAtLogin: true,
    deviceId: randomUUID(),
    localToken: randomBytes(32).toString("base64url"),
    ...saved,
  };
  const save = () => {
    try {
      writeFileSync(file, JSON.stringify(settings, null, 2));
    } catch {
      // Not being able to save a setting isn't worth failing over; it lasts until Kata closes.
    }
  };
  save();
  return {
    get: () => ({ ...settings }),
    set(changes) {
      Object.assign(settings, changes);
      save();
    },
  };
}
