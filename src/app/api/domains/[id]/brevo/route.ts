import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { canManageDomains } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getDomainForUser } from "@/lib/domains/service";
import { getBrevoKeyStatus } from "@/lib/email/outbound-provider";
import { getBrevoSenderDomain } from "@/lib/email/brevo-api";
import { sendSystemEmail } from "@/lib/email/system-mail";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const env = getEnv();
  const user = await requireUser(env, request);
  const domain = await getDomainForUser(env, user.id, id);
  if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const key = await getBrevoKeyStatus(env);
  if (!key.apiKey) return NextResponse.json({ keyConfigured: false, source: key.source, senderDomain: null }, { headers: { "Cache-Control": "no-store" } });
  try {
    const senderDomain = await getBrevoSenderDomain(key.apiKey, domain.hostname);
    return NextResponse.json({ keyConfigured: true, source: key.source, senderDomain }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read sender-domain status from Brevo" }, { status: 502 });
  }
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const env = getEnv();
  const user = await requireUser(env, request);
  if (!canManageDomains(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const domain = await getDomainForUser(env, user.id, id);
  if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (domain.sendingProvider !== "brevo") return NextResponse.json({ error: "Brevo is not selected for this domain" }, { status: 400 });
  const body = await request.json().catch(() => ({})) as { action?: string };
  if (body.action !== "test") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  try {
    const sent = await sendSystemEmail(env, {
      to: user.email,
      subject: "Mailflare Brevo test email",
      text: `This message confirms ${domain.hostname} can send mail through Brevo.`,
      hostname: domain.hostname,
    });
    if (!sent) return NextResponse.json({ error: `Create a mailbox on ${domain.hostname} to send the test from.` }, { status: 400 });
    return NextResponse.json({ ok: true, to: user.email });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Brevo test send failed" }, { status: 502 });
  }
}
