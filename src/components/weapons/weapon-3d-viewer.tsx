import * as React from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Float, OrbitControls, Sparkles } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Box,
  Grid3X3,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { WeaponModelEntry } from "@/lib/weapons/weapon-3d-manifest";

export interface Weapon3DViewerProps {
  weaponId: string;
  weaponName: string;
  weaponType: string;
  rarity: number;
  manifestEntry: WeaponModelEntry | null;
  expanded?: boolean;
  onToggleExpand?: () => void;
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

/** Loads, centers, normalizes, and disposes a GLB, GLTF, or FBX weapon model cleanly. */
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
    onStatusChange({ state: "loading" });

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
        message: err instanceof Error ? err.message : "Failed to parse 3D model (.glb/.gltf/.fbx).",
      });
    }

    if (format === "fbx") {
      const loader = new FBXLoader();
      loader.load(url, (fbx) => finalizeRoot(fbx), undefined, handleErr);
    } else {
      const loader = new GLTFLoader();
      loader.load(url, (gltf) => finalizeRoot(gltf.scene), undefined, handleErr);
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

  // Dispose geometries & cloned materials on unmount / URL change
  React.useEffect(() => {
    return () => {
      if (!group) return;
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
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

/** Procedural interactive 3D weapon silhouette shown before a GIAssetLib .glb is loaded. */
function ProceduralWeaponSilhouette({
  weaponType,
  rarity,
  wireframe,
}: {
  weaponType: string;
  rarity: number;
  wireframe: boolean;
}) {
  const accent = getRarityAccent(rarity);
  const type = weaponType.toLowerCase();
  const groupRef = React.useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (groupRef.current && type.includes("catalyst")) {
      groupRef.current.rotation.y += delta * 0.35;
    }
  });

  const bladeMat = (
    <meshStandardMaterial
      color="#e2e8f0"
      metalness={0.85}
      roughness={0.22}
      emissive={accent}
      emissiveIntensity={0.18}
      wireframe={wireframe}
    />
  );

  const trimMat = (
    <meshStandardMaterial
      color={accent}
      metalness={0.9}
      roughness={0.2}
      emissive={accent}
      emissiveIntensity={0.35}
      wireframe={wireframe}
    />
  );

  const gripMat = (
    <meshStandardMaterial
      color="#1e293b"
      metalness={0.35}
      roughness={0.65}
      wireframe={wireframe}
    />
  );

  return (
    <Float speed={1.6} rotationIntensity={0.14} floatIntensity={0.3}>
      <group ref={groupRef} rotation={[0, 0, type.includes("catalyst") ? 0 : -0.32]}>
        {type.includes("polearm") ? (
          <>
            {/* Polearm shaft */}
            <mesh position={[0, -0.15, 0]} castShadow>
              <cylinderGeometry args={[0.032, 0.036, 1.95, 16]} />
              {gripMat}
            </mesh>
            {/* Collar */}
            <mesh position={[0, 0.78, 0]} castShadow>
              <cylinderGeometry args={[0.075, 0.055, 0.16, 8]} />
              {trimMat}
            </mesh>
            {/* Spear blade */}
            <mesh position={[0, 1.15, 0]} scale={[1, 1, 0.32]} castShadow>
              <coneGeometry args={[0.14, 0.66, 4]} />
              {bladeMat}
            </mesh>
            {/* Pommel */}
            <mesh position={[0, -1.16, 0]} castShadow>
              <octahedronGeometry args={[0.07]} />
              {trimMat}
            </mesh>
          </>
        ) : type.includes("claymore") ? (
          <>
            {/* Broad claymore blade */}
            <mesh position={[0, 0.36, 0]} castShadow>
              <boxGeometry args={[0.24, 1.48, 0.045]} />
              {bladeMat}
            </mesh>
            <mesh position={[0, 1.24, 0]} scale={[1, 1, 0.25]} castShadow>
              <coneGeometry args={[0.17, 0.32, 4]} />
              {bladeMat}
            </mesh>
            {/* Crossguard */}
            <mesh position={[0, -0.4, 0]} castShadow>
              <boxGeometry args={[0.56, 0.1, 0.1]} />
              {trimMat}
            </mesh>
            {/* Grip */}
            <mesh position={[0, -0.72, 0]} castShadow>
              <cylinderGeometry args={[0.042, 0.042, 0.56, 12]} />
              {gripMat}
            </mesh>
            <mesh position={[0, -1.04, 0]} castShadow>
              <octahedronGeometry args={[0.09]} />
              {trimMat}
            </mesh>
          </>
        ) : type.includes("bow") ? (
          <>
            {/* Curved bow limbs */}
            <mesh position={[-0.1, 0, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
              <torusGeometry args={[0.92, 0.042, 12, 36, Math.PI * 1.15]} />
              {trimMat}
            </mesh>
            {/* Grip center */}
            <mesh position={[0.82, 0, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.28, 12]} />
              {gripMat}
            </mesh>
            {/* Glowing bowstring */}
            <mesh position={[-0.3, 0, 0]}>
              <cylinderGeometry args={[0.008, 0.008, 1.75, 8]} />
              <meshStandardMaterial
                color={accent}
                emissive={accent}
                emissiveIntensity={1.2}
                wireframe={wireframe}
              />
            </mesh>
          </>
        ) : type.includes("catalyst") ? (
          <>
            {/* Orbiting arcane core & rings */}
            <mesh castShadow>
              <octahedronGeometry args={[0.42]} />
              {bladeMat}
            </mesh>
            <mesh rotation={[Math.PI / 3, 0.4, 0]}>
              <torusGeometry args={[0.72, 0.028, 14, 48]} />
              {trimMat}
            </mesh>
            <mesh rotation={[-Math.PI / 3, -0.4, Math.PI / 4]}>
              <torusGeometry args={[0.88, 0.02, 12, 48]} />
              {trimMat}
            </mesh>
          </>
        ) : (
          <>
            {/* Default: Sword */}
            <mesh position={[0, 0.34, 0]} castShadow>
              <boxGeometry args={[0.13, 1.38, 0.032]} />
              {bladeMat}
            </mesh>
            <mesh position={[0, 1.15, 0]} scale={[1, 1, 0.28]} castShadow>
              <coneGeometry args={[0.095, 0.28, 4]} />
              {bladeMat}
            </mesh>
            <mesh position={[0, -0.36, 0]} castShadow>
              <boxGeometry args={[0.44, 0.075, 0.085]} />
              {trimMat}
            </mesh>
            <mesh position={[0, -0.62, 0]} castShadow>
              <cylinderGeometry args={[0.032, 0.032, 0.46, 12]} />
              {gripMat}
            </mesh>
            <mesh position={[0, -0.88, 0]} castShadow>
              <octahedronGeometry args={[0.07]} />
              {trimMat}
            </mesh>
          </>
        )}
      </group>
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

class WebGLErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-4 text-center space-y-2">
          <Box className="w-8 h-8 text-amber-400/70" />
          <p className="text-xs font-semibold text-foreground">WebGL 3D context unavailable</p>
          <p className="text-[11px] text-muted-foreground">
            Switch back to 2D Art or enable hardware acceleration in your browser.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Weapon3DViewer({
  weaponName,
  weaponType,
  rarity,
  manifestEntry,
  expanded = false,
  onToggleExpand,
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

  const activeUrl = localModel?.url ?? manifestEntry?.url ?? null;
  const activeFileName = localModel?.fileName ?? manifestEntry?.fileName ?? manifestEntry?.url ?? "";
  const activeFormat: "gltf" | "fbx" = /\.fbx$/i.test(activeFileName) ? "fbx" : "gltf";
  const activePreset = LIGHTING_PRESETS[lighting];
  const accent = getRarityAccent(rarity);

  function acceptModelFile(file: File | undefined) {
    if (!file) return;
    if (!/\.(glb|gltf|fbx)$/i.test(file.name)) {
      setLoadStatus({
        state: "error",
        message: "Please drop a .glb, .gltf, or .fbx file exported from AnimeStudio / Blender / Sketchfab.",
      });
      return;
    }
    if (localModel?.url) URL.revokeObjectURL(localModel.url);
    const objectUrl = URL.createObjectURL(file);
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

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`relative w-full rounded-xl border border-[#D7B66D]/35 bg-[radial-gradient(ellipse_at_center,_rgba(28,49,84,0.75)_0%,_rgba(12,21,42,0.94)_65%,_rgba(7,13,25,1)_100%)] overflow-hidden select-none transition-all ${
        expanded ? "h-[460px] sm:h-[520px]" : "h-[240px]"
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
        <div className="pointer-events-auto flex items-center gap-1 bg-[#070d19]/75 backdrop-blur-md border border-border/70 rounded-md px-2 py-1">
          <Box className="w-3 h-3 text-gold-500 shrink-0" />
          <span className="text-[10px] font-medium text-foreground truncate max-w-[130px] sm:max-w-[180px]">
            {localModel
              ? localModel.fileName
              : manifestEntry
                ? manifestEntry.fileName ?? `${weaponName}.glb`
                : "3D Stage Preview"}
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

        <div className="pointer-events-auto flex items-center gap-1 bg-[#070d19]/75 backdrop-blur-md border border-border/70 rounded-md p-0.5">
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
      </div>

      {/* Three.js / React Three Fiber Canvas (offsetSize avoids CSS zoom double-scaling) */}
      <WebGLErrorBoundary>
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

          {activeUrl ? (
            <LoadedWeaponMesh
              url={activeUrl}
              format={activeFormat}
              wireframe={wireframe}
              scaleOverride={manifestEntry?.scale ?? 1}
              rotationOverride={manifestEntry?.rotation ?? [0, 0, 0]}
              yOffset={manifestEntry?.yOffset ?? 0}
              onStatusChange={setLoadStatus}
            />
          ) : (
            <ProceduralWeaponSilhouette
              weaponType={weaponType}
              rarity={rarity}
              wireframe={wireframe}
            />
          )}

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
            autoRotate={autoRotate}
            autoRotateSpeed={1.6}
            minDistance={1.15}
            maxDistance={7.5}
          />
          <CameraRig controlsRef={controlsRef} resetTrigger={resetTrigger} />
        </Canvas>
      </WebGLErrorBoundary>

      {/* Drag-and-drop highlight overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-20 bg-[#070d19]/85 border-2 border-dashed border-gold-400 flex flex-col items-center justify-center gap-1.5 pointer-events-none">
          <Upload className="w-6 h-6 text-gold-400" />
          <p className="text-xs font-semibold text-gold-300">Drop .glb / .gltf / .fbx weapon model</p>
        </div>
      )}

      {/* Loading / Error pill */}
      {loadStatus.state === "loading" && (
        <div className="absolute inset-x-0 bottom-10 z-10 flex justify-center pointer-events-none">
          <span className="text-[11px] bg-[#070d19]/85 border border-gold-500/30 text-gold-300 px-2.5 py-1 rounded-full">
            Loading 3D mesh…
          </span>
        </div>
      )}
      {loadStatus.state === "error" && (
        <div className="absolute inset-x-2 bottom-10 z-10 flex justify-center">
          <span className="text-[11px] bg-rose-950/90 border border-rose-500/40 text-rose-200 px-2.5 py-1 rounded-md text-center">
            {loadStatus.message}
          </span>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="absolute bottom-2 left-2 right-2 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span className="text-[10px] text-muted-foreground/90 bg-[#070d19]/75 backdrop-blur-md px-2 py-0.5 rounded border border-border/50">
          Drag to orbit · Scroll to zoom
        </span>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="pointer-events-auto inline-flex items-center gap-1 text-[10px] font-medium text-gold-300 hover:text-gold-200 bg-[#070d19]/85 hover:bg-[#1C3154]/90 border border-[#D7B66D]/40 px-2 py-0.5 rounded transition-colors"
          title="Load a local .glb, .gltf, or .fbx weapon model from AnimeStudio, Blender, or Sketchfab"
        >
          <Upload className="w-3 h-3" />
          Load .glb / .fbx
        </button>
      </div>
    </div>
  );
}

export default Weapon3DViewer;
