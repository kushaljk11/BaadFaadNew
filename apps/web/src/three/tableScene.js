/**
 * The landing-page story, driven by one number.
 *   0 friends at the table   1 the bill lands      2 it is scanned
 *   3 the table splits       4 everyone has paid
 */
import {
  NeutralToneMapping, DirectionalLight, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, SphereGeometry, CylinderGeometry, Vector3, WebGLRenderer, Color,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { chiya, clay, coin, COLORS, friend, momo, plate, receipt, steamer, tag, wedge } from "./models";

export const SHARES = ["840", "1,210", "610", "950", "640"];
const N = 5;
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (p, a, b) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const back = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/** Most pixels per point, from best to cheapest. */
const SHARPNESS = [1.75, 1.35, 1];

// Camera per chapter: x, y, z, then the height it looks at.
const VIEWS = [[0, 5.4, 9.6, 0.65], [0, 3.7, 10.4, 1.15], [0, 3.5, 9.3, 1.6], [0, 8.6, 8.6, 0.2], [0, 4.4, 10, 0.85]];

export function createTableScene(canvas, { gentle = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !gentle });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  scene.add(new HemisphereLight("#ffffff", "#bfe3d0", 0.55));
  const sun = new DirectionalLight("#fff1d6", 2.1);
  sun.position.set(-4, 9, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 });
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.5;
  floor.receiveShadow = true;
  scene.add(floor);

  const camera = new PerspectiveCamera(33, 1, 0.1, 60);
  const world = new Group();
  scene.add(world);

  const leg = new Mesh(new CylinderGeometry(0.28, 0.34, 1.25, 28), clay("#0f8f60"));
  leg.position.y = -0.82;
  const foot = new Mesh(new CylinderGeometry(0.9, 1, 0.14, 40), clay("#0f8f60"));
  foot.position.y = -1.42;
  [leg, foot].forEach((m) => { m.castShadow = true; m.receiveShadow = true; world.add(m); });

  // Seats: a share of table, its food, and its friend, all around one angle.
  const looks = [
    { color: COLORS.marigold, skin: 0, style: "topi" },
    { color: COLORS.blue, skin: 1, style: "short" },
    { color: COLORS.coral, skin: 2, style: "bun" },
    { color: COLORS.purple, skin: 3, style: "curly" },
    { color: COLORS.teal, skin: 4, style: "long", hair: "#3b2116" },
  ];
  const seats = looks.map((look, i) => {
    const angle = (i / N) * Math.PI * 2 + Math.PI / 2 + Math.PI / N; // Leaves a gap facing the camera.
    const pivot = new Group();
    pivot.rotation.y = -angle;
    const share = new Group();
    share.add(wedge(N, 2.25, i % 2 ? COLORS.mintDeep : COLORS.mint));
    const dish = new Group();
    dish.add(plate());
    const food = [momo(0.62), momo(0.62)];
    food.forEach((m, k) => { m.position.set(k ? 0.1 : -0.1, 0.05, k ? 0.09 : -0.08); m.rotation.y = i + k; dish.add(m); });
    dish.position.set(1.62, 0, 0);
    const cup = chiya();
    cup.position.set(1.6, 0, 0.56);
    share.add(dish, cup);
    const person = friend(look);
    person.position.set(3.02, -1.42, 0);
    person.rotation.y = -Math.PI / 2;
    person.scale.setScalar(1.06);
    pivot.add(share, person);
    world.add(pivot);
    const amount = tag(`रु ${SHARES[i]}`);
    const tick = tag("ok");
    scene.add(amount, tick);
    return { angle, pivot, share, person, amount, tick, dir: new Vector3(Math.cos(angle), 0, Math.sin(angle)) };
  });

  const basket = steamer();
  world.add(basket);
  const bill = receipt();
  scene.add(bill);

  // Coins travel from four friends to the one who paid.
  const PAYER = 2;
  const coins = [];
  seats.forEach((seat, i) => {
    if (i === PAYER) return;
    for (let k = 0; k < 4; k += 1) { const c = coin(0.2); c.visible = false; coins.push({ c, i, k }); scene.add(c); }
  });

  const steam = Array.from({ length: 9 }, (_, i) => {
    const puff = new Mesh(new SphereGeometry(0.16, 14, 10), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false }));
    puff.userData.offset = i / 9;
    world.add(puff);
    return puff;
  });

  const PIECES = 130;
  const confetti = new InstancedMesh(new PlaneGeometry(0.13, 0.2), new MeshStandardMaterial({ side: 2, roughness: 0.6 }), PIECES);
  const palette = [COLORS.marigold, COLORS.mint, COLORS.coral, COLORS.blue, COLORS.purple, "#ffffff"].map((c) => new Color(c));
  const bits = Array.from({ length: PIECES }, (_, i) => {
    confetti.setColorAt(i, palette[i % palette.length]);
    const r = (n) => Math.abs(Math.sin(i * n) * 43758.5453) % 1;
    return { x: (r(12.9) - 0.5) * 9, z: (r(78.2) - 0.5) * 7, y: r(39.4) * 7, v: 0.5 + r(9.1) * 0.8, s: r(3.7) * 6 };
  });
  confetti.frustumCulled = false;
  scene.add(confetti);
  const dummy = new Object3D();
  const v = new Vector3();
  const from = new Vector3();
  const to = new Vector3();

  let frame = { w: 1, h: 1, x: 0, y: 0, zoom: 1 };
  const look = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };

  let level = 0;
  function resize(w, h, { x = 0, y = 0, zoom = 1, } = {}) {
    frame = { w, h, x, y, zoom };
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SHARPNESS[level]));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.zoom = zoom;
    camera.setViewOffset(w, h, -x * w, -y * h, w, h);
    camera.updateProjectionMatrix();
  }

  /** Draw chapter position `p` (0 to 4) at `t` seconds. */
  function draw(p, t) {
    look.x += (target.x - look.x) * 0.06;
    look.y += (target.y - look.y) * 0.06;

    const a = Math.min(3, Math.floor(p));
    const k = ease(p, a, a + 1);
    const view = VIEWS[a].map((value, i) => mix(value, VIEWS[a + 1][i], k));
    camera.position.set(view[0] + look.x * 1.3, view[1] - look.y * 0.8, view[2]);
    camera.lookAt(0, view[3], 0);

    const land = ease(p, 0.25, 0.85);
    const scan = ease(p, 1.25, 1.75);
    const leave = ease(p, 2.2, 2.7);
    const split = ease(p, 2.35, 2.95) * (1 - ease(p, 3.2, 3.7));
    const pay = clamp((p - 3.15) / 0.75);
    const party = ease(p, 3.6, 3.95);
    const idle = 1 - scan * 0.6;

    world.rotation.y = Math.sin(t * 0.25) * 0.09 + look.x * 0.12 + ease(p, 2.2, 3) * Math.PI * 0.4 - ease(p, 3.1, 3.9) * Math.PI * 0.4;

    basket.position.y = Math.max(0, Math.sin(ease(p, 0.72, 1) * Math.PI) * 0.16);
    basket.scale.setScalar(Math.max(0.001, 1 - split));
    basket.userData.momos.forEach((m, i) => { m.rotation.y = i + Math.sin(t * 0.8 + i) * 0.12; });
    steam.forEach((puff) => {
      const life = (t * 0.22 + puff.userData.offset) % 1;
      const turn = puff.userData.offset * 21;
      puff.position.set(Math.sin(turn + life * 3) * 0.3, 0.7 + life * 1.5, Math.cos(turn + life * 2) * 0.3);
      puff.scale.setScalar(0.5 + life * 1.5);
      puff.material.opacity = Math.sin(life * Math.PI) * 0.3 * (1 - land);
    });

    // The bill
    const drop = land < 1 ? back(land) : 1;
    bill.visible = p > 0.25 && leave < 0.999;
    bill.position.set(0, mix(8.5, 2.35, drop) + Math.sin(t * 1.3) * 0.05 + leave * 5, mix(0.4, 1.7, scan));
    bill.rotation.set(-0.12 + (1 - land) * 0.9, Math.sin(t * 0.7) * 0.12 * idle + (1 - land) * 3 + leave * 2.4, Math.sin(t * 0.9) * 0.03 + (1 - land) * 0.6);
    bill.scale.setScalar(mix(0.92, 1.08, scan) * (1 - leave * 0.6));
    const { scan: beam, height } = bill.userData;
    beam.visible = scan > 0.05 && leave < 0.3;
    beam.position.y = Math.cos(t * 1.9) * height * 0.44;

    seats.forEach((seat, i) => {
      const { person, share } = seat;
      const phase = t * 1.6 + i * 1.3;
      const shock = land * (1 - ease(p, 1.4, 1.9));
      const hop = party * Math.abs(Math.sin(t * 4.2 + i * 0.9)) * 0.42;
      share.position.x = split * 0.62;
      share.position.y = split * 0.12 * Math.sin(phase);
      person.position.x = 3.02 + shock * 0.24 + split * 0.55;
      person.position.y = -1.42 + Math.sin(phase) * 0.025 + hop;
      person.rotation.z = -shock * 0.17;
      const squash = 1 + Math.sin(phase) * 0.012 - (hop < 0.06 ? party * 0.05 : 0);
      person.scale.set(1.06 / squash, 1.06 * squash, 1.06 / squash);
      const { head, hands } = person.userData;
      head.rotation.y = Math.sin(t * 0.7 + i * 2) * 0.22 * idle + shock * (i % 2 ? 0.7 : -0.7);
      head.rotation.x = 0.12 - shock * 0.22 + Math.sin(phase * 0.7) * 0.04;
      hands.forEach((hand, s) => {
        const side = s ? 1 : -1;
        hand.position.set(side * (0.5 + shock * 0.12), 0.86 + shock * 0.42 + party * (0.62 + Math.sin(t * 8 + s * 2 + i) * 0.12), 0.34 - party * 0.2);
      });

      person.userData.head.getWorldPosition(v);
      [[seat.amount, ease(p, 2.55 + i * 0.05, 2.85 + i * 0.05) * (1 - ease(p, 3.25 + i * 0.05, 3.4 + i * 0.05))], [seat.tick, ease(p, 3.45 + i * 0.05, 3.65 + i * 0.05)]].forEach(([label, show]) => {
        label.visible = show > 0.01;
        label.position.set(v.x, v.y + 1.02 + Math.sin(phase) * 0.04, v.z);
        label.quaternion.copy(camera.quaternion);
        label.scale.setScalar(Math.max(0.001, back(show)) * 0.95);
      });
    });

    seats[PAYER].person.userData.head.getWorldPosition(to);
    to.y -= 0.7;
    coins.forEach(({ c, i, k: n }) => {
      const q = clamp((pay - n * 0.09 - (i % 3) * 0.05) / 0.6);
      c.visible = q > 0.001 && q < 0.999;
      if (!c.visible) return;
      seats[i].person.userData.head.getWorldPosition(from);
      from.y -= 0.5;
      const e = q * q * (3 - 2 * q);
      c.position.lerpVectors(from, to, e);
      c.position.y += Math.sin(q * Math.PI) * (2 + n * 0.25);
      c.rotation.set(q * 9 + n, n, q * 6);
      c.scale.setScalar(Math.min(1, Math.sin(q * Math.PI) * 4) * 1.15);
    });

    confetti.visible = party > 0.01;
    if (confetti.visible) {
      bits.forEach((b, i) => {
        dummy.position.set(b.x + Math.sin(t + b.s) * 0.3, 6 - ((b.y + t * b.v) % 7.4), b.z);
        dummy.rotation.set(t * b.v * 3 + b.s, t * 1.4 + b.s, b.s);
        dummy.scale.setScalar(party);
        dummy.updateMatrix();
        confetti.setMatrixAt(i, dummy.matrix);
      });
      confetti.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  return {
    resize,
    draw,
    point: (x, y) => { target.x = x; target.y = y; },
    /**
     * Draw every chapter once, tiny and unseen, with a pause after each. Things
     * that first appear later (coins, tags, confetti) then never cause a stutter.
     */
    warm: async () => {
      await renderer.compileAsync(scene, camera);
      renderer.setSize(32, 32, false);
      for (const p of [0, 0.6, 1.5, 2.3, 2.7, 3, 3.4, 3.7, 4]) {
        draw(p, 0);
        await new Promise((next) => { setTimeout(next, 30); });
      }
      resize(frame.w, frame.h, frame);
    },
    /** One step cheaper: less sharp first, then shadows that stand still. */
    lighten: () => {
      if (level < SHARPNESS.length - 1) { level += 1; resize(frame.w, frame.h, frame); }
      else renderer.shadowMap.autoUpdate = false;
    },
    dispose: () => { pmrem.dispose(); scene.environment?.dispose(); scene.traverse((o) => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); }); renderer.dispose(); },
  };
}
