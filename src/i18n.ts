import { useTranslation } from "react-i18next";

/** The namespace of the strings of the kit in the i18next instance of a product
 * (FTR.NAB.CMN-0005 arch §4.1): `resources[lng].uikit = kit[lng]`. */
export const UIKIT_NS = "uikit";

/** `t` of the strings of the kit. */
export const useKitT = () => useTranslation(UIKIT_NS).t;

/** Locale of the kit for number and date formatting. Falls back to the document language, then the browser one. */
export const useKitLocale = (fallback = "en-US"): string => {
  const { i18n } = useTranslation(UIKIT_NS) as { i18n?: { resolvedLanguage?: string; language?: string } };
  return i18n?.resolvedLanguage
    || i18n?.language
    || (typeof document !== "undefined" && document.documentElement.lang)
    || (typeof navigator !== "undefined" && navigator.language)
    || fallback;
};
