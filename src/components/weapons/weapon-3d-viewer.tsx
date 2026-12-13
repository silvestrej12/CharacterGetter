import * as React from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Float, OrbitControls, Sparkles } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  AlertTriangle,
  Box,
  Grid3X3,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { isWeaponModelAvailable, WeaponModelEntry } from "@/lib/weapons/weapon-3d-manifest";
import { WeaponIcon } from "@/components/ui/weapon-card";

export interface Weapon3DViewerProps {
  weaponId: string;
  weaponName: string;
  weaponType: string;
  rarity: number;
  manifestEntry: WeaponModelEntry | null;
  fallbackArtworkUrl?: string;
  expanded?: boolean;
  onToggleExpand?: () => void;
  onSwitchTo2D?: () => void;
}

type LightingPreset = "studio" | "gold" | "abyss";

const LIGHTING_PRESETS: Record<
  LightingPreset,
  {
    label: string;
    ambient: number;
    keyColor: string;
    keyIntensity: number;
    fillColor: string;
    fillIntensity: number;
    rimColor: string;
    rimIntensity: number;
  }
> = {
  studio: {
    label: "Studio",
    ambient: 0.75,
    keyColor: "#fff8eb",
    keyIntensity: 2.2,
    fillColor: "#8ec5ff",
    fillIntensity: 1.0,
    rimColor: "#f2d38a",
    rimIntensity: 1.4,
  },
  gold: {
    label: "Teyvat Gold",
    ambient: 0.6,
    keyColor: "#ffe2a8",
    keyIntensity: 2.6,
    fillColor: "#6384c6",
    fillIntensity: 0.85,
    rimColor: "#ffb84d",
    rimIntensity: 1.8,
  },
  abyss: {
    label: "Abyss",
    ambient: 0.45,
    keyColor: "#c4b5fd",
    keyIntensity: 2.0,
    fillColor: "#38bdf8",
    fillIntensity: 1.25,
    rimColor: "#a855f7",
    rimIntensity: 2.1,
  },
};

function getRarityAccent(rarity: number): string {
  if (rarity >= 5) return "#f2d38a";
  if (rarity === 4) return "#c084fc";
  return "#60a5fa";
}

// Bounded in-memory cache of parsed Three.js scenes keyed by model URL
const MAX_CACHED_MODELS = 20;
const MODEL_SCENE_CACHE = new Map<string, THREE.Object3D>();

function getCachedModelScene(url: string): THREE.Object3D | undefined {
  const hit = MODEL_SCENE_CACHE.get(url);
  if (!hit) return undefined;
  // Refresh LRU order
  MODEL_SCENE_CACHE.delete(url);
  MODEL_SCENE_CACHE.set(url, hit);
  return hit;
}

function setCachedModelScene(url: string, scene: THREE.Object3D) {
  if (url.startsWith("blob:")) return; // Do not retain revoked local object URLs
  if (MODEL_SCENE_CACHE.size >= MAX_CACHED_MODELS) {
    const oldestKey = MODEL_SCENE_CACHE.keys().next().value;
    if (oldestKey) MODEL_SCENE_CACHE.delete(oldestKey);
  }
  MODEL_SCENE_CACHE.set(url, scene);
}

