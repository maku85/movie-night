/**
 * The colours a person can give their avatar. `null` is the group colour. Class names are
 * written out in full so Tailwind sees them; the text is always the dark one, for contrast.
 */
export const AVATAR_COLORS = [
  { id: "red", label: "Rosso", className: "bg-[oklch(0.78_0.12_25)] text-[oklch(0.18_0.03_25)]" },
  {
    id: "orange",
    label: "Arancione",
    className: "bg-[oklch(0.8_0.12_55)] text-[oklch(0.18_0.03_55)]",
  },
  {
    id: "yellow",
    label: "Giallo",
    className: "bg-[oklch(0.88_0.12_95)] text-[oklch(0.18_0.03_95)]",
  },
  {
    id: "green",
    label: "Verde",
    className: "bg-[oklch(0.8_0.12_150)] text-[oklch(0.18_0.03_150)]",
  },
  {
    id: "teal",
    label: "Turchese",
    className: "bg-[oklch(0.8_0.1_190)] text-[oklch(0.18_0.03_190)]",
  },
  { id: "blue", label: "Blu", className: "bg-[oklch(0.78_0.1_245)] text-[oklch(0.18_0.03_245)]" },
  { id: "pink", label: "Rosa", className: "bg-[oklch(0.82_0.1_350)] text-[oklch(0.18_0.03_350)]" },
] as const;

export type AvatarColor = (typeof AVATAR_COLORS)[number]["id"];

export const AVATAR_COLOR_IDS = AVATAR_COLORS.map((color) => color.id) as [
  AvatarColor,
  ...AvatarColor[],
];

export const GROUP_AVATAR_CLASS = "bg-group text-group-foreground";

/** The classes of a stored colour; an unknown or missing one falls back to the group colour. */
export function avatarClass(color: string | null | undefined): string {
  return AVATAR_COLORS.find((candidate) => candidate.id === color)?.className ?? GROUP_AVATAR_CLASS;
}
