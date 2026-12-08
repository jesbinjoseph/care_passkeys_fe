import { startRegistration } from "@simplewebauthn/browser";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Check, KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Button, Dialog, Field, ROOT_CLASS } from "@/components/ui";
import { useTranslation } from "@/hooks/useTranslation";
import { ApiError, passkeyApi } from "@/lib/api";
import {
  canUsePasskeys,
  isAlreadyRegistered,
  isCancelled,
  suggestPasskeyName,
} from "@/lib/webauthn";
import type { Passkey, UserProfileSectionsProps, UserRead } from "@/types";

// The plug keeps its own cache so the host's cache resets don't touch it.
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

const PASSKEYS_KEY = ["care_passkeys", "credentials"];

const apiErrorMessage = (error: unknown, fallback: string, tooMany: string) => {
  if (error instanceof ApiError) {
    if (error.status === 429) return tooMany;
    if (error.status === 400 && error.message) return error.message;
  }
  return fallback;
};

export default function PasskeyManager(props: UserProfileSectionsProps) {
  if (!props.isOwnProfile) return null;
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <PasskeySection user={props.user} />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

/** Same structure as care_fe 3.1's UserProfileSection. */
function PasskeySection({ user }: { user: UserRead }) {
  const { t } = useTranslation();
  const titleId = useId();
  const supported = canUsePasskeys();
  const [adding, setAdding] = useState(false);

  return (
    <section
      className={`${ROOT_CLASS} cpk-section`}
      data-testid="passkey-manager"
    >
      <div className="cpk-section-head">
        <div>
          <h3 id={titleId} className="cpk-title">
            <KeyRound aria-hidden />
            {t("passkeys")}
          </h3>
          <p className="cpk-muted">{t("passkeys_note")}</p>
        </div>
        {supported && (
          <Button onClick={() => setAdding(true)} data-testid="add-passkey">
            <Plus aria-hidden />
            {t("add_passkey")}
          </Button>
        )}
      </div>
      <hr className="cpk-separator" />
      <div role="region" aria-labelledby={titleId}>
        {supported ? (
          <PasskeyList />
        ) : (
          <p className="cpk-note">{t("passkeys_unsupported")}</p>
        )}
      </div>
      {supported && (
        <AddPasskeyDialog user={user} open={adding} onOpenChange={setAdding} />
      )}
    </section>
  );
}

function PasskeyList() {
  const { t } = useTranslation();
  const {
    data: passkeys,
    isLoading,
    isError,
  } = useQuery({ queryKey: PASSKEYS_KEY, queryFn: passkeyApi.list });

  if (isLoading) return <p className="cpk-note">{t("loading")}</p>;
  if (isError) return <p className="cpk-error">{t("passkeys_load_error")}</p>;
  if (!passkeys?.length) {
    return <p className="cpk-empty">{t("no_passkeys")}</p>;
  }
  return (
    <ul className="cpk-list" data-testid="passkey-list">
      {passkeys.map((passkey) => (
        <PasskeyRow key={passkey.id} passkey={passkey} />
      ))}
    </ul>
  );
}

function useFormatDate() {
  const { i18n } = useTranslation();
  return (value: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
}

function PasskeyRow({ passkey }: { passkey: Passkey }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const formatDate = useFormatDate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(passkey.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const rename = useMutation({
    mutationFn: (value: string) => passkeyApi.rename(passkey.id, value),
    onSuccess: () => {
      setEditing(false);
      client.invalidateQueries({ queryKey: PASSKEYS_KEY });
    },
    onError: (error) =>
      toast.error(
        apiErrorMessage(error, t("rename_error"), t("too_many_attempts")),
      ),
  });

  const remove = useMutation({
    mutationFn: () => passkeyApi.remove(passkey.id),
    onSuccess: () => {
      setConfirmingDelete(false);
      toast.success(t("passkey_removed"));
      client.invalidateQueries({ queryKey: PASSKEYS_KEY });
    },
    onError: (error) =>
      toast.error(
        apiErrorMessage(error, t("remove_error"), t("too_many_attempts")),
      ),
  });

  const submitRename = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) rename.mutate(name.trim());
  };

  return (
    <li className="cpk-row" data-testid="passkey-row">
      <KeyRound className="cpk-row-icon" aria-hidden />
      <div className="cpk-row-main">
        {editing ? (
          <form onSubmit={submitRename} className="cpk-inline-form">
            <input
              className="cpk-input"
              aria-label={t("passkey_name")}
              value={name}
              maxLength={100}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
            <Button
              type="submit"
              variant="ghost"
              icon
              loading={rename.isPending}
              aria-label={t("save")}
            >
              {!rename.isPending && <Check aria-hidden />}
            </Button>
            <Button
              variant="ghost"
              icon
              aria-label={t("cancel")}
              onClick={() => {
                setName(passkey.name);
                setEditing(false);
              }}
            >
              <X aria-hidden />
            </Button>
          </form>
        ) : (
          <div className="cpk-row-name">
            <span data-testid="passkey-name">{passkey.name}</span>
            {passkey.backed_up && (
              <span className="cpk-badge">{t("synced")}</span>
            )}
          </div>
        )}
        <p className="cpk-row-meta">
          {t("created_on", { date: formatDate(passkey.created_date) })}
          {" · "}
          {passkey.last_used_at
            ? t("last_used_on", { date: formatDate(passkey.last_used_at) })
            : t("never_used")}
        </p>
      </div>
      {!editing && (
        <div className="cpk-row-actions">
          <Button
            variant="ghost"
            icon
            aria-label={t("rename_passkey", { name: passkey.name })}
            onClick={() => setEditing(true)}
          >
            <Pencil aria-hidden />
          </Button>
          <Button
            variant="ghost"
            icon
            className="cpk-btn--danger-text"
            aria-label={t("remove_passkey", { name: passkey.name })}
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      )}
      <Dialog
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title={t("remove_passkey_title")}
        description={t("remove_passkey_description", { name: passkey.name })}
      >
        <div className="cpk-actions">
          <Button onClick={() => setConfirmingDelete(false)}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => remove.mutate()}
            data-testid="confirm-remove-passkey"
          >
            {t("remove")}
          </Button>
        </div>
      </Dialog>
    </li>
  );
}

