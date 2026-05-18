# Exec Denylist Implementation Plan

Scratchpad design note for adding an exec security posture that allows commands
unless they match an explicit deny rule.

## Contract

- Add `denylist` as an exec security mode alongside `deny`, `allowlist`, and
  `full`.
- Effective security order: `deny > denylist > allowlist > full`.
- Denylist rules always win over allowlist matches, safe-bin matches,
  `allow-always` durable approvals, and elevated/full exec.
- Denylist denial has no approval escalation path. It immediately denies and
  logs.
- A denied command must not create an exec approval request.
- Denial text exposed to the model/user should be terse:
  `exec command is denied due to command in deny list`.
- The tool result should be a security policy denial with no retry hint and no
  rule id, regex, or remediation instruction for editing config.

## Configuration

- Mirror existing exec allowlist configuration in
  `~/.openclaw/exec-approvals.json`.
- Support `denylist` at defaults and per-agent scopes, following allowlist merge
  and wildcard behavior.
- Support `security: "denylist"` in both OpenClaw config `tools.exec.security`
  and host approvals defaults/agents, like `allowlist`.
- Use simple rule entries only. No user-facing reason field is needed.
- Accept string entries and object entries for compatibility with allowlist-like
  normalization:

```json
{
  "version": 1,
  "defaults": {
    "security": "denylist",
    "ask": "off"
  },
  "agents": {
    "*": {
      "denylist": ["(^|\\s)curl(\\s|$)", { "pattern": "(^|\\s)wget(\\s|$)" }]
    }
  }
}
```

- Default `curl` and `wget` protections are normal denylist entries, not special
  cases. Human operators can modify or delete them.
- Denial logging defaults to enabled when the config key is missing. Fold this
  into the existing logging/config shape if one already exists.

## Matching Model

- Implement in a new module, likely `src/infra/exec-denylist.ts`.
- Keep the evaluator cheap and deterministic. Prefer existing shell analysis
  helpers over new parsing.
- Match deny rules against:
  - raw command text, line by line;
  - normalized command text, line by line;
  - analyzed shell command segments and argv where available;
  - executable basename and resolved executable path where already available;
  - argument values;
  - inline eval payloads for known interpreters, including shell `-c`,
    PowerShell `-Command`, Python, Node, Ruby, PHP, and awk forms where cheap;
  - heredoc or inline alias/function bodies only when already present in the
    submitted exec command.
- One denied line in a multiline command denies the whole command.
- Detect `bash -c "denied pattern"` and equivalent shell/eval wrappers.
- Do not fetch remote content for inspection. Blocking `curl`/`wget` by normal
  deny rules is the intended cheap protection against shell network fetches and
  prompt-injection bypasses.
- Env inspection is limited to env values referenced inside the exec command,
  not all inherited environment.
- If inspected command material exceeds the configured/internal max, deny by
  default and log the evaluation error.

## Regex Safety

- Compile effective deny rules once per policy load/evaluation scope.
- Reject empty patterns as invalid.
- Set a conservative max pattern length.
- Set a conservative max inspected command length.
- Allow only a narrow regex flag set, likely `i`, `m`, and `u`.
- Reject stateful or expensive flags such as `g`, `y`, and `s`.
- Use a safe-regex guard or equivalent bounded evaluator. Avoid introducing a
  native dependency unless maintainers explicitly accept it.
- Malformed or unsafe effective denylist config should block exec fail-closed
  and log the error. It should not break agent startup.
- Keep matching line-oriented so `.*` can match a line but does not become a
  whole-command multiline bypass.

## Enforcement Points

- Primary enforcement happens in `createExecTool` after enough context is known
  to resolve host, workdir, env overrides, agent id, trigger, and effective
  policy, but before any allowlist approval request or process spawn.
- Gateway and node host paths should receive the denial result or call the same
  shared helper so they cannot accidentally create approval requests first.
- For `host=node`, gateway policy wins; deny before `node.invoke`.
- Add defense-in-depth inside host-specific code only if it can reuse prepared
  facts without materially increasing CPU cost.
- Denylist applies to model/tool exec and human-triggered exec uniformly because
  the rules are normal operator policy entries.

## Logging

- Log deny decisions when deny logging is enabled.
- Do not log raw command text or regex text.
- Log neutered/non-runnable command evidence only: escaped/truncated display if
  needed, command hash, command length, host, agent id, trigger, and matched
  rule index.
- Log inconsistency cases, such as an allowlist or allow-always entry matching a
  command that denylist blocks.
- Do not emit system events for routine denylist denials. The tool result is
  visible to the model; operators can inspect logs.

## Types And Surfaces

- Extend `ExecSecurity` to include `denylist`.
- Extend exec approvals file types with `denylist?: ExecDenylistEntry[]`.
- Add a structured details status, or equivalent policy-denial metadata, for
  denylist denials:

```ts
{
  status: "denied";
  reason: "denylist";
  host: ExecHost;
  cwd?: string;
}
```

- Update effective policy summaries to include requested/host/effective
  `denylist` posture and deny rule counts.
- Update protocol/schema validators for exec approvals if they validate
  allowlist entries today.

## Doctor And Docs

- `openclaw doctor` validates denylist rules and reports malformed/unsafe
  entries.
- Doctor may remove full-denial entries only when explicitly run in fix mode and
  should be loud about it.
- Update exec approvals docs with:
  - `denylist` security mode semantics;
  - examples for blocking shell network fetches;
  - examples of safer alternatives, such as using web/search tools instead of
    `curl`/`wget`;
  - warning that denylist has no approval override.
- Add a changelog entry because this is a new user-visible feature.

## Tests

- Unit-test the deny evaluator directly without touching real
  `~/.openclaw/exec-approvals.json`.
- Cover normalization of string and object deny entries.
- Cover malformed/unsafe regex fail-closed behavior.
- Cover multiline commands and line-scoped matching.
- Cover raw command, argv, arguments, shell `-c`, and interpreter eval payloads.
- Cover `curl` and `wget` default entries as normal rule entries.
- Cover denylist overriding allowlist, safeBins, allow-always, and elevated/full
  exec.
- Cover gateway, sandbox, and node decision paths following existing allowlist
  test patterns.
- Cover logging via injected/intercepted logger calls rather than writing real
  logs.
- Add Windows parsing coverage only where the tests can run platform-neutral
  against parser/evaluator functions.
- Update docs/config/schema tests as needed.

## Likely File Touches

- `src/infra/exec-denylist.ts`
- `src/infra/exec-approvals.ts`
- `src/infra/exec-approvals.types.ts`
- `src/infra/exec-approvals-effective.ts`
- `src/agents/bash-tools.exec.ts`
- `src/agents/bash-tools.exec-host-gateway.ts`
- `src/agents/bash-tools.exec-host-node.ts`
- `src/agents/bash-tools.exec-types.ts`
- `src/gateway/protocol/schema/exec-approvals.ts`
- `src/commands/doctor-*` exec config validation surfaces
- `docs/tools/exec-approvals.*` or the current exec approvals doc path
- Relevant colocated tests under `src/infra`, `src/agents`, `src/security`, and
  protocol/docs test files.
