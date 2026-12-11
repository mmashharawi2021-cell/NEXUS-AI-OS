"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
function checkpoint(label) {
  if (process.env.NEXUS_NATIVE_CHECKPOINT) {
    fs.appendFileSync(process.env.NEXUS_NATIVE_CHECKPOINT, label + "\n");
  }
}
checkpoint("extension test module entered");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { setTimeout: sleep } = require("node:timers/promises");
const vscode = require("vscode");
const { recovery, readonlyUpdate } = require("./rc3-recovery.cjs");
checkpoint("native test dependencies loaded");
const xdo = (...args) => execFileSync("xdotool", args, { timeout: 5000, encoding: "utf8" });
async function until(predicate, message) {
  const deadline = Date.now() + 10000;
  do {
    if (predicate()) return;
    await sleep(100);
  } while (Date.now() < deadline);
  assert.fail(message);
}
async function run() {
  checkpoint("native run entered");
  const env = process.env;
  assert.equal(vscode.workspace.workspaceFolders?.length ?? 0, 0, "Do not run the native test against a real workspace");
  const extension = vscode.extensions.getExtension(env.NEXUS_NATIVE_EXT_ID);
  assert.ok(extension, "VS Code did not discover NEXUS");
  const detected = fs.realpathSync(extension.extensionPath);
  const expectedRoot = fs.realpathSync(env.NEXUS_NATIVE_MODE === "development"
    ? env.NEXUS_NATIVE_ROOT : env.NEXUS_NATIVE_EXTENSIONS);
  if (env.NEXUS_NATIVE_MODE === "development") assert.equal(detected, expectedRoot);
  else assert.equal(path.dirname(detected), expectedRoot, "Did not activate installed VSIX");
  const main = fs.readFileSync(path.join(detected, "dist", "extension.js"));
  assert.equal(createHash("sha256").update(main).digest("hex"), env.NEXUS_NATIVE_EXPECT_MAIN_SHA, "Extension main does not match trusted build");
  assert.equal(extension.packageJSON.version, env.NEXUS_NATIVE_EXPECT_VERSION);
  assert.equal(vscode.version, env.NEXUS_NATIVE_EXPECT_VSCODE);
  checkpoint("extension validated; activating");
  const api = await extension.activate();
  checkpoint("extension activated");
  assert.equal(extension.isActive, true);
  assert.ok((await vscode.commands.getCommands(true)).includes("nexus.createProject"));
  checkpoint("opening dashboard");
  await vscode.commands.executeCommand("nexus.open");
  checkpoint("dashboard command returned");
  await until(() => api?.readiness()?.dashboardResolved === true, "The NEXUS dashboard provider was not resolved");
  checkpoint("dashboard resolved; opening storage");
  const storage = path.join(env.NEXUS_NATIVE_PROFILE, "User", "globalStorage", env.NEXUS_NATIVE_EXT_ID);
  const app = new DatabaseSync(path.join(storage, "nexus.sqlite"), { readOnly: true });
  const workflow = new DatabaseSync(path.join(storage, "workflow.sqlite"), { readOnly: true });
  let projectId;
  let backupRecovery = null;
  const expectedDraft = { name: "Native smoke fixture", brief: "Synthetic metadata only", autonomy: 1, status: "draft" };
  const readDraft = () => app.prepare("SELECT id, name, brief, autonomy, status FROM projects").all();
  try {
    assert.match(path.basename(path.dirname(path.dirname(env.NEXUS_NATIVE_PROFILE))), / تجربة-/);
    readonlyUpdate(app);
    assert.equal(app.prepare("PRAGMA quick_check").get().quick_check, "ok");
    assert.equal(workflow.prepare("PRAGMA quick_check").get().quick_check, "ok");
    assert.equal(workflow.prepare("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS enabled").get().enabled, 1);
    if (env.NEXUS_NATIVE_PHASE === "create") {
      assert.equal(app.prepare("SELECT count(*) AS n FROM projects").get().n, 0);
      assert.ok(["ui", "store"].includes(env.NEXUS_NATIVE_FIXTURE));
      if (env.NEXUS_NATIVE_FIXTURE === "ui") {
        assert.equal(process.platform, "linux");
        let done = false;
        let failed;
        void Promise.resolve(vscode.commands.executeCommand("nexus.createProject"))
          .then(() => { done = true; }, (err) => { failed = err; done = true; });
        await sleep(1200);
        const windows = xdo("search", "--onlyvisible", "--name", "Visual Studio Code").trim().split(/\s+/);
        xdo("windowfocus", "--sync", windows.at(-1));
        for (const input of ["Native smoke fixture", "Synthetic metadata only", "1"]) {
          xdo("type", "--clearmodifiers", "--delay", "20", input);
          xdo("key", "Return");
          await sleep(650);
        }
        await until(() => done, "Native InputBox / QuickPick did not complete");
        assert.ifError(failed);
      } else {
        assert.ok(["darwin", "win32"].includes(process.platform));
        // Trusted native test-driver calls the packaged Store directly against our fresh profile.
        // This is not a production command/privilege, and does not assert interactive UI input.
        const { Store } = require(path.join(detected, "dist", "core.js"));
        const fixture = new Store(path.join(storage, "nexus.sqlite"));
        try { fixture.createProject(expectedDraft); } finally { fixture.close(); }
      }
    } else {
      assert.equal(env.NEXUS_NATIVE_PHASE, "reopen");
      assert.ok(env.NEXUS_NATIVE_PROJECT_ID, "Missing trusted persisted project ID");
    }
    checkpoint("fixture created or loaded");
    const records = readDraft();
    assert.equal(records.length, 1, "Expected only the synthetic draft");
    const { id, ...rest } = records[0];
    assert.ok(typeof id === "string" && id.length > 0);
    assert.deepEqual(rest, expectedDraft);
    if (env.NEXUS_NATIVE_PHASE === "reopen") assert.equal(id, env.NEXUS_NATIVE_PROJECT_ID);
    projectId = id;
    assert.equal(workflow.prepare("SELECT count(*) AS n FROM tasks").get().n, 0, "Native fixture must not schedule work");
    if (env.NEXUS_NATIVE_PHASE === "reopen") {
      checkpoint("starting encrypted backup and restore");
      backupRecovery = await recovery({ detected, storage, project: records[0],
        hostVersion: extension.packageJSON.version, profile: env.NEXUS_NATIVE_PROFILE });
      checkpoint("backup and restore verified");
      assert.deepEqual({ ...app.prepare("SELECT id, name, brief, autonomy, status FROM projects").get() }, { ...records[0] });
    }
  } finally {
    app.close();
    workflow.close();
  }
  checkpoint("writing completion marker");
  fs.writeFileSync(env.NEXUS_NATIVE_REPORT, JSON.stringify({
    mode: env.NEXUS_NATIVE_MODE, phase: env.NEXUS_NATIVE_PHASE,
    vscode: vscode.version, node: process.versions.node, extension: extension.packageJSON.version,
    pid: process.pid, projectId, workspaceTrusted: vscode.workspace.isTrusted,
    fixture: env.NEXUS_NATIVE_FIXTURE, checks: ["native activation", "dashboard Webview resolved", "SQLite integrity and FTS5", "read-only SQLite connection rejects write", "profile path includes space and Arabic",
      env.NEXUS_NATIVE_PHASE === "create"
        ? (env.NEXUS_NATIVE_FIXTURE === "ui" ? "native UI draft creation" : "trusted Store fixture; no native dialog input")
        : "same project draft restored on fresh host"],
    backupRecovery, generatedCodeExecuted: false,
  }));
  if (process.platform === 'darwin') {
    // macOS can close the last test window while leaving the app running.
    // Quit only this already-validated synthetic own profile after publishing its marker.
    checkpoint("requesting built-in app quit");
    await vscode.commands.executeCommand("workbench.action.quit");
  }
}
module.exports = { run };
