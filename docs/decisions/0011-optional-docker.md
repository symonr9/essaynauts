# 0011. Keep Docker optional for local development

**Status** Accepted

## Context

The first editor milestone stores drafts on the device. Requiring a container runtime would add setup work before a developer could try writing or export.

## Decision

Run the application locally with Node.js and npm. The first editor milestone must work without Docker or a database server. When later features require services, document how to connect to them directly. Docker Compose can provide an optional way to start those services.

## Consequences

Native setup instructions must cover supported service versions and configuration. Containers remain an option for CI and self-hosting. Revisit the local setup if maintaining equivalent environments becomes difficult.

## Verification

Once the editor exists, start from a clean checkout on a machine without Docker. Install dependencies, start the application, and run the [offline writing and export scenario](../test-suites/01-private-writing.md#first-milestone-smoke-test). When a Compose setup exists, check the same workflows with both service configurations.
