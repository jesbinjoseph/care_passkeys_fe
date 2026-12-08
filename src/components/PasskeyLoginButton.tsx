import { startAuthentication } from "@simplewebauthn/browser";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button, ROOT_CLASS } from "@/components/ui";
import { useTranslation } from "@/hooks/useTranslation";
import { ApiError, passkeyApi } from "@/lib/api";
import { completeLogin } from "@/lib/session";
import { canUsePasskeys, isCancelled } from "@/lib/webauthn";

export default function PasskeyLoginButton() {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);

  if (!canUsePasskeys()) return null;

  const signIn = async () => {
    setPending(true);
    try {
      const { challenge_id, options } =
        await passkeyApi.authenticationOptions();
      const credential = await startAuthentication({ optionsJSON: options });
      const response = await passkeyApi.authenticationVerify({
        challenge_id,
        credential,
      });
      // Reloads the page; keep the button busy until it does.
      await completeLogin(response);
    } catch (error) {
      setPending(false);
      if (isCancelled(error)) return;
      if (error instanceof ApiError && error.status === 429) {
        toast.error(t("too_many_attempts"));
      } else if (error instanceof ApiError && error.status === 400) {
        // No signalUnknownCredential here: the server returns the same 400
        // for an expired challenge, so it could hide a valid passkey.
        toast.error(t("sign_in_failed"));
      } else {
        toast.error(t("sign_in_error"));
      }
    }
  };

  return (
    <div className={`${ROOT_CLASS} cpk-login`}>
      <div className="cpk-divider">{t("or")}</div>
      <Button
        variant="outline"
        block
        loading={pending}
        onClick={signIn}
        data-testid="passkey-sign-in"
      >
        {!pending && <KeyRound aria-hidden />}
        {t("sign_in_with_passkey")}
      </Button>
    </div>
  );
}
