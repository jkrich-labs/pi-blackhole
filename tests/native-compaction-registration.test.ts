import { describe, expect, it, vi } from "vitest";

vi.mock("../src/core/settings.js", () => ({ scaffoldSettings: vi.fn() }));

import blackholeExtension from "../index.js";

describe("native compaction registration", () => {
  it("does not register an extension-owned agent_end compaction trigger", () => {
    const eventNames: string[] = [];
    const pi = {
      on: vi.fn((name: string) => eventNames.push(name)),
      registerCommand: vi.fn(),
      registerTool: vi.fn(),
    };

    blackholeExtension(pi as any);

    expect(eventNames).not.toContain("agent_end");
    expect(eventNames.filter((name) => name === "turn_end")).toHaveLength(1);
    expect(eventNames).toContain("session_before_compact");
  });
});
