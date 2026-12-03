import type { Theme } from "../../../shared/ui/ThemeContext";

export const chartPalettes = {
  light: {
    rise: "#cf4656",
    fall: "#168578",
    line: "#3565ce",
    gold: "#a57a2b",
    blue: "#537db4",
    green: "#5b8c79",
    surface: "#ffffff",
    text: "#202a39",
    muted: "#7a8494",
    grid: "#eef1f5",
    border: "#e3e8ef",
    crosshair: "#a9b6c7",
    pointer: "#566375",
    pointerText: "#ffffff",
    recessed: "#f0f3f8",
    selection: "#3565ce20",
    evidence: "#a57a2b22",
  },
  dark: {
    rise: "#ef7480",
    fall: "#44b8a4",
    line: "#82a8ff",
    gold: "#d6b166",
    blue: "#82a8ff",
    green: "#77b7a2",
    surface: "#171e28",
    text: "#dce3ed",
    muted: "#8492a5",
    grid: "#222b37",
    border: "#2a3341",
    crosshair: "#65748b",
    pointer: "#3b4a60",
    pointerText: "#ffffff",
    recessed: "#121923",
    selection: "#82a8ff25",
    evidence: "#d6b16622",
  },
} satisfies Record<Theme, Record<string, string>>;

export type ChartPalette = (typeof chartPalettes)[Theme];
