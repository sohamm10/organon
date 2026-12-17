/* Backdrop host. Draws the theme gradient and one animated 3D world behind the figure.
   Worlds register themselves in window.ORGANON_BACKDROPS (see js/backdrops-a.js and js/backdrops-b.js).

   CONTRACT   window.ORGANON_BACKDROPS.<themeId> = function (ctx) { ... return { group, update } }
     ctx.THREE    three.js r159 (UMD global build, no addons)
     ctx.theme    { id, name, light, bg, glow, ink, life, ill } hex strings
     ctx.rand()   seeded random 0..1, use instead of Math.random
     ctx.disc     soft round CanvasTexture for PointsMaterial.map or sprites
     ctx.coarse   true on phones: build about half the objects
     group        THREE.Group, added to the scene by the host
     update(t, dt, env)   called every frame; t seconds
       env.energy  0..1 loudness of the narrator's voice, smoothed
       env.px, env.py   pointer -1..1, smoothed
       env.aspect  width / height of the window
       env.reduced true when motion must stop: t is then frozen
   CAMERA  perspective, fov 45, at (0,0,12) looking down -z. At z=0 the view is 9.94 tall and
           9.94*aspect wide; it grows with distance, e.g. at z=-8 it is 16.6 tall.
   COLOUR  ColorManagement is off: hex values appear on screen exactly as written. */
window.ORGANON_BACKDROPS = window.ORGANON_BACKDROPS || {};
window.createBackdrop = function (THREE, opts) {
  'use strict';
  var themes = {}, worlds = {}, current = null, next = null, veil = 0, phase = 'idle', started = false;
  window.ORGANON_THEMES.forEach(function (t) { themes[t.id] = t; });
  var scene = new THREE.Scene(), flat = new THREE.Scene(), veilScene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80); camera.position.z = 12;
  var ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  var bg = { value: new THREE.Color() }, glow = { value: new THREE.Color() }, centre = { value: new THREE.Vector2(0.65, 0.57) }, aspect = { value: 1 };
  var bgTo = new THREE.Color(), glowTo = new THREE.Color();
  function quad(alpha, spot) {
    var m = new THREE.ShaderMaterial({
      uniforms: { uBg: bg, uGlow: glow, uC: centre, uA: aspect, uAlpha: alpha, uSpot: { value: spot ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform vec3 uBg, uGlow; uniform vec2 uC; uniform float uA, uAlpha, uSpot;',
        'float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
        'void main(){ vec2 d = (vUv - uC) * vec2(min(uA, 1.7), 1.0);',
        ' float g = 1.0 - smoothstep(0.0, 0.78, length(d));',
        ' vec3 c = mix(uBg, uGlow, g) + (h(gl_FragCoord.xy) - 0.5) / 160.0;',
        ' float s = mix(1.0, 1.0 - smoothstep(0.12, 0.56, length(d * vec2(1.25, 1.0))), uSpot);',
        ' gl_FragColor = vec4(c, uAlpha * s); }'].join('\n'),
      transparent: true, depthTest: false, depthWrite: false
    });
    var q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; return q;
  }
  var veilAlpha = { value: 0 };
  flat.add(quad({ value: 1 })); veilScene.add(quad(veilAlpha));
  var spotScene = new THREE.Scene(); spotScene.add(quad({ value: 0.62 }, true));   /* quiets the world right behind the figure */

  var cv = document.createElement('canvas'); cv.width = cv.height = 64;
  var g2 = cv.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
  var disc = new THREE.CanvasTexture(cv);

  function world(id) {
    if (worlds[id]) return worlds[id];
    var s = 7, i, w = null, make = window.ORGANON_BACKDROPS[id];
    for (i = 0; i < id.length; i++) s = (s * 31 + id.charCodeAt(i)) >>> 0;
    function rand() { s = (s + 0x6D2B79F5) >>> 0; var x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
    try { if (make) w = make({ THREE: THREE, theme: themes[id], rand: rand, disc: disc, coarse: !!(opts && opts.coarse) }); }
    catch (e) { if (window.console) console.error('Backdrop "' + id + '" failed:', e); }
    if (!w || !w.group) w = { group: new THREE.Group(), update: function () {} };
    w.group.visible = false; scene.add(w.group);
    return (worlds[id] = w);
  }
  /* only the world on screen stays in graphics memory */
  function drop(id) {
    var w = worlds[id]; if (!w) return;
    scene.remove(w.group); delete worlds[id];
    w.group.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
        if (!m) return;
        if (m.map && m.map !== disc) m.map.dispose();
        m.dispose();
      });
      if (o.isInstancedMesh) o.dispose();
    });
  }
  function show(id) { if (current && current !== id) drop(current); current = id; world(id).group.visible = true; }

  return {
    setTheme: function (id, instant) {
      var t = themes[id]; if (!t) return;
      bgTo.set(t.bg); glowTo.set(t.glow);
      if (!started || instant) { started = true; bg.value.copy(bgTo); glow.value.copy(glowTo); show(id); phase = 'idle'; veil = 0; next = null; }
      else { next = id; phase = 'out'; }
    },
    setCentre: function (x, y) { centre.value.set(x, 1 - y); },
    render: function (renderer, t, dt, env) {
      var k = 1 - Math.exp(-dt * 5);
      bg.value.lerp(bgTo, k); glow.value.lerp(glowTo, k);
      if (phase === 'out') { veil = Math.min(1, veil + dt / 0.35); if (veil >= 1) { show(next); next = null; phase = 'in'; } }
      else if (phase === 'in') { veil = Math.max(0, veil - dt / 0.6); if (veil <= 0) phase = 'idle'; }
      aspect.value = camera.aspect = env.aspect; camera.updateProjectionMatrix();
      camera.position.x = env.px * 0.35; camera.position.y = -env.py * 0.2; camera.lookAt(0, 0, -4);
      if (current) world(current).update(env.reduced ? 12 : t, env.reduced ? 0 : dt, env);
      renderer.render(flat, ortho);
      renderer.render(scene, camera);
      renderer.render(spotScene, ortho);
      veilAlpha.value = veil;
      if (veil > 0) renderer.render(veilScene, ortho);
    }
  };
};
