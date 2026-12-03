/* =========================================================================
   The main 3D world: stylized Alexandria, animated sea, city lights, and one
   procedural model per landmark. No map tiles and no API keys are required.
   ========================================================================= */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildModel, disposeGroup } from "./procedural-models.js";

const SCALE = 0.46;
const LON0 = 29.945;
const LAT0 = 31.3;
const MAP = 1000;

export function project(lon, lat) {
  return { x: (lon - LON0) * MAP, z: (LAT0 - lat) * MAP - 40 };
}

/* Approximate Alexandria shoreline (lon, lat), west to east. */
const COAST = [
  [29.818, 31.196],
  [29.842, 31.199],
  [29.862, 31.206],
  [29.876, 31.213],
  [29.886, 31.216],
  [29.896, 31.214],
  [29.906, 31.21],
  [29.918, 31.207],
  [29.932, 31.211],
  [29.946, 31.217],
  [29.962, 31.227],
  [29.982, 31.245],
  [30.002, 31.264],
  [30.022, 31.281],
  [30.046, 31.289],
  [30.062, 31.291],
];

const COAST_PTS = COAST.map(([lon, lat]) => project(lon, lat));
const LAND_POLY = [...COAST_PTS, { x: 128, z: 195 }, { x: -138, z: 195 }];

/*
 * The Eastern Harbour is a bay inside the generalized coastline above.
 * This footprint keeps the submerged monuments (Sunken City and Cleopatra's
 * palace) visibly in water and prevents the low-poly city from growing there.
 */
const HARBOUR = [
  [29.887, 31.216],
  [29.889, 31.206],
  [29.894, 31.202],
  [29.901, 31.202],
  [29.907, 31.205],
  [29.907, 31.21],
  [29.904, 31.229],
  [29.896, 31.232],
  [29.889, 31.227],
];
const HARBOUR_PTS = HARBOUR.map(([lon, lat]) => project(lon, lat));

/* The Pharos island is a raised disc inside the harbour. Keep submerged
   monuments off it so they read as being in open water, not on the island. */
const ISLAND_CENTER = project(29.895, 31.222);
const ISLAND_RADIUS = 10.5;

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const hit = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function distToCoast(x, z) {
  let d = Infinity;
  for (let i = 0; i < COAST_PTS.length - 1; i++) {
    d = Math.min(d, distToSegment(x, z, COAST_PTS[i].x, COAST_PTS[i].z, COAST_PTS[i + 1].x, COAST_PTS[i + 1].z));
  }
  return d;
}

/*
 * Several monuments are almost on top of one another in real life (the
 * Serapeum and Pompey's Pillar, for example). On a map made of 3D models that
 * reads as one solid block, so keep a small, deterministic gap between display
 * positions while pulling every site back toward its real coordinate.
 */
const LANDMARK_MIN_GAP = 19.5;
function layoutLandmarks(list) {
  const points = list.map((lm) => {
    const base = project(lm.lon, lm.lat);
    return {
      id: lm.id,
      status: lm.status,
      baseX: base.x,
      baseZ: base.z,
      x: base.x,
      z: base.z,
    };
  });

  const angleFor = (id) => {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return ((hash % 360) * Math.PI) / 180;
  };

  const isInBounds = (p, x, z) => {
    if (p.status === "submerged") {
      return (
        pointInPoly(x, z, HARBOUR_PTS) &&
        Math.hypot(x - ISLAND_CENTER.x, z - ISLAND_CENTER.z) > ISLAND_RADIUS + 2
      );
    }
    return pointInPoly(x, z, LAND_POLY) && !pointInPoly(x, z, HARBOUR_PTS);
  };

  const keepInBounds = (p) => {
    if (isInBounds(p, p.x, p.z)) return;
    for (let t = 0.9; t >= 0; t -= 0.05) {
      const x = p.baseX + (p.x - p.baseX) * t;
      const z = p.baseZ + (p.z - p.baseZ) * t;
      if (isInBounds(p, x, z)) {
        p.x = x;
        p.z = z;
        return;
      }
    }
    p.x = p.baseX;
    p.z = p.baseZ;
  };

  for (let iteration = 0; iteration < 100; iteration++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i];
        const b = points[j];
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        if (d >= LANDMARK_MIN_GAP) continue;
        if (d < 0.001) {
          const angle = angleFor(`${a.id}:${b.id}`);
          dx = Math.cos(angle);
          dz = Math.sin(angle);
          d = 1;
        }
        const push = (LANDMARK_MIN_GAP - d) * 0.5;
        if (a.status === "submerged" && b.status !== "submerged") {
          b.x += (dx / d) * push * 2;
          b.z += (dz / d) * push * 2;
        } else if (b.status === "submerged" && a.status !== "submerged") {
          a.x -= (dx / d) * push * 2;
          a.z -= (dz / d) * push * 2;
        } else if (a.status !== "submerged" && b.status !== "submerged") {
          a.x -= (dx / d) * push;
          a.z -= (dz / d) * push;
          b.x += (dx / d) * push;
          b.z += (dz / d) * push;
        }
        moved = true;
      }
    }
    points.forEach((p) => {
      // Keep underwater sites on their true spots so they always read as
      // lying in open water; only land monuments are nudged for legibility.
      if (p.status === "submerged") return;
      p.x += (p.baseX - p.x) * 0.02;
      p.z += (p.baseZ - p.z) * 0.02;
      keepInBounds(p);
    });
    if (!moved) break;
  }
  return points;
}

