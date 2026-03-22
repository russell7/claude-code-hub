import { describe, expect, it } from "vitest";
import { getProviderTypeTranslationKey, getUserFacingProviderTypes } from "@/lib/provider-type-utils";
import { getParser, parseAnthropicResponse } from "@/lib/provider-testing/parsers";
import { getPresetsForProvider } from "@/lib/provider-testing/presets";
import { getTestBody, getTestHeaders, getTestUrl } from "@/lib/provider-testing/utils/test-prompts";

describe("claude-passthrough provider mappings", () => {
  it("provider testing 应复用 Anthropic 预设、headers、parser 与 endpoint", () => {
    const presets = getPresetsForProvider("claude-passthrough");
    const headers = getTestHeaders("claude-passthrough", "test-key");
    const body = getTestBody("claude-passthrough", "claude-test");
    const parser = getParser("claude-passthrough");
    const url = getTestUrl("https://api.anthropic.com", "claude-passthrough", "claude-test");

    expect(presets.length).toBeGreaterThan(0);
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["User-Agent"]).toContain("claude-cli");
    expect((body.model as string) ?? "").toBe("claude-test");
    expect(parser).toBe(parseAnthropicResponse);
    expect(url).toBe("https://api.anthropic.com/v1/messages");
  });

  it("UI translation key 应转换为 claudePassthrough 且保持内部类型隐藏", () => {
    expect(getProviderTypeTranslationKey("claude-passthrough")).toBe("claudePassthrough");
    expect(getUserFacingProviderTypes()).not.toContain("claude-passthrough");
  });
});
