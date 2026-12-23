import type { ReactElement } from "react";

import { FieldList, Field } from "@/components/page";
import { Separator } from "@/components/ui/separator";
import {
  NO_FIRE_CODE_RULE,
  permitOf,
  type SiteFireCodeReading,
} from "@/domain/fire-code";
import { basisCivilDate, basisDay } from "@/domain/hazard/words";
import {
  FIRE_CODE_STORAGE_METHODS,
  FIRE_CODE_STORAGE_METHOD_LABELS,
} from "@/domain/taxonomy/fire-code-storage-method";

import {
  FIRE_CODE,
  NO_PERMIT_RECORDED,
  NOT_RECORDED_METHOD,
  PERMIT,
  PERMIT_NO_EXPIRY,
  STORAGE_METHOD,
  VERSION_IN_FORCE,
} from "../copy";
import { FireCodeProfileDialog } from "./fire-code-profile-dialog";

/**
 * A site's fire-code profile on `/settings/organization` — `UX_SPEC.md`
 * §3.17; Rules 9.6, 9.7.
 *
 * **Fire code**: the version in force, its edition and citation, read-only,
 * or "No fire-code rule on file for this site's jurisdiction". **Storage
 * method** (T-72) and **Permit**, editable by P2 and P6 with a required note;
 * saving re-checks the site. The edition is never typed (Rule 9.6).
 */
export function SiteFireCodeBlock({
  siteKey,
  siteLabel,
  reading,
  recordedByName,
  canRecord,
}: {
  readonly siteKey: string;
  readonly siteLabel: string;
  readonly reading: SiteFireCodeReading | null;
  readonly recordedByName: string | null;
  readonly canRecord: boolean;
}): ReactElement {
  const build = reading?.build ?? null;
  const version =
    build === null
      ? null
      : build.ok
        ? build.outcome.result.version
        : build.version;
  const profile = reading?.profile ?? null;
  const permit = profile === null ? null : permitOf(profile);
  const zone = reading?.site.timeZone ?? "UTC";

  return (
    <div className="flex flex-col gap-3" data-site-fire-code={siteKey}>
      <Separator />
      <h3 className="text-body-strong">{FIRE_CODE}</h3>
      <FieldList>
        <Field label={VERSION_IN_FORCE} span>
          {version === null ? (
            <span className="text-body" data-site-fire-code-version="none">
              {NO_FIRE_CODE_RULE}
            </span>
          ) : (
            <span
              className="flex flex-col gap-1"
              data-site-fire-code-version={version.versionLabel}
            >
              <span className="text-body-strong">{version.edition}</span>
              <span className="text-body">{version.adoptedBy}</span>
              <span className="text-caption text-muted-foreground">
                {`${version.citation} · version ${version.versionLabel}, in force from ${basisCivilDate(version.effectiveOn)}`}
              </span>
            </span>
          )}
        </Field>
        <Field
          label={STORAGE_METHOD}
          value={
            profile === null
              ? null
              : FIRE_CODE_STORAGE_METHOD_LABELS[profile.storageMethod]
          }
          empty={NOT_RECORDED_METHOD}
          note={
            profile === null
              ? undefined
              : `Recorded ${basisDay(profile.recordedAt, zone)}${recordedByName === null ? "" : ` by ${recordedByName}`}`
          }
        />
        <Field label={PERMIT} empty={NO_PERMIT_RECORDED}>
          {permit === null ? null : (
            <span
              className="flex flex-col gap-1"
              data-site-fire-code-permit={permit.number}
            >
              <span className="text-body-strong">{permit.number}</span>
              <span className="text-body">
                {`Issued by ${permit.issuedBy} on ${basisCivilDate(permit.issuedOn)}`}
              </span>
              <span className="text-caption text-muted-foreground">
                {permit.expiresOn === null
                  ? PERMIT_NO_EXPIRY
                  : `Expires ${basisCivilDate(permit.expiresOn)}`}
              </span>
            </span>
          )}
        </Field>
      </FieldList>
      {canRecord ? (
        <div>
          <FireCodeProfileDialog
            siteKey={siteKey}
            siteLabel={siteLabel}
            methods={FIRE_CODE_STORAGE_METHODS.map((value) => ({
              value,
              label: FIRE_CODE_STORAGE_METHOD_LABELS[value],
            }))}
            defaults={
              profile === null
                ? null
                : {
                    method: profile.storageMethod,
                    permit:
                      permit === null
                        ? null
                        : {
                            number: permit.number,
                            issuedBy: permit.issuedBy,
                            issuedOn: permit.issuedOn,
                            expiresOn: permit.expiresOn ?? "",
                          },
                  }
            }
          />
        </div>
      ) : null}
    </div>
  );
}
