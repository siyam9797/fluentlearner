"use client";

import { ChangeEvent, useEffect, useState } from "react";
import {
  CreditCard,
  LockKeyhole,
  Megaphone,
  Monitor,
  Palette,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  canManageContent,
  canManageMarketing,
  canManageUsers,
} from "@shared/roles";
import AdminSelect from "@/components/AdminSelect";
import { trpc } from "@/lib/trpc";
import { fileToBase64 } from "@/lib/fileToBase64";
import { toast } from "sonner";
import AdminPageHeader from "@/components/AdminPageHeader";
import {
  loadStoredAdminAppearance,
  saveStoredAdminAppearance,
  saveAdminMode,
} from "@/lib/adminAppearance";
import AdminImageUploader from "@/components/AdminImageUploader";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { Switch } from "@/components/ui/switch";
import { META_DATASET_ID } from "@shared/meta";

type SettingsTab =
  "branding" | "appearance" | "payments" | "marketing" | "security" | "ai";

function MetaTrackingSettings() {
  const utils = trpc.useUtils();
  const status = trpc.metaSettings.status.useQuery();
  const [form, setForm] = useState({
    enabled: true,
    datasetId: META_DATASET_ID,
    capiEnabled: true,
    accessToken: "",
    clearAccessToken: false,
    testEventCode: "",
  });
  useEffect(() => {
    if (!status.data) return;
    setForm(current => ({
      ...current,
      enabled: status.data.enabled,
      datasetId: status.data.datasetId,
      capiEnabled: status.data.capiEnabled,
      testEventCode: status.data.testEventCode,
    }));
  }, [status.data]);
  const save = trpc.metaSettings.save.useMutation({
    onSuccess: async () => {
      setForm(current => ({
        ...current,
        accessToken: "",
        clearAccessToken: false,
      }));
      await utils.metaSettings.status.invalidate();
      toast.success(
        "Meta tracking settings saved. Reload the public site to see changes."
      );
    },
    onError: error => toast.error(error.message),
  });
  const field =
    "mt-2 h-11 w-full border border-[#d9d9d9] px-3.5 text-sm outline-none focus:border-[#c76f42]";
  return (
    <section>
      <h2 className="font-display text-xl font-bold text-[#30363d]">
        Meta Pixel & Conversions API
      </h2>
      <p className="mb-8 mt-1 text-sm text-[#747d87]">
        Track public page views and confirmed online purchases for Meta ads.
      </p>
      {status.isLoading ? (
        <p className="text-sm text-[#747d87]">Loading tracking settings…</p>
      ) : status.error ? (
        <p className="text-sm text-brand-red">{status.error.message}</p>
      ) : (
        <form
          className="space-y-7"
          onSubmit={event => {
            event.preventDefault();
            save.mutate(form);
          }}
        >
          <label className="flex items-center justify-between gap-4 text-sm text-[#30363d]">
            <span>
              <strong className="block font-medium">Meta Pixel</strong>
              <span className="mt-1 block text-xs text-[#747d87]">
                Sends PageView and Purchase events from visitors&apos; browsers.
              </span>
            </span>
            <Switch
              checked={form.enabled}
              onCheckedChange={enabled =>
                setForm(current => ({ ...current, enabled }))
              }
            />
          </label>
          <label className="block text-xs font-medium text-[#30363d]">
            Dataset ID
            <input
              inputMode="numeric"
              value={form.datasetId}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  datasetId: event.target.value,
                }))
              }
              className={field}
            />
          </label>
          <div className="border-t border-[#dedede] pt-7">
            <label className="flex items-center justify-between gap-4 text-sm text-[#30363d]">
              <span>
                <strong className="block font-medium">Conversions API</strong>
                <span className="mt-1 block text-xs text-[#747d87]">
                  Sends public page views and confirmed purchases from the
                  server. Requires an access token.
                </span>
              </span>
              <Switch
                checked={form.capiEnabled}
                onCheckedChange={capiEnabled =>
                  setForm(current => ({ ...current, capiEnabled }))
                }
              />
            </label>
            <p className="mt-3 text-xs text-[#747d87]">
              {status.data?.hasAccessToken
                ? `Token saved (${status.data.tokenSource}${status.data.tokenHint ? `, ${status.data.tokenHint}` : ""}). Leave the field blank to keep it.`
                : "No access token is saved."}
            </p>
            <label className="mt-5 block text-xs font-medium text-[#30363d]">
              {status.data?.hasAccessToken
                ? "Replace access token"
                : "Access token"}
              <input
                type="password"
                value={form.accessToken}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    accessToken: event.target.value,
                    clearAccessToken: false,
                  }))
                }
                autoComplete="off"
                spellCheck={false}
                className={`${field} font-mono`}
              />
            </label>
            {status.data?.hasAccessToken && (
              <label className="mt-3 flex items-center gap-2 text-xs text-[#30363d]">
                <input
                  type="checkbox"
                  checked={form.clearAccessToken}
                  onChange={event =>
                    setForm(current => ({
                      ...current,
                      clearAccessToken: event.target.checked,
                      accessToken: "",
                    }))
                  }
                />
                Remove the current token when saving
              </label>
            )}
          </div>
          <label className="block text-xs font-medium text-[#30363d]">
            Test event code
            <input
              value={form.testEventCode}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  testEventCode: event.target.value,
                }))
              }
              placeholder="Leave blank for real events"
              autoComplete="off"
              spellCheck={false}
              className={field}
            />
            <span className="mt-2 block font-normal text-[#747d87]">
              Use this only while checking Events Manager → Test Events. Clear
              it before running ads.
            </span>
          </label>
          <button
            type="submit"
            disabled={
              save.isPending || !/^\d{5,30}$/.test(form.datasetId.trim())
            }
            className="admin-button admin-button-primary min-w-42"
          >
            {save.isPending ? "Saving…" : "Save Meta tracking"}
          </button>
        </form>
      )}
    </section>
  );
}

