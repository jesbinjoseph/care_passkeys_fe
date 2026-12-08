import { type CDPSession, type Page, expect, test } from "@playwright/test";

/**
 * End-to-end tests against a running CARE 3.1 stack (see README). care_fe must
 * be built/served with REACT_MFE_REGISTERED_COMPONENTS including Login
 * and this plug enabled.
 */

const USERNAME = process.env.E2E_USERNAME ?? "care-nurse";
const PASSWORD = process.env.E2E_PASSWORD ?? "Ohcn@123";
const OTHER_USERNAME = process.env.E2E_OTHER_USERNAME ?? "care-doctor";
const OWN_PROFILE = "/user/profile";
// Where the plug is served; blocking it gives stock care_fe for comparison.
const PLUG_ORIGIN = process.env.E2E_PLUG_ORIGIN ?? "http://127.0.0.1:4231";

async function addVirtualAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    },
  );
  return { cdp, authenticatorId };
}

async function credentialCount(cdp: CDPSession, authenticatorId: string) {
  const { credentials } = await cdp.send("WebAuthn.getCredentials", {
    authenticatorId,
  });
  return credentials.length;
}

const homeHeading = (page: Page) =>
  page.getByRole("heading", {
    name: /^(Good (Morning|Afternoon|Evening), |Hey ).+/,
  });

async function signInWithPassword(page: Page) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: /username/i }).fill(USERNAME);
  await page.getByLabel(/^password$/i).fill(PASSWORD);
  await page.getByRole("button", { name: /^(login|sign in)$/i }).click();
  await expect(homeHeading(page)).toBeVisible();
}

/** Start from a clean slate if an earlier run stopped half-way. */
async function removeExistingPasskeys(page: Page) {
  await page.evaluate(async () => {
    const base = `${window.CARE_API_URL ?? ""}/api/care_passkeys/credentials/`;
    const headers = {
      Authorization: `Bearer ${localStorage.getItem("care_access_token")}`,
    };
    const passkeys: { id: string }[] = await (
      await fetch(base, { headers })
    ).json();
    for (const { id } of passkeys) {
      await fetch(`${base}${id}/`, { method: "DELETE", headers });
    }
  });
}

async function signOutLocally(page: Page) {
  await page.evaluate(() => {
    localStorage.removeItem("care_access_token");
    localStorage.removeItem("care_refresh_token");
  });
}

const passkeyButton = (page: Page) =>
  page.getByRole("button", { name: /sign in with a passkey/i });

