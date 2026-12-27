// OpenCode 1.18.4 installs @opencode-ai/plugin into every config directory, which
// can exhaust the runner's memory. Our plugin only imports a type from it, so mark
// the package as installed to make OpenCode skip the install.
import { mkdir, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

const lock = { packages: { "": { dependencies: { "@opencode-ai/plugin": "*" } } } }

export async function main(env = process.env, workspace = process.cwd()) {
  const configHome = env.XDG_CONFIG_HOME || path.join(env.HOME || os.homedir(), ".config")

  for (const directory of [path.join(workspace, ".opencode"), path.join(configHome, "opencode")]) {
    await mkdir(path.join(directory, "node_modules"), { recursive: true })
    await writeFile(path.join(directory, "package-lock.json"), `${JSON.stringify(lock)}\n`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
