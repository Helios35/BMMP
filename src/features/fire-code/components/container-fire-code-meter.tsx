import type { ReactElement } from "react";

import { ContainerFillMeter } from "@/components/storage/container-fill-meter";
import type { SiteFireCodeReading } from "@/domain/fire-code";
import type { Uuid } from "@/types/common";

import {
  CONTAINER_CANT_TELL,
  CONTAINER_LIMIT_SOURCE,
  CONTAINER_NOT_COUNTED,
} from "../copy";

/**
 * The Fill card's second meter — `UX_SPEC.md` §3.10, §2.5; Rules 9.8, 9.9.
 *
 * Shown **only where the site's method has a `container` limit**: the
 * container's quantity in the limit's own measure and unit, against the
 * limit, with its citation — every figure the reading's, none written here
 * (Rule 1.23). A container with no volume on file reads Can't tell, never a
 * bar at zero; one that holds no covered battery says it isn't counted.
 * Nothing is blocked (Rule 9.10).
 */
export function ContainerFireCodeMeter({
  reading,
  containerId,
  containerCode,
  settingsHref,
}: {
  /** The container's site's reading, or `null` where the site has none. */
  readonly reading: SiteFireCodeReading | null;
  readonly containerId: Uuid;
  readonly containerCode: string;
  readonly settingsHref: string | null;
}): ReactElement | null {
  if (reading === null || !reading.build.ok) return null;
  const result = reading.build.outcome.result;
  // No container limit for the site's method: no second meter (UX §3.10).
  if (!result.hasContainerLimit) return null;
  const line = result.limits.find(
    (candidate) =>
      candidate.subject.kind === "container" &&
      candidate.subject.containerId === containerId,
  );
  if (line === undefined) {
    return (
      <p
        className="max-w-[72ch] text-caption text-muted-foreground"
        data-fire-code-container="not_counted"
      >
        {CONTAINER_NOT_COUNTED}
      </p>
    );
  }
  if (line.state === "cant_tell") {
    return (
      <p
        className="max-w-[72ch] text-body"
        data-fire-code-container="cant_tell"
      >
        {CONTAINER_CANT_TELL}
      </p>
    );
  }
  return (
    <div data-fire-code-container={line.state}>
      <ContainerFillMeter
        reading={{
          current: line.reading,
          capacity: line.limit,
          unit: line.unit,
        }}
        limit={{
          value: line.limit,
          unit: line.unit,
          reading: line.reading,
          source: CONTAINER_LIMIT_SOURCE(line.citation),
        }}
        label={`Fire-code quantity for container ${containerCode}`}
        settingsHref={settingsHref}
      />
    </div>
  );
}
