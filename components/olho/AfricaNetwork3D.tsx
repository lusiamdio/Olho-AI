import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { AFRICA_OUTLINE, MADAGASCAR_OUTLINE, AFRICAN_HUBS, LonLat } from './GeoData';
import { useTheme, Theme } from '../../contexts/ThemeContext';
import ScrollReveal from './ScrollReveal';

export type AfricaRegion = 'North Africa' | 'West Africa' | 'East Africa' | 'Central Africa' | 'Southern Africa';

interface AfricaNetwork3DProps {
  activeRegion: AfricaRegion;
  onSelectRegion: (region: AfricaRegion) => void;
}

const REGION_METADATA: Record<AfricaRegion, { center: [number, number]; countries: number; summary: string; hubs: string[] }> = {
  'North Africa': {
    center: [10, 27],
    countries: 6,
    summary: 'Connecting Mediterranean and Saharan commercial corridors across Arabic, Darija, Amazigh, and French business ecosystems.',
    hubs: ['Cairo', 'Casablanca', 'Algiers', 'Tunis'],
  },
  'West Africa': {
    center: [-3, 10],
    countries: 15,
    summary: 'Navigating dense linguistic diversity across ECOWAS markets—from Lagos and Accra to Dakar and Abidjan.',
    hubs: ['Lagos', 'Accra', 'Dakar', 'Abidjan'],
  },
  'East Africa': {
    center: [37, 2],
    countries: 14,
    summary: 'Powering Swahili, Amharic, Oromo, and Cushitic intelligence across East African trade and mobile innovation hubs.',
    hubs: ['Nairobi', 'Addis Ababa', 'Kampala', 'Dar es Salaam'],
  },
  'Central Africa': {
    center: [18, 1],
    countries: 9,
    summary: 'Bridging Francophone, Lusophone, and Bantu-speaking networks across the Congo Basin and Gulf of Guinea.',
    hubs: ['Kinshasa', 'Douala', 'Libreville', 'Brazzaville'],
  },
  'Southern Africa': {
    center: [22, -21],
    countries: 10,
    summary: 'Supporting financial, industrial, and multilingual consumer engagement across SADC economies from Johannesburg to Luanda.',
    hubs: ['Johannesburg', 'Luanda', 'Cape Town', 'Maputo'],
  },
};

function lonLatToMapPlane([lon, lat]: LonLat): [number, number] {
  const x = (lon - 17) * 0.082;
  const z = -(lat - 1) * 0.082;
  return [x, z];
}

