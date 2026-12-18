# Essaynauts decision records

This catalog tracks product, architecture, and engineering decisions. Each record explains the problem, the choice, its costs, and how to check the outcome. See the [architecture overview](../architecture.md) for the editor design.

| Record | Status | Question |
| --- | --- | --- |
| [0001. Local saves](0001-local-saves.md) | Accepted | When can the editor confirm a save? |
| [0002. Conflict recovery](0002-conflict-recovery.md) | Accepted | What happens when two devices edit the same block? |
| [0003. Optional services](0003-optional-services.md) | Proposed | What can leave the editor when a reader asks for suggestions? |
| [0004. Published revisions](0004-published-revisions.md) | Accepted | How can a writer keep editing privately after sharing an essay? |
| [0005. Library imports](0005-library-imports.md) | Accepted | Which values survive a repeat import? |
| [0006. Authorship](0006-authorship.md) | Accepted | Where does writing assistance end? |
| [0007. Public repository](0007-public-repository.md) | Accepted | How can reviewers follow the project without access to private notes? |
| [0008. Test plans](0008-test-plans.md) | Accepted | What does a passing repository check prove? |
| [0009. npm](0009-npm.md) | Accepted | Which package manager will the application use locally and in CI? |
| [0010. Jest](0010-jest.md) | Accepted | Which application tests belong in Jest and which need a browser? |
| [0011. Optional Docker](0011-optional-docker.md) | Accepted | Can developers run the application locally without Docker? |

Accepted means the choice is settled for its stated scope. The first six records cover planned application behavior. Records 0007 and 0008 describe repository practices you can [verify locally](../development.md#run-the-repository-checks). Records 0009–0011 apply when application development begins.

## Adding a record

Use the next four-digit number and a short kebab-case filename. Add a row here and link the record from the relevant guide. Include the status, context, decision, consequences, and verification. Capture the alternatives considered, the constraint that mattered most, and what would make the decision worth revisiting.

Record the decision date when known. For earlier decisions with uncertain dates, use Git history to identify when the record was added. Link applicable test cases and, when available, implementation commits and observed results. Keep planned checks distinct from measurements.

Start with **Proposed**. Mark a decision **Accepted** when the maintainer approves it. If the decision changes, keep the original record, mark it **Superseded**, and link its replacement in both directions. Use **Deprecated** when retiring a decision without a replacement.
