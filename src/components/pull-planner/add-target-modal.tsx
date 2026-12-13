"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ElementIcon } from "@/components/ui/element-icon";
import { Pagination } from "@/components/ui/pagination";
import { characterCatalogRepo } from "@/lib/repositories/CharacterCatalogRepository";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { getCharacterPortrait } from "@/lib/data/character-portraits";
import { CharacterTargetPriority } from "@/lib/db/indexed-db";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Check, Plus, Search, Target, X } from "lucide-react";

const ELEMENTS = ["All", "Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"] as const;

export interface AddTargetModalProps {
  open: boolean;
  onClose: () => void;
  existingTargetCharIds: ReadonlySet<string>;
  ownedByCharId: ReadonlyMap<string, { constellation: number }>;
  bannerVersionByCharId: ReadonlyMap<string, string>;
  onConfirmAdd: (
    entries: Array<{
      characterId: string;
      targetConstellation: number;
      priority: CharacterTargetPriority;
      bannerId?: string;
    }>
  ) => Promise<void>;
}

function TargetPortrait({
  portraitUrl,
  id,
  name,
  element,
}: {
  portraitUrl?: string;
  id: string;
  name: string;
  element: string;
}) {
  const fallbackKey = name.replace(/[^A-Za-z0-9]/g, "");
  const iconFile =
    portraitUrl?.match(/(UI_AvatarIcon_[^/?#]+\.png)/i)?.[1] ??
    portraitUrl?.split("/").pop() ??
    (fallbackKey ? `UI_AvatarIcon_${fallbackKey}.png` : undefined);

  const candidates = React.useMemo(() => {
    const urls: string[] = [];
    if (iconFile) {
      urls.push(`https://raw.githubusercontent.com/muakasan/genshin-portraits/master/assets/${iconFile}`);
      urls.push(`https://gi.yatta.moe/assets/UI/${iconFile}`);
      urls.push(`https://enka.network/ui/${iconFile}`);
    }
    if (portraitUrl) urls.push(portraitUrl);
    const local = getCharacterPortrait(id, name)?.src;
    if (local) urls.push(local);
    return Array.from(new Set(urls));
  }, [iconFile, portraitUrl, id, name]);

  const [idx, setIdx] = React.useState(0);
  React.useEffect(() => {
    setIdx(0);
  }, [id]);

  if (idx < candidates.length) {
    return (
      <img
        src={candidates[idx]}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setIdx((i) => i + 1)}
        className="w-full h-full object-cover object-top"
      />
    );
  }
  return (
    <div className="w-full h-full flex items-center justify-center text-lg font-bold text-muted-foreground">
      {element !== "None" ? <ElementIcon element={element} size="md" /> : name.charAt(0)}
    </div>
  );
}

export function AddCharacterTargetModal({
  open,
  onClose,
  existingTargetCharIds,
  ownedByCharId,
  bannerVersionByCharId,
  onConfirmAdd,
}: AddTargetModalProps) {
  const [catalog, setCatalog] = React.useState(GENSHIN_DB_CHARACTERS);
  const [source, setSource] = React.useState<"firestore" | "cache" | "builtin">("builtin");
  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebouncedValue(search, 120);
  const [elementFilter, setElementFilter] = React.useState<string>("All");
  const [rarityFilter, setRarityFilter] = React.useState<"All" | 5 | 4>(5);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(15);

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [defaultPriority, setDefaultPriority] = React.useState<CharacterTargetPriority>("HIGH");
  const [defaultConstellation, setDefaultConstellation] = React.useState<number>(0);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    characterCatalogRepo
      .getCharacters()
      .then((res) => {
        if (cancelled) return;
        const merged = new Map<string, (typeof GENSHIN_DB_CHARACTERS)[number]>();
        for (const c of GENSHIN_DB_CHARACTERS) merged.set(c.id, c);
        for (const c of CANONICAL_CHARACTERS) {
          if (!merged.has(c.id)) merged.set(c.id, c as any);
        }
        for (const c of res.characters) merged.set(c.id, { ...(merged.get(c.id) ?? {}), ...c } as any);
        setCatalog(Array.from(merged.values()));
        setSource(res.source);
      })
      .catch(() => {});

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose, submitting]);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedSearch, elementFilter, rarityFilter, pageSize]);

  const filtered = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return catalog
      .filter((c) => {
        if (rarityFilter !== "All" && c.rarity !== rarityFilter) return false;
        if (elementFilter !== "All" && c.element !== elementFilter) return false;
        if (q) {
          const hay = `${c.name} ${c.element} ${c.weaponType} ${c.region ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aBanner = bannerVersionByCharId.has(a.id) ? 0 : 1;
        const bBanner = bannerVersionByCharId.has(b.id) ? 0 : 1;
        if (aBanner !== bBanner) return aBanner - bBanner;
        return b.rarity - a.rarity || a.name.localeCompare(b.name);
      });
  }, [catalog, debouncedSearch, elementFilter, rarityFilter, bannerVersionByCharId]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = React.useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  function toggleChar(id: string) {
    if (existingTargetCharIds.has(id)) return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleConfirm() {
    if (selectedIds.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onConfirmAdd(
        selectedIds.map((cid) => {
          const owned = ownedByCharId.get(cid);
          const goalConst = owned
            ? Math.max(defaultConstellation, Math.min(6, owned.constellation + 1))
            : defaultConstellation;
          return {
            characterId: cid,
            targetConstellation: goalConst,
            priority: defaultPriority,
            bannerId: bannerVersionByCharId.get(cid),
          };
        })
      );
      setSelectedIds([]);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add Character Target"
        style={{ width: "min(var(--character-modal-width), 100%)", height: "min(86vh, 100%)" }}
        className="cg-wide-modal genshin-modal flex flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-5 border-b border-border/70 bg-muted/15 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-2xl sm:text-3xl font-bold text-foreground flex items-center gap-3 flex-wrap">
              <Target className="w-6 h-6 text-gold-400" />
              Add Character Target
              <Badge variant="outline" className="text-xs sm:text-sm px-2.5 py-0.5">
                {source === "firestore" ? "Firestore Live" : source === "cache" ? "Cached Catalog" : "Built-in Catalog"}
              </Badge>
            </h3>
            <p className="text-sm sm:text-base text-muted-foreground mt-1">
              Select one or more characters to add to your wish queue. Adding a target never modifies your owned roster.
            </p>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="h-10 w-10"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Search & Filters */}
        <div className="shrink-0 px-6 py-4 border-b border-border/70 bg-muted/10 space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search any playable character by name, element, or weapon..."
                className="pl-11 h-11 text-base"
                autoFocus
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center rounded-lg border border-border/80 p-1 bg-muted/30">
                {(["All", 5, 4] as const).map((r) => (
                  <button
                    key={String(r)}
                    type="button"
                    onClick={() => setRarityFilter(r)}
                    className={`px-3 py-1 text-sm rounded-md transition-colors ${
                      rarityFilter === r
                        ? "bg-gold-500/20 text-gold-300 font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r === "All" ? "All ★" : `${r}★`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {ELEMENTS.map((el) => (
                <button
                  key={el}
                  type="button"
                  onClick={() => setElementFilter(el)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-sm transition-colors ${
                    elementFilter === el
                      ? "bg-gold-500/20 text-gold-300 border-gold-500/50 font-semibold"
                      : "bg-muted/30 text-muted-foreground border-border/70 hover:text-foreground"
                  }`}
                >
                  {el !== "All" && <ElementIcon element={el} size="xs" />}
                  {el}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="inline-flex items-center gap-2 text-muted-foreground">
                Initial Priority:
                <select
                  value={defaultPriority}
                  onChange={(e) => setDefaultPriority(e.target.value as CharacterTargetPriority)}
                  className="h-9 rounded-md border border-border/80 px-2.5 text-sm text-foreground"
                >
                  <option value="MUST_PULL">Must Pull</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-2 text-muted-foreground">
                Target Goal:
                <select
                  value={defaultConstellation}
                  onChange={(e) => setDefaultConstellation(Number(e.target.value))}
                  className="h-9 rounded-md border border-border/80 px-2.5 text-sm text-foreground"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                    <option key={c} value={c}>
                      C{c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Character Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {filtered.length === 0 ? (
            <p className="text-center text-base text-muted-foreground py-12">
              No matching characters found.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {paged.map((char) => {
                const alreadyTarget = existingTargetCharIds.has(char.id);
                const isSelected = selectedIds.includes(char.id);
                const owned = ownedByCharId.get(char.id);
                const bannerTag = bannerVersionByCharId.get(char.id);
                const rarityBg =
                  char.rarity >= 5
                    ? "bg-gradient-to-b from-amber-500/30 via-[#1c2d52] to-[#0f1c38] border-amber-400/45"
                    : "bg-gradient-to-b from-purple-500/30 via-[#1c2d52] to-[#0f1c38] border-purple-400/45";

                return (
                  <button
                    key={char.id}
                    type="button"
                    disabled={alreadyTarget || submitting}
                    aria-pressed={isSelected}
                    onClick={() => toggleChar(char.id)}
                    className={`text-left flex flex-col justify-between rounded-xl border p-4 gap-3 transition-all ${
                      alreadyTarget
                        ? "opacity-50 cursor-not-allowed border-border/50 bg-muted/15"
                        : isSelected
                          ? "border-[#F2D38A] ring-2 ring-[#F2D38A]/70 bg-[#D7B66D]/18 shadow-md"
                          : "border-border/70 bg-background/60 hover:border-amber-500/50 hover:bg-background/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      {bannerTag ? (
                        <Badge variant="gold" className="text-xs px-2 py-0">
                          {bannerTag}
                        </Badge>
                      ) : (
                        <span className="text-xs font-mono text-amber-300 font-semibold">
                          {char.rarity}★
                        </span>
                      )}
                      {owned ? (
                        <Badge variant="outline" className="text-xs px-2 py-0 border-emerald-500/45 text-emerald-300">
                          Owned · C{owned.constellation}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Unowned</span>
                      )}
                    </div>

                    <div
                      className={`relative mx-auto w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border shrink-0 shadow-inner ${rarityBg}`}
                    >
                      <TargetPortrait
                        portraitUrl={(char as { portraitUrl?: string }).portraitUrl}
                        id={char.id}
                        name={char.name}
                        element={char.element}
                      />
                    </div>

                    <div className="space-y-1 min-w-0 w-full text-center">
                      <p className="text-base font-bold text-foreground truncate">{char.name}</p>
                      <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground truncate">
                        {(char.element as string) !== "None" && <ElementIcon element={char.element} size="xs" />}
                        <span>{char.element}</span>
                        <span>·</span>
                        <span>{char.weaponType}</span>
                      </p>
                    </div>

                    <div className="pt-2 border-t border-border/60 w-full text-center text-sm">
                      {alreadyTarget ? (
                        <span className="text-muted-foreground font-medium">Already in Queue</span>
                      ) : isSelected ? (
                        <span className="text-[#F2D38A] font-semibold inline-flex items-center gap-1.5">
                          <Check className="w-4 h-4" />
                          Selected
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Click to target</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="shrink-0 px-6 py-2 border-t border-border/60 bg-muted/10">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            pageSizes={[15, 25, 40]}
            totalItems={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>

        {/* Footer */}
        <div className="shrink-0 px-6 py-4 border-t border-border/70 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm sm:text-base text-muted-foreground">
            {selectedIds.length > 0 ? (
              <span className="text-foreground font-medium">
                {selectedIds.length} character{selectedIds.length > 1 ? "s" : ""} selected · Priority:{" "}
                <strong className="text-gold-300">{defaultPriority.replace("_", " ")}</strong> · Goal:{" "}
                <strong className="text-gold-300">C{defaultConstellation}</strong>
              </span>
            ) : (
              "Click one or more characters above to add them to your Pull Planner target queue."
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="h-10 px-5 text-sm sm:text-base"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selectedIds.length === 0 || submitting}
              onClick={handleConfirm}
              className="h-10 px-5 text-sm sm:text-base gap-1.5 bg-[#D7B66D] text-[#101B35] hover:bg-[#F2D38A] font-semibold"
            >
              <Plus className="w-4 h-4" />
              {submitting
                ? "Adding..."
                : selectedIds.length > 1
                  ? `Add ${selectedIds.length} Targets`
                  : "Add Target"}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
