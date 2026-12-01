<!--
  /journey?rooms=<job>,<job>,... (2026-12-01, Andrzej: "all those rooms connected into one big virtual journey, maybe
  with portals"). Every room is a splat in its own region of one PlayCanvas world (200 m apart), turned upright (its
  carpet's world_up), scaled to metres (carpet camera height = 1.45 m) and placed so its start pose is the room's
  origin. Room k has a glowing doorway 1.6 m ahead of the start; through it you see room k+1 live: a second camera,
  placed where the main camera would be relative to room k+1's arrival point, renders into a texture that the doorway
  shows in screen space - a window, not a picture. Walking through the doorway moves you to room k+1. The last room
  leads back to the first.
-->
<template>
  <div class="journey">
    <canvas ref="canvasEl" class="journey-canvas" />
    <div class="hud">
      <div class="title">{{ roomLabel }}</div>
      <div v-if="status" class="status">{{ status }}</div>
      <div class="help">
        <span v-if="!isTouch">WASD / arrows: walk · drag: look · N: next room · go through the glowing doorway</span>
        <span v-else>left thumb: walk · right thumb: look · walk through the glowing doorway</span>
      </div>
      <a v-if="currentId" class="walk-link" :href="`/splat/${currentId}/walk2`">open this room in walk2</a>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, computed } from 'vue';
import { useRoute } from 'vue-router';
import { getGateway } from '../config/gateway.js';

const DEFAULT_ROOMS = ['9f73d5f2', '6373f779', '75a792cd', '64856193'];   // the four 17e rooms of 2026-11-30, 30k finals
const SPACING = 200;           // metres between room origins: no room ever sees another one directly
const EYE = 1.45;              // metres above the floor at a room's start
const PORTAL_AHEAD = 1.6;      // doorway distance ahead of the start
const PORTAL_W = 1.0, PORTAL_H = 2.0;

const route = useRoute();
const canvasEl = ref(null);
const status = ref('');
const roomIndex = ref(0);
const isTouch = ref(false);
const ids = (route.query.rooms ? String(route.query.rooms).split(',') : DEFAULT_ROOMS).map((s) => s.trim()).filter(Boolean);
const currentId = computed(() => ids[roomIndex.value]);
const roomLabel = computed(() => `Room ${roomIndex.value + 1} of ${ids.length} · ${currentId.value || ''}`);

let app = null;
const cleanup = [];

function roomFrame(pc, carpet) {
  // splat units -> metres, upright. Arrival and doorway both sit where the photographer stood (camera centres are
  // free space by definition; the carpet's own start pose can face a wall 1 m away): arrival = the camera centre
  // nearest the middle of all of them, the doorway = the camera centre closest to 2 m from it, faced on arrival.
  const up = new pc.Vec3(...(carpet?.world_up || [0, 1, 0])).normalize();
  const h = carpet?.walk?.cam_height_med;
  const s = h && h > 0 ? EYE / h : 1;
  const cs = (carpet?.centers || []).map((c) => new pc.Vec3(...c));
  let start = new pc.Vec3(...(carpet?.start_pos || [0, 0, 0]));
  let f0 = new pc.Vec3(...(carpet?.start_fwd || [0, 0, -1]));
  let ahead = PORTAL_AHEAD;
  const flat = (v) => v.clone().sub(up.clone().mulScalar(v.dot(up)));
  if (cs.length > 5) {
    const mid = cs.reduce((a, c) => a.add(c), new pc.Vec3()).mulScalar(1 / cs.length);
    start = cs.reduce((b, c) => (flat(c.clone().sub(mid)).length() < flat(b.clone().sub(mid)).length() ? c : b), cs[0]);
    const want = 2.0 / s;
    const tgt = cs.reduce((b, c) => (Math.abs(flat(c.clone().sub(start)).length() - want) < Math.abs(flat(b.clone().sub(start)).length() - want) ? c : b), cs[0]);
    const dv = flat(tgt.clone().sub(start));
    if (dv.length() * s > 0.8) { f0 = dv; ahead = Math.min(3.0, dv.length() * s); }
  }
  const f = flat(f0);
  if (f.length() < 1e-6) f.set(1, 0, 0);
  f.normalize();
  const r = new pc.Vec3().cross(f, up).normalize();
  // rotation whose rows are r, up, -f (room -> world)
  const m = new pc.Mat4();
  const d = m.data;
  d[0] = r.x; d[4] = r.y; d[8] = r.z;
  d[1] = up.x; d[5] = up.y; d[9] = up.z;
  d[2] = -f.x; d[6] = -f.y; d[10] = -f.z;
  const q = new pc.Quat().setFromMat4(m);
  const rotStart = new pc.Vec3(); m.transformPoint(start, rotStart);
  return { q, s, rotStart, ahead };
}

