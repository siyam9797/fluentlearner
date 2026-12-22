/** Admin: send one WhatsApp message each to the selected leads (free text inside 24h, or an approved template). */
import AdminSelect from "@/components/AdminSelect";
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { salesField, salesLabel } from "@/components/salesUi";
import { trpc } from "@/lib/trpc";

const SKIP_LABEL: Record<string, string> = {
  INVALID_NUMBER: "Invalid number",
  DUPLICATE_NUMBER: "Duplicate number",
  NO_CONSENT: "No consent",
  OPTED_OUT: "Opted out",
  OUTSIDE_24H_WINDOW: "Outside 24h window",
  UNAUTHORIZED_LEAD: "Not allowed",
  LEAD_NOT_FOUND: "Lead not found",
};

export default function WhatsAppSendModal({
  leadIds,
  onClose,
  onSent,
}: {
  leadIds: number[];
  onClose: () => void;
  onSent: () => void;
}) {
  // One key per opened dialog: pressing Send twice cannot message people twice.
  const key = useMemo(() => crypto.randomUUID(), []);
  const { data, isLoading } = trpc.sales.whatsappStatus.useQuery();
  const [mode, setMode] = useState<"TEXT" | "TEMPLATE">("TEXT");
  const [body, setBody] = useState("Assalamu Alaikum {name}, ");
  const [templateId, setTemplateId] = useState("");
  const [fallbackId, setFallbackId] = useState("");
  const [params, setParams] = useState({ demoTime: "", classLink: "" });
  const send = trpc.sales.whatsappSend.useMutation({
    onSuccess: () => onSent(),
    onError: e => toast.error(e.message),
  });
  const result = send.data;
  const templates = data?.templates ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Send WhatsApp message"
    >
      <div className="max-h-[92vh] w-full max-w-[600px] overflow-y-auto rounded-t-[20px] bg-[var(--admin-background)] p-6 sm:rounded-[var(--radius-card)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-[var(--admin-heading)]">
            WhatsApp to {leadIds.length} lead{leadIds.length > 1 ? "s" : ""}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="admin-icon-button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {isLoading ? (
          <p className="py-8 text-center text-sm text-[var(--admin-body)]">
            Loading…
          </p>
        ) : !data?.configured ? (
          <p className="py-6 text-sm text-[var(--admin-body)]">
            WhatsApp is not set up on the server yet. Add the WhatsApp settings
            (phone number ID and access token) and restart, then this works.
          </p>
        ) : result ? (
          <div>
            <p className="text-sm text-[var(--admin-heading)]">
              {result.acceptedCount} accepted · {result.skippedCount} skipped ·{" "}
              {result.failedCount} failed
            </p>
            <p className="mt-1 text-xs text-[var(--admin-body)]">
              Delivered and read ticks arrive from WhatsApp a little later. See
              the WhatsApp tab.
            </p>
            <ul className="mt-4 max-h-64 divide-y divide-[var(--admin-border)] overflow-y-auto text-sm">
              {result.recipients
                .filter(r => r.status === "SKIPPED" || r.status === "FAILED")
                .map(r => (
                  <li key={r.id} className="py-2">
                    {r.leadName || r.externalLeadId || `Lead ${r.leadId}`} ·{" "}
                    <span className="text-[var(--admin-failed)]">
                      {r.status === "SKIPPED"
                        ? SKIP_LABEL[r.skipReason ?? ""] || r.skipReason
                        : r.errorMessage}
                    </span>
                  </li>
                ))}
            </ul>
            <button
              className="admin-primary-button mt-5 w-full justify-center"
              onClick={onClose}
            >
              Done
            </button>
          </div>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={e => {
              e.preventDefault();
              send.mutate({
                leadIds,
                idempotencyKey: key,
                mode,
                messageBody: mode === "TEXT" ? body : null,
                templateId: mode === "TEMPLATE" ? Number(templateId) : null,
                fallbackTemplateId:
                  mode === "TEXT" && fallbackId ? Number(fallbackId) : null,
                templateParams: {
                  ...(params.demoTime ? { demoTime: params.demoTime } : {}),
                  ...(params.classLink ? { classLink: params.classLink } : {}),
                },
              });
            }}
          >
            <div className="flex gap-1">
              {(["TEXT", "TEMPLATE"] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium ${mode === m ? "bg-[var(--admin-heading)] text-[var(--admin-background)]" : "text-[var(--admin-body)]"}`}
                >
                  {m === "TEXT" ? "Message" : "Approved template"}
                </button>
              ))}
            </div>
            {mode === "TEXT" ? (
              <>
                <label className={salesLabel}>
                  Message
                  <textarea
                    required
                    rows={5}
                    className={salesField}
                    value={body}
                    onChange={e => setBody(e.target.value)}
                  />
                  <span className="mt-1 block text-xs font-normal text-[var(--admin-body)]">
                    Use {"{name}"}, {"{course}"}, {"{batch}"}. WhatsApp only
                    allows free text to people who messaged you in the last 24
                    hours.
                  </span>
                </label>
                <label className={salesLabel}>
                  For everyone else, send this template instead
                  <AdminSelect
                    className="mt-2"
                    value={fallbackId}
                    onChange={e => setFallbackId(e.target.value)}
                  >
                    <option value="">Skip them</option>
                    {templates.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.displayName}
                      </option>
                    ))}
                  </AdminSelect>
                </label>
              </>
            ) : (
              <label className={salesLabel}>
                Template
                <AdminSelect
                  className="mt-2"
                  value={templateId}
                  onChange={e => setTemplateId(e.target.value)}
                >
                  <option value="">Choose a template</option>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.displayName} ({t.category.toLowerCase()})
                    </option>
                  ))}
                </AdminSelect>
                {templateId && (
                  <span className="mt-2 block rounded-[var(--radius-control)] bg-[var(--admin-card)] p-3 text-xs font-normal text-[var(--admin-body)]">
                    {
                      templates.find(t => t.id === Number(templateId))
                        ?.bodyPreview
                    }
                  </span>
                )}
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={salesLabel}>
                Demo time (if used)
                <input
                  className={salesField}
                  value={params.demoTime}
                  onChange={e =>
                    setParams({ ...params, demoTime: e.target.value })
                  }
                />
              </label>
              <label className={salesLabel}>
                Class link (if used)
                <input
                  className={salesField}
                  value={params.classLink}
                  onChange={e =>
                    setParams({ ...params, classLink: e.target.value })
                  }
                />
              </label>
            </div>
            <p className="text-xs text-[var(--admin-body)]">
              People who opted out, have no consent, or have an invalid or
              duplicate number are skipped automatically.
            </p>
            <button
              className="admin-primary-button justify-center"
              disabled={send.isPending || (mode === "TEMPLATE" && !templateId)}
            >
              {send.isPending ? "Sending…" : `Send to ${leadIds.length}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
