import { describe, expect, it } from "vitest";
import { validateSlackTrajectoryToolLifecycle } from "../../scripts/slack-trajectory-proof.mjs";

describe("slack trajectory proof validation", () => {
  it("fails a marker window with no tool lifecycle events", () => {
    const jsonl = [
      JSON.stringify({
        event: "slack.plan",
        marker: "SEQ8",
        text: "plan field was present",
      }),
    ].join("\n");

    expect(() => validateSlackTrajectoryToolLifecycle(jsonl, { marker: "SEQ8" })).toThrow(
      /tool lifecycle proof failed: observed tool.call count=0 ids=\[\]; tool.result count=0 ids=\[\]/u,
    );
  });

  it("passes a marker window with two matching calls and results", () => {
    const jsonl = [
      JSON.stringify({ type: "tool.call", id: "call-a", marker: "SEQ8" }),
      JSON.stringify({ event: { type: "tool.call", toolCallId: "call-b" }, marker: "SEQ8" }),
      JSON.stringify({ kind: "tool.result", callId: "call-a", marker: "SEQ8" }),
      JSON.stringify({ name: "tool.result", itemId: "call-b", marker: "SEQ8" }),
      JSON.stringify({ type: "tool.call", id: "unrelated", marker: "OTHER" }),
    ].join("\n");

    expect(validateSlackTrajectoryToolLifecycle(jsonl, { marker: "SEQ8" })).toEqual({
      callIds: ["call-a", "call-b"],
      resultIds: ["call-a", "call-b"],
    });
  });

  it("fails nested model snapshots with extra repeated tool calls", () => {
    const marker = "SEQ10-COMPLETION";
    const jsonl = JSON.stringify({
      type: "model.completed",
      data: {
        assistantTexts: [`FINAL-${marker}`],
        messagesSnapshot: [
          {
            role: "assistant",
            content: [{ type: "toolCall", id: "call-a", name: "bash" }],
          },
          { role: "toolResult", toolCallId: "call-a", content: [{ text: `A-${marker}` }] },
          {
            role: "assistant",
            content: [{ type: "toolCall", id: "call-b", name: "bash" }],
          },
          { role: "toolResult", toolCallId: "call-b", content: [{ text: `B-${marker}` }] },
          {
            role: "assistant",
            content: [{ type: "toolCall", id: "call-extra", name: "bash" }],
          },
          { role: "toolResult", toolCallId: "call-extra", content: [{ text: `A-${marker}` }] },
        ],
      },
    });

    expect(() => validateSlackTrajectoryToolLifecycle(jsonl, { marker })).toThrow(
      /tool lifecycle proof failed: observed tool\.call count=3 ids=\[call-a, call-b, call-extra\]; tool\.result count=3 ids=\[call-a, call-b, call-extra\]/u,
    );
  });

  it("passes exported trajectory events with ids under data and data.message", () => {
    const base = {
      traceSchema: "openclaw-trajectory",
      schemaVersion: 1,
      traceId: "trace-1",
      source: "transcript",
      ts: "2026-05-17T00:00:00.000Z",
      sessionId: "session-1",
    };
    const jsonl = [
      JSON.stringify({
        ...base,
        type: "tool.call",
        seq: 1,
        data: { toolCallId: "call-a", name: "exec", arguments: { marker: "SEQ8" } },
      }),
      JSON.stringify({
        ...base,
        type: "tool.call",
        seq: 2,
        data: { toolCallId: "call-b", name: "exec", arguments: { marker: "SEQ8" } },
      }),
      JSON.stringify({
        ...base,
        type: "tool.result",
        seq: 3,
        data: {
          message: {
            role: "toolResult",
            toolCallId: "call-a",
            toolName: "exec",
            content: [{ type: "text", text: "SEQ8 first" }],
          },
        },
      }),
      JSON.stringify({
        ...base,
        type: "tool.result",
        seq: 4,
        data: {
          message: {
            role: "toolResult",
            toolCallId: "call-b",
            toolName: "exec",
            content: [{ type: "text", text: "SEQ8 second" }],
          },
        },
      }),
    ].join("\n");

    expect(validateSlackTrajectoryToolLifecycle(jsonl, { marker: "SEQ8" })).toEqual({
      callIds: ["call-a", "call-b"],
      resultIds: ["call-a", "call-b"],
    });
  });
});
