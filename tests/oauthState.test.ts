import { describe, it, expect } from "vitest";
import { createSignedState, verifySignedState } from "../lib/integrations/gsc/oauthState";

describe("createSignedState / verifySignedState", () => {
  it("round-trips: a freshly created state verifies against its own cookie value", () => {
    const { state, cookieValue } = createSignedState("test-secret");
    expect(verifySignedState(cookieValue, state, "test-secret")).toBe(true);
  });

  it("rejects when the provided state doesn't match the cookie's state", () => {
    const { cookieValue } = createSignedState("test-secret");
    expect(verifySignedState(cookieValue, "some-other-state", "test-secret")).toBe(false);
  });

  it("rejects when the secret is wrong (forged or tampered signature)", () => {
    const { state, cookieValue } = createSignedState("test-secret");
    expect(verifySignedState(cookieValue, state, "wrong-secret")).toBe(false);
  });

  it("rejects a malformed cookie value", () => {
    expect(verifySignedState("not-even-two-parts", "whatever", "test-secret")).toBe(false);
    expect(verifySignedState("a.b.c", "a", "test-secret")).toBe(false);
  });

  it("produces a different state on every call", () => {
    const a = createSignedState("test-secret");
    const b = createSignedState("test-secret");
    expect(a.state).not.toBe(b.state);
  });
});