/* A flat ribbon that follows the coast, offset inland along +z. */
function coastRibbon(inner, outer, y, color) {
  const verts = [];
  const indices = [];
  COAST_PTS.forEach((p) => {
    verts.push(p.x, y, p.z + inner, p.x, y, p.z + outer);
  });
  for (let i = 0; i < COAST_PTS.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color, roughness: 0.98, metalness: 0, side: THREE.DoubleSide })
  );
}

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,214,150,1)");
  grd.addColorStop(0.35, "rgba(255,190,110,.55)");
  grd.addColorStop(1, "rgba(255,180,90,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWindowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 4; y < 62; y += 8) {
    for (let x = 4; x < 62; x += 7) {
      if (Math.random() < 0.45) continue;
      ctx.fillStyle = Math.random() > 0.25 ? "rgba(255,200,130,.95)" : "rgba(255,160,80,.4)";
      ctx.fillRect(x, y, 2.5, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

/* A painted city plan is used as the ground texture under the low-poly blocks. */
function makeCityTexture() {
  const cw = 2048;
  const ch = 768;
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#1c1c17";
  ctx.fillRect(0, 0, cw, ch);

  const glow = ctx.createRadialGradient(900, 280, 40, 900, 280, 900);
  glow.addColorStop(0, "rgba(116, 92, 58, 0.28)");
  glow.addColorStop(0.55, "rgba(80, 68, 50, 0.12)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, cw, ch);

  const palette = ["#4a514f", "#565a54", "#41494a", "#5c5548", "#47504d", "#645a45"];
  const stepX = 42;
  const stepY = 39;

  // streets
  ctx.fillStyle = "#0d100f";
  for (let x = 0; x < cw; x += stepX) ctx.fillRect(x, 0, 5, ch);
  for (let y = 0; y < ch; y += stepY) ctx.fillRect(0, y, cw, 4);

  // wider avenues
  ctx.fillStyle = "#171b18";
  for (let x = 0; x < cw; x += stepX * 5) ctx.fillRect(x - 2, 0, 15, ch);
  for (let y = 0; y < ch; y += stepY * 5) ctx.fillRect(0, y - 2, cw, 14);

  // a couple of parks
  ctx.fillStyle = "#202a1e";
  ctx.fillRect(680, 250, 190, 120);
  ctx.fillRect(1510, 430, 160, 100);
  ctx.strokeStyle = "#35402d";
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.arc(690 + Math.random() * 170, 260 + Math.random() * 100, 3 + Math.random() * 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(1520 + Math.random() * 140, 440 + Math.random() * 80, 3 + Math.random() * 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // a few larger compounds
  for (let i = 0; i < 14; i++) {
    const gx = 40 + Math.floor(Math.random() * 47) * stepX;
    const gy = 20 + Math.floor(Math.random() * 17) * stepY;
    const bw = stepX * (1.6 + Math.random() * 1.4);
    const bh = stepY * (1.4 + Math.random() * 1.2);
    ctx.fillStyle = i % 3 === 0 ? "#66604f" : "#515956";
    ctx.fillRect(gx, gy, bw, bh);
    ctx.fillStyle = "rgba(255, 232, 195, 0.06)";
    ctx.fillRect(gx + 4, gy + 4, bw - 8, 5);
    for (let k = 0; k < 16; k++) {
      if (Math.random() < 0.45) continue;
      ctx.fillStyle = "rgba(255, 198, 122, 0.7)";
      ctx.fillRect(gx + 6 + Math.random() * (bw - 12), gy + 8 + Math.random() * (bh - 16), 2, 2);
    }
  }

  // building footprints
  for (let gx = 0; gx < cw; gx += stepX) {
    for (let gy = 0; gy < ch; gy += stepY) {
      if (Math.random() < 0.13) continue;
      const pad = 4 + Math.random() * 5;
      const bw = stepX - pad * 2;
      const bh = stepY - pad * 2;
      ctx.fillStyle = palette[(Math.random() * palette.length) | 0];
      ctx.fillRect(gx + pad, gy + pad, bw, bh);
      ctx.fillStyle = "rgba(255, 239, 210, 0.055)";
      ctx.fillRect(gx + pad + 2, gy + pad + 2, bw - 4, 3);
      // tiny lit windows
      for (let k = 0; k < 7; k++) {
        if (Math.random() < 0.5) continue;
        ctx.fillStyle = Math.random() < 0.72 ? "rgba(255, 198, 122, 0.78)" : "rgba(170, 205, 218, 0.5)";
        ctx.fillRect(gx + pad + 4 + Math.random() * (bw - 8), gy + pad + 5 + Math.random() * (bh - 9), 2, 2);
      }
      if (Math.random() < 0.08) {
        ctx.fillStyle = "#1a1c18";
        ctx.fillRect(gx + pad + bw * 0.3, gy + pad + bh * 0.3, bw * 0.4, bh * 0.4);
      }
    }
  }

  // darken the outskirts so the populated core reads first
  const vignette = ctx.createRadialGradient(930, 300, 120, 930, 300, 1120);
  vignette.addColorStop(0, "rgba(6, 8, 7, 0)");
  vignette.addColorStop(0.62, "rgba(6, 8, 7, 0.18)");
  vignette.addColorStop(1, "rgba(6, 8, 7, 0.82)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, cw, ch);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* A tiled normal map gives the flat sea animated highlights without a shader. */
function makeWaterNormal() {
  const n = 64;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(n, n);
  const height = (x, y) =>
    Math.sin(x * 0.55 + Math.cos(y * 0.21) * 1.7) * 0.5 +
    Math.cos(y * 0.47 + Math.sin(x * 0.17) * 1.4) * 0.5;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = height(x + 1, y) - height(x - 1, y);
      const dy = height(x, y + 1) - height(x, y - 1);
      const nx = -dx * 0.35;
      const ny = -dy * 0.35;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * n + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  return tex;
}

export function createWorld(container, landmarks, { onSelect } = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a1a25, 340, 780);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 1800);
  const DEFAULT_POS = new THREE.Vector3(-30, 300, 250);
  const DEFAULT_TARGET = new THREE.Vector3(-30, 0, 65);
  camera.position.copy(DEFAULT_POS);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 42;
  controls.maxDistance = 430;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = 1.32;
  controls.target.copy(DEFAULT_TARGET);
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.16;

  /* ------------------------------------------------------------- sky dome */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(840, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x030a12) },
        midColor: { value: new THREE.Color(0x123447) },
        bottomColor: { value: new THREE.Color(0xefa96a) },
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 vPos;
        uniform vec3 topColor; uniform vec3 midColor; uniform vec3 bottomColor;
        void main(){
          float h = normalize(vPos).y;
          float t = clamp((h + 0.08) / 0.7, 0.0, 1.0);
          vec3 c = mix(bottomColor, midColor, smoothstep(0.0, 0.4, t));
          c = mix(c, topColor, smoothstep(0.4, 1.0, t));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    })
  );
  scene.add(sky);

  /* -------------------------------------------------------------- stars */
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 850; i++) {
    const a = Math.random() * Math.PI * 2;
    const y = 0.12 + Math.random() * 0.86;
    const r = 700;
    const rad = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * rad * r, y * r, Math.sin(a) * rad * r);
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(
    new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xc6dcff, size: 1.5, transparent: true, opacity: 0.42, depthWrite: false, fog: false })
    )
  );

  const glowTex = makeGlowTexture();

  /* --------------------------------------------------------------- moon */
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(9, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6, fog: false })
  );
  moon.position.set(-228, 152, -345);
  scene.add(moon);
  const moonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  moonGlow.position.copy(moon.position);
  moonGlow.scale.set(78, 78, 1);
  scene.add(moonGlow);

  /* ------------------------------------------------------------- lights */
  scene.add(new THREE.HemisphereLight(0xa9cdeb, 0x2a2014, 1.05));
  const sun = new THREE.DirectionalLight(0xffd2a0, 2.15);
  sun.position.set(-150, 165, -70);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -200;
  sun.shadow.camera.right = 200;
  sun.shadow.camera.top = 200;
  sun.shadow.camera.bottom = -200;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 660;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffc48d, 0.62);
  fill.position.set(150, 80, 170);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0x5a93b8, 0.45);
  rim.position.set(-60, 90, 180);
  scene.add(rim);

  /* --------------------------------------------------------------- sea */
  const seaGeo = new THREE.PlaneGeometry(1500, 1300, 80, 70);
  const waterNormal = makeWaterNormal();
  const sea = new THREE.Mesh(
    seaGeo,
    new THREE.MeshStandardMaterial({
      color: 0x0b3548,
      roughness: 0.24,
      metalness: 0.5,
      emissive: 0x04141d,
      emissiveIntensity: 0.5,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
    })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.7, 30);
  sea.receiveShadow = true;
  scene.add(sea);
  const seaBase = Float32Array.from(seaGeo.attributes.position.array);

  /* --------------------------------------------------------------- land */
  const shape = new THREE.Shape();
  LAND_POLY.forEach((p, i) => (i ? shape.lineTo(p.x, p.z) : shape.moveTo(p.x, p.z)));
  const landGeo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
  const land = new THREE.Mesh(
    landGeo,
    new THREE.MeshStandardMaterial({ color: 0x24231d, roughness: 1, metalness: 0 })
  );
  land.rotation.x = Math.PI / 2;
  land.receiveShadow = true;
  scene.add(land);

  // beach + coastal road
  const beach = coastRibbon(0, 6.5, 0.05, 0xa89167);
  beach.receiveShadow = true;
  scene.add(beach);
  const road = coastRibbon(7.2, 11.8, 0.07, 0x252d31);
  road.receiveShadow = true;
  scene.add(road);

  const coastLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(COAST_PTS.map((p) => new THREE.Vector3(p.x, 0.12, p.z))),
    new THREE.LineBasicMaterial({ color: 0xf0d29a, transparent: true, opacity: 0.5 })
  );
  scene.add(coastLine);

  /* ------------------------------------------------------------ city plan */
  const cityPts = COAST_PTS.map((p) => ({ x: p.x, z: p.z + 12.3 }));
  cityPts.push({ x: 118, z: 152 }, { x: -126, z: 152 });
  const cityShape = new THREE.Shape();
  cityPts.forEach((p, i) => (i ? cityShape.lineTo(p.x, p.z) : cityShape.moveTo(p.x, p.z)));
  const cityPlanGeo = new THREE.ShapeGeometry(cityShape);
  const cityTex = makeCityTexture();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  cityPts.forEach((p) => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  });
  cityTex.repeat.set(1 / (maxX - minX), 1 / (maxZ - minZ));
  cityTex.offset.set(-minX / (maxX - minX), -minZ / (maxZ - minZ));
  const cityGroundMat = new THREE.MeshStandardMaterial({
    map: cityTex,
    emissive: 0xffb066,
    emissiveMap: cityTex,
    emissiveIntensity: 0.24,
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const cityPlan = new THREE.Mesh(cityPlanGeo, cityGroundMat);
  cityPlan.rotation.x = Math.PI / 2;
  cityPlan.position.y = 0.015;
  cityPlan.receiveShadow = true;
  scene.add(cityPlan);

  /* --------------------------------------------------- eastern harbour */
  const harbourShape = new THREE.Shape();
  HARBOUR_PTS.forEach((p, i) => (i ? harbourShape.lineTo(p.x, p.z) : harbourShape.moveTo(p.x, p.z)));
  const harbour = new THREE.Mesh(
    new THREE.ShapeGeometry(harbourShape),
    new THREE.MeshStandardMaterial({
      color: 0x1d5666,
      roughness: 0.2,
      metalness: 0.3,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    })
  );
  harbour.rotation.x = Math.PI / 2;
  harbour.position.y = 0.24;
  harbour.receiveShadow = true;
  scene.add(harbour);

  const harbourEdge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(HARBOUR_PTS.map((p) => new THREE.Vector3(p.x, 0.3, p.z))),
    new THREE.LineBasicMaterial({ color: 0x82ced6, transparent: true, opacity: 0.38 })
  );
  scene.add(harbourEdge);

  // Pharos / Qaitbay sit on a small island just off the ancient shore.
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS * 1.16, 0.9, 48),
    new THREE.MeshStandardMaterial({ color: 0x8e7c5b, roughness: 1, metalness: 0 })
  );
  island.position.set(ISLAND_CENTER.x, -0.25, ISLAND_CENTER.z);
  island.receiveShadow = true;
  island.castShadow = true;
  scene.add(island);

  /* ---------------------------------------------------------------- ships */
  const ships = [];
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x2c251c, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c4732, roughness: 0.9 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xe8dcc4,
    roughness: 0.92,
    side: THREE.DoubleSide,
    emissive: 0x2a1b0c,
    emissiveIntensity: 0.25,
  });

  function makeShip(x, z, scale, rot, phase) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.5, 5.2, 8), hullMat);
    hull.rotation.x = Math.PI / 2;
    hull.position.y = 0.35;
    hull.castShadow = true;
    g.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.25, 3.8), woodMat);
    deck.position.y = 0.78;
    deck.castShadow = true;
    g.add(deck);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.4, 8), woodMat);
    mast.position.set(0, 2.7, 0.2);
    g.add(mast);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.1), sailMat);
    sail.position.set(0, 3.1, 0.22);
    g.add(sail);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffcf86 }));
    lamp.position.set(0, 0.95, -1.85);
    g.add(lamp);
    const lampGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    lampGlow.position.copy(lamp.position);
    lampGlow.scale.set(3.4, 3.4, 1);
    g.add(lampGlow);
    g.position.set(x, 0.1, z);
    g.rotation.y = rot;
    g.scale.setScalar(scale);
    g.userData.baseY = 0.1;
    g.userData.phase = phase;
    scene.add(g);
    ships.push(g);
  }

  makeShip(-86, 8, 1.05, 0.5, 0.4);
  makeShip(-8, -14, 0.85, -0.9, 2.1);
  makeShip(84, -26, 1.0, 2.4, 4.2);

  /* --------------------------------------------------------- city blocks */
  const landmarkLayout = layoutLandmarks(landmarks);
  const layoutById = new Map(landmarkLayout.map((p) => [p.id, p]));
  const landmarkPts = landmarkLayout;
  const blocks = [];
  let ix = 0;
  for (let x = -126; x <= 118; x += 5) {
    let iz = 0;
    for (let z = -28; z <= 168; z += 5, iz++) {
      if (ix % 9 === 0 || iz % 9 === 0) continue;
      const jx = x + (Math.random() - 0.5) * 0.4;
      const jz = z + (Math.random() - 0.5) * 0.4;
      if (!pointInPoly(jx, jz, LAND_POLY)) continue;
      if (pointInPoly(jx, jz, HARBOUR_PTS)) continue;
      if (distToCoast(jx, jz) < 12) continue;
      if (landmarkPts.some((p) => Math.hypot(p.x - jx, p.z - jz) < 17)) continue;
      const core = Math.hypot(jx + 8, jz - 72) < 64;
      if (Math.random() < (core ? 0.72 : 0.93)) continue;
      let h = core ? 1.2 + Math.random() * 3.0 : 0.8 + Math.random() * 1.5;
      if (core && Math.random() < 0.06) h = 3.8 + Math.random() * 4.0;
      blocks.push({
        x: jx,
        z: jz,
        w: 2.8 + Math.random() * 2.0,
        d: 2.8 + Math.random() * 2.0,
        h,
        ry: (Math.random() - 0.5) * 0.05,
      });
    }
    ix++;
  }

  const windowTex = makeWindowTexture();
  const cityMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.02,
    emissive: 0xffab5e,
    emissiveIntensity: 0.35,
    emissiveMap: windowTex,
  });
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cityMat, blocks.length);
  city.castShadow = true;
  city.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const palette = [0x535d63, 0x5c656a, 0x48545b, 0x676257, 0x4f5a60, 0x60594c];
  blocks.forEach((b, i) => {
    dummy.position.set(b.x, b.h / 2, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    city.setMatrixAt(i, dummy.matrix);
    city.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  });
  city.instanceMatrix.needsUpdate = true;
  if (city.instanceColor) city.instanceColor.needsUpdate = true;
  scene.add(city);

  /* ------------------------------------------------- corniche light dots */
  const roadPts = [];
  for (let i = 0; i < COAST_PTS.length - 1; i++) {
    const a = COAST_PTS[i];
    const b = COAST_PTS[i + 1];
    for (let t = 0; t < 1; t += 0.18) {
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t + 9.5;
      if (!pointInPoly(px, pz, HARBOUR_PTS)) roadPts.push(new THREE.Vector3(px, 0.65, pz));
    }
  }
  const roadGeo = new THREE.BufferGeometry().setFromPoints(roadPts);
  scene.add(
    new THREE.Points(
      roadGeo,
      new THREE.PointsMaterial({
        color: 0xffc07a,
        size: 1.8,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );

  /* ----------------------------------------------------------- landmarks */
  const labelsEl = document.getElementById("labels");
  if (labelsEl) labelsEl.innerHTML = "";

  const items = [];
  const pickables = [];
  let selectedId = null;
  let currentYear = -250;

  landmarks.forEach((lm) => {
    const group = buildModel(lm.kind);
    const rawBox = new THREE.Box3().setFromObject(group);
    const rawHeight = rawBox.max.y - rawBox.min.y;
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const p = layoutById.get(lm.id) || project(lm.lon, lm.lat);

    group.scale.setScalar(SCALE);
    group.position.set(p.x, lm.status === "submerged" ? -1.35 : 0, p.z);
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.landmarkId = lm.id;
        pickables.push(obj);
      }
    });
    scene.add(group);

    const labelEl = document.createElement("div");
    labelEl.className = "map-label";
    labelEl.innerHTML = `<span class="map-label-dot status-${lm.status}"></span><span class="map-label-text"></span>`;
    labelEl.style.pointerEvents = "auto";
    labelEl.addEventListener("click", (event) => {
      event.stopPropagation();
      if (onSelect) onSelect(lm.id);
    });
    if (labelsEl) labelsEl.appendChild(labelEl);

    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(p.x, 4.5, p.z);
    glow.scale.set(20, 20, 1);
    scene.add(glow);

    const ringR = Math.max(8.2, Math.max(rawSize.x, rawSize.z) * SCALE * 0.56);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ringR * 0.92, ringR, 64),
      new THREE.MeshBasicMaterial({
        color: 0xd8b26a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, lm.status === "submerged" ? 0.36 : 0.18, p.z);
    scene.add(ring);

    items.push({
      lm,
      group,
      labelEl,
      labelText: labelEl.querySelector(".map-label-text"),
      labelW: 130,
      labelH: 24,
      glow,
      ring,
      rawHeight,
      progress: lm.from <= currentYear && (lm.to === null || currentYear <= lm.to) ? 1 : 0,
      target: 0,
    });
  });

  /* ------------------------------------------------------------- pointer */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let downTime = 0;

  function hitAt(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    for (const hit of hits) {
      const id = hit.object.userData.landmarkId;
      const item = items.find((i) => i.lm.id === id);
      if (item && item.group.visible) return id;
    }
    return null;
  }

  function onPointerDown(e) {
    downX = e.clientX;
    downY = e.clientY;
    downTime = performance.now();
    controls.autoRotate = false;
  }

  function onPointerUp(e) {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved > 7 || performance.now() - downTime > 700) return;
    const id = hitAt(e.clientX, e.clientY);
    if (id && onSelect) onSelect(id);
  }

  function onPointerMove(e) {
    const id = hitAt(e.clientX, e.clientY);
    renderer.domElement.style.cursor = id ? "pointer" : "grab";
  }

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.style.touchAction = "none";

  /* ------------------------------------------------------------- camera */
  let tween = null;
  function tweenCamera(pos, target, dur = 1.25) {
    tween = {
      fromPos: camera.position.clone(),
      toPos: pos.clone(),
      fromTarget: controls.target.clone(),
      toTarget: target.clone(),
      t: 0,
      dur,
    };
  }

  function focus(id) {
    const item = items.find((i) => i.lm.id === id);
    if (!item) return;
    selectedId = id;
    controls.autoRotate = false;

    const p = item.group.position;
    const h = item.rawHeight * SCALE;
    const dist = Math.max(72, h * 2.2);
    const target = new THREE.Vector3(p.x, h * 0.38, p.z);
    const dir = new THREE.Vector3(0.72, 0.6, 1).normalize();
    const camPos = target.clone().addScaledVector(dir, dist);

    // Shift the view so the model sits in the free area beside the drawer.
    const viewDir = new THREE.Vector3().subVectors(target, camPos).normalize();
    const right = new THREE.Vector3().crossVectors(viewDir, camera.up).normalize();
    const shift = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * 0.18;
    const side = document.documentElement.dir === "rtl" ? -1 : 1;
    camPos.addScaledVector(right, shift * side);
    target.addScaledVector(right, shift * side);

    tweenCamera(camPos, target);
  }

  function clearFocus() {
    selectedId = null;
    tweenCamera(DEFAULT_POS, DEFAULT_TARGET, 1.1);
  }

  /* --------------------------------------------------------------- era */
  function setYear(year) {
    currentYear = year;
    items.forEach((item) => {
      const on = item.lm.from <= year && (item.lm.to === null || year <= item.lm.to);
      item.target = on ? 1 : 0;
    });
    const idx = year < -30 ? 0 : year < 641 ? 1 : year < 1798 ? 2 : year < 1952 ? 3 : 4;
    cityMat.emissiveIntensity = [0.08, 0.11, 0.2, 0.34, 0.46][idx];
    cityGroundMat.emissiveIntensity = [0.1, 0.13, 0.22, 0.36, 0.5][idx];
  }

  let labelName = null;
  let panelRects = [];

  function measureLabels() {
    items.forEach((item) => {
      item.labelW = item.labelEl.offsetWidth || 130;
      item.labelH = item.labelEl.offsetHeight || 24;
    });
  }

  function measurePanels() {
    panelRects = Array.from(document.querySelectorAll(".panel"))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      })
      .filter((r) => r.w > 0 && r.h > 0);
  }

  function updateLabels(getName) {
    labelName = getName;
    items.forEach((item) => {
      const name = getName(item.lm.id) || "";
      item.labelText.textContent = name;
      item.labelEl.style.visibility = "hidden";
    });
    measureLabels();
    measurePanels();
  }

  /* -------------------------------------------------------------- resize */
  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (labelName) {
      measureLabels();
      measurePanels();
    }
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /* --------------------------------------------------------------- loop */
  const clock = new THREE.Clock();
  let raf = 0;
  let elapsed = 0;
  const projected = [];
  const worldPoint = new THREE.Vector3();

  function layoutLabels() {
    if (!labelsEl) return;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    projected.length = 0;

    items.forEach((item) => {
      if (item.progress < 0.16) {
        item.labelEl.style.visibility = "hidden";
        return;
      }
      const s = item.group.scale.y;
      worldPoint.set(item.group.position.x, item.rawHeight * s + 2.6, item.group.position.z);
      worldPoint.project(camera);
      if (worldPoint.z < -1 || worldPoint.z > 1) {
        item.labelEl.style.visibility = "hidden";
        return;
      }
      const x = (worldPoint.x * 0.5 + 0.5) * w;
      const y = (-worldPoint.y * 0.5 + 0.5) * h;
      if (x < -80 || x > w + 80 || y < 74 || y > h - 104) {
        item.labelEl.style.visibility = "hidden";
        return;
      }
      // Hide only labels that are mostly outside the viewport on narrow screens.
      const wLabelNow = item.labelW;
      const leftClip = Math.max(0, 6 - (x - wLabelNow / 2));
      const rightClip = Math.max(0, x + wLabelNow / 2 - (w - 6));
      if (Math.max(leftClip, rightClip) > wLabelNow * 0.32) {
        item.labelEl.style.visibility = "hidden";
        return;
      }
      projected.push({ item, x, y, selected: item.lm.id === selectedId });
    });

    projected.sort((a, b) => {
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      return a.y - b.y;
    });

    const placed = [];
    const leftPanelRight = panelRects
      .filter((p) => p.x + p.w < w * 0.5)
      .reduce((max, p) => Math.max(max, p.x + p.w), 0);
    const viewport = { minX: 6, maxX: w - 6, minY: 76, maxY: h - 100 };
    const overlaps = (a, b) =>
      !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);

    projected.forEach(({ item, x, y }) => {
      const wLabel = item.labelW;
      const hLabel = item.labelH;
      // Above is the preferred position, but labels near the compact ancient
      // core (or near a side panel) would otherwise disappear. Try a few
      // readable alternatives before giving up on the label.
      const candidates = [
        { left: x - wLabel / 2, top: y - hLabel - 4 },
        { left: x - wLabel / 2, top: y + 4 },
        { left: x + 10, top: y - hLabel / 2 },
        { left: x - wLabel - 10, top: y - hLabel / 2 },
        { left: Math.max(x + 10, leftPanelRight + 10), top: y - hLabel / 2 },
      ];

      let chosen = null;
      for (const candidate of candidates) {
        const rect = {
          x: candidate.left - 4,
          y: candidate.top - 3,
          w: wLabel + 8,
          h: hLabel + 6,
        };
        if (rect.x < viewport.minX || rect.x + rect.w > viewport.maxX) continue;
        if (rect.y < viewport.minY || rect.y + rect.h > viewport.maxY) continue;
        if (panelRects.some((p) => overlaps(rect, p))) continue;
        if (placed.some((p) => overlaps(rect, p))) continue;
        chosen = { candidate, rect };
        break;
      }

      if (!chosen) {
        item.labelEl.style.visibility = "hidden";
        return;
      }

      placed.push(chosen.rect);
      item.labelEl.style.visibility = "visible";
      item.labelEl.style.opacity = String(Math.min(1, item.progress * 1.3));
      item.labelEl.style.transform = `translate(${chosen.candidate.left}px, ${chosen.candidate.top}px)`;
      item.labelEl.classList.toggle("active", item.lm.id === selectedId);
    });
  }

  function animate() {
    raf = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    // sea waves
    waterNormal.offset.x = elapsed * 0.009;
    waterNormal.offset.y = elapsed * 0.006;
    const pos = seaGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = seaBase[i * 3];
      const y = seaBase[i * 3 + 1];
      pos.setZ(i, Math.sin(x * 0.05 + elapsed * 0.8) * 0.28 + Math.cos(y * 0.06 + elapsed * 0.6) * 0.22);
    }
    pos.needsUpdate = true;

    ships.forEach((ship) => {
      ship.position.y = ship.userData.baseY + Math.sin(elapsed * 0.7 + ship.userData.phase) * 0.18;
      ship.rotation.z = Math.sin(elapsed * 0.55 + ship.userData.phase) * 0.025;
    });

    // era fade
    items.forEach((item) => {
      item.progress += (item.target - item.progress) * Math.min(1, dt * 4.5);
      const visible = item.progress > 0.012;
      item.group.visible = visible;
      item.glow.visible = visible;
      item.ring.visible = visible;
      if (!visible) item.labelEl.style.visibility = "hidden";

      const s = SCALE * (0.25 + 0.75 * item.progress);
      item.group.scale.setScalar(s);
      const isSel = item.lm.id === selectedId;
      item.glow.material.opacity = item.progress * (isSel ? 0.95 : 0.38);
      item.ring.material.opacity = item.progress * (isSel ? 0.85 : 0.2);
      if (isSel) {
        const k = 1 + Math.sin(elapsed * 3.2) * 0.06;
        item.ring.scale.setScalar(k);
        item.glow.scale.setScalar(20 + Math.sin(elapsed * 2.5) * 2.4);
      } else {
        item.ring.scale.setScalar(1);
        item.glow.scale.set(20, 20, 1);
      }
    });

    if (tween) {
      tween.t += dt;
      const k = Math.min(1, tween.t / tween.dur);
      const e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
      if (k >= 1) tween = null;
    }

    controls.update();
    layoutLabels();
    renderer.render(scene, camera);
  }
  animate();

  function dispose() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    items.forEach((item) => {
      scene.remove(item.group);
      scene.remove(item.glow);
      scene.remove(item.ring);
      item.labelEl.remove();
      disposeGroup(item.group);
    });
    scene.remove(moon);
    scene.remove(moonGlow);
    ships.forEach((ship) => scene.remove(ship));
    renderer.dispose();
    if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }

  // initial state
  setYear(currentYear);
  items.forEach((item) => {
    item.progress = item.target;
    item.group.scale.setScalar(SCALE * (0.25 + 0.75 * item.progress));
  });

  return { setYear, focus, clearFocus, updateLabels, resize, dispose, project };
}
