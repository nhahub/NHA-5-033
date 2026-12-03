/* =========================================================================
   Procedural low-poly models. Every landmark is built from primitives so the
   sample needs no external .glb files. Swap a builder for a real GLB loader
   later and the rest of the app keeps working.
   ========================================================================= */

import * as THREE from "three";

const C = {
  stone: 0xd9c49a,
  stoneDark: 0xbfa878,
  sand: 0xe6d5b0,
  dark: 0x241a12,
  gold: 0xd9b779,
  roof: 0x8a4b3a,
  glass: 0x9fd8e6,
  white: 0xf1e8d6,
  green: 0x3f6b4a,
};

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.86,
    metalness: 0.03,
    ...extra,
  });
}

function box(parent, w, h, d, material, x = 0, y = 0, z = 0, ry = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cyl(parent, rTop, rBottom, h, material, x = 0, y = 0, z = 0, seg = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cone(parent, r, h, material, x = 0, y = 0, z = 0, seg = 20) {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function dome(parent, r, material, x = 0, y = 0, z = 0, squash = 0.85) {
  const geo = new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.scale.y = squash;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function merlons(parent, w, d, y, material, size = 1.1, gap = 1.1) {
  const step = size + gap;
  const halfW = w / 2;
  const halfD = d / 2;
  for (let x = -halfW + size / 2; x <= halfW - size / 2 + 0.01; x += step) {
    box(parent, size, size * 1.5, size * 0.8, material, x, y + size * 0.75, -halfD);
    box(parent, size, size * 1.5, size * 0.8, material, x, y + size * 0.75, halfD);
  }
  for (let z = -halfD + size / 2; z <= halfD - size / 2 + 0.01; z += step) {
    box(parent, size * 0.8, size * 1.5, size, material, -halfW, y + size * 0.75, z);
    box(parent, size * 0.8, size * 1.5, size, material, halfW, y + size * 0.75, z);
  }
}

function stairs(parent, width, steps, rise, run, material, x = 0, z = 0) {
  for (let i = 0; i < steps; i++) {
    box(
      parent,
      width - i * (width / (steps * 6)),
      rise,
      run,
      material,
      x,
      rise / 2 + i * rise,
      z + i * run
    );
  }
}

function arch(parent, w, h, depth, material, x = 0, y = 0, z = 0) {
  box(parent, w, h * 0.62, depth, material, x, y + h * 0.31, z);
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(w / 2, w / 2, depth, 18, 1, false, 0, Math.PI),
    material
  );
  top.rotation.z = Math.PI / 2;
  top.rotation.y = Math.PI / 2;
  top.position.set(x, y + h * 0.62, z);
  top.castShadow = true;
  parent.add(top);
}

function palm(parent, x, z, scale = 1) {
  const trunk = cyl(parent, 0.18 * scale, 0.28 * scale, 5 * scale, mat(0x6b4a2f), x, 2.5 * scale, z, 6);
  trunk.rotation.z = 0.06;
  const crown = new THREE.Group();
  crown.position.set(x, 5 * scale, z);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(0.35 * scale, 2.6 * scale, 4),
      mat(C.green, { roughness: 1 })
    );
    leaf.position.y = 0.4 * scale;
    leaf.rotation.z = Math.PI / 2.6;
    leaf.rotation.y = (i / 7) * Math.PI * 2;
    crown.add(leaf);
  }
  parent.add(crown);
}

/* ------------------------------------------------------------- LIGHTHOUSE */
function lighthouse() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const stoneDark = mat(C.stoneDark);
  const gold = mat(C.gold, { emissive: 0x8a5c12, emissiveIntensity: 0.55, metalness: 0.35, roughness: 0.4 });

  box(g, 16, 3, 16, stoneDark, 0, 1.5, 0);
  box(g, 11, 7, 11, stone, 0, 6.5, 0);
  box(g, 2.4, 3.4, 0.3, mat(0x2a1d14), 0, 4.1, 5.55);
  cyl(g, 4.6, 5.6, 11, stone, 0, 15.5, 0, 16);
  cyl(g, 3.3, 4.7, 7, stone, 0, 24.5, 0, 16);
  cyl(g, 4.3, 4.3, 0.65, stoneDark, 0, 28.1, 0, 24);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.1, 8, 32), stoneDark);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 28.7;
  g.add(rail);
  cyl(g, 3.5, 3.5, 1.2, stoneDark, 0, 28.9, 0, 16);
  cyl(g, 2.1, 2.1, 3, gold, 0, 30.7, 0, 16);
  cone(g, 2.7, 3.2, mat(C.roof), 0, 33.8, 0, 16);
  cyl(g, 0.12, 0.18, 5, mat(0x4a3a24), 0, 37.5, 0, 8);
  const dark = mat(0x2a1d14);
  box(g, 0.8, 2.4, 0.3, dark, -1.7, 18.4, 4.95);
  box(g, 0.8, 2.4, 0.3, dark, 1.7, 18.4, 4.95);
  box(g, 0.7, 2.0, 0.3, dark, -1.3, 23.6, 4.15);
  box(g, 0.7, 2.0, 0.3, dark, 1.3, 23.6, 4.15);

  // light beam
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(5.5, 42, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffdf9a,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  beam.rotation.z = -Math.PI / 2;
  beam.position.set(19, 30.7, 0);
  g.add(beam);

  const light = new THREE.PointLight(0xffd08a, 6, 70, 2);
  light.position.set(0, 30.7, 0);
  g.add(light);

  return g;
}

