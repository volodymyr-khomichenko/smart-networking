import { Mode } from "@/data/profile";

interface ModeSwitcherProps {
  modes: Mode[];
  active: Mode["id"];
  onChange: (id: Mode["id"]) => void;
}

export default function ModeSwitcher({
  modes,
  active,
  onChange,
}: ModeSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="Categories"
      className="surface mt-5 grid grid-flow-col auto-cols-fr gap-1 p-1"
      onKeyDown={(event) => {
        const index = modes.findIndex((mode) => mode.id === active);
        const last = modes.length - 1;
        const destinations: Record<string, number | undefined> = {
          ArrowLeft: index > 0 ? index - 1 : last,
          ArrowRight: index < last ? index + 1 : 0,
          Home: 0,
          End: last,
        };
        const next = destinations[event.key];
        if (next === undefined) return;
        event.preventDefault();
        onChange(modes[next].id);
        event.currentTarget.querySelectorAll("button")[next]?.focus();
      }}
    >
      {modes.map((m) => {
        const isActive = m.id === active;
        return (
          <button
            key={m.id}
            id={`category-${m.id}`}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-controls="profile-links"
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(m.id)}
            className={`min-h-11 min-w-0 rounded-sm px-1 py-2 text-sm font-semibold transition-colors [overflow-wrap:anywhere] ${
              isActive
                ? "bg-lanyard text-white"
                : "text-ink-soft hover:bg-lanyard-soft hover:text-ink"
            }`}
          >
            <span className="line-clamp-2" title={m.label}>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
