import { bytes } from "./api";
import type { Activity } from "./activity";
import { plural } from "./labels";
import {
  MAX_EXHAUSTIVE_PHOTOS,
  MAX_STEPS,
  MIN_PHOTOS,
  MIN_STEPS,
  validSteps,
} from "./runOptions";

export type Blocker = {
  id: string;
  message: string;
  link?: { href: string; label: string };
};

type Inputs = {
  total: number;
  selected: number;
  steps: number;
  matching: string;
  diagnostic: any;
  activity: Activity | null;
  uploading: boolean;
  space: any;
};

function systemMessage(diagnostic: any) {
  const missing = (diagnostic.checks || [])
    .filter((check: any) => check.state && check.state !== "ready")
    .map((check: any) => check.name)
    .join(", ");
  const named = missing ? `: ${missing}` : "";
  if (["checking", "verifying"].includes(diagnostic.state))
    return "The system check is still running.";
  if (diagnostic.state === "unsupported")
    return `This system has no supported GPU route${named}.`;
  if (diagnostic.state === "setup")
    return `Set up the reconstruction tools${named}.`;
  if (diagnostic.state === "attention")
    return missing
      ? `Your setup needs attention${named}.`
      : "GPU verification did not pass.";
  return "Verify your GPU before starting.";
}

// Each entry mirrors a condition that already stops a run from starting.
export function startBlockers({
  total,
  selected,
  steps,
  matching,
  diagnostic,
  activity,
  uploading,
  space,
}: Inputs): Blocker[] {
  const blockers: Blocker[] = [];
  const add = (id: string, message: string, link?: Blocker["link"]) =>
    blockers.push({ id, message, link });
  if (total < MIN_PHOTOS)
    add(
      "photos",
      `Import at least ${MIN_PHOTOS} photos. This scene has ${total}.`,
    );
  else if (selected < MIN_PHOTOS)
    add(
      "photos",
      `Select at least ${MIN_PHOTOS} photos. ${plural(selected, "photo")} selected.`,
    );
  if (!validSteps(steps))
    add(
      "steps",
      `Enter a whole number of training steps from ${MIN_STEPS.toLocaleString()} to ${MAX_STEPS.toLocaleString()}.`,
    );
  if (matching === "exhaustive" && selected > MAX_EXHAUSTIVE_PHOTOS)
    add(
      "matching",
      `All-pairs matching allows up to ${MAX_EXHAUSTIVE_PHOTOS} photos. Choose capture-order matching or select fewer.`,
    );
  if (space && space.free_bytes < space.working_low_bytes)
    add(
      "space",
      `Not enough free space: ${bytes(space.free_bytes)} available, at least ${bytes(space.working_low_bytes)} estimated.`,
      { href: "#/storage", label: "Choose another drive" },
    );
  // A running check is already reported by the activity notice.
  if (!diagnostic.verified && activity?.kind !== "diagnostics")
    add("system", systemMessage(diagnostic));
  if (uploading) add("import", "Wait for this scene's photo import to finish.");
  return blockers;
}

export function startWarnings(space: any) {
  return space &&
    space.free_bytes >= space.working_low_bytes &&
    space.free_bytes < space.working_high_bytes
    ? [
        "Free space is below the upper estimate, so a large run could run out of space.",
      ]
    : [];
}
