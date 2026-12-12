"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import { postJson } from "./api";
import { StatusRow } from "./status-row";

type SenderDomain = { domain_name: string; authenticated: boolean; verified: boolean };
type BrevoResponse = { keyConfigured?: boolean; source?: "settings" | "environment" | null; senderDomain?: SenderDomain | null; error?: string };

export default function BrevoSendingConfig({ domainId, onStatus }: { domainId: string; onStatus?: (status: string | null) => void }) {
  const { t } = useLanguage();
  const [keyConfigured, setKeyConfigured] = useState<boolean | null>(null);
  const [source, setSource] = useState<BrevoResponse["source"]>(null);
  const [senderDomain, setSenderDomain] = useState<SenderDomain | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "test" | "remove" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await authFetch(`/api/domains/${domainId}/brevo`, { cache: "no-store" });
      const data = await response.json() as BrevoResponse;
      if (!response.ok) throw new Error(data.error ?? t("brevo.unreachable"));
      setKeyConfigured(data.keyConfigured ?? false);
      setSource(data.source ?? null);
      setSenderDomain(data.senderDomain ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("brevo.unreachable"));
      setKeyConfigured(null);
      setSenderDomain(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [domainId]);

  const verified = !!senderDomain?.authenticated && !!senderDomain?.verified;
  useEffect(() => {
    if (!loading) onStatus?.(keyConfigured === false ? "no_key" : keyConfigured && verified ? "verified" : keyConfigured ? "pending" : null);
  }, [loading, keyConfigured, verified, onStatus]);

  async function save() {
    setBusy("save");
    setError("");
    setNotice("");
    try {
      await postJson("/api/admin/brevo-key", "PUT", { apiKey });
      setApiKey("");
      setEditing(false);
      await load();
      setNotice(t("brevo.keySaved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("domains.requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm(t("brevo.removeConfirm"))) return;
    setBusy("remove");
    setError("");
    setNotice("");
    try {
      await postJson("/api/admin/brevo-key", "DELETE", {});
      setKeyConfigured(false);
      setSource(null);
      setSenderDomain(null);
      setNotice("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("domains.requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy("test");
    setError("");
    setNotice("");
    try {
      const result = await postJson<{ to: string }>(`/api/domains/${domainId}/brevo`, "POST", { action: "test" });
      setNotice(t("brevo.testSent", { to: result.to }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("domains.requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <StatusRow
        ok={!!keyConfigured && !editing}
        title={t("brevo.key")}
        hint={t("brevo.keyHint")}
        action={keyConfigured && !editing ? (
          <>
            <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null} onClick={() => setEditing(true)}>{t("resend.replace")}</Button>
            {source === "settings" && <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null} onClick={() => void remove()}>{t("resend.remove")}</Button>}
          </>
        ) : undefined}
      >
        {keyConfigured && !editing ? t("brevo.keySaved") : (
          <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            <Input type="password" autoComplete="off" aria-label={t("brevo.key")} placeholder="xkeysib-..." value={apiKey} onChange={(event) => setApiKey(event.target.value)} className="max-w-xs bg-white" />
            <Button type="submit" size="sm" disabled={!apiKey.trim() || busy !== null}>{busy === "save" ? t("domains.checking") : t("brevo.saveKey")}</Button>
            {editing && <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => { setEditing(false); setApiKey(""); }}>{t("common.cancel")}</Button>}
          </form>
        )}
      </StatusRow>
      {(!keyConfigured || editing) && <p className="px-1 text-xs text-neutral-500">{t("brevo.keyInstructions")}</p>}

      {keyConfigured && (
        <StatusRow
          ok={verified}
          title={t("brevo.domain")}
          hint={t("brevo.domainHint")}
          action={verified ? <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null} onClick={() => void sendTest()}>{busy === "test" ? t("brevo.sending") : t("brevo.sendTest")}</Button> : undefined}
        >
          {loading ? t("domains.checking") : verified ? t("brevo.verified") : senderDomain ? t("brevo.notVerified") : t("brevo.domainMissing")}
        </StatusRow>
      )}
      {notice && <p role="status" className="text-xs text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