type AddStep = { step: "verify" } | { step: "name"; passkey: Passkey };

function AddPasskeyDialog({
  user,
  open,
  onOpenChange,
}: {
  user: UserRead;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [state, setState] = useState<AddStep>({ step: "verify" });
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  const reset = (nextOpen: boolean) => {
    if (!nextOpen) {
      setState({ step: "verify" });
      setPassword("");
      setTotpCode("");
      setName("");
      setPending(false);
    }
    onOpenChange(nextOpen);
  };

  const fail = (error: unknown, fallback: string) =>
    toast.error(apiErrorMessage(error, fallback, t("too_many_attempts")));

  const createPasskey = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    try {
      const { options } = await passkeyApi.registrationOptions({
        password,
        ...(user.mfa_enabled ? { totp_code: totpCode.trim() } : {}),
      });
      const credential = await startRegistration({ optionsJSON: options });
      // Save straight away so closing the dialog never leaves a passkey on
      // the device that the server doesn't know; the name step only renames.
      const passkey = await passkeyApi.registrationVerify({
        credential,
        name: suggestPasskeyName(),
      });
      setPassword("");
      setTotpCode("");
      setName(passkey.name);
      setState({ step: "name", passkey });
      toast.success(t("passkey_added"));
      client.invalidateQueries({ queryKey: PASSKEYS_KEY });
    } catch (error) {
      if (isCancelled(error)) return;
      if (isAlreadyRegistered(error)) {
        toast.error(t("already_registered_on_device"));
      } else {
        fail(error, t("add_passkey_error"));
      }
    } finally {
      setPending(false);
    }
  };

  const savePasskeyName = async (event: FormEvent) => {
    event.preventDefault();
    if (state.step !== "name") return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === state.passkey.name) {
      reset(false);
      return;
    }
    setPending(true);
    try {
      await passkeyApi.rename(state.passkey.id, trimmed);
      await client.invalidateQueries({ queryKey: PASSKEYS_KEY });
      reset(false);
    } catch (error) {
      fail(error, t("rename_error"));
      setPending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={reset}
      title={t("add_passkey")}
      description={
        state.step === "verify"
          ? t("add_passkey_verify_description")
          : t("add_passkey_name_description")
      }
    >
      {state.step === "verify" ? (
        <form onSubmit={createPasskey} className="cpk-section-form">
          <Field
            id="care-passkeys-password"
            label={t("current_password")}
            type="password"
            autoComplete="current-password"
            value={password}
            required
            autoFocus
            onChange={(event) => setPassword(event.target.value)}
          />
          {user.mfa_enabled && (
            <Field
              id="care-passkeys-totp"
              label={t("authenticator_code")}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={totpCode}
              required
              onChange={(event) => setTotpCode(event.target.value)}
            />
          )}
          <div className="cpk-actions">
            <Button onClick={() => reset(false)}>{t("cancel")}</Button>
            <Button
              type="submit"
              variant="primary"
              loading={pending}
              data-testid="continue"
            >
              {t("continue")}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={savePasskeyName} className="cpk-section-form">
          <Field
            id="care-passkeys-name"
            label={t("passkey_name")}
            value={name}
            maxLength={100}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <div className="cpk-actions">
            <Button
              type="submit"
              variant="primary"
              loading={pending}
              data-testid="save-passkey"
            >
              {t("save")}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
