import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCommandWithTimeout } from "../process/exec.js";

/**
 * Mirrors the detection logic in `detectOpenClawGitCheckout` to validate
 * that symlink/junction-backed paths are correctly resolved via `realpathSync`.
 */
async function detectGitCheckoutWithRealpath(
  root: string,
): Promise<"git" | "not-git" | "unknown"> {
  const res = await runCommandWithTimeout(["git", "-C", root, "rev-parse", "--show-toplevel"], {
    timeoutMs: 5000,
  }).catch(() => null);
  if (!res) {
    return "unknown";
  }
  if (res.code !== 0) {
    if ((res.stderr ?? "").toLowerCase().includes("not a git repository")) {
      return "not-git";
    }
    return "unknown";
  }
  const gitTop = res.stdout.trim();
  try {
    return fs.realpathSync(gitTop) === fs.realpathSync(root) ? "git" : "not-git";
  } catch {
    return gitTop === root ? "git" : "not-git";
  }
}

describe("doctor-update git checkout detection", () => {
  it("detects git checkout through a symlink", async () => {
    // Use the openclaw repo itself as the real git checkout
    const realRoot = path.resolve(import.meta.dirname, "../..");
    const linkPath = path.join(os.tmpdir(), `openclaw-symlink-test-${Date.now()}`);

    try {
      fs.symlinkSync(realRoot, linkPath, "junction");

      // Without realpath: raw string comparison would fail
      const gitRes = await runCommandWithTimeout(
        ["git", "-C", linkPath, "rev-parse", "--show-toplevel"],
        { timeoutMs: 5000 },
      );
      expect(gitRes.code).toBe(0);
      const gitTop = gitRes.stdout.trim();
      // The raw comparison should NOT match (this is the bug)
      expect(gitTop).not.toBe(linkPath);
      // But realpath comparison should match (this is the fix)
      expect(fs.realpathSync(gitTop)).toBe(fs.realpathSync(linkPath));

      // The fixed detection function should return "git"
      const result = await detectGitCheckoutWithRealpath(linkPath);
      expect(result).toBe("git");
    } finally {
      try {
        fs.unlinkSync(linkPath);
      } catch {
        // cleanup best-effort
      }
    }
  });

  it("detects git checkout with direct path", async () => {
    const realRoot = path.resolve(import.meta.dirname, "../..");
    const result = await detectGitCheckoutWithRealpath(realRoot);
    expect(result).toBe("git");
  });

  it("returns not-git for non-git directory", async () => {
    const result = await detectGitCheckoutWithRealpath(os.tmpdir());
    expect(result).toBe("not-git");
  });
});
