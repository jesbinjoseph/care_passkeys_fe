import { lazy } from "react";

import LoginFormWithPasskey from "@/components/LoginFormWithPasskey";
import { I18N_NAMESPACE } from "@/hooks/useTranslation";

import "./index.css";

const manifest = {
  plugin: I18N_NAMESPACE,
  components: {
    UserProfileSections: lazy(() => import("@/components/PasskeyManager")),
  },
  // Needs care_fe built with StaffLoginForm in REACT_MFE_REGISTERED_COMPONENTS;
  // otherwise the host ignores this and the login page stays stock.
  overrides: [
    {
      component: "StaffLoginForm",
      replacement: LoginFormWithPasskey,
      condition: { page: "login" },
      description: "Adds 'Sign in with a passkey' below the staff login form",
    },
  ],
} as const;

export default manifest;
