"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const root = path.resolve(__dirname, "..");
const version = "1.105.1";
const vsix = path.resolve(process.argv[2] ?? "nexus-v10-rc3.vsix");
const id = "nexus-local.nexus-ai-os";
// The last test window can close on macOS without terminating the app.
// Request a normal AppKit quit only after this launch's host logged exit 0.
function watchMacHost(child, env) {
  if (process.platform !== "darwin" || !env.NEXUS_NATIVE_REPORT) return;
  const logs = path.join(env.NEXUS_NATIVE_PROFILE, "logs");
  const poll = setInterval(() => {
    if (child.exitCode !== null || child.signalCode || !fs.existsSync(env.NEXUS_NATIVE_REPORT)) return;
    try {
      const { pid, phase, mode } = JSON.parse(fs.readFileSync(env.NEXUS_NATIVE_REPORT, "utf8"));
      if (!Number.isSafeInteger(pid) || phase !== env.NEXUS_NATIVE_PHASE || mode !== env.NEXUS_NATIVE_MODE) return;
      if (!fs.existsSync(logs) || !fs.readdirSync(logs, { recursive: true }).some(name =>
        name.endsWith(".log") && fs.readFileSync(path.join(logs, name), "utf8")
          .includes(`Extension host with pid ${pid} exiting with code 0`))) return;
      clearInterval(poll);
      console.log(`Host ${pid} exited cleanly; requesting AppKit quit for test Electron ${child.pid}`);
      execFileSync("/usr/bin/osascript", ["-l", "JavaScript", "-e",
        `ObjC.import("AppKit"); const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(${child.pid}); if (app && !app.terminated) app.terminate;`],
        { timeout: 5000 });
    } catch (error) {
      console.warn("macOS shutdown observation:", error.message);
    }
  }, 1000);
  child.once("exit", () => clearInterval(poll));
  child.once("error", () => clearInterval(poll));
}
function exec(file, args, env) {
  return new Promise((resolve, reject) => {
    const grouped = process.platform !== "win32";
    const child = spawn(file, args, { cwd: root, env, stdio: "inherit", detached: grouped });
    watchMacHost(child, env);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (grouped && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") console.warn(`Native child timeout cleanup: ${error.code}`);
      }
    }, 180000);
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      code === 0 && !timedOut ? resolve()
        : reject(new Error(`${path.basename(file)} ${timedOut ? "timed out after 180s" : `exited with ${code ?? signal}`}`));
    });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
  });
}
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
async function main() {
  assert.ok(fs.existsSync(vsix), "VSIX file not found");
  const commit = git("rev-parse", "HEAD");
  const tree = git("rev-parse", "HEAD^{tree}");
  assert.equal(git("status", "--porcelain", "--untracked-files=normal"), "", "Checkout contains uncommitted or untracked source");
  if (process.env.GITHUB_SHA) assert.equal(commit, process.env.GITHUB_SHA, "Checkout SHA differs from workflow SHA");
  const versionExpected = require(path.join(root, "package.json")).version;
  assert.equal(versionExpected, "1.0.0-rc.3", "Wrong extension package version for this RC gate");
  const vsixSha256 = sha256(fs.readFileSync(vsix));
  const referenceSHA = process.env.NEXUS_REFERENCE_VSIX_SHA256;
  if (process.env.GITHUB_ACTIONS === "true") {
    assert.match(referenceSHA ?? "", /^[a-f0-9]{64}$/, "Missing Linux-built reference digest");
  }
  console.log(JSON.stringify({ referenceSHA: referenceSHA ?? null, actualVSIX: vsixSha256, platform: process.platform }));
  if (referenceSHA) assert.equal(vsixSha256, referenceSHA, "Byte identity with Linux-built VSIX failed; refusing different payload");
  const mainSHA = sha256(fs.readFileSync(path.join(root, "dist/extension.js")));
  const evidence = { commit, tree, vsixSha256, referenceSHA: referenceSHA ?? null, mainSHA, versionExpected, platform: process.platform, arch: process.arch, run: process.env.GITHUB_RUN_ID ?? null,
    attempt: process.env.GITHUB_RUN_ATTEMPT ?? null, records: [] };
  // Use the official downloader, not runTests(), whose launcher adds
  // --no-sandbox, --disable-gpu-sandbox and --disable-workspace-trust.
  const prefix = process.env.NEXUS_VSCODE_TEST_PREFIX ?? root;
  const { downloadAndUnzipVSCode, resolveCliPathFromVSCodeExecutablePath } =
    require(require.resolve("@vscode/test-electron", { paths: [prefix] }));
  // Darwin's default os.tmpdir() can be long enough to overrun its Unix-domain
  // socket path limit. Use a unique 0700 child of the system's short /tmp path.
  const parent = process.platform === "darwin" ? fs.realpathSync("/tmp") : os.tmpdir();
  const tmp = fs.mkdtempSync(path.join(parent, "n3 تجربة-"));
  let succeeded = false;
  try {
    const executable = await downloadAndUnzipVSCode({ version, cachePath: path.join(tmp, "vscode") });
    const cli = resolveCliPathFromVSCodeExecutablePath(executable);
    // The official Windows .cmd wrapper invokes the bundled Electron in Node mode.
    // Open its JS CLI directly to avoid quoting through cmd; never set this flag on the UI process.
    const winCli = path.join(path.dirname(executable), "resources", "app", "out", "cli.js");
    function invokeCli(storage, args, env) {
      if (process.platform === "win32") {
        return exec(executable, [winCli, ...storage, ...args], { ...env, ELECTRON_RUN_AS_NODE: "1" });
      }
      return exec(cli, [...storage, ...args], env);
    }
    const driver = path.join(tmp, "driver");
    fs.mkdirSync(driver);
    fs.writeFileSync(path.join(driver, "package.json"), JSON.stringify({
      name: "nexus-native-test-driver", publisher: "nexus-test",
      version: "0.0.0", engines: { vscode: "^1.105.0" }, main: "./index.js",
    }));
    fs.writeFileSync(path.join(driver, "index.js"), "exports.activate = () => {};");
    for (const mode of ["development", "installed"]) {
      const modeRoot = path.join(tmp, mode === "development" ? "d" : "i");
      const profile = path.join(modeRoot, "p");
      const extensions = path.join(modeRoot, "x");
      if (process.platform === "darwin") {
        assert.ok(Buffer.byteLength(profile, "utf8") <= 60, "macOS native profile leaves insufficient IPC socket path headroom");
      }
      fs.mkdirSync(path.join(profile, "User"), { recursive: true });
      fs.writeFileSync(path.join(profile, "User", "settings.json"), JSON.stringify({
        "telemetry.telemetryLevel": "off", "workbench.startupEditor": "none",
        "extensions.autoUpdate": false, "update.mode": "none",
      }));
      fs.mkdirSync(extensions);
      const home = path.join(modeRoot, "h");
      fs.mkdirSync(home, { mode: 0o700 });
      // Forward tools/virtual-display settings only, not CI tokens/credentials or the real HOME.
      const childEnv = { HOME: home };
      for (const key of ["PATH", "LANG", "LC_ALL", "DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "TMPDIR",
        "SystemRoot", "SystemDrive", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP"]) {
        if (process.env[key]) childEnv[key] = process.env[key];
      }
      if (process.platform === "win32") {
        childEnv.USERPROFILE = home;
        childEnv.APPDATA = path.join(home, "appdata");
        childEnv.LOCALAPPDATA = path.join(home, "local");
        fs.mkdirSync(childEnv.APPDATA);
        fs.mkdirSync(childEnv.LOCALAPPDATA);
      }
      const storage = ["--user-data-dir", profile, "--extensions-dir", extensions];
      if (mode === "installed") {
        await invokeCli(storage, ["--install-extension", vsix], childEnv);
        await invokeCli(storage, ["--list-extensions", "--show-versions"], childEnv);
      }
      let state;
      for (const phase of ["create", "reopen"]) {
        const report = path.join(modeRoot, phase + ".json");
        console.log(`Native stage: ${mode}/${phase}; profile path UTF-8 bytes: ${Buffer.byteLength(profile)}`);
        await exec(executable, [
          ...storage, "--new-window", "--skip-welcome", "--skip-release-notes",
          `--extensionDevelopmentPath=${mode === "installed" ? driver : root}`,
          `--extensionTestsPath=${path.join(root, "tests/native/rc3-extension-host.cjs")}`,
        ], { ...childEnv,
          NEXUS_NATIVE_MODE: mode, NEXUS_NATIVE_PHASE: phase, NEXUS_NATIVE_ROOT: root,
          NEXUS_NATIVE_EXTENSIONS: extensions, NEXUS_NATIVE_PROFILE: profile, NEXUS_NATIVE_REPORT: report,
          NEXUS_NATIVE_EXT_ID: id, NEXUS_NATIVE_EXPECT_VERSION: versionExpected,
          NEXUS_NATIVE_EXPECT_MAIN_SHA: mainSHA, NEXUS_NATIVE_EXPECT_VSCODE: version,
          NEXUS_NATIVE_PROJECT_ID: state?.projectId ?? "",
          NEXUS_NATIVE_FIXTURE: process.platform === "linux" ? "ui" : "store",
        });
        assert.ok(fs.existsSync(report), `No native completion marker for ${mode}/${phase}`);
        const entry = JSON.parse(fs.readFileSync(report, "utf8"));
        assert.equal(entry.mode, mode);
        assert.equal(entry.phase, phase);
        assert.equal(entry.generatedCodeExecuted, false);
        if (state) {
          assert.equal(entry.projectId, state.projectId);
          assert.notEqual(entry.pid, state.pid, "Expected a fresh extension host");
          assert.equal(entry.backupRecovery?.restored, true);
          assert.equal(entry.backupRecovery?.wrongPassphraseDenied, true);
          assert.equal(entry.backupRecovery?.existingFileUnchanged, true);
          assert.equal(entry.backupRecovery?.readonlyWritesDenied, true);
          assert.equal(entry.backupRecovery?.publicModeDenied, process.platform === "win32" ? null : true);
          assert.equal(entry.backupRecovery?.permissions, process.platform === "win32"
            ? "windows-acl-not-asserted" : "posix-private-parent-mode");
        }
        state = entry;
        evidence.records.push(entry);
        console.log(JSON.stringify(entry));
      }
    }
    assert.equal(evidence.records.length, 4);
    const output = JSON.stringify(evidence, null, 2);
    console.log(output);
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "\n## NEXUS V1.0 RC3 native evidence\n\n```json\n" + output + "\n```\n");
    }
    if (process.argv[3]) fs.writeFileSync(path.resolve(process.argv[3]), output + "\n", { flag: "wx" });
    succeeded = true;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }); }
    catch (error) {
      if (succeeded) throw error;
      // On a failed launch, do not replace the actual timeout/launch failure.
      console.warn(`Temporary native profile cleanup also failed: ${error.code}`);
    }
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
