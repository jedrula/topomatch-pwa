<!--
  /journey: the 17e flat (2026-11-30 captures) walked as one place. Andrzej, 2026-12-01: "the portals look horrible",
  "i walk from the big room straight to the kitchen which isnt even how it should be" - so no portals: every room's
  splat sits where it really is, by the room-links ground truth (a walkthrough video + COLMAP tied each scan's ARKit
  frame to the hallway's). The hallway is the hub; the big room, kitchen and empty room open onto it through their
  doors. World = the hallway scan's ARKit frame, metres, +y up. Andrzej, later that day: "the connections between the
  room ... maybe just do a jump from one to another". Tried: drawing only the room you are in (fade on crossing) turns
  every doorway into a black smudge (a room's splat has nothing behind its door), so the whole flat is drawn by default
  (all splats sorted together: through a door you see the next room) and V switches to one room at a time; N jumps to
  the next room through a fade. Floater carving (experiments/carve_floaters.py) was tried and dropped: it tore the
  walls' own translucent layers (holes and streaks in the hallway), as the 2026-10 journal warned.
-->
<template>
  <div class="journey">
    <canvas ref="canvasEl" class="journey-canvas" />
    <div class="fade" :class="{ on: fading }" />
    <div class="hud">
      <div class="title">{{ roomLabel }}</div>
      <div v-if="status" class="status">{{ status }}</div>
      <div class="help">
        <span v-if="!isTouch">WASD / arrows: walk · drag: look · Q/E: down/up · N: next room · V: {{ showAll ? 'one room at a time' : 'whole flat' }}</span>
        <span v-else>left thumb: walk · right thumb: look</span>
      </div>
      <a v-if="current" class="walk-link" :href="`/splat/${current.src_job}/walk2`">open the {{ current.label }} in walk2</a>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, computed } from 'vue';
import { getGateway } from '../config/gateway.js';
import flat from '../assets/flat17e.json';

const rooms = flat.rooms;                       // [{job, scan, label, s, R, t, centre, cam_y_med, centers}]
const START = rooms.findIndex((r) => r.label === 'big room');
const HUB = rooms.findIndex((r) => r.label === 'hallway');

const canvasEl = ref(null);
const status = ref('');
const roomIndex = ref(START);
const isTouch = ref(false);
const fading = ref(false);
const showAll = ref(true);
const current = computed(() => rooms[roomIndex.value]);
const roomLabel = computed(() => `17e flat · ${current.value?.label || ''}`);

let app = null;
const cleanup = [];

// which room the viewer is in: the one with a photo position nearest (on the floor plan)
function nearestRoom(x, z) {
  let best = roomIndex.value, bd = Infinity;
  rooms.forEach((r, k) => {
    for (const c of r.centers) {
      const d = (c[0] - x) ** 2 + (c[2] - z) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
  });
  return best;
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

    const camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.05, 0.05, 0.07), nearClip: 0.03, farClip: 60, fov: 70 });
    app.root.addChild(camera);

    // eye height: the photographer's median camera height, the same in every room (one gravity, one floor)
    const sorted = rooms.map((r) => r.cam_y_med).sort((a, b) => a - b);
    let eyeY = sorted[Math.floor(sorted.length / 2)];
    const startRoom = rooms[START], hub = rooms[HUB];
    let pos = new pc.Vec3(startRoom.centre[0], eyeY, startRoom.centre[2]);
    // face the hallway on arrival
    let yaw = (Math.atan2(-(hub.centre[0] - pos.x), -(hub.centre[2] - pos.z)) * 180) / Math.PI, pitch = 0;

    // load the start room first, so there is something to see quickly, then the rest
    const order = [START, ...rooms.map((_, k) => k).filter((k) => k !== START)];
    for (const [n, k] of order.entries()) {
      const r = rooms[k];
      status.value = `loading ${r.label} (${n + 1}/${rooms.length})…`;
      const res = await fetch(`${gateway}/topowall/api/v1/video-to-splat/${r.job}/sog`);
      if (!res.ok) throw new Error(`splat ${r.job}: HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      cleanup.push(() => URL.revokeObjectURL(url));
      const asset = new pc.Asset(`splat-${r.job}`, 'gsplat', { url, filename: `${r.job}.sog` });
      await new Promise((resolve, reject) => {
        asset.once('load', resolve); asset.once('error', (e) => reject(new Error(`gsplat ${r.job}: ${e}`)));
        app.assets.add(asset); app.assets.load(asset);
      });
      // splat -> world: x_w = s R x + t
      const m = new pc.Mat4(); const d = m.data; const R = r.R;
      d[0] = R[0][0]; d[4] = R[0][1]; d[8] = R[0][2];
      d[1] = R[1][0]; d[5] = R[1][1]; d[9] = R[1][2];
      d[2] = R[2][0]; d[6] = R[2][1]; d[10] = R[2][2];
      const e = new pc.Entity(`room-${r.job}`);
      e.addComponent('gsplat', { asset, unified: true });
      e.setLocalScale(r.s, r.s, r.s);
      e.setLocalRotation(new pc.Quat().setFromMat4(m));
      e.setLocalPosition(r.t[0], r.t[1], r.t[2]);
      app.root.addChild(e);
      r.entity = e;
    }
    status.value = '';
    // only the current room is drawn (unless V: the whole flat); a change of room fades through black
    const showRooms = () => rooms.forEach((r, k) => { if (r.entity) r.entity.enabled = showAll.value || k === roomIndex.value; });
    showRooms();
    let switching = false;
    const enterRoom = (k, teleport) => {
      if (switching || k === roomIndex.value) return;
      switching = true; fading.value = true;
      setTimeout(() => {
        roomIndex.value = k;
        if (teleport) pos = new pc.Vec3(rooms[k].centre[0], eyeY, rooms[k].centre[2]);
        showRooms(); fading.value = false;
        setTimeout(() => { switching = false; }, 250);
      }, 220);
    };
    window.__journey = { rooms, camera, get pos() { return pos; }, set yaw(v) { yaw = v; } };

    // input
    const keys = {};
    const kd = (ev) => {
      keys[ev.code] = true;
      const dk = /^Digit([1-9])$/.exec(ev.code);       // 1..4: show / hide a room (to see what each splat adds)
      if (dk && rooms[+dk[1] - 1]?.entity) { const en = rooms[+dk[1] - 1].entity; en.enabled = !en.enabled; }
      if (ev.code === 'KeyN') enterRoom((roomIndex.value + 1) % rooms.length, true);
      if (ev.code === 'KeyV') { showAll.value = !showAll.value; showRooms(); }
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
      if (ev.pointerId === moveTouch.id) { moveTouch.id = null; moveTouch.dx = 0; moveTouch.dy = 0; }
      if (ev.pointerId === lookTouch.id) lookTouch.id = null;
      drag = null;
    };
    cv.addEventListener('pointerdown', pd); cv.addEventListener('pointermove', pm);
    cv.addEventListener('pointerup', pu); cv.addEventListener('pointercancel', pu);

    let sinceRoomCheck = 0;
    app.on('update', (dt) => {
      let fwd = 0, side = 0;
      if (keys.KeyW || keys.ArrowUp) fwd += 1;
      if (keys.KeyS || keys.ArrowDown) fwd -= 1;
      if (keys.KeyA || keys.ArrowLeft) side -= 1;
      if (keys.KeyD || keys.ArrowRight) side += 1;
      if (keys.KeyE) eyeY += 0.8 * dt;
      if (keys.KeyQ) eyeY -= 0.8 * dt;
      if (moveTouch.id !== null) { fwd = -moveTouch.dy / 80; side = moveTouch.dx / 80; }
      const sp = 1.3 * dt;
      const yr = (yaw * Math.PI) / 180;
      pos.x += (-Math.sin(yr) * fwd + Math.cos(yr) * side) * sp;
      pos.z += (-Math.cos(yr) * fwd - Math.sin(yr) * side) * sp;
      pos.y = eyeY;
      camera.setPosition(pos);
      camera.setEulerAngles(pitch, yaw, 0);
      sinceRoomCheck += dt;
      if (sinceRoomCheck > 0.15) { sinceRoomCheck = 0; const k = nearestRoom(pos.x, pos.z); if (k !== roomIndex.value) enterRoom(k, false); }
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
.fade { position: absolute; inset: 0; background: #000; opacity: 0; pointer-events: none; transition: opacity 0.2s ease; }
.fade.on { opacity: 1; }
.hud { position: absolute; top: 12px; left: 12px; right: 12px; color: #e8f6ff; font: 14px/1.4 system-ui, sans-serif;
  pointer-events: none; text-shadow: 0 1px 3px #000; }
.title { font-weight: 600; font-size: 16px; }
.status { margin-top: 4px; color: #9fd8ff; }
.help { margin-top: 4px; opacity: 0.8; font-size: 12px; }
.walk-link { pointer-events: auto; color: #7fd4ff; font-size: 12px; }
</style>
