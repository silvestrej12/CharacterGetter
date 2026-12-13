import * as React from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { SharedWeaponSummary } from "@/lib/repositories/WeaponCatalogRepository";
import { LocalWeaponRecord } from "@/lib/db/indexed-db";
import { playerWeaponRepo } from "@/lib/repositories/PlayerWeaponRepository";
import { WeaponCompatibilityService } from "@/lib/services/WeaponCompatibilityService";
import {
  clamp,
  computeWeaponStatsAtLevel,
  getAscension,
  getValidAscensionsForLevel,
} from "@/lib/utils/progression";
import { WeaponIcon } from "@/components/ui/weapon-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmountStepper } from "@/components/ui/amount-stepper";
import { ElementIcon } from "@/components/ui/element-icon";
import { ResourceIcon } from "@/components/ui/resource-icon";
import { slugifyWeaponKey, useWeaponModelEntry } from "@/lib/weapons/weapon-3d-manifest";
import { usePlayerResources } from "@/lib/hooks/use-local-player";
import { calculateWeaponMaterialRequirements } from "@/lib/data/resources";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Pencil,
  Plus,
  Save,
  Shield,
  Sparkles,
  Star,
  Sword,
  Trash2,
  X,
} from "lucide-react";

const Weapon3DViewer = React.lazy(() => import("@/components/weapons/weapon-3d-viewer"));

export interface CharacterSummaryForWeapon {
  characterId: string;
  name: string;
  element: string;
  weaponType: string;
  rarity: number;
}

export interface WeaponDetailsModalProps {
  open: boolean;
  onClose: () => void;
  catalogWeapon: SharedWeaponSummary;
  ownedInstance: LocalWeaponRecord | null;
  allOwnedWeapons: LocalWeaponRecord[];
  characters: CharacterSummaryForWeapon[];
  initialEditing?: boolean;
  onAddedInstance?: (instance: LocalWeaponRecord) => void;
  onDeletedInstance?: () => void;
}

