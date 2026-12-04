const SUFFIXES = /\b(pvt|private|ltd|limited|llp|inc|incorporated|corp|corporation|technologies|technology|tech|labs|lab|solutions|software|systems|services|india|fz-?llc|fzco|llc|ai)\b\.?/gi;

/** Normalise a company name to a stable slug: strips legal/generic suffixes, punctuation, case. */
export function companySlug(name: string): string {
  const stripped = name
    .replace(/&/g, " and ")
    .replace(/\(.*?\)/g, " ")
    .replace(SUFFIXES, " ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // If stripping removed everything (e.g. company literally called "Tech Labs"), fall back to the raw name.
  return stripped || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
