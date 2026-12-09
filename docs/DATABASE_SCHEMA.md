# Schema
Metadata SQLite v1: companies, roles, projects, settings, events. Workflow SQLite: employees, tasks, workflow_events. Transactions for mutations; WAL + synchronous FULL. Project scope checked in app; separate DBs are not an atomic cross-database transaction. Future migrations, backup/restore, scoped foreign keys and comprehensive audit are required. No keys stored. Snapshot is partial metadata only.

V0.3 additive workflow migration: tasks.feedback TEXT, attempt_history(id PK,task_id,attempt,model,output,feedback,at), project_context(project_id PK,inventory JSON). Existing tasks and attempts preserved. Metadata inventory contains only file names and sizes. History is local and not encrypted.