/** Admin / Super Admin: bKash checkout credentials for online payment on the v2 enroll page. */
function OnlinePaymentSettings() {
  const utils = trpc.useUtils();
  const status = trpc.paymentGateway.status.useQuery();
  const [form, setForm] = useState({
    mode: "sandbox" as "sandbox" | "live",
    username: "",
    password: "",
    appKey: "",
    appSecret: "",
  });
  useEffect(() => {
    if (!status.data) return;
    setForm(current => ({
      ...current,
      mode: status.data.mode,
      username: status.data.username,
    }));
  }, [status.data]);
  const save = trpc.paymentGateway.save.useMutation({
    onSuccess: async () => {
      setForm(current => ({
        ...current,
        password: "",
        appKey: "",
        appSecret: "",
      }));
      await utils.paymentGateway.status.invalidate();
      utils.payments.available.invalidate();
      toast.success(
        status.data?.enabled === false
          ? "Saved. bKash payments are off."
          : "Credentials checked with bKash and saved."
      );
    },
    onError: error => toast.error(error.message),
  });
  const setEnabled = trpc.paymentGateway.setEnabled.useMutation({
    onMutate: async ({ enabled }) => {
      await utils.paymentGateway.status.cancel();
      const previous = utils.paymentGateway.status.getData();
      utils.paymentGateway.status.setData(undefined, current =>
        current ? { ...current, enabled } : current
      );
      return { previous };
    },
    onSuccess: (_result, { enabled }) =>
      toast.success(
        enabled ? "bKash payments turned on." : "bKash payments turned off."
      ),
    onError: (error, _input, context) => {
      utils.paymentGateway.status.setData(undefined, context?.previous);
      toast.error(error.message);
    },
    onSettled: () => {
      utils.paymentGateway.status.invalidate();
      utils.payments.available.invalidate();
    },
  });
  const data = status.data;
  const field =
    "mt-2 h-11 w-full border border-[#d9d9d9] px-3.5 text-sm outline-none focus:border-[#c76f42]";
  const secret = (
    key: "password" | "appKey" | "appSecret",
    label: string,
    saved: boolean
  ) => (
    <label className="block text-xs font-medium text-[#30363d]">
      {label}
      <input
        type="password"
        value={form[key]}
        onChange={event =>
          setForm(current => ({ ...current, [key]: event.target.value }))
        }
        placeholder={saved ? "Saved — leave blank to keep" : ""}
        autoComplete="off"
        spellCheck={false}
        className={`${field} font-mono`}
      />
    </label>
  );

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-[#30363d]">bKash</h2>
      <p className="mb-8 mt-1 text-sm text-[#747d87]">
        Online payment on the new website&apos;s enroll page: students pay and
        are enrolled straight away. Bank and manual methods stay under Payments.
      </p>
      <div className="border-y border-[#dedede] py-5 text-sm text-[#30363d]">
        <strong className="block font-medium">Status</strong>
        <span className="mt-1 block text-xs text-[#747d87]">
          {status.isLoading
            ? "Checking…"
            : data?.active
              ? data.source === "environment"
                ? "On — using the server's BKASH_* settings. Saving here replaces them."
                : `On — ${data.mode === "live" ? "Live" : "Sandbox"} mode${data.appKeyHint ? `, app key ${data.appKeyHint}` : ""}.`
              : data && !data.enabled
                ? "Off — turned off here."
                : "Off — no bKash credentials are set."}
        </span>
      </div>
      <form
        className="mt-8 space-y-5"
        onSubmit={event => {
          event.preventDefault();
          save.mutate(form);
        }}
      >
        <label className="flex items-center justify-between gap-4 text-sm text-[#30363d]">
          <span>
            <strong className="block font-medium">Accept bKash payments</strong>
            <span className="mt-1 block text-xs text-[#747d87]">
              When off, the enroll page hides online payment.
            </span>
          </span>
          <Switch
            checked={data?.enabled ?? true}
            disabled={!data || setEnabled.isPending}
            onCheckedChange={enabled => setEnabled.mutate({ enabled })}
          />
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-xs font-medium text-[#30363d]">
            Mode
            <div className="mt-2">
              <AdminSelect
                value={form.mode}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    mode: event.target.value as "sandbox" | "live",
                  }))
                }
              >
                <option value="sandbox">Sandbox (testing)</option>
                <option value="live">Live (real payments)</option>
              </AdminSelect>
            </div>
          </label>
          <label className="block text-xs font-medium text-[#30363d]">
            Username
            <input
              value={form.username}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  username: event.target.value,
                }))
              }
              autoComplete="off"
              spellCheck={false}
              className={field}
            />
          </label>
          {secret("password", "Password", !!data?.hasPassword)}
          {secret("appKey", "App key", !!data?.appKeyHint)}
          {secret("appSecret", "App secret", !!data?.hasAppSecret)}
        </div>
        <p className="text-xs text-[#747d87]">
          From your bKash merchant (PGW) account. The credentials are checked
          with bKash before they&apos;re saved, and are never shown again.
        </p>
        <button
          type="submit"
          disabled={!form.username.trim() || save.isPending}
          className="admin-button admin-button-primary min-w-42"
        >
          {save.isPending ? "Checking with bKash…" : "Save online payment"}
        </button>
      </form>
    </section>
  );
}

