/**
 * The site set an organization has, derived — `UX_SPEC.md` §3.17,
 * `SITE_ARCHITECTURE.md` §7.6b, Rule 3.5.
 *
 * **There is no `site` entity.** This is the one door features use to derive
 * one; the derivation itself is pure and lives in `src/domain/storage/sites.ts`
 * since `b1b-14`, so the fire-code check, the evidence pack and the mock's seed
 * key a site exactly as every screen does (Rule 9.6, spec §6).
 */

export {
  formatAddressLine,
  organizationSites,
  siteKeyOf,
  siteKeyOfContainer,
  type OrganizationSite,
  type SiteContainer,
  type SiteOrganization,
} from "@/domain/storage/sites";
