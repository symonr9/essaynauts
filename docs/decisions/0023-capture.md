# 0023. Capture from a scan

**Status** Proposed

## Context

Phone transcription can introduce mistakes. Requiring a camera integration would delay a usable selection workflow.

## Decision

Support paste and review first. Keep corrections explicit before saving. Evaluate in-app optical character recognition later with a separate image permission and retention review.

## Consequences

Readers currently have to transfer the text themselves in this design. Revisit direct capture if transcription errors or switching apps repeatedly interrupt reading.

## Verification

Use [HL-01 and HL-02](../test-suites/02-library-and-imports.md).
