/**
 * Clay-style models built in code, so there are no 3D files to download.
 * One unit is roughly the width of a friend's head.
 */
import {
  CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const COLORS = {
  leaf: "#00a368", mint: "#2af5a0", mintDeep: "#12d989", marigold: "#ffc02e", coral: "#ff6b4a", blue: "#4d8dff",
  purple: "#a46bff", teal: "#17b8c4", paper: "#fffdf7", ink: "#0c3326", dough: "#fff1dc", bamboo: "#e3a857", gold: "#ffb81f",
};

const cache = new Map();
export const clay = (color, roughness = 0.55, metalness = 0) => {
  const key = `${color}|${roughness}|${metalness}`;
  if (!cache.has(key)) cache.set(key, new MeshStandardMaterial({ color: new Color(color), roughness, metalness }));
  return cache.get(key);
};

const mesh = (geometry, material, x = 0, y = 0, z = 0) => {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

/** A pleated dumpling: a sphere pinched to a twist at the top. */
let momoGeometry;
export function momo(scale = 1) {
  if (!momoGeometry) {
    momoGeometry = new SphereGeometry(0.24, 56, 28);
    const pos = momoGeometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
      const h = y / 0.24;
      const up = Math.max(0, h);
      const pleat = 1 + Math.sin(Math.atan2(z, x) * 11 + h * 2.4) * 0.11 * Math.sin(Math.min(1, up * 1.15) * Math.PI);
      const pinch = 1 - 0.34 * up * up;
      pos.setXYZ(i, x * pleat * pinch * 1.12, (h < 0 ? y * 0.62 : y * 0.92) + 0.14, z * pleat * pinch * 1.12);
    }
    momoGeometry.computeVertexNormals();
  }
  const m = mesh(momoGeometry, clay(COLORS.dough, 0.5));
  m.scale.setScalar(scale);
  return m;
}

export function steamer() {
  const g = new Group();
  const bamboo = clay(COLORS.bamboo, 0.65);
  const dark = clay("#c4843a", 0.7);
  g.add(mesh(new CylinderGeometry(0.82, 0.78, 0.34, 48), bamboo, 0, 0.18));
  [0.03, 0.35].forEach((y) => {
    const rim = mesh(new TorusGeometry(0.82, 0.055, 12, 56), dark, 0, y);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
  });
  g.add(mesh(new CylinderGeometry(0.76, 0.76, 0.02, 40), clay("#f4cf91", 0.8), 0, 0.36));
  const pieces = [momo(1.05)];
  for (let i = 0; i < 6; i += 1) {
    const p = momo(1);
    p.position.set(Math.cos((i / 6) * Math.PI * 2) * 0.5, 0, Math.sin((i / 6) * Math.PI * 2) * 0.5);
    p.rotation.y = i;
    pieces.push(p);
  }
  pieces.forEach((p) => { p.position.y = 0.36; g.add(p); });
  g.userData.momos = pieces;
  return g;
}

export function chiya() {
  const g = new Group();
  g.add(mesh(new CylinderGeometry(0.14, 0.105, 0.32, 24), clay("#c9793b", 0.3), 0, 0.17));
  const rim = mesh(new TorusGeometry(0.14, 0.018, 8, 24), clay("#ffffff", 0.25), 0, 0.33);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  return g;
}

export function plate() {
  const p = mesh(new CylinderGeometry(0.34, 0.24, 0.06, 36), clay("#ffffff", 0.35), 0, 0.03);
  return p;
}

const SKINS = ["#e9b48a", "#c98a5e", "#f2c6a0", "#b97a50", "#deA276"];

/** A friend from the logo: round head, soft body. */
export function friend({ color, skin = 0, hair = "#2b1a14", style = "short" }) {
  const g = new Group();
  const profile = [[0, 0], [0.5, 0.02], [0.62, 0.16], [0.6, 0.5], [0.46, 0.9], [0.26, 1.14], [0, 1.2]].map(([x, y]) => new Vector2(x, y));
  g.add(mesh(new LatheGeometry(profile, 36), clay(color)));

  const head = new Group();
  head.position.y = 1.5;
  const skinMat = clay(SKINS[skin], 0.6);
  head.add(mesh(new SphereGeometry(0.44, 36, 28), skinMat));
  const black = clay("#1c1512", 0.25);
  [-1, 1].forEach((s) => {
    head.add(mesh(new SphereGeometry(0.05, 14, 12), black, s * 0.15, 0.03, 0.415));
    head.add(mesh(new SphereGeometry(0.06, 12, 10), clay("#f5876f", 0.8), s * 0.25, -0.1, 0.345));
    head.add(mesh(new SphereGeometry(0.075, 12, 10), skinMat, s * 0.44, -0.01, 0));
  });
  const mouth = mesh(new TorusGeometry(0.075, 0.018, 8, 18, Math.PI), black, 0, -0.1, 0.418);
  mouth.rotation.z = Math.PI;
  head.add(mouth);

  const hairMat = clay(hair, 0.8);
  if (style === "topi") {
    const under = mesh(new SphereGeometry(0.462, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat, 0, 0.02, -0.05);
    under.rotation.x = -0.5;
    head.add(under);
    // A Dhaka topi.
    head.add(mesh(new CylinderGeometry(0.3, 0.43, 0.34, 32), clay(COLORS.coral, 0.75), 0, 0.36, -0.02));
    [0.27, 0.37, 0.47].forEach((y, i) => {
      const band = mesh(new TorusGeometry(0.415 - i * 0.04, 0.022, 8, 36), clay(i % 2 ? "#ffffff" : COLORS.ink, 0.7), 0, y, -0.02);
      band.rotation.x = Math.PI / 2;
      head.add(band);
    });
  } else {
    const cap = mesh(new SphereGeometry(0.475, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat, 0, 0.03, -0.05);
    cap.rotation.x = -0.52;
    head.add(cap);
    if (style === "bun") head.add(mesh(new SphereGeometry(0.2, 20, 16), hairMat, 0, 0.55, -0.14));
    if (style === "long") head.add(mesh(new CapsuleGeometry(0.3, 0.42, 8, 24), hairMat, 0, -0.22, -0.26));
    if (style === "curly") {
      [[0, 0.46, 0.08], [0.26, 0.38, 0.06], [-0.26, 0.38, 0.06], [0.16, 0.44, -0.2], [-0.16, 0.44, -0.2]]
        .forEach(([x, y, z]) => head.add(mesh(new SphereGeometry(0.19, 16, 12), hairMat, x, y, z)));
    }
  }
  g.add(head);

  const hands = [-1, 1].map((s) => {
    const hand = mesh(new SphereGeometry(0.13, 18, 14), skinMat, s * 0.5, 0.86, 0.34);
    g.add(hand);
    return hand;
  });
  g.userData = { head, hands };
  return g;
}

/** One share of the round table, like a slice in the logo. */
export function wedge(count, radius, color) {
  const half = Math.PI / count;
  const shape = new Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i <= 20; i += 1) {
    const a = -half + (i / 20) * half * 2;
    shape.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  const geometry = new ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 4, bevelOffset: -0.045 });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -0.21, 0);
  return mesh(geometry, clay(color, 0.45));
}

