#!/usr/bin/env node
//MISE description="Link your BMad personal customizations (~/.ai/bmad/*.user.toml) into the current project"
//MISE dir="{{cwd}}"
//
// BMad reads skill overrides only from <project>/_bmad/custom/, so the
// dotfiles-managed files in ~/.ai/bmad/ are symlinked in per project.
// Run after `bmad setup`:
//   mise run bmad-link
//
// BMad's setup gitignores *.user.toml, so the links stay out of the repo.

const {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} = require("fs")
const os = require("os")
const path = require("path")

const SOURCE_DIR = path.join(os.homedir(), ".ai", "bmad")
// Header on fallback copies, so a rerun can tell its own copy from a hand-written file.
const COPY_MARKER = "# bmad-link copy of "

function findProjectRoot(start) {
  let dir = path.resolve(start)
  while (true) {
    if (existsSync(path.join(dir, "_bmad"))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

function lstatOrNull(p) {
  try {
    return lstatSync(p)
  } catch {
    return null
  }
}

function link(source, target) {
  try {
    symlinkSync(source, target)
    console.log(`linked   ${target} -> ${source}`)
  } catch (err) {
    if (err.code !== "EPERM" || os.platform() !== "win32") throw err
    const header = `${COPY_MARKER}${source}; rerun mise run bmad-link to refresh\n`
    writeFileSync(target, header + readFileSync(source, "utf-8"))
    console.warn(`copied   ${target} (symlinks not permitted; rerun after chezmoi apply to refresh)`)
  }
}

const root = findProjectRoot(process.cwd())
if (!root) {
  console.error("No _bmad/ folder found here or in any parent. Run `bmad setup` in this project first.")
  process.exit(1)
}

const sources = existsSync(SOURCE_DIR)
  ? readdirSync(SOURCE_DIR).filter((name) => name.endsWith(".user.toml"))
  : []
if (sources.length === 0) {
  console.error(`No *.user.toml files in ${SOURCE_DIR}. Run \`chezmoi apply\` to deploy them.`)
  process.exit(1)
}

const customDir = path.join(root, "_bmad", "custom")
mkdirSync(customDir, { recursive: true })

let failed = false
for (const name of sources) {
  const source = path.join(SOURCE_DIR, name)
  const target = path.join(customDir, name)
  const stat = lstatOrNull(target)

  if (!stat) {
    link(source, target)
  } else if (stat.isSymbolicLink()) {
    if (readlinkSync(target) === source) {
      console.log(`already linked ${target}`)
    } else {
      unlinkSync(target)
      link(source, target)
    }
  } else if (readFileSync(target, "utf-8").startsWith(COPY_MARKER)) {
    unlinkSync(target)
    link(source, target)
  } else {
    failed = true
    console.error(`skipped  ${target}: a real file is already there.`)
    console.error(`         Merge it into ${source} (compare with: diff "${target}" "${source}"),`)
    console.error("         then delete it and rerun `mise run bmad-link`.")
  }
}

process.exit(failed ? 1 : 0)
