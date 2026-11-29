/**
 * Attributes that tell Grammarly (browser extension and Grammarly Desktop's
 * in-app widget) to stay out of a text field. EdgeEver's editors have their own
 * formatting popups, and Grammarly's floating button overlaps them.
 */
export const GRAMMARLY_OPT_OUT_ATTRIBUTES = {
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
} as const;