/* ----------------------------------------------------------- OLD LIBRARY */
function libraryOld() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const stoneDark = mat(C.stoneDark);

  box(g, 26, 2, 20, stoneDark, 0, 1, 0);
  stairs(g, 20, 4, 0.5, 2.2, stone, 0, 9);

  box(g, 18, 7, 13, stone, 0, 5.5, 0);

  for (let i = 0; i < 7; i++) {
    const x = -7.5 + i * 2.5;
    cyl(g, 0.55, 0.68, 7, stone, x, 5.5, 7.2, 12);
    box(g, 1.3, 0.4, 1.3, stoneDark, x, 9.2, 7.2);
  }

  box(g, 21, 1.4, 15.5, stoneDark, 0, 10.2, 0);

  const shape = new THREE.Shape();
  shape.moveTo(-11, 0);
  shape.lineTo(11, 0);
  shape.lineTo(0, 4.6);
  shape.lineTo(-11, 0);
  const pediment = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 15, bevelEnabled: false }),
    stone
  );
  pediment.position.set(0, 10.9, -7.5);
  pediment.castShadow = pediment.receiveShadow = true;
  g.add(pediment);

  box(g, 6, 4, 3, stoneDark, 0, 13.2, 6.2);
  box(g, 3.4, 1.2, 1, mat(C.gold), 0, 14.2, 7.8);

  return g;
}

/* --------------------------------------------------------------- TEMPLE */
function temple() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const stoneDark = mat(C.stoneDark);
  const water = new THREE.MeshStandardMaterial({
    color: 0x2f8fa3,
    roughness: 0.15,
    metalness: 0.5,
    transparent: true,
    opacity: 0.8,
  });

  box(g, 24, 2, 22, stoneDark, 0, 1, 0);
  stairs(g, 14, 7, 0.42, 1.5, stone, 0, 10.5);
  box(g, 18, 1.5, 16, stone, 0, 2.7, -1);

  for (let i = 0; i < 6; i++) {
    const x = -7 + i * 2.8;
    cyl(g, 0.5, 0.62, 8, stone, x, 7.4, 5.6, 12);
    cyl(g, 0.5, 0.62, 8, stone, x, 7.4, -7.6, 12);
  }
  box(g, 17, 1.1, 16, stoneDark, 0, 11.7, -1);
  box(g, 6.5, 5, 6.5, stone, 0, 8.2, -1);
  cone(g, 4.6, 2, mat(C.roof), 0, 12.8, -1, 4);

  box(g, 6, 0.35, 9, water, -11, 0.5, 1);
  box(g, 6, 0.35, 9, water, 11, 0.5, 1);

  return g;
}

