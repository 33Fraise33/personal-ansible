import assert from "node:assert/strict"
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"

import { main } from "./opencode-skip-plugin-install.mjs"

test("marks the plugin as installed in the project and global config directories", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "opencode-plugin-"))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = path.join(root, "workspace")

  await main({ HOME: path.join(root, "home") }, workspace)

  for (const directory of [path.join(workspace, ".opencode"), path.join(root, "home", ".config", "opencode")]) {
    assert.deepEqual(await readdir(path.join(directory, "node_modules")), [])
    const lock = JSON.parse(await readFile(path.join(directory, "package-lock.json"), "utf8"))
    assert.ok(lock.packages[""].dependencies["@opencode-ai/plugin"])
  }
})
