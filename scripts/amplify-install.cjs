const fs = require("node:fs/promises")
const { syncBuiltinESMExports } = require("node:module")

// pnpm reads package manifests in parallel when linking a flat node_modules.
// Keep that burst within Amplify's build container file descriptor limit.
const readFile = fs.readFile
const waiting = []
let available = 64

fs.readFile = async (...args) => {
  if (available > 0) available--
  else await new Promise((resolve) => waiting.push(resolve))
  try {
    return await readFile(...args)
  } finally {
    const next = waiting.shift()
    if (next) next()
    else available++
  }
}

syncBuiltinESMExports()