/* --------------------------------------------------------------- COLUMN */
function column() {
  const g = new THREE.Group();
  const stone = mat(0x9aa0a6, { roughness: 0.7 });
  const base = mat(0x7c6a4f);

  box(g, 9, 2, 9, base, 0, 1, 0);
  box(g, 6.5, 1.4, 6.5, base, 0, 2.7, 0);
  cyl(g, 1.0, 1.25, 17, stone, 0, 11.9, 0, 24);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    box(g, 0.16, 16.5, 0.16, stone, Math.cos(a) * 1.05, 11.9, Math.sin(a) * 1.05);
  }
  box(g, 2.6, 1, 2.6, base, 0, 20.9, 0);
  cyl(g, 0.8, 0.9, 1.6, stone, 0, 22.2, 0, 12);
  box(g, 1.4, 1.6, 1.4, base, 0, 23.6, 0);

  return g;
}

/* -------------------------------------------------------------- THEATRE */
function theatre() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const stoneDark = mat(C.stoneDark);

  box(g, 34, 1.2, 28, stoneDark, 0, 0.6, 0);

  for (let i = 0; i < 6; i++) {
    const outer = 14 - i * 2.05;
    const inner = outer - 1.9;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 48, 1, 0, Math.PI),
      stone
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 1.2 + i * 0.55, 2);
    ring.castShadow = ring.receiveShadow = true;
    g.add(ring);
  }

  box(g, 20, 2.2, 5, stone, 0, 2.1, -10);
  for (let i = 0; i < 6; i++) {
    cyl(g, 0.4, 0.5, 5, stone, -8 + i * 3.2, 5, -12.5, 10);
  }
  box(g, 20, 0.8, 3, stoneDark, 0, 7.6, -12.5);

  return g;
}

/* ------------------------------------------------------------ CATACOMBS */
function catacombs() {
  const g = new THREE.Group();
  const rock = mat(0x8f7a58, { roughness: 1 });
  const dark = mat(C.dark);

  box(g, 26, 2, 24, mat(0xb59d73), 0, 1, 0);
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(11, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    rock
  );
  mound.position.set(0, 2, 0);
  mound.scale.y = 0.55;
  mound.castShadow = mound.receiveShadow = true;
  g.add(mound);

  box(g, 5.5, 5.5, 1.2, dark, 0, 4.7, 10.4);
  arch(g, 4.6, 3.6, 0.9, dark, 0, 3.4, 11.1);

  const stone = mat(C.stone);
  cyl(g, 0.34, 0.42, 4.2, stone, -3.1, 4.2, 10.2, 10);
  cyl(g, 0.34, 0.42, 4.2, stone, 3.1, 4.2, 10.2, 10);
  stairs(g, 7, 5, 0.35, 1.1, stone, 0, 12);

  return g;
}

