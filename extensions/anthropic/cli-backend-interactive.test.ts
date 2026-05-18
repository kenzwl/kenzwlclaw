import { describe, expect, it } from "vitest";
import type { CliBackendNormalizeConfigContext } from "openclaw/plugin-sdk/cli-backend";
import { buildAnthropicInteractiveCliBackend } from "./cli-backend-interactive.js";

// Inheritance detection compares merged.command against the user-configured
// claude-cli command in context.config. The tests therefore have to pass a
// synthetic OpenClawConfig containing that claude-cli backend command;
// otherwise the production code classifies non-bun commands as direct Bun
// overrides (the opposite of what these tests want to exercise).
function ctxForInheritedCommand(claudeCommand: string): CliBackendNormalizeConfigContext {
  return {
    backendId: "claude-cli-interactive",
    config: {
      agents: {
        defaults: {
          cliBackends: {
            "claude-cli": { command: claudeCommand },
          },
        },
      },
    } as Parameters<typeof buildAnthropicInteractiveCliBackend>[0] extends never
      ? never
      : CliBackendNormalizeConfigContext["config"],
  };
}

describe("buildAnthropicInteractiveCliBackend.normalizeConfig", () => {
  const backend = buildAnthropicInteractiveCliBackend();
  const baseConfig = backend.config;

  it("forces command back to bun after the inherited claude path takes over via shallow merge", () => {
    const inherited = "C:\\Users\\test\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe";
    const merged = { ...baseConfig, command: inherited };
    const result = backend.normalizeConfig!(merged, ctxForInheritedCommand(inherited));
    expect(result.command).toBe("bun");
  });

  it("stashes the inherited claude binary path on env for wrapper.ts to consume", () => {
    const inherited = "/usr/local/bin/claude";
    const merged = { ...baseConfig, command: inherited };
    const result = backend.normalizeConfig!(merged, ctxForInheritedCommand(inherited));
    expect(result.env?.OPENCLAW_INTERACTIVE_CLAUDE_BINARY).toBe(inherited);
  });

  it("preserves other env entries from the inherited config", () => {
    const inherited = "/usr/local/bin/claude";
    const merged = {
      ...baseConfig,
      command: inherited,
      env: { CUSTOM_VAR: "value" },
    };
    const result = backend.normalizeConfig!(merged, ctxForInheritedCommand(inherited));
    expect(result.env?.CUSTOM_VAR).toBe("value");
    expect(result.env?.OPENCLAW_INTERACTIVE_CLAUDE_BINARY).toBe(inherited);
  });

  it("omits OPENCLAW_INTERACTIVE_CLAUDE_BINARY when no claude-cli override took effect", () => {
    // Without an inherited override, mergeBackendConfig leaves merged.command
    // as our own base "bun". The wrapper would otherwise try to spawn bun as
    // the claude binary, so the env var must stay unset and let wrapper.ts
    // fall back to a PATH lookup of "claude".
    const merged = { ...baseConfig };
    const result = backend.normalizeConfig!(merged, { backendId: "claude-cli-interactive" });
    expect(result.env?.OPENCLAW_INTERACTIVE_CLAUDE_BINARY).toBeUndefined();
  });

  it("treats a non-bun, non-inherited command as a direct Bun-path override", () => {
    // When the operator sets cliBackends.claude-cli-interactive.command
    // directly to e.g. an absolute Bun binary path (not equal to the user's
    // claude-cli command), normalizeConfig must NOT misclassify it as the
    // claude binary — keep the override as the spawn command and leave the
    // env var unset.
    const bunOverride = "C:\\custom-bun\\bun.exe";
    const merged = { ...baseConfig, command: bunOverride };
    const result = backend.normalizeConfig!(
      merged,
      ctxForInheritedCommand("/usr/local/bin/claude"),
    );
    expect(result.command).toBe(bunOverride);
    expect(result.env?.OPENCLAW_INTERACTIVE_CLAUDE_BINARY).toBeUndefined();
  });
});
