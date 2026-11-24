# Big Bumble preparation fork

Private, instance-specific preparation based on OpenClaw v2026.11.8
(commit 2d4ab292114df2ab9670c91c9b846f701c565bd7). Package identity is
`@greenbone-hive/openclaw-mattermost`; runtime plugin ID remains `mattermost`.
No upstream publication or production installation has been performed.

This moves the existing Big Bumble channel boundary into maintained TypeScript
source, instead of modifying generated modules at service startup. The channel
IDs are intentionally this instance's operator policy, not general defaults.
Native slash commands must remain disabled. SDK compatibility is only tested
against OpenClaw 2026.11.8; every future host upgrade requires revalidation.

## Behavior

- Reject Town Square before normal message processing, regardless of bindings.
- Admit the admin channel and explicitly bound development channels; deny DMs
  and unknown channels. Preserve underlying sender authorization.
- Preserve leading-command scope classification and authorized explanatory
  denials in development channels.
- Reject forbidden post creation, edits, deletion, typing, uploads and reactions.
  Edits/deletion require a post lookup to establish destination before mutation.
- Acknowledge forbidden button callbacks with empty HTTP 200 before handlers
  or network reads; no user-visible text or post update.

## Known limitation (inherited, not solved here)

The original guard classifies leading registered commands. It does not enforce
all inline directives: an authorized owner can use inline global model-selection
syntax outside the admin channel. This preparation does not claim comprehensive
administrative-command enforcement. Solving that without breaking session-local
controls needs the core's existing directive parser exposed through a public SDK
contract; do not duplicate its parser or import private core modules. See
https://github.com/greenbone-hive/bumble-02-operations/issues/6.

## Build and proof

From repository root:

```
pnpm install --frozen-lockfile --ignore-scripts
node --import tsx scripts/lib/plugin-npm-build-and-pack.mts extensions/mattermost ../mattermost-fork-artifacts
OPENCLAW_VITEST_RUNTIME=node pnpm test extensions/mattermost/src/mattermost/greenbone-boundary.test.ts --maxWorkers=1
node scripts/run-tsgo.mjs -p extensions/mattermost/tsconfig.json
```

The targeted tests do not replace all upstream suites or a live channel test.
Detailed package-install/rollback evidence and the production runbook are in the
operations preparation. Do not disable the existing startup guard until the
reviewed replacement is installed during a controlled maintenance stop.