/** Admin / Super Admin: SSLCommerz store for Nagad, Rocket and card payments on the v2 enroll page. */
function SslcommerzSettings() {
  const utils = trpc.useUtils();
  const status = trpc.paymentGateway.sslcommerzStatus.useQuery();
  const [form, setForm] = useState({
    enabled: true,
    mode: "sandbox" as "sandbox" | "live",
    storeId: "",
    storePassword: "",
  });
  useEffect(() => {
    if (!status.data) return;
    setForm(current => ({
      ...current,
      enabled: status.data.enabled,
      mode: status.data.mode,
      storeId: status.data.storeId,
    }));
  }, [status.data]);
  const save = trpc.paymentGateway.sslcommerzSave.useMutation({
    onSuccess: async () => {
      setForm(current => ({ ...current, storePassword: "" }));
      await utils.paymentGateway.sslcommerzStatus.invalidate();
      utils.payments.available.invalidate();
      toast.success(
        form.enabled
          ? "Store checked with SSLCommerz and saved."
          : "Saved. Nagad / Rocket / card payment is off."
      );
    },
    onError: error => toast.error(error.message),
  });
  const data = status.data;
  const field =
    "mt-2 h-11 w-full border border-[#d9d9d9] px-3.5 text-sm outline-none focus:border-[#c76f42]";

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-[#30363d]">
        Nagad, Rocket and cards (SSLCommerz)
      </h2>
      <p className="mb-8 mt-1 text-sm text-[#747d87]">
        A second button on the enroll page opens SSLCommerz&apos;s checkout,
        where students pay with Nagad, Rocket, a card or internet banking.
      </p>
      <div className="border-y border-[#dedede] py-5 text-sm text-[#30363d]">
        <strong className="block font-medium">Status</strong>
        <span className="mt-1 block text-xs text-[#747d87]">
          {status.isLoading
            ? "Checking…"
            : data?.active
              ? data.source === "environment"
                ? "On — using the server's SSLCOMMERZ_* settings. Saving here replaces them."
                : `On — ${data.mode === "live" ? "Live" : "Sandbox"} mode, store ${data.storeId}.`
              : data?.source === "settings" && !data.enabled
                ? "Off — turned off here."
                : "Off — no SSLCommerz store is set."}
        </span>
      </div>
      <form
        className="mt-8 space-y-5"
        onSubmit={event => {
          event.preventDefault();
          save.mutate(form);
        }}
      >
        <label className="flex items-center justify-between gap-4 text-sm text-[#30363d]">
          <span>
            <strong className="block font-medium">
              Accept Nagad, Rocket and cards
            </strong>
            <span className="mt-1 block text-xs text-[#747d87]">
              When off, the enroll page hides this button.
            </span>
          </span>
          <Switch
            checked={form.enabled}
            onCheckedChange={enabled =>
              setForm(current => ({ ...current, enabled }))
            }
          />
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-xs font-medium text-[#30363d]">
            Mode
            <div className="mt-2">
              <AdminSelect
                value={form.mode}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    mode: event.target.value as "sandbox" | "live",
                  }))
                }
              >
                <option value="sandbox">Sandbox (testing)</option>
                <option value="live">Live (real payments)</option>
              </AdminSelect>
            </div>
          </label>
          <label className="block text-xs font-medium text-[#30363d]">
            Store ID
            <input
              value={form.storeId}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  storeId: event.target.value,
                }))
              }
              autoComplete="off"
              spellCheck={false}
              className={field}
            />
          </label>
          <label className="block text-xs font-medium text-[#30363d]">
            Store password
            <input
              type="password"
              value={form.storePassword}
              onChange={event =>
                setForm(current => ({
                  ...current,
                  storePassword: event.target.value,
                }))
              }
              placeholder={
                data?.hasStorePassword ? "Saved — leave blank to keep" : ""
              }
              autoComplete="off"
              spellCheck={false}
              className={`${field} font-mono`}
            />
          </label>
        </div>
        <p className="text-xs text-[#747d87]">
          From your SSLCommerz merchant panel (a free sandbox store is available
          at developer.sslcommerz.com). The store is checked with SSLCommerz
          before it&apos;s saved, and the password is never shown again.
        </p>
        <button
          type="submit"
          disabled={!form.storeId.trim() || save.isPending}
          className="admin-button admin-button-primary min-w-42"
        >
          {save.isPending ? "Checking with SSLCommerz…" : "Save SSLCommerz"}
        </button>
      </form>
    </section>
  );
}