function frameEntities(pc, parent, color) {
  const mat = new pc.StandardMaterial();
  mat.emissive = color; mat.diffuse = new pc.Color(0, 0, 0); mat.useLighting = false; mat.update();
  const t = 0.05;
  const parts = [
    [0, PORTAL_H / 2 + t / 2, PORTAL_W + 2 * t, t],
    [0, -PORTAL_H / 2 - t / 2, PORTAL_W + 2 * t, t],
    [-PORTAL_W / 2 - t / 2, 0, t, PORTAL_H],
    [PORTAL_W / 2 + t / 2, 0, t, PORTAL_H],
  ];
  for (const [x, y, w, hh] of parts) {
    const e = new pc.Entity();
    e.addComponent('render', { type: 'box', material: mat });
    e.setLocalPosition(x, y, 0); e.setLocalScale(w, hh, t);
    parent.addChild(e);
  }
}

onMounted(async () => {
  isTouch.value = window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  try {
    const gateway = await getGateway();
    const pc = await import('playcanvas');
    app = new pc.Application(canvasEl.value, { graphicsDeviceOptions: { antialias: false, alpha: false } });
    app.setCanvasFillMode(pc.FILLMODE_NONE);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    const resize = () => { const b = canvasEl.value.getBoundingClientRect(); app.resizeCanvas(b.width, b.height); };
    resize(); window.addEventListener('resize', resize); cleanup.push(() => window.removeEventListener('resize', resize));
    app.start();

    // the doorway surface lives on its own layer: the portal camera must not see it (no recursion)
    const portalLayer = new pc.Layer({ name: 'portal' });
    app.scene.layers.push(portalLayer);
    const worldLayer = app.scene.layers.getLayerByName('World');

    const camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.05, 0.05, 0.07), nearClip: 0.03, farClip: 60, fov: 70,
      priority: 1, layers: [worldLayer.id, portalLayer.id, app.scene.layers.getLayerByName('Immediate')?.id].filter((x) => x !== undefined) });
    app.root.addChild(camera);

    // portal camera -> texture
    const makeRT = () => {
      const w = Math.max(64, Math.floor(app.graphicsDevice.width / 2)), h = Math.max(64, Math.floor(app.graphicsDevice.height / 2));
      const tex = new pc.Texture(app.graphicsDevice, { width: w, height: h, format: pc.PIXELFORMAT_RGBA8, mipmaps: false,
        minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
      return new pc.RenderTarget({ colorBuffer: tex, depth: true });
    };
    let rt = makeRT();
    const portalCam = new pc.Entity('portalCam');
    portalCam.addComponent('camera', { clearColor: new pc.Color(0.02, 0.02, 0.04), nearClip: 0.05, farClip: 60, fov: 70,
      priority: 0, layers: [worldLayer.id], renderTarget: rt });
    app.root.addChild(portalCam);

    const portalMat = new pc.ShaderMaterial({
      uniqueName: 'journeyPortal',
      attributes: { aPosition: pc.SEMANTIC_POSITION },
      vertexGLSL: `
        attribute vec3 aPosition;
        uniform mat4 matrix_model;
        uniform mat4 matrix_viewProjection;
        void main(void) { gl_Position = matrix_viewProjection * matrix_model * vec4(aPosition, 1.0); }`,
      fragmentGLSL: `
        uniform sampler2D uView;
        uniform vec2 uScreen;
        uniform float uTime;
        void main(void) {
          vec2 uv = gl_FragCoord.xy / uScreen;
          vec3 c = texture2D(uView, uv).rgb;
          gl_FragColor = vec4(c + vec3(0.02, 0.05, 0.08) * (0.6 + 0.4 * sin(uTime * 2.0)), 1.0);
        }`,
    });
    portalMat.cull = pc.CULLFACE_NONE;
    portalMat.setParameter('uView', rt.colorBuffer);
    portalMat.update();

    // rooms
    const rooms = [];
    for (let k = 0; k < ids.length; k++) {
      const id = ids[k];
      const base = `${gateway}/topowall/api/v1/video-to-splat/${id}`;
      status.value = `room ${k + 1}/${ids.length}: reading its floor…`;
      let carpet = null;
      try { const r = await fetch(`${base}/carpet`); if (r.ok) carpet = await r.json(); } catch { /* upright guess */ }
      status.value = `room ${k + 1}/${ids.length}: downloading the splat…`;
      const res = await fetch(`${base}/sog`);
      if (!res.ok) throw new Error(`splat ${id}: HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      cleanup.push(() => URL.revokeObjectURL(url));
      const asset = new pc.Asset(`splat-${id}`, 'gsplat', { url, filename: `${id}.sog` });
      await new Promise((resolve, reject) => {
        asset.once('load', resolve); asset.once('error', (e) => reject(new Error(`gsplat ${id}: ${e}`)));
        app.assets.add(asset); app.assets.load(asset);
      });
      const { q, s, rotStart, ahead } = roomFrame(pc, carpet);
      const origin = new pc.Vec3(k * SPACING, EYE, 0);
      const e = new pc.Entity(`room-${id}`);
      e.addComponent('gsplat', { asset });
      e.setLocalScale(s, s, s);
      e.setLocalRotation(q);
      e.setLocalPosition(origin.x - rotStart.x * s, origin.y - rotStart.y * s, origin.z - rotStart.z * s);
      app.root.addChild(e);
      rooms.push({ id, origin, ahead });
    }

    // doorways: room k's doorway leads to room k+1's start
    const portals = rooms.map((room, k) => {
      const centre = new pc.Vec3(room.origin.x, room.origin.y - 0.05, room.origin.z - room.ahead);
      const holder = new pc.Entity(`portal-${k}`);
      holder.setLocalPosition(centre);
      app.root.addChild(holder);
      const surf = new pc.Entity();
      surf.addComponent('render', { type: 'plane', material: portalMat, layers: [portalLayer.id] });
      surf.setLocalEulerAngles(90, 0, 0); surf.setLocalScale(PORTAL_W, 1, PORTAL_H);
      holder.addChild(surf);
      frameEntities(pc, holder, new pc.Color(0.3, 0.9, 1.0));
      const next = rooms[(k + 1) % rooms.length];
      // the arrival point in the next room sits on its start: crossing the doorway plane lands you there
      const arrive = new pc.Vec3(next.origin.x, next.origin.y - 0.05, next.origin.z);
      return { centre, offset: arrive.clone().sub(centre), next: (k + 1) % rooms.length };
    });

    // start in room 0
    let yaw = 0, pitch = 0;
    camera.setPosition(rooms[0].origin);
    status.value = '';

    // input
    const keys = {};
    const kd = (ev) => {
      keys[ev.code] = true;
      if (ev.code === 'KeyN') { goTo((roomIndex.value + 1) % rooms.length); }
    };
    const ku = (ev) => { keys[ev.code] = false; };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    cleanup.push(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); });
    let drag = null;
    const moveTouch = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
    const lookTouch = { id: null, x: 0, y: 0 };
    const cv = canvasEl.value;
    const pd = (ev) => {
      if (ev.pointerType === 'touch') {
        if (ev.clientX < window.innerWidth / 2 && moveTouch.id === null) Object.assign(moveTouch, { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, dx: 0, dy: 0 });
        else if (lookTouch.id === null) Object.assign(lookTouch, { id: ev.pointerId, x: ev.clientX, y: ev.clientY });
      } else { drag = { x: ev.clientX, y: ev.clientY }; }
      cv.setPointerCapture?.(ev.pointerId);
    };
    const pm = (ev) => {
      if (ev.pointerType === 'touch') {
        if (ev.pointerId === moveTouch.id) { moveTouch.dx = ev.clientX - moveTouch.x0; moveTouch.dy = ev.clientY - moveTouch.y0; }
        if (ev.pointerId === lookTouch.id) { yaw -= (ev.clientX - lookTouch.x) * 0.25; pitch -= (ev.clientY - lookTouch.y) * 0.25; lookTouch.x = ev.clientX; lookTouch.y = ev.clientY; }
      } else if (drag) { yaw -= (ev.clientX - drag.x) * 0.2; pitch -= (ev.clientY - drag.y) * 0.2; drag = { x: ev.clientX, y: ev.clientY }; }
      pitch = Math.max(-80, Math.min(80, pitch));
    };
    const pu = (ev) => {
      if (ev.pointerId === moveTouch.id) moveTouch.id = null, moveTouch.dx = moveTouch.dy = 0;
      if (ev.pointerId === lookTouch.id) lookTouch.id = null;
      drag = null;
    };
    cv.addEventListener('pointerdown', pd); cv.addEventListener('pointermove', pm);
    cv.addEventListener('pointerup', pu); cv.addEventListener('pointercancel', pu);

    function goTo(k) {
      roomIndex.value = k; yaw = 0; pitch = 0;
      camera.setPosition(rooms[k].origin);
    }

    let t = 0;
    app.on('update', (dt) => {
      t += dt;
      // walk
      let fwd = 0, side = 0;
      if (keys.KeyW || keys.ArrowUp) fwd += 1;
      if (keys.KeyS || keys.ArrowDown) fwd -= 1;
      if (keys.KeyA || keys.ArrowLeft) side -= 1;
      if (keys.KeyD || keys.ArrowRight) side += 1;
      if (moveTouch.id !== null) { fwd = -moveTouch.dy / 80; side = moveTouch.dx / 80; }
      const sp = 1.3 * dt;
      const yr = (yaw * Math.PI) / 180;
      const before = camera.getPosition().clone();
      const p = before.clone().add(new pc.Vec3((-Math.sin(yr) * fwd + Math.cos(yr) * side) * sp, 0, (-Math.cos(yr) * fwd - Math.sin(yr) * side) * sp));
      // crossing the current room's doorway plane, inside its rectangle, going forward: on to the next room
      const pt = portals[roomIndex.value];
      if (before.z >= pt.centre.z && p.z < pt.centre.z && Math.abs(p.x - pt.centre.x) < PORTAL_W / 2 && Math.abs(p.y - pt.centre.y) < PORTAL_H / 2) {
        p.add(pt.offset); roomIndex.value = pt.next;
      }
      camera.setPosition(p);
      camera.setEulerAngles(pitch, yaw, 0);
      // the portal camera: where the main camera would stand relative to the next room's arrival point
      const pc0 = portals[roomIndex.value];
      portalCam.setPosition(p.clone().add(pc0.offset));
      portalCam.setEulerAngles(pitch, yaw, 0);
      portalCam.camera.nearClip = Math.max(0.05, Math.abs(p.z - pc0.centre.z) - 0.1);
      portalCam.camera.aspectRatio = camera.camera.aspectRatio;
      if (rt.width !== Math.max(64, Math.floor(app.graphicsDevice.width / 2))) {
        const old = rt; rt = makeRT(); portalCam.camera.renderTarget = rt; portalMat.setParameter('uView', rt.colorBuffer);
        old.destroyTextureBuffers(); old.destroy();
      }
      portalMat.setParameter('uScreen', [app.graphicsDevice.width, app.graphicsDevice.height]);
      portalMat.setParameter('uTime', t);
    });
  } catch (err) {
    status.value = `Failed: ${err.message}`;
    console.error(err);
  }
});

onBeforeUnmount(() => {
  cleanup.forEach((f) => { try { f(); } catch { /* ignore */ } });
  app?.destroy(); app = null;
});
</script>

<style scoped>
.journey { position: fixed; inset: 0; background: #0d0d12; }
.journey-canvas { width: 100%; height: 100%; display: block; touch-action: none; }
.hud { position: absolute; top: 12px; left: 12px; right: 12px; color: #e8f6ff; font: 14px/1.4 system-ui, sans-serif;
  pointer-events: none; text-shadow: 0 1px 3px #000; }
.title { font-weight: 600; font-size: 16px; }
.status { margin-top: 4px; color: #9fd8ff; }
.help { margin-top: 4px; opacity: 0.8; font-size: 12px; }
.walk-link { pointer-events: auto; color: #7fd4ff; font-size: 12px; }
</style>
