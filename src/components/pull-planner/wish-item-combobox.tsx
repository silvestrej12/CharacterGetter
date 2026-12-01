import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { LocalWishHistoryRecord } from "@/lib/db/indexed-db";
import {
  isStandardFiveStarCharacter,
  isStandardFiveStarWeapon,
} from "@/lib/utils/wish-import-export";
import { Search, Sparkles, Swords, X } from "lucide-react";

export interface WishCatalogOption {
  id: string;
  name: string;
  rarity: 4 | 5;
  itemType: "character" | "weapon";
  subtitle: string;
  isStandardFiveStar: boolean;
}

interface WishItemComboboxProps {
  id?: string;
  value: string;
  bannerType: LocalWishHistoryRecord["bannerType"];
  onChange: (value: string) => void;
  onSelectItem: (item: WishCatalogOption) => void;
  placeholder?: string;
}

// Module-level cache so the 740 KB genshin-db catalog loads lazily once only when the Wish Log tab is opened
let cachedCatalogOptions: WishCatalogOption[] | null = null;
let catalogLoadPromise: Promise<WishCatalogOption[]> | null = null;

async function loadWishCatalogOptions(): Promise<WishCatalogOption[]> {
  if (cachedCatalogOptions) return cachedCatalogOptions;
  if (!catalogLoadPromise) {
    catalogLoadPromise = import("@/lib/data/genshin-db-catalog").then((mod) => {
      const chars: WishCatalogOption[] = mod.GENSHIN_DB_CHARACTERS.filter(
        (c) => c.rarity === 5 || c.rarity === 4
      ).map((c) => ({
        id: `char-${c.id}`,
        name: c.name,
        rarity: c.rarity === 5 ? 5 : 4,
        itemType: "character",
        subtitle: `${c.element} · ${c.weaponType}`,
        isStandardFiveStar: c.rarity === 5 && isStandardFiveStarCharacter(c.name),
      }));

      const weapons: WishCatalogOption[] = mod.GENSHIN_DB_WEAPONS.filter(
        (w) => w.rarity === 5 || w.rarity === 4
      ).map((w) => ({
        id: `wpn-${w.id}`,
        name: w.name,
        rarity: w.rarity === 5 ? 5 : 4,
        itemType: "weapon",
        subtitle: w.weaponType,
        isStandardFiveStar: w.rarity === 5 && isStandardFiveStarWeapon(w.name),
      }));

      cachedCatalogOptions = [...chars, ...weapons];
      return cachedCatalogOptions;
    });
  }
  return catalogLoadPromise;
}

export const WishItemCombobox = React.forwardRef<HTMLInputElement, WishItemComboboxProps>(
  function WishItemCombobox(
    {
      id = "wish-item-name",
      value,
      bannerType,
      onChange,
      onSelectItem,
      placeholder = "Search character or weapon (e.g., Furina, Diluc, Staff of Homa)...",
    },
    ref
  ) {
    const [catalog, setCatalog] = React.useState<WishCatalogOption[]>(cachedCatalogOptions ?? []);
    const [open, setOpen] = React.useState(false);
    const [highlightIndex, setHighlightIndex] = React.useState(0);
    const containerRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
      let cancelled = false;
      loadWishCatalogOptions()
        .then((opts) => {
          if (!cancelled) setCatalog(opts);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, []);

    React.useEffect(() => {
      const handleClickOutside = (e: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
          setOpen(false);
        }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const matches = React.useMemo(() => {
      const q = value.trim().toLowerCase();
      const preferWeapon = bannerType === "WEAPON_EVENT";

      const filtered = q
        ? catalog.filter(
            (item) =>
              item.name.toLowerCase().includes(q) ||
              item.subtitle.toLowerCase().includes(q)
          )
        : catalog.filter((item) =>
            preferWeapon ? item.itemType === "weapon" : item.itemType === "character"
          );

      return filtered
        .sort((a, b) => {
          if (q) {
            const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
            const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
            if (aStarts !== bStarts) return aStarts - bStarts;
          }
          // Prioritize banner-matching type (weapons on Weapon Event, characters on Character Event)
          const aMatch = (preferWeapon ? a.itemType === "weapon" : a.itemType === "character") ? 0 : 1;
          const bMatch = (preferWeapon ? b.itemType === "weapon" : b.itemType === "character") ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;
          // 5★ above 4★
          if (a.rarity !== b.rarity) return b.rarity - a.rarity;
          return a.name.localeCompare(b.name);
        })
        .slice(0, 12);
    }, [catalog, value, bannerType]);

    React.useEffect(() => {
      setHighlightIndex(0);
    }, [value, bannerType]);

    const pickOption = (opt: WishCatalogOption) => {
      onChange(opt.name);
      onSelectItem(opt);
      setOpen(false);
    };

    return (
      <div ref={containerRef} className="relative">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 pointer-events-none" />
          <input
            ref={ref}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={placeholder}
            value={value}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                setOpen(true);
                return;
              }
              if (open && matches.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlightIndex((prev) => (prev + 1) % matches.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlightIndex((prev) => (prev - 1 + matches.length) % matches.length);
                } else if (e.key === "Enter") {
                  const active = matches[highlightIndex];
                  // Only intercept Enter to pick a suggestion if the typed text doesn't already exactly match it
                  if (active && active.name.toLowerCase() !== value.trim().toLowerCase()) {
                    e.preventDefault();
                    pickOption(active);
                  } else {
                    setOpen(false);
                  }
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setOpen(false);
                }
              }
            }}
            className="w-full h-9 rounded-md border border-border bg-background/60 pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500/40 transition-colors"
          />
          {value && (
            <button
              type="button"
              aria-label="Clear item name"
              onClick={() => {
                onChange("");
                setOpen(true);
              }}
              className="absolute right-2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {open && matches.length > 0 && (
          <div
            role="listbox"
            className="absolute left-0 right-0 top-full mt-1 z-50 max-h-60 overflow-y-auto rounded-lg border border-gold-500/30 bg-card shadow-2xl divide-y divide-border/40"
          >
            {matches.map((opt, idx) => (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={idx === highlightIndex}
                onMouseDown={(e) => {
                  // Prevent blur before selection
                  e.preventDefault();
                  pickOption(opt);
                }}
                onMouseEnter={() => setHighlightIndex(idx)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                  idx === highlightIndex ? "bg-gold-500/15 text-foreground" : "hover:bg-muted/40 text-foreground"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {opt.itemType === "weapon" ? (
                    <Swords className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-gold-500 shrink-0" />
                  )}
                  <span className="font-semibold truncate">{opt.name}</span>
                  <span className="text-[10px] text-muted-foreground truncate hidden sm:inline">
                    {opt.subtitle}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {opt.isStandardFiveStar && (
                    <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30">
                      Standard
                    </span>
                  )}
                  <Badge variant={opt.rarity === 5 ? "rarity-5" : "rarity-4"} className="text-[10px] px-1.5 py-0">
                    {opt.rarity}★
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
);
