import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "mailflare-brevo-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
  entryPoints: [join(root, "src/lib/email/outbound-provider.ts")],
  outfile: join(outDir, "outbound-provider.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  logLevel: "silent",
  alias: { "@": join(root, "src") },
});
const provider = await import(pathToFileURL(join(outDir, "outbound-provider.mjs")).href);

test("Brevo sends transactional mail with recipients, content and attachments", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), init, body: JSON.parse(init.body) };
    return Response.json({ messageId: "<brevo-message@example.com>" }, { status: 201 });
  };
  try {
    const result = await provider.sendThroughProvider(
      {},
      { provider: "brevo", apiKey: "brevo-test-key" },
      {
        from: "Rasel Mail <hello@rasel.qa>",
        to: ["customer@example.net"],
        cc: ["copy@example.net"],
        bcc: ["blind@example.net"],
        subject: "Test message",
        html: "<p>Hello</p>",
        text: "Hello",
        headers: { "X-Mailflare-Test": "true" },
        attachments: [{
          filename: "hello.txt",
          type: "text/plain",
          content: new TextEncoder().encode("hello").buffer,
          disposition: "attachment",
        }],
      },
      "job-123",
    );

    assert.equal(request.url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(request.init.method, "POST");
    assert.equal(new Headers(request.init.headers).get("api-key"), "brevo-test-key");
    assert.equal(request.body.sender.email, "hello@rasel.qa");
    assert.equal(request.body.sender.name, "Rasel Mail");
    assert.deepEqual(request.body.to, [{ email: "customer@example.net" }]);
    assert.deepEqual(request.body.cc, [{ email: "copy@example.net" }]);
    assert.deepEqual(request.body.bcc, [{ email: "blind@example.net" }]);
    assert.equal(request.body.subject, "Test message");
    assert.equal(request.body.htmlContent, "<p>Hello</p>");
    assert.equal(request.body.textContent, "Hello");
    assert.deepEqual(request.body.headers, { "X-Mailflare-Test": "true" });
    assert.deepEqual(request.body.attachment, [{ name: "hello.txt", content: Buffer.from("hello").toString("base64") }]);
    assert.deepEqual(result, { messageId: "<brevo-message@example.com>" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Brevo API failures surface a useful provider error", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ message: "sender is not verified" }, { status: 400 });
  try {
    await assert.rejects(
      () => provider.sendThroughProvider({}, { provider: "brevo", apiKey: "bad-key" }, {
        from: "hello@rasel.qa",
        to: ["customer@example.net"],
        subject: "Test",
        text: "Test",
      }),
      /Brevo: sender is not verified/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