/** Loads, caches, centers, normalizes, and disposes a GLB, GLTF, or FBX weapon model cleanly. */
function LoadedWeaponMesh({
  url,
  format,
  wireframe,
  scaleOverride = 1,
  rotationOverride = [0, 0, 0],
  yOffset = 0,
  onStatusChange,
}: {
  url: string;
  format: "gltf" | "fbx";
  wireframe: boolean;
  scaleOverride?: number;
  rotationOverride?: [number, number, number];
  yOffset?: number;
  onStatusChange: (status: { state: "loading" | "ready" | "error"; message?: string }) => void;
}) {
  const [group, setGroup] = React.useState<THREE.Group | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    function finalizeRoot(rawRoot: THREE.Object3D) {
      if (cancelled) return;
      const root = rawRoot.clone(true);

      // Compute bounding box to center and normalize model height to ~2.15 world units
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const normScale = (2.15 / maxDim) * scaleOverride;

      const wrapper = new THREE.Group();
      root.position.set(-center.x, -center.y, -center.z);
      wrapper.add(root);
      wrapper.scale.setScalar(normScale);
      wrapper.rotation.set(rotationOverride[0], rotationOverride[1], rotationOverride[2]);
      wrapper.position.y = yOffset;

      wrapper.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => m.clone());
          } else if (mesh.material) {
            mesh.material = mesh.material.clone();
          }
        }
      });

      setGroup(wrapper);
      onStatusChange({ state: "ready" });
    }

    function handleErr(err: unknown) {
      if (cancelled) return;
      setGroup(null);
      onStatusChange({
        state: "error",
        message: err instanceof Error ? err.message : "Failed to load 3D model (.glb/.gltf/.fbx).",
      });
    }

    const cached = getCachedModelScene(url);
    if (cached) {
      finalizeRoot(cached);
      return () => {
        cancelled = true;
      };
    }

    onStatusChange({ state: "loading" });

    if (format === "fbx") {
      const loader = new FBXLoader();
      loader.load(
        url,
        (fbx) => {
          setCachedModelScene(url, fbx);
          finalizeRoot(fbx);
        },
        undefined,
        handleErr
      );
    } else {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          setCachedModelScene(url, gltf.scene);
          finalizeRoot(gltf.scene);
        },
        undefined,
        handleErr
      );
    }

    return () => {
      cancelled = true;
    };
  }, [url, format, scaleOverride, rotationOverride[0], rotationOverride[1], rotationOverride[2], yOffset]);

  // Apply wireframe toggle reactively without reloading the GLB
  React.useEffect(() => {
    if (!group) return;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat && "wireframe" in mat) {
            (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        }
      }
    });
  }, [group, wireframe]);

  // Dispose cloned materials on unmount / URL change (cached geometry stays valid for clones)
  React.useEffect(() => {
    return () => {
      if (!group) return;
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) mat?.dispose();
        }
      });
    };
  }, [group]);

  if (!group) return null;
  return (
    <Float speed={1.3} rotationIntensity={0.08} floatIntensity={0.22}>
      <primitive object={group} />
    </Float>
  );
}

