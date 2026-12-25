import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AFRICA_OUTLINE, MADAGASCAR_OUTLINE, WORLD_CONTINENTS, AFRICAN_HUBS, GLOBAL_HUBS, LonLat } from './GeoData';
import { useTheme, Theme } from '../../contexts/ThemeContext';

interface HeroGlobeProps {
  variant?: 'hero' | 'closing';
  className?: string;
}

// Reusable pre-allocated vectors outside animation loop (Zero GC discipline)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

function latLonToVec3(lon: number, lat: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  out.x = -radius * Math.sin(phi) * Math.cos(theta);
  out.z = radius * Math.sin(phi) * Math.sin(theta);
  out.y = radius * Math.cos(phi);
  return out;
}

function drawPolygonOnCanvas(
  ctx: CanvasRenderingContext2D,
  coords: LonLat[],
  width: number,
  height: number
) {
  if (coords.length === 0) return;
  ctx.beginPath();
  coords.forEach(([lon, lat], idx) => {
    const x = ((lon + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function createEarthTexturesForTheme(mode: Theme) {
  const width = 2048;
  const height = 1024;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d')!;

  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  if (mode === 'dark') {
    oceanGrad.addColorStop(0, '#131617');
    oceanGrad.addColorStop(0.5, '#171B1C');
    oceanGrad.addColorStop(1, '#131617');
  } else {
    oceanGrad.addColorStop(0, '#E8E2D5');
    oceanGrad.addColorStop(0.5, '#F2EFE8');
    oceanGrad.addColorStop(1, '#E8E2D5');
  }
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle graticule lines
  ctx.strokeStyle = mode === 'dark' ? 'rgba(221, 187, 130, 0.065)' : 'rgba(137, 106, 57, 0.09)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = ((lon + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Other continents
  ctx.fillStyle = mode === 'dark' ? '#242829' : '#D5CBB8';
  ctx.strokeStyle = mode === 'dark' ? 'rgba(201, 166, 107, 0.25)' : 'rgba(137, 106, 57, 0.28)';
  ctx.lineWidth = 1.5;
  WORLD_CONTINENTS.forEach((poly) => {
    drawPolygonOnCanvas(ctx, poly, width, height);
    ctx.fill();
    ctx.stroke();
  });

  // Africa — illuminated champagne gold / bronze highlight
  const africaGrad = ctx.createRadialGradient(
    ((18 + 180) / 360) * width,
    ((90 - 2) / 180) * height,
    30,
    ((18 + 180) / 360) * width,
    ((90 - 2) / 180) * height,
    260
  );
  if (mode === 'dark') {
    africaGrad.addColorStop(0, '#5E4B2D');
    africaGrad.addColorStop(0.65, '#3E3321');
    africaGrad.addColorStop(1, '#29241B');
  } else {
    africaGrad.addColorStop(0, '#896A39');
    africaGrad.addColorStop(0.65, '#7C6236');
    africaGrad.addColorStop(1, '#5C4827');
  }

  ctx.fillStyle = africaGrad;
  ctx.strokeStyle = mode === 'dark' ? '#DDBB82' : '#7C6236';
  ctx.lineWidth = 2.6;
  drawPolygonOnCanvas(ctx, AFRICA_OUTLINE, width, height);
  ctx.fill();
  ctx.stroke();

  drawPolygonOnCanvas(ctx, MADAGASCAR_OUTLINE, width, height);
  ctx.fill();
  ctx.stroke();

  // Emissive map
  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = width;
  emissiveCanvas.height = height;
  const eCtx = emissiveCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);

  if (mode === 'dark') {
    eCtx.strokeStyle = 'rgba(201, 166, 107, 0.14)';
    eCtx.lineWidth = 1.2;
    WORLD_CONTINENTS.forEach((poly) => {
      drawPolygonOnCanvas(eCtx, poly, width, height);
      eCtx.stroke();
    });
  }

  const eAfricaGrad = eCtx.createRadialGradient(
    ((18 + 180) / 360) * width,
    ((90 - 2) / 180) * height,
    20,
    ((18 + 180) / 360) * width,
    ((90 - 2) / 180) * height,
    270
  );
  if (mode === 'dark') {
    eAfricaGrad.addColorStop(0, 'rgba(221, 187, 130, 0.34)');
    eAfricaGrad.addColorStop(0.6, 'rgba(201, 166, 107, 0.24)');
    eAfricaGrad.addColorStop(1, 'rgba(201, 166, 107, 0.08)');
  } else {
    eAfricaGrad.addColorStop(0, 'rgba(137, 106, 57, 0.22)');
    eAfricaGrad.addColorStop(0.6, 'rgba(124, 98, 54, 0.14)');
    eAfricaGrad.addColorStop(1, 'rgba(137, 106, 57, 0.04)');
  }
  eCtx.fillStyle = eAfricaGrad;
  eCtx.strokeStyle = mode === 'dark' ? '#DDBB82' : '#C9A66B';
  eCtx.lineWidth = 2.6;
  drawPolygonOnCanvas(eCtx, AFRICA_OUTLINE, width, height);
  eCtx.fill();
  eCtx.stroke();

  drawPolygonOnCanvas(eCtx, MADAGASCAR_OUTLINE, width, height);
  eCtx.fill();
  eCtx.stroke();

  eCtx.save();
  drawPolygonOnCanvas(eCtx, AFRICA_OUTLINE, width, height);
  eCtx.clip();
  eCtx.strokeStyle = mode === 'dark' ? 'rgba(221, 187, 130, 0.16)' : 'rgba(242, 239, 232, 0.25)';
  eCtx.lineWidth = 1;
  for (let i = 0; i < AFRICAN_HUBS.length; i++) {
    for (let j = i + 1; j < AFRICAN_HUBS.length; j++) {
      const a = AFRICAN_HUBS[i];
      const b = AFRICAN_HUBS[j];
      eCtx.beginPath();
      eCtx.moveTo(((a.lon + 180) / 360) * width, ((90 - a.lat) / 180) * height);
      eCtx.lineTo(((b.lon + 180) / 360) * width, ((90 - b.lat) / 180) * height);
      eCtx.stroke();
    }
  }
  eCtx.restore();

  const colorTexture = new THREE.CanvasTexture(colorCanvas);
  colorTexture.colorSpace = THREE.SRGBColorSpace;

  const emissiveTexture = new THREE.CanvasTexture(emissiveCanvas);
  emissiveTexture.colorSpace = THREE.SRGBColorSpace;

  return { colorTexture, emissiveTexture };
}

const HeroGlobe: React.FC<HeroGlobeProps> = ({ variant = 'hero', className = '' }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const { theme } = useTheme();
  const themeRef = useRef<Theme>(theme);

  const sceneRefs = useRef<{
    earthMat: THREE.MeshStandardMaterial;
    cageMat: THREE.MeshBasicMaterial;
    atmosMat: THREE.ShaderMaterial;
    starMat: THREE.PointsMaterial;
    packetMat: THREE.MeshBasicMaterial;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    arcMaterials: { mat: THREE.LineBasicMaterial; isIntra: boolean }[];
    ringMaterials: THREE.MeshBasicMaterial[];
    darkTextures: { colorTexture: THREE.CanvasTexture; emissiveTexture: THREE.CanvasTexture };
    lightTextures: { colorTexture: THREE.CanvasTexture; emissiveTexture: THREE.CanvasTexture };
  } | null>(null);

  useEffect(() => {
    themeRef.current = theme;
    const refs = sceneRefs.current;
    if (!refs) return;

    const isDark = theme === 'dark';
    const tex = isDark ? refs.darkTextures : refs.lightTextures;

    refs.earthMat.map = tex.colorTexture;
    refs.earthMat.emissiveMap = tex.emissiveTexture;
    refs.earthMat.emissiveIntensity = isDark ? 1.05 : 0.45;
    refs.earthMat.roughness = isDark ? 0.68 : 0.52;
    refs.earthMat.needsUpdate = true;

    refs.cageMat.color.setHex(isDark ? 0xc9a66b : 0x896a39);
    refs.cageMat.opacity = isDark ? 0.06 : 0.09;

    refs.atmosMat.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
    refs.atmosMat.uniforms.uColorInner.value.setHex(isDark ? 0xc9a66b : 0xa38554);
    refs.atmosMat.uniforms.uColorOuter.value.setHex(isDark ? 0xddbb82 : 0x7c6236);
    refs.atmosMat.uniforms.uAlphaScale.value = isDark ? 0.72 : 0.24;
    refs.atmosMat.needsUpdate = true;

    refs.starMat.color.setHex(isDark ? 0xb5aea0 : 0x7c705d);
    refs.starMat.opacity = isDark ? 0.45 : 0.22;

    refs.packetMat.color.setHex(isDark ? 0xddbb82 : 0x7c6236);

    refs.hemiLight.color.setHex(isDark ? 0xddbb82 : 0xf2efe8);
    refs.hemiLight.groundColor.setHex(isDark ? 0x171b1c : 0xb5aea0);
    refs.hemiLight.intensity = isDark ? 0.8 : 1.15;

    refs.rimLight.color.setHex(isDark ? 0xc9a66b : 0x896a39);
    refs.rimLight.intensity = isDark ? 1.9 : 1.1;

    refs.arcMaterials.forEach(({ mat, isIntra }) => {
      mat.color.setHex(isIntra ? (isDark ? 0xddbb82 : 0x7c6236) : isDark ? 0xc9a66b : 0x896a39);
      mat.opacity = isIntra ? (isDark ? 0.55 : 0.65) : isDark ? 0.34 : 0.38;
    });

    refs.ringMaterials.forEach((mat, idx) => {
      const darkColors = [0xc9a66b, 0xddbb82, 0xc9a66b];
      const lightColors = [0x896a39, 0x7c6236, 0xa38554];
      mat.color.setHex((isDark ? darkColors : lightColors)[idx % 3]);
      mat.opacity = isDark ? [0.32, 0.2, 0.14][idx] : [0.22, 0.16, 0.12][idx];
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
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return { supported: true, isSoftwareGl: isSoftware };
      } catch {
        return { supported: false, isSoftwareGl: true };
      }
    })();

    if (!probeResult.supported) {
      setWebglUnavailable(true);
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
      setWebglUnavailable(true);
      return;
    }

    const canvas = renderer.domElement;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const handleContextRestored = () => setWebglUnavailable(false);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.28, variant === 'hero' ? 6.5 : 7.0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(
      isDarkInit ? 0xddbb82 : 0xf2efe8,
      isDarkInit ? 0x171b1c : 0xb5aea0,
      isDarkInit ? 0.8 : 1.15
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf2efe8, 1.45);
    keyLight.position.set(5, 3, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      isDarkInit ? 0xc9a66b : 0x896a39,
      isDarkInit ? 1.9 : 1.1
    );
    rimLight.position.set(-5, -2, -4);
    scene.add(rimLight);

    const globeRig = new THREE.Group();
    if (variant === 'hero' && width >= 1024) {
      globeRig.position.set(1.25, -0.02, 0);
    } else {
      globeRig.position.set(0, 0, 0);
    }
    scene.add(globeRig);

    const globeGroup = new THREE.Group();
    globeGroup.rotation.y = -Math.PI * 0.62;
    globeGroup.rotation.x = 0.14;
    globeRig.add(globeGroup);

    const GLOBE_RADIUS = 1.88;
    const darkTextures = createEarthTexturesForTheme('dark');
    const lightTextures = createEarthTexturesForTheme('light');
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    darkTextures.colorTexture.anisotropy = maxAniso;
    darkTextures.emissiveTexture.anisotropy = maxAniso;
    lightTextures.colorTexture.anisotropy = maxAniso;
    lightTextures.emissiveTexture.anisotropy = maxAniso;

    const initTex = isDarkInit ? darkTextures : lightTextures;

    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 64);
    const earthMat = new THREE.MeshStandardMaterial({
      map: initTex.colorTexture,
      emissiveMap: initTex.emissiveTexture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: isDarkInit ? 1.05 : 0.45,
      roughness: isDarkInit ? 0.68 : 0.52,
      metalness: 0.18,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    globeGroup.add(earthMesh);

    const cageGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 0.015, 36, 24);
    const cageMat = new THREE.MeshBasicMaterial({
      color: isDarkInit ? 0xc9a66b : 0x896a39,
      wireframe: true,
      transparent: true,
      opacity: isDarkInit ? 0.06 : 0.09,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    globeGroup.add(cageMesh);

    const atmosGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.13, 64, 64);
    const atmosMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: isDarkInit ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uColorInner: { value: new THREE.Color(isDarkInit ? 0xc9a66b : 0xa38554) },
        uColorOuter: { value: new THREE.Color(isDarkInit ? 0xddbb82 : 0x7c6236) },
        uAlphaScale: { value: isDarkInit ? 0.72 : 0.24 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        uniform float uAlphaScale;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vec3 viewDir = normalize(vViewPosition);
          float rim = pow(0.66 - dot(vNormal, viewDir), 3.4);
          vec3 col = mix(uColorInner, uColorOuter, clamp(rim, 0.0, 1.0));
          gl_FragColor = vec4(col, clamp(rim * uAlphaScale, 0.0, uAlphaScale));
        }
      `,
    });
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
    globeRig.add(atmosMesh);

    const orbitalRings: THREE.Mesh[] = [];
    const ringMaterials: THREE.MeshBasicMaterial[] = [];
    const ringConfigs = [
      { radius: 2.38, tube: 0.0045, darkColor: 0xc9a66b, lightColor: 0x896a39, opacity: isDarkInit ? 0.32 : 0.22, rx: 1.18, ry: 0.25 },
      { radius: 2.66, tube: 0.0038, darkColor: 0xddbb82, lightColor: 0x7c6236, opacity: isDarkInit ? 0.2 : 0.16, rx: 1.42, ry: -0.42 },
      { radius: 2.92, tube: 0.003, darkColor: 0xc9a66b, lightColor: 0xa38554, opacity: isDarkInit ? 0.14 : 0.12, rx: 0.92, ry: 0.65 },
    ];
    ringConfigs.forEach((cfg) => {
      const rGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 8, 128);
      const rMat = new THREE.MeshBasicMaterial({
        color: isDarkInit ? cfg.darkColor : cfg.lightColor,
        transparent: true,
        opacity: cfg.opacity,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.rotation.set(cfg.rx, cfg.ry, 0);
      globeRig.add(ring);
      orbitalRings.push(ring);
      ringMaterials.push(rMat);
    });

    const allNodes = [...AFRICAN_HUBS, ...GLOBAL_HUBS];
    const nodeGeo = new THREE.SphereGeometry(0.026, 12, 12);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const nodeInstances = new THREE.InstancedMesh(nodeGeo, nodeMat, allNodes.length);
    const colorCyan = new THREE.Color(0xddbb82);
    const colorBlue = new THREE.Color(0xc9a66b);

    allNodes.forEach((hub, idx) => {
      latLonToVec3(hub.lon, hub.lat, GLOBE_RADIUS + 0.02, _v1);
      const s = hub.region === 'Global' ? 0.85 : 1.25;
      _scale.set(s, s, s);
      _mat4.compose(_v1, _quat, _scale);
      nodeInstances.setMatrixAt(idx, _mat4);
      nodeInstances.setColorAt(idx, hub.region === 'Global' ? colorBlue : colorCyan);
    });
    nodeInstances.instanceMatrix.needsUpdate = true;
    if (nodeInstances.instanceColor) nodeInstances.instanceColor.needsUpdate = true;
    nodeInstances.computeBoundingSphere();
    globeGroup.add(nodeInstances);

    interface ArcSpec {
      curve: THREE.QuadraticBezierCurve3;
      phase: number;
      speed: number;
    }
    const arcSpecs: ArcSpec[] = [];
    const arcMaterials: { mat: THREE.LineBasicMaterial; isIntra: boolean }[] = [];
    const arcPairs: [LonLat, LonLat][] = [
      [[3.38, 6.52], [-0.13, 51.51]],
      [[3.38, 6.52], [-74.01, 40.71]],
      [[36.82, -1.29], [55.27, 25.20]],
      [[36.82, -1.29], [103.82, 1.35]],
      [[28.04, -26.20], [-0.13, 51.51]],
      [[13.23, -8.84], [-46.63, -23.55]],
      [[-7.59, 33.57], [2.35, 48.86]],
      [[31.24, 30.04], [55.27, 25.20]],
      [[3.38, 6.52], [36.82, -1.29]],
      [[36.82, -1.29], [28.04, -26.20]],
      [[31.24, 30.04], [3.38, 6.52]],
      [[13.23, -8.84], [28.04, -26.20]],
      [[-17.44, 14.69], [3.38, 6.52]],
      [[38.74, 9.03], [31.24, 30.04]],
    ];

    arcPairs.forEach(([from, to], idx) => {
      latLonToVec3(from[0], from[1], GLOBE_RADIUS + 0.015, _v1);
      latLonToVec3(to[0], to[1], GLOBE_RADIUS + 0.015, _v2);
      const dist = _v1.distanceTo(_v2);
      _mid.addVectors(_v1, _v2).multiplyScalar(0.5).normalize().multiplyScalar(GLOBE_RADIUS + 0.18 + dist * 0.24);

      const curve = new THREE.QuadraticBezierCurve3(_v1.clone(), _mid.clone(), _v2.clone());
      const pts = curve.getPoints(44);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const isIntra = idx >= 8;
      const arcMat = new THREE.LineBasicMaterial({
        color: isIntra ? (isDarkInit ? 0xddbb82 : 0x7c6236) : isDarkInit ? 0xc9a66b : 0x896a39,
        transparent: true,
        opacity: isIntra ? (isDarkInit ? 0.55 : 0.65) : isDarkInit ? 0.34 : 0.38,
      });
      globeGroup.add(new THREE.Line(arcGeo, arcMat));
      arcMaterials.push({ mat: arcMat, isIntra });

      arcSpecs.push({
        curve,
        phase: (idx * 0.17) % 1,
        speed: 0.16 + (idx % 4) * 0.035,
      });
    });

    const packetCount = arcSpecs.length * 2;
    const packetGeo = new THREE.SphereGeometry(0.018, 8, 8);
    const packetMat = new THREE.MeshBasicMaterial({ color: isDarkInit ? 0xddbb82 : 0x7c6236 });
    const packetMesh = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
    packetMesh.frustumCulled = false;
    globeGroup.add(packetMesh);

    const starCount = 380;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 4.0 + Math.random() * 6.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: isDarkInit ? 0xb5aea0 : 0x7c705d,
      size: 0.022,
      transparent: true,
      opacity: isDarkInit ? 0.45 : 0.22,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    sceneRefs.current = {
      earthMat,
      cageMat,
      atmosMat,
      starMat,
      packetMat,
      hemiLight,
      rimLight,
      arcMaterials,
      ringMaterials,
      darkTextures,
      lightTextures,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let pointerX = 0;
    let pointerY = 0;
    let smoothPointerX = 0;
    let smoothPointerY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (variant === 'hero' && w >= 1024) {
        globeRig.position.set(1.25, -0.02, 0);
      } else {
        globeRig.position.set(0, 0, 0);
      }
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    let isDisposed = false;
    const clock = new THREE.Clock();
    let baseRotY = -Math.PI * 0.62;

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

      if (!prefersReducedMotion) {
        baseRotY += delta * (variant === 'hero' ? 0.065 : 0.045);
        smoothPointerX = THREE.MathUtils.damp(smoothPointerX, pointerX, 3.5, delta);
        smoothPointerY = THREE.MathUtils.damp(smoothPointerY, pointerY, 3.5, delta);

        globeGroup.rotation.y = baseRotY + smoothPointerX * 0.22;
        globeGroup.rotation.x = 0.14 + smoothPointerY * 0.14;

        orbitalRings.forEach((ring, i) => {
          ring.rotation.z += delta * (0.04 + i * 0.015) * (i % 2 === 0 ? 1 : -1);
        });
        stars.rotation.y -= delta * 0.012;
      }

      let instanceIdx = 0;
      _scale.set(1, 1, 1);
      for (let i = 0; i < arcSpecs.length; i++) {
        const spec = arcSpecs[i];
        for (let k = 0; k < 2; k++) {
          const t = prefersReducedMotion
            ? (spec.phase + k * 0.5) % 1
            : (spec.phase + elapsed * spec.speed + k * 0.5) % 1;
          spec.curve.getPoint(t, _v1);
          const pulseScale = 0.7 + Math.sin(t * Math.PI) * 0.75;
          _scale.set(pulseScale, pulseScale, pulseScale);
          _mat4.compose(_v1, _quat, _scale);
          packetMesh.setMatrixAt(instanceIdx++, _mat4);
        }
      }
      packetMesh.instanceMatrix.needsUpdate = true;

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
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      darkTextures.colorTexture.dispose();
      darkTextures.emissiveTexture.dispose();
      lightTextures.colorTexture.dispose();
      lightTextures.emissiveTexture.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cageGeo.dispose();
      cageMat.dispose();
      atmosGeo.dispose();
      atmosMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      packetGeo.dispose();
      packetMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      arcMaterials.forEach((a) => a.mat.dispose());
      orbitalRings.forEach((r) => {
        r.geometry.dispose();
        (r.material as THREE.Material).dispose();
      });
      renderer.dispose();
    };
  }, [variant]);

  if (webglUnavailable) {
    return (
      <div className={`w-full h-full flex items-center justify-center ${className}`}>
        <div className="relative w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full bg-gradient-to-br from-[#C9A66B]/15 via-transparent to-[#DDBB82]/15 flex items-center justify-center">
          <div className="w-3/4 h-3/4 rounded-full flex items-center justify-center">
            <div className="w-1/2 h-1/2 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className={`w-full h-full ${className}`} aria-hidden="true" />;
};

export default HeroGlobe;
