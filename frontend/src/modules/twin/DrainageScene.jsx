import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { getRiskColor } from '../../utils/constants.js';

// Horizontal and vertical scale factors keep coordinates compact for Three.js camera precision
// while making gentle gravity drainage slopes clearly visible in 3D.
const H_SCALE = 0.04;
const V_SCALE = 0.65;

function toSceneVec(pos) {
  return new THREE.Vector3(pos.x * H_SCALE, pos.y * V_SCALE, pos.z * H_SCALE);
}

function getEffectiveStyle(item, previewMap, viewMode) {
  const key = `${item.entityType}:${item.id}`;
  const change = viewMode === 'after' && previewMap ? previewMap.get(key) : null;

  if (change) {
    return {
      level: change.after_level,
      score: change.after_score,
      color: getRiskColor(change.after_level),
      reconnected: Boolean(change.reconnected),
      changed: true,
      isBlocked: false,
    };
  }

  return {
    level: item.risk_level,
    score: item.risk_score,
    color: item.node_type === 'outfall' ? '#14b8a6' : getRiskColor(item.risk_level),
    reconnected: false,
    changed: false,
    isBlocked: item.status === 'blocked',
  };
}

function CameraController({ targetPreset, controlsRef }) {
  const { camera } = useThree();
  const goalPos = useRef(null);
  const goalLook = useRef(null);

  useEffect(() => {
    if (!targetPreset) return;
    goalPos.current = new THREE.Vector3(...targetPreset.position);
    goalLook.current = new THREE.Vector3(...targetPreset.target);
  }, [targetPreset]);

  useFrame((_, delta) => {
    if (!goalPos.current || !goalLook.current || !controlsRef.current) return;
    const step = Math.min(1, delta * 5.5);
    camera.position.lerp(goalPos.current, step);
    controlsRef.current.target.lerp(goalLook.current, step);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goalPos.current) < 0.25 &&
      controlsRef.current.target.distanceTo(goalLook.current) < 0.25
    ) {
      goalPos.current = null;
      goalLook.current = null;
    }
  });

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return undefined;
    const cancelTransition = () => {
      goalPos.current = null;
      goalLook.current = null;
    };
    controls.addEventListener('start', cancelTransition);
    return () => controls.removeEventListener('start', cancelTransition);
  }, [controlsRef]);

  return null;
}

function NodeMesh({
  node,
  style,
  isSelected,
  isHovered,
  showGround,
  onSelect,
  onHover,
}) {
  const pos = useMemo(() => toSceneVec(node.position), [node.position]);
  const groundY = node.ground_y * V_SCALE;
  const riserHeight = Math.max(0.5, groundY - pos.y);
  const isOutfall = node.node_type === 'outfall';
  const isPump = node.node_type === 'pump_station';
  const isJunction = node.node_type === 'junction';

  const baseRadius = isOutfall ? 1.05 : isPump ? 0.9 : isJunction ? 0.78 : 0.56;
  const ringRef = useRef();

  useFrame((state) => {
    if (ringRef.current && (style.isBlocked || isSelected || style.reconnected)) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 3.2) * 0.14;
      ringRef.current.scale.set(pulse, pulse, 1);
    }
  });

  const handleOver = (e) => {
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
    onHover({ type: 'node', item: node, position: [pos.x, pos.y + riserHeight + 1.4, pos.z] });
  };

  const handleOut = (e) => {
    e.stopPropagation();
    document.body.style.cursor = 'auto';
    onHover(null);
  };

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect({ type: 'node', id: node.id });
  };

  return (
    <group position={[pos.x, pos.y, pos.z]}>
      {/* Vertical shaft riser connecting subsurface invert up to ground level */}
      {showGround && (
        <mesh position={[0, riserHeight / 2, 0]} onClick={handleClick} onPointerOver={handleOver} onPointerOut={handleOut}>
          <cylinderGeometry args={[0.14, 0.16, riserHeight, 8]} />
          <meshStandardMaterial color="#334155" transparent opacity={0.65} roughness={0.8} />
        </mesh>
      )}

      {/* Ground collar marker */}
      {showGround && (
        <mesh position={[0, riserHeight, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.25, 0.45, 12]} />
          <meshBasicMaterial color={isOutfall ? '#2dd4bf' : style.color} side={THREE.DoubleSide} transparent opacity={0.65} />
        </mesh>
      )}

      {/* Primary node body */}
      <mesh onClick={handleClick} onPointerOver={handleOver} onPointerOut={handleOut}>
        {isOutfall ? (
          <cylinderGeometry args={[baseRadius, baseRadius * 1.15, 0.9, 6]} />
        ) : isPump ? (
          <boxGeometry args={[baseRadius * 1.4, 1.0, baseRadius * 1.4]} />
        ) : (
          <cylinderGeometry args={[baseRadius, baseRadius, isJunction ? 0.95 : 0.72, 16]} />
        )}
        <meshStandardMaterial
          color={style.color}
          emissive={isSelected || isHovered || style.isBlocked ? style.color : '#000000'}
          emissiveIntensity={isSelected ? 0.65 : isHovered ? 0.45 : style.isBlocked ? 0.35 : 0.1}
          roughness={0.35}
          metalness={0.25}
        />
      </mesh>

      {/* Selection / blocked / reconnected pulse halo */}
      {(isSelected || style.isBlocked || style.reconnected) && (
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.55, 0]}>
          <ringGeometry args={[baseRadius * 1.25, baseRadius * 1.65, 24]} />
          <meshBasicMaterial
            color={isSelected ? '#ffffff' : style.reconnected ? '#34d399' : '#ef4444'}
            side={THREE.DoubleSide}
            transparent
            opacity={0.9}
          />
        </mesh>
      )}

      {/* Always show concise labels for outfalls only to keep viewport clean */}
      {isOutfall && (
        <Html position={[0, riserHeight + 1.5, 0]} center distanceFactor={65} style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded border border-teal-400/50 bg-[#060a12]/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-300">
            {node.code} · OUTFALL
          </div>
        </Html>
      )}
    </group>
  );
}

