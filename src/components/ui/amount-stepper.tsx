import * as React from "react";

export interface AmountStepperProps {
  id?: string;
  value: number;
  onChange: (n: number) => void;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  widthClass?: string;
  heightClass?: string;
  fullWidth?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Custom Teyvat-styled numeric stepper: `− [value] +` with hidden native browser spinners.
 * Supports smooth direct typing (allowing temporary empty input while typing a new number)
 * and clamps automatically on blur or step button clicks.
 */
export function AmountStepper({
  id,
  value,
  onChange,
  step = 1,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  disabled,
  widthClass = "w-14",
  heightClass = "h-8",
  fullWidth = false,
  ariaLabel,
  className = "",
}: AmountStepperProps) {
  const clamp = React.useCallback(
    (n: number) => Math.min(max, Math.max(min, n)),
    [min, max]
  );

  const [draft, setDraft] = React.useState<string>(String(value));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = React.useCallback(
    (raw: string) => {
      const parsed = parseInt(raw, 10);
      const next = Number.isNaN(parsed) ? min : clamp(parsed);
      setDraft(String(next));
      if (next !== value) {
        onChange(next);
      }
    },
    [clamp, min, onChange, value]
  );

  const btn =
    "h-full w-7 shrink-0 flex items-center justify-center text-sm font-bold text-gold-500 hover:bg-gold-500/15 active:bg-gold-500/25 disabled:opacity-40 disabled:hover:bg-transparent transition-colors select-none";

  return (
    <div
      className={`${fullWidth ? "flex w-full" : "inline-flex"} items-stretch ${heightClass} rounded-md overflow-hidden border border-gold-500/30 bg-background/60 focus-within:border-gold-500 focus-within:ring-1 focus-within:ring-gold-500/40 transition-colors ${
        disabled ? "opacity-50" : ""
      } ${className}`}
    >
      <button
        type="button"
        aria-label={ariaLabel ? `Decrease ${ariaLabel}` : "Decrease"}
        disabled={disabled || value <= min}
        onClick={() => {
          const next = clamp(value - step);
          setDraft(String(next));
          onChange(next);
        }}
        className={`${btn} border-r border-gold-500/20`}
      >
        −
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        aria-label={ariaLabel}
        min={min}
        max={max === Number.MAX_SAFE_INTEGER ? undefined : max}
        step={step}
        value={focused ? draft : String(value)}
        disabled={disabled}
        onFocus={(e) => {
          setFocused(true);
          setDraft(String(value));
          e.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft(draft);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw.trim() === "") return;
          const parsed = parseInt(raw, 10);
          if (!Number.isNaN(parsed)) {
            onChange(clamp(parsed));
          }
        }}
        className={`${fullWidth ? "flex-1 min-w-0 px-2" : widthClass} bg-transparent text-center font-mono text-xs text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
          disabled ? "line-through" : ""
        }`}
      />
      <button
        type="button"
        aria-label={ariaLabel ? `Increase ${ariaLabel}` : "Increase"}
        disabled={disabled || value >= max}
        onClick={() => {
          const next = clamp(value + step);
          setDraft(String(next));
          onChange(next);
        }}
        className={`${btn} border-l border-gold-500/20`}
      >
        +
      </button>
    </div>
  );
}
