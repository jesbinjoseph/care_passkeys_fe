import { lazy } from "react";

import LoginWithPasskey from "@/components/LoginWithPasskey";
import { I18N_NAMESPACE } from "@/hooks/useTranslation";

import "./index.css";

const manifest = {
  plugin: I18N_NAMESPACE,
  components: {
    UserProfileSections: lazy(() => import("@/components/PasskeyManager")),
  },
  // Needs care_fe built with Login in REACT_MFE_REGISTERED_COMPONENTS;
  // otherwise the host ignores this and the login page stays stock. No page
  // condition: Login only renders signed out, on /login and as the fallback
  // for other public paths.
  overrides: [
    {
      component: "Login",
      replacement: LoginWithPasskey,
      description: "Adds 'Sign in with a passkey' below the staff login form",
    },
  ],
} as const;

export default manifest;