function pointInPolygon(x: number, y: number, poly: LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

const AfricaNetwork3D: React.FC<AfricaNetwork3DProps> = ({ activeRegion, onSelectRegion }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const activeRegionRef = useRef<AfricaRegion>(activeRegion);
  const { theme } = useTheme();
  const themeRef = useRef<Theme>(theme);
  const [webglFailed, setWebglFailed] = useState(false);

  const sceneRefs = useRef<{
    plateMat: THREE.MeshStandardMaterial;
    outlineMat: THREE.LineBasicMaterial;
    dotMat: THREE.MeshBasicMaterial;
    pulseMat: THREE.MeshBasicMaterial;
    hemiLight: THREE.HemisphereLight;
    arcMats: THREE.LineBasicMaterial[];
  } | null>(null);

  useEffect(() => {
    activeRegionRef.current = activeRegion;
  }, [activeRegion]);

  useEffect(() => {
    themeRef.current = theme;
    const refs = sceneRefs.current;
    if (!refs) return;
    const isDark = theme === 'dark';

    refs.plateMat.color.setHex(isDark ? 0x202526 : 0x7c6236);
    refs.plateMat.emissive.setHex(isDark ? 0x262119 : 0x896a39);
    refs.plateMat.emissiveIntensity = isDark ? 0.55 : 0.25;

    refs.outlineMat.color.setHex(isDark ? 0xddbb82 : 0x896a39);
    refs.dotMat.color.setHex(isDark ? 0xc9a66b : 0xb5aea0);
    refs.pulseMat.color.setHex(isDark ? 0xddbb82 : 0x7c6236);

    refs.hemiLight.color.setHex(isDark ? 0xddbb82 : 0xf2efe8);
    refs.hemiLight.groundColor.setHex(isDark ? 0x171b1c : 0xa39783);

    refs.arcMats.forEach((m) => {
      m.color.setHex(isDark ? 0xc9a66b : 0x896a39);
      m.opacity = isDark ? 0.42 : 0.48;
    });
  }, [theme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isDarkInit = themeRef.current === 'dark';

    const probeResult = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return { supported: false, isSoftwareGl: true };
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return { supported: true, isSoftwareGl: isSoftware };
      } catch {
        return { supported: false, isSoftwareGl: true };
      }
    })();

    if (!probeResult.supported) {
      setWebglFailed(true);
      return;
    }

    const isSoftwareGl = probeResult.isSoftwareGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const canvas = renderer.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 520;
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 6.2, 6.6);
    camera.lookAt(0, 0, 0);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const shape = new THREE.Shape();
    AFRICA_OUTLINE.forEach((pt, idx) => {
      const [px, pz] = lonLatToMapPlane(pt);
      if (idx === 0) shape.moveTo(px, -pz);
      else shape.lineTo(px, -pz);
    });
    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    extrudeGeo.rotateX(-Math.PI / 2);

    const plateMat = new THREE.MeshStandardMaterial({
      color: isDarkInit ? 0x202526 : 0x7c6236,
      emissive: isDarkInit ? 0x262119 : 0x896a39,
      emissiveIntensity: isDarkInit ? 0.55 : 0.25,
      roughness: 0.52,
      metalness: 0.35,
    });
    const africaPlate = new THREE.Mesh(extrudeGeo, plateMat);
    africaPlate.position.y = -0.08;
    rootGroup.add(africaPlate);

    const madShape = new THREE.Shape();
    MADAGASCAR_OUTLINE.forEach((pt, idx) => {
      const [px, pz] = lonLatToMapPlane(pt);
      if (idx === 0) madShape.moveTo(px, -pz);
      else madShape.lineTo(px, -pz);
    });
    const madGeo = new THREE.ExtrudeGeometry(madShape, { depth: 0.12, bevelEnabled: false });
    madGeo.rotateX(-Math.PI / 2);
    const madPlate = new THREE.Mesh(madGeo, plateMat);
    madPlate.position.y = -0.08;
    rootGroup.add(madPlate);

    const outlinePts = AFRICA_OUTLINE.map((pt) => {
      const [px, pz] = lonLatToMapPlane(pt);
      return new THREE.Vector3(px, 0.1, pz);
    });
    const outlineGeo = new THREE.BufferGeometry().setFromPoints(outlinePts);
    const outlineMat = new THREE.LineBasicMaterial({
      color: isDarkInit ? 0xddbb82 : 0x896a39,
      transparent: true,
      opacity: 0.72,
    });
    rootGroup.add(new THREE.Line(outlineGeo, outlineMat));

    const dotPositions: [number, number][] = [];
    for (let lon = -18; lon <= 52; lon += 2.3) {
      for (let lat = -35; lat <= 37; lat += 2.3) {
        if (pointInPolygon(lon, lat, AFRICA_OUTLINE) || pointInPolygon(lon, lat, MADAGASCAR_OUTLINE)) {
          dotPositions.push([lon, lat]);
        }
      }
    }
    const dotGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.04, 6);
    const dotMat = new THREE.MeshBasicMaterial({
      color: isDarkInit ? 0xc9a66b : 0xb5aea0,
      transparent: true,
      opacity: 0.55,
    });
    const dotMesh = new THREE.InstancedMesh(dotGeo, dotMat, dotPositions.length);
    _scale.set(1, 1, 1);
    dotPositions.forEach((pt, idx) => {
      const [px, pz] = lonLatToMapPlane(pt);
      _vA.set(px, 0.11, pz);
      _mat4.compose(_vA, _quat, _scale);
      dotMesh.setMatrixAt(idx, _mat4);
    });
    dotMesh.instanceMatrix.needsUpdate = true;
    dotMesh.computeBoundingSphere();
    rootGroup.add(dotMesh);

    const beaconGeo = new THREE.SphereGeometry(0.085, 16, 16);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const beacons = new THREE.InstancedMesh(beaconGeo, beaconMat, AFRICAN_HUBS.length);
    beacons.frustumCulled = false;

    const cyanColor = new THREE.Color(0xddbb82);
    const dimBlueColor = new THREE.Color(0x896a39);

    AFRICAN_HUBS.forEach((hub, idx) => {
      const [px, pz] = lonLatToMapPlane([hub.lon, hub.lat]);
      _vA.set(px, 0.16, pz);
      _mat4.compose(_vA, _quat, _scale);
      beacons.setMatrixAt(idx, _mat4);
      beacons.setColorAt(idx, dimBlueColor);
    });
    beacons.instanceMatrix.needsUpdate = true;
    if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true;
    rootGroup.add(beacons);

    const arcSpecs: { curve: THREE.QuadraticBezierCurve3; phase: number; regions: AfricaRegion[] }[] = [];
    const arcMats: THREE.LineBasicMaterial[] = [];
    for (let i = 0; i < AFRICAN_HUBS.length; i++) {
      const a = AFRICAN_HUBS[i];
      const b = AFRICAN_HUBS[(i + 2) % AFRICAN_HUBS.length];
      const [ax, az] = lonLatToMapPlane([a.lon, a.lat]);
      const [bx, bz] = lonLatToMapPlane([b.lon, b.lat]);
      const p1 = new THREE.Vector3(ax, 0.16, az);
      const p2 = new THREE.Vector3(bx, 0.16, bz);
      const dist = p1.distanceTo(p2);
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      mid.y += 0.45 + dist * 0.25;
      const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
      const arcMat = new THREE.LineBasicMaterial({
        color: isDarkInit ? 0xc9a66b : 0x896a39,
        transparent: true,
        opacity: isDarkInit ? 0.42 : 0.48,
      });
      rootGroup.add(new THREE.Line(arcGeo, arcMat));
      arcMats.push(arcMat);
      arcSpecs.push({
        curve,
        phase: i * 0.13,
        regions: [a.region as AfricaRegion, b.region as AfricaRegion],
      });
    }

    const pulseGeo = new THREE.SphereGeometry(0.045, 8, 8);
    const pulseMat = new THREE.MeshBasicMaterial({ color: isDarkInit ? 0xddbb82 : 0x7c6236 });
    const pulseMesh = new THREE.InstancedMesh(pulseGeo, pulseMat, arcSpecs.length);
    pulseMesh.frustumCulled = false;
    rootGroup.add(pulseMesh);

    const hemiLight = new THREE.HemisphereLight(
      isDarkInit ? 0xddbb82 : 0xf2efe8,
      isDarkInit ? 0x171b1c : 0xa39783,
      0.95
    );
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xf2efe8, 1.3);
    dirLight.position.set(4, 8, 4);
    scene.add(dirLight);

    sceneRefs.current = { plateMat, outlineMat, dotMat, pulseMat, hemiLight, arcMats };

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    let isDisposed = false;
    const clock = new THREE.Clock();
    let targetCamX = 0;
    let targetCamZ = 6.6;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (isDisposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const currentReg = activeRegionRef.current;
      const regCenter = REGION_METADATA[currentReg].center;
      const [rx, rz] = lonLatToMapPlane(regCenter);

      targetCamX = rx * 0.45;
      targetCamZ = 6.2 + rz * 0.28;

      if (!prefersReducedMotion) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 3.2, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 3.2, delta);
        rootGroup.rotation.y = Math.sin(elapsed * 0.25) * 0.08;
      } else {
        camera.position.x = targetCamX;
        camera.position.z = targetCamZ;
      }
      camera.lookAt(rx * 0.25, 0, rz * 0.25);

      AFRICAN_HUBS.forEach((hub, idx) => {
        const [px, pz] = lonLatToMapPlane([hub.lon, hub.lat]);
        const isActive = hub.region === currentReg;
        const s = isActive ? (prefersReducedMotion ? 1.65 : 1.5 + Math.sin(elapsed * 3.5 + idx) * 0.25) : 0.9;
        _vA.set(px, isActive ? 0.24 : 0.15, pz);
        _scale.set(s, s, s);
        _mat4.compose(_vA, _quat, _scale);
        beacons.setMatrixAt(idx, _mat4);
        beacons.setColorAt(idx, isActive ? cyanColor : dimBlueColor);
      });
      beacons.instanceMatrix.needsUpdate = true;
      if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true;

      arcSpecs.forEach((spec, idx) => {
        const t = prefersReducedMotion ? (spec.phase % 1) : ((spec.phase + elapsed * 0.24) % 1);
        spec.curve.getPoint(t, _vB);
        const s = spec.regions.includes(currentReg) ? 1.35 : 0.8;
        _scale.set(s, s, s);
        _mat4.compose(_vB, _quat, _scale);
        pulseMesh.setMatrixAt(idx, _mat4);
      });
      pulseMesh.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      if (prefersReducedMotion) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      isDisposed = true;
      sceneRefs.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', onLost);
      extrudeGeo.dispose();
      madGeo.dispose();
      plateMat.dispose();
      outlineGeo.dispose();
      outlineMat.dispose();
      dotGeo.dispose();
      dotMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      pulseGeo.dispose();
      pulseMat.dispose();
      arcMats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, []);

  const regions: AfricaRegion[] = [
    'North Africa',
    'West Africa',
    'East Africa',
    'Central Africa',
    'Southern Africa',
  ];
  const activeMeta = REGION_METADATA[activeRegion];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
      {/* Left 7 Cols: Transparent Borderless 3D Map Viewport */}
      <div className="lg:col-span-7 relative h-[380px] sm:h-[460px]">
        {webglFailed ? (
          <div className="w-full h-full flex items-center justify-center p-8 text-center">
            <div className="space-y-2">
              <p className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                54 Countries · 5 Regional Networks
              </p>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                {activeRegion}: {activeMeta.hubs.join(' · ')}
              </p>
            </div>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full" aria-label="Interactive 3D map of Africa's five regional intelligence networks" />
        )}
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between text-xs text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular">
          <span>{activeRegion}</span>
          <span>{activeMeta.countries} Countries</span>
        </div>
      </div>

      {/* Right 5 Cols: Open Editorial Region Controls (No borders, no card backgrounds) */}
      <ScrollReveal className="lg:col-span-5 space-y-8">
        <div className="flex flex-wrap gap-3" role="tablist" aria-label="African Regions">
          {regions.map((region) => {
            const selected = region === activeRegion;
            return (
              <button
                key={region}
                role="tab"
                aria-selected={selected}
                onClick={() => onSelectRegion(region)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                {region}
              </button>
            );
          })}
        </div>

        <div className="space-y-5">
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-2xl sm:text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">{activeRegion}</h3>
            <span className="text-xs font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
              {activeMeta.countries} Nations
            </span>
          </div>
          <p className="text-sm sm:text-base text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
            {activeMeta.summary}
          </p>
          <div className="pt-2">
            <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">
              Primary Commercial Nodes
            </p>
            <div className="flex items-center gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0] flex-wrap">
              {activeMeta.hubs.map((hub, idx) => (
                <React.Fragment key={hub}>
                  <span className="text-[#171B1C] dark:text-[#F2EFE8] font-medium">{hub}</span>
                  {idx < activeMeta.hubs.length - 1 && (
                    <span aria-hidden="true" className="text-[#896A39] dark:text-[#C9A66B]">·</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      </ScrollReveal>
    </div>
  );
};

export default AfricaNetwork3D;
