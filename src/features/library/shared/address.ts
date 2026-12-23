/** Longer than any real page needs, and what a Link note allows. */
export const MAX_ADDRESS = 2000;

/** Parts of an address that only tell a site where a visit came from. */
const TRACKING =
  /^(utm_\w+|mc_cid|mc_eid|fbclid|gclid|dclid|msclkid|yclid|twclid|igshid|_hsenc|_hsmi|mkt_tok|ref_src|ref_url|cmpid)$/i;

/**
 * The address of a page as Essaynauts keeps it: http or https, without a name and password, tracking codes or the
 * place on the page. Null when it is not such an address.
 */
export function cleanAddress(text: string): string | null {
  const typed = text.trim();
  // Someone who types a bare site name means a web page.
  const full = /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(typed) ? `https://${typed}` : typed;
  if (!/^https?:\/\//i.test(full) || full.length > MAX_ADDRESS) return null;
  let url: URL;
  try {
    url = new URL(full);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  url.hash = "";
  // Takes away a question mark with nothing after it.
  if (!url.search) url.search = "";
  const tracking = [...url.searchParams.keys()].filter((name) => TRACKING.test(name));
  // Deleting rewrites the whole query, so an address without tracking codes is left exactly as it was.
  for (const name of tracking) url.searchParams.delete(name);
  return url.href.length > MAX_ADDRESS ? null : url.href;
}

/** The site an address belongs to, without "www." */
export const siteOf = (address: string): string => new URL(address).hostname.replace(/^www\./, "");

/** Every way the same page is commonly written: either protocol, with or without "www." and a last slash. */
export function sameAddresses(address: string): string[] {
  const url = new URL(address);
  const host = url.host.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  return ["https://", "http://"].flatMap((start) =>
    [host, `www.${host}`].flatMap((name) =>
      [...new Set([path || "/", `${path}/`])].map((place) => `${start}${name}${place}${url.search}`),
    ),
  );
}