function PipeMesh({
  edge,
  style,
  isSelected,
  isHovered,
  showFlow,
  onSelect,
  onHover,
}) {
  const { start, end, midpoint, quaternion, length, radius } = useMemo(() => {
    const s = toSceneVec(edge.start);
    const e = toSceneVec(edge.end);
    const dir = new THREE.Vector3().subVectors(e, s);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(s, e).multiplyScalar(0.5);
    const q = new THREE.Quaternion();
    if (len > 0.001) {
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    }
    const r = Math.min(0.46, Math.max(0.16, edge.radius_m * 0.16));
    return { start: s, end: e, midpoint: mid, quaternion: q, length: len, radius: r };
  }, [edge.start, edge.end, edge.radius_m]);

  const flowBeadRef = useRef();
  const blockedMarkerRef = useRef();

  useFrame((state) => {
    if (flowBeadRef.current && showFlow && !style.isBlocked) {
      const t = (state.clock.elapsedTime * 0.28 + edge.id * 0.17) % 1;
      flowBeadRef.current.position.lerpVectors(start, end, t);
    }
    if (blockedMarkerRef.current && style.isBlocked) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.18;
      blockedMarkerRef.current.scale.set(s, s, s);
    }
  });

  const handleOver = (e) => {
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
    onHover({ type: 'edge', item: edge, position: [midpoint.x, midpoint.y + 1.5, midpoint.z] });
  };

  const handleOut = (e) => {
    e.stopPropagation();
    document.body.style.cursor = 'auto';
    onHover(null);
  };

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect({ type: 'edge', id: edge.id });
  };

  return (
    <group>
      <mesh
        position={midpoint}
        quaternion={quaternion}
        onClick={handleClick}
        onPointerOver={handleOver}
        onPointerOut={handleOut}
      >
        <cylinderGeometry args={[radius, radius, length, 10]} />
        <meshStandardMaterial
          color={isSelected ? '#38bdf8' : style.color}
          emissive={
            isSelected
              ? '#38bdf8'
              : style.isBlocked
                ? '#ef4444'
                : style.changed
                  ? style.color
                  : '#000000'
          }
          emissiveIntensity={isSelected ? 0.55 : style.isBlocked ? 0.45 : isHovered ? 0.3 : 0.08}
          roughness={0.42}
          metalness={0.22}
          transparent
          opacity={style.isBlocked ? 1 : 0.9}
        />
      </mesh>

      {/* Blocked segment indicator */}
      {style.isBlocked && (
        <mesh
          ref={blockedMarkerRef}
          position={midpoint}
          onClick={handleClick}
          onPointerOver={handleOver}
          onPointerOut={handleOut}
        >
          <octahedronGeometry args={[0.78, 0]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.65} />
        </mesh>
      )}

      {/* Lightweight illustrative downstream direction marker (not hydraulic simulation) */}
      {showFlow && !style.isBlocked && (
        <mesh ref={flowBeadRef}>
          <sphereGeometry args={[Math.max(0.16, radius * 0.68), 8, 8]} />
          <meshBasicMaterial color={style.reconnected ? '#34d399' : '#bae6fd'} />
        </mesh>
      )}
    </group>
  );
}

