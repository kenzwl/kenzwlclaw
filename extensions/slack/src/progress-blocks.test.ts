import { describe, expect, it } from "vitest";
import {
  buildSlackProgressDraftBlocks,
  buildSlackProgressStreamCompletionChunks,
  buildSlackProgressStreamStartChunks,
  buildSlackProgressStreamUpdateChunks,
} from "./progress-blocks.js";

function progressLine(index: number) {
  return {
    kind: "tool" as const,
    icon: "🛠️",
    label: `Exec ${index}`,
    detail: `run ${index}`,
    text: `🛠️ Exec ${index}: run ${index}`,
  };
}

function expectTaskUpdate(task: unknown, fields: { id: string; title: string; status: string }) {
  expect(task).toEqual({
    type: "task_update",
    id: fields.id,
    title: fields.title,
    status: fields.status,
  });
}

describe("buildSlackProgressDraftBlocks", () => {
  it("keeps legacy rich draft rendering as section field blocks", () => {
    expect(
      buildSlackProgressDraftBlocks({
        label: "Shelling...",
        lines: [
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      {
        type: "section",
        text: { type: "mrkdwn", text: "*Shelling...*" },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "🛠️ *Exec*" },
          { type: "mrkdwn", text: "run tests" },
        ],
      },
    ]);
  });

  it("uses title as the legacy rich draft heading when label is absent", () => {
    expect(
      buildSlackProgressDraftBlocks({
        title: "Shelling...",
        lines: [
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      {
        type: "section",
        text: { type: "mrkdwn", text: "*Shelling...*" },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "🛠️ *Exec*" },
          { type: "mrkdwn", text: "run tests" },
        ],
      },
    ]);
  });

  it("uses configured max line chars for legacy rich draft details", () => {
    const blocks = buildSlackProgressDraftBlocks({
      title: "Shelling...",
      maxLineChars: 64,
      lines: [
        {
          kind: "tool",
          icon: "🛠️",
          label: "Exec",
          detail: "run tests in /Users/example/Projects/openclaw/packages/very/deep/path/example",
          text: "🛠️ Exec: run tests in /Users/example/Projects/openclaw/packages/very/deep/path/example",
        },
      ],
    });

    expect(blocks?.[1]).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "🛠️ *Exec*" },
        {
          type: "mrkdwn",
          text: "run tests in /Users/example/P…aw/packages/very/deep/path/example",
        },
      ],
    });
  });

  it("keeps completed and failed statuses in legacy rich draft details", () => {
    const blocks = buildSlackProgressDraftBlocks({
      title: "Shelling...",
      lines: [
        {
          kind: "command-output",
          label: "Exec",
          detail: "command finished",
          status: "completed",
          text: "🛠️ Exec: completed",
          toolName: "exec",
        },
        {
          kind: "command-output",
          label: "Exec",
          detail: "command failed",
          status: "exit 1",
          text: "🛠️ Exec: exit 1",
          toolName: "exec",
        },
      ],
    });

    expect(blocks?.[1]).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "• *Exec*" },
        { type: "mrkdwn", text: "command finished · completed" },
      ],
    });
    expect(blocks?.[2]).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "• *Exec*" },
        { type: "mrkdwn", text: "command failed · exit 1" },
      ],
    });
  });

  it("keeps newest rich progress lines when capping legacy draft blocks", () => {
    const blocksWithLabel = buildSlackProgressDraftBlocks({
      title: "Shelling...",
      lines: Array.from({ length: 60 }, (_value, index) => progressLine(index)),
    });
    expect(blocksWithLabel).toHaveLength(50);
    expect(blocksWithLabel?.[0]).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "🛠️ *Exec 10*" },
        { type: "mrkdwn", text: "run 10" },
      ],
    });
    expect(blocksWithLabel?.at(-1)).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "🛠️ *Exec 59*" },
        { type: "mrkdwn", text: "run 59" },
      ],
    });

    const blocksWithoutTitle = buildSlackProgressDraftBlocks({
      lines: Array.from({ length: 60 }, (_value, index) => progressLine(index)),
    });
    expect(blocksWithoutTitle).toHaveLength(50);
    expect(blocksWithoutTitle?.[0]).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "🛠️ *Exec 10*" },
        { type: "mrkdwn", text: "run 10" },
      ],
    });
    expect(blocksWithoutTitle?.at(-1)).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "🛠️ *Exec 59*" },
        { type: "mrkdwn", text: "run 59" },
      ],
    });
  });

  it("renders legacy rich draft lines without a heading when no label or title is provided", () => {
    expect(
      buildSlackProgressDraftBlocks({
        lines: [
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "🛠️ *Exec*" },
          { type: "mrkdwn", text: "run tests" },
        ],
      },
    ]);
  });

  it("uses a blank legacy rich draft detail when structured detail is absent", () => {
    expect(
      buildSlackProgressDraftBlocks({
        lines: [
          {
            kind: "item",
            label: "Preamble",
            text: "prepare the workspace",
          },
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "• *Preamble*" },
          { type: "mrkdwn", text: "—" },
        ],
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "🛠️ *Exec*" },
          { type: "mrkdwn", text: "run tests" },
        ],
      },
    ]);
  });

  it("does not emit legacy rich draft blocks when there are no lines or heading", () => {
    expect(
      buildSlackProgressDraftBlocks({
        lines: [],
      }),
    ).toBeUndefined();
  });
});