function canvasTexture(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export const BILL = [["Buff momo x3", "1,050"], ["Chowmein x2", "900"], ["Sekuwa", "1,200"], ["Chiya x5", "400"], ["VAT and service", "700"]];

/** A printed bill with a torn bottom edge and a gentle curl. */
export function receipt() {
  const W = 1.9; const H = 2.75;
  const texture = canvasTexture(608, 880, (c, w, h) => {
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h - 34);
    for (let i = 0; i <= 16; i += 1) c.lineTo(w - (i + 0.5) * (w / 16), i % 2 ? h - 34 : h - 2);
    c.lineTo(0, h - 34); c.closePath();
    c.fillStyle = COLORS.paper; c.fill();
    c.fillStyle = COLORS.ink; c.textAlign = "center";
    c.font = '800 74px "Baloo 2", sans-serif'; c.fillText("Momo Night", w / 2, 116);
    c.strokeStyle = "#b9c9c0"; c.lineWidth = 5; c.setLineDash([16, 12]);
    [166, 640].forEach((y) => { c.beginPath(); c.moveTo(44, y); c.lineTo(w - 44, y); c.stroke(); });
    c.font = '600 42px "Mukta", sans-serif';
    BILL.forEach(([name, price], i) => {
      const y = 246 + i * 84;
      c.textAlign = "left"; c.fillText(name, 44, y);
      c.textAlign = "right"; c.fillText(price, w - 44, y);
    });
    c.font = '800 80px "Baloo 2", sans-serif';
    c.textAlign = "left"; c.fillText("Total", 44, 748);
    c.textAlign = "right"; c.fillText("4,250", w - 44, 748);
  });
  const geometry = new PlaneGeometry(W, H, 1, 28);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i += 1) pos.setZ(i, Math.sin((pos.getY(i) / H) * Math.PI * 1.3) * 0.13);
  geometry.computeVertexNormals();
  const paper = new Mesh(geometry, new MeshStandardMaterial({ map: texture, alphaTest: 0.5, side: DoubleSide, roughness: 0.85 }));
  paper.castShadow = true;
  const g = new Group();
  g.add(paper);
  const beam = new Mesh(new RoundedBoxGeometry(W + 0.5, 0.07, 0.07, 3, 0.03), new MeshBasicMaterial({ color: COLORS.leaf }));
  const glow = new Mesh(new PlaneGeometry(W + 0.3, 0.7), new MeshBasicMaterial({ color: COLORS.mint, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
  glow.position.y = 0.38;
  const scan = new Group();
  scan.add(beam, glow);
  scan.position.z = 0.22;
  scan.visible = false;
  g.add(scan);
  g.userData = { scan, height: H };
  return g;
}

export function coin(size = 0.26) {
  const g = new Group();
  const gold = clay(COLORS.gold, 0.3, 0.25);
  const disc = mesh(new CylinderGeometry(size, size, size * 0.3, 36), gold);
  const ring = mesh(new TorusGeometry(size * 0.82, size * 0.1, 10, 36), clay("#ffd66b", 0.3, 0.25), 0, size * 0.14);
  ring.rotation.x = Math.PI / 2;
  const face = new Mesh(new PlaneGeometry(size * 1.35, size * 1.35), new MeshStandardMaterial({
    map: canvasTexture(128, 128, (c) => {
      c.fillStyle = "#8a5200"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = '800 96px "Baloo 2", "Mukta", sans-serif'; c.fillText("रु", 64, 72);
    }),
    transparent: true, roughness: 0.6,
  }));
  face.rotation.x = -Math.PI / 2;
  face.position.y = size * 0.17;
  g.add(disc, ring, face);
  return g;
}

/** A speech-bubble tag with an amount, or a tick. */
export function tag(text) {
  const texture = canvasTexture(384, 200, (c, w, h) => {
    const done = text === "ok";
    c.fillStyle = done ? COLORS.leaf : "#ffffff";
    c.beginPath(); c.roundRect(done ? w / 2 - 78 : 8, 8, done ? 156 : w - 16, 148, 74); c.fill();
    c.beginPath(); c.moveTo(w / 2 - 26, 150); c.lineTo(w / 2 + 26, 150); c.lineTo(w / 2, h - 8); c.fill();
    if (done) {
      c.strokeStyle = "#fff"; c.lineWidth = 20; c.lineCap = "round"; c.lineJoin = "round";
      c.beginPath(); c.moveTo(w / 2 - 34, 84); c.lineTo(w / 2 - 8, 110); c.lineTo(w / 2 + 38, 56); c.stroke();
    } else {
      c.fillStyle = COLORS.ink; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = '800 88px "Baloo 2", "Mukta", sans-serif'; c.fillText(text, w / 2, 90);
    }
  });
  const m = new Mesh(new PlaneGeometry(1.35, 0.7), new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, toneMapped: false }));
  m.renderOrder = 5;
  return m;
}

