import { useTranslation as useTranslationBase } from "react-i18next";

export const I18N_NAMESPACE = "care_passkeys_fe";

export const useTranslation = () => useTranslationBase(I18N_NAMESPACE);
