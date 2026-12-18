/**
 * world.ts — the pastel scene: gradient sky dome, lights, cream ground with a mint stage,
 * drifting clouds, ambient floating sparkles, and the bunny catcher (built from parametric
 * geometry only — no model files, no raw coordinate dumps in the hot loop).
 */

import * as THREE from "three";
import { PALETTE } from "./config";

export interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  bunny: THREE.Group;
  /** Reusable scratch vector — do not hold across calls. */
  scratch: THREE.Vector3;
  updateAmbient(dt: number, t: number): void;
  dispose(): void;
}

function skyDome(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial; geometry: THREE.SphereGeometry } {
  const geometry = new THREE.SphereGeometry(60, 24, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(PALETTE.skyTop) },
      mid: { value: new THREE.Color(PALETTE.skyMid) },
      bottom: { value: new THREE.Color(PALETTE.skyBottom) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 mid;
      uniform vec3 bottom;
      varying vec3 vPos;
      void main() {
        float h = clamp(normalize(vPos).y * 0.5 + 0.5, 0.0, 1.0);
        vec3 c = h > 0.5
          ? mix(mid, top, (h - 0.5) * 2.0)
          : mix(bottom, mid, h * 2.0);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return { mesh, material, geometry };
}

function makeCloud(material: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const puff = new THREE.SphereGeometry(1, 14, 10);
  const layout: Array<[number, number, number, number]> = [
    [0, 0, 0, 1],
    [1.05, -0.12, 0.15, 0.72],
    [-1.0, -0.15, -0.1, 0.66],
    [0.35, 0.4, -0.2, 0.62],
  ];
  for (const [x, y, z, s] of layout) {
    const m = new THREE.Mesh(puff, material);
    m.position.set(x, y, z);
    m.scale.set(s * 1.5, s * 0.85, s);
    g.add(m);
  }
  return g;
}

function makeBunny(): THREE.Group {
  const bunny = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: PALETTE.bunny, roughness: 0.95 });
  const pink = new THREE.MeshStandardMaterial({ color: PALETTE.bunnyInner, roughness: 0.9 });
  const blushMat = new THREE.MeshStandardMaterial({ color: PALETTE.bunnyBlush, roughness: 1 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: PALETTE.bunnyEye, roughness: 0.4 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 18), fur);
  body.scale.set(1, 0.92, 0.9);
  body.position.y = 0.5;
  bunny.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), fur);
  head.position.y = 1.12;
  bunny.add(head);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.5, 6, 12), fur);
    ear.position.set(0.18 * side, 1.78, -0.05);
    ear.rotation.z = -0.18 * side;
    bunny.add(ear);
    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.34, 6, 10), pink);
    inner.position.set(0.175 * side, 1.78, 0.045);
    inner.rotation.z = -0.18 * side;
    bunny.add(inner);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), eyeMat);
    eye.position.set(0.16 * side, 1.18, 0.37);
    bunny.add(eye);

    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), blushMat);
    blush.scale.set(1, 0.6, 0.5);
    blush.position.set(0.27 * side, 1.06, 0.3);
    bunny.add(blush);

    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), fur);
    paw.position.set(0.5 * side, 0.62, 0.32);
    bunny.add(paw);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), blushMat);
  nose.position.set(0, 1.1, 0.42);
  bunny.add(nose);

  // basket held in front of the bunny
  const basketMat = new THREE.MeshStandardMaterial({ color: PALETTE.basket, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: PALETTE.basketRim, roughness: 0.85 });
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.5, 0.42, 20, 1, true), basketMat);
  basket.material.side = THREE.DoubleSide;
  basket.position.set(0, 0.62, 0.85);
  bunny.add(basket);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), basketMat);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(0, 0.42, 0.85);
  bunny.add(bottom);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.05, 10, 24), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 0.83, 0.85);
  bunny.add(rim);

  return bunny;
}

