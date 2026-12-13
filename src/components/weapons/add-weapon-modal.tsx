import * as React from "react";
import { createPortal } from "react-dom";
import { SharedWeaponSummary } from "@/lib/repositories/WeaponCatalogRepository";
import { WeaponIcon } from "@/components/ui/weapon-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWeaponModelManifest } from "@/lib/weapons/weapon-3d-manifest";
import { Box, Plus, Search, Star, X, Check } from "lucide-react";

const WEAPON_TYPES = ["All", "Sword", "Claymore", "Polearm", "Bow", "Catalyst"] as const;
const RARITIES = ["All", "5", "4", "3"] as const;
const ADD_PAGE_SIZE = 12;

export interface AddWeaponModalProps {
  open: boolean;
  onClose: () => void;
  catalog: SharedWeaponSummary[];
  catalogSource: "firestore" | "cache" | "builtin";
  ownedCountsByWeaponId: Map<string, number>;
  onAddWeapon: (weapon: SharedWeaponSummary) => Promise<void>;
}

export function AddWeaponModal({
  open,
  onClose,
  catalog,
  catalogSource,
  ownedCountsByWeaponId,
  onAddWeapon,
}: AddWeaponModalProps) {
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string>("All");
  const [rarityFilter, setRarityFilter] = React.useState<string>("All");
  const [ownershipFilter, setOwnershipFilter] = React.useState<"All" | "Unowned" | "Owned">("All");
  const [only3D, setOnly3D] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const { has3DModel } = useWeaponModelManifest();

  // Strictly temporary, unsaved selection state — never writes to Dexie on selection
  const [selectedWeapon, setSelectedWeapon] = React.useState<SharedWeaponSummary | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const resetTemporaryState = React.useCallback(() => {
    setSearch("");
    setTypeFilter("All");
    setRarityFilter("All");
    setOwnershipFilter("All");
    setOnly3D(false);
    setPage(0);
    setSelectedWeapon(null);
    setSubmitError(null);
  }, []);

  const handleDismiss = React.useCallback(() => {
    if (submittingRef.current) return;
    resetTemporaryState();
    onClose();
  }, [onClose, resetTemporaryState]);

  // Reset pagination when filters change
  React.useEffect(() => {
    setPage(0);
  }, [search, typeFilter, rarityFilter, ownershipFilter, only3D]);

  // Reset temporary state whenever modal closes
  React.useEffect(() => {
    if (!open) {
      resetTemporaryState();
    }
  }, [open, resetTemporaryState]);

  // Lock background document scrolling & handle Escape key while open
  React.useEffect(() => {
    if (!open) return;

    const scrollY = window.scrollY;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyTouchAction = document.body.style.touchAction;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.touchAction = "none";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleDismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.touchAction = prevBodyTouchAction;
      if (typeof window.scrollTo === "function") {
        window.scrollTo(0, scrollY);
      }
    };
  }, [open, handleDismiss]);

  const filteredWeapons = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter((w) => {
        if (typeFilter !== "All" && String(w.weaponType) !== typeFilter) return false;
        if (rarityFilter !== "All" && String(w.rarity) !== rarityFilter) return false;
        const ownedCount = ownedCountsByWeaponId.get(w.id) ?? 0;
        if (ownershipFilter === "Owned" && ownedCount === 0) return false;
        if (ownershipFilter === "Unowned" && ownedCount > 0) return false;
        if (only3D && !has3DModel(w.id, w.name)) return false;
        if (q) {
          const matchesName = w.name.toLowerCase().includes(q);
          const matchesType = String(w.weaponType).toLowerCase().includes(q);
          const matchesSub = (w.secondaryStatType ?? "").toLowerCase().includes(q);
          if (!matchesName && !matchesType && !matchesSub) return false;
        }
        return true;
      })
      .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
  }, [catalog, typeFilter, rarityFilter, ownershipFilter, only3D, has3DModel, search, ownedCountsByWeaponId]);

  const totalPages = Math.max(1, Math.ceil(filteredWeapons.length / ADD_PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedWeapons = filteredWeapons.slice(
    safePage * ADD_PAGE_SIZE,
    (safePage + 1) * ADD_PAGE_SIZE
  );

  if (!open) return null;

  const selectedOwnedCount = selectedWeapon
    ? ownedCountsByWeaponId.get(selectedWeapon.id) ?? 0
    : 0;

  async function handleConfirmAdd() {
    if (!selectedWeapon || submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onAddWeapon(selectedWeapon);
      resetTemporaryState();
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to add weapon.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
      onClick={handleDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add Weapon from Shared Catalog"
        style={{ width: "min(var(--weapon-modal-width), 100%)", height: "min(82vh, 100%)" }}
        className="cg-wide-modal genshin-modal flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-5 border-b border-border/70 bg-muted/15 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-2xl sm:text-3xl font-bold text-foreground flex items-center flex-wrap gap-3">
              <span>Add Weapon from Shared Catalog</span>
              <Badge variant="outline" className="text-xs sm:text-sm px-2.5 py-0.5 shrink-0">
                {catalogSource === "firestore"
                  ? "Firestore Live"
                  : catalogSource === "cache"
                    ? "Cached"
                    : "Built-in"}
              </Badge>
            </h3>
            <p className="text-sm sm:text-base text-muted-foreground mt-1">
              {filteredWeapons.length} matching weapons · Select a weapon below, then confirm to save (Lv.1, A0, R1)
            </p>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={handleDismiss}
            disabled={isSubmitting}
            aria-label="Close"
            className="h-10 w-10 shrink-0"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Search & Filters */}
        <div className="shrink-0 px-6 py-4 border-b border-border/70 space-y-3 bg-muted/10">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by weapon name, type, or secondary stat..."
                className="pl-11 h-11 text-base"
                autoFocus
              />
            </div>
            <div className="flex items-center rounded-lg border border-border/80 p-1 bg-muted/30 self-start">
              {(["All", "Unowned", "Owned"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setOwnershipFilter(status)}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                    ownershipFilter === status
                      ? "bg-gold-500/20 text-gold-600 dark:text-gold-300 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={only3D}
              onClick={() => setOnly3D((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                only3D
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40 font-semibold"
                  : "border-border/80 bg-muted/30 text-muted-foreground hover:text-foreground"
              }`}
              title="Show only weapons with a 3D model available"
            >
              <Box className="w-4 h-4" />
              3D Only
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center rounded-lg border border-border/80 p-1 bg-muted/30">
              {WEAPON_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1 text-sm font-medium rounded-md transition-colors ${
                    typeFilter === t
                      ? "bg-gold-500/20 text-gold-600 dark:text-gold-300 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex items-center rounded-lg border border-border/80 p-1 bg-muted/30">
              {RARITIES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRarityFilter(r)}
                  className={`px-3 py-1 text-sm font-medium rounded-md transition-colors ${
                    rarityFilter === r
                      ? "bg-gold-500/20 text-gold-600 dark:text-gold-300 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {r === "All" ? "All ★" : `${r}★`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrollable Grid Container (scrolls independently while background page is locked) */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6"
          style={{ touchAction: "pan-y" }}
        >
          {filteredWeapons.length === 0 ? (
            <p className="text-center text-base text-muted-foreground py-12">
              No matching weapons found.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {pagedWeapons.map((weapon) => {
                const ownedCount = ownedCountsByWeaponId.get(weapon.id) ?? 0;
                const isSelected = selectedWeapon?.id === weapon.id;

                return (
                  <button
                    key={weapon.id}
                    type="button"
                    disabled={isSubmitting}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSubmitError(null);
                      setSelectedWeapon((prev) => (prev?.id === weapon.id ? null : weapon));
                    }}
                    className={`text-left flex flex-col justify-between rounded-xl border p-4 gap-3.5 transition-all ${
                      isSelected
                        ? "border-[#F2D38A] ring-2 ring-[#F2D38A]/70 bg-[#D7B66D]/18 shadow-md"
                        : ownedCount > 0
                          ? "border-gold-500/45 bg-gold-500/[0.06] hover:border-gold-500/75"
                          : "border-border/70 bg-background/60 hover:border-amber-500/50 hover:bg-background/80"
                    }`}
                  >
                    {/* Top Meta Row: Rarity + Ownership Status */}
                    <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                      <span className="text-sm font-mono font-bold text-amber-400 flex items-center gap-1 shrink-0">
                        {weapon.rarity}
                        <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                      </span>
                      {ownedCount > 0 ? (
                        <Badge
                          variant="gold"
                          className="text-xs px-2.5 py-0.5 whitespace-nowrap shrink-0"
                        >
                          Owned ({ownedCount})
                        </Badge>
                      ) : (
                        <span className="text-xs sm:text-sm text-muted-foreground whitespace-nowrap shrink-0">
                          Unowned
                        </span>
                      )}
                    </div>

                    {/* Artwork + Name + Substat */}
                    <div className="flex items-center gap-3.5 min-w-0 w-full">
                      <WeaponIcon
                        src={weapon.iconUrl}
                        alt={weapon.name}
                        className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl border border-border/60 shrink-0"
                        iconClassName="w-9 h-9"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p
                          className="text-base sm:text-lg font-bold text-foreground line-clamp-2 leading-snug"
                          title={weapon.name}
                        >
                          {weapon.name}
                        </p>
                        <p className="text-sm text-muted-foreground truncate">
                          {weapon.weaponType}
                        </p>
                        {weapon.secondaryStatType && (
                          <p className="text-xs sm:text-sm text-gold-300/90 truncate">
                            {weapon.secondaryStatType}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Selection State Pill */}
                    <div className="pt-2 border-t border-border/60 w-full flex items-center justify-between text-sm">
                      <span className={isSelected ? "text-[#F2D38A] font-semibold flex items-center gap-1.5" : "text-muted-foreground"}>
                        {isSelected ? (
                          <>
                            <Check className="w-4 h-4" />
                            Selected
                          </>
                        ) : ownedCount > 0 ? (
                          "Select to add copy"
                        ) : (
                          "Click to select"
                        )}
                      </span>
                      {weapon.baseAtk ? (
                        <span className="font-mono font-semibold text-muted-foreground">ATK {weapon.baseAtk}</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-3 border-t border-border/70 text-sm sm:text-base text-muted-foreground bg-muted/10">
            <span className="font-mono">
              {safePage * ADD_PAGE_SIZE + 1}–
              {Math.min((safePage + 1) * ADD_PAGE_SIZE, filteredWeapons.length)} of{" "}
              {filteredWeapons.length}
            </span>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage === 0 || isSubmitting}
                onClick={() => setPage(safePage - 1)}
                className="h-10 px-4 text-sm"
              >
                Prev
              </Button>
              <span className="font-mono font-medium text-foreground">
                Page {safePage + 1} / {totalPages}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage >= totalPages - 1 || isSubmitting}
                onClick={() => setPage(safePage + 1)}
                className="h-10 px-4 text-sm"
              >
                Next
              </Button>
            </div>
          </div>
        )}

        {/* Confirmation Footer: explicit Confirm vs Cancel */}
        <div className="shrink-0 px-6 py-4 border-t border-border/70 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1 text-sm sm:text-base">
            {submitError ? (
              <p className="text-red-400 font-medium">{submitError}</p>
            ) : selectedWeapon ? (
              <div className="flex items-center gap-3 min-w-0">
                <WeaponIcon
                  src={selectedWeapon.iconUrl}
                  alt={selectedWeapon.name}
                  className="w-11 h-11 rounded-lg border border-border/60 shrink-0"
                  iconClassName="w-5 h-5"
                />
                <div className="min-w-0">
                  <p className="font-bold text-foreground truncate">
                    {selectedWeapon.name}{" "}
                    <span className="text-muted-foreground font-normal">
                      ({selectedWeapon.rarity}★ {selectedWeapon.weaponType})
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground truncate">
                    {selectedOwnedCount > 0
                      ? `Already owned (${selectedOwnedCount}) — will add a separate Lv.1 R1 copy`
                      : "Unsaved selection — click Add Weapon to save to your collection"}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground">
                Select a weapon from the catalog above to add to your collection.
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={handleDismiss}
              className="h-10 px-5 text-sm sm:text-base"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedWeapon || isSubmitting}
              onClick={handleConfirmAdd}
              className="h-10 px-5 text-sm sm:text-base gap-1.5 bg-[#D7B66D] text-[#101B35] hover:bg-[#F2D38A] font-semibold"
            >
              <Plus className="w-4 h-4" />
              {isSubmitting
                ? "Adding..."
                : selectedOwnedCount > 0
                  ? "Confirm Add Copy"
                  : "Add Weapon"}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
