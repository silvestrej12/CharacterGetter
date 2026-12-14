"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { CharacterCard } from "@/components/ui/character-card";
import { ModalCharacterPortrait } from "@/components/characters/modal-character-portrait";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import {
  CHARACTER_CATALOG_QUERY_KEY,
  characterCatalogRepo,
  mergeUpcomingRadarCharacters,
  type CatalogFetchResult,
} from "@/lib/repositories/CharacterCatalogRepository";
import {
  RADAR_STALE_TIME_MS,
  useHybridBannerRadar,
} from "@/lib/repositories/BannerRadarRepository";
import { playerCharacterRepo } from "@/lib/repositories/PlayerCharacterRepository";
import { weaponCatalogRepo, SharedWeaponSummary } from "@/lib/repositories/WeaponCatalogRepository";
import { playerWeaponRepo } from "@/lib/repositories/PlayerWeaponRepository";
import { usePlayerCharacters, usePlayerResources, usePlayerWeapons } from "@/lib/hooks/use-local-player";
import { ResourceIcon } from "@/components/ui/resource-icon";
import {
  calculateCharacterMaterialRequirements,
  getResourceById,
} from "@/lib/data/resources";
import { useCharacterMaterialMap } from "@/lib/repositories/LiveCharacterMaterialsRepository";
import { getCharacterPortrait } from "@/lib/data/character-portraits";
import type { GameCharacterType } from "@/lib/data/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmountStepper } from "@/components/ui/amount-stepper";
import { Badge } from "@/components/ui/badge";
import { ElementIcon } from "@/components/ui/element-icon";
import { getDemoData } from "@/lib/data/demo-provider";
import { getPlaystylesForCharacter } from "@/lib/data/playstyles";
import { analyzePlayerBuildAgainstPlaystyle } from "@/lib/playstyles/analyzer";
import {
  clamp,
  computeWeaponStatsAtLevel,
  getAscension,
  getValidAscensionsForLevel,
} from "@/lib/utils/progression";
import {
  Plus, Search, Sparkles, Swords, X, Pencil, Save, CheckCircle2, AlertTriangle, Sword, Shield, Minus, Check, SlidersHorizontal, ChevronDown, ChevronUp, Radar, RefreshCw, ArrowRight, Package,
} from "lucide-react";

const ELEMENTS = ["All", "Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"];
const RARITIES = ["All", "5-Star", "4-Star"];
const WEAPON_TYPES = ["All", "Sword", "Claymore", "Polearm", "Bow", "Catalyst"];


type DemoCharacter = ReturnType<typeof getDemoData>["characters"][number];
type OwnedCharacter = DemoCharacter & { weaponName?: string; ascension?: number };
type AnalysisReport = ReturnType<typeof analyzePlayerBuildAgainstPlaystyle>;

function toBuildInput(char: OwnedCharacter, equippedWeaponName?: string) {
  return {
    characterId: char.characterId,
    level: char.level,
    constellation: char.constellation,
    talentNormal: char.talentNormal,
    talentSkill: char.talentSkill,
    talentBurst: char.talentBurst,
    equippedWeaponName: equippedWeaponName || char.weaponName || undefined,
    equippedArtifactSet1: char.characterId === "furina" ? "Golden Troupe" : undefined,
  };
}

function scoreBarColor(score: number) {
  if (score >= 75) return "bg-emerald-500";
  if (score >= 50) return "bg-gold-500";
  return "bg-amber-500";
}

function normalizeStatKey(raw: string): string | null {
  const s = raw.toLowerCase();
  if (s.includes("crit rate")) return "CRIT Rate";
  if (s.includes("crit dmg") || s.includes("crit damage")) return "CRIT DMG";
  if (s.includes("energy recharge") || s === "er" || s.startsWith("er%")) return "Energy Recharge";
  if (s.includes("elemental mastery") || s === "em") return "Elemental Mastery";
  if (s.includes("hp")) return "HP";
  if (s.includes("def")) return "DEF";
  if (s.includes("atk") || s.includes("attack")) return "ATK";
  if (s.includes("physical")) return "Physical DMG Bonus";
  return null;
}

const SIGNATURE_WEAPONS_BY_CHAR: Record<string, string[]> = {
  zhongli: ["Vortex Vanquisher", "Staff of Homa"],
  "raiden-shogun": ["Engulfing Lightning"],
  furina: ["Splendor of Tranquil Waters"],
  nahida: ["A Thousand Floating Dreams"],
  "kaedehara-kazuha": ["Freedom-Sworn"],
  neuvillette: ["Tome of the Eternal Flow"],
  "kamisato-ayaka": ["Mistsplitter Reforged"],
  "hu-tao": ["Staff of Homa"],
  arlecchino: ["Crimson Moon's Semblance"],
  mavuika: ["A Thousand Blazing Suns"],
  xiao: ["Primordial Jade Winged-Spear"],
  ganyu: ["Amos' Bow"],
  yelan: ["Aqua Simulacra"],
  alhaitham: ["Light of Foliar Incision"],
  navia: ["Verdict"],
  clorinde: ["Absolution"],
  chiori: ["Uraku Misugiri"],
  wanderer: ["Tulaytullah's Remembrance"],
  cyno: ["Staff of the Scarlet Sands"],
  nilou: ["Key of Khaj-Nisut"],
  "yae-miko": ["Kagura's Verity"],
  "kamisato-ayato": ["Haran Geppaku Futsu"],
  shenhe: ["Calamity Queller"],
  "arataki-itto": ["Redhorn Stonethresher"],
  yoimiya: ["Thundering Pulse"],
  eula: ["Song of Broken Pines"],
  tartaglia: ["Polar Star"],
  venti: ["Elegy for the End"],
  klee: ["Dodoco Tales", "Lost Prayer to the Sacred Winds"],
  albedo: ["Cinnabar Spindle", "Uraku Misugiri"],
  "sangonomiya-kokomi": ["Everlasting Moonglow"],
  lyney: ["The First Great Magic"],
  wriothesley: ["Cashflow Supervision"],
  xianyun: ["Crane's Echoing Call"],
  kinich: ["Fang of the Mountain King"],
  mualani: ["Surf's Up"],
  xilonen: ["Peak Patrol Song"],
  chasca: ["Astral Vulture's Crimson Plumage"],
  citlali: ["Starcaller's Watch"],
};

const TAB_BASE = "text-xs px-3.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5";
const TAB_ACTIVE = "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold";
const TAB_IDLE = "text-muted-foreground hover:text-foreground";

function isAnnouncementPosterUrl(url?: string): boolean {
  if (!url) return false;
  return /upload-os-bbs\.hoyolab\.com|hoyolab\.com\/upload|fastcdn\.hoyoverse\.com|\.(jpe?g)(\?|$)/i.test(
    url
  );
}

function getCharacterAvatarPortraitUrls(char: {
  id: string;
  name: string;
  portraitUrl?: string;
}): (string | undefined)[] {
  const safePortraitUrl =
    char.portraitUrl && !isAnnouncementPosterUrl(char.portraitUrl)
      ? char.portraitUrl
      : undefined;
  const cleanName = char.name.replace(/\([^)]*\)/g, "").trim();
  const fallbackNameKey = cleanName.replace(/[^A-Za-z0-9]/g, "");
  const iconFile =
    safePortraitUrl?.match(/(UI_AvatarIcon_[^/?#]+\.png)/i)?.[1] ??
    safePortraitUrl?.split("/").pop() ??
    (fallbackNameKey ? `UI_AvatarIcon_${fallbackNameKey}.png` : undefined);
  const muakasanUrl = iconFile
    ? `https://raw.githubusercontent.com/muakasan/genshin-portraits/master/assets/${iconFile}`
    : undefined;
  const yattaUrl = iconFile ? `https://gi.yatta.moe/assets/UI/${iconFile}` : undefined;
  const enkaUrl = iconFile ? `https://enka.network/ui/${iconFile}` : undefined;
  const kgirtxdUrl = iconFile
    ? `https://raw.githubusercontent.com/kgirtxd/Genshin-Assets/master/CharacterPortrait/${iconFile}`
    : undefined;
  const localPortrait = getCharacterPortrait(char.id, char.name)?.src;

  return [muakasanUrl, yattaUrl, enkaUrl, kgirtxdUrl, safePortraitUrl, localPortrait];
}

function Portrait({ urls, name, element }: { urls: (string | undefined)[]; name: string; element: string }) {
  const list = urls.filter(Boolean) as string[];
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    setIndex(0);
  }, [name]);

  if (index < list.length) {
    return (
      <img
        key={list[index]}
        src={list[index]}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setIndex((i) => i + 1)}
        className="absolute inset-0 h-full w-full object-cover object-top"
      />
    );
  }
  return (
    <div className="absolute inset-0 flex items-center justify-center text-2xl font-bold text-muted-foreground">
      {element !== "None" ? <ElementIcon element={element as any} size="md" /> : name.charAt(0)}
    </div>
  );
}


