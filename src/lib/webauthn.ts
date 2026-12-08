import { browserSupportsWebAuthn } from "@simplewebauthn/browser";

/** WebAuthn only exists on HTTPS or http://localhost. */
export const canUsePasskeys = () =>
  typeof window !== "undefined" &&
  window.isSecureContext &&
  browserSupportsWebAuthn();

/** The user closed the browser's passkey prompt, or it timed out. */
export const isCancelled = (error: unknown) => {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code;
  return (
    error.name === "NotAllowedError" ||
    error.name === "AbortError" ||
    code === "ERROR_CEREMONY_ABORTED"
  );
};

/** registration: this authenticator already holds a passkey for the user. */
export const isAlreadyRegistered = (error: unknown) =>
  error instanceof Error &&
  (error.name === "InvalidStateError" ||
    (error as { code?: string }).code ===
      "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED");

const BROWSERS: [string, RegExp][] = [
  ["Edge", /Edg\//],
  ["Opera", /OPR\//],
  ["Samsung Internet", /SamsungBrowser\//],
  ["Firefox", /Firefox\//],
  ["Chrome", /Chrome\//],
  ["Safari", /Safari\//],
];

const PLATFORMS: [string, RegExp][] = [
  ["Android", /Android/],
  ["iOS", /iPhone|iPad|iPod/],
  ["Windows", /Windows/],
  ["macOS", /Mac OS X|Macintosh/],
  ["ChromeOS", /CrOS/],
  ["Linux", /Linux/],
];

const firstMatch = (list: [string, RegExp][], userAgent: string) =>
  list.find(([, pattern]) => pattern.test(userAgent))?.[0];

/** A readable default name for a new passkey, e.g. "Chrome on macOS". */
export const suggestPasskeyName = (userAgent = navigator.userAgent) => {
  const browser = firstMatch(BROWSERS, userAgent) ?? "Browser";
  const platform = firstMatch(PLATFORMS, userAgent);
  return platform ? `${browser} on ${platform}` : browser;
};
