import {
  type ComponentType,
  Suspense,
  lazy,
  useLayoutEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { ErrorBoundary } from "@/components/ErrorBoundary";

const PasskeyLoginButton = lazy(
  () => import("@/components/PasskeyLoginButton"),
);

type Props = Record<string, unknown> & {
  __base: ComponentType<Record<string, unknown>>;
};

type FormSnapshot = {
  values: Record<string, string>;
  revealed: boolean;
  focusIndex: number;
  selection: [number, number] | null;
  restored?: boolean;
};

/** The staff form's text fields, by id (care_fe 3.1 Login.tsx). */
const FIELD_IDS = ["username", "password"];
const FOCUSABLE = "input, button, select, textarea, a[href]";

const field = (id: string) =>
  document.getElementById(id) as HTMLInputElement | null;

/** The staff sign-in form; absent on the patient tab and forgot-password. */
const staffForm = () => field("password")?.closest("form") ?? null;

const focusables = (form: Element | null | undefined) =>
  Array.from(form?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);

/**
 * care_fe renders the login page before plugs finish loading. When this
 * override then takes effect, React remounts Login, which would drop what the
 * user already did: the username and password typed so far and whether the
 * password is shown (all local state), and the focus.
 * Read them from the still-mounted stock page while rendering...
 */
function captureStockForm(): FormSnapshot {
  const form = staffForm();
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
    values: Object.fromEntries(
      FIELD_IDS.map((id) => [id, field(id)?.value ?? ""]),
    ),
    revealed: field("password")?.type === "text",
    focusIndex,
    selection,
  };
}

/** A microtask: React flushes the previous field's update before it runs. */
const nextMicrotask = () =>
  new Promise<void>((resolve) => queueMicrotask(resolve));

/** ...and replay them on the remounted page, before paint. */
async function restoreStockForm(snapshot: FormSnapshot) {
  // Once only: StrictMode runs mount effects twice in development, and the
  // show/hide toggle below is not idempotent.
  if (snapshot.restored) return;
  snapshot.restored = true;
  // Go through React's change handling so the page's own state updates.
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  for (const id of FIELD_IDS) {
    const input = field(id);
    const value = snapshot.values[id];
    if (input && value && !input.value) {
      setValue?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      // Login's change handler spreads the form state from its last render,
      // so let React re-render before the next field, or it is overwritten.
      await nextMicrotask();
    }
  }
  const password = field("password");
  if (snapshot.revealed && password?.type === "password") {
    // The form's own show/hide toggle, next to the password input.
    password.parentElement?.querySelector("button")?.click();
  }
  const target = focusables(staffForm())[snapshot.focusIndex];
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
 * A node kept directly after the staff form, inside the login card. Login is
 * one large component with no slot, so the button is portalled here; when the
 * form goes away (patient tab, forgot password) the node is detached too.
 */
function useSlotAfterStaffForm() {
  const [slot] = useState(() => {
    const node = document.createElement("div");
    node.setAttribute("data-care-passkeys-slot", "");
    // No box of its own: only the button, if any, takes part in the layout
    // (the form's parent may add gaps between its children).
    node.style.display = "contents";
    return node;
  });

  useLayoutEffect(() => {
    const place = () => {
      const form = staffForm();
      if (!form) {
        slot.remove();
      } else if (form.nextElementSibling !== slot) {
        form.after(slot);
        // A flex/grid parent already spaces its children; don't add ours.
        const parent = form.parentElement;
        const gap = parent ? getComputedStyle(parent).rowGap : "";
        slot.toggleAttribute(
          "data-gapped",
          !!gap && gap !== "normal" && gap !== "0px",
        );
      }
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      slot.remove();
    };
  }, [slot]);

  return slot;
}

/**
 * Override for care_fe 3.1's Login page.
 *
 * The original page renders first, untouched and with its own props. The
 * passkey button loads lazily below the staff form; if it is still loading,
 * fails, or the browser can't do WebAuthn, nothing extra renders and the page
 * stays stock.
 */
export default function LoginWithPasskey({ __base: Base, ...props }: Props) {
  const [snapshot] = useState(captureStockForm);
  useLayoutEffect(() => {
    void restoreStockForm(snapshot);
  }, [snapshot]);
  const slot = useSlotAfterStaffForm();

  return (
    <>
      <Base {...props} />
      {createPortal(
        <ErrorBoundary>
          <Suspense fallback={null}>
            <PasskeyLoginButton />
          </Suspense>
        </ErrorBoundary>,
        slot,
      )}
    </>
  );
}