/** Handles camera reset cleanly inside the R3F canvas context. */
function CameraRig({
  controlsRef,
  resetTrigger,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  resetTrigger: number;
}) {
  const { camera } = useThree();
  React.useEffect(() => {
    if (resetTrigger === 0) return;
    camera.position.set(0, 0.2, 3.75);
    camera.lookAt(0, 0, 0);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [resetTrigger, camera, controlsRef]);
  return null;
}

/** Static artwork fallback shown whenever WebGL fails, model fails to load, or no 3D binary is present. */
function StaticArtworkFallback({
  weaponName,
  artworkUrl,
  reason,
  subtext,
  onUploadClick,
  onSwitchTo2D,
}: {
  weaponName: string;
  artworkUrl?: string;
  reason: string;
  subtext: string;
  onUploadClick: () => void;
  onSwitchTo2D?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-4 py-8 text-center gap-2.5">
      <div className="relative">
        <WeaponIcon
          src={artworkUrl}
          alt={weaponName}
          className="w-24 h-24 rounded-xl bg-[#101B35]/80 border border-[#D7B66D]/30 p-2"
          iconClassName="w-10 h-10"
        />
        <span className="absolute -bottom-1.5 -right-1.5 p-1 rounded-full bg-[#070d19] border border-amber-400/50 text-amber-300">
          <AlertTriangle className="w-3 h-3" />
        </span>
      </div>
      <div className="space-y-0.5 max-w-xs">
        <p className="text-xs font-semibold text-foreground">{reason}</p>
        <p className="text-[11px] text-muted-foreground leading-relaxed">{subtext}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        <button
          type="button"
          onClick={onUploadClick}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#101B35] bg-[#D7B66D] hover:bg-[#F2D38A] px-2.5 py-1 rounded-md transition-colors"
        >
          <Upload className="w-3 h-3" />
          Load Local .glb / .fbx
        </button>
        {onSwitchTo2D && (
          <button
            type="button"
            onClick={onSwitchTo2D}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-foreground bg-[#101B35]/80 hover:bg-[#1C3154] border border-border/70 px-2.5 py-1 rounded-md transition-colors"
          >
            <ImageIcon className="w-3 h-3" />
            View 2D Art
          </button>
        )}
      </div>
    </div>
  );
}

class WebGLErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function Weapon3DViewer({
  weaponName,
  rarity,
  manifestEntry,
  fallbackArtworkUrl,
  expanded = false,
  onToggleExpand,
  onSwitchTo2D,
}: Weapon3DViewerProps) {
  const [autoRotate, setAutoRotate] = React.useState(true);
  const [wireframe, setWireframe] = React.useState(false);
  const [lighting, setLighting] = React.useState<LightingPreset>("studio");
  const [resetTrigger, setResetTrigger] = React.useState(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const [localModel, setLocalModel] = React.useState<{ url: string; fileName: string } | null>(null);
  const [loadStatus, setLoadStatus] = React.useState<{
    state: "idle" | "loading" | "ready" | "error";
    message?: string;
  }>({ state: "idle" });

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const controlsRef = React.useRef<OrbitControlsImpl | null>(null);

  // Clean up local object URL when switching weapons or unmounting
  React.useEffect(() => {
    return () => {
      if (localModel?.url) URL.revokeObjectURL(localModel.url);
    };
  }, [localModel?.url]);

  const manifestAvailable = isWeaponModelAvailable(manifestEntry);
  const activeUrl = localModel?.url ?? (manifestAvailable ? manifestEntry!.url : null);
  const activeFileName = localModel?.fileName ?? manifestEntry?.fileName ?? manifestEntry?.url ?? "";
  const activeFormat: "gltf" | "fbx" = /\.fbx$/i.test(activeFileName) ? "fbx" : "gltf";
  const activePreset = LIGHTING_PRESETS[lighting];
  const accent = getRarityAccent(rarity);

  function acceptModelFile(file: File | undefined) {
    if (!file) return;
    if (!/\.(glb|gltf|fbx)$/i.test(file.name)) {
      setLoadStatus({
        state: "error",
        message: "Unsupported file format. Please select a .glb, .gltf, or .fbx weapon model.",
      });
      return;
    }
    if (localModel?.url) URL.revokeObjectURL(localModel.url);
    const objectUrl = URL.createObjectURL(file);
    setLoadStatus({ state: "loading" });
    setLocalModel({ url: objectUrl, fileName: file.name });
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    acceptModelFile(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    acceptModelFile(e.dataTransfer.files?.[0]);
  }

  function cycleLighting() {
    setLighting((cur) => (cur === "studio" ? "gold" : cur === "gold" ? "abyss" : "studio"));
  }

  const showFallback = !activeUrl || loadStatus.state === "error";

  const fallbackReason =
    loadStatus.state === "error"
      ? "3D model failed to load"
      : manifestEntry?.availability === "local_file_missing"
        ? "3D model binary not installed locally"
        : "3D model unavailable for this weapon";

  const fallbackSubtext =
    loadStatus.state === "error"
      ? loadStatus.message || "Showing static weapon artwork instead."
      : manifestEntry?.availability === "local_file_missing"
        ? `Registered in Weapon Model Registry (${manifestEntry.fileName}), but binary meshes are excluded from Git for copyright compliance. Drop a local .glb/.fbx file to inspect in 3D.`
        : "Showing official static artwork. You can load a local .glb, .gltf, or .fbx model to inspect in 3D.";

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`relative w-full rounded-xl border border-[#D7B66D]/35 bg-[radial-gradient(ellipse_at_center,_rgba(28,49,84,0.75)_0%,_rgba(12,21,42,0.94)_65%,_rgba(7,13,25,1)_100%)] overflow-hidden select-none touch-none transition-all ${
        expanded ? "h-[460px] sm:h-[520px]" : "h-[260px]"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.fbx,model/gltf-binary,model/gltf+json"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Top Overlay Toolbar */}
      <div className="absolute top-2 left-2 right-2 z-10 flex items-center justify-between gap-1.5 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 bg-[#070d19]/80 backdrop-blur-md border border-border/70 rounded-md px-2 py-1">
          <Box className="w-3 h-3 text-gold-500 shrink-0" />
          <span className="text-[10px] font-medium text-foreground truncate max-w-[130px] sm:max-w-[180px]">
            {localModel
              ? localModel.fileName
              : manifestAvailable && manifestEntry
                ? manifestEntry.fileName ?? `${weaponName}.glb`
                : "Static Fallback"}
          </span>
          {localModel && (
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(localModel.url);
                setLocalModel(null);
                setLoadStatus({ state: "idle" });
              }}
              aria-label="Clear local 3D model"
              className="text-muted-foreground hover:text-rose-400 ml-0.5"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {!showFallback && (
          <div className="pointer-events-auto flex items-center gap-1 bg-[#070d19]/80 backdrop-blur-md border border-border/70 rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              title={autoRotate ? "Pause rotation" : "Auto-rotate"}
              aria-label={autoRotate ? "Pause rotation" : "Auto-rotate"}
              className={`p-1 rounded transition-colors ${
                autoRotate ? "text-gold-400 bg-gold-500/15" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {autoRotate ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={cycleLighting}
              title={`Lighting: ${activePreset.label}`}
              aria-label={`Lighting: ${activePreset.label}`}
              className="p-1 rounded text-muted-foreground hover:text-gold-400 transition-colors"
            >
              <Sun className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setWireframe((v) => !v)}
              title="Toggle wireframe"
              aria-label="Toggle wireframe"
              className={`p-1 rounded transition-colors ${
                wireframe ? "text-emerald-400 bg-emerald-500/15" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Grid3X3 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setResetTrigger((n) => n + 1)}
              title="Reset camera"
              aria-label="Reset camera"
              className="p-1 rounded text-muted-foreground hover:text-foreground transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            {onToggleExpand && (
              <button
                type="button"
                onClick={onToggleExpand}
                title={expanded ? "Compact 3D view" : "Expand 3D view"}
                aria-label={expanded ? "Compact 3D view" : "Expand 3D view"}
                className="p-1 rounded text-muted-foreground hover:text-gold-400 transition-colors"
              >
                {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Interactive 3D Canvas OR Static Artwork Fallback */}
      {showFallback ? (
        <StaticArtworkFallback
          weaponName={weaponName}
          artworkUrl={fallbackArtworkUrl}
          reason={fallbackReason}
          subtext={fallbackSubtext}
          onUploadClick={() => fileInputRef.current?.click()}
          onSwitchTo2D={onSwitchTo2D}
        />
      ) : (
        <WebGLErrorBoundary
          fallback={
            <StaticArtworkFallback
              weaponName={weaponName}
              artworkUrl={fallbackArtworkUrl}
              reason="WebGL 3D context unavailable"
              subtext="Hardware acceleration is disabled or unsupported in this browser. Showing static artwork instead."
              onUploadClick={() => fileInputRef.current?.click()}
              onSwitchTo2D={onSwitchTo2D}
            />
          }
        >
          <Canvas
            shadows
            dpr={[1, 2]}
            resize={{ offsetSize: true }}
            camera={{ position: [0, 0.2, 3.75], fov: 38 }}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
            aria-label={`Interactive 3D viewer for ${weaponName}`}
          >
            <ambientLight intensity={activePreset.ambient} />
            <hemisphereLight args={["#dbeafe", "#0f172a", 0.65]} />
            <directionalLight
              position={[3.5, 5, 4]}
              intensity={activePreset.keyIntensity}
              color={activePreset.keyColor}
              castShadow
              shadow-mapSize={[512, 512]}
            />
            <directionalLight
              position={[-4, 2, -2]}
              intensity={activePreset.fillIntensity}
              color={activePreset.fillColor}
            />
            <pointLight
              position={[0, -1.5, 2.5]}
              intensity={activePreset.rimIntensity}
              color={activePreset.rimColor}
              distance={8}
            />

            <LoadedWeaponMesh
              url={activeUrl}
              format={activeFormat}
              wireframe={wireframe}
              scaleOverride={manifestEntry?.scale ?? 1}
              rotationOverride={manifestEntry?.rotation ?? [0, 0, 0]}
              yOffset={manifestEntry?.yOffset ?? 0}
              onStatusChange={setLoadStatus}
            />

            {/* Subtle glowing rarity pedestal ring */}
            <mesh position={[0, -1.32, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.68, 0.74, 48]} />
              <meshBasicMaterial color={accent} transparent opacity={0.45} side={THREE.DoubleSide} />
            </mesh>

            <Sparkles
              count={22}
              scale={[2.6, 2.6, 2.6]}
              size={1.6}
              speed={0.35}
              opacity={0.45}
              color={accent}
            />

            <ContactShadows
              position={[0, -1.33, 0]}
              opacity={0.55}
              scale={4.5}
              blur={2.2}
              far={2.5}
              color="#020617"
            />

            <OrbitControls
              ref={controlsRef}
              makeDefault
              enableDamping
              dampingFactor={0.08}
              enableZoom
              enableRotate
              touches={{
                ONE: THREE.TOUCH.ROTATE,
                TWO: THREE.TOUCH.DOLLY_ROTATE,
              }}
              autoRotate={autoRotate}
              autoRotateSpeed={1.6}
              minDistance={1.15}
              maxDistance={7.5}
            />
            <CameraRig controlsRef={controlsRef} resetTrigger={resetTrigger} />
          </Canvas>
        </WebGLErrorBoundary>
      )}

      {/* Drag-and-drop highlight overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-20 bg-[#070d19]/85 border-2 border-dashed border-gold-400 flex flex-col items-center justify-center gap-1.5 pointer-events-none">
          <Upload className="w-6 h-6 text-gold-400" />
          <p className="text-xs font-semibold text-gold-300">Drop .glb / .gltf / .fbx weapon model</p>
        </div>
      )}

      {/* Loading skeleton pill */}
      {loadStatus.state === "loading" && !showFallback && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#070d19]/55 backdrop-blur-[2px] pointer-events-none">
          <span className="text-xs font-medium bg-[#070d19]/90 border border-gold-500/40 text-gold-300 px-3 py-1.5 rounded-full animate-pulse">
            Loading 3D mesh…
          </span>
        </div>
      )}

      {/* Bottom Action Bar (shown when viewing an active 3D model) */}
      {!showFallback && (
        <div className="absolute bottom-2 left-2 right-2 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <span className="text-[10px] text-muted-foreground/90 bg-[#070d19]/80 backdrop-blur-md px-2 py-0.5 rounded border border-border/50">
            Drag / touch to orbit · Scroll / pinch to zoom
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="pointer-events-auto inline-flex items-center gap-1 text-[10px] font-medium text-gold-300 hover:text-gold-200 bg-[#070d19]/85 hover:bg-[#1C3154]/90 border border-[#D7B66D]/40 px-2 py-0.5 rounded transition-colors"
            title="Load a local .glb, .gltf, or .fbx weapon model"
          >
            <Upload className="w-3 h-3" />
            Load .glb / .fbx
          </button>
        </div>
      )}
    </div>
  );
}

export default Weapon3DViewer;
