# care_passkeys_fe

Frontend plug for passkey sign-in in **CARE 3.1**. It works with stock care_fe, both the `3.1/base` release branch and `develop`; no core code changes are needed.

Requires the backend plug [`care_passkeys`](https://github.com/jesbinjoseph/care_passkeys).

| Where | How | What it does |
|---|---|---|
| Staff login page | Override of `Login` | Renders the stock page unchanged and places an "or" divider and a **Sign in with a passkey** button directly after the staff form, inside the login card. Hidden on the patient tab and on forgot-password |
| Own profile | `UserProfileSections` slot | **Passkeys** section: list, add (current password, plus a TOTP code if TOTP is on), rename and remove |

Without WebAuthn (plain HTTP outside `localhost`, or an old browser), the login page stays stock and the profile shows a one-line explanation.

## Deployment requirements

1. **Build care_fe with the override registered.** `REACT_MFE_REGISTERED_COMPONENTS` must include `Login`, comma-separated alongside any components already listed, e.g.:
   ```env
   REACT_MFE_REGISTERED_COMPONENTS=Login
   ```
   - This is a **build-time** setting; `runtime-env.js` can't add it later. Without it, the profile section still works but the login page has no passkey button.
   - Use `Login`, not `StaffLoginForm`: `StaffLoginForm` exists only on `develop`, and on `3.1/base` an unknown name **fails the care_fe build**. `Login` exists on both.
2. **Host this plug's `dist/`** somewhere the frontend can load it, and add that host to the frontend's CSP.
3. **Enable it in Admin → Apps:**
   - slug: `care_passkeys_fe`
   - meta: `{"url": "https://<plug-host>/assets/remoteEntry.js", "name": "care_passkeys_fe"}`
4. **Serve the frontend over HTTPS** on the domain configured as `PASSKEY_RP_ID` in the backend plug.

## How it stays safe for the host

- **Styling:**
  - Every CSS rule is scoped under `.care-passkeys-fe`. Dialogs are portalled, so they carry that class themselves.
  - There's no Tailwind output, no `:root` variables and no resets.
  - Colours, radius and fonts come from care_fe's theme tokens, so light, dark, colour-vision and high-contrast themes apply automatically.
  - The e2e suite compares the computed styles of every host element with the plug blocked and enabled, and fails on any difference.
- **Failure isolation:** the override renders the stock form first and lazy-loads the button inside its own error boundary. If the plug's code is slow or fails, the login page stays stock.
- **Placement:** `Login` has no slot for extra content, so the button is portalled into a `display: contents` node kept directly after the staff form (`form:has(#password)`). The node has no box of its own, so it can't add gaps or change the layout around it.
- **Late-loading plug:** care_fe renders the login page before plugs finish loading, and the override then remounts the page. The override restores what the user already did: the typed username and password (one field at a time, because `Login` keeps both in one state object), the password's shown/hidden state, the focus and the cursor position. The e2e suite covers this.
- **Finishing sign-in:** care_fe gives plugs no login-completion hook, so `src/lib/session.ts` does what core's `signIn` does:
  1. clears per-user caches;
  2. removes other users' questionnaire drafts;
  3. stores the tokens, or hands off to `/2fa` for TOTP users;
  4. reloads to the same-origin `?redirect=`.
  It relies on care_fe 3.1's localStorage key names, which are all listed in that one file.

- **Translations:** care_fe fetches a plugin's strings from `<origin of meta.url>/locale/<lang>.json`, dropping any path. A plug served under a path on the host's own origin (e.g. `/mfe-plugs/care_passkeys_fe/`) would get care_fe's own file and show raw keys such as `sign_in_with_passkey`. So the English strings also ship inside the bundle and are added to the host's i18next instance, without overwriting anything the host loads. The e2e suite covers this.

## Develop

```bash
npm install
npm run build && npm run preview     # serves http://127.0.0.1:4231/assets/remoteEntry.js
npm run lint && npm run typecheck
```

Builds with **Vite 6**, as ohcnetwork's own plugs do. With Vite 8, `@originjs/vite-plugin-federation` leaves the remote CSS placeholder unresolved. `build.modulePreload` is off so lazy chunks load from the plug's own host.

## End-to-end tests

`e2e/passkey.spec.ts` runs in Chromium against a local stack, using a CDP virtual authenticator. The stack:
- care backend with `care_passkeys` on `:9031` (`PASSKEY_RP_ID=localhost`, origin `http://localhost:4031`);
- care_fe `3.1/base` or `develop` on `:4031`, built with `REACT_MFE_REGISTERED_COMPONENTS=Login`;
- this plug on `:4231`, enabled.

```bash
npm run test:e2e
```

The tests cover:
- add a passkey, then sign in with it (following `?redirect=`), rename it, remove it, and check the removed passkey fails gracefully;
- the card is hidden on other users' profiles;
- typing, password reveal and focus survive the late override swap;
- the button follows the staff form only (not on forgot-password or the patient tab);
- cancelling the browser prompt shows no error;
- the button is hidden without WebAuthn;
- the host's styling is unchanged.
