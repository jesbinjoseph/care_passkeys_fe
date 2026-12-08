import {
  type ComponentType,
  Suspense,
  lazy,
  useLayoutEffect,
  useState,
} from "react";

import { ErrorBoundary } from "@/components/ErrorBoundary";

const PasskeyLoginButton = lazy(
  () => import("@/components/PasskeyLoginButton"),
);

type Props = Record<string, unknown> & {
  __base: ComponentType<Record<string, unknown>>;
};

type FormSnapshot = {
  password: string;
  revealed: boolean;
  focusIndex: number;
  selection: [number, number] | null;
  restored?: boolean;
};

const FOCUSABLE = "input, button, select, textarea, a[href]";

const passwordInput = () =>
  document.getElementById("password") as HTMLInputElement | null;

const focusables = (form: Element | null | undefined) =>
  Array.from(form?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);

/**
 * care_fe renders the login page before plugs finish loading. When this
 * override then takes effect, React remounts StaffLoginForm, which would drop
 * what the user already did: the password typed so far and whether it is
 * shown (both local state), and the focus (autoFocus moves it to username).
 * Read them from the still-mounted stock form while rendering...
 */
function captureStockForm(): FormSnapshot {
  const password = passwordInput();
  const form = password?.closest("form");
  const active = document.activeElement as HTMLInputElement | null;
  const focusIndex = active ? focusables(form).indexOf(active) : -1;
  let selection: [number, number] | null = null;
  try {
    if (focusIndex >= 0 && active?.selectionStart != null) {
      selection = [
        active.selectionStart,
        active.selectionEnd ?? active.selectionStart,
      ];
    }
  } catch {
    // inputs without selection support
  }
  return {
    password: password?.value ?? "",
    revealed: password?.type === "text",
    focusIndex,
    selection,
  };
}

/** ...and replay them on the remounted form, before paint. */
function restoreStockForm(snapshot: FormSnapshot) {
  // Once only: StrictMode runs mount effects twice in development, and the
  // show/hide toggle below is not idempotent.
  if (snapshot.restored) return;
  snapshot.restored = true;
  const input = passwordInput();
  if (!input) return;
  if (snapshot.password && !input.value) {
    // Go through React's change handling so the form's own state updates.
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setValue?.call(input, snapshot.password);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (snapshot.revealed && input.type === "password") {
    // The form's own show/hide toggle, next to the password input.
    input.parentElement?.querySelector("button")?.click();
  }
  const target = focusables(input.closest("form"))[snapshot.focusIndex];
  if (target && document.activeElement !== target) {
    target.focus();
    try {
      if (snapshot.selection && target instanceof HTMLInputElement) {
        target.setSelectionRange(...snapshot.selection);
      }
    } catch {
      // inputs without selection support
    }
  }
}

/**
 * Override for care_fe's StaffLoginForm (page "login").
 *
 * The original form renders first, untouched and with its own props. The
 * passkey button loads lazily below it; if it is still loading, fails, or the
 * browser can't do WebAuthn, nothing extra renders and the page stays stock.
 */
export default function LoginFormWithPasskey({
  __base: Base,
  ...props
}: Props) {
  const [snapshot] = useState(captureStockForm);
  useLayoutEffect(() => restoreStockForm(snapshot), [snapshot]);

  return (
    <>
      <Base {...props} />
      <ErrorBoundary>
        <Suspense fallback={null}>
          <PasskeyLoginButton />
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