export function WeaponDetailsModal({
  open,
  onClose,
  catalogWeapon,
  ownedInstance,
  allOwnedWeapons,
  characters,
  initialEditing = false,
  onAddedInstance,
  onDeletedInstance,
}: WeaponDetailsModalProps) {
  const [isEditing, setIsEditing] = React.useState(initialEditing && Boolean(ownedInstance));
  const [saving, setSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [showCharacterPicker, setShowCharacterPicker] = React.useState(false);
  const [charSearch, setCharSearch] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [visualMode, setVisualMode] = React.useState<"2d" | "3d">("2d");
  const [expanded3D, setExpanded3D] = React.useState(false);

  const { entry: weapon3DEntry, available: has3DModel } = useWeaponModelEntry(
    catalogWeapon.id,
    catalogWeapon.name
  );
  const { resources: localResources } = usePlayerResources();
  const ownedByResourceId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of localResources) map.set(r.itemId, r.quantity);
    return map;
  }, [localResources]);
  const weaponSlug = React.useMemo(
    () => slugifyWeaponKey(catalogWeapon.name || catalogWeapon.id),
    [catalogWeapon.name, catalogWeapon.id]
  );

  const [draft, setDraft] = React.useState({
    level: ownedInstance?.level ?? 1,
    ascension: ownedInstance?.ascension ?? 0,
    refinement: ownedInstance?.refinement ?? 1,
    notes: ownedInstance?.notes ?? "",
  });

  React.useEffect(() => {
    setIsEditing(initialEditing && Boolean(ownedInstance));
    setSaveMessage(null);
    setSaveError(null);
    setShowCharacterPicker(false);
    setConfirmDelete(false);
    setVisualMode("2d");
    setExpanded3D(false);
    if (ownedInstance) {
      setDraft({
        level: ownedInstance.level,
        ascension: ownedInstance.ascension ?? getAscension(ownedInstance.level),
        refinement: ownedInstance.refinement,
        notes: ownedInstance.notes ?? "",
      });
    }
  }, [ownedInstance?.id, catalogWeapon.id, initialEditing]);

  // Keep draft synced when ownedInstance updates externally (and not currently editing)
  React.useEffect(() => {
    if (!isEditing && ownedInstance) {
      setDraft({
        level: ownedInstance.level,
        ascension: ownedInstance.ascension ?? getAscension(ownedInstance.level),
        refinement: ownedInstance.refinement,
        notes: ownedInstance.notes ?? "",
      });
    }
  }, [ownedInstance, isEditing]);

  // Escape key & scroll lock
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (!isEditing || !ownedInstance) return false;
    return (
      draft.level !== ownedInstance.level ||
      draft.ascension !== (ownedInstance.ascension ?? getAscension(ownedInstance.level)) ||
      draft.refinement !== ownedInstance.refinement ||
      draft.notes.trim() !== (ownedInstance.notes ?? "").trim()
    );
  }, [isEditing, ownedInstance, draft]);

  const displayedLevel = ownedInstance ? (isEditing ? draft.level : ownedInstance.level) : 90;
  const displayedAsc = ownedInstance
    ? isEditing
      ? draft.ascension
      : (ownedInstance.ascension ?? getAscension(ownedInstance.level))
    : 6;
  const displayedRefinement = ownedInstance
    ? isEditing
      ? draft.refinement
      : ownedInstance.refinement
    : 1;

  const currentStats = React.useMemo(
    () => computeWeaponStatsAtLevel(catalogWeapon, displayedLevel, displayedAsc),
    [catalogWeapon, displayedLevel, displayedAsc]
  );

  const equippedChar = React.useMemo(() => {
    if (!ownedInstance?.equippedTo) return null;
    return (
      characters.find((c) => c.characterId === ownedInstance.equippedTo) ?? {
        characterId: ownedInstance.equippedTo,
        name: ownedInstance.equippedTo,
        element: "None",
        weaponType: String(catalogWeapon.weaponType),
        rarity: 5,
      }
    );
  }, [ownedInstance?.equippedTo, characters, catalogWeapon.weaponType]);

  const equippedWeaponByCharId = React.useMemo(() => {
    const map = new Map<string, LocalWeaponRecord>();
    for (const w of allOwnedWeapons) {
      if (w.equippedTo) map.set(w.equippedTo, w);
    }
    return map;
  }, [allOwnedWeapons]);

  const compatibleCharacters = React.useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    return characters.filter((c) => {
      if (!WeaponCompatibilityService.isCompatible(c.weaponType, String(catalogWeapon.weaponType))) {
        return false;
      }
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [characters, catalogWeapon.weaponType, charSearch]);

  if (!open) return null;

  async function saveEdits() {
    if (!ownedInstance) return;
    const newLevel = clamp(draft.level, 1, 90);
    const validAscs = getValidAscensionsForLevel(newLevel);
    const newAscension = validAscs.includes(draft.ascension) ? draft.ascension : validAscs[0];
    const newRefinement = clamp(draft.refinement, 1, 5);

    setSaving(true);
    setSaveError(null);
    try {
      await playerWeaponRepo.updateWeapon(ownedInstance.id, {
        level: newLevel,
        ascension: newAscension,
        refinement: newRefinement,
        notes: draft.notes,
      });
      setIsEditing(false);
      setSaveMessage("Weapon progression saved to local Dexie storage.");
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save weapon progression.");
    } finally {
      setSaving(false);
    }
  }

  async function handleEquipToCharacter(characterId: string) {
    if (!ownedInstance) return;
    setSaving(true);
    setSaveError(null);
    try {
      await playerWeaponRepo.equipWeapon(ownedInstance.id, characterId);
      setShowCharacterPicker(false);
      const targetName = characters.find((c) => c.characterId === characterId)?.name ?? characterId;
      setSaveMessage(`Equipped to ${targetName}.`);
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to equip weapon.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUnequip() {
    if (!ownedInstance) return;
    setSaving(true);
    setSaveError(null);
    try {
      await playerWeaponRepo.unequipWeapon(ownedInstance.id);
      setSaveMessage("Weapon unequipped.");
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to unequip weapon.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddToCollection() {
    setSaving(true);
    setSaveError(null);
    try {
      const created = await playerWeaponRepo.addWeapon({
        weaponId: catalogWeapon.id,
        name: catalogWeapon.name,
        level: 1,
        ascension: 0,
        refinement: 1,
      });
      onAddedInstance?.(created);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to add weapon.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!ownedInstance) return;
    setSaving(true);
    try {
      await playerWeaponRepo.deleteWeapon(ownedInstance.id);
      onDeletedInstance?.();
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to remove weapon.");
    } finally {
      setSaving(false);
    }
  }

  const refinementEntries = catalogWeapon.refinementValues
    ? Object.entries(catalogWeapon.refinementValues).sort((a, b) => Number(a[0]) - Number(b[0]))
    : [];

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="cg-modal-backdrop z-[100] flex items-center justify-center p-3 sm:p-5 md:p-6 overscroll-contain animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${catalogWeapon.name} details`}
        className="genshin-modal w-full max-w-7xl max-h-full sm:h-[min(84vh,100%)] flex flex-col rounded-xl sm:rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-5 py-3 border-b border-border/60 bg-muted/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <h3 className="text-2xl sm:text-3xl font-bold text-foreground leading-tight truncate">
                {catalogWeapon.name}
              </h3>
              <p className="text-sm sm:text-base text-muted-foreground truncate">
                {catalogWeapon.rarity}-Star {catalogWeapon.weaponType}
                {catalogWeapon.secondaryStatType ? ` · ${catalogWeapon.secondaryStatType}` : ""}
              </p>
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <Badge
                variant={
                  catalogWeapon.rarity >= 5
                    ? "rarity-5"
                    : catalogWeapon.rarity === 4
                      ? "rarity-4"
                      : "outline"
                }
              >
                {catalogWeapon.rarity}★ {catalogWeapon.weaponType}
              </Badge>
              {ownedInstance ? (
                <Badge variant="gold">
                  Owned · R{displayedRefinement}
                </Badge>
              ) : (
                <Badge variant="outline">Unowned</Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {ownedInstance && !isEditing && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSaveError(null);
                  setSaveMessage(null);
                  setIsEditing(true);
                }}
                className="h-8 px-3 text-xs gap-1.5 border-[#D7B66D]/40 bg-[#1C3154]/80 hover:bg-[#243F6B] text-[#F2D38A]"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </Button>
            )}
            {ownedInstance && isEditing && (
              <div className="flex items-center gap-1.5">
                {hasUnsavedChanges && (
                  <Badge variant="outline" className="text-[10px] border-amber-400/50 text-amber-300">
                    Unsaved
                  </Badge>
                )}
                <Button
                  size="sm"
                  onClick={saveEdits}
                  disabled={saving}
                  className="h-8 px-3 text-xs gap-1 bg-[#D7B66D] text-[#101B35] hover:bg-[#F2D38A] font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? "Saving..." : "Save"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setIsEditing(false);
                    setSaveError(null);
                    setDraft({
                      level: ownedInstance.level,
                      ascension: ownedInstance.ascension ?? getAscension(ownedInstance.level),
                      refinement: ownedInstance.refinement,
                      notes: ownedInstance.notes ?? "",
                    });
                  }}
                  disabled={saving}
                  className="h-8 px-2.5 text-xs"
                >
                  Cancel
                </Button>
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 p-0"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Feedback banners */}
        {saveMessage && (
          <div className="px-5 py-2 bg-emerald-500/15 border-b border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}
        {saveError && (
          <div className="px-5 py-2 bg-red-500/15 border-b border-red-500/30 text-xs text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {/* Modal Body */}
        {visualMode === "3d" && expanded3D ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 bg-muted/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-lg border border-border/70 bg-background/60 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setVisualMode("2d");
                    setExpanded3D(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  2D Art
                </button>
                <button
                  type="button"
                  onClick={() => setVisualMode("3d")}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#D7B66D] text-[#101B35] transition-colors"
                >
                  <Box className="w-3.5 h-3.5" />
                  3D View
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Registry path: <code className="text-foreground/90">public/models/weapons/{weaponSlug}.glb</code>
              </p>
            </div>
            <React.Suspense
              fallback={
                <div className="h-[460px] sm:h-[520px] rounded-xl border border-[#D7B66D]/35 bg-[#0b1426]/90 flex items-center justify-center text-xs text-muted-foreground animate-pulse">
                  Loading Three.js 3D Viewer…
                </div>
              }
            >
              <Weapon3DViewer
                weaponId={catalogWeapon.id}
                weaponName={catalogWeapon.name}
                weaponType={String(catalogWeapon.weaponType)}
                rarity={catalogWeapon.rarity}
                manifestEntry={weapon3DEntry}
                fallbackArtworkUrl={catalogWeapon.iconUrl}
                expanded
                onToggleExpand={() => setExpanded3D(false)}
                onSwitchTo2D={() => {
                  setVisualMode("2d");
                  setExpanded3D(false);
                }}
              />
            </React.Suspense>
          </div>
        ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] overflow-y-auto lg:overflow-hidden">
          {/* Left Sidebar: Artwork / 3D Viewer + Progression + Equipment */}
          <aside className="lg:overflow-y-auto p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-border/60 bg-muted/10">
            {/* 2D Artwork / 3D View Switcher */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-lg border border-border/70 bg-background/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => setVisualMode("2d")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      visualMode === "2d"
                        ? "bg-[#D7B66D] text-[#101B35] font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <ImageIcon className="w-3 h-3" />
                    2D Art
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualMode("3d")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      visualMode === "3d"
                        ? "bg-[#D7B66D] text-[#101B35] font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Box className="w-3 h-3" />
                    3D View
                    {has3DModel && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                        title="Verified 3D model available"
                      />
                    )}
                  </button>
                </div>
                {visualMode === "3d" && (
                  <span className="text-[10px] font-mono text-gold-400/90">
                    R3F · Three.js
                  </span>
                )}
              </div>

              {visualMode === "2d" ? (
                <div className="relative rounded-xl border border-[#D7B66D]/35 bg-gradient-to-b from-[#1C3154]/60 via-[#101B35]/80 to-[#0b1426]/90 p-4 flex flex-col items-center justify-center min-h-[200px] overflow-hidden">
                  <WeaponIcon
                    src={catalogWeapon.iconUrl}
                    alt={catalogWeapon.name}
                    className="w-40 h-40 rounded-xl bg-transparent p-0"
                    iconClassName="w-16 h-16"
                  />
                  <div className="flex items-center gap-1 mt-2">
                    {Array.from({ length: Math.min(5, Math.max(1, catalogWeapon.rarity)) }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3.5 h-3.5 fill-current ${
                          catalogWeapon.rarity >= 5
                            ? "text-amber-400"
                            : catalogWeapon.rarity === 4
                              ? "text-purple-400"
                              : "text-sky-400"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <React.Suspense
                    fallback={
                      <div className="h-[240px] rounded-xl border border-[#D7B66D]/35 bg-[#0b1426]/90 flex items-center justify-center text-xs text-muted-foreground">
                        Loading Three.js 3D Viewer…
                      </div>
                    }
                  >
                    <Weapon3DViewer
                      weaponId={catalogWeapon.id}
                      weaponName={catalogWeapon.name}
                      weaponType={String(catalogWeapon.weaponType)}
                      rarity={catalogWeapon.rarity}
                      manifestEntry={weapon3DEntry}
                      fallbackArtworkUrl={catalogWeapon.iconUrl}
                      expanded={false}
                      onToggleExpand={() => setExpanded3D(true)}
                      onSwitchTo2D={() => {
                        setVisualMode("2d");
                        setExpanded3D(false);
                      }}
                    />
                  </React.Suspense>
                </div>
              )}
            </div>

            {ownedInstance ? (
              <>
                {/* Level & Ascension */}
                <div className="p-3 rounded-lg bg-card border border-border/70 space-y-2 text-xs">
                  <div className="flex items-baseline justify-between">
                    <span className="text-muted-foreground">Level &amp; Ascension</span>
                    <span className="font-bold text-base">
                      {displayedLevel}
                      <span className="text-muted-foreground text-xs font-normal">
                        {" "}
                        /90 · A{displayedAsc}
                      </span>
                    </span>
                  </div>
                  {isEditing ? (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center gap-2">
                        <label htmlFor="weapon-level-input" className="text-[11px] text-muted-foreground w-14 shrink-0">Level</label>
                        <AmountStepper
                          id="weapon-level-input"
                          ariaLabel="Weapon level"
                          value={draft.level}
                          min={1}
                          max={90}
                          step={1}
                          fullWidth
                          heightClass="h-8"
                          onChange={(lv) => {
                            const clampedLv = clamp(lv, 1, 90);
                            const validAscs = getValidAscensionsForLevel(clampedLv);
                            setDraft((d) => ({
                              ...d,
                              level: clampedLv,
                              ascension: validAscs.includes(d.ascension) ? d.ascension : validAscs[0],
                            }));
                          }}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">Valid Ascension Phase</span>
                        <div className="grid grid-cols-7 gap-1">
                          {[0, 1, 2, 3, 4, 5, 6].map((asc) => {
                            const valid = getValidAscensionsForLevel(draft.level).includes(asc);
                            return (
                              <button
                                key={asc}
                                type="button"
                                disabled={!valid}
                                onClick={() => setDraft((d) => ({ ...d, ascension: asc }))}
                                className={`h-7 rounded text-[11px] font-mono font-semibold border transition-colors ${
                                  draft.ascension === asc
                                    ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A]"
                                    : valid
                                      ? "bg-muted/40 text-foreground border-border hover:border-[#D7B66D]/60"
                                      : "bg-muted/10 text-muted-foreground/30 border-border/30 cursor-not-allowed"
                                }`}
                              >
                                A{asc}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="h-1.5 rounded-full bg-muted/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gold-500"
                        style={{ width: `${Math.min(100, (ownedInstance.level / 90) * 100)}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Refinement Rank */}
                <div className="p-3 rounded-lg bg-card border border-border/70 space-y-2 text-xs">
                  <div className="flex items-baseline justify-between">
                    <span className="text-muted-foreground">Refinement Rank</span>
                    <span className="font-bold text-base">R{displayedRefinement}</span>
                  </div>
                  {isEditing ? (
                    <div className="grid grid-cols-5 gap-1 pt-1">
                      {[1, 2, 3, 4, 5].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, refinement: r }))}
                          className={`h-7 rounded text-[11px] font-mono font-semibold border transition-colors ${
                            draft.refinement === r
                              ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A]"
                              : "bg-muted/40 text-foreground border-border hover:border-[#D7B66D]/60"
                          }`}
                        >
                          R{r}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((r) => (
                        <span
                          key={r}
                          className={`h-1.5 flex-1 rounded-full ${
                            r <= ownedInstance.refinement ? "bg-gold-500" : "bg-muted/60"
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Equipment Information */}
                <div className="p-3 rounded-lg bg-card border border-border/70 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">Equipped Character</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setShowCharacterPicker((v) => !v)}
                      className="h-7 px-2 text-[11px] gap-1 border-[#D7B66D]/40 text-[#F2D38A]"
                    >
                      <Sword className="w-3 h-3" />
                      {equippedChar ? "Change" : "Equip"}
                    </Button>
                  </div>

                  {equippedChar ? (
                    <div className="p-2.5 rounded-lg bg-muted/30 border border-[#D7B66D]/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {equippedChar.element !== "None" ? (
                            <ElementIcon element={equippedChar.element} size="xs" showBg />
                          ) : (
                            <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {equippedChar.name}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {equippedChar.weaponType} User
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={saving}
                          onClick={handleUnequip}
                          className="h-7 px-2 text-[11px] text-red-400 hover:text-red-300 shrink-0"
                        >
                          Unequip
                        </Button>
                      </div>
                      <Link
                        to={`/characters?characterId=${encodeURIComponent(equippedChar.characterId)}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 text-[11px] text-[#F2D38A] hover:underline"
                      >
                        View {equippedChar.name} Details
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">
                      Not equipped to any character.
                    </p>
                  )}

                  {showCharacterPicker && (
                    <div className="pt-2 border-t border-border/60 space-y-2">
                      <Input
                        value={charSearch}
                        onChange={(e) => setCharSearch(e.target.value)}
                        placeholder={`Filter ${catalogWeapon.weaponType} characters...`}
                        className="h-7 text-xs"
                      />
                      {equippedChar && (
                        <p className="text-[10px] text-amber-400">
                          Currently equipped by {equippedChar.name}. Selecting another character will move this weapon instance to them.
                        </p>
                      )}
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {compatibleCharacters.length === 0 ? (
                          <p className="text-[11px] text-muted-foreground py-2">
                            No compatible {catalogWeapon.weaponType} characters found.
                          </p>
                        ) : (
                          compatibleCharacters.map((char) => {
                            const isCurrent = ownedInstance.equippedTo === char.characterId;
                            const otherWeapon = equippedWeaponByCharId.get(char.characterId);
                            const hasDifferentWeapon =
                              otherWeapon && otherWeapon.id !== ownedInstance.id;

                            return (
                              <div
                                key={char.characterId}
                                className="p-2 rounded-md border border-border/60 bg-background/50 flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {char.element !== "None" && (
                                    <ElementIcon element={char.element} size="xs" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="font-medium text-foreground truncate text-[11px]">
                                      {char.name}
                                    </p>
                                    {hasDifferentWeapon && (
                                      <p className="text-[10px] text-muted-foreground truncate">
                                        Using: {otherWeapon.name} (Lv.{otherWeapon.level})
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {isCurrent ? (
                                  <Badge variant="gold" className="text-[10px] shrink-0">
                                    Equipped
                                  </Badge>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={saving}
                                    onClick={() => handleEquipToCharacter(char.characterId)}
                                    className="h-6 px-2 text-[10px] shrink-0"
                                  >
                                    {equippedChar
                                      ? "Move Here"
                                      : hasDifferentWeapon
                                        ? "Replace"
                                        : "Equip"}
                                  </Button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Remove Weapon Instance */}
                <div className="pt-1">
                  {confirmDelete ? (
                    <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 space-y-2 text-xs">
                      <p className="text-red-300 font-medium">
                        Remove this weapon instance from your inventory?
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={handleDelete}
                          className="h-7 text-xs flex-1 border-red-500/50 bg-red-500/20 text-red-200 hover:bg-red-500/30"
                        >
                          Confirm Remove
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={saving}
                          onClick={() => setConfirmDelete(false)}
                          className="h-7 text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDelete(true)}
                      className="w-full h-8 text-xs text-muted-foreground hover:text-red-400 gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Instance
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="p-4 rounded-lg bg-card border border-border/70 space-y-3 text-xs">
                <p className="text-muted-foreground">
                  This weapon is not in your Dexie inventory yet. Add it to track its level, ascension, refinement, and equip it to characters.
                </p>
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={handleAddToCollection}
                  className="w-full gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  {saving ? "Adding..." : "Add to Collection (Lv.1 · R1)"}
                </Button>
              </div>
            )}
          </aside>

          {/* Right Main Content: Weapon Info, Progression Stats, Passive & Refinement, Notes */}
          <section className="lg:overflow-y-auto p-5 sm:p-6 space-y-5 min-w-0">
            {/* Weapon Stats & Progression */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-lg bg-card border border-border/70">
                <p className="text-xs sm:text-sm uppercase tracking-wider text-muted-foreground">
                  Base ATK {ownedInstance ? `(Lv.${displayedLevel})` : "(Max)"}
                </p>
                <p className="text-2xl sm:text-3xl font-bold font-mono text-foreground mt-1">
                  {currentStats.baseAtk ?? "—"}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-card border border-border/70">
                <p className="text-xs sm:text-sm uppercase tracking-wider text-muted-foreground truncate">
                  {catalogWeapon.secondaryStatType || "Secondary Stat"}
                </p>
                <p className="text-2xl sm:text-3xl font-bold font-mono text-gold-600 dark:text-gold-400 mt-1">
                  {currentStats.secondaryStatValue ?? "—"}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-card border border-border/70">
                <p className="text-xs sm:text-sm uppercase tracking-wider text-muted-foreground">
                  Weapon Type
                </p>
                <p className="text-xl sm:text-2xl font-semibold text-foreground mt-1">
                  {catalogWeapon.weaponType}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-card border border-border/70">
                <p className="text-xs sm:text-sm uppercase tracking-wider text-muted-foreground">
                  {ownedInstance ? "Instance Status" : "Rarity"}
                </p>
                <p className="text-lg sm:text-xl font-semibold text-foreground mt-1">
                  {ownedInstance
                    ? `Lv.${displayedLevel} · A${displayedAsc} · R${displayedRefinement}`
                    : `${catalogWeapon.rarity}-Star`}
                </p>
              </div>
            </div>

            {/* Description & Acquisition */}
            {(catalogWeapon.description || catalogWeapon.source || catalogWeapon.gameVersion) && (
              <div className="p-5 rounded-lg bg-card border border-border/70 space-y-2.5 text-base">
                <h4 className="font-bold text-lg text-foreground">Weapon Information</h4>
                {catalogWeapon.description && (
                  <p className="text-muted-foreground leading-relaxed text-base sm:text-[17px]">
                    {catalogWeapon.description}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground pt-1 text-sm sm:text-base">
                  {catalogWeapon.source && (
                    <span>
                      <span className="font-semibold text-foreground">Source:</span>{" "}
                      {catalogWeapon.source}
                    </span>
                  )}
                  {catalogWeapon.gameVersion && (
                    <span>
                      <span className="font-semibold text-foreground">Version:</span>{" "}
                      {catalogWeapon.gameVersion}
                    </span>
                  )}
                  {ownedInstance && (
                    <span className="font-mono text-xs sm:text-sm text-muted-foreground/80">
                      ID: {ownedInstance.id}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Passive Ability & Refinement Effects */}
            <div className="p-5 rounded-lg bg-gradient-to-r from-gold-500/10 to-transparent border border-gold-500/30 space-y-3.5 text-base">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-lg text-foreground flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-gold-500" />
                  {catalogWeapon.passiveName || "Weapon Passive Ability"}
                </h4>
                {ownedInstance && (
                  <Badge variant="gold" className="text-sm">
                    Active: R{displayedRefinement}
                  </Badge>
                )}
              </div>

              {catalogWeapon.passiveDescription ? (
                <p className="text-base sm:text-[17px] text-muted-foreground leading-relaxed">
                  {catalogWeapon.passiveDescription}
                </p>
              ) : (
                <p className="text-base text-muted-foreground italic">
                  Passive ability details are not available for this catalog entry.
                </p>
              )}

              {refinementEntries.length > 0 && (
                <div className="space-y-2.5 pt-2.5 border-t border-border/50">
                  <p className="text-sm uppercase tracking-wider font-semibold text-muted-foreground">
                    Refinement Scaling
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {refinementEntries.map(([rankStr, desc]) => {
                      const rank = Number(rankStr);
                      const isActive = ownedInstance && rank === displayedRefinement;
                      return (
                        <div
                          key={rankStr}
                          className={`p-3.5 rounded-lg border text-base flex items-start gap-3 leading-relaxed ${
                            isActive
                              ? "bg-gold-500/15 border-gold-500/50 text-foreground"
                              : "bg-card/60 border-border/50 text-muted-foreground"
                          }`}
                        >
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              isActive ? "text-gold-600 dark:text-gold-400" : ""
                            }`}
                          >
                            R{rank}
                          </span>
                          <span>{desc}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Weapon Ascension Materials (connected to shared Dexie Inventory) */}
            {(() => {
              const targetAsc = catalogWeapon.rarity <= 2 ? 4 : 6;
              const startAsc = ownedInstance ? displayedAsc : 0;
              const reqs = calculateWeaponMaterialRequirements({
                weaponId: catalogWeapon.id,
                currentAscension: startAsc,
                targetAscension: targetAsc,
                ownedByResourceId,
              });
              if (reqs.length === 0) return null;
              return (
                <div className="p-5 rounded-lg bg-card border border-border/70 space-y-3.5 text-base">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="font-bold text-lg text-foreground">
                      Ascension Materials (A{startAsc} → A{targetAsc})
                    </h4>
                    <Link to="/resources" className="text-sm font-medium text-gold-400 hover:underline">
                      Edit Inventory
                    </Link>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {reqs.map((m) => (
                      <div
                        key={m.resourceId}
                        className={`flex items-center gap-3 p-3 rounded-lg border ${
                          m.missing === 0
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-border/60 bg-background/40"
                        }`}
                      >
                        <ResourceIcon
                          resourceId={m.resourceId}
                          name={m.name}
                          iconUrl={m.iconUrl}
                          className="w-9 h-9"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-medium text-foreground truncate" title={m.name}>
                            {m.name}
                          </p>
                          <p className="text-sm font-mono text-muted-foreground">
                            {m.owned.toLocaleString()} / {m.required.toLocaleString()}
                          </p>
                        </div>
                        {m.missing === 0 ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                        ) : (
                          <span className="text-sm font-mono text-amber-300 shrink-0">
                            -{m.missing.toLocaleString()}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Player Notes (for owned weapons) */}
            {ownedInstance && (
              <div className="p-4 rounded-lg bg-card border border-border/70 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-foreground">Player Notes</h4>
                  {!isEditing && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsEditing(true)}
                      className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Edit Notes
                    </Button>
                  )}
                </div>
                {isEditing ? (
                  <textarea
                    value={draft.notes}
                    onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                    placeholder="Add build notes, target character, or refinement plans..."
                    rows={3}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                ) : (
                  <p className="text-muted-foreground whitespace-pre-wrap">
                    {ownedInstance.notes?.trim() ? ownedInstance.notes : "No notes added yet."}
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
        )}
      </div>
    </div>,
    document.body
  );
}