export function phone() {
  const g = new Group();
  g.add(mesh(new RoundedBoxGeometry(1.5, 2.8, 0.2, 5, 0.1), clay(COLORS.ink, 0.35)));
  const screen = new Mesh(new PlaneGeometry(1.3, 2.56), new MeshBasicMaterial({
    toneMapped: false,
    map: canvasTexture(390, 768, (c, w, h) => {
      c.fillStyle = COLORS.mint; c.fillRect(0, 0, w, h);
      c.fillStyle = "#fff"; c.beginPath(); c.roundRect(45, 214, 300, 300, 36); c.fill();
      c.fillStyle = COLORS.ink;
      const s = 24;
      const cell = (x, y, n = 1) => c.fillRect(75 + x * s, 244 + y * s, s * n, s * n);
      [[0, 0], [7, 0], [0, 7]].forEach(([x, y]) => {
        cell(x, y, 3);
        c.fillStyle = "#fff"; c.fillRect(75 + x * s + 12, 244 + y * s + 12, 48, 48);
        c.fillStyle = COLORS.ink; c.fillRect(75 + (x + 1) * s, 244 + (y + 1) * s, s, s);
      });
      [[4, 0], [5, 2], [4, 3], [6, 4], [0, 4], [2, 5], [4, 5], [5, 6], [8, 4], [9, 5], [7, 6], [4, 8], [6, 8], [8, 7], [9, 9], [7, 9], [5, 9], [9, 7]].forEach(([x, y]) => cell(x, y));
    }),
  }));
  screen.position.z = 0.105;
  g.add(screen);
  return g;
}