/** Super Admin: which AI marks Writing and Speaking, and the keys it needs. */
function AiSettings() {
  const utils = trpc.useUtils();
  const status = trpc.aiSettings.status.useQuery();
  const models = trpc.aiSettings.geminiModels.useQuery(undefined, {
    enabled: !!status.data?.gemini.hint,
  });
  const [apiKey, setApiKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const refresh = async () => {
    await utils.aiSettings.invalidate();
    utils.mockTests.aiAvailable.invalidate();
  };
  const onError = (error: { message: string }) => toast.error(error.message);
  const saveKey = trpc.aiSettings.saveKey.useMutation({
    onSuccess: async () => {
      setApiKey("");
      await refresh();
      toast.success("API key checked and saved.");
    },
    onError,
  });
  const clearKey = trpc.aiSettings.clearKey.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("API key removed.");
    },
    onError,
  });
  const saveGemini = trpc.aiSettings.saveGeminiKey.useMutation({
    onSuccess: async ({ model }) => {
      setGeminiKey("");
      await refresh();
      if (model) toast.success(`Gemini key saved. Using ${model}.`);
      else
        toast.warning(
          "Gemini key saved, but no model worked yet. Choose one below."
        );
    },
    onError,
  });
  const setModel = trpc.aiSettings.setGeminiModel.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Model works and is selected.");
    },
    onError,
  });
  const clearGemini = trpc.aiSettings.clearGeminiKey.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Gemini key removed.");
    },
    onError,
  });
  const setProvider = trpc.aiSettings.setProvider.useMutation({
    onSuccess: refresh,
    onError,
  });
  const source = status.data?.source ?? null;
  const gemini = status.data?.gemini;
  const provider = status.data?.provider ?? null;
  const field =
    "mt-2 h-11 w-full border border-[#d9d9d9] px-3.5 font-mono text-sm outline-none focus:border-[#c76f42]";

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-[#30363d]">
        AI marking
      </h2>
      <p className="mb-8 mt-1 text-sm text-[#747d87]">
        AI marks Writing and Speaking attempts with IELTS band scores and
        feedback. Set up Gemini (has a free tier) or Anthropic Claude (paid).
      </p>
      <div className="border-y border-[#dedede] py-5 text-sm text-[#30363d]">
        <strong className="block font-medium">Status</strong>
        <span className="mt-1 block text-xs text-[#747d87]">
          {status.isLoading
            ? "Checking…"
            : provider === "gemini"
              ? `On — Gemini (${gemini?.model}) is marking.`
              : provider === "anthropic"
                ? "On — Anthropic Claude is marking."
                : "Off — add a Gemini or Anthropic key below."}
        </span>
        {gemini?.hint && source && (
          <label className="mt-4 block text-xs font-medium">
            Marks with
            <select
              value={provider ?? ""}
              onChange={event =>
                setProvider.mutate({
                  provider: event.target.value as "anthropic" | "gemini",
                })
              }
              className="mt-2 block h-11 w-full border border-[#d9d9d9] px-3 text-sm"
            >
              <option value="gemini">Gemini</option>
              <option value="anthropic">Anthropic Claude</option>
            </select>
          </label>
        )}
      </div>

      <form
        className="mt-8"
        onSubmit={event => {
          event.preventDefault();
          if (geminiKey.trim()) saveGemini.mutate({ apiKey: geminiKey.trim() });
        }}
      >
        <h3 className="text-sm font-bold text-[#30363d]">Google Gemini</h3>
        <label className="mt-3 block text-xs font-medium text-[#30363d]">
          {gemini?.hint ? `Replace API key (${gemini.hint})` : "Gemini API key"}
          <input
            type="password"
            value={geminiKey}
            onChange={event => setGeminiKey(event.target.value)}
            placeholder="AIza…"
            autoComplete="off"
            spellCheck={false}
            className={field}
          />
        </label>
        <p className="mt-2 text-xs text-[#747d87]">
          Create a free key at aistudio.google.com. It is checked before it is
          saved and never shown again. On the free tier Google may use the
          submitted text to improve its products, so students' answers are not
          private.
        </p>
        {gemini?.hint && (
          <label className="mt-4 block text-xs font-medium text-[#30363d]">
            Model
            <select
              value={gemini.model ?? ""}
              disabled={setModel.isPending}
              onChange={event =>
                event.target.value &&
                setModel.mutate({ model: event.target.value })
              }
              className="mt-2 block h-11 w-full border border-[#d9d9d9] px-3 text-sm"
            >
              <option value="">
                {gemini.model ? gemini.model : "Choose a model…"}
              </option>
              {(models.data ?? [])
                .filter(name => name !== gemini.model)
                .map(name => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
            </select>
            <span className="mt-2 block text-xs font-normal text-[#747d87]">
              A model is tested with a small request when chosen. If it says the
              free limit is reached, pick another model.
            </span>
          </label>
        )}
        <div className="flex flex-wrap gap-3 pt-6">
          <button
            type="submit"
            disabled={!geminiKey.trim() || saveGemini.isPending}
            className="admin-button admin-button-primary min-w-42"
          >
            {saveGemini.isPending ? "Checking…" : "Save Gemini key"}
          </button>
          {gemini?.hint && (
            <button
              type="button"
              disabled={clearGemini.isPending}
              onClick={() =>
                confirm("Remove the saved Gemini key?") && clearGemini.mutate()
              }
              className="admin-button admin-button-secondary min-w-42"
            >
              Remove key
            </button>
          )}
        </div>
      </form>

      <form
        className="mt-12 border-t border-[#dedede] pt-8"
        onSubmit={event => {
          event.preventDefault();
          if (apiKey.trim()) saveKey.mutate({ apiKey: apiKey.trim() });
        }}
      >
        <h3 className="text-sm font-bold text-[#30363d]">Anthropic Claude</h3>
        <p className="mt-1 text-xs text-[#747d87]">
          {status.isLoading
            ? "Checking…"
            : source === "settings"
              ? `Key saved here (${status.data?.hint}).`
              : source === "environment"
                ? `Using the server's ANTHROPIC_API_KEY (${status.data?.hint}). A key saved here replaces it.`
                : "No key set. Paid, per use."}
        </p>
        <label className="mt-3 block text-xs font-medium text-[#30363d]">
          {source === "settings" ? "Replace API key" : "Anthropic API key"}
          <input
            type="password"
            value={apiKey}
            onChange={event => setApiKey(event.target.value)}
            placeholder="sk-ant-…"
            autoComplete="off"
            spellCheck={false}
            className={field}
          />
        </label>
        <p className="mt-2 text-xs text-[#747d87]">
          Create one at console.anthropic.com. The key is checked with Anthropic
          before it's saved, and it's never shown again after saving.
        </p>
        <div className="flex flex-wrap gap-3 pt-6">
          <button
            type="submit"
            disabled={!apiKey.trim() || saveKey.isPending}
            className="admin-button admin-button-primary min-w-42"
          >
            {saveKey.isPending ? "Checking…" : "Save API key"}
          </button>
          {source === "settings" && (
            <button
              type="button"
              disabled={clearKey.isPending}
              onClick={() =>
                confirm(
                  "Remove the saved API key? Anthropic marking stops unless the server has its own key."
                ) && clearKey.mutate()
              }
              className="admin-button admin-button-secondary min-w-42"
            >
              Remove key
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
type Branding = {
  logo_light: string;
  logo_dark: string;
  favicon: string;
  page_title: string;
  site_tagline: string;
  share_image: string;
};
type PaletteKey =
  | "primary"
  | "secondary"
  | "heading"
  | "body"
  | "placeholder"
  | "border"
  | "card_bg"
  | "background"
  | "success"
  | "failed"
  | "warning"
  | "info";
type Appearance = {
  darkMode: boolean;
  light: Record<PaletteKey, string>;
  dark: Record<PaletteKey, string>;
};
// What the site uses until something else is saved, so Branding shows the live logos and favicon.
const emptyBranding: Branding = {
  logo_light: "/logo.svg",
  logo_dark: "/logo-white.svg",
  favicon: "/favicon.jpg",
  page_title: "FluentLearner - IELTS Coaching Platform",
  site_tagline: "Learn English with confidence.",
  share_image: "/og-default.jpg",
};
const settingMeta: Record<keyof Branding, { label: string; type: string }> = {
  logo_light: { label: "Logo (light)", type: "image" },
  logo_dark: { label: "Logo (dark)", type: "image" },
  favicon: { label: "Favicon", type: "image" },
  page_title: { label: "Page title", type: "text" },
  site_tagline: { label: "Tagline", type: "text" },
  share_image: { label: "Social share image", type: "image" },
};
const paletteRows: {
  key: PaletteKey;
  label: string;
  description: string;
  status?: boolean;
}[] = [
  { key: "primary", label: "Primary", description: "Actions and accents" },
  { key: "secondary", label: "Secondary", description: "Text on primary" },
  { key: "heading", label: "Heading", description: "Titles and headings" },
  { key: "body", label: "Body", description: "Paragraph and label text" },
  {
    key: "placeholder",
    label: "Placeholder",
    description: "Form placeholder text",
  },
  { key: "border", label: "Border", description: "Dividers and inputs" },
  { key: "card_bg", label: "Card BG", description: "Cards and shaded areas" },
  {
    key: "background",
    label: "Background",
    description: "Admin, Student, and Website V2 page background",
  },
  {
    key: "success",
    label: "Success",
    description: "Published and completed",
    status: true,
  },
  {
    key: "failed",
    label: "Failed",
    description: "Errors and failures",
    status: true,
  },
  {
    key: "warning",
    label: "Warning",
    description: "Drafts and attention",
    status: true,
  },
  { key: "info", label: "Info", description: "New and unread", status: true },
];
const defaultAppearance: Appearance = {
  darkMode: false,
  light: {
    primary: "#C07F50",
    secondary: "#FFFFFF",
    heading: "#1E272E",
    body: "#646F79",
    placeholder: "#9AA5AF",
    border: "#E0E0E0",
    card_bg: "#FFFFFF",
    background: "#F8F7EC",
    success: "#2E7D32",
    failed: "#C62828",
    warning: "#ED6C02",
    info: "#1976D2",
  },
  dark: {
    primary: "#E0A978",
    secondary: "#1E272E",
    heading: "#F5F1EC",
    body: "#B7BEC4",
    placeholder: "#6B7580",
    border: "#33393F",
    card_bg: "#20262B",
    background: "#14181B",
    success: "#4CAF50",
    failed: "#EF5350",
    warning: "#FFA726",
    info: "#42A5F5",
  },
};
function loadLocalAppearance(): Appearance | null {
  return loadStoredAdminAppearance();
}

function saveLocalAppearance(appearance: Appearance) {
  saveStoredAdminAppearance(appearance);
}

function ColorCell({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex cursor-pointer flex-col items-center gap-2">
      <span className="relative grid h-11 w-11 place-items-center rounded-full border border-[#dedede] bg-white">
        <span
          className="h-8 w-8 rounded-full"
          style={{ backgroundColor: value }}
        />
      </span>
      <span className="font-mono text-xs uppercase text-[#747d87]">
        {value}
      </span>
      <input
        type="color"
        value={value}
        onChange={event => onChange(event.target.value.toUpperCase())}
        className="sr-only"
      />
    </label>
  );
}

function UploadField({
  label,
  value,
  recommendation,
  onChange,
  dark,
}: {
  label: string;
  value: string;
  recommendation: string;
  onChange: (value: string) => void;
  dark?: boolean;
}) {
  const upload = trpc.upload.image.useMutation();
  // Upload the file and keep its URL: an inline data URL is too big for a setting and would be
  // sent to every visitor with the site settings.
  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/"))
      return toast.error("Please choose an image file.");
    if (file.size > 5 * 1024 * 1024)
      return toast.error("Images must be smaller than 5MB.");
    try {
      const { url } = await upload.mutateAsync({
        base64: await fileToBase64(file),
        filename: file.name,
        contentType: file.type,
      });
      onChange(url);
    } catch {
      toast.error("The image could not be uploaded.");
    }
  };
  return (
    <div>
      <label className="mb-2.5 block text-sm font-medium text-[#30363d]">
        {label}
      </label>
      <AdminImageUploader
        value={value}
        label={label}
        recommendation={recommendation}
        onChange={selectFile}
        uploading={upload.isPending}
        dark={dark}
        fit="contain"
        onMediaSelect={onChange}
        onRemove={() => onChange("")}
      />
    </div>
  );
}

export default function AdminSiteSettings() {
  const [tab, setTab] = useState<SettingsTab>("branding");
  const [branding, setBranding] = useState<Branding>(emptyBranding);
  const [savedBranding, setSavedBranding] = useState<Branding>(emptyBranding);
  const [appearance, setAppearance] = useState<Appearance>(defaultAppearance);
  const [savedAppearance, setSavedAppearance] =
    useState<Appearance>(defaultAppearance);
  const [sessionAlerts, setSessionAlerts] = useState(true);
  const { user } = useAuth();
  const settings = trpc.siteSettings.getAll.useQuery();
  const updateSettings = trpc.siteSettings.update.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (!settings.data) return;
    const next = { ...emptyBranding };
    (Object.keys(next) as (keyof Branding)[]).forEach(key => {
      if (settings.data[key]) next[key] = settings.data[key];
    });
    setBranding(next);
    setSavedBranding(next);
    const localAppearance = loadLocalAppearance();
    const nextAppearance: Appearance = {
      darkMode: settings.data.appearance_dark_mode
        ? settings.data.appearance_dark_mode === "true"
        : (localAppearance?.darkMode ?? false),
      light: { ...defaultAppearance.light },
      dark: { ...defaultAppearance.dark },
    };
    paletteRows.forEach(({ key }) => {
      const lightValue = settings.data[`appearance_light_${key}`];
      const darkValue = settings.data[`appearance_dark_${key}`];
      if (lightValue) nextAppearance.light[key] = lightValue;
      else if (localAppearance?.light[key])
        nextAppearance.light[key] = localAppearance.light[key];
      if (darkValue) nextAppearance.dark[key] = darkValue;
      else if (localAppearance?.dark[key])
        nextAppearance.dark[key] = localAppearance.dark[key];
    });
    setAppearance(nextAppearance);
    setSavedAppearance(nextAppearance);
  }, [settings.data]);

  const setValue = (key: keyof Branding, value: string) =>
    setBranding(current => ({ ...current, [key]: value }));
  const saveBranding = async () => {
    if (!branding.page_title.trim())
      return toast.error("Page title is required.");
    try {
      await updateSettings.mutateAsync(
        (Object.keys(branding) as (keyof Branding)[]).map(key => ({
          key,
          value: branding[key] || null,
          type: settingMeta[key].type,
          group: "branding",
          label: settingMeta[key].label,
        }))
      );
      setSavedBranding(branding);
      await utils.siteSettings.getAll.invalidate();
      toast.success("Branding saved.");
    } catch {
      toast.error("Branding could not be saved.");
    }
  };
  const setColor = (mode: "light" | "dark", key: PaletteKey, value: string) =>
    setAppearance(current => ({
      ...current,
      [mode]: { ...current[mode], [key]: value },
    }));
  const saveAppearance = async () => {
    const entries = [
      {
        key: "appearance_dark_mode",
        value: String(appearance.darkMode),
        label: "Dark mode",
      },
    ];
    paletteRows.forEach(row => {
      entries.push({
        key: `appearance_light_${row.key}`,
        value: appearance.light[row.key],
        label: `${row.label} (light)`,
      });
      entries.push({
        key: `appearance_dark_${row.key}`,
        value: appearance.dark[row.key],
        label: `${row.label} (dark)`,
      });
    });
    try {
      saveLocalAppearance(appearance);
      saveAdminMode(null);
      await updateSettings.mutateAsync(
        entries.map(entry => ({ ...entry, type: "color", group: "appearance" }))
      );
      setSavedAppearance(appearance);
      await utils.siteSettings.getAll.invalidate();
      toast.success("Appearance saved.");
    } catch {
      setSavedAppearance(appearance);
      toast.success("Appearance saved locally.");
    }
  };
  const tabs = [
    ...(canManageContent(user?.role)
      ? [{ id: "branding" as const, label: "Branding", icon: Palette }]
      : []),
    { id: "appearance" as const, label: "Appearance", icon: Monitor },
    ...(canManageUsers(user?.role)
      ? [{ id: "payments" as const, label: "Online payment", icon: CreditCard }]
      : []),
    ...(canManageMarketing(user?.role)
      ? [{ id: "marketing" as const, label: "Marketing", icon: Megaphone }]
      : []),
    { id: "security" as const, label: "Security", icon: LockKeyhole },
    ...(user?.role === "super_admin"
      ? [{ id: "ai" as const, label: "AI marking", icon: Sparkles }]
      : []),
  ];
  // Marketing accounts get Meta tracking and their own password, nothing else.
  const visibleTabs =
    user?.role === "marketing"
      ? tabs.filter(item => item.id === "marketing" || item.id === "security")
      : tabs;
  const activeTab = visibleTabs.some(item => item.id === tab)
    ? tab
    : visibleTabs[0].id;

  return (
    <div className="admin-standard-page mx-auto min-h-screen w-full max-w-[1100px] px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
      <AdminPageHeader
        title="Settings"
        description="Manage how the site presents itself."
      />
      <div className="grid gap-10 md:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
        <nav className="space-y-1 md:sticky md:top-8 md:self-start">
          {visibleTabs.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex h-11 w-full items-center gap-3 text-left text-sm transition-colors ${activeTab === item.id ? "text-[#c76f42]" : "text-[#6c7580] hover:text-[#30363d]"}`}
              >
                <Icon className="h-4 w-4 stroke-[1.4]" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <main className="min-w-0">
          {activeTab === "payments" ? (
            <div className="space-y-16">
              <OnlinePaymentSettings />
              <SslcommerzSettings />
            </div>
          ) : activeTab === "marketing" ? (
            <MetaTrackingSettings />
          ) : activeTab === "ai" ? (
            <AiSettings />
          ) : settings.isLoading ? (
            <p className="py-16 text-center text-sm text-[#747d87]">
              Loading settings…
            </p>
          ) : activeTab === "branding" ? (
            <div className="space-y-14">
              <section>
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Light appearance
                </h2>
                <p className="mb-7 mt-1 text-xs text-[#747d87]">
                  Logo used when light mode is active.
                </p>
                <UploadField
                  label="Logo (light)"
                  value={branding.logo_light}
                  recommendation="320 × 96px"
                  onChange={value => setValue("logo_light", value)}
                />
              </section>
              <section>
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Dark appearance
                </h2>
                <p className="mb-7 mt-1 text-xs text-[#747d87]">
                  Logo used when dark mode is active.
                </p>
                <UploadField
                  label="Logo (dark)"
                  value={branding.logo_dark}
                  recommendation="320 × 96px"
                  onChange={value => setValue("logo_dark", value)}
                  dark
                />
              </section>
              <section>
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Site details
                </h2>
                <p className="mb-7 mt-1 text-xs text-[#747d87]">
                  Favicon and page title, shared across light and dark mode.
                </p>
                <UploadField
                  label="Favicon"
                  value={branding.favicon}
                  recommendation="512 × 512px"
                  onChange={value => setValue("favicon", value)}
                />
                <div className="mt-8 space-y-5">
                  <label className="block text-xs font-medium text-[#30363d]">
                    Page title
                    <input
                      value={branding.page_title}
                      onChange={event =>
                        setValue("page_title", event.target.value)
                      }
                      className="mt-2 h-11 w-full border border-[#d9d9d9] px-3.5 text-sm outline-none focus:border-[#c76f42]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#30363d]">
                    Tagline
                    <input
                      value={branding.site_tagline}
                      onChange={event =>
                        setValue("site_tagline", event.target.value)
                      }
                      className="mt-2 h-11 w-full border border-[#d9d9d9] px-3.5 text-sm outline-none focus:border-[#c76f42]"
                    />
                  </label>
                </div>
              </section>
              <section>
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Social sharing
                </h2>
                <p className="mb-7 mt-1 text-xs text-[#747d87]">
                  Thumbnail shown when a link to the site is shared on Facebook,
                  WhatsApp, LinkedIn and others. Course links use the
                  course&apos;s own featured image. Other shapes are cropped to
                  fit, and apps may keep showing an old thumbnail for a while.
                </p>
                <UploadField
                  label="Social share image"
                  value={branding.share_image}
                  recommendation="1200 × 630px"
                  onChange={value => setValue("share_image", value)}
                />
                <div className="mt-0 flex flex-wrap gap-3 pt-8">
                  <button
                    onClick={saveBranding}
                    disabled={updateSettings.isPending}
                    className="admin-button admin-button-primary min-w-42"
                  >
                    {updateSettings.isPending ? "Saving…" : "Save branding"}
                  </button>
                  <button
                    onClick={() => setBranding(savedBranding)}
                    disabled={
                      JSON.stringify(branding) === JSON.stringify(savedBranding)
                    }
                    className="admin-button admin-button-secondary min-w-42"
                  >
                    Discard changes
                  </button>
                </div>
              </section>
            </div>
          ) : activeTab === "appearance" ? (
            <section>
              <div className="flex items-start justify-between gap-6">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#c76f42]">
                    Active appearance
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#30363d]">
                    Dark mode
                  </h2>
                  <p className="mt-1 text-xs text-[#747d87]">
                    {appearance.darkMode
                      ? "Dark mode is active."
                      : "Light mode is active."}{" "}
                    Turn on Dark mode to configure both palettes.
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-2">
                  <Switch
                    id="dark-mode"
                    checked={appearance.darkMode}
                    onCheckedChange={checked =>
                      setAppearance(current => ({
                        ...current,
                        darkMode: checked,
                      }))
                    }
                  />
                  <label
                    htmlFor="dark-mode"
                    className="cursor-pointer text-xs font-medium text-[#30363d]"
                  >
                    {appearance.darkMode ? "On" : "Off"}
                  </label>
                </div>
              </div>
              <div className="mt-14">
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Theme palettes
                </h2>
                <p className="mt-1 text-xs text-[#747d87]">
                  Adjust the matching Light and Dark values side by side.
                </p>
                <div className="mt-7 grid grid-cols-[minmax(0,1fr)_110px_110px] items-center border-b border-[#dedede] pb-5 text-center text-xs font-medium">
                  <span />
                  <span>Light</span>
                  <span>Dark</span>
                </div>
                {paletteRows
                  .filter(row => !row.status)
                  .map(row => (
                    <div
                      key={row.key}
                      className="grid min-h-[100px] grid-cols-[minmax(0,1fr)_110px_110px] items-center border-b border-[#dedede]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#30363d]">
                          {row.label}
                        </p>
                        <p className="mt-1 text-xs text-[#747d87]">
                          {row.description}
                        </p>
                      </div>
                      <ColorCell
                        value={appearance.light[row.key]}
                        onChange={value => setColor("light", row.key, value)}
                      />
                      <ColorCell
                        value={appearance.dark[row.key]}
                        onChange={value => setColor("dark", row.key, value)}
                      />
                    </div>
                  ))}
              </div>
              <div className="mt-12">
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Status colors
                </h2>
                <p className="mt-1 text-xs text-[#747d87]">
                  Customize the colors used for success, errors, warnings, and
                  new items.
                </p>
                <div className="mt-7 grid grid-cols-[minmax(0,1fr)_110px_110px] items-center border-b border-[#dedede] pb-5 text-center text-xs font-medium">
                  <span />
                  <span>Light</span>
                  <span>Dark</span>
                </div>
                {paletteRows
                  .filter(row => row.status)
                  .map(row => (
                    <div
                      key={row.key}
                      className="grid min-h-[100px] grid-cols-[minmax(0,1fr)_110px_110px] items-center border-b border-[#dedede]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#30363d]">
                          {row.label}
                        </p>
                        <p className="mt-1 text-xs text-[#747d87]">
                          {row.description}
                        </p>
                      </div>
                      <ColorCell
                        value={appearance.light[row.key]}
                        onChange={value => setColor("light", row.key, value)}
                      />
                      <ColorCell
                        value={appearance.dark[row.key]}
                        onChange={value => setColor("dark", row.key, value)}
                      />
                    </div>
                  ))}
              </div>
              <div className="mt-0 flex flex-wrap gap-3 pt-8">
                <button
                  onClick={saveAppearance}
                  disabled={updateSettings.isPending}
                  className="admin-button admin-button-primary min-w-48"
                >
                  {updateSettings.isPending ? "Saving…" : "Save appearance"}
                </button>
                <button
                  onClick={() => setAppearance(savedAppearance)}
                  disabled={
                    JSON.stringify(appearance) ===
                    JSON.stringify(savedAppearance)
                  }
                  className="admin-button admin-button-secondary min-w-42"
                >
                  Discard changes
                </button>
              </div>
            </section>
          ) : (
            <div className="space-y-14">
              <ChangePasswordForm devLogin={user?.openId === "local:admin"} />
              <section>
                <h2 className="font-display text-xl font-bold text-[#30363d]">
                  Security
                </h2>
                <p className="mb-8 mt-1 text-sm text-[#747d87]">
                  Manage local administrator security preferences.
                </p>
                <label className="flex items-center justify-between border-y border-[#dedede] py-5 text-sm text-[#30363d]">
                  <span>
                    <strong className="block font-medium">
                      Login notifications
                    </strong>
                    <span className="mt-1 block text-xs text-[#747d87]">
                      Show a notice when a new local session starts.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={sessionAlerts}
                    onChange={event => setSessionAlerts(event.target.checked)}
                    className="h-4 w-4 accent-[#c76f42]"
                  />
                </label>
                <button
                  onClick={() => toast.success("Security preferences saved.")}
                  className="admin-button admin-button-primary mt-8"
                >
                  Save security
                </button>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
