import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  process: vi.fn(async (_session: unknown, response: Response) => response),
}));

vi.mock("@/app/v1/_lib/proxy/response-fixer", () => ({
  ResponseFixer: {
    process: mocks.process,
  },
}));

vi.mock("@/lib/async-task-manager", () => ({
  AsyncTaskManager: {
    register: vi.fn(),
    cleanup: vi.fn(),
    cancel: vi.fn(),
  },
}));

vi.mock("@/lib/config/env.schema", () => ({
  getEnvConfig: vi.fn(() => ({})),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    trace: vi.fn(),
  },
}));

vi.mock("@/lib/price-sync/cloud-price-updater", () => ({
  requestCloudPriceTableSync: vi.fn(),
}));

vi.mock("@/lib/proxy-status-tracker", () => ({
  ProxyStatusTracker: {
    getInstance: vi.fn(() => ({ endRequest: vi.fn() })),
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  RateLimitService: {
    trackCost: vi.fn(),
    trackUserDailyCost: vi.fn(),
    decrementLeaseBudget: vi.fn(),
  },
}));

vi.mock("@/lib/redis/live-chain-store", () => ({
  deleteLiveChain: vi.fn(),
}));

vi.mock("@/lib/session-manager", () => ({
  SessionManager: {
    updateSessionUsage: vi.fn(),
    storeSessionResponse: vi.fn(),
    extractCodexPromptCacheKey: vi.fn(),
    updateSessionWithCodexCacheKey: vi.fn(),
  },
}));

vi.mock("@/lib/session-tracker", () => ({
  SessionTracker: {
    refreshSession: vi.fn(),
  },
}));

vi.mock("@/lib/special-attributes", () => ({
  CODEX_1M_CONTEXT_TOKEN_THRESHOLD: 1_000_000,
}));

vi.mock("@/lib/utils/cost-calculation", () => ({
  calculateRequestCost: vi.fn(() => "0"),
  calculateRequestCostBreakdown: vi.fn(() => ({})),
  matchLongContextPricing: vi.fn(() => null),
}));

vi.mock("@/lib/utils/price-data", () => ({
  hasValidPriceData: vi.fn(() => false),
}));

vi.mock("@/lib/utils/pricing-resolution", () => ({
  resolvePricingForModelRecords: vi.fn(() => null),
}));

vi.mock("@/lib/utils/sse", () => ({
  isSSEText: vi.fn(() => false),
  parseSSEData: vi.fn(() => []),
}));

vi.mock("@/lib/utils/upstream-error-detection", () => ({
  detectUpstreamErrorFromSseOrJsonText: vi.fn(() => null),
  inferUpstreamErrorStatusCodeFromText: vi.fn(() => null),
}));

vi.mock("@/repository/message", () => ({
  updateMessageRequestCost: vi.fn(),
  updateMessageRequestDetails: vi.fn(),
  updateMessageRequestDuration: vi.fn(),
}));

vi.mock("@/repository/model-price", () => ({
  findLatestPriceByModel: vi.fn(),
}));

vi.mock("@/repository/system-config", () => ({
  getSystemSettings: vi.fn(() => ({})),
}));

vi.mock("@/app/v1/_lib/gemini/adapter", () => ({
  GeminiAdapter: class {},
}));

vi.mock("@/app/v1/_lib/proxy/errors", () => ({
  isClientAbortError: vi.fn(() => false),
  isTransportError: vi.fn(() => false),
}));

vi.mock("@/app/v1/_lib/proxy/stream-finalization", () => ({
  consumeDeferredStreamingFinalization: vi.fn(async () => {}),
}));

describe("ProxyResponseHandler claude-passthrough", () => {
  it("应跳过 ResponseFixer", async () => {
    const { ProxyResponseHandler } = await import("@/app/v1/_lib/proxy/response-handler");
    const response = new Response("{}", {
      headers: { "content-type": "application/json" },
    });
    const session = {
      provider: { providerType: "claude-passthrough" },
      getEndpointPolicy: () => ({ bypassResponseRectifier: false }),
    } as any;

    const handleNonStream = vi
      .spyOn(ProxyResponseHandler as any, "handleNonStream")
      .mockResolvedValue(response);

    const result = await ProxyResponseHandler.dispatch(session, response);

    expect(result).toBe(response);
    expect(mocks.process).not.toHaveBeenCalled();
    expect(handleNonStream).toHaveBeenCalledOnce();
  });
});