export function buildWorld(canvas: HTMLCanvasElement): World {
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(PALETTE.fog, 24, 52);

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 130);
  camera.position.set(0, 4.6, 9.6);
  camera.lookAt(0, 1.5, 0);

  const sky = skyDome();
  scene.add(sky.mesh);

  scene.add(new THREE.AmbientLight(0xfff4ec, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2e0, 1.5);
  sun.position.set(5, 10, 6);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xd9c8ff, 0.45);
  fill.position.set(-6, 4, 2);
  scene.add(fill);

  const disposables: Array<{ dispose(): void }> = [sky.geometry, sky.material];

  const groundMat = new THREE.MeshStandardMaterial({ color: PALETTE.ground, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  disposables.push(ground.geometry, groundMat);

  const stageMat = new THREE.MeshStandardMaterial({ color: PALETTE.stage, roughness: 0.95 });
  const stage = new THREE.Mesh(new THREE.CircleGeometry(8.4, 48), stageMat);
  stage.rotation.x = -Math.PI / 2;
  stage.position.y = 0.01;
  scene.add(stage);
  disposables.push(stage.geometry, stageMat);

  const ringMat = new THREE.MeshStandardMaterial({ color: PALETTE.stageRing, roughness: 0.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(8.4, 0.14, 12, 64), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  scene.add(ring);
  disposables.push(ring.geometry, ringMat);

  // pastel candy pebbles scattered around the stage (outside the play lane)
  const pebbleColors = [PALETTE.macaron, PALETTE.donutFrost, PALETTE.star, PALETTE.heart, PALETTE.basket];
  const pebbleGeo = new THREE.SphereGeometry(1, 10, 8);
  disposables.push(pebbleGeo);
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: pebbleColors[i % pebbleColors.length], roughness: 1 });
    const pebble = new THREE.Mesh(pebbleGeo, mat);
    const a = (i / 14) * Math.PI * 2 + 0.35;
    const r = 10.5 + (i % 3) * 2.2;
    const s = 0.28 + (i % 4) * 0.12;
    pebble.scale.set(s, s * 0.55, s);
    pebble.position.set(Math.cos(a) * r, s * 0.3, Math.sin(a) * r * 0.7 - 1.5);
    scene.add(pebble);
    disposables.push(mat);
  }

  // clouds drifting across the sky
  const cloudMat = new THREE.MeshStandardMaterial({ color: PALETTE.cloud, roughness: 1 });
  disposables.push(cloudMat);
  const clouds: Array<{ g: THREE.Group; speed: number }> = [];
  for (let i = 0; i < 6; i++) {
    const g = makeCloud(cloudMat);
    const a = (i / 6) * Math.PI * 2;
    g.position.set(Math.cos(a) * 16, 6.5 + (i % 3) * 1.6, -8 - (i % 2) * 6 + Math.sin(a) * 3);
    const s = 1.1 + (i % 3) * 0.5;
    g.scale.setScalar(s);
    scene.add(g);
    clouds.push({ g, speed: 0.25 + (i % 3) * 0.12 });
  }

  // ambient sparkles drifting in the air
  const AMBIENT = 36;
  const ambGeo = new THREE.BufferGeometry();
  const ambPos = new Float32Array(AMBIENT * 3);
  const ambPhase = new Float32Array(AMBIENT);
  for (let i = 0; i < AMBIENT; i++) {
    ambPos[i * 3] = (Math.random() - 0.5) * 22;
    ambPos[i * 3 + 1] = 1 + Math.random() * 7;
    ambPos[i * 3 + 2] = -6 + Math.random() * 8;
    ambPhase[i] = Math.random() * Math.PI * 2;
  }
  ambGeo.setAttribute("position", new THREE.BufferAttribute(ambPos, 3));
  const ambMat = new THREE.PointsMaterial({
    color: 0xffd9ec, size: 0.12, transparent: true, opacity: 0.8,
    sizeAttenuation: true, depthWrite: false,
  });
  const ambient = new THREE.Points(ambGeo, ambMat);
  scene.add(ambient);
  disposables.push(ambGeo, ambMat);

  const bunny = makeBunny();
  scene.add(bunny);
  bunny.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      disposables.push(o.geometry);
      const m = o.material;
      if (Array.isArray(m)) disposables.push(...m); else disposables.push(m);
    }
  });

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener("resize", onResize);

  let time = 0;
  return {
    renderer,
    scene,
    camera,
    bunny,
    scratch: new THREE.Vector3(),
    updateAmbient(dt: number, t: number) {
      time = t;
      for (const c of clouds) {
        c.g.position.x += c.speed * dt;
        if (c.g.position.x > 26) c.g.position.x = -26;
      }
      const pos = ambGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < AMBIENT; i++) {
        pos.array[i * 3 + 1] += Math.sin(time * 0.8 + ambPhase[i]) * dt * 0.12;
      }
      pos.needsUpdate = true;
    },
    dispose() {
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