/* --------------------------------------------------------------- CITADEL */
function citadel() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const stoneDark = mat(C.stoneDark);
  const cap = mat(0xe3c995);

  box(g, 36, 2, 36, mat(0xcbb287), 0, 1, 0);

  const wallH = 5;
  const wallT = 1.6;
  const W = 28;
  box(g, W * 2, wallH, wallT, stone, 0, wallH / 2 + 2, -W);
  box(g, W * 2, wallH, wallT, stone, 0, wallH / 2 + 2, W);
  box(g, wallT, wallH, W * 2, stone, -W, wallH / 2 + 2, 0);
  box(g, wallT, wallH, W * 2, stone, W, wallH / 2 + 2, 0);

  const wy = 2 + wallH;
  merlons(g, W * 2, W * 2, wy, cap, 1.15, 1.05);

  [[-W, -W], [W, -W], [-W, W], [W, W]].forEach(([x, z]) =>
    cyl(g, 2.4, 2.9, 8, stone, x, 2 + 4, z, 16)
  );

  const K = 8;
  const keepH = 14;
  box(g, K * 2, keepH, K * 2, stone, 0, 2 + keepH / 2, 0);
  box(g, K * 2 + 1.4, 1.2, K * 2 + 1.4, cap, 0, 2.3, 0);
  merlons(g, K * 2, K * 2, 2 + keepH, cap, 1.2, 1.0);

  [[-K, -K], [K, -K], [-K, K], [K, K]].forEach(([x, z]) =>
    cyl(g, 2.2, 2.5, keepH + 2, stone, x, 2 + (keepH + 2) / 2, z, 16)
  );

  box(g, 8, 4.5, 8, stone, 0, 2 + keepH + 2.2, 0);
  merlons(g, 8, 8, 2 + keepH + 4.4, cap, 1, 0.9);

  arch(g, 4, 5, 0.6, mat(C.dark), 0, 2.2, K + 0.6);

  const pole = cyl(g, 0.1, 0.14, 8, mat(0x4a3a24), 0, 2 + keepH + 10, 0, 8);
  pole.castShadow = true;
  const flagColors = [0xce1126, 0xffffff, 0x111111];
  flagColors.forEach((color, i) => {
    const f = box(g, 3.4, 0.8, 0.08, mat(color, { roughness: 0.9 }), 1.8, 2 + keepH + 12.8 - i * 0.8, 0);
    f.castShadow = false;
  });

  return g;
}

/* ---------------------------------------------------------------- MOSQUE */
function mosque() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const white = mat(0xece1c8);
  const gold = mat(C.gold, { emissive: 0x5a3f12, emissiveIntensity: 0.35 });
  const dark = mat(C.dark);

  box(g, 26, 3, 20, mat(C.stoneDark), 0, 1.5, 0);
  box(g, 20, 8, 15, white, 0, 7, 0);
  cyl(g, 5.2, 5.4, 2.5, white, 0, 12.2, 0, 28);
  dome(g, 5.2, gold, 0, 13.2, 0, 0.9);

  dome(g, 2.6, gold, -7.2, 11.6, 3.5);
  dome(g, 2.6, gold, 7.2, 11.6, 3.5);

  arch(g, 3.6, 5, 0.5, dark, 0, 3.2, 7.6);

  [-9.5, 9.5].forEach((x) => {
    cyl(g, 0.75, 0.95, 22, white, x, 13, -6.5, 14);
    cyl(g, 1.35, 1.35, 0.5, mat(C.gold), x, 19.5, -6.5, 14);
    cyl(g, 0.55, 0.75, 5, white, x, 26, -6.5, 14);
    cone(g, 1.1, 2.6, mat(C.roof), x, 29.8, -6.5, 12);
  });

  for (let i = 0; i < 5; i++) {
    arch(g, 1.2, 2.4, 0.3, dark, -6 + i * 3, 4.2, 7.55);
  }

  return g;
}

/* ---------------------------------------------------------------- PALACE */
function palace() {
  const g = new THREE.Group();
  const stone = mat(0xe8dcc3);
  const stoneDark = mat(C.stoneDark);
  const roof = mat(C.roof);

  box(g, 38, 2, 18, stoneDark, 0, 1, 0);
  box(g, 34, 7, 14, stone, 0, 5.5, 0);
  box(g, 12, 10, 15, stone, 0, 7, 0);
  dome(g, 4.2, mat(C.gold), 0, 12.2, 0);
  dome(g, 2.4, mat(C.gold), -12, 10.2, 0);
  dome(g, 2.4, mat(C.gold), 12, 10.2, 0);

  for (let i = 0; i < 10; i++) {
    const x = -15 + i * 3.3;
    cyl(g, 0.42, 0.5, 5, stone, x, 4, 7.4, 10);
  }
  box(g, 34, 0.9, 2, roof, 0, 6.7, 7.3);

  for (let i = 0; i < 6; i++) {
    arch(g, 1.4, 2.8, 0.3, mat(C.dark), -13.5 + i * 5.4, 3.8, 7.05);
  }

  return g;
}

