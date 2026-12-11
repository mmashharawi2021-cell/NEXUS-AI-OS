# NEXUS trial guide

Install the verified VSIX in an isolated VS Code profile. Confirm its SHA-256 before installing. Keep Ollama bound to `127.0.0.1:11434`, disable cloud use on the server and restart it before confirming this in NEXUS. Diagnostics checks local reachability, not the server's actual cloud policy. Pick only installed local models. Use synthetic projects, inspect each result and explicitly approve or reject it. Generated outputs are never executed by NEXUS. Keep backup passphrases private and stage recovery in a separate private folder; the recovered databases are plaintext until you protect the disk. The candidate is not an approved production release.

## تحديث RC3

In RC3 choose a private owner-controlled restore parent (0700 on Linux/macOS). Verify the Windows ACL yourself before using real data. The diagnostics counts possible staging folders without modifying them or asserting they are stale.
