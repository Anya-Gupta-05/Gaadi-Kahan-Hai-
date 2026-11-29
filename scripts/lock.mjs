#!/usr/bin/env node
// Writes and checks requirements.lock — a readable summary of the exact environment.
//
//   node scripts/lock.mjs write   → regenerate requirements.lock from this machine
//   node scripts/lock.mjs check   → compare this machine against requirements.lock
//
// package-lock.json (used by `npm ci`) is the real source of exact versions.
// requirements.lock is the human-readable summary plus a hash of package-lock.json,
// so a stale summary is caught in review and by `npm run lock:check`.
// Plain Node only: no dependencies, so it runs before `npm ci` has finished too.

import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCK_SUMMARY = join(ROOT, "requirements.lock");
const PACKAGE_JSON = join(ROOT, "package.json");
const PACKAGE_LOCK = join(ROOT, "package-lock.json");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

// Hash with LF line endings so Windows checkouts (git autocrlf) give the same hash.
function packageLockHash() {
  const text = readFileSync(PACKAGE_LOCK, "utf8").replace(/\r\n/g, "\n");
  return createHash("sha256").update(text).digest("hex");
}

function npmVersion() {
  return execSync("npm -v", { cwd: ROOT, encoding: "utf8" }).trim();
}

// Installed versions of direct dependencies, from `npm ls --depth=0 --json`.
// npm ls exits non-zero for extraneous/missing packages but still prints JSON,
// so read stdout from the error in that case.
function installedVersions() {
  let out;
  try {
    out = execSync("npm ls --depth=0 --json", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (err) {
    out = err.stdout;
  }
  if (!out) throw new Error("`npm ls --depth=0 --json` printed nothing");
  const deps = JSON.parse(out).dependencies ?? {};
  const versions = {};
  for (const [name, info] of Object.entries(deps)) {
    if (info && typeof info.version === "string" && !info.missing) {
      versions[name] = info.version;
    }
  }
  return versions;
}

function istNow() {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date());
}

function write() {
  const pkg = readJson(PACKAGE_JSON);
  const lock = readJson(PACKAGE_LOCK);
  const installed = installedVersions();

  const section = (title, deps = {}) => {
    const names = Object.keys(deps).sort((a, b) => a.localeCompare(b));
    const lines = names.map((name) => {
      const version = installed[name];
      if (!version) {
        throw new Error(`${name} is in package.json but not installed. Run \`npm ci\` first.`);
      }
      return `${name}==${version}`;
    });
    return [`[${title}]`, ...lines, ""];
  };

  const content = [
    `# requirements.lock — ${pkg.name}`,
    `# Generated: ${istNow()} (Asia/Kolkata)`,
    "# Recreate with: nvm use && npm ci",
    "# Do not edit by hand. Regenerate with: npm run lock:write",
    "",
    "[runtime]",
    `node==${process.version}`,
    `npm==${npmVersion()}`,
    "",
    ...section("dependencies", pkg.dependencies),
    ...section("devDependencies", pkg.devDependencies),
    "[package-lock.json]",
    `lockfileVersion==${lock.lockfileVersion}`,
    `sha256==${packageLockHash()}`,
    "",
  ].join("\n");

  writeFileSync(LOCK_SUMMARY, content);
  console.log(`Wrote ${LOCK_SUMMARY}`);
}

// Parses "[section]" headers and "name==value" lines into { section: { name: value } }.
function parseSummary(text) {
  const sections = {};
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const header = line.match(/^\[(.+)\]$/);
    if (header) {
      current = header[1];
      sections[current] = {};
      continue;
    }
    const sep = line.lastIndexOf("==");
    if (current && sep > 0) {
      sections[current][line.slice(0, sep)] = line.slice(sep + 2);
    }
  }
  return sections;
}

function check() {
  if (!existsSync(LOCK_SUMMARY)) {
    console.error("FAIL  requirements.lock not found — run: npm run lock:write");
    process.exit(1);
  }
  const summary = parseSummary(readFileSync(LOCK_SUMMARY, "utf8"));
  const runtime = summary.runtime ?? {};
  const results = []; // { status: 'PASS' | 'WARN' | 'FAIL', text }
  const add = (status, text) => results.push({ status, text });

  // Node: major must match; minor/patch differences only warn.
  const wantNode = runtime.node ?? "";
  const major = (v) => v.replace(/^v/, "").split(".")[0];
  if (!wantNode) {
    add("FAIL", "node version missing from requirements.lock");
  } else if (major(wantNode) !== major(process.version)) {
    add("FAIL", `node ${process.version} — expected major ${major(wantNode)} (${wantNode}). Run: nvm use`);
  } else if (wantNode !== process.version) {
    add("WARN", `node ${process.version} — lock was made with ${wantNode} (same major, OK)`);
  } else {
    add("PASS", `node ${process.version}`);
  }

  // npm: informational only.
  const npm = npmVersion();
  if (runtime.npm && runtime.npm !== npm) {
    add("WARN", `npm ${npm} — lock was made with ${runtime.npm}`);
  } else {
    add("PASS", `npm ${npm}`);
  }

  // Every listed package installed at exactly that version.
  const installed = installedVersions();
  const listed = { ...summary.dependencies, ...summary.devDependencies };
  for (const name of Object.keys(listed).sort((a, b) => a.localeCompare(b))) {
    const want = listed[name];
    const have = installed[name];
    if (!have) add("FAIL", `${name}==${want} — not installed. Run: npm ci`);
    else if (have !== want) add("FAIL", `${name}==${want} — installed ${have}. Run: npm ci`);
    else add("PASS", `${name}==${have}`);
  }

  // Packages added to package.json but not recorded in the summary.
  const pkg = readJson(PACKAGE_JSON);
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (!(name in listed)) {
      add("FAIL", `${name} is in package.json but not in requirements.lock — run npm run lock:write and commit`);
    }
  }

  // package-lock.json must be the one the summary was generated from.
  const wantHash = summary["package-lock.json"]?.sha256;
  if (wantHash && wantHash === packageLockHash()) {
    add("PASS", "package-lock.json hash matches");
  } else {
    add("FAIL", "package-lock.json changed — run npm run lock:write and commit");
  }

  for (const { status, text } of results) console.log(`${status.padEnd(5)} ${text}`);
  const failed = results.filter((r) => r.status === "FAIL").length;
  const warned = results.filter((r) => r.status === "WARN").length;
  console.log(
    failed
      ? `\nlock:check FAILED — ${failed} problem(s), ${warned} warning(s)`
      : `\nlock:check passed${warned ? ` with ${warned} warning(s)` : ""}`,
  );
  process.exit(failed ? 1 : 0);
}

const mode = process.argv[2];
try {
  if (mode === "write") write();
  else if (mode === "check") check();
  else {
    console.error("Usage: node scripts/lock.mjs <write|check>");
    process.exit(2);
  }
} catch (err) {
  console.error(`FAIL  ${err.message}`);
  process.exit(1);
}
