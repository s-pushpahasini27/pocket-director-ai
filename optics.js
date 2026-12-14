import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Model dimensions use the 1536 x 1024 front elevation as a reference.
// Pivot at the optical axis, on the outer surface of the glass.
export function mountOptics(button, image, canvas, context) {
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const view = new T.OrthographicCamera(-1648, 1424, 1096, -952, 1, 5000);
  view.position.z = 2500;
  const body = new T.Group();
  scene.add(body);
  const map = new T.Texture(image);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  map.needsUpdate = true;
  const paint = new T.MeshBasicMaterial({ map, alphaTest: 0.48 });
  const satin = new T.MeshStandardMaterial({
    color: 0x222326,
    roughness: 0.54,
    metalness: 0.48,
  });
  const rubber = new T.MeshStandardMaterial({
    color: 0x131416,
    roughness: 0.85,
  });
  const steel = new T.MeshStandardMaterial({
    color: 0x55555a,
    metalness: 0.7,
    roughness: 0.4,
  });
  const red = new T.MeshStandardMaterial({ color: 0xac0f0e });
  const mesh = (geo, material, x, y, z, parent = body) => {
    const obj = new T.Mesh(geo, material);
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  };
  const box = (x, y, z, w, h, d, r, material) =>
    mesh(new RoundedBoxGeometry(w, h, d, 4, r), material, x - 112, y + 72, z);
  box(0, -98, -471, 1414, 758, 290, 88, satin);
  box(-468, -100, -490, 484, 758, 300, 90, rubber);
  box(95, 251, -532, 422, 362, 252, 65, satin);
  // Cut out the barrel footprint so it cannot appear twice at oblique angles.
  const face = new T.PlaneGeometry(1536, 1024, 160, 108);
  const pos = face.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i);
    const grip = T.MathUtils.smoothstep(-x, 320, 595);
    const crown = T.MathUtils.smoothstep(y, 260, 500);
    pos.setZ(i, grip * 87 - crown * 55);
  }
  const indices = face.index.array,
    keep = [];
  for (let i = 0; i < indices.length; i += 3) {
    const j = indices[i];
    if (Math.hypot(pos.getX(j) - 112, pos.getY(j) + 72) > 396)
      keep.push(j, indices[i + 1], indices[i + 2]);
  }
  face.setIndex(keep);
  mesh(face, paint, -112, 72, -316);
  for (const x of [-270, 511]) {
    const dial = mesh(
      new T.CylinderGeometry(100, 100, 70, 72),
      satin,
      x - 112,
      383,
      -468,
    );
    dial.scale.z = 0.83;
  }
  const key = new T.DirectionalLight(0xffffff, 3.8);
  key.position.set(-1, 2, 1);
  const rim = new T.DirectionalLight(0xa2baff, 2.8);
  rim.position.set(1, 0.4, -0.5);
  scene.add(key, rim, new T.HemisphereLight(0xffffff, 0x6a6068, 1.5));
  const lens = new T.Group();
  body.add(lens);
  function ring(r, z, depth, mat) {
    const m = mesh(
      new T.CylinderGeometry(r, r, depth, 144),
      mat,
      0,
      0,
      z,
      lens,
    );
    m.rotation.x = Math.PI / 2;
  }
  ring(423, -266, 156, rubber);
  ring(411, -149, 177, satin);
  ring(414, -205, 10, steel);
  ring(416, -177, 10, red);
  ring(420, -89, 132, rubber);
  ring(418, -22, 19, steel);
  const ridges = new T.InstancedMesh(new T.BoxGeometry(4, 5, 115), satin, 256);
  const obj = new T.Object3D();
  for (let i = 0; i < 256; i++) {
    const a = (i * Math.PI) / 128;
    obj.rotation.z = a;
    obj.position.set(Math.cos(a) * 420, Math.sin(a) * 420, -91);
    obj.updateMatrix();
    ridges.setMatrixAt(i, obj.matrix);
  }
  lens.add(ridges);
  // Concentric machined front rim and convex glass share the front texture.
  function surface(inner, outer, z, bulge) {
    const geo = new T.RingGeometry(inner, outer, 192, 20);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i);
      geo.attributes.uv.setXY(i, (880 + x) / 1536, (440 + y) / 1024);
      p.setZ(i, bulge * (1 - (x * x + y * y) / (outer * outer)));
    }
    geo.computeVertexNormals();
    return mesh(geo, paint, 0, 0, z, lens);
  }
  const bezel = surface(275, 419, -10, 10);
  surface(0, 276, -12, 22);
  const glow = mesh(
    new T.SphereGeometry(274, 64, 40),
    new T.MeshPhongMaterial({
      color: 0x050509,
      specular: 0xd5defd,
      shininess: 45,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
    0,
    0,
    -10,
    lens,
  );
  glow.scale.z = 0.084;
  // Allocate once, never resize the WebGL buffer during a camera move.
  const res = Math.min(
    2304,
    Math.max(1536, Math.round(button.offsetWidth * devicePixelRatio * 3)),
  );
  renderer.setSize(res, Math.round((res * 2) / 3), false);
  function render(yaw, pitch, progress) {
    body.rotation.set(pitch, yaw, 0, "YXZ");
    bezel.rotation.z = progress * 0.66;
    lens.position.z = 45 * Math.sin(Math.PI * progress);
    renderer.render(scene, view);
  }
  return render;
}
