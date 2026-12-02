"use client";

import { Component, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";

/** Catches GLB load/render failures inside the Canvas (R3F errors bubble here). */
class ViewerErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    // eslint-disable-next-line no-console
    console.error("[AssetViewer] model render failed", error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// NOTE: mutating THREE objects (camera.position.set, controls.target.copy) is
// the library's official API — those are not React state and must not be
// treated as immutable.

/**
 * Auto-framing model viewer.
 *
 * Instead of relying on drei's <Bounds fit> (which needs an explicit viewport
 * `size` and fights <Center> for transform ownership), we measure the actual
 * geometry Box3 after the GLB loads and drive BOTH the camera position and the
 * OrbitControls target from it. This centers every model regardless of its
 * origin, scale or translation — no clipping, no dead space.
 */
function Model({ url, onBounds }) {
  const { scene } = useGLTF(url, true);
  // Clone so remounts/StrictMode never dispose the shared cache entry.
  const object = useMemo(() => scene.clone(true), [scene]);
  const groupRef = useRef(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const box = new THREE.Box3().setFromObject(group);
    if (!box.isEmpty()) onBounds(box.clone());
  }, [object, onBounds]);

  return (
    <group ref={groupRef}>
      <primitive object={object} />
    </group>
  );
}

/** Keeps the camera framed on the measured bounds whenever the model changes. */
function FramedView({ url, children }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const [box, setBox] = useState(null);

  const handleBounds = useCallback((next) => setBox(next), []);

  // Apply the camera/controls frame once we know the true bounds.
  useLayoutEffect(() => {
    /* eslint-disable react-hooks/immutability */
    if (!box) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const radius = maxDim * 0.6;

    // Place the camera so the object fills the viewport with breathing room.
    const dist = radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dir = new THREE.Vector3(1, 0.75, 1.25).normalize();
    camera.position.set(
      center.x + dir.x * dist,
      center.y + dir.y * dist,
      center.z + dir.z * dist,
    );
    camera.near = Math.max(dist / 100, 0.001);
    camera.far = Math.max(dist * 100, 10);
    camera.updateProjectionMatrix();

    if (controls) {
      controls.target.copy(center);
      controls.minDistance = radius * 0.05;
      controls.maxDistance = radius * 25;
      controls.update();
    } else {
      camera.lookAt(center);
    }
    /* eslint-enable react-hooks/immutability */
  }, [box, camera, controls]);

  const shadow = box
    ? (() => {
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        return {
          x: center.x,
          z: center.z,
          y: box.min.y + 0.001,
          scale: Math.max(size.x, size.z) * 3,
        };
      })()
    : null;

  return (
    <>
      <Suspense fallback={null}>{children(handleBounds)}</Suspense>
      {shadow ? (
        <ContactShadows
          position={[shadow.x, shadow.y, shadow.z]}
          opacity={0.4}
          scale={shadow.scale}
          blur={2.5}
          far={Math.max(shadow.scale, 2)}
        />
      ) : null}
    </>
  );
}

/**
 * Three.js live preview — rendered client-only via asset-viewer-lazy.jsx,
 * which owns the next/dynamic(ssr:false) wrapper.
 * `url` must be a public URL to a .glb (PREVIEW or MANUAL_PREVIEW file).
 */
export default function AssetViewer({ url }) {
  useGLTF.preload(url, true);

  return (
    <Canvas
      dpr={[1, 1.75]}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      camera={{ position: [3, 2, 4], fov: 40, near: 0.01, far: 500 }}
      className="!size-full cursor-grab active:cursor-grabbing"
      onCreated={(state) => {
        // eslint-disable-next-line no-console
        console.log("[AssetViewer] canvas created", !!state.gl);
        state.gl.setClearColor("#0b1020", 1);
      }}
      onError={(err) => {
        // eslint-disable-next-line no-console
        console.error("[AssetViewer] canvas error", err);
      }}
    >
      <color attach="background" args={["#0b1020"]} />
      <ambientLight intensity={0.4} />
      <directionalLight position={[6, 10, 6]} intensity={1.4} />
      <directionalLight position={[-6, 4, -6]} intensity={0.4} color="#9ab3f5" />

      {/* key remounts the frame state when the model URL changes */}
        <ViewerErrorBoundary>
          <FramedView key={url} url={url}>
            {(onBounds) => <Model url={url} onBounds={onBounds} />}
          </FramedView>
          <Environment preset="city" />
        </ViewerErrorBoundary>

      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
      />
    </Canvas>
  );
}