/* --------------------------------------------------------------- MONTAZA */
function montaza() {
  const g = new THREE.Group();
  const stone = mat(0xeadfc6);
  const stoneDark = mat(C.stoneDark);
  const roof = mat(C.roof);
  const green = mat(C.green, { roughness: 1 });

  box(g, 36, 2, 22, stoneDark, 0, 1, 0);
  box(g, 26, 6.5, 13, stone, 0, 5, 0);
  box(g, 9, 12, 9, stone, 0, 8.5, 0);
  dome(g, 3.6, mat(C.gold), 0, 14.4, 0);
  cone(g, 4.2, 3, roof, 0, 18.4, 0, 8);

  [-10, 10].forEach((x) => {
    box(g, 5.5, 9, 5.5, stone, x, 6.5, 0);
    cone(g, 3.6, 3.4, roof, x, 12.6, 0, 8);
  });

  box(g, 26, 0.8, 2.4, roof, 0, 8.6, 6.4);
  for (let i = 0; i < 7; i++) {
    arch(g, 1.3, 2.6, 0.3, mat(C.dark), -7.5 + i * 2.5, 4, 6.55);
  }

  for (let i = 0; i < 5; i++) {
    box(g, 3.4, 0.5, 1.2, green, -10 + i * 5, 0.55, 10);
  }
  palm(g, -14, 12, 0.9);
  palm(g, 13.5, 12.5, 0.8);
  palm(g, 15.5, 9.5, 0.65);

  return g;
}

/* ---------------------------------------------------------------- MUSEUM */
function museum() {
  const g = new THREE.Group();
  const stone = mat(0xe0d3b8);
  const stoneDark = mat(C.stoneDark);

  box(g, 30, 2, 20, stoneDark, 0, 1, 0);
  stairs(g, 22, 4, 0.45, 1.8, stone, 0, 10.5);
  box(g, 22, 7.5, 14, stone, 0, 5.2, 0);

  for (let i = 0; i < 6; i++) {
    const x = -7.5 + i * 3;
    cyl(g, 0.55, 0.68, 7, stone, x, 5.4, 7.6, 12);
  }
  box(g, 24, 1.3, 16, stoneDark, 0, 9.5, 0);

  const shape = new THREE.Shape();
  shape.moveTo(-12, 0);
  shape.lineTo(12, 0);
  shape.lineTo(0, 4.2);
  shape.lineTo(-12, 0);
  const pediment = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 16, bevelEnabled: false }),
    stone
  );
  pediment.position.set(0, 10.1, -8);
  pediment.castShadow = true;
  g.add(pediment);

  return g;
}

