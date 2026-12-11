"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomBytes } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const readonlyUpdate = (db) => {
  assert.throws(() => db.prepare("UPDATE projects SET name=name WHERE 0").run(),
    (error) => error?.errcode === 8 || /readonly|read.only/i.test(error?.message ?? ""));
};
async function recovery({ detected, storage, project, hostVersion, profile }) {
  const { createEncryptedBackup, restoreEncryptedBackup } = require(path.join(detected, "dist", "rc1-backup.js"));
  const isolated = fs.mkdtempSync(path.join(path.dirname(profile), "recover-"));
  try {
    const dest = path.join(isolated, "نسخة one.nexusbak");
    const parent = path.join(isolated, "استعادة two");
    fs.mkdirSync(parent, { mode: 0o700 });
    if (process.platform !== "win32") assert.equal(fs.statSync(parent).mode & 0o077, 0);

    const password = randomBytes(24).toString("hex"); // synthetic, never output
    const digest = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
    const args = { root: storage, destination: dest, password, settings: { localModel: "synthetic-only", shouldNotPersist: "fixture" } };
    const exported = await createEncryptedBackup(args);
    assert.equal(exported.source, hostVersion);
    const file = fs.readFileSync(dest);
    assert.equal(exported.bytes, file.byteLength);
    assert.equal(file.subarray(0, 8).toString("ascii"), "NEXUSBK1");
    assert.equal(file.includes(Buffer.from(project.name)), false);
    const before = digest(dest);
    await assert.rejects(() => createEncryptedBackup(args),
      (error) => error?.code === "EEXIST" || /exist|overwrite|replace/i.test(error?.message ?? ""));
    assert.equal(digest(dest), before, "Existing archive was changed");

    assert.throws(() => restoreEncryptedBackup({ source: dest, destinationParent: parent, password: "synthetic-wrong-password" }),
      /authentication|invalid passphrase/i);
    assert.deepEqual(fs.readdirSync(parent), []);
    let publicModeDenied = null;
    if (process.platform !== "win32") {
      const exposed = path.join(isolated, "synthetic-nonprivate");
      fs.mkdirSync(exposed, { mode: 0o700 });
      fs.chmodSync(exposed, 0o755);
      assert.throws(() => restoreEncryptedBackup({ source: dest, destinationParent: exposed, password }),
        /owner.only|0700|private/i);
      assert.deepEqual(fs.readdirSync(exposed), []);
      publicModeDenied = true;
    }
    const restored = restoreEncryptedBackup({ source: dest, destinationParent: parent, password });
    assert.equal(restored.source, hostVersion);
    assert.equal(path.dirname(fs.realpathSync(restored.folder)), fs.realpathSync(parent));
    assert.notEqual(fs.realpathSync(restored.folder), fs.realpathSync(storage));

    const app = new DatabaseSync(path.join(restored.folder, "nexus.sqlite"), { readOnly: true, allowExtension: false });
    const flow = new DatabaseSync(path.join(restored.folder, "workflow.sqlite"), { readOnly: true, allowExtension: false });
    try {
      readonlyUpdate(app);
      assert.deepEqual({ ...app.prepare("SELECT id, name, brief, autonomy, status FROM projects").get() }, { ...project });
      assert.equal(app.prepare("PRAGMA quick_check").get().quick_check, "ok");
      assert.equal(flow.prepare("PRAGMA quick_check").get().quick_check, "ok");
      assert.equal(flow.prepare("SELECT count(*) AS n FROM tasks").get().n, 0);
    } finally {
      flow.close();
      app.close();
    }
    const settings = JSON.parse(fs.readFileSync(path.join(restored.folder, "settings-nonsecret.json"), "utf8"));
    assert.deepEqual(settings, { source: hostVersion, settings: { localModel: "synthetic-only" }, requiresLocalOnlyConfirmation: true });
    return { restored: true, wrongPassphraseDenied: true, existingFileUnchanged: true,
      readonlyWritesDenied: true, publicModeDenied, permissions: process.platform === "win32" ? "windows-acl-not-asserted" : "posix-private-parent-mode" };
  } finally {
    fs.rmSync(isolated, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
module.exports = { recovery, readonlyUpdate };