export default function CharactersPage() {
  const { characters: dexieCharacters } = usePlayerCharacters();
  const { weapons: ownedWeapons } = usePlayerWeapons();
  const { resources: localResources, upsertResource } = usePlayerResources();

  const ownedByResourceId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of localResources) map.set(r.itemId, r.quantity);
    return map;
  }, [localResources]);
  const [weaponCatalog, setWeaponCatalog] = React.useState<SharedWeaponSummary[]>([]);
  const [showWeaponPicker, setShowWeaponPicker] = React.useState(false);
  const [weaponPickerSearch, setWeaponPickerSearch] = React.useState("");
  const [portraitError, setPortraitError] = React.useState(false);

  React.useEffect(() => {
    weaponCatalogRepo
      .getWeapons()
      .then((res) => setWeaponCatalog(res.weapons))
      .catch(console.error);
  }, []);

  const [characters, setCharacters] = React.useState<OwnedCharacter[]>(() => {
    const list = getDemoData().characters as OwnedCharacter[];
    const withWeapons: OwnedCharacter[] = [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].characterId === "furina") {
        withWeapons.push({ ...list[i], weaponName: "Fleuve Cendre Ferryman" });
      } else {
        withWeapons.push(list[i]);
      }
    }
    return withWeapons;
  });

  const [selectedElement, setSelectedElement] = React.useState("All");
  const [selectedRarity, setSelectedRarity] = React.useState("All");
  const [selectedWeaponType, setSelectedWeaponType] = React.useState("All");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [rosterTab, setRosterTab] = React.useState<"roster" | "upcoming">("roster");
  const [showTierFilter, setShowTierFilter] = React.useState(false);
  const [showWeaponFilter, setShowWeaponFilter] = React.useState(false);
  const [showElementFilter, setShowElementFilter] = React.useState(false);

  // Add panel + edit state
  const [showAddPanel, setShowAddPanel] = React.useState(false);
  const [addSearch, setAddSearch] = React.useState("");
  const [pendingAddChars, setPendingAddChars] = React.useState<GameCharacterType[]>([]);
  const [addingChar, setAddingChar] = React.useState(false);
  const addingCharRef = React.useRef(false);
  const [isEditing, setIsEditing] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [draft, setDraft] = React.useState({
    weaponName: "",
    level: 1,
    ascension: 0,
    constellation: 0,
    friendshipLevel: 1,
    talentNormal: 1,
    talentSkill: 1,
    talentBurst: 1,
  });

  // Modal State
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeModalChar, setActiveModalChar] = React.useState<OwnedCharacter | null>(null);
  const [modalTab, setModalTab] = React.useState<"overview" | "materials" | "playstyles">("overview");
  const [selectedPlaystyleId, setSelectedPlaystyleId] = React.useState<string | null>(null);
  const [selectedRecSubstat, setSelectedRecSubstat] = React.useState<string>("All");
  const [materialTargetAsc, setMaterialTargetAsc] = React.useState<number>(6);
  const [materialTargetTalents, setMaterialTargetTalents] = React.useState<[number, number, number]>([9, 9, 9]);

  React.useEffect(() => {
    setPortraitError(false);
    setShowWeaponPicker(false);
    setSelectedRecSubstat("All");
    setSaveMessage(null);
    setSaveError(null);
    if (activeModalChar) {
      const curAsc = activeModalChar.ascension ?? getAscension(activeModalChar.level);
      setMaterialTargetAsc(Math.max(curAsc, 6));
      setMaterialTargetTalents([
        Math.max(activeModalChar.talentNormal ?? 1, 9),
        Math.max(activeModalChar.talentSkill ?? 1, 9),
        Math.max(activeModalChar.talentBurst ?? 1, 9),
      ]);
    }
  }, [activeModalChar?.characterId]);

  const { matMap: activeModalMatMap, isLoading: activeModalMatLoading } = useCharacterMaterialMap(
    activeModalChar?.characterId,
    activeModalChar?.name
  );

  const activeModalMaterialReqs = React.useMemo(() => {
    if (!activeModalChar || !activeModalMatMap) return [];
    const curAsc = activeModalChar.ascension ?? getAscension(activeModalChar.level);
    const curTalents: [number, number, number] = [
      activeModalChar.talentNormal ?? 1,
      activeModalChar.talentSkill ?? 1,
      activeModalChar.talentBurst ?? 1,
    ];
    return calculateCharacterMaterialRequirements({
      characterId: activeModalChar.characterId,
      currentAscension: curAsc,
      targetAscension: Math.max(curAsc, materialTargetAsc),
      currentTalents: curTalents,
      targetTalents: [
        Math.max(curTalents[0], materialTargetTalents[0]),
        Math.max(curTalents[1], materialTargetTalents[1]),
        Math.max(curTalents[2], materialTargetTalents[2]),
      ],
      ownedByResourceId,
      matMapOverride: activeModalMatMap,
    });
  }, [activeModalChar, activeModalMatMap, materialTargetAsc, materialTargetTalents, ownedByResourceId]);

  const handleUpdateModalMaterialQty = React.useCallback(
    (resourceId: string, nextVal: number) => {
      if (!Number.isFinite(nextVal)) return;
      const qty = Math.max(0, Math.floor(nextVal));
      const def = getResourceById(resourceId);
      const existing = localResources.find((r) => r.itemId === resourceId);
      upsertResource({
        itemId: resourceId,
        name: def?.name ?? existing?.name ?? resourceId,
        category: def?.category ?? existing?.category ?? "Material",
        quantity: qty,
        targetQuantity: existing?.targetQuantity ?? 0,
      }).catch(console.error);
    },
    [localResources, upsertResource]
  );

  const characterPlaystyles = React.useMemo(
    () => (activeModalChar ? getPlaystylesForCharacter(activeModalChar.characterId) : []),
    [activeModalChar]
  );
  const activePlaystyle =
    characterPlaystyles.find((p) => p.id === selectedPlaystyleId) ?? characterPlaystyles[0];

  const ownedIds = React.useMemo(() => characters.map((c) => c.characterId), [characters]);

  const analysisReports = React.useMemo<Record<string, AnalysisReport>>(() => {
    if (!activeModalChar) return {};
    const build = toBuildInput(activeModalChar);
    return Object.fromEntries(
      characterPlaystyles.map((p) => [p.id, analyzePlayerBuildAgainstPlaystyle(build, p, ownedIds)])
    );
  }, [activeModalChar, characterPlaystyles, ownedIds]);

  const analysisReport = activePlaystyle ? analysisReports[activePlaystyle.id] ?? null : null;

  // Close on Escape + lock background scroll while the modal is open
  React.useEffect(() => {
    if (!activeModalChar) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveModalChar(null);
        setIsEditing(false);
      }
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [activeModalChar]);



  // Keep sidebar visible while modals are open (modals are scoped to lg:left-64)

  // Catalog characters that are not owned yet
  const availableToAdd: GameCharacterType[] = [];
  for (let i = 0; i < CANONICAL_CHARACTERS.length; i++) {
    const entry = CANONICAL_CHARACTERS[i];
    const alreadyOwned = ownedIds.includes(entry.id);
    const matches = entry.name.toLowerCase().includes(addSearch.toLowerCase());
    if (!alreadyOwned && matches) availableToAdd.push(entry);
  }

  function closeModal() {
    setActiveModalChar(null);
    setIsEditing(false);
  }

  function startEditing(char: OwnedCharacter) {
    setSaveError(null);
    setSaveMessage(null);
    setDraft({
      weaponName: char.weaponName ?? "",
      level: char.level,
      ascension: char.ascension ?? getAscension(char.level),
      constellation: char.constellation,
      friendshipLevel: char.friendshipLevel ?? 1,
      talentNormal: char.talentNormal,
      talentSkill: char.talentSkill,
      talentBurst: char.talentBurst,
    });
    setIsEditing(true);
  }

  const hasUnsavedChanges = React.useMemo(() => {
    if (!isEditing || !activeModalChar) return false;
    return (
      draft.level !== activeModalChar.level ||
      draft.ascension !== (activeModalChar.ascension ?? getAscension(activeModalChar.level)) ||
      draft.constellation !== activeModalChar.constellation ||
      draft.friendshipLevel !== (activeModalChar.friendshipLevel ?? 1) ||
      draft.talentNormal !== activeModalChar.talentNormal ||
      draft.talentSkill !== activeModalChar.talentSkill ||
      draft.talentBurst !== activeModalChar.talentBurst
    );
  }, [isEditing, activeModalChar, draft]);

  async function saveEdits() {
    if (!activeModalChar) return;
    const newLevel = clamp(draft.level, 1, 90);
    const validAscs = getValidAscensionsForLevel(newLevel);
    const newAscension = validAscs.includes(draft.ascension) ? draft.ascension : validAscs[0];
    const newConstellation = clamp(draft.constellation, 0, 6);
    const newFriendship = clamp(draft.friendshipLevel, 1, 10);
    const newNormal = clamp(draft.talentNormal, 1, 10);
    const newSkill = clamp(draft.talentSkill, 1, 10);
    const newBurst = clamp(draft.talentBurst, 1, 10);

    setSaving(true);
    setSaveError(null);
    try {
      await playerCharacterRepo.updateProgression(activeModalChar.characterId, {
        level: newLevel,
        ascension: newAscension,
        constellation: newConstellation,
        friendshipLevel: newFriendship,
        talentNormal: newNormal,
        talentSkill: newSkill,
        talentBurst: newBurst,
      });

      const updated: OwnedCharacter = {
        ...activeModalChar,
        weaponName: draft.weaponName.trim(),
        level: newLevel,
        ascension: newAscension,
        constellation: newConstellation,
        friendshipLevel: newFriendship,
        talentNormal: newNormal,
        talentSkill: newSkill,
        talentBurst: newBurst,
      };
      setCharacters((prev) =>
        prev.map((c) => (c.characterId === updated.characterId ? updated : c))
      );
      setActiveModalChar(updated);
      setIsEditing(false);
      setSaveMessage("Progression saved to local Dexie storage.");
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save character progression.");
    } finally {
      setSaving(false);
    }
  }

  const { data: catalogResult } = useQuery<CatalogFetchResult>({
    queryKey: CHARACTER_CATALOG_QUERY_KEY,
    queryFn: () => characterCatalogRepo.getCharacters(),
    staleTime: RADAR_STALE_TIME_MS,
  });
  const sharedCatalog = catalogResult?.characters ?? GENSHIN_DB_CHARACTERS;
  const catalogSource = catalogResult?.source ?? "builtin";

  const {
    upcomingCharacters,
    isRefreshing: radarRefreshing,
    lastRefreshedAt,
    refresh: refreshRadarAndCatalog,
  } = useHybridBannerRadar();

  const mergedSharedCatalog = React.useMemo(
    () => mergeUpcomingRadarCharacters(sharedCatalog, upcomingCharacters),
    [sharedCatalog, upcomingCharacters]
  );

  // Merge Dexie persisted character progression into the characters state
  React.useEffect(() => {
    if (dexieCharacters.length === 0) return;
    setCharacters((prev) => {
      const byId = new Map(prev.map((c) => [c.characterId, c]));
      for (const dc of dexieCharacters) {
        const existing = byId.get(dc.characterId);
        const def =
          mergedSharedCatalog.find((s) => s.id === dc.characterId) ??
          CANONICAL_CHARACTERS.find((s) => s.id === dc.characterId);
        if (existing) {
          byId.set(dc.characterId, {
            ...existing,
            level: dc.level,
            ascension: dc.ascension,
            constellation: dc.constellation,
            friendshipLevel: dc.friendshipLevel,
            talentNormal: dc.talentNormal,
            talentSkill: dc.talentSkill,
            talentBurst: dc.talentBurst,
          });
        } else if (def) {
          byId.set(dc.characterId, {
            characterId: dc.characterId,
            name: def.name,
            title: def.title,
            element: def.element,
            weaponType: def.weaponType,
            rarity: def.rarity,
            level: dc.level,
            ascension: dc.ascension,
            constellation: dc.constellation,
            friendshipLevel: dc.friendshipLevel,
            talentNormal: dc.talentNormal,
            talentSkill: dc.talentSkill,
            talentBurst: dc.talentBurst,
            weaponName: "",
            isTarget: false,
            acquiredAt: dc.updatedAt,
          } as unknown as OwnedCharacter);
        }
      }
      return Array.from(byId.values());
    });
  }, [dexieCharacters, mergedSharedCatalog]);

  const weaponCatalogMap = React.useMemo(
    () => new Map(weaponCatalog.map((w) => [w.id, w])),
    [weaponCatalog]
  );

  const activeEquippedWeapon = React.useMemo(() => {
    if (!activeModalChar) return null;
    const inst = ownedWeapons.find((w) => w.equippedTo === activeModalChar.characterId);
    if (!inst) return null;
    return {
      instance: inst,
      catalog: weaponCatalogMap.get(inst.weaponId),
    };
  }, [activeModalChar, ownedWeapons, weaponCatalogMap]);

  const compatibleOwnedWeapons = React.useMemo(() => {
    if (!activeModalChar) return [];
    const q = weaponPickerSearch.trim().toLowerCase();
    return ownedWeapons
      .map((inst) => ({ inst, cat: weaponCatalogMap.get(inst.weaponId) }))
      .filter(({ inst, cat }) => {
        const typeMatches = !cat || String(cat.weaponType).toLowerCase() === activeModalChar.weaponType.toLowerCase();
        const nameMatches = !q || (cat?.name ?? inst.name).toLowerCase().includes(q);
        return typeMatches && nameMatches;
      });
  }, [activeModalChar, ownedWeapons, weaponCatalogMap, weaponPickerSearch]);

  const compatibleCatalogOnlyWeapons = React.useMemo(() => {
    if (!activeModalChar) return [];
    const ownedWeaponIds = new Set(ownedWeapons.map((w) => w.weaponId));
    const q = weaponPickerSearch.trim().toLowerCase();
    return weaponCatalog
      .filter((w) => {
        if (ownedWeaponIds.has(w.id)) return false;
        if (String(w.weaponType).toLowerCase() !== activeModalChar.weaponType.toLowerCase()) return false;
        if (q && !w.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 12);
  }, [activeModalChar, ownedWeapons, weaponCatalog, weaponPickerSearch]);

  const charNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const c of CANONICAL_CHARACTERS) map.set(c.id, c.name);
    for (const c of characters) map.set(c.characterId, c.name);
    return map;
  }, [characters]);

  const ownedIdSet = React.useMemo(
    () => new Set(characters.map((c) => c.characterId)),
    [characters]
  );

  const addableCharacters = React.useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return mergedSharedCatalog.filter((c) => {
      if (ownedIdSet.has(c.id)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.element.toLowerCase().includes(q) ||
        c.weaponType.toLowerCase().includes(q) ||
        (c.estimatedVersion ?? c.releaseVersion ?? "").toLowerCase().includes(q) ||
        (Boolean(c.isUpcoming) &&
          ("upcoming".includes(q) || "leak".includes(q) || (c.upcomingSource ?? "").includes(q)))
      );
    });
  }, [mergedSharedCatalog, ownedIdSet, addSearch]);

  const filteredUpcomingCharacters = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return upcomingCharacters.filter((char) => {
      const matchesElement = selectedElement === "All" || char.element === selectedElement;
      const matchesRarity =
        selectedRarity === "All" ||
        (selectedRarity === "5-Star" && char.rarity === 5) ||
        (selectedRarity === "4-Star" && char.rarity === 4);
      const matchesWeapon =
        selectedWeaponType === "All" || char.weaponType === selectedWeaponType;
      const matchesSearch =
        !q ||
        char.name.toLowerCase().includes(q) ||
        (char.title?.toLowerCase() ?? "").includes(q) ||
        (char.estimatedVersion ?? "").toLowerCase().includes(q) ||
        "upcoming".includes(q) ||
        "leak".includes(q) ||
        (char.upcomingSource ?? "").includes(q);
      return matchesElement && matchesRarity && matchesWeapon && matchesSearch;
    });
  }, [upcomingCharacters, selectedElement, selectedRarity, selectedWeaponType, searchQuery]);

  const ADD_PAGE_SIZE = 12;
  const [addPage, setAddPage] = React.useState(0);

  // back to page 1 whenever the search changes
  React.useEffect(() => {
    setAddPage(0);
  }, [addSearch]);

  const addTotalPages = Math.max(1, Math.ceil(addableCharacters.length / ADD_PAGE_SIZE));
  const safeAddPage = Math.min(addPage, addTotalPages - 1); // handles the list shrinking after an add
  const pagedAddable = addableCharacters.slice(
    safeAddPage * ADD_PAGE_SIZE,
    (safeAddPage + 1) * ADD_PAGE_SIZE
  );

  function dismissAddPanel() {
    if (addingCharRef.current) return;
    setShowAddPanel(false);
    setAddSearch("");
    setPendingAddChars([]);
  }

  // Lock background scroll & handle Escape while Add Character modal is open
  React.useEffect(() => {
    if (!showAddPanel) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissAddPanel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [showAddPanel]);

  const pendingAddIdSet = React.useMemo(
    () => new Set(pendingAddChars.map((c) => c.id)),
    [pendingAddChars]
  );

  function togglePendingAddChar(char: GameCharacterType) {
    setPendingAddChars((prev) =>
      prev.some((c) => c.id === char.id)
        ? prev.filter((c) => c.id !== char.id)
        : [...prev, char]
    );
  }

  async function addCharacters(bases: GameCharacterType[]) {
    if (bases.length === 0 || addingCharRef.current) return;
    addingCharRef.current = true;
    setAddingChar(true);
    try {
      const now = new Date().toISOString();
      const createdList: OwnedCharacter[] = [];
      for (const base of bases) {
        try {
          await playerCharacterRepo.addCharacter(base.id, { name: base.name });
        } catch {
          // ignore if already in Dexie
        }
        createdList.push({
          characterId: base.id,
          name: base.name,
          title: base.title,
          element: base.element,
          weaponType: base.weaponType,
          rarity: base.rarity,
          level: 1,
          ascension: 0,
          constellation: 0,
          friendshipLevel: 1,
          talentNormal: 1,
          talentSkill: 1,
          talentBurst: 1,
          weaponName: "",
          isTarget: false,
          acquiredAt: now,
        } as unknown as OwnedCharacter);
      }

      setCharacters((prev) => {
        const existingIds = new Set(prev.map((c) => c.characterId));
        const toAppend = createdList.filter((c) => !existingIds.has(c.characterId));
        return toAppend.length > 0 ? [...prev, ...toAppend] : prev;
      });
      setShowAddPanel(false);
      setAddSearch("");
      setPendingAddChars([]);
    } finally {
      addingCharRef.current = false;
      setAddingChar(false);
    }
  }

  const filteredCharacters = characters.filter((char) => {
    const matchesElement = selectedElement === "All" || char.element === selectedElement;
    const matchesRarity =
      selectedRarity === "All" ||
      (selectedRarity === "5-Star" && char.rarity === 5) ||
      (selectedRarity === "4-Star" && char.rarity === 4);
    const matchesWeaponType =
      selectedWeaponType === "All" || char.weaponType === selectedWeaponType;
    const matchesSearch =
      char.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (char.title?.toLowerCase() ?? "").includes(searchQuery.toLowerCase());
    return matchesElement && matchesRarity && matchesWeaponType && matchesSearch;
  });

  const talents = activeModalChar
    ? [
      { label: "Normal Attack", value: activeModalChar.talentNormal },
      { label: "Elemental Skill", value: activeModalChar.talentSkill },
      { label: "Elemental Burst", value: activeModalChar.talentBurst },
    ]
    : [];

  const equipped = activeModalChar ? toBuildInput(activeModalChar) : null;

  React.useEffect(() => {
    const requestedId = searchParams.get("characterId");
    if (!requestedId) return;
    const normalizedReq = requestedId.toLowerCase().replace(/[^a-z0-9]/g, "");
    const match = characters.find(
      (c) =>
        c.characterId === requestedId ||
        c.characterId.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedReq ||
        c.name.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedReq
    );
    if (match) {
      setActiveModalChar(match);
      setModalTab("overview");
      setSelectedPlaystyleId(null);
      setSearchParams({}, { replace: true });
      return;
    }

    // Fallback: open character preview from shared catalog / upcoming radar / genshin-db if not yet owned
    const catalogMatch =
      mergedSharedCatalog.find(
        (c) =>
          c.id === requestedId ||
          c.id.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedReq ||
          c.name.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedReq
      ) ??
      GENSHIN_DB_CHARACTERS.find(
        (c) =>
          c.id === requestedId ||
          c.id.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedReq ||
          c.name.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedReq
      );

    if (catalogMatch) {
      setActiveModalChar({
        characterId: catalogMatch.id,
        name: catalogMatch.name,
        title: catalogMatch.title ?? "",
        element: catalogMatch.element,
        weaponType: catalogMatch.weaponType,
        rarity: catalogMatch.rarity,
        level: 1,
        ascension: 0,
        constellation: 0,
        friendshipLevel: 1,
        talentNormal: 1,
        talentSkill: 1,
        talentBurst: 1,
        weaponName: "",
        isTarget: false,
        acquiredAt: "",
      } as unknown as OwnedCharacter);
      setModalTab("overview");
      setSelectedPlaystyleId(null);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, characters, mergedSharedCatalog, setSearchParams]);

  const rankedPlaystyles = [...characterPlaystyles].sort(
    (a, b) =>
      (analysisReports[b.id]?.overallSuitabilityScore ?? 0) -
      (analysisReports[a.id]?.overallSuitabilityScore ?? 0)
  );

  const recommendedSubstats = React.useMemo(() => {
    const ordered: string[] = [];
    const pushUnique = (raw: string) => {
      const key = normalizeStatKey(raw);
      if (key && !ordered.includes(key)) ordered.push(key);
    };

    const primaryStyle = rankedPlaystyles[0] ?? characterPlaystyles[0];
    if (primaryStyle) {
      for (const s of primaryStyle.statPriorities.substatPriority) pushUnique(s);
      for (const s of primaryStyle.statPriorities.sandsMain) pushUnique(s);
      for (const s of primaryStyle.statPriorities.circletMain) pushUnique(s);
    }

    if (ordered.length === 0) {
      ordered.push("CRIT Rate", "CRIT DMG", "Energy Recharge", "ATK", "Elemental Mastery");
    }
    return ordered.slice(0, 5);
  }, [rankedPlaystyles, characterPlaystyles]);

  const availableWeaponSubstats = React.useMemo(() => {
    if (!activeModalChar) return recommendedSubstats;
    const found = new Set<string>(recommendedSubstats);
    for (const w of weaponCatalog) {
      if (String(w.weaponType).toLowerCase() !== activeModalChar.weaponType.toLowerCase()) continue;
      const key = normalizeStatKey(w.secondaryStatType ?? "");
      if (key) found.add(key);
    }
    // Keep priority substats first, then any other available substats for this weapon type
    const extras = Array.from(found).filter((s) => !recommendedSubstats.includes(s)).sort();
    return [...recommendedSubstats, ...extras];
  }, [activeModalChar, weaponCatalog, recommendedSubstats]);

  const substatRecommendedWeapons = React.useMemo(() => {
    if (!activeModalChar) return [];
    const ownedIdsSet = new Set(ownedWeapons.map((w) => w.weaponId));
    const equippedWeaponId = activeEquippedWeapon?.instance.weaponId;

    const signatureSet = new Set(
      (SIGNATURE_WEAPONS_BY_CHAR[activeModalChar.characterId.toLowerCase()] ?? []).map((n) =>
        n.trim().toLowerCase()
      )
    );
    const playstyleRecSet = new Set<string>();
    for (const style of characterPlaystyles) {
      for (const rw of style.recommendedWeapons) {
        playstyleRecSet.add(rw.name.trim().toLowerCase());
      }
    }

    const candidates = weaponCatalog
      .filter(
        (w) =>
          String(w.weaponType).toLowerCase() === activeModalChar.weaponType.toLowerCase() &&
          Boolean(w.secondaryStatType)
      )
      .map((w) => {
        const normName = w.name.trim().toLowerCase();
        const statKey = normalizeStatKey(w.secondaryStatType ?? "");
        const priorityIdx = statKey ? recommendedSubstats.indexOf(statKey) : -1;
        const isSignature = signatureSet.has(normName);
        const isPlaystyleRec = playstyleRecSet.has(normName);
        return {
          weapon: w,
          matchedStat: statKey,
          priorityIdx,
          isSignature,
          isPlaystyleRec,
          isOwned: ownedIdsSet.has(w.id),
          isEquipped: equippedWeaponId === w.id,
        };
      })
      .filter((entry) => {
        if (selectedRecSubstat !== "All") {
          return entry.matchedStat === selectedRecSubstat;
        }
        return entry.isSignature || entry.isPlaystyleRec || entry.priorityIdx !== -1;
      })
      .sort((a, b) => {
        if (a.isSignature !== b.isSignature) return a.isSignature ? -1 : 1;
        if (a.isPlaystyleRec !== b.isPlaystyleRec) return a.isPlaystyleRec ? -1 : 1;
        if (selectedRecSubstat === "All") {
          const pa = a.priorityIdx === -1 ? 99 : a.priorityIdx;
          const pb = b.priorityIdx === -1 ? 99 : b.priorityIdx;
          if (pa !== pb) return pa - pb;
        }
        if (b.weapon.rarity !== a.weapon.rarity) return b.weapon.rarity - a.weapon.rarity;
        return (b.weapon.baseAtk ?? 0) - (a.weapon.baseAtk ?? 0);
      });

  // Deduplicate by normalized weapon name so every distinct compatible weapon is preserved
  const seenNames = new Set<string>();
  const unique: typeof candidates = [];
  for (const item of candidates) {
    const key = item.weapon.name.trim().toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    unique.push(item);
  }
  return unique;
}, [
  activeModalChar,
  weaponCatalog,
  ownedWeapons,
  activeEquippedWeapon,
  recommendedSubstats,
  selectedRecSubstat,
  characterPlaystyles,
]);

return (
  <AppShell>
    {/* Header */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border/60">
      <div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
          Character Roster & Playstyles
          <span className="text-base font-normal text-muted-foreground font-serif italic">
            ({characters.length} Registered)
          </span>
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Manage owned characters, explore multi-role playstyles, and evaluate build synergy.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {lastRefreshedAt && !radarRefreshing && (
          <span className="text-xs text-emerald-400 font-mono">
            Synced {lastRefreshedAt}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => refreshRadarAndCatalog(true)}
          disabled={radarRefreshing}
          className="gap-1.5"
          title="Refresh shared character catalog and Banner Radar leaked/upcoming characters together"
        >
          <RefreshCw className={`w-4 h-4 ${radarRefreshing ? "animate-spin" : ""}`} />
          {radarRefreshing ? "Syncing…" : "Refresh Data"}
        </Button>
        <Button onClick={() => setShowAddPanel(true)} className="gap-1.5">
          <Plus className="w-4 h-4" />
          Add Character
        </Button>
      </div>
    </div>

    {/* Filter and Search Bar (separate collapsible toggles for Character Tier, Weapon Type, Elements) */}
    {(() => {
      const activeFilterCount =
        (selectedRarity !== "All" ? 1 : 0) +
        (selectedWeaponType !== "All" ? 1 : 0) +
        (selectedElement !== "All" ? 1 : 0);
      const anyFilterOpen = showTierFilter || showWeaponFilter || showElementFilter;

      return (
        <div className="flex flex-col gap-3 p-3 sm:p-4 rounded-xl bg-card border border-border/70 shadow-sm min-w-0">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            {/* Search */}
            <div className="relative flex-1 w-full md:max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search characters..."
                className="pl-9 text-xs w-full"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Separate Filter Group Toggles */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={showTierFilter}
                onClick={() => setShowTierFilter((v) => !v)}
                className={`h-8 px-2.5 text-xs gap-1.5 ${showTierFilter || selectedRarity !== "All"
                    ? "border-[#D7B66D]/50 text-[#F2D38A]"
                    : "border-border/80"
                  }`}
              >
                <span>Character Tier</span>
                {selectedRarity !== "All" && (
                  <Badge variant="gold" className="text-[10px] px-1.5 py-0">
                    {selectedRarity}
                  </Badge>
                )}
                {showTierFilter ? (
                  <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={showWeaponFilter}
                onClick={() => setShowWeaponFilter((v) => !v)}
                className={`h-8 px-2.5 text-xs gap-1.5 ${showWeaponFilter || selectedWeaponType !== "All"
                    ? "border-[#D7B66D]/50 text-[#F2D38A]"
                    : "border-border/80"
                  }`}
              >
                <span>Weapon Type</span>
                {selectedWeaponType !== "All" && (
                  <Badge variant="gold" className="text-[10px] px-1.5 py-0">
                    {selectedWeaponType}
                  </Badge>
                )}
                {showWeaponFilter ? (
                  <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={showElementFilter}
                onClick={() => setShowElementFilter((v) => !v)}
                className={`h-8 px-2.5 text-xs gap-1.5 ${showElementFilter || selectedElement !== "All"
                    ? "border-[#D7B66D]/50 text-[#F2D38A]"
                    : "border-border/80"
                  }`}
              >
                <span>Elements</span>
                {selectedElement !== "All" && (
                  <Badge variant="gold" className="text-[10px] px-1.5 py-0 flex items-center gap-1">
                    <ElementIcon element={selectedElement} size="xs" />
                    <span>{selectedElement}</span>
                  </Badge>
                )}
                {showElementFilter ? (
                  <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                )}
              </Button>

              {activeFilterCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedElement("All");
                    setSelectedRarity("All");
                    setSelectedWeaponType("All");
                  }}
                  className="h-8 px-2 text-xs text-gold-500 hover:text-gold-400"
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          {/* Expanded Filter Panels */}
          {anyFilterOpen && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
              {/* Character Tier Toggles */}
              {showTierFilter && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">Tier:</span>
                  <div className="flex items-center rounded-lg border border-border/80 p-0.5 bg-muted/30">
                    {RARITIES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setSelectedRarity(r)}
                        className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors ${selectedRarity === r
                          ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                          }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Weapon Type Toggles */}
              {showWeaponFilter && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">Weapon:</span>
                  <div className="flex flex-wrap items-center rounded-lg border border-border/80 p-0.5 bg-muted/30">
                    {WEAPON_TYPES.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setSelectedWeaponType(w)}
                        className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors ${selectedWeaponType === w
                          ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                          }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Element Selector */}
              {showElementFilter && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">Elements:</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {ELEMENTS.map((elem) => (
                      <button
                        key={elem}
                        type="button"
                        onClick={() => setSelectedElement(elem)}
                        className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs rounded-md font-medium transition-colors border flex items-center gap-1 sm:gap-1.5 ${selectedElement === elem
                          ? "bg-primary text-primary-foreground border-transparent font-semibold shadow-sm"
                          : "bg-card border-border/70 text-muted-foreground hover:bg-muted"
                          }`}
                      >
                        {elem !== "All" && <ElementIcon element={elem} size="xs" />}
                        <span>{elem}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      );
    })()}

    {/* Section Tabs: My Roster vs Upcoming & Leaked */}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div
        role="tablist"
        aria-label="Character list view"
        className="inline-flex items-center gap-1 p-1 rounded-xl bg-card/80 border border-border/70"
      >
        <button
          type="button"
          role="tab"
          aria-selected={rosterTab === "roster"}
          onClick={() => setRosterTab("roster")}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 ${
            rosterTab === "roster"
              ? "bg-gold-500/20 text-gold-300 border border-gold-500/45 shadow-sm"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <span>My Roster</span>
          <span className="text-xs font-mono opacity-80">({filteredCharacters.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={rosterTab === "upcoming"}
          onClick={() => setRosterTab("upcoming")}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 ${
            rosterTab === "upcoming"
              ? "bg-gold-500/20 text-gold-300 border border-gold-500/45 shadow-sm"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <Radar className="w-4 h-4 text-gold-400" />
          <span>Upcoming &amp; Leaked</span>
          <span className="text-xs font-mono opacity-80">({filteredUpcomingCharacters.length})</span>
        </button>
      </div>

      {rosterTab === "upcoming" && (
        <Link
          to="/banner-radar"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gold-400 hover:text-gold-300 transition-colors"
        >
          Open Banner Radar
          <ArrowRight className="w-4 h-4" />
        </Link>
      )}
    </div>

    {/* TAB 1: Owned Character Grid */}
    {rosterTab === "roster" && (
      <>
        {filteredCharacters.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
            {filteredCharacters.map((char) => (
              <CharacterCard
                key={char.characterId}
                id={char.characterId}
                name={char.name}
                title={char.title}
                element={char.element}
                weaponType={char.weaponType}
                rarity={char.rarity}
                level={char.level}
                constellation={char.constellation}
                onClick={() => {
                  setActiveModalChar(char);
                  setModalTab("overview");
                  setSelectedPlaystyleId(null);
                }}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-12 border border-dashed border-border rounded-xl">
            <p className="text-sm text-muted-foreground">No owned characters match your search filter.</p>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 text-xs text-gold-500"
              onClick={() => {
                setSelectedElement("All");
                setSelectedRarity("All");
                setSelectedWeaponType("All");
                setSearchQuery("");
              }}
            >
              Clear Filters
            </Button>
          </div>
        )}
      </>
    )}

    {/* TAB 2: Upcoming & Leaked Characters synced live from Banner Radar */}
    {rosterTab === "upcoming" && (
      <section aria-label="Upcoming & Leaked Characters from Banner Radar" className="space-y-4">
        {filteredUpcomingCharacters.length === 0 ? (
          <div className="text-center py-12 border border-dashed border-border rounded-xl">
            <p className="text-sm text-muted-foreground">No upcoming or leaked characters match your search filter.</p>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 text-xs text-gold-500"
              onClick={() => {
                setSelectedElement("All");
                setSelectedRarity("All");
                setSelectedWeaponType("All");
                setSearchQuery("");
              }}
            >
              Clear Filters
            </Button>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
          {filteredUpcomingCharacters.map((char) => {
            const isRegistered = ownedIdSet.has(char.id);
            const isOfficial = char.upcomingSource === "official";
            const registeredEntry = isRegistered
              ? characters.find((c) => c.characterId === char.id)
              : undefined;
            const portraitUrls = getCharacterAvatarPortraitUrls(char);

            return (
              <div
                key={char.id}
                className={`min-w-0 overflow-hidden rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-all bg-card/85 ${
                  isOfficial
                    ? "border-emerald-500/35 hover:border-emerald-400/60"
                    : "border-amber-500/35 hover:border-amber-400/60"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-border/70 bg-gradient-to-b from-amber-500/20 via-[#1c2d52] to-[#0f1c38] shrink-0">
                    <Portrait
                      urls={portraitUrls}
                      name={char.name}
                      element={char.element}
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={isOfficial ? "default" : "outline"}
                        className={`text-[11px] px-2 py-0.5 shrink-0 ${
                          isOfficial
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : "border-amber-500/40 text-amber-300 bg-amber-500/10"
                        }`}
                      >
                        {isOfficial
                          ? "Official"
                          : `Leak · ${char.probabilityPercentage ?? 70}%`}
                      </Badge>
                      {char.estimatedVersion && (
                        <span className="text-xs font-mono text-muted-foreground whitespace-nowrap">
                          v{char.estimatedVersion}
                          {char.estimatedPhase ? ` · P${char.estimatedPhase}` : ""}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-foreground truncate" title={char.name}>{char.name}</h4>
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground min-w-0">
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <ElementIcon element={char.element} size="xs" />
                        <span>{char.element}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{char.weaponType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300 font-semibold shrink-0">{char.rarity}★</span>
                    </p>
                  </div>
                </div>

                {(char.roleHint || char.signatureWeapon) && (
                  <div className="space-y-1 text-xs text-muted-foreground border-t border-border/50 pt-2.5">
                    {char.roleHint && <p className="line-clamp-2">{char.roleHint}</p>}
                    {char.signatureWeapon && (
                      <p className="text-foreground/85 truncate">
                        <span className="text-muted-foreground">Signature: </span>
                        {char.signatureWeapon}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {isRegistered && registeredEntry ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full gap-1.5 text-xs"
                      onClick={() => {
                        setActiveModalChar(registeredEntry);
                        setModalTab("overview");
                        setSelectedPlaystyleId(null);
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      In Roster · View
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={addingChar}
                      className="w-full gap-1.5 text-xs"
                      onClick={() => addCharacters([char])}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add to Roster
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </section>
    )}

    {/* Character Detail Modal: responsive layout, keeps sidebar and fixed header visible */}
    {activeModalChar &&
      typeof document !== "undefined" &&
      createPortal(
      <div
        className="cg-modal-backdrop z-[100] flex items-center justify-center p-3 sm:p-5 md:p-6 overscroll-contain animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) setActiveModalChar(null);
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeModalChar.name} details`}
          className="genshin-modal w-full max-w-7xl max-h-full sm:h-[min(84vh,100%)] flex flex-col rounded-xl sm:rounded-2xl overflow-hidden"
        >
          {/* Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-5 py-3 border-b border-border/60 bg-muted/20">
            <div className="flex items-center gap-3 min-w-0">
              <div className="min-w-0">
                <h3 className="text-2xl sm:text-3xl font-bold text-foreground leading-tight truncate">
                  {activeModalChar.name}
                </h3>
                {activeModalChar.title && (
                  <p className="text-sm sm:text-base text-muted-foreground font-serif italic truncate">
                    {activeModalChar.title}
                  </p>
                )}
              </div>
              <div className="hidden sm:flex items-center gap-2">
                <Badge variant={activeModalChar.element.toLowerCase() as any} className="flex items-center gap-1.5 pl-1.5 pr-2">
                  <ElementIcon element={activeModalChar.element} size="xs" />
                  <span>{activeModalChar.element}</span>
                </Badge>
                <Badge variant={activeModalChar.rarity === 5 ? "rarity-5" : "rarity-4"}>
                  {activeModalChar.rarity}-Star {activeModalChar.weaponType}
                </Badge>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              {!isEditing ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => startEditing(activeModalChar)}
                  className="h-8 px-3 text-xs gap-1.5 border-[#D7B66D]/40 bg-[#1C3154]/80 hover:bg-[#243F6B] text-[#F2D38A]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </Button>
              ) : (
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
                      setShowWeaponPicker(false);
                      setWeaponPickerSearch("");
                      setSaveError(null);
                    }}
                    disabled={saving}
                    className="h-8 px-2.5 text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              )}
              <div className="flex gap-1 p-0.5 bg-muted/40 rounded-lg border border-border/60">
                <button
                  onClick={() => setModalTab("overview")}
                  className={`${TAB_BASE} ${modalTab === "overview" ? TAB_ACTIVE : TAB_IDLE}`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setModalTab("materials")}
                  className={`${TAB_BASE} ${modalTab === "materials" ? TAB_ACTIVE : TAB_IDLE}`}
                >
                  <Package className="w-3.5 h-3.5" />
                  Materials ({activeModalMaterialReqs.length})
                </button>
                <button
                  onClick={() => setModalTab("playstyles")}
                  className={`${TAB_BASE} ${modalTab === "playstyles" ? TAB_ACTIVE : TAB_IDLE}`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  Playstyles ({characterPlaystyles.length})
                </button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={closeModal}
                aria-label="Close"
                className="h-8 w-8 p-0"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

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

          {/* Modal Body: portrait + stats sidebar + content */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] overflow-y-auto lg:overflow-hidden">
            {/* Sidebar: prominent transparent portrait + character progression snapshot / editor */}
            <aside className="lg:overflow-y-auto p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-border/60 bg-muted/10">
              {/* Character Portrait Artwork (Cutout + ~12.5% smaller inside Character Details modal only) */}
              {(() => {
                const portrait = getCharacterPortrait(activeModalChar.characterId, activeModalChar.name);
                return (
                  <ModalCharacterPortrait
                    src={portrait?.src}
                    sourceUrl={portrait?.sourceUrl}
                    name={activeModalChar.name}
                    element={activeModalChar.element}
                  />
                );
              })()}

              {/* Badges for small screens (hidden in header) */}
              <div className="flex sm:hidden items-center gap-2">
                <Badge variant={activeModalChar.element.toLowerCase() as any}>
                  {activeModalChar.element}
                </Badge>
                <Badge variant={activeModalChar.rarity === 5 ? "rarity-5" : "rarity-4"}>
                  {activeModalChar.rarity}-Star {activeModalChar.weaponType}
                </Badge>
              </div>

              {/* Level & Ascension */}
              <div className="p-3.5 rounded-lg bg-card border border-border/70 space-y-2.5 text-sm">
                <div className="flex items-baseline justify-between">
                  <span className="text-muted-foreground font-medium">Level &amp; Ascension</span>
                  <span className="font-bold text-lg">
                    {isEditing ? draft.level : activeModalChar.level}
                    <span className="text-muted-foreground text-sm font-normal"> /90 · A{isEditing ? draft.ascension : (activeModalChar.ascension ?? getAscension(activeModalChar.level))}</span>
                  </span>
                </div>
                {isEditing ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center gap-2">
                      <label htmlFor="char-level-input" className="text-xs text-muted-foreground w-14 shrink-0">Level</label>
                      <AmountStepper
                        id="char-level-input"
                        ariaLabel="Character level"
                        value={draft.level}
                        min={1}
                        max={90}
                        step={1}
                        fullWidth
                        heightClass="h-9"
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
                    <div className="space-y-1.5">
                      <span className="text-xs text-muted-foreground">Valid Ascension Phase</span>
                      <div className="grid grid-cols-7 gap-1">
                        {[0, 1, 2, 3, 4, 5, 6].map((asc) => {
                          const valid = getValidAscensionsForLevel(draft.level).includes(asc);
                          return (
                            <button
                              key={asc}
                              type="button"
                              disabled={!valid}
                              onClick={() => setDraft((d) => ({ ...d, ascension: asc }))}
                              className={`h-8 rounded text-xs font-mono font-semibold border transition-colors ${draft.ascension === asc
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
                  <div className="h-2 rounded-full bg-muted/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gold-500"
                      style={{ width: `${Math.min(100, (activeModalChar.level / 90) * 100)}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Constellation */}
              <div className="p-3.5 rounded-lg bg-card border border-border/70 space-y-2.5 text-sm">
                <div className="flex items-baseline justify-between">
                  <span className="text-muted-foreground font-medium">Constellation</span>
                  <span className="font-bold text-lg">C{isEditing ? draft.constellation : activeModalChar.constellation}</span>
                </div>
                {isEditing ? (
                  <div className="grid grid-cols-7 gap-1 pt-1">
                    {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, constellation: c }))}
                        className={`h-8 rounded text-xs font-mono font-semibold border transition-colors ${draft.constellation === c
                            ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A]"
                            : "bg-muted/40 text-foreground border-border hover:border-[#D7B66D]/60"
                          }`}
                      >
                        C{c}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-2 flex-1 rounded-full ${i < activeModalChar.constellation ? "bg-gold-500" : "bg-muted/60"
                          }`}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Friendship */}
              <div className="p-3.5 rounded-lg bg-card border border-border/70 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">Friendship</span>
                  <span className="font-bold text-lg">Lv. {isEditing ? draft.friendshipLevel : (activeModalChar.friendshipLevel ?? 1)}</span>
                </div>
                {isEditing && (
                  <div className="pt-1">
                    <AmountStepper
                      id="char-friendship-input"
                      ariaLabel="Friendship level"
                      value={draft.friendshipLevel}
                      min={1}
                      max={10}
                      step={1}
                      fullWidth
                      heightClass="h-9"
                      onChange={(n) => setDraft((d) => ({ ...d, friendshipLevel: clamp(n, 1, 10) }))}
                    />
                  </div>
                )}
              </div>

              {/* Talents */}
              <div className="p-3.5 rounded-lg bg-card border border-border/70 space-y-3 text-sm">
                <span className="font-bold text-base text-foreground block">Talent Investment</span>
                {isEditing ? (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {[
                      { label: "Normal", key: "talentNormal" as const },
                      { label: "Skill", key: "talentSkill" as const },
                      { label: "Burst", key: "talentBurst" as const },
                    ].map((t) => (
                      <div key={t.key} className="space-y-1">
                        <label htmlFor={`char-${t.key}`} className="text-xs text-muted-foreground block">{t.label}</label>
                        <AmountStepper
                          id={`char-${t.key}`}
                          ariaLabel={`${t.label} talent level`}
                          value={draft[t.key]}
                          min={1}
                          max={10}
                          step={1}
                          fullWidth
                          heightClass="h-8"
                          onChange={(n) => setDraft((d) => ({ ...d, [t.key]: clamp(n, 1, 10) }))}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  talents.map((t) => (
                    <div key={t.label} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">{t.label}</span>
                        <span className="font-mono font-bold text-base text-foreground">{t.value}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted/60 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gold-500/85"
                          style={{ width: `${Math.min(100, (t.value / 10) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Equipped Build (Connected to Locally Owned Weapons & Weapons Catalog) */}
              <div className="p-3.5 rounded-lg bg-card border border-border/70 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-base text-foreground">Equipped Build</span>
                  {isEditing && (
                    <Button
                      type="button"
                      size="sm"
                      variant={showWeaponPicker ? "ghost" : "outline"}
                      onClick={() => setShowWeaponPicker((v) => !v)}
                      className={
                        showWeaponPicker
                          ? "h-8 px-2.5 text-xs gap-1 text-muted-foreground hover:text-foreground"
                          : "h-8 px-2.5 text-xs gap-1 border-[#D7B66D]/40 text-[#F2D38A]"
                      }
                    >
                      {showWeaponPicker ? (
                        <>
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </>
                      ) : (
                        <>
                          <Sword className="w-3.5 h-3.5" />
                          {activeEquippedWeapon ? "Change" : "Equip Weapon"}
                        </>
                      )}
                    </Button>
                  )}
                </div>

                {activeEquippedWeapon ? (
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-[#D7B66D]/30 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {activeEquippedWeapon.catalog?.iconUrl ? (
                        <img
                          src={activeEquippedWeapon.catalog.iconUrl}
                          alt={activeEquippedWeapon.catalog.name}
                          loading="lazy"
                          className="w-11 h-11 rounded object-contain bg-muted/50 p-0.5 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded bg-muted/50 flex items-center justify-center shrink-0">
                          <Sword className="w-5 h-5 text-amber-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-foreground truncate">
                          {activeEquippedWeapon.catalog?.name ?? activeEquippedWeapon.instance.name}
                        </p>
                        <p className="text-xs text-muted-foreground font-mono">
                          Lv.{activeEquippedWeapon.instance.level} · R{activeEquippedWeapon.instance.refinement}
                          {activeEquippedWeapon.catalog?.rarity ? ` · ${activeEquippedWeapon.catalog.rarity}★` : ""}
                        </p>
                      </div>
                    </div>
                    {isEditing && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await playerWeaponRepo.unequipWeapon(activeEquippedWeapon.instance.id);
                        }}
                        className="h-8 px-2.5 text-xs text-red-400 hover:text-red-300 shrink-0"
                      >
                        Unequip
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    No owned {activeModalChar.weaponType} equipped.
                  </p>
                )}

                {isEditing && showWeaponPicker && (
                  <div className="pt-2 border-t border-border/60 space-y-2.5">
                    <Input
                      value={weaponPickerSearch}
                      onChange={(e) => setWeaponPickerSearch(e.target.value)}
                      placeholder={`Filter ${activeModalChar.weaponType}s...`}
                      className="h-7 text-xs"
                    />

                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#F2D38A]">
                        Owned {activeModalChar.weaponType}s ({compatibleOwnedWeapons.length})
                      </p>
                      {compatibleOwnedWeapons.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          No owned {activeModalChar.weaponType} instances in Dexie yet.{" "}
                          <Link to="/weapons" className="text-[#F2D38A] hover:underline">
                            Add on Weapons page
                          </Link>
                        </p>
                      ) : (
                        compatibleOwnedWeapons.map(({ inst, cat }) => {
                          const isHere = inst.equippedTo === activeModalChar.characterId;
                          const otherHolder =
                            inst.equippedTo && !isHere ? charNameById.get(inst.equippedTo) ?? inst.equippedTo : null;
                          return (
                            <div
                              key={inst.id}
                              className="p-2 rounded-md border border-border/60 bg-background/50 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {cat?.iconUrl ? (
                                  <img
                                    src={cat.iconUrl}
                                    alt={cat.name}
                                    loading="lazy"
                                    className="w-7 h-7 rounded object-contain bg-muted/40 shrink-0"
                                  />
                                ) : (
                                  <Shield className="w-4 h-4 text-muted-foreground shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <p className="font-medium text-foreground truncate text-[11px]">
                                    {cat?.name ?? inst.name}
                                  </p>
                                  <p className="text-[10px] text-muted-foreground font-mono truncate">
                                    Lv.{inst.level} · R{inst.refinement}
                                    {cat?.baseAtk ? ` · ATK ${cat.baseAtk}` : ""}
                                    {cat?.secondaryStatType ? ` · ${cat.secondaryStatType}` : ""}
                                  </p>
                                  {otherHolder && (
                                    <p className="text-[10px] text-amber-400 truncate">
                                      Equipped on {otherHolder}
                                    </p>
                                  )}
                                </div>
                              </div>
                              {isHere ? (
                                <Badge variant="gold" className="text-[10px] shrink-0">Equipped</Badge>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-6 px-2 text-[10px] shrink-0"
                                  onClick={async () => {
                                    await playerWeaponRepo.equipWeapon(inst.id, activeModalChar.characterId);
                                    setShowWeaponPicker(false);
                                  }}
                                >
                                  {otherHolder ? "Move Here" : "Equip"}
                                </Button>
                              )}
                            </div>
                          );
                        })
                      )}

                      {compatibleCatalogOnlyWeapons.length > 0 && (
                        <div className="pt-2 space-y-1">
                          <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                            Catalog Only (Not Owned)
                          </p>
                          {compatibleCatalogOnlyWeapons.map((w) => (
                            <div
                              key={w.id}
                              className="p-1.5 rounded border border-border/40 bg-muted/10 flex items-center justify-between gap-2 opacity-70"
                            >
                              <span className="text-[11px] truncate">
                                {w.name} ({w.rarity}★)
                              </span>
                              <Link
                                to="/weapons"
                                className="text-[10px] text-[#F2D38A] hover:underline shrink-0"
                              >
                                Weapons →
                              </Link>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-muted-foreground">Artifact Set</p>
                  <p className="font-medium text-foreground">
                    {equipped?.equippedArtifactSet1 ?? "Not tracked"}
                  </p>
                </div>
              </div>
            </aside>

            {/* Main content */}
            <section className="lg:overflow-y-auto p-5 space-y-5 min-w-0">
              {/* TAB 1: OVERVIEW */}
              {modalTab === "overview" && (
                <div className="space-y-4">
                  {characterPlaystyles.length === 0 ? (
                    <div className="p-8 text-center border border-dashed border-border/80 rounded-xl text-base text-muted-foreground">
                      Playstyles for {activeModalChar.name} are currently undergoing theorycrafting verification.
                    </div>
                  ) : (
                    <>
                      <div className="p-4 rounded-lg bg-gold-500/10 border border-gold-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-sm text-gold-700 dark:text-gold-300">
                            {characterPlaystyles.length} Combat Playstyle Archetype(s) Available
                          </p>
                          <p className="text-muted-foreground mt-0.5">
                            Ranked by how well your current build matches each theorycrafted guide.
                          </p>
                        </div>
                        <Button
                          variant="outline-gold"
                          size="sm"
                          onClick={() => setModalTab("playstyles")}
                          className="text-xs shrink-0"
                        >
                          View Full Details
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        {rankedPlaystyles.map((style, idx) => {
                          const score = analysisReports[style.id]?.overallSuitabilityScore ?? 0;
                          return (
                            <button
                              key={style.id}
                              onClick={() => {
                                setSelectedPlaystyleId(style.id);
                                setModalTab("playstyles");
                              }}
                              className="text-left p-4 rounded-lg border border-border/70 bg-card hover:border-gold-500/40 transition-colors space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-bold text-sm text-foreground flex items-center gap-2">
                                    {style.name}
                                    {idx === 0 && (
                                      <Badge variant="gold" className="text-[10px]">
                                        Best match
                                      </Badge>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground">
                                    {style.combatRole} · {style.investmentLevel} Investment
                                  </p>
                                </div>
                                <span className="font-mono text-lg font-black text-gold-600 dark:text-gold-400">
                                  {score}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-muted/60 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${scoreBarColor(score)}`}
                                  style={{ width: `${Math.min(100, score)}%` }}
                                />
                              </div>
                              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                                {style.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {/* Recommended Weapons Based on Priority Substats */}
                  <div className="p-5 rounded-xl border border-border/70 bg-card/85 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-bold text-lg text-foreground flex items-center gap-2">
                          <Sword className="w-5 h-5 text-gold-400" />
                          Recommended {activeModalChar.weaponType}s (By Substat)
                          <Badge variant="outline" className="text-xs font-mono px-2 py-0.5">
                            {substatRecommendedWeapons.length}
                          </Badge>
                        </h4>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          Matched against {activeModalChar.name}&apos;s priority substats
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRecSubstat("All")}
                          className={`text-xs sm:text-sm px-3 py-1 rounded-full border font-mono transition-colors ${selectedRecSubstat === "All"
                              ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A] font-semibold"
                              : "bg-muted/30 text-muted-foreground border-border/70 hover:text-foreground hover:border-[#D7B66D]/50"
                            }`}
                        >
                          All Priority
                        </button>
                        {availableWeaponSubstats.map((stat) => {
                          const isSelected = selectedRecSubstat === stat;
                          return (
                            <button
                              key={stat}
                              type="button"
                              onClick={() => setSelectedRecSubstat(isSelected ? "All" : stat)}
                              className={`text-xs sm:text-sm px-3 py-1 rounded-full border font-mono transition-colors ${isSelected
                                  ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A] font-semibold"
                                  : "bg-muted/30 text-muted-foreground border-border/70 hover:text-foreground hover:border-[#D7B66D]/50"
                                }`}
                            >
                              {stat}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {substatRecommendedWeapons.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-4">
                        No matching {activeModalChar.weaponType} substat recommendations found in catalog.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                        {substatRecommendedWeapons.map(({ weapon, matchedStat, isSignature, isOwned, isEquipped }) => (
                          <div
                            key={weapon.id}
                            className={`p-3.5 rounded-xl border flex items-center gap-3.5 min-w-0 ${
                              isEquipped
                                ? "border-gold-500/50 bg-gold-500/12"
                                : isSignature
                                  ? "border-amber-400/50 bg-amber-500/10"
                                  : isOwned
                                    ? "border-emerald-500/35 bg-emerald-500/8"
                                    : "border-border/70 bg-muted/25"
                            }`}
                          >
                            {weapon.iconUrl ? (
                              <img
                                src={weapon.iconUrl}
                                alt={weapon.name}
                                loading="lazy"
                                className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg object-contain bg-muted/40 p-1 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-muted/40 flex items-center justify-center shrink-0">
                                <Sword className="w-5 h-5 text-muted-foreground" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm sm:text-base font-bold text-foreground truncate" title={weapon.name}>
                                  {weapon.name}
                                </p>
                                <span
                                  className={`text-xs sm:text-sm font-mono font-semibold shrink-0 ${weapon.rarity >= 5 ? "text-amber-400" : "text-purple-400"
                                    }`}
                                >
                                  {weapon.rarity}★
                                </span>
                              </div>
                              <p className="text-sm text-gold-600 dark:text-gold-300 font-mono truncate">
                                {weapon.secondaryStatType}
                                {weapon.secondaryStatValue ? ` ${weapon.secondaryStatValue}` : ""}
                              </p>
                              <div className="flex items-center justify-between gap-2 pt-0.5 text-xs sm:text-sm text-muted-foreground">
                                <span className="truncate font-mono">
                                  {weapon.baseAtk ? `ATK ${Math.round(weapon.baseAtk)}` : matchedStat}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isSignature && (
                                    <Badge variant="gold" className="text-xs px-2 py-0">
                                      Signature
                                    </Badge>
                                  )}
                                  {isEquipped ? (
                                    <Badge variant="gold" className="text-xs px-2 py-0">
                                      Equipped
                                    </Badge>
                                  ) : isOwned ? (
                                    <Badge variant="outline" className="text-xs px-2 py-0 border-emerald-500/40 text-emerald-400">
                                      Owned
                                    </Badge>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Character Ascension & Talent Materials (always visible below Overview + editable targets/owned) */}
                  {(() => {
                    const matMap = activeModalMatMap;
                    const curAsc = activeModalChar.ascension ?? getAscension(activeModalChar.level);
                    const normalBoss = matMap?.normalBossMaterialId ? getResourceById(matMap.normalBossMaterialId) : undefined;
                    const weeklyBoss = matMap?.weeklyBossMaterialId ? getResourceById(matMap.weeklyBossMaterialId) : undefined;
                    const talentBooks = (matMap?.talentBookIds ?? []).map((id) => getResourceById(id)).filter(Boolean);

                    return (
                      <div className="p-5 rounded-lg bg-card border border-border/70 space-y-4 text-base">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <h4 className="font-bold text-lg text-foreground flex items-center gap-2 flex-wrap">
                              <Package className="w-5 h-5 text-gold-400" />
                              <span>Ascension &amp; Talent Materials</span>
                              {matMap?.dataSource === "beta-datamine" && (
                                <Badge variant="outline" className="text-[11px] border-amber-500/45 text-amber-300 bg-amber-500/10">
                                  Beta Datamine · Subject to Change
                                </Badge>
                              )}
                              {matMap?.dataSource === "project-amber" && (
                                <Badge variant="outline" className="text-[11px] border-cyan-500/45 text-cyan-300 bg-cyan-500/10">
                                  Project Amber Live DB
                                </Badge>
                              )}
                            </h4>
                            <p className="text-sm text-muted-foreground">
                              {matMap
                                ? `${matMap.domainName ?? matMap.dataSourceLabel ?? "Talent & Boss drops"}${matMap.farmingDays?.length ? ` · ${matMap.farmingDays.map((d) => d.slice(0, 3)).join("/")}` : ""}`
                                : activeModalMatLoading
                                  ? "Fetching materials from Project Amber (gi.yatta.moe)…"
                                  : "Synced with shared Resource Catalog, Project Amber & CN Beta Datamines"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {matMap && (
                              <button
                                type="button"
                                onClick={() => setModalTab("materials")}
                                className="text-xs font-semibold px-2.5 py-1 rounded-md border border-gold-500/40 bg-gold-500/10 text-gold-300 hover:bg-gold-500/20 transition-colors"
                              >
                                Adjust Targets &amp; Inventory
                              </button>
                            )}
                            <Link to="/progression" className="text-sm font-medium text-gold-400 hover:underline">
                              Open Farming Planner
                            </Link>
                          </div>
                        </div>

                        {activeModalMatLoading && !matMap ? (
                          <p className="text-sm text-muted-foreground py-2 animate-pulse">
                            Loading character ascension &amp; talent materials from Project Amber…
                          </p>
                        ) : !matMap ? (
                          <p className="text-sm text-muted-foreground py-2">
                            Beta datamine files for <span className="text-foreground font-medium">{activeModalChar.name}</span> have not been published to Project Amber or HomDGCat yet. Materials will appear automatically once beta files are available.
                          </p>
                        ) : (
                          <>
                            {/* Key Signature Materials */}
                            <div className="flex flex-wrap gap-2">
                              {talentBooks.map((book) =>
                                book ? (
                                  <div
                                    key={book.id}
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted/35 border border-border/60"
                                  >
                                    <ResourceIcon resourceId={book.id} name={book.name} iconUrl={book.iconUrl} className="w-6 h-6" />
                                    <span className="text-sm font-medium text-foreground">{book.name}</span>
                                  </div>
                                ) : null
                              )}
                              {normalBoss && (
                                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted/35 border border-border/60">
                                  <ResourceIcon resourceId={normalBoss.id} name={normalBoss.name} iconUrl={normalBoss.iconUrl} className="w-6 h-6" />
                                  <span className="text-sm font-medium text-foreground">{normalBoss.name}</span>
                                </div>
                              )}
                              {weeklyBoss && (
                                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted/35 border border-border/60">
                                  <ResourceIcon resourceId={weeklyBoss.id} name={weeklyBoss.name} iconUrl={weeklyBoss.iconUrl} className="w-6 h-6" />
                                  <span className="text-sm font-medium text-foreground">{weeklyBoss.name}</span>
                                </div>
                              )}
                            </div>

                            {/* Compact Materials Summary Bar (full interactive breakdown lives in the Materials tab) */}
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/50">
                              {activeModalMaterialReqs.length > 0 ? (
                                <p className="text-sm text-muted-foreground">
                                  <span className="font-mono font-semibold text-foreground">
                                    {activeModalMaterialReqs.filter((m) => m.missing === 0).length} / {activeModalMaterialReqs.length}
                                  </span>{" "}
                                  material targets met for A{Math.max(curAsc, materialTargetAsc)} · {materialTargetTalents.join("/")}
                                </p>
                              ) : (
                                <p className="text-sm text-emerald-400">
                                  ✓ All A{Math.max(curAsc, materialTargetAsc)} and talent ({materialTargetTalents.join("/")}) targets met.
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => setModalTab("materials")}
                                className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold-400 hover:text-gold-300 transition-colors"
                              >
                                <span>Open Materials Tab</span>
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* TAB 2: MATERIALS PROGRESSION (Interactive Targets + Live Dexie Inventory Sync) */}
              {modalTab === "materials" && (
                <div className="space-y-4">
                  <div className="p-5 rounded-xl border border-border/70 bg-card/85 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-lg text-foreground flex items-center gap-2">
                          <Package className="w-5 h-5 text-gold-400" />
                          Materials Progression
                        </h4>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          Synced live with your local Dexie Resource Inventory — adjust targets or owned counts below.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {([
                          { label: "8/8/8", val: [8, 8, 8] as [number, number, number] },
                          { label: "9/9/9", val: [9, 9, 9] as [number, number, number] },
                          { label: "10/10/10", val: [10, 10, 10] as [number, number, number] },
                        ]).map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setMaterialTargetAsc(6);
                              setMaterialTargetTalents(preset.val);
                            }}
                            className="text-xs font-mono px-2.5 py-1 rounded-md border border-border/70 bg-muted/30 hover:border-gold-500/50 text-muted-foreground hover:text-foreground transition-colors"
                          >
                            {preset.label}
                          </button>
                        ))}
                        <Link
                          to="/resources"
                          className="text-sm font-medium text-gold-400 hover:underline inline-flex items-center gap-1"
                        >
                          Resources
                        </Link>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border/60">
                      <div className="space-y-1">
                        <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold block">
                          Target Ascension
                        </span>
                        <AmountStepper
                          id="mat-target-asc"
                          ariaLabel="Target ascension"
                          value={materialTargetAsc}
                          min={activeModalChar.ascension ?? getAscension(activeModalChar.level)}
                          max={6}
                          step={1}
                          fullWidth
                          heightClass="h-9"
                          onChange={(n) => setMaterialTargetAsc(clamp(n, 0, 6))}
                        />
                      </div>
                      {(["Normal", "Skill", "Burst"] as const).map((slot, idx) => {
                        const currentVal =
                          idx === 0
                            ? activeModalChar.talentNormal
                            : idx === 1
                              ? activeModalChar.talentSkill
                              : activeModalChar.talentBurst;
                        return (
                          <div key={slot} className="space-y-1">
                            <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold block">
                              Target {slot}
                            </span>
                            <AmountStepper
                              id={`mat-target-${slot.toLowerCase()}`}
                              ariaLabel={`Target ${slot} talent`}
                              value={materialTargetTalents[idx]}
                              min={currentVal}
                              max={10}
                              step={1}
                              fullWidth
                              heightClass="h-9"
                              onChange={(n) =>
                                setMaterialTargetTalents((prev) => {
                                  const next: [number, number, number] = [...prev] as [number, number, number];
                                  next[idx] = clamp(n, currentVal, 10);
                                  return next;
                                })
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {activeModalMatLoading && !activeModalMatMap ? (
                    <div className="p-8 rounded-xl border border-dashed border-border text-center text-sm text-muted-foreground animate-pulse">
                      Loading character materials from Project Amber (gi.yatta.moe)…
                    </div>
                  ) : !activeModalMatMap ? (
                    <div className="p-8 rounded-xl border border-dashed border-border text-center text-sm text-muted-foreground">
                      Beta datamine files for {activeModalChar.name} have not been published to Project Amber or HomDGCat yet. Materials will populate automatically once available.
                    </div>
                  ) : activeModalMaterialReqs.length === 0 ? (
                    <div className="p-6 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-center space-y-1">
                      <p className="text-base font-semibold text-emerald-400">
                        Target Progression Already Reached
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {activeModalChar.name} already meets or exceeds your selected ascension and talent targets.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {activeModalMaterialReqs.map((m) => {
                        const pct = m.required > 0 ? Math.min(100, Math.round((m.owned / m.required) * 100)) : 100;
                        return (
                          <div
                            key={m.resourceId}
                            className={`p-4 rounded-xl border space-y-3 ${
                              m.missing === 0
                                ? "border-emerald-500/35 bg-emerald-500/5"
                                : "border-border/70 bg-card/85"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <ResourceIcon resourceId={m.resourceId} name={m.name} iconUrl={m.iconUrl} className="w-10 h-10 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <p className="text-base font-semibold text-foreground truncate" title={m.name}>
                                  {m.name}
                                </p>
                                <p className="text-sm font-mono text-muted-foreground">
                                  Owned {m.owned.toLocaleString()} / Need {m.required.toLocaleString()}
                                </p>
                              </div>
                              {m.missing === 0 ? (
                                <Badge variant="outline" className="border-emerald-500/40 text-emerald-300 bg-emerald-500/10 shrink-0">
                                  Ready
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="border-amber-500/40 text-amber-300 bg-amber-500/10 font-mono shrink-0">
                                  -{m.missing.toLocaleString()}
                                </Badge>
                              )}
                            </div>

                            <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  m.missing === 0 ? "bg-emerald-500" : "bg-gold-500"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-xs text-muted-foreground">Update Owned</span>
                              <AmountStepper
                                id={`mat-owned-${m.resourceId}`}
                                ariaLabel={`Owned ${m.name}`}
                                value={m.owned}
                                min={0}
                                max={99999999}
                                step={m.resourceId === "mora" ? 10000 : 1}
                                heightClass="h-8"
                                onChange={(n) => handleUpdateModalMaterialQty(m.resourceId, n)}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: PLAYSTYLE ARCHETYPES */}
              {modalTab === "playstyles" && (
                <div className="space-y-4">
                  {characterPlaystyles.length === 0 ? (
                    <div className="p-8 text-center border border-dashed border-border/80 rounded-xl text-base text-muted-foreground">
                      Playstyles for {activeModalChar.name} are currently undergoing theorycrafting verification.
                    </div>
                  ) : (
                    <>
                      {/* Playstyle Selector */}
                      <div className="flex flex-wrap gap-2">
                        {characterPlaystyles.map((style) => (
                          <button
                            key={style.id}
                            onClick={() => setSelectedPlaystyleId(style.id)}
                            className={`text-xs px-3 py-1.5 rounded-lg border text-left transition-all ${activePlaystyle?.id === style.id
                              ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-bold border-gold-500/40 shadow-sm"
                              : "bg-muted/30 text-muted-foreground border-border/60 hover:text-foreground"
                              }`}
                          >
                            <span className="font-semibold block">{style.name}</span>
                            <span className="text-[10px] text-muted-foreground">
                              {style.combatRole} · {style.investmentLevel} Investment
                            </span>
                          </button>
                        ))}
                      </div>

                      {activePlaystyle && (
                        <div className="space-y-4 text-xs">
                          {/* Description + Synergy side by side on wide screens */}
                          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-2">
                              <div className="flex items-center justify-between">
                                <h4 className="font-bold text-base text-foreground">{activePlaystyle.name}</h4>
                                <Badge variant="gold" className="text-[10px]">
                                  {activePlaystyle.combatRole}
                                </Badge>
                              </div>
                              <p className="text-muted-foreground leading-relaxed text-[13px]">
                                {activePlaystyle.description}
                              </p>
                              <div className="pt-2 text-xs text-muted-foreground border-t border-border/50">
                                <span className="font-semibold text-foreground">Mechanics: </span>
                                {activePlaystyle.gameplayMechanics}
                              </div>
                            </div>

                            {analysisReport && (
                              <div className="p-4 rounded-lg bg-gradient-to-r from-gold-500/10 to-transparent border border-gold-500/30 space-y-3">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                                    <Sparkles className="w-4 h-4 text-gold-500" />
                                    Personal Player Synergy Score
                                  </span>
                                  <span className="font-mono text-xl font-black text-gold-600 dark:text-gold-400">
                                    {analysisReport.overallSuitabilityScore}% Match
                                  </span>
                                </div>

                                <div className="space-y-1.5 text-[13px]">
                                  <p className="text-muted-foreground leading-relaxed">
                                    <span className="font-semibold text-foreground">Weapon Assessment: </span>
                                    {analysisReport.weaponAssessment.recommendation}
                                  </p>
                                  <p className="text-muted-foreground leading-relaxed">
                                    <span className="font-semibold text-foreground">Artifact Set: </span>
                                    {analysisReport.artifactAssessment.recommendation}
                                  </p>
                                </div>

                                {analysisReport.upgradeChecklist.length > 0 && (
                                  <div className="p-2.5 rounded bg-muted/40 border border-border/60 space-y-1">
                                    <p className="font-semibold text-foreground text-xs">Recommended Next Steps:</p>
                                    <ul className="list-disc list-inside space-y-0.5 text-muted-foreground text-xs">
                                      {analysisReport.upgradeChecklist.map((step, idx) => (
                                        <li key={idx}>{step}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Recommended Weapons + Artifact Sets */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-4 rounded-lg border border-border/70 bg-card space-y-2.5">
                              <span className="font-bold text-sm text-foreground">Recommended Weapons</span>
                              <div className="space-y-2">
                                {activePlaystyle.recommendedWeapons.map((w, idx) => (
                                  <div key={idx} className="p-2.5 rounded bg-muted/30 border border-border/50">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-semibold text-foreground">{w.name}</span>
                                      <Badge variant="outline" className="text-[10px]">
                                        {w.tier}
                                      </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1">{w.whyRecommended}</p>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="p-4 rounded-lg border border-border/70 bg-card space-y-2.5">
                              <span className="font-bold text-sm text-foreground">Recommended Artifact Sets</span>
                              <div className="space-y-2">
                                {activePlaystyle.recommendedArtifacts.map((a, idx) => (
                                  <div key={idx} className="p-2.5 rounded bg-muted/30 border border-border/50">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-semibold text-foreground">{a.setNames.join(" / ")}</span>
                                      <Badge variant="outline" className="text-[10px]">
                                        {a.pieceBonus}
                                      </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1">{a.whyRecommended}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Stat Priorities (full-width row) */}
                          <div className="p-4 rounded-lg border border-border/70 bg-card space-y-2.5">
                            <span className="font-bold text-sm text-foreground">Stat Priorities</span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                              {[
                                { label: "Sands", value: activePlaystyle.statPriorities.sandsMain.join(" / ") },
                                { label: "Goblet", value: activePlaystyle.statPriorities.gobletMain.join(" / ") },
                                { label: "Circlet", value: activePlaystyle.statPriorities.circletMain.join(" / ") },
                                { label: "Substats", value: activePlaystyle.statPriorities.substatPriority.join(" > ") },
                              ].map((s) => (
                                <div key={s.label} className="p-2.5 rounded bg-muted/30 border border-border/50">
                                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                    {s.label}
                                  </p>
                                  <p className="font-medium text-foreground mt-0.5">{s.value}</p>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Standard Rotation Guide */}
                          {activePlaystyle.rotation.length > 0 && (
                            <div className="p-4 rounded-lg border border-border/70 bg-card space-y-2.5">
                              <span className="font-bold text-sm text-foreground">Standard Combat Rotation</span>
                              <div className="space-y-1.5">
                                {activePlaystyle.rotation.map((r) => (
                                  <div key={r.stepNumber} className="flex items-start gap-2.5 text-xs">
                                    <span className="font-mono font-bold text-gold-600 dark:text-gold-400 w-5 shrink-0">
                                      {r.stepNumber}.
                                    </span>
                                    <div>
                                      <span className="font-semibold text-foreground">{r.characterName}: </span>
                                      <span className="text-muted-foreground">{r.action}</span>
                                      {r.notes && (
                                        <span className="text-muted-foreground/80 italic"> ({r.notes})</span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Source Citation */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground pt-2 border-t border-border/60">
                            <span>
                              Source: {activePlaystyle.sourceReference.author} ({activePlaystyle.sourceReference.publication})
                            </span>
                            <span>Last updated: {activePlaystyle.sourceReference.lastUpdated}</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>,
      document.body
    )}
    {/* Add Character Modal (from Shared Firestore Catalog) */}
    {showAddPanel &&
      typeof document !== "undefined" &&
      createPortal(
      <div
        className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
        onClick={dismissAddPanel}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Character from Shared Catalog"
          style={{ width: "min(var(--character-modal-width), 100%)", height: "min(82vh, 100%)" }}
          className="cg-wide-modal genshin-modal flex flex-col rounded-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="shrink-0 px-6 py-5 border-b border-border/70 bg-muted/15 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-2xl sm:text-3xl font-bold text-foreground flex items-center gap-3 flex-wrap">
                Add Character from Shared Catalog
                <Badge variant="outline" className="text-xs sm:text-sm px-2.5 py-0.5">
                  {catalogSource === "firestore" ? "Firestore Live" : catalogSource === "cache" ? "Cached" : "Built-in"}
                </Badge>
              </h3>
              <p className="text-sm sm:text-base text-muted-foreground mt-1">
                {addableCharacters.length} unowned characters available · Select one or more characters, then click Add
              </p>
            </div>
            <Button size="icon" variant="ghost" onClick={dismissAddPanel} disabled={addingChar} aria-label="Close" className="h-10 w-10">
              <X className="w-5 h-5" />
            </Button>
          </div>

          <div className="shrink-0 px-6 py-4 border-b border-border/70 bg-muted/10">
            <div className="relative">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
                placeholder="Search by name, element, or weapon type..."
                className="pl-11 h-12 text-base"
                autoFocus
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
            {addableCharacters.length === 0 ? (
              <p className="text-center text-base text-muted-foreground py-12">
                No matching unowned characters found.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {pagedAddable.map((char) => {
                  const portraitUrls = getCharacterAvatarPortraitUrls(char);
                  const hasElement = (char.element as string) !== "None";
                  const isSelected = pendingAddIdSet.has(char.id);
                  const rarityBg =
                    char.rarity >= 5
                      ? "bg-gradient-to-b from-amber-500/30 via-[#1c2d52] to-[#0f1c38] border-amber-400/45"
                      : "bg-gradient-to-b from-purple-500/30 via-[#1c2d52] to-[#0f1c38] border-purple-400/45";
                  return (
                    <button
                      key={char.id}
                      type="button"
                      disabled={addingChar}
                      aria-pressed={isSelected}
                      onClick={() => togglePendingAddChar(char)}
                      className={`text-left flex flex-col justify-between overflow-hidden rounded-xl border p-4 gap-3 transition-all ${isSelected
                          ? "border-[#F2D38A] ring-2 ring-[#F2D38A]/70 bg-[#D7B66D]/18 shadow-md"
                          : "border-border/70 bg-background/60 hover:border-amber-500/50 hover:bg-background/80"
                        }`}
                    >
                      {/* Transparent Genshin Avatar Icon Portrait (muakasan / genshin-db / yatta / enka) */}
                      <div className={`relative mx-auto w-28 h-28 sm:w-32 sm:h-32 rounded-xl overflow-hidden border shrink-0 shadow-inner ${rarityBg}`}>
                        <Portrait
                          urls={portraitUrls}
                          name={char.name}
                          element={char.element}
                        />
                      </div>

                      <div className="space-y-1.5 min-w-0 w-full text-center">
                        {char.isUpcoming && (
                          <div className="flex items-center justify-center gap-1">
                            <span
                              className={`text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
                                char.upcomingSource === "official"
                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                                  : "bg-amber-500/15 text-amber-300 border-amber-500/40"
                              }`}
                            >
                              {char.upcomingSource === "official" ? "Official" : "Leak"}
                              {char.estimatedVersion ? ` · v${char.estimatedVersion}` : ""}
                            </span>
                          </div>
                        )}
                        <p className="text-base sm:text-lg font-bold text-foreground truncate">{char.name}</p>
                        <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground truncate">
                          {hasElement && (
                            <>
                              <ElementIcon element={char.element} size="sm" />
                              <span>{char.element}</span>
                              <span>·</span>
                            </>
                          )}
                          <span>{char.weaponType}</span>
                          <span>·</span>
                          <span className="text-amber-300 font-semibold">{char.rarity}★</span>
                        </p>
                      </div>

                      <div className="pt-2 border-t border-border/60 w-full text-center text-sm">
                        {isSelected ? (
                          <span className="text-[#F2D38A] font-semibold inline-flex items-center gap-1.5">
                            <Check className="w-4 h-4" />
                            Selected
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Click to select</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {addTotalPages > 1 && (
            <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-3 border-t border-border/70 text-sm sm:text-base text-muted-foreground bg-muted/10">
              <span className="font-mono">
                {safeAddPage * ADD_PAGE_SIZE + 1}–
                {Math.min((safeAddPage + 1) * ADD_PAGE_SIZE, addableCharacters.length)} of {addableCharacters.length}
              </span>
              <div className="flex items-center gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safeAddPage === 0 || addingChar}
                  onClick={() => setAddPage(safeAddPage - 1)}
                  className="h-10 px-4 text-sm"
                >
                  Prev
                </Button>
                <span className="font-mono font-medium text-foreground">
                  Page {safeAddPage + 1} / {addTotalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safeAddPage >= addTotalPages - 1 || addingChar}
                  onClick={() => setAddPage(safeAddPage + 1)}
                  className="h-10 px-4 text-sm"
                >
                  Next
                </Button>
              </div>
            </div>
          )}

          {/* Confirmation Footer: Cancel discards without saving; Add persists all selected characters */}
          <div className="shrink-0 px-6 py-4 border-t border-border/70 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1 text-sm sm:text-base">
              {pendingAddChars.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <Badge variant="gold" className="text-sm px-2.5 py-0.5 shrink-0">
                    {pendingAddChars.length} Selected
                  </Badge>
                  <p className="text-foreground font-medium truncate">
                    {pendingAddChars
                      .slice(0, 3)
                      .map((c) => c.name)
                      .join(", ")}
                    {pendingAddChars.length > 3 ? ` +${pendingAddChars.length - 3} more` : ""}
                  </p>
                  <button
                    type="button"
                    disabled={addingChar}
                    onClick={() => setPendingAddChars([])}
                    className="text-sm text-muted-foreground hover:text-foreground underline shrink-0"
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <p className="text-muted-foreground">
                  Select one or more characters above, then click Add to save them to your roster.
                </p>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={addingChar}
                onClick={dismissAddPanel}
                className="h-10 px-5 text-sm sm:text-base"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={pendingAddChars.length === 0 || addingChar}
                onClick={() => addCharacters(pendingAddChars)}
                className="h-10 px-5 text-sm sm:text-base gap-1.5 bg-[#D7B66D] text-[#101B35] hover:bg-[#F2D38A] font-semibold"
              >
                <Plus className="w-4 h-4" />
                {addingChar
                  ? "Adding..."
                  : pendingAddChars.length > 1
                    ? `Add ${pendingAddChars.length} Characters`
                    : "Add Character"}
              </Button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    )}
  </AppShell>
);
}
