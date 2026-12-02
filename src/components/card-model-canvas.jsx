"use client";

import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

/**
 * Tiny auto-facing WebGL tile for catalog cards.
 *
 * Measures the real geometry Box3 after load, then frames the camera so the
 * model fills the tile regardless of origin/scale. Slow self-rotation, no
 * orbit controls, no shadows — cheap enough that several cards render at once.
 * `onError` lets the parent swap in a static thumbnail fallback.
 */
function MiniModel({ url, onError }) {
  const groupRef = useRef(null);
  const camera = useThree((s) => s.camera);
  const { scene } = useGLTF(url, true);
  const object = useMemo(() => scene.clone(true), [scene]);

  // eslint-disable-next-line react-hooks/immutability -- mutating THREE camera is the library API
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    let box;
    try {
      box = new THREE.Box3().setFromObject(group);
    } catch {
      onError?.();
      return;
    }
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    // Slight breathing room beyond a perfect fit.
    const dist = ((maxDim * 0.9) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.15;
    /* eslint-disable react-hooks/immutability */
    camera.position.set(center.x, center.y, center.z + dist);
    camera.near = Math.max(dist / 100, 0.001);
    camera.far = Math.max(dist * 10, 10);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    /* eslint-enable react-hooks/immutability */
  }, [object, camera, onError]);

  useFrame((_, delta) => {
    if (groupRef.current) groupRef.current.rotation.y += delta * 0.35;
  });

  return (
    <group ref={groupRef}>
      <primitive object={object} />
    </group>
  );
}

export function CardModelCanvas({ url, onError }) {
  return (
    <Canvas
      dpr={[0.5, 1]}
      gl={{ antialias: false, alpha: true, preserveDrawingBuffer: true }}
      frameloop="always"
      camera={{ position: [0, 0, 2.5], fov: 40, near: 0.01, far: 100 }}
      style={{ position: "absolute", inset: 0 }}
    >
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 8, 4]} intensity={1.4} />
      <directionalLight position={[-4, 3, -4]} intensity={0.35} color="#9ab3f5" />
      <Suspense fallback={null}>
        <MiniModel url={url} onError={onError} />
      </Suspense>
    </Canvas>
  );
}