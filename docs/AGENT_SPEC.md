# Agent specification
Separate immutable identity, role version, skill version, model binding and run session. Proposed fields: agentId, organizationId, roleId, reportingLine, capabilityGrants, memoryScope, evaluationHistory, lifecycleStatus.
Recruitment: request -> competency benchmark -> qualification -> assignment -> evidence-based review -> train/promote/archive. Model changes must trigger capability revalidation. Promotions use measured quality, requirements coverage, security, efficiency and documentation; never rely on self-rating or simulated seniority.
V0.1 stores role templates only. No employee instance, model calls or training.