test("add a passkey, sign in with it, then remove it", async ({ page }) => {
  const { cdp, authenticatorId } = await addVirtualAuthenticator(page);

  await test.step("sign in with password and add a passkey", async () => {
    await signInWithPassword(page);
    await removeExistingPasskeys(page);
    await page.goto(OWN_PROFILE);
    const manager = page.getByTestId("passkey-manager");
    await expect(manager).toBeVisible();
    await expect(
      manager.getByText(/haven't added any passkeys/i),
    ).toBeVisible();

    await manager.getByTestId("add-passkey").click();
    await page.getByLabel(/current password/i).fill(PASSWORD);
    await page.getByTestId("continue").click();

    const name = page.getByLabel(/passkey name/i);
    await expect(name).toBeVisible();
    await name.fill("E2E virtual key");
    await page.getByTestId("save-passkey").click();

    await expect(manager.getByTestId("passkey-name")).toHaveText(
      "E2E virtual key",
    );
    expect(await credentialCount(cdp, authenticatorId)).toBe(1);
  });

  await test.step("not shown on other users' profiles", async () => {
    await page.goto(`/users/${OTHER_USERNAME}/profile`);
    await expect(page.getByText(OTHER_USERNAME).first()).toBeVisible();
    await expect(page.getByTestId("passkey-manager")).toHaveCount(0);
  });

  await test.step("sign in with the passkey and follow ?redirect=", async () => {
    await signOutLocally(page);
    const redirect = encodeURIComponent(
      new URL(OWN_PROFILE, page.url()).toString(),
    );
    await page.goto(`/login?redirect=${redirect}`);
    // The stock form is still there, untouched, above the passkey button.
    await expect(
      page.getByRole("button", { name: /^(login|sign in)$/i }),
    ).toBeVisible();
    await passkeyButton(page).click();

    await expect(page).toHaveURL(new RegExp(`${OWN_PROFILE}$`));
    const manager = page.getByTestId("passkey-manager");
    await expect(manager.getByText(/last used/i)).toBeVisible();
    expect(
      await page.evaluate(() => localStorage.getItem("care_access_token")),
    ).toBeTruthy();
  });

  await test.step("rename the passkey", async () => {
    const manager = page.getByTestId("passkey-manager");
    await manager.getByRole("button", { name: /^rename/i }).click();
    await manager.getByLabel(/passkey name/i).fill("Renamed key");
    await manager.getByRole("button", { name: /^save$/i }).click();
    await expect(manager.getByTestId("passkey-name")).toHaveText("Renamed key");
  });

  await test.step("remove the passkey", async () => {
    const manager = page.getByTestId("passkey-manager");
    await manager.getByRole("button", { name: /^remove/i }).click();
    await page.getByTestId("confirm-remove-passkey").click();
    await expect(
      manager.getByText(/haven't added any passkeys/i),
    ).toBeVisible();
  });

  await test.step("the removed passkey can no longer sign in", async () => {
    await signOutLocally(page);
    await page.goto("/login");
    await passkeyButton(page).click();
    await expect(
      page.getByText(/couldn't sign in with this passkey/i),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

test("typing before the plug loads is kept when the override takes effect", async ({
  page,
}) => {
  // Hold the plug back so the stock form renders and is filled in first.
  await page.route(`${PLUG_ORIGIN}/assets/remoteEntry.js`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await page.goto("/login");
  await page.getByRole("textbox", { name: /username/i }).fill(USERNAME);
  const password = page.getByLabel(/^password$/i);
  await password.fill(PASSWORD);
  await expect(passkeyButton(page)).toHaveCount(0);

  // The plug arrives, the override swaps in and the form remounts.
  await expect(passkeyButton(page)).toBeVisible();
  await expect(password).toHaveValue(PASSWORD);
  await expect(password).toBeFocused();
  await expect(page.getByRole("textbox", { name: /username/i })).toHaveValue(
    USERNAME,
  );

  // The form's own state has the password too, not just the input element.
  await page.getByRole("button", { name: /^(login|sign in)$/i }).click();
  await expect(homeHeading(page)).toBeVisible();
});

test("a revealed password and keyboard focus survive the override", async ({
  page,
}) => {
  await page.route(`${PLUG_ORIGIN}/assets/remoteEntry.js`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await page.goto("/login");
  const password = page.getByLabel(/^password$/i);
  await password.fill("keyboard-preview");
  await password.press("Tab");
  await page.getByRole("button", { name: /^show password$/i }).press("Enter");
  await expect(password).toHaveAttribute("type", "text");
  await expect(passkeyButton(page)).toHaveCount(0);

  await expect(passkeyButton(page)).toBeVisible();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("keyboard-preview");
  await expect(
    page.getByRole("button", { name: /^hide password$/i }),
  ).toBeFocused();
});

test("the button follows the staff form only", async ({ page }) => {
  await page.goto("/login");
  // Directly after the staff form, inside the login card.
  await expect(passkeyButton(page)).toBeVisible();
  await expect(
    page.locator("form:has(#password) + [data-care-passkeys-slot]"),
  ).toContainText(/sign in with a passkey/i);

  await page.getByRole("button", { name: /^forgot password\?$/i }).click();
  await expect(passkeyButton(page)).toHaveCount(0);
  await page.getByRole("button", { name: /back to (login|sign-in)/i }).click();
  await expect(passkeyButton(page)).toBeVisible();

  const patientTab = page.getByRole("tab", { name: /patient login/i });
  if (await patientTab.count()) {
    await patientTab.click();
    await expect(passkeyButton(page)).toHaveCount(0);
    await page.getByRole("tab", { name: /staff login/i }).click();
    await expect(passkeyButton(page)).toBeVisible();
  }
});

test("cancelling the passkey prompt shows no error", async ({ page }) => {
  // An authenticator with no passkeys makes the browser reject the request
  // the same way a user closing the prompt does (NotAllowedError).
  await addVirtualAuthenticator(page);
  await page.goto("/login");
  await passkeyButton(page).click();
  await expect(passkeyButton(page)).toBeEnabled();
  await page.waitForTimeout(1000);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  await expect(page).toHaveURL(/\/login/);
});

test("strings show when the host can't fetch the plug's locale", async ({
  page,
}) => {
  // care_fe fetches `<origin of meta.url>/locale/<lng>.json`. A plug served
  // under a path on the host's origin gets care_fe's own file there, which
  // has none of the plug's keys.
  await page.route(`${PLUG_ORIGIN}/locale/**`, (route) =>
    route.fulfill({ json: {} }),
  );
  await page.goto("/login");
  await expect(passkeyButton(page)).toBeVisible();
  await expect(page.getByText("sign_in_with_passkey")).toHaveCount(0);
});

test("passkey button is hidden without WebAuthn", async ({ page }) => {
  await page.addInitScript(() => {
    // Simulate a browser or insecure context without WebAuthn.
    Object.defineProperty(window, "PublicKeyCredential", { value: undefined });
  });
  await page.goto("/login");
  await expect(page.getByRole("textbox", { name: /username/i })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(passkeyButton(page)).toHaveCount(0);
});

/* ------------------------------------------------------------------------ */
/* Style safety: the plug must not change how any host element looks.       */
/* ------------------------------------------------------------------------ */

const STYLE_PROPS = [
  "color",
  "background-color",
  "background-image",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "text-transform",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top-width",
  "border-top-color",
  "border-top-style",
  "border-bottom-color",
  "border-radius",
  "box-shadow",
  "outline-color",
  "opacity",
  "display",
  "gap",
];

const ROOT_VARIABLES = [
  "--primary",
  "--primary-700",
  "--color-primary-700",
  "--background",
  "--foreground",
  "--border",
  "--radius",
  "--radius-lg",
  "--font-sans",
  "--color-emerald-700",
  "--spacing",
];

/** Computed styles of every host element (plug elements excluded). */
async function hostStyleSnapshot(page: Page) {
  return page.evaluate(
    ({ props, vars }) => {
      const isPlug = (el: Element) =>
        !!el.closest(".care-passkeys-fe, [data-care-passkeys-slot]");
      // care_fe's pre-React boot screen, removed once the app has mounted.
      const isBootScreen = (el: Element) => !!el.closest("#app-loading");
      const pathOf = (el: Element): string => {
        const parts: string[] = [];
        for (let node: Element | null = el; node; node = node.parentElement) {
          const siblings = node.parentElement
            ? Array.from(node.parentElement.children).filter(
                (s) =>
                  s.tagName === node!.tagName && !isPlug(s) && !isBootScreen(s),
              )
            : [node];
          parts.unshift(`${node.tagName}:${siblings.indexOf(node)}`);
        }
        return parts.join(">");
      };
      const styles: Record<string, string> = {};
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (isPlug(el) || isBootScreen(el)) continue;
        if (["SCRIPT", "STYLE", "LINK", "NOSCRIPT"].includes(el.tagName))
          continue;
        const computed = getComputedStyle(el);
        styles[pathOf(el)] = props
          .map((p) => `${p}=${computed.getPropertyValue(p)}`)
          .join(";");
      }
      const root = getComputedStyle(document.documentElement);
      const rootVars = Object.fromEntries(
        vars.map((v) => [v, root.getPropertyValue(v).trim()]),
      );
      return { styles, rootVars };
    },
    { props: STYLE_PROPS, vars: ROOT_VARIABLES },
  );
}

type Snapshot = Awaited<ReturnType<typeof hostStyleSnapshot>>;

function expectSameHostStyles(withPlug: Snapshot, withoutPlug: Snapshot) {
  expect(withPlug.rootVars).toEqual(withoutPlug.rootVars);
  const changed = Object.keys(withoutPlug.styles).filter(
    (path) => withPlug.styles[path] !== withoutPlug.styles[path],
  );
  if (changed.length) {
    // Name the properties that differ, to make a failure easy to act on.
    const path = changed[0];
    const before = (withoutPlug.styles[path] ?? "").split(";");
    const after = (withPlug.styles[path] ?? "").split(";");
    console.log(
      path,
      before
        .filter((v, i) => v !== after[i])
        .map((v, i) => `${v} -> ${after[i]}`),
    );
  }
  expect(changed, `host elements whose styles changed`).toEqual([]);
  expect(Object.keys(withPlug.styles).sort()).toEqual(
    Object.keys(withoutPlug.styles).sort(),
  );
}

async function snapshotPage(page: Page, path: string, plug: boolean) {
  await page.unrouteAll();
  if (!plug) await page.route(`${PLUG_ORIGIN}/**`, (route) => route.abort());
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#app-loading")).toHaveCount(0);
  if (plug && path.startsWith("/login")) {
    await expect(passkeyButton(page)).toBeVisible();
  }
  if (plug && path === OWN_PROFILE) {
    await expect(page.getByTestId("passkey-manager")).toBeVisible();
  }
  if (!plug) await expect(passkeyButton(page)).toHaveCount(0);
  if (plug) {
    // Take the plug's own boxes out of the layout, so the comparison measures
    // style leakage only (not, e.g., a centred column getting taller). The
    // plug's stylesheet stays loaded and active.
    await page.addStyleTag({
      content: ".care-passkeys-fe { display: none !important; }",
    });
  }
  await page.waitForTimeout(500);
  return hostStyleSnapshot(page);
}

test("the plug does not change any host styling", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });

  await test.step("login page", async () => {
    const without = await snapshotPage(page, "/login", false);
    const withPlug = await snapshotPage(page, "/login", true);
    expect(Object.keys(without.styles).length).toBeGreaterThan(20);
    expectSameHostStyles(withPlug, without);
  });

  await test.step("own profile page", async () => {
    await signInWithPassword(page);
    const without = await snapshotPage(page, OWN_PROFILE, false);
    const withPlug = await snapshotPage(page, OWN_PROFILE, true);
    expect(Object.keys(without.styles).length).toBeGreaterThan(50);
    expectSameHostStyles(withPlug, without);
  });
});