describe("native Slack progress stream chunks", () => {
  it("starts native Slack progress with plan/task chunks instead of a static blocks plan", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        lines: [
          { kind: "item", label: "Tool one", text: "tool one" },
          { kind: "item", label: "Tool two", text: "tool two" },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "tool two" },
      { type: "task_update", id: "item_1", title: "tool one", status: "in_progress" },
      { type: "task_update", id: "item_2", title: "tool two", status: "in_progress" },
    ]);
  });

  it("uses configured max line chars for native task details", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        title: "Shelling...",
        maxLineChars: 64,
        lines: [
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests in /Users/example/Projects/openclaw/packages/very/deep/path/example",
            text: "🛠️ Exec: run tests in /Users/example/Projects/openclaw/packages/very/deep/path/example",
          },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Shelling..." },
      {
        type: "task_update",
        id: "tool_1",
        title: "Exec — run tests in /Users/example/P…aw/packages/very/deep/path/example",
        status: "in_progress",
      },
    ]);
  });

  it("maps completed and failed progress statuses onto native task states", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        title: "Shelling...",
        lines: [
          {
            kind: "command-output",
            label: "Exec",
            detail: "command finished",
            status: "completed",
            text: "🛠️ Exec: completed",
            toolName: "exec",
          },
          {
            kind: "command-output",
            label: "Exec",
            detail: "command failed",
            status: "exit 1",
            text: "🛠️ Exec: exit 1",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Shelling..." },
      {
        type: "task_update",
        id: "exec_1",
        title: "Exec — command finished · completed",
        status: "complete",
      },
      {
        type: "task_update",
        id: "exec_2",
        title: "Exec — command failed · exit 1",
        status: "error",
      },
    ]);
  });

  it("keeps newest native task chunks when capping progress lines", () => {
    const chunksWithTitle = buildSlackProgressStreamStartChunks({
      title: "Shelling...",
      lines: Array.from({ length: 60 }, (_value, index) => progressLine(index)),
    });
    expect(chunksWithTitle).toHaveLength(51);
    expect(chunksWithTitle?.[0]).toEqual({ type: "plan_update", title: "Shelling..." });
    expectTaskUpdate(chunksWithTitle?.[1], {
      id: "tool_1",
      title: "Exec 10 — run 10",
      status: "in_progress",
    });
    expectTaskUpdate(chunksWithTitle?.at(-1), {
      id: "tool_50",
      title: "Exec 59 — run 59",
      status: "in_progress",
    });

    const chunksWithoutTitle = buildSlackProgressStreamStartChunks({
      lines: Array.from({ length: 60 }, (_value, index) => progressLine(index)),
    });
    expect(chunksWithoutTitle).toHaveLength(51);
    expect(chunksWithoutTitle?.[0]).toEqual({
      type: "plan_update",
      title: "Exec 59 — run 59",
    });
    expectTaskUpdate(chunksWithoutTitle?.[1], {
      id: "tool_1",
      title: "Exec 10 — run 10",
      status: "in_progress",
    });
    expectTaskUpdate(chunksWithoutTitle?.at(-1), {
      id: "tool_50",
      title: "Exec 59 — run 59",
      status: "in_progress",
    });
  });

  it("uses the newest meaningful progress step as the native plan title when no title is provided", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        lines: [
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Exec — run tests" },
      {
        type: "task_update",
        id: "exec_1",
        title: "Exec — run tests",
        status: "in_progress",
      },
    ]);
  });

  it("preserves visible text in native tasks without structured detail", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        lines: [
          {
            kind: "item",
            label: "Preamble",
            text: "prepare the workspace",
          },
          {
            kind: "tool",
            icon: "🛠️",
            label: "Exec",
            detail: "run tests",
            text: "🛠️ Exec: run tests",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Exec — run tests" },
      { type: "task_update", id: "item_1", title: "prepare the workspace", status: "in_progress" },
      { type: "task_update", id: "exec_2", title: "Exec — run tests", status: "in_progress" },
    ]);
  });

  it("renders identical command progress lines as distinct native tasks when ids differ", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        title: "Shelling...",
        lines: [
          {
            id: "cmd-1",
            kind: "item",
            icon: "🛠️",
            label: "Exec",
            text: "🛠️ Exec",
            toolName: "exec",
          },
          {
            id: "cmd-2",
            kind: "item",
            icon: "🛠️",
            label: "Exec",
            text: "🛠️ Exec",
            toolName: "exec",
          },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Shelling..." },
      {
        type: "task_update",
        id: expect.stringMatching(/^cmd_1_[a-f0-9]{8}$/u),
        title: "🛠️ Exec",
        status: "in_progress",
      },
      {
        type: "task_update",
        id: expect.stringMatching(/^cmd_2_[a-f0-9]{8}$/u),
        title: "🛠️ Exec",
        status: "in_progress",
      },
    ]);
  });

  it("keeps id-derived native task ids stable when completion changes visible status text", () => {
    const running = buildSlackProgressStreamUpdateChunks({
      title: "Shelling...",
      lines: [
        {
          id: "call-2",
          kind: "tool",
          icon: "🛠️",
          label: "Bash",
          text: "🛠️ Bash",
          toolName: "bash",
        },
      ],
    });
    const completed = buildSlackProgressStreamUpdateChunks({
      title: "Shelling...",
      lines: [
        {
          id: "call-2",
          kind: "command-output",
          icon: "🛠️",
          label: "Bash",
          detail: "completed",
          status: "completed",
          text: "🛠️ completed",
          toolName: "bash",
        },
      ],
    });

    const runningTaskId =
      running?.[1] && typeof running[1] === "object" && "id" in running[1]
        ? running[1].id
        : undefined;
    expect(running?.[1]).toMatchObject({ id: expect.stringMatching(/^call_2_[a-f0-9]{8}$/u) });
    expect(completed?.[1]).toMatchObject({
      id: runningTaskId,
      status: "complete",
      title: "Bash — completed",
    });
  });

  it("does not emit native stream chunks when there are no tasks", () => {
    expect(
      buildSlackProgressStreamStartChunks({
        title: "Shelling...",
        lines: [],
      }),
    ).toBeUndefined();
  });

  it("updates native Slack progress without creating duplicate plan blocks", () => {
    expect(
      buildSlackProgressStreamUpdateChunks({
        title: "Shelling",
        lines: [
          { kind: "item", label: "Tool one", text: "tool one" },
          { kind: "item", label: "Tool two", text: "tool two" },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Shelling" },
      { type: "task_update", id: "item_1", title: "tool one", status: "in_progress" },
      { type: "task_update", id: "item_2", title: "tool two", status: "in_progress" },
    ]);
  });

  it("marks unfinished native Slack progress tasks complete for finalization", () => {
    expect(
      buildSlackProgressStreamCompletionChunks({
        lines: [
          { kind: "item", label: "Tool one", text: "tool one" },
          {
            kind: "command-output",
            label: "Exec",
            detail: "command failed",
            status: "exit 1",
            text: "Exec: exit 1",
          },
        ],
      }),
    ).toEqual([
      { type: "plan_update", title: "Exec — command failed · exit 1" },
      { type: "task_update", id: "item_1", title: "tool one", status: "complete" },
      {
        type: "task_update",
        id: "command_output_2",
        title: "Exec — command failed · exit 1",
        status: "error",
      },
    ]);
  });
});
