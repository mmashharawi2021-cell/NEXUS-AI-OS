# Communication protocol
Use typed envelopes with sender, recipient, project, task, correlationId, messageType, payload and evidence references. Types: REQUEST, PROPOSAL, DELEGATION, REVIEW, OBJECTION, EVIDENCE, DECISION, ESCALATION. Reject cross-project messages lacking explicit permission.
Meetings: independent proposals, evidence comparison, objections, bounded rounds (default three), recorded decision or escalation. Decision Court evaluates reproducible evidence rather than majority alone. Meeting outputs are untrusted proposals until validated. No meeting runtime in V0.1.
