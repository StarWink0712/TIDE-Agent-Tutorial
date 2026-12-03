import type { Theme } from "./ThemeContext";

export default function ThemeSwitch({
  theme,
  change,
  disabled = false,
}: {
  theme: Theme;
  change: (theme: Theme) => Promise<boolean>;
  disabled?: boolean;
}) {
  return (
    <div className="theme-switch" role="group" aria-label="界面主题">
      {(["light", "dark"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          disabled={disabled}
          onClick={() => void change(value)}
        >
          {value === "light" ? "浅色" : "深色"}
        </button>
      ))}
    </div>
  );
}