/* ----------------------------------------------------------- NEW LIBRARY */
function libraryNew() {
  const g = new THREE.Group();
  const granite = mat(0x8a8f96, { roughness: 0.65, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({
    color: C.glass,
    roughness: 0.12,
    metalness: 0.65,
    transparent: true,
    opacity: 0.92,
  });
  const water = new THREE.MeshStandardMaterial({
    color: 0x2f8fa3,
    roughness: 0.1,
    metalness: 0.6,
    transparent: true,
    opacity: 0.85,
  });

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 0.5, 64), granite);
  plaza.position.y = 0.25;
  plaza.receiveShadow = true;
  g.add(plaza);

  box(g, 34, 0.3, 7, water, 0, 0.55, 18);
  box(g, 29, 0.3, 7, water, 0, 0.55, -18);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 15.5, 2.4, 64), granite);
  base.position.y = 1.7;
  base.castShadow = base.receiveShadow = true;
  g.add(base);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(14.4, 14.4, 2.2, 64), glass);
  drum.position.y = 4;
  drum.castShadow = drum.receiveShadow = true;
  g.add(drum);

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(14.6, 14.6, 3.2, 64), glass);
  disc.position.y = 7.8;
  disc.rotation.z = THREE.MathUtils.degToRad(-16);
  disc.castShadow = disc.receiveShadow = true;
  g.add(disc);

  // A low, tilted roof grid instead of tall fins.
  const roof = new THREE.Group();
  roof.position.y = 7.8;
  roof.rotation.z = THREE.MathUtils.degToRad(-16);
  g.add(roof);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = box(roof, 0.16, 0.26, 25, granite, 0, 1.68, 0);
    rib.rotation.y = a;
  }
  for (const radius of [5.4, 9.2, 12.8]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.11, 8, 64), granite);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.7;
    roof.add(ring);
  }

  const sun = new THREE.Mesh(new THREE.SphereGeometry(1.35, 24, 16), mat(C.gold, {
    emissive: 0xb27b1f,
    emissiveIntensity: 0.9,
    metalness: 0.6,
    roughness: 0.3,
  }));
  sun.position.set(0, 11.2, 0);
  g.add(sun);

  return g;
}

/* ------------------------------------------------------------ HEPTASTADION */
function heptastadion() {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const dark = mat(C.stoneDark);
  const water = mat(0x2c6d78, { transparent: true, opacity: 0.72, roughness: 0.25, metalness: 0.15 });

  // Two water strips, with the long causeway between them.
  box(g, 40, 0.12, 10, water, 0, 0.05, 12);
  box(g, 40, 0.12, 10, water, 0, 0.05, -12);

  box(g, 38, 1.4, 5.2, dark, 0, 0.8, 0);
  box(g, 38, 0.5, 4.2, stone, 0, 1.65, 0);

  // Piers and a rhythm of arches.
  for (let x = -16; x <= 16; x += 3.2) {
    box(g, 1.0, 2.2, 4.6, stone, x, 2.7, 0);
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.25, 4.4, 14, 1, false, 0, Math.PI),
      dark
    );
    arch.rotation.z = Math.PI / 2;
    arch.rotation.y = Math.PI / 2;
    arch.position.set(x + 1.6, 3.8, 0);
    arch.castShadow = true;
    g.add(arch);
  }

  // The water channel carried on top.
  box(g, 38, 0.45, 2.4, stone, 0, 4.7, 0);
  box(g, 38, 0.18, 0.7, mat(0x2c6d78, { roughness: 0.3 }), 0, 5.02, 0);

  // Gate towers at both ends.
  for (const x of [-18.4, 18.4]) {
    box(g, 3.2, 7.2, 6.2, stone, x, 3.6, 0);
    box(g, 2.2, 1.1, 1.1, dark, x, 4.1, 2.8);
    cone(g, 2.0, 2.4, mat(C.roof), x, 8.0, 0, 4);
  }

  // A few palms and rocks on the island end.
  for (let i = 0; i < 5; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + i * 0.08, 0), dark);
    rock.position.set(-21 + i * 0.9, 0.45, 3.4 - i * 0.5);
    rock.castShadow = true;
    g.add(rock);
  }
  palm(g, -22, -4, 0.8);
  palm(g, 22, 4, 0.7);

  return g;
}

export const MODELS = {
  lighthouse,
  libraryOld,
  temple,
  serapeum: temple,
  column,
  theatre,
  catacombs,
  citadel,
  mosque,
  palace,
  montaza,
  museum,
  libraryNew,
  heptastadion,
};

export function buildModel(kind) {
  const fn = MODELS[kind] || MODELS.museum;
  return fn();
}

/** Dispose every geometry/material in a group (used by the mini viewers). */
export function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}
