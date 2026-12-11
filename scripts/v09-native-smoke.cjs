"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const version = "1.105.1";
const vsix = path.resolve(process.argv[2] ?? "nexus-v09.vsix");
const id = "nexus-local.nexus-ai-os";
function exec(file, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd: root, env, stdio: "inherit" });
    const timer = setTimeout(() => child.kill("SIGKILL"), 180000);
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(new Error(`${file} exited with ${code ?? signal}`));
    });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
  });
}
async function main() {
  assert.ok(fs.existsSync(vsix), "VSIX file not found");
  // Use the official downloader, not runTests(), whose launcher adds
  // --no-sandbox, --disable-gpu-sandbox and --disable-workspace-trust.
  const prefix = process.env.NEXUS_VSCODE_TEST_PREFIX ?? root;
  const { downloadAndUnzipVSCode, resolveCliPathFromVSCodeExecutablePath } =
    require(require.resolve("@vscode/test-electron", { paths: [prefix] }));
  const executable = await downloadAndUnzipVSCode({ version, cachePath: path.join(root, ".vscode-test") });
  const cli = resolveCliPathFromVSCodeExecutablePath(executable);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-v09-native-"));
  try {
    const driver = path.join(tmp, "driver");
    fs.mkdirSync(driver);
    fs.writeFileSync(path.join(driver, "package.json"), JSON.stringify({
      name: "nexus-native-test-driver", publisher: "nexus-test",
      version: "0.0.0", engines: { vscode: "^1.105.0" }, main: "./index.js",
    }));
    fs.writeFileSync(path.join(driver, "index.js"), "exports.activate = () => {};");
    for (const mode of ["development", "installed"]) {
      const profile = path.join(tmp, mode, "profile");
      const extensions = path.join(tmp, mode, "extensions");
      fs.mkdirSync(path.join(profile, "User"), { recursive: true });
      fs.writeFileSync(path.join(profile, "User", "settings.json"), JSON.stringify({
        "telemetry.telemetryLevel": "off", "workbench.startupEditor": "none",
        "extensions.autoUpdate": false, "update.mode": "none",
      }));
      fs.mkdirSync(extensions);
      const storage = ["--user-data-dir", profile, "--extensions-dir", extensions];
      if (mode === "installed") {
        await exec(cli, [...storage, "--install-extension", vsix]);
        await exec(cli, [...storage, "--list-extensions", "--show-versions"]);
      }
      const report = path.join(tmp, mode, "pass.json");
      await exec(executable, [
        ...storage, "--new-window", "--skip-welcome", "--skip-release-notes",
        `--extensionDevelopmentPath=${mode === "installed" ? driver : root}`,
        `--extensionTestsPath=${path.join(root, "tests/native/extension-host.cjs")}`,
      ], { ...process.env,
        NEXUS_NATIVE_MODE: mode, NEXUS_NATIVE_ROOT: root, NEXUS_NATIVE_EXTENSIONS: extensions,
        NEXUS_NATIVE_PROFILE: profile, NEXUS_NATIVE_REPORT: report,
        NEXUS_NATIVE_EXT_ID: id,
      });
      assert.ok(fs.existsSync(report), `No native completion marker for ${mode}`);
      console.log(fs.readFileSync(report, "utf8"));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
