// Presets set the training steps only. Keep the values in step with models.py.
export const PRESETS = [
  {
    id: "quick",
    title: "Quick preview",
    text: "7,000 steps · a first look",
    steps: 7000,
  },
  {
    id: "balanced",
    title: "Detailed run",
    text: "30,000 steps · more refinement",
    steps: 30000,
  },
];
export const presetFor = (steps: number) =>
  PRESETS.find((preset) => preset.steps === steps)?.id || "custom";

export const MIN_STEPS = 100;
export const MAX_STEPS = 100000;
export const validSteps = (steps: number) =>
  Number.isInteger(steps) && steps >= MIN_STEPS && steps <= MAX_STEPS;

export const MIN_PHOTOS = 12;
export const MAX_EXHAUSTIVE_PHOTOS = 500;
