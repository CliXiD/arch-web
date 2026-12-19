import type { Kind } from "./flow";

/** One shape of a kind's icon, in a 24 × 24 box, stroked and unfilled. */
export type IconShape =
  | { tag: "rect"; attrs: { x: string; y: string; width: string; height: string; rx: string } }
  | { tag: "path"; attrs: { d: string } }
  | { tag: "circle"; attrs: { cx: string; cy: string; r: string } };

/** Each kind's icon: the canvas's KindIcon and the SVG export both draw it. */
export const iconShapes: Record<Kind, IconShape[]> = {
  // A window: an application.
  application: [
    { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "16", rx: "2" } },
    { tag: "path", attrs: { d: "M3 9h18M7 6.5h.01M10 6.5h.01" } },
  ],
  // Two stacked servers: infrastructure.
  infrastructure: [
    { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "7", rx: "1.5" } },
    { tag: "rect", attrs: { x: "3", y: "13", width: "18", height: "7", rx: "1.5" } },
    { tag: "path", attrs: { d: "M7 7.5h.01M7 16.5h.01" } },
  ],
  // Three linked points: a network.
  network: [
    { tag: "circle", attrs: { cx: "12", cy: "5", r: "2" } },
    { tag: "circle", attrs: { cx: "5", cy: "19", r: "2" } },
    { tag: "circle", attrs: { cx: "19", cy: "19", r: "2" } },
    { tag: "path", attrs: { d: "M12 7v5M12 12l-5.5 5.5M12 12l5.5 5.5" } },
  ],
  // A cloud: an external system.
  external: [{ tag: "path", attrs: { d: "M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z" } }],
  // Two people: a team.
  team: [
    { tag: "circle", attrs: { cx: "9", cy: "8", r: "3" } },
    { tag: "path", attrs: { d: "M3 20a6 6 0 0 1 12 0" } },
    { tag: "circle", attrs: { cx: "17", cy: "9", r: "2.5" } },
    { tag: "path", attrs: { d: "M15.5 14.2A5 5 0 0 1 21 19" } },
  ],
};
