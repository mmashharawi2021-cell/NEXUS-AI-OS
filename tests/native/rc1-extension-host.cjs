"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { setTimeout: sleep } = require("node:timers/promises");
const vscode = require("vscode");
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
  const api = await extension.activate();
  assert.equal(extension.isActive, true);
  assert.ok((await vscode.commands.getCommands(true)).includes("nexus.createProject"));
  await vscode.commands.executeCommand("nexus.open");
  await until(() => api?.readiness()?.dashboardResolved === true, "The NEXUS dashboard provider was not resolved");
  const storage = path.join(env.NEXUS_NATIVE_PROFILE, "User", "globalStorage", env.NEXUS_NATIVE_EXT_ID);
  const app = new DatabaseSync(path.join(storage, "nexus.sqlite"), { readOnly: true });
  const workflow = new DatabaseSync(path.join(storage, "workflow.sqlite"), { readOnly: true });
  let projectId;
  const expectedDraft = { name: "Native smoke fixture", brief: "Synthetic metadata only", autonomy: 1, status: "draft" };
  const readDraft = () => app.prepare("SELECT id, name, brief, autonomy, status FROM projects").all();
  try {
    assert.equal(app.prepare("PRAGMA quick_check").get().quick_check, "ok");
    assert.equal(workflow.prepare("PRAGMA quick_check").get().quick_check, "ok");
    assert.equal(workflow.prepare("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS enabled").get().enabled, 1);
    if (env.NEXUS_NATIVE_PHASE === "create") {
      assert.equal(app.prepare("SELECT count(*) AS n FROM projects").get().n, 0);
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
      assert.equal(env.NEXUS_NATIVE_PHASE, "reopen");
      assert.ok(env.NEXUS_NATIVE_PROJECT_ID, "Missing trusted persisted project ID");
    }
    const records = readDraft();
    assert.equal(records.length, 1, "Expected only the synthetic draft");
    const { id, ...rest } = records[0];
    assert.ok(typeof id === "string" && id.length > 0);
    assert.deepEqual(rest, expectedDraft);
    if (env.NEXUS_NATIVE_PHASE === "reopen") assert.equal(id, env.NEXUS_NATIVE_PROJECT_ID);
    projectId = id;
  } finally {
    app.close();
    workflow.close();
  }
  fs.writeFileSync(env.NEXUS_NATIVE_REPORT, JSON.stringify({
    mode: env.NEXUS_NATIVE_MODE, phase: env.NEXUS_NATIVE_PHASE,
    vscode: vscode.version, node: process.versions.node, extension: extension.packageJSON.version,
    pid: process.pid, projectId, workspaceTrusted: vscode.workspace.isTrusted,
    checks: ["native activation", "dashboard Webview resolved", "SQLite integrity and FTS5",
      env.NEXUS_NATIVE_PHASE === "create" ? "native UI draft creation" : "same project draft restored on fresh host"],
    generatedCodeExecuted: false,
  }));
}
module.exports = { run };
