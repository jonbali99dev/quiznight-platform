// Publishable keys are intentionally safe to include in browser bundles.
// No privileged Supabase key belongs in this file.
export const defaultProject = {
  url: "https://howitpmhylqhqnuhbiwi.supabase.co",
  publishableKey: "sb_publishable_i_xF1xHwWNSFrsiGDRCnAg_hAJ2BxxE",
};

export function projectConfig(env: {
  url?: string;
  key?: string;
  integrationKey?: string;
  legacyKey?: string;
}) {
  const explicitKey = env.key || env.integrationKey || env.legacyKey;
  const url = env.url || defaultProject.url;
  // A custom project URL needs its own matching key; do not pair it with ours.
  const key =
    explicitKey ||
    (url === defaultProject.url ? defaultProject.publishableKey : "");
  return { url, key, configured: Boolean(url && key) };
}