export default function DrainageScene({
  sceneData,
  selection,
  hovered,
  onSelect,
  onHover,
  showGround,
  showFlow,
  viewMode,
  previewMap,
  targetPreset,
}) {
  const controlsRef = useRef();

  const avgGroundY = useMemo(() => {
    if (!sceneData?.nodes?.length) return 6;
    return (
      (sceneData.nodes.reduce((sum, n) => sum + n.ground_y, 0) / sceneData.nodes.length) *
      V_SCALE
    );
  }, [sceneData]);

  const initialTarget = targetPreset?.target || [0, 4, 0];

  return (
    <Canvas
      camera={{ position: [42, 34, 48], fov: 44, near: 0.5, far: 450 }}
      dpr={[1, 2]}
      onPointerMissed={() => onSelect(null)}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
        });
      }}
      className="h-full w-full"
    >
      <color attach="background" args={['#060b14']} />
      <fog attach="fog" args={['#060b14', 95, 240]} />

      <ambientLight intensity={0.65} />
      <directionalLight position={[45, 70, 35]} intensity={1.05} color="#f8fafc" />
      <directionalLight position={[-40, 30, -35]} intensity={0.4} color="#38bdf8" />

      {/* Ground reference grid */}
      {showGround && (
        <group position={[0, avgGroundY, 0]}>
          <Grid
            args={[110, 110]}
            cellSize={5}
            cellThickness={0.5}
            cellColor="#1e293b"
            sectionSize={20}
            sectionThickness={1}
            sectionColor="#334155"
            fadeDistance={125}
            fadeStrength={1.2}
          />
        </group>
      )}

      {/* Pipes */}
      {sceneData.edges.map((edge) => {
        const style = getEffectiveStyle({ ...edge, entityType: 'edge' }, previewMap, viewMode);
        return (
          <PipeMesh
            key={edge.id}
            edge={edge}
            style={style}
            isSelected={selection?.type === 'edge' && selection.id === edge.id}
            isHovered={hovered?.type === 'edge' && hovered.item.id === edge.id}
            showFlow={showFlow}
            onSelect={onSelect}
            onHover={onHover}
          />
        );
      })}

      {/* Nodes & Outfalls */}
      {sceneData.nodes.map((node) => {
        const style = getEffectiveStyle({ ...node, entityType: 'node' }, previewMap, viewMode);
        return (
          <NodeMesh
            key={node.id}
            node={node}
            style={style}
            isSelected={selection?.type === 'node' && selection.id === node.id}
            isHovered={hovered?.type === 'node' && hovered.item.id === node.id}
            showGround={showGround}
            onSelect={onSelect}
            onHover={onHover}
          />
        );
      })}

      {/* Hover Tooltip */}
      {hovered && (
        <Html position={hovered.position} center style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded-md border border-command-border bg-[#0b1220]/95 px-2.5 py-1.5 text-[11px] text-slate-100 shadow-xl">
            <div className="font-mono font-semibold text-sky-300">{hovered.item.code}</div>
            <div className="text-[10px] text-slate-300">
              {hovered.type === 'node'
                ? `${hovered.item.node_type.replace('_', ' ')} · Risk ${hovered.item.risk_score}`
                : `${hovered.item.pipe_type.replace('_', ' ')} · Silt ${hovered.item.silt_level_pct}% · Risk ${hovered.item.risk_score}`}
            </div>
          </div>
        </Html>
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={initialTarget}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.49}
        minDistance={8}
        maxDistance={150}
      />
      <CameraController targetPreset={targetPreset} controlsRef={controlsRef} />
    </Canvas>
  );
}
