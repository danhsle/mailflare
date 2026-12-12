export type BrevoSenderDomain = {
  domain_name: string;
  authenticated: boolean;
  verified: boolean;
};

const BREVO_API = "https://api.brevo.com/v3";

async function brevoRequest<T>(apiKey: string, path: string): Promise<T> {
  const response = await fetch(`${BREVO_API}${path}`, {
    headers: { "api-key": apiKey, Accept: "application/json" },
  });
  const body = await response.json().catch(() => null) as { message?: string; code?: string } | null;
  if (!response.ok) {
    throw new Error(`Brevo: ${body?.message ?? body?.code ?? `request failed (${response.status})`}`);
  }
  return body as T;
}

/** Validates the key against Brevo's account endpoint without sending a message. */
export async function checkBrevoKey(apiKey: string): Promise<boolean> {
  const response = await fetch(`${BREVO_API}/account`, {
    headers: { "api-key": apiKey, Accept: "application/json" },
  });
  return response.ok;
}

/** Returns the sender-domain authentication state shown in the Brevo account. */
export async function getBrevoSenderDomain(apiKey: string, hostname: string): Promise<BrevoSenderDomain | null> {
  const result = await brevoRequest<{ domains?: BrevoSenderDomain[] }>(apiKey, "/senders/domains");
  return result.domains?.find((domain) => domain.domain_name.toLowerCase() === hostname.toLowerCase()) ?? null;
}
