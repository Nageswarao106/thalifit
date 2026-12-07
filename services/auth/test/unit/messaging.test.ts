import { describe, expect, it } from "vitest";
import { brevoMailer, parseFrom } from "../../src/messaging.js";

describe("parseFrom", () => {
  it("handles named and bare senders", () => {
    expect(parseFrom("ThaliFit <hello@example.com>")).toEqual({ name: "ThaliFit", email: "hello@example.com" });
    expect(parseFrom("hello@example.com")).toEqual({ email: "hello@example.com" });
  });
});

describe("brevoMailer", () => {
  it("posts a transactional email over HTTPS with the API key header", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ messageId: "x" }), { status: 201 });
    }) as unknown as typeof fetch;
    await brevoMailer("key-123", "ThaliFit <me@gmail.com>", fake).send({ to: "a@b.in", subject: "Hi", text: "t", html: "<p>h</p>" });
    expect(calls[0]!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((calls[0]!.init.headers as Record<string, string>)["api-key"]).toBe("key-123");
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ sender: { name: "ThaliFit", email: "me@gmail.com" }, to: [{ email: "a@b.in" }], subject: "Hi" });
  });

  it("throws on provider errors so callers can report them", async () => {
    const fake = (async () => new Response('{"code":"unauthorized"}', { status: 401 })) as unknown as typeof fetch;
    await expect(brevoMailer("bad", "x@y.z", fake).send({ to: "a@b.in", subject: "s", text: "t", html: "h" })).rejects.toThrow(/401/);
  });
});
