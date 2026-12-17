/* Animated 3D backdrops "plum", "apothecary", "cinchona" and "aurora".
   Registered on window.ORGANON_BACKDROPS as required by js/backdrop.js. */
(function () {
  'use strict';
  var B = window.ORGANON_BACKDROPS = window.ORGANON_BACKDROPS || {};
  var K = Math.tan(Math.PI / 8);       // visible half-height per unit of camera distance (0.41421)
  var A0 = 1.6;                        // reference aspect used when building anchored geometry

  // ---------------------------------------------------------------- helpers
  function mixc(a, b, k) { return a.clone().lerp(b, k); }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function sstep(a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function phoneAmt(A) { return A < 0.95 ? clamp01((0.95 - A) / 0.42) : 0; }
  function energyAmt(e) { return (typeof e === 'number' && e === e) ? clamp01(e) : 0.5; }
  function hsh(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function noCull(obj) { obj.traverse(function (o) { o.frustumCulled = false; }); return obj; }

  var GLSL_NOISE = [
    'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0)); float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
    'float fbm4(vec2 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; } return s; }',
    'float fbm2(vec2 p){ float s = 0.0; float a = 0.55; for (int i = 0; i < 2; i++) { s += a * vnoise(p); p = p * 2.07 + vec2(11.3, 7.1); a *= 0.5; } return s; }'
  ].join('\n');

  var GLSL_ROT = [
    'mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }',
    'mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }',
    'mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }'
  ].join('\n');

  // Accumulates non-indexed geometry with per-vertex custom attributes.
  function Acc(THREE) {
    this.T = THREE; this.p = []; this.n = []; this.uv = []; this.ex = {}; this.exSize = {};
    this.v = new THREE.Vector3(); this.nm = new THREE.Vector3(); this.nmat = new THREE.Matrix3();
  }
  Acc.prototype.add = function (geom, matrix, extras) {
    var g = geom.index ? geom.toNonIndexed() : geom;
    var pos = g.attributes.position.array;
    var nor = g.attributes.normal ? g.attributes.normal.array : null;
    var uv = g.attributes.uv ? g.attributes.uv.array : null;
    var count = g.attributes.position.count, i, k, j;
    if (matrix) this.nmat.getNormalMatrix(matrix);
    for (i = 0; i < count; i++) {
      this.v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      if (matrix) this.v.applyMatrix4(matrix);
      this.p.push(this.v.x, this.v.y, this.v.z);
      if (nor) {
        this.nm.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
        if (matrix) this.nm.applyMatrix3(this.nmat).normalize();
        this.n.push(this.nm.x, this.nm.y, this.nm.z);
      } else this.n.push(0, 0, 1);
      if (uv) this.uv.push(uv[i * 2], uv[i * 2 + 1]); else this.uv.push(0, 0);
      if (extras) {
        for (k in extras) {
          if (!extras.hasOwnProperty(k)) continue;
          var arr = extras[k];
          if (!this.ex[k]) { this.ex[k] = []; this.exSize[k] = arr.length; }
          for (j = 0; j < arr.length; j++) this.ex[k].push(arr[j]);
        }
      }
    }
  };
  Acc.prototype.build = function () {
    var T = this.T, g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    for (var k in this.ex) if (this.ex.hasOwnProperty(k)) g.setAttribute(k, new T.Float32BufferAttribute(this.ex[k], this.exSize[k]));
    return g;
  };

  // Soft fbm cloud plane (used by plum and cinchona). Large area: alpha capped at 0.25.
  function makeCloud(T, c1, c2, alpha, seed, uTime, uEnergy) {
    var mat = new T.ShaderMaterial({
      uniforms: {
        uTime: uTime, uEnergy: uEnergy, uC1: { value: c1 }, uC2: { value: c2 },
        uAlpha: { value: alpha }, uSeed: { value: seed }
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform float uTime, uEnergy, uAlpha, uSeed; uniform vec3 uC1, uC2;',
        GLSL_NOISE,
        'void main(){',
        '  vec2 p = vUv * 2.0 - 1.0;',
        '  float edge = 1.0 - smoothstep(0.18, 1.0, length(p * vec2(0.92, 1.06)));',
        '  vec2 q = vUv * vec2(2.1, 1.6) + vec2(uSeed * 3.7, uSeed * 1.9);',
        '  vec2 w = vec2(fbm2(q + vec2(0.0, uTime * 0.015)), fbm2(q + vec2(5.2, 1.3) - vec2(uTime * 0.012, 0.0))) - 0.5;',
        '  float n = fbm4(q * 1.25 + 1.7 * w + vec2(uTime * 0.006, 0.0));',
        '  float n2 = fbm2(q * 2.9 + 2.4 * w - vec2(0.0, uTime * 0.014));',
        '  float dens = smoothstep(0.26, 0.72, n) * (0.6 + 0.52 * n2);',
        '  float a = edge * dens * uAlpha * (0.82 + 0.36 * uEnergy);',
        '  vec3 c = mix(uC1, uC2, clamp(0.5 + 1.3 * w.x + 0.55 * (n2 - 0.45), 0.0, 1.0));',
        '  c *= 0.7 + 0.55 * n;',
        '  gl_FragColor = vec4(c, clamp(a, 0.0, 0.5));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending
    });
    var m = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
    m.renderOrder = -2;
    return m;
  }

  // ======================================================================
  // 1. PLUM  -  a quiet night sky of memory
  // ======================================================================
  B.plum = function (ctx) {
    var T = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new T.Group();
    var bg = new T.Color(th.bg), glow = new T.Color(th.glow), ink = new T.Color(th.ink), life = new T.Color(th.life);
    var uTime = { value: 0 }, uEnergy = { value: 0.5 };

    var cCream = mixc(ink, glow, 0.06);
    var cCore = mixc(ink, life, 0.25);
    var cAqua = mixc(ink, life, 0.72);
    var cTeal = mixc(life, glow, 0.25);
    var cRose = mixc(ink, glow, 0.5);
    var cPlum = mixc(glow, ink, 0.18);

    // ---- tilted spiral wheel of stars ----
    var N = coarse ? 780 : 1500;
    var pos = new Float32Array(N * 3), aSize = new Float32Array(N), aPhase = new Float32Array(N), aCol = new Float32Array(N * 3);
    var ARMS = 3, RMAX = 5.4;
    for (var i = 0; i < N; i++) {
      var arm = i % ARMS;
      var rr = Math.pow(rand(), 0.58) * RMAX;
      var ang = arm * 2.0943951 + rr * 1.18 + (rand() - 0.5) * (0.5 + 0.2 * rr) + 0.4;
      var rad = Math.min(RMAX + 0.6, rr + (rand() - 0.5) * 0.55 * (0.4 + rr * 0.12));
      pos[i * 3] = Math.cos(ang) * rad;
      pos[i * 3 + 1] = Math.sin(ang) * rad;
      pos[i * 3 + 2] = (rand() - 0.5) * (0.25 + rad * 0.1) * (rand() < 0.14 ? 2.2 : 1);
      var big = rand() < 0.045;
      aSize[i] = big ? 5.2 + rand() * 3.2 : 1.1 + Math.pow(rand(), 1.8) * 2.2;
      aPhase[i] = rand();
      var kk = clamp01(rad / RMAX);
      var col = (kk < 0.45) ? mixc(cCream, cAqua, kk / 0.45) : mixc(cAqua, (arm === 1 ? cRose : cTeal), (kk - 0.45) / 0.55);
      if (big) col = mixc(col, cCream, 0.6);
      aCol[i * 3] = col.r; aCol[i * 3 + 1] = col.g; aCol[i * 3 + 2] = col.b;
    }
    var gGal = new T.BufferGeometry();
    gGal.setAttribute('position', new T.BufferAttribute(pos, 3));
    gGal.setAttribute('aSize', new T.BufferAttribute(aSize, 1));
    gGal.setAttribute('aPhase', new T.BufferAttribute(aPhase, 1));
    gGal.setAttribute('aColor', new T.BufferAttribute(aCol, 3));
    var mGal = new T.ShaderMaterial({
      uniforms: { uTime: uTime, uEnergy: uEnergy, uCore: { value: cCore } },
      vertexShader: [
        'attribute float aSize; attribute float aPhase; attribute vec3 aColor;',
        'uniform float uTime, uEnergy; varying vec3 vCol; varying float vTw;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float d = max(8.0, -mv.z);',
        '  vTw = 0.68 + 0.32 * sin(uTime * (0.5 + aPhase * 1.1) + aPhase * 23.0);',
        '  vCol = aColor;',
        '  gl_PointSize = aSize * (0.86 + 0.24 * uEnergy) * (34.0 / d);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uEnergy; uniform vec3 uCore; varying vec3 vCol; varying float vTw;',
        'void main(){',
        '  float r = length(gl_PointCoord - 0.5);',
        '  float core = 1.0 - smoothstep(0.0, 0.5, r);',
        '  float a = core * core * vTw;',
        '  if (a < 0.01) discard;',
        '  vec3 c = mix(vCol, uCore, core * 0.3);',
        '  gl_FragColor = vec4(c * (0.68 + 0.5 * vTw), a * 0.85 * (0.8 + 0.3 * uEnergy));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    var wheel = new T.Points(gGal, mGal);
    var tilt = new T.Group(); tilt.add(wheel); group.add(tilt);

    // ---- bright sparkle stars (screen-normalised positions) ----
    var NS = coarse ? 10 : 22;
    var sp = new Float32Array(NS * 3), spS = new Float32Array(NS), spP = new Float32Array(NS);
    for (i = 0; i < NS; i++) {
      sp[i * 3] = -0.02 + rand() * 1.0;
      sp[i * 3 + 1] = -0.6 + rand() * 1.5;
      sp[i * 3 + 2] = -13.2 + rand() * 4.2;
      spS[i] = 9 + rand() * 12;
      spP[i] = rand();
    }
    var gSp = new T.BufferGeometry();
    gSp.setAttribute('position', new T.BufferAttribute(sp, 3));
    gSp.setAttribute('aSize', new T.BufferAttribute(spS, 1));
    gSp.setAttribute('aPhase', new T.BufferAttribute(spP, 1));
    var mSp = new T.ShaderMaterial({
      uniforms: { uTime: uTime, uEnergy: uEnergy, uAspect: { value: A0 }, uPhone: { value: 0 }, uCol: { value: cCream } },
      vertexShader: [
        'attribute float aSize; attribute float aPhase;',
        'uniform float uTime, uEnergy, uAspect, uPhone; varying float vTw;',
        'void main(){',
        '  float hh = (12.0 - position.z) * 0.41421356;',
        '  float hw = hh * uAspect;',
        '  float ny = mix(position.y, position.y * 0.55 + 0.2, uPhone);',
        '  vec4 mv = modelViewMatrix * vec4(position.x * hw, ny * hh, position.z, 1.0);',
        '  vTw = 0.55 + 0.45 * sin(uTime * (0.5 + aPhase * 1.3) + aPhase * 29.0);',
        '  gl_PointSize = aSize * (0.85 + 0.3 * uEnergy) * (20.0 / max(8.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uCol; varying float vTw;',
        'void main(){',
        '  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q);',
        '  float g = exp(-r * r * 5.5) * 0.85;',
        '  float sx = (1.0 - smoothstep(0.0, 0.07, abs(q.y))) * pow(max(0.0, 1.0 - abs(q.x)), 3.0);',
        '  float sy = (1.0 - smoothstep(0.0, 0.07, abs(q.x))) * pow(max(0.0, 1.0 - abs(q.y)), 3.0);',
        '  float a = clamp(g + (sx + sy) * 0.8, 0.0, 1.0) * vTw;',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(uCol * (0.85 + 0.4 * vTw), a * 0.5);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    var sparkles = new T.Points(gSp, mSp);
    group.add(sparkles);

    // ---- soft nebula veils ----
    var cloudDefs = [
      { nx: 0.44, ny: 0.55, nyP: 0.62, z: -12.5, w: 15, h: 10, seed: 0.31, a: 0.46, low: 0, c1: cRose, c2: cPlum },
      { nx: 0.56, ny: -0.55, nyP: 0.32, z: -11.7, w: 15, h: 9, seed: 0.73, a: 0.40, low: 1, c1: cTeal, c2: cRose },
      { nx: 0.06, ny: 0.8, nyP: 0.8, z: -12.8, w: 10, h: 6.5, seed: 0.17, a: 0.26, low: 0, c1: cPlum, c2: cAqua }
    ];
    var clouds = [];
    for (i = 0; i < cloudDefs.length; i++) {
      var cd = cloudDefs[i];
      var cm = makeCloud(T, cd.c1, cd.c2, cd.a, cd.seed, uTime, uEnergy);
      group.add(cm);
      clouds.push({ m: cm, nx: cd.nx, ny: cd.ny, nyP: cd.nyP, z: cd.z, w: cd.w, h: cd.h, a: cd.a, low: cd.low });
    }

    // ---- occasional slow shooting stars ----
    var shootGeo = new T.PlaneGeometry(1, 1);
    function makeShoot() {
      var mat = new T.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uColor: { value: cCream } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv; uniform float uOpacity; uniform vec3 uColor;',
          'void main(){',
          '  float x = vUv.x; float y = abs(vUv.y - 0.5) * 2.0;',
          '  float body = pow(max(x, 0.0001), 1.7);',
          '  float wdt = 0.035 + 0.15 * body;',
          '  float streak = (1.0 - smoothstep(0.0, wdt, y)) * smoothstep(0.0, 0.5, x) * body;',
          '  float hd = 1.0 - smoothstep(0.0, 0.34, length(vec2((x - 0.9) * 2.6, (vUv.y - 0.5) * 2.0)));',
          '  float a = clamp(streak * 0.85 + hd * 1.05, 0.0, 1.0) * uOpacity;',
          '  gl_FragColor = vec4(uColor * (0.75 + 0.55 * hd + 0.5 * streak), a);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, blending: T.AdditiveBlending
      });
      var m = new T.Mesh(shootGeo, mat);
      m.scale.set(4.4, 0.85, 1);
      group.add(m);
      return { mesh: m, mat: mat };
    }
    var shoots = [
      { o: makeShoot(), period: 7.5, off: 1.5, seed: 3.1 },
      { o: makeShoot(), period: 11.5, off: 6.2, seed: 8.7 }
    ];
    if (coarse) { shoots.pop(); }

    noCull(group);

    function update(t, dt, env) {
      uTime.value = t;
      var A = env.aspect; if (!(A > 0.05)) A = 1.6;
      var E = energyAmt(env.energy); uEnergy.value = E;
      var ph = phoneAmt(A);
      var hwG = (12 + 8.5) * K * A, hhG = (12 + 8.5) * K;
      tilt.position.set((0.36 - 0.26 * ph) * hwG, (0.07 + 0.17 * ph) * hhG, -8.5);
      tilt.scale.setScalar(1.75 * (1 - 0.42 * ph) * (1 + 0.03 * (E - 0.5)));
      tilt.rotation.x = 0.98; tilt.rotation.y = -0.16;
      wheel.rotation.z = t * 0.03;
      mSp.uniforms.uAspect.value = A; mSp.uniforms.uPhone.value = ph;

      var sx = Math.max(0.5, Math.min(1.15, A / 1.55));
      var sy = Math.max(0.6, Math.min(1.1, A / 1.25));
      var i, c, hz;
      for (i = 0; i < clouds.length; i++) {
        c = clouds[i]; hz = (12 - c.z) * K;
        c.m.position.set(c.nx * hz * A, (c.ny + (c.nyP - c.ny) * ph) * hz, c.z);
        c.m.scale.set(c.w * sx, c.h * sy, 1);
        c.m.material.uniforms.uAlpha.value = c.a * (1 - 0.4 * ph * c.low);
      }
      for (i = 0; i < shoots.length; i++) {
        var sh = shoots[i], cyc = (t + sh.off) / sh.period, k = Math.floor(cyc), u = cyc - k;
        if (u < 0.22) {
          var pr = u / 0.22;
          var op = sstep(0, 0.2, pr) * (1 - sstep(0.6, 1, pr));
          var r1 = hsh(k * 12.9898 + sh.seed), r2 = hsh(k * 78.233 + sh.seed * 3.1), r3 = hsh(k * 37.719 + sh.seed * 7.7);
          var ang = Math.PI + 0.27 + (r3 - 0.5) * 0.34;
          var dx = Math.cos(ang), dy = Math.sin(ang);
          var hwS = (12 + 8.0) * K * A, hhS = (12 + 8.0) * K;
          var sx0 = (0.3 + 0.45 * r1) * hwS, sy0 = (0.18 + 0.5 * r2) * hhS + ph * 0.1 * hhS;
          var dist = (6.5 + 2.6 * r3) * (0.55 + 0.45 * Math.min(1, A / 1.2)) * (1 - 0.35 * ph);
          var hp = pr * dist;
          sh.o.mesh.position.set(sx0 + dx * (hp - 2.1), sy0 + dy * (hp - 2.1), -7.2);
          sh.o.mesh.rotation.z = ang;
          sh.o.mat.uniforms.uOpacity.value = 0.5 * op;
        } else sh.o.mat.uniforms.uOpacity.value = 0;
      }
    }
    return { group: group, update: update };
  };

  // ======================================================================
  // 2. APOTHECARY  -  shelves of an old pharmacy
  // ======================================================================
  var SHAPES = {
    tall: [[0.02, 0.0], [0.62, 0.0], [0.78, 0.025], [0.92, 0.07], [1.0, 0.14], [1.0, 0.46], [0.99, 0.6], [0.92, 0.68], [0.68, 0.76], [0.46, 0.81], [0.4, 0.86], [0.39, 0.92], [0.44, 0.95], [0.46, 0.965], [0.46, 1.0], [0.34, 1.0]],
    round: [[0.02, 0.0], [0.5, 0.0], [0.68, 0.035], [0.9, 0.14], [1.0, 0.3], [0.99, 0.42], [0.88, 0.55], [0.64, 0.65], [0.4, 0.72], [0.31, 0.78], [0.3, 0.9], [0.34, 0.94], [0.36, 0.955], [0.36, 1.0], [0.26, 1.0]],
    vial: [[0.02, 0.0], [0.68, 0.0], [0.84, 0.04], [1.0, 0.1], [1.0, 0.66], [0.92, 0.74], [0.64, 0.8], [0.46, 0.84], [0.44, 0.9], [0.5, 0.94], [0.52, 0.955], [0.52, 1.0], [0.38, 1.0]],
    cone: [[0.02, 0.0], [0.86, 0.0], [0.98, 0.05], [1.0, 0.11], [0.78, 0.36], [0.54, 0.6], [0.38, 0.72], [0.32, 0.78], [0.31, 0.88], [0.36, 0.93], [0.38, 0.95], [0.38, 1.0], [0.27, 1.0]],
    jar: [[0.02, 0.0], [0.7, 0.0], [0.86, 0.04], [1.0, 0.15], [1.0, 0.62], [0.92, 0.72], [0.66, 0.79], [0.56, 0.84], [0.58, 0.88], [0.6, 0.92], [0.58, 0.955], [0.52, 1.0], [0.42, 0.98], [0.4, 0.9]],
    mortar: [[0.02, 0.0], [0.4, 0.0], [0.52, 0.03], [0.5, 0.09], [0.4, 0.12], [0.42, 0.19], [0.58, 0.4], [0.82, 0.66], [0.97, 0.85], [1.0, 0.98], [0.94, 1.0], [0.86, 0.9], [0.7, 0.72], [0.46, 0.44], [0.3, 0.24], [0.28, 0.14], [0.36, 0.1], [0.42, 0.075], [0.02, 0.075]],
    pestle: [[0.03, 0.0], [0.5, 0.0], [0.68, 0.04], [0.6, 0.13], [0.42, 0.26], [0.3, 0.55], [0.26, 0.72], [0.42, 0.86], [0.56, 0.92], [0.56, 0.98], [0.3, 1.0], [0.03, 1.0]],
    cork: [[0.03, 0.0], [0.86, 0.0], [0.96, 0.15], [0.9, 0.75], [0.98, 0.9], [0.8, 1.0], [0.03, 1.0]]
  };

  function lathePts(T, prof, R, H, inset) {
    var pts = [], k = inset === undefined ? 1 : inset;
    for (var i = 0; i < prof.length; i++) {
      pts.push(new T.Vector2(Math.max(0.012 * R, prof[i][0] * R * k), prof[i][1] * H));
    }
    return pts;
  }

  B.apothecary = function (ctx) {
    var T = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new T.Group();
    var bg = new T.Color(th.bg), glow = new T.Color(th.glow), ink = new T.Color(th.ink), life = new T.Color(th.life);
    var U = {
      uTime: { value: 0 }, uEnergy: { value: 0.5 }, uAspect: { value: A0 },
      uScale: { value: 1 }, uPhone: { value: 0 }
    };

    var cRim = mixc(ink, life, 0.5);
    var cRim2 = mixc(ink, life, 0.15);
    var cBody = mixc(glow, life, 0.3);
    var cLabel = mixc(ink, life, 0.24);
    var cCorkD = mixc(bg, ink, 0.32);
    var cCorkL = mixc(ink, life, 0.32);
    var cLiqA = mixc(life, glow, 0.42);
    var cLiqB = mixc(life, ink, 0.34);
    var cBub = mixc(ink, life, 0.55);
    var cShelfD = mixc(bg, glow, 0.55);
    var cShelfE = mixc(ink, life, 0.34);

    // glass vertex shader shared by glass, cork and liquid
    var BOTTLE_VS = [
      'attribute vec3 aCenter; attribute vec4 aAnim;',
      'uniform float uTime, uAspect, uScale, uPhone;',
      'varying vec3 vN, vW; varying vec2 vUv; varying float vTint, vFade;',
      'void main(){',
      '  float kk = 0.41421356;',
      '  float hw = (12.0 - aCenter.z) * kk * uAspect;',
      '  float bob = aAnim.y * sin(uTime * 0.85 + aAnim.x);',
      '  vec3 c = vec3(aCenter.x * hw, aCenter.y + bob, aCenter.z);',
      '  float ang = uTime * aAnim.z + aAnim.x * 0.6;',
      '  float ca = cos(ang), sa = sin(ang);',
      '  mat3 R = mat3(ca, 0.0, -sa, 0.0, 1.0, 0.0, sa, 0.0, ca);',
      '  vec3 lp = position * (uScale * 1.22);',
      '  vec3 wp = c + R * lp;',
      '  vN = R * normal; vW = wp; vUv = uv; vTint = aAnim.w;',
      '  float hide = 1.0 - smoothstep(-3.0, -2.2, aCenter.y);',
      '  vFade = 1.0 - hide * uPhone;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);',
      '}'
    ].join('\n');

    var glassMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uScale: U.uScale, uPhone: U.uPhone,
        uRim: { value: cRim }, uRim2: { value: cRim2 }, uBody: { value: cBody }, uLabel: { value: cLabel }
      },
      vertexShader: BOTTLE_VS,
      fragmentShader: [
        'varying vec3 vN, vW; varying vec2 vUv; varying float vTint, vFade;',
        'uniform vec3 uRim, uRim2, uBody, uLabel; uniform float uEnergy;',
        'void main(){',
        '  if (vFade < 0.01) discard;',
        '  vec3 N = normalize(vN);',
        '  vec3 V = normalize(vec3(0.0, 0.0, 12.0) - vW);',
        '  float ndv = abs(dot(N, V));',
        '  float fr = pow(1.0 - ndv, 2.0);',
        '  vec3 L = normalize(vec3(-0.5, 0.72, 0.65));',
        '  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 38.0);',
        '  float ang = atan(N.x, N.z);',
        '  float stripe = pow(max(0.0, cos(ang * 1.5 + 0.4)), 14.0) * 0.55;',
        '  float band = smoothstep(0.27, 0.31, vUv.y) * (1.0 - smoothstep(0.58, 0.62, vUv.y));',
        '  band *= smoothstep(0.3, 0.42, vTint);',
        '  float lineA = smoothstep(0.4, 0.6, fract(vUv.y * 26.0 + sin(vUv.x * 60.0) * 0.25)) * band;',
        '  vec3 glassC = mix(uBody, uRim, clamp(fr * 1.1 + spec + stripe * 0.5, 0.0, 1.0));',
        '  glassC += uRim2 * (spec * 0.55 + stripe * 0.3);',
        '  float glassA = (0.05 + fr * 0.42 + spec * 0.45 + stripe * 0.22) * (0.86 + 0.28 * uEnergy);',
        '  vec3 labC = mix(uLabel, uBody, 0.25 + 0.2 * lineA) * (0.85 + 0.15 * vUv.y);',
        '  float alpha = mix(glassA, 0.36 + 0.05 * fr, band);',
        '  vec3 col = mix(glassC, labC, band);',
        '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.5) * vFade);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: T.DoubleSide
    });

    var corkMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uScale: U.uScale, uPhone: U.uPhone,
        uColD: { value: cCorkD }, uColL: { value: cCorkL }
      },
      vertexShader: BOTTLE_VS,
      fragmentShader: [
        'varying vec3 vN, vW; varying vec2 vUv; varying float vTint, vFade;',
        'uniform vec3 uColD, uColL; uniform float uEnergy;',
        'void main(){',
        '  if (vFade < 0.01) discard;',
        '  vec3 N = normalize(vN);',
        '  float d = max(dot(N, normalize(vec3(-0.4, 0.75, 0.55))), 0.0);',
        '  vec3 V = normalize(vec3(0.0, 0.0, 12.0) - vW);',
        '  float fr = pow(1.0 - abs(dot(N, V)), 2.0);',
        '  vec3 c = mix(uColD, uColL, 0.2 + 0.65 * d + 0.25 * fr);',
        '  float a = (0.32 + 0.18 * d + 0.08 * fr) * (0.9 + 0.2 * uEnergy);',
        '  gl_FragColor = vec4(c, clamp(a, 0.0, 0.5) * vFade);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: T.DoubleSide
    });

    var liqMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uScale: U.uScale, uPhone: U.uPhone,
        uLiqA: { value: cLiqA }, uLiqB: { value: cLiqB }, uRim: { value: cRim }
      },
      vertexShader: BOTTLE_VS,
      fragmentShader: [
        'varying vec3 vN, vW; varying vec2 vUv; varying float vTint, vFade;',
        'uniform vec3 uLiqA, uLiqB, uRim; uniform float uEnergy, uTime;',
        'void main(){',
        '  if (vFade < 0.01) discard;',
        '  vec3 N = normalize(vN);',
        '  vec3 V = normalize(vec3(0.0, 0.0, 12.0) - vW);',
        '  float fr = pow(1.0 - abs(dot(N, V)), 1.7);',
        '  float top = smoothstep(0.84, 1.0, vUv.y);',
        '  float shimmer = 0.9 + 0.1 * sin(vUv.y * 22.0 - uTime * 1.3 + vTint * 9.0);',
        '  vec3 c = mix(uLiqA, uLiqB, vTint) * (0.55 + 0.5 * vUv.y) * shimmer;',
        '  c += uRim * (fr * 0.45 + top * 0.5);',
        '  float a = (0.1 + 0.28 * fr + 0.16 * top) * (0.88 + 0.24 * uEnergy);',
        '  gl_FragColor = vec4(c, clamp(a, 0.0, 0.5) * vFade);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: T.DoubleSide
    });

    var bottles = [
      { s: 'tall', R: 0.42, H: 1.55, nx: 0.12, y: 4.75, z: -8.5, fill: 0.42, tint: 0.75, spin: 0.22, amp: 0.035 },
      { s: 'round', R: 0.5, H: 1.3, nx: 0.3, y: 4.75, z: -8.95, fill: 0.36, tint: 0.45, spin: -0.16, amp: 0.04 },
      { s: 'vial', R: 0.3, H: 1.05, nx: 0.47, y: 4.75, z: -7.95, fill: 0.5, tint: 0.95, spin: 0.3, amp: 0.045 },
      { s: 'cone', R: 0.46, H: 1.5, nx: 0.64, y: 4.75, z: -8.65, fill: 0.3, tint: 0.6, spin: -0.24, amp: 0.035 },
      { s: 'tall', R: 0.36, H: 1.85, nx: 0.82, y: 4.75, z: -9.1, fill: 0.38, tint: 0.85, spin: 0.18, amp: 0.04 },
      { s: 'jar', R: 0.44, H: 1.15, nx: 0.985, y: 4.75, z: -8.1, fill: 0.44, tint: 0.5, spin: 0.2, amp: 0.045 },
      { s: 'round', R: 0.4, H: 1.2, nx: 0.75, y: 1.35, z: -7.45, fill: 0.4, tint: 0.65, spin: 0.26, amp: 0.05 },
      { s: 'vial', R: 0.26, H: 1.0, nx: 0.95, y: 1.35, z: -7.05, fill: 0.52, tint: 1.0, spin: -0.3, amp: 0.05 },
      { s: 'jar', R: 0.42, H: 1.05, nx: 0.62, y: -1.75, z: -6.5, fill: 0.45, tint: 0.55, spin: 0.2, amp: 0.05 },
      { s: 'cone', R: 0.38, H: 1.35, nx: 0.88, y: -1.75, z: -6.9, fill: 0.34, tint: 0.72, spin: -0.22, amp: 0.05 },
      { s: 'round', R: 0.44, H: 1.35, nx: 0.21, y: -5.35, z: -5.55, fill: 0.38, tint: 0.5, spin: 0.2, amp: 0.04 },
      { s: 'tall', R: 0.34, H: 1.7, nx: 0.72, y: -5.35, z: -5.95, fill: 0.42, tint: 0.8, spin: -0.18, amp: 0.04 },
      { s: 'cone', R: 0.4, H: 1.4, nx: 0.9, y: -5.35, z: -5.25, fill: 0.35, tint: 0.6, spin: 0.24, amp: 0.04 },
      { s: 'tall', R: 0.5, H: 2.0, nx: 0.88, y: -0.55, z: -4.2, fill: 0.4, tint: 0.9, spin: 0.16, amp: 0.16 }
    ];

    var accGlass = new Acc(T), accCork = new Acc(T), accLiq = new Acc(T);
    var seg = coarse ? 9 : 14;
    var bubPos = [], bubCen = [], bubOff = [], bubAnim = [];

    function addLiquidProfile(prof, f, R, H) {
      var pts = [], i;
      for (i = 0; i < prof.length; i++) {
        if (prof[i][1] <= f) pts.push(new T.Vector2(Math.max(0.012 * R, prof[i][0] * R * 0.87), prof[i][1] * H));
        else break;
      }
      if (i < prof.length && i > 0) {
        var a = prof[i - 1], c = prof[i], k = (f - a[1]) / Math.max(1e-5, c[1] - a[1]);
        pts.push(new T.Vector2(Math.max(0.012 * R, (a[0] + (c[0] - a[0]) * k) * R * 0.87), f * H));
      }
      pts.push(new T.Vector2(0.012 * R, f * H));
      return pts;
    }

    for (var bi = 0; bi < bottles.length; bi++) {
      if (coarse && !(bi % 2 === 0 || bi === 13)) continue;
      var bt = bottles[bi], shp = SHAPES[bt.s];
      var phase = rand() * 6.283;
      var cen = [bt.nx, bt.y, bt.z];
      var anim = [phase, bt.amp, bt.spin, bt.tint];
      var gg = new T.LatheGeometry(lathePts(T, shp, bt.R, bt.H), seg);
      accGlass.add(gg, null, { aCenter: cen, aAnim: anim });
      // cork
      var rTop = shp[shp.length - 1][0] * bt.R * 1.06;
      var cH = 0.1 * bt.H + 0.1;
      var cg = new T.LatheGeometry(lathePts(T, SHAPES.cork, rTop, cH), coarse ? 7 : 10);
      var cm = new T.Matrix4().makeTranslation(0, bt.H - 0.03 * bt.H, 0);
      accCork.add(cg, cm, { aCenter: cen, aAnim: anim });
      // liquid
      var lg = new T.LatheGeometry(addLiquidProfile(shp, bt.fill, bt.R, bt.H), coarse ? 8 : 12);
      accLiq.add(lg, null, { aCenter: cen, aAnim: anim });
      // bubbles
      var nbub = coarse ? 3 : 5;
      for (var q = 0; q < nbub; q++) {
        var br = bt.R * (0.15 + rand() * 0.5);
        var ba = rand() * 6.283;
        bubPos.push(bt.nx, bt.y, bt.z);
        bubCen.push(bt.nx, bt.y, bt.z);
        bubOff.push(Math.cos(ba) * br, Math.sin(ba) * br, rand());
        bubAnim.push(rand() * 6.283, 0.1 + rand() * 0.2, bt.H * bt.fill * 0.95, 2.6 + rand() * 3.2);
      }
    }

    // mortar and pestle on the bottom shelf
    var mR = 0.58, mH = 0.95, mCen = [0.47, -5.35, -6.15], mPhase = rand() * 6.283;
    var mAnim = [mPhase, 0.018, 0.05, 0.12];
    accGlass.add(new T.LatheGeometry(lathePts(T, SHAPES.mortar, mR, mH), coarse ? 10 : 16), null, { aCenter: mCen, aAnim: mAnim });
    var pMat = new T.Matrix4().makeRotationZ(-0.5);
    pMat.setPosition(0.06, 0.38, 0.0);
    accGlass.add(new T.LatheGeometry(lathePts(T, SHAPES.pestle, 0.2, 1.45), coarse ? 8 : 12), pMat, { aCenter: mCen, aAnim: mAnim });
    var mProf = [[0.04, 0.09], [0.42, 0.09], [0.38, 0.2], [0.33, 0.3], [0.04, 0.3]];
    var mlp = [];
    for (var mi = 0; mi < mProf.length; mi++) mlp.push(new T.Vector2(Math.max(0.006, mProf[mi][0] * mR), mProf[mi][1] * mH));
    accLiq.add(new T.LatheGeometry(mlp, coarse ? 10 : 16), null, { aCenter: mCen, aAnim: mAnim });

    var glassMesh = new T.Mesh(accGlass.build(), glassMat); glassMesh.renderOrder = 3;
    var corkMesh = new T.Mesh(accCork.build(), corkMat); corkMesh.renderOrder = 2;
    var liqMesh = new T.Mesh(accLiq.build(), liqMat); liqMesh.renderOrder = 1;
    group.add(liqMesh); group.add(corkMesh); group.add(glassMesh);

    // ---- rising bubbles ----
    var gB = new T.BufferGeometry();
    gB.setAttribute('position', new T.Float32BufferAttribute(bubPos, 3));
    gB.setAttribute('aCenter', new T.Float32BufferAttribute(bubCen, 3));
    gB.setAttribute('aOff', new T.Float32BufferAttribute(bubOff, 3));
    gB.setAttribute('aAnim', new T.Float32BufferAttribute(bubAnim, 4));
    var bubMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uScale: U.uScale, uPhone: U.uPhone,
        uCol: { value: cBub }
      },
      vertexShader: [
        'attribute vec3 aCenter; attribute vec3 aOff; attribute vec4 aAnim;',
        'uniform float uTime, uEnergy, uAspect, uScale, uPhone;',
        'varying float vFade;',
        'void main(){',
        '  float hw = (12.0 - aCenter.z) * 0.41421356 * uAspect;',
        '  float f = fract(aOff.z + uTime * aAnim.y);',
        '  float sc = uScale * 1.22;',
        '  float lift = aAnim.z * sc;',
        '  vec3 wp = vec3(aCenter.x * hw + (aOff.x + sin(uTime * 1.7 + aAnim.x) * 0.022) * sc,',
        '                 aCenter.y + 0.02 * sin(uTime * 0.9 + aAnim.x + aCenter.x * 10.0) + f * lift,',
        '                 aCenter.z + aOff.y * sc);',
        '  float hide = 1.0 - smoothstep(-3.0, -2.2, aCenter.y);',
        '  vFade = (1.0 - hide * uPhone) * smoothstep(0.0, 0.15, f) * (1.0 - smoothstep(0.82, 1.0, f));',
        '  gl_PointSize = aAnim.w * (0.45 + 0.55 * uScale) * (0.85 + 0.3 * uEnergy) * (20.0 / max(8.0, 12.0 - wp.z));',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uCol; varying float vFade;',
        'void main(){',
        '  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p);',
        '  float ring = smoothstep(0.5, 0.78, r) * (1.0 - smoothstep(0.8, 0.98, r));',
        '  float core = (1.0 - smoothstep(0.0, 0.75, r)) * 0.2;',
        '  float hl = 1.0 - smoothstep(0.0, 0.24, length(p - vec2(-0.3, -0.3)));',
        '  float a = (ring * 0.8 + core + hl * 0.5) * vFade;',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(uCol * (0.8 + 0.4 * hl), a * 0.5);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    var bubPts = new T.Points(gB, bubMat); bubPts.renderOrder = 4;
    group.add(bubPts);

    // ---- shelves ----
    var shelfDefs = [
      { nx0: -0.03, nx1: 1.08, top: 4.75, thick: 0.46, z: -9.6, alpha: 0.5 },
      { nx0: 0.6, nx1: 1.08, top: 1.35, thick: 0.32, z: -8.4, alpha: 0.44 },
      { nx0: 0.46, nx1: 1.08, top: -1.75, thick: 0.32, z: -7.6, alpha: 0.44 },
      { nx0: 0.06, nx1: 1.08, top: -5.35, thick: 0.52, z: -6.6, alpha: 0.5, bottom: true }
    ];
    var shelfGeo = new T.PlaneGeometry(1, 1);
    var shelves = [];
    for (var si = 0; si < shelfDefs.length; si++) {
      (function (sd) {
        var mat = new T.ShaderMaterial({
          uniforms: {
            uCol: { value: cShelfD }, uEdge: { value: cShelfE }, uAlpha: { value: sd.alpha }, uEnergy: U.uEnergy
          },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: [
            'varying vec2 vUv; uniform vec3 uCol, uEdge; uniform float uAlpha, uEnergy;',
            'void main(){',
            '  float edge = smoothstep(0.7, 1.0, vUv.y);',
            '  float grain = 0.85 + 0.15 * sin(vUv.x * 42.0 + sin(vUv.y * 9.0) * 2.0) * sin(vUv.x * 13.0 + 1.7);',
            '  float grad = mix(0.4, 0.88, vUv.y);',
            '  vec3 c = mix(uCol, uEdge, edge * 0.78) * grad * grain;',
            '  float a = uAlpha * (0.5 + 0.5 * edge) * grain * (0.88 + 0.2 * uEnergy) * smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x) * 0.0);',
            '  gl_FragColor = vec4(c, clamp(a, 0.0, 0.5));',
            '}'
          ].join('\n'),
          transparent: true, depthWrite: false
        });
        var m = new T.Mesh(shelfGeo, mat); m.renderOrder = 0;
        group.add(m);
        shelves.push({ m: m, mat: mat, d: sd });
      })(shelfDefs[si]);
    }

    noCull(group);

    function update(t, dt, env) {
      U.uTime.value = t;
      var A = env.aspect; if (!(A > 0.05)) A = 1.6;
      var E = energyAmt(env.energy); U.uEnergy.value = E;
      var ph = phoneAmt(A);
      var sc = Math.max(0.55, Math.min(1.0, A / 1.55));
      var scy = Math.max(0.65, Math.min(1.0, A / 1.55));
      U.uAspect.value = A; U.uScale.value = sc; U.uPhone.value = ph;
      for (var i = 0; i < shelves.length; i++) {
        var s = shelves[i], d = s.d, hz = (12 - d.z) * K * A;
        var x0 = d.nx0 * hz, x1 = d.nx1 * hz, th = d.thick * scy;
        s.m.position.set((x0 + x1) * 0.5, d.top - th * 0.5, d.z);
        s.m.scale.set(x1 - x0, th, 1);
        s.mat.uniforms.uAlpha.value = d.alpha * (d.bottom ? (1 - ph) : 1);
      }
    }
    return { group: group, update: update };
  };

  // ======================================================================
  // 3. CINCHONA  -  Peruvian bark
  // ======================================================================
  B.cinchona = function (ctx) {
    var T = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new T.Group();
    var bg = new T.Color(th.bg), glow = new T.Color(th.glow), ink = new T.Color(th.ink), life = new T.Color(th.life);
    var U = {
      uTime: { value: 0 }, uEnergy: { value: 0.5 }, uAspect: { value: A0 },
      uPhone: { value: 0 }, uS: { value: 1 }
    };

    var cBark = mixc(bg, glow, 0.55);
    var cBarkRim = mixc(life, ink, 0.35);
    var cLeafShade = mixc(bg, glow, 0.62);
    var cLeafA = mixc(glow, life, 0.52);
    var cLeafB = mixc(life, ink, 0.3);
    var cVein = mixc(life, ink, 0.6);
    var cEdge = mixc(life, ink, 0.82);
    var cDust = mixc(life, ink, 0.42);
    var cPetal = mixc(life, ink, 0.42);
    var cPetal2 = mixc(life, ink, 0.78);
    var cCore = mixc(life, ink, 0.92);
    var cHazeA = mixc(glow, life, 0.38);
    var cHazeB = mixc(glow, ink, 0.22);

    var ANCHOR_GLSL = [
      'vec3 anchorPt(vec3 p, vec2 rn, float rz, float A, float s){',
      '  float hh = (12.0 - rz) * 0.41421356;',
      '  vec3 rr = vec3(rn.x * hh * 1.6, rn.y * hh, rz);',
      '  vec3 rnw = vec3(rn.x * hh * A, rn.y * hh, rz);',
      '  return rnw + (p - rr) * s;',
      '}'
    ].join('\n');

    // ---- branches (tubes) ----
    var accBr = new Acc(T);
    var leafG = { p: [], uv: [], anc: [], ph: [], rn: [], rz: [], tint: [] };
    var floG = { p: [], rn: [], rz: [], size: [], ph: [], seed: [] };

    var SEED = 1.7;
    function addTube(curve, radius, rootN, rootZ, tubular, radial) {
      var g = new T.TubeGeometry(curve, tubular, radius, radial, false);
      accBr.add(g, null, { aRootN: [rootN[0], rootN[1]], aRootZ: [rootZ] });
    }

    function addLeaves(curve, rootN, rootZ, nPairs, uStart, uEnd, sizeMul) {
      var NU = coarse ? 4 : 6, NV = coarse ? 3 : 4, i, j, side;
      var P = new T.Vector3(), Tg = new T.Vector3(), S = new T.Vector3();
      function oneLeaf(base, dir, L, Wd, ph, tint) {
        var n0 = new T.Vector3(0.12, 0.5, 1.0).normalize();
        var Wv = new T.Vector3().crossVectors(n0, dir).normalize();
        var Nv = new T.Vector3().crossVectors(dir, Wv).normalize();
        var roll = (rand() - 0.5) * 1.0, cr = Math.cos(roll), sr = Math.sin(roll);
        var W2 = Wv.clone().multiplyScalar(cr).addScaledVector(Nv, sr);
        var N2 = Nv.clone().multiplyScalar(cr).addScaledVector(Wv, -sr);
        var grid = [], iu, iv, t, s, prof, half, x, y, z;
        for (iu = 0; iu <= NU; iu++) {
          t = iu / NU;
          prof = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.72))), 0.62);
          for (iv = 0; iv <= NV; iv++) {
            s = (iv / NV) * 2 - 1;
            half = Wd * 0.5 * prof;
            x = t * L;
            y = s * half;
            z = -Math.abs(s) * half * 0.24 - t * t * L * 0.15 + Math.sin(t * 4.5 + s * 1.6) * 0.03 * L * (0.4 + t);
            grid.push(
              base.x + dir.x * x + W2.x * y + N2.x * z,
              base.y + dir.y * x + W2.y * y + N2.y * z,
              base.z + dir.z * x + W2.z * y + N2.z * z
            );
          }
        }
        function pushVert(idx, tt, ss) {
          leafG.p.push(grid[idx * 3], grid[idx * 3 + 1], grid[idx * 3 + 2]);
          leafG.uv.push(tt, ss);
          leafG.anc.push(base.x, base.y, base.z);
          leafG.ph.push(ph);
          leafG.rn.push(rootN[0], rootN[1]);
          leafG.rz.push(rootZ);
          leafG.tint.push(tint);
        }
        for (iu = 0; iu < NU; iu++) {
          for (iv = 0; iv < NV; iv++) {
            var a = iu * (NV + 1) + iv, b = a + 1, c = a + (NV + 1), d = c + 1;
            pushVert(a, iu / NU, (iv / NV) * 2 - 1); pushVert(c, (iu + 1) / NU, (iv / NV) * 2 - 1); pushVert(b, iu / NU, ((iv + 1) / NV) * 2 - 1);
            pushVert(b, iu / NU, ((iv + 1) / NV) * 2 - 1); pushVert(c, (iu + 1) / NU, (iv / NV) * 2 - 1); pushVert(d, (iu + 1) / NU, ((iv + 1) / NV) * 2 - 1);
          }
        }
      }
      for (i = 0; i < nPairs; i++) {
        var u = nPairs === 1 ? (uStart + uEnd) * 0.5 : uStart + (uEnd - uStart) * (i / (nPairs - 1));
        curve.getPointAt(u, P); curve.getTangentAt(u, Tg).normalize();
        S.set(-Tg.y, Tg.x, 0).normalize();
        if (S.lengthSq() < 0.01) S.set(1, 0, 0);
        for (side = -1; side <= 1; side += 2) {
          var D = new T.Vector3();
          D.copy(Tg).multiplyScalar(0.5).addScaledVector(S, side * (0.85 + rand() * 0.25));
          D.y -= 0.22 + rand() * 0.12; D.z += (rand() - 0.5) * 0.6;
          D.normalize();
          var L = (1.3 + rand() * 0.62) * sizeMul;
          var Wd = L * (0.5 + rand() * 0.14);
          var base = P.clone().addScaledVector(D, 0.05);
          oneLeaf(base, D, L, Wd, rand() * 6.283, rand());
        }
        // flowers near some nodes
      }
      // terminal leaf
      curve.getPointAt(1, P); curve.getTangentAt(1, Tg).normalize();
      var Dt = Tg.clone(); Dt.y -= 0.12; Dt.z += (rand() - 0.5) * 0.3; Dt.normalize();
      var Lt = (1.25 + rand() * 0.45) * sizeMul;
      oneLeaf(P.clone(), Dt, Lt, Lt * 0.52, rand() * 6.283, rand());
      // clusters
    }

    function addClusters(curve, rootN, rootZ, nClusters, sizeMul) {
      var P = new T.Vector3(), Tg = new T.Vector3(), S = new T.Vector3();
      var per = coarse ? 4 : 7;
      for (var j = 0; j < nClusters; j++) {
        var u = 0.5 + 0.47 * ((j + 0.55) / Math.max(1, nClusters));
        curve.getPointAt(Math.min(0.99, u), P); curve.getTangentAt(Math.min(0.99, u), Tg).normalize();
        S.set(-Tg.y, Tg.x, 0).normalize();
        var cx = P.x + S.x * (rand() - 0.5) * 0.5 + Tg.x * 0.2;
        var cy = P.y + S.y * (rand() - 0.5) * 0.5 + 0.15 + Tg.y * 0.2;
        var cz = P.z + (rand() - 0.5) * 0.5 + 0.25;
        for (var k = 0; k < per; k++) {
          var a = rand() * 6.283, rr = Math.pow(rand(), 0.6) * 0.52 * sizeMul;
          floG.p.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8, cz + (rand() - 0.5) * 0.45);
          floG.rn.push(rootN[0], rootN[1]); floG.rz.push(rootZ);
          floG.size.push((15 + rand() * 13) * (0.7 + 0.3 * sizeMul));
          floG.ph.push(rand() * 6.283); floG.seed.push(rand() * 6.283);
        }
      }
    }

    var bdefs = [
      { nx: 1.07, ny: 0.86, z: -6.6, r: 0.15, nodes: 5, clusters: 2, pts: [[0, 0, 0], [-2.4, -0.7, 0.3], [-5.2, -1.7, 0.7], [-8.0, -3.0, 0.9], [-10.4, -4.6, 1.0], [-12.2, -6.2, 1.1]] },
      { nx: 1.07, ny: -0.82, z: -5.9, r: 0.13, nodes: 4, clusters: 2, pts: [[0, 0, 0], [-2.6, 0.9, 0.3], [-5.6, 1.8, 0.5], [-8.4, 2.3, 0.6], [-10.8, 3.4, 0.5], [-12.2, 4.4, 0.4]] },
      { nx: 1.08, ny: 0.12, z: -7.4, r: 0.1, nodes: 3, clusters: 2, pts: [[0, 0, 0], [-2.8, 1.2, -0.2], [-6.0, 2.0, -0.5], [-8.8, 2.3, -0.7], [-10.8, 1.8, -0.6]] }
    ];
    var nBr = coarse ? 2 : 3;
    var mainCurves = [];
    for (var b = 0; b < nBr; b++) {
      var bd = bdefs[b];
      var hhR = (12 - bd.z) * K;
      var rx = bd.nx * hhR * A0, ry = bd.ny * hhR;
      var pts = [];
      for (var pi = 0; pi < bd.pts.length; pi++) pts.push(new T.Vector3(rx + bd.pts[pi][0], ry + bd.pts[pi][1], bd.z + bd.pts[pi][2] * 0));
      // give the curve gentle depth variation
      for (pi = 0; pi < bd.pts.length; pi++) {
        var kz = pi / (bd.pts.length - 1);
        pts[pi].z = bd.z + (rand() - 0.35) * 1.1 * kz;
      }
      var curve = new T.CatmullRomCurve3(pts);
      mainCurves.push({ curve: curve, rootN: [bd.nx, bd.ny], rootZ: bd.z });
      addTube(curve, bd.r, [bd.nx, bd.ny], bd.z, coarse ? 16 : 28, coarse ? 5 : 7);
      var np = coarse ? Math.max(2, bd.nodes - 2) : bd.nodes;
      addLeaves(curve, [bd.nx, bd.ny], bd.z, np, 0.28, 0.92, 1);
      addClusters(curve, [bd.nx, bd.ny], bd.z, coarse ? 1 : bd.clusters, 1);
    }
    // twigs (desktop only) with a leaf pair each
    if (!coarse) {
      for (b = 0; b < 2; b++) {
        var mc = mainCurves[b], c0 = mc.curve;
        var tw = [
          { t: 0.36, off: [-1.4, 1.5, 0.5], r: 0.06 },
          { t: 0.62, off: [-2.2, -1.0, 0.4], r: 0.055 },
          { t: 0.8, off: [-1.8, 0.9, 0.5], r: 0.05 }
        ];
        for (var ti = 0; ti < (b === 0 ? 3 : 2); ti++) {
          var o = tw[ti], bp = c0.getPointAt(o.t), bt2 = c0.getTangentAt(o.t).normalize();
          var tp = [bp.clone(), bp.clone().addScaledVector(bt2, 0.5).add(new T.Vector3(o.off[0] * 0.45, o.off[1] * 0.45, o.off[2] * 0.5)),
            bp.clone().add(new T.Vector3(o.off[0], o.off[1], o.off[2] * 0.8))];
          var tcurve = new T.CatmullRomCurve3(tp);
          addTube(tcurve, o.r, mc.rootN, mc.rootZ, 12, 5);
          addLeaves(tcurve, mc.rootN, mc.rootZ, 1, 0.55, 0.6, 0.82);
        }
      }
    }

    // ---- branch mesh ----
    var brMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uPhone: U.uPhone, uS: U.uS,
        uBark: { value: cBark }, uRim: { value: cBarkRim }
      },
      vertexShader: [
        'attribute vec2 aRootN; attribute float aRootZ;',
        'uniform float uTime, uAspect, uS;',
        'varying vec3 vN, vW;',
        ANCHOR_GLSL,
        'void main(){',
        '  vec3 wp = anchorPt(position, aRootN, aRootZ, uAspect, uS);',
        '  vW = wp; vN = normal;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vN, vW; uniform vec3 uBark, uRim; uniform float uEnergy;',
        'void main(){',
        '  vec3 N = normalize(vN);',
        '  vec3 V = normalize(vec3(0.0, 0.0, 12.0) - vW);',
        '  float fr = pow(1.0 - abs(dot(N, V)), 1.6);',
        '  vec3 L = normalize(vec3(-0.4, 0.8, 0.5));',
        '  float dl = max(dot(N, L), 0.0);',
        '  vec3 c = mix(uBark, uRim, clamp(fr * 0.9 + dl * 0.35, 0.0, 1.0));',
        '  float a = (0.34 + 0.15 * fr + 0.1 * dl) * (0.9 + 0.2 * uEnergy);',
        '  gl_FragColor = vec4(c, clamp(a, 0.0, 0.5));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: T.DoubleSide
    });
    var brMesh = new T.Mesh(accBr.build(), brMat);
    group.add(brMesh);

    // ---- leaf shader (shared fragment by attached and falling leaves) ----
    var LEAF_FRAG = [
      'varying vec2 vLuv; varying float vTint; varying float vFade;',
      'uniform vec3 uBodyA, uBodyB, uVein, uShade, uEdge; uniform float uEnergy, uTime;',
      'void main(){',
      '  if (vFade < 0.01) discard;',
      '  float along = vLuv.x; float ac = vLuv.y; float aa = abs(ac);',
      '  float mid = 1.0 - smoothstep(0.0, 0.04 + 0.065 * along, aa);',
      '  float p1 = along * 7.5 - aa * 2.7 + 0.25;',
      '  float d1 = abs(fract(p1) - 0.5);',
      '  float side = (1.0 - smoothstep(0.0, 0.1, d1)) * smoothstep(0.03, 0.3, aa) * (1.0 - smoothstep(0.86, 1.0, aa));',
      '  float p2 = along * 16.0 - aa * 5.6;',
      '  float d2 = abs(fract(p2) - 0.5);',
      '  float side2 = (1.0 - smoothstep(0.0, 0.11, d2)) * 0.45;',
      '  float veins = clamp(mid + side * 0.85 + side2 * 0.45, 0.0, 1.0);',
      '  float lgrad = smoothstep(0.0, 0.65, along + 0.2 * ac);',
      '  vec3 body = mix(uShade, mix(uBodyA, uBodyB, vTint), 0.28 + 0.72 * lgrad);',
      '  body *= 0.9 + 0.12 * sin(along * 18.0 + ac * 5.0 + vTint * 7.0);',
      '  vec3 col = mix(body, uVein, veins * 0.85);',
      '  col += uEdge * pow(aa, 5.0) * 0.22;',
      '  float a = (0.27 + 0.11 * lgrad + veins * 0.19 + pow(aa, 5.0) * 0.06) * (0.88 + 0.22 * uEnergy);',
      '  gl_FragColor = vec4(col, clamp(a * vFade, 0.0, 0.5));',
      '}'
    ].join('\n');
    var leafUniforms = function () {
      return {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uS: U.uS, uPhone: U.uPhone,
        uBodyA: { value: cLeafA }, uBodyB: { value: cLeafB }, uVein: { value: cVein },
        uShade: { value: cLeafShade }, uEdge: { value: cEdge }
      };
    };

    var gLeaf = new T.BufferGeometry();
    gLeaf.setAttribute('position', new T.Float32BufferAttribute(leafG.p, 3));
    gLeaf.setAttribute('aUv', new T.Float32BufferAttribute(leafG.uv, 2));
    gLeaf.setAttribute('aAnchor', new T.Float32BufferAttribute(leafG.anc, 3));
    gLeaf.setAttribute('aPhase', new T.Float32BufferAttribute(leafG.ph, 1));
    gLeaf.setAttribute('aRootN', new T.Float32BufferAttribute(leafG.rn, 2));
    gLeaf.setAttribute('aRootZ', new T.Float32BufferAttribute(leafG.rz, 1));
    gLeaf.setAttribute('aTint', new T.Float32BufferAttribute(leafG.tint, 1));
    var leafMat = new T.ShaderMaterial({
      uniforms: leafUniforms(),
      vertexShader: [
        'attribute vec2 aUv; attribute vec3 aAnchor; attribute float aPhase, aRootZ, aTint; attribute vec2 aRootN;',
        'uniform float uTime, uAspect, uS, uEnergy;',
        'varying vec2 vLuv; varying float vTint, vFade;',
        ANCHOR_GLSL,
        'void main(){',
        '  vec3 p = position;',
        '  float wt = aUv.x * aUv.x;',
        '  float ph = aPhase;',
        '  p.x += (sin(uTime * 0.85 + ph + p.y * 0.35) * 0.22 + sin(uTime * 2.1 + ph * 2.3 + aUv.x * 3.0) * 0.035) * wt;',
        '  p.y += (cos(uTime * 0.7 + ph * 1.3 + p.x * 0.25) * 0.13 + sin(uTime * 1.7 + ph + aUv.x * 2.0) * 0.03) * wt;',
        '  p.z += (sin(uTime * 1.05 + ph * 0.7 + p.x * 0.4) * 0.26 + cos(uTime * 2.4 + ph * 1.7 + aUv.x * 4.0) * 0.045) * wt;',
        '  vec3 wp = anchorPt(p, aRootN, aRootZ, uAspect, uS);',
        '  vLuv = aUv; vTint = aTint; vFade = 1.0;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: LEAF_FRAG,
      transparent: true, depthWrite: false, side: T.DoubleSide
    });
    group.add(new T.Mesh(gLeaf, leafMat));

    // ---- flowers ----
    var gFlo = new T.BufferGeometry();
    gFlo.setAttribute('position', new T.Float32BufferAttribute(floG.p, 3));
    gFlo.setAttribute('aRootN', new T.Float32BufferAttribute(floG.rn, 2));
    gFlo.setAttribute('aRootZ', new T.Float32BufferAttribute(floG.rz, 1));
    gFlo.setAttribute('aSize', new T.Float32BufferAttribute(floG.size, 1));
    gFlo.setAttribute('aPhase', new T.Float32BufferAttribute(floG.ph, 1));
    gFlo.setAttribute('aSeed', new T.Float32BufferAttribute(floG.seed, 1));
    var floMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uS: U.uS,
        uPetal: { value: cPetal }, uPetal2: { value: cPetal2 }, uCore: { value: cCore }
      },
      vertexShader: [
        'attribute vec2 aRootN; attribute float aRootZ, aSize, aPhase, aSeed;',
        'uniform float uTime, uAspect, uS, uEnergy;',
        'varying float vPhase, vSeed;',
        ANCHOR_GLSL,
        'void main(){',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.9 + aPhase) * 0.05;',
        '  p.y += cos(uTime * 0.8 + aPhase * 1.3) * 0.045;',
        '  p.z += sin(uTime * 1.1 + aPhase * 0.7) * 0.05;',
        '  vec3 wp = anchorPt(p, aRootN, aRootZ, uAspect, uS);',
        '  vPhase = aPhase; vSeed = aSeed;',
        '  gl_PointSize = aSize * (0.5 + 0.5 * uS) * (0.9 + 0.2 * uEnergy) * (20.0 / max(8.0, 12.0 - wp.z));',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vPhase, vSeed;',
        'uniform float uTime, uEnergy; uniform vec3 uPetal, uPetal2, uCore;',
        'void main(){',
        '  vec2 q = gl_PointCoord * 2.0 - 1.0;',
        '  float ang = uTime * 0.12 + vPhase;',
        '  float c = cos(ang), s = sin(ang);',
        '  vec2 p = vec2(c * q.x - s * q.y, s * q.x + c * q.y);',
        '  float r = length(p);',
        '  float th = atan(p.y, p.x);',
        '  float star = 0.32 + 0.54 * pow(abs(cos(2.5 * th + vSeed)), 2.4);',
        '  float shape = 1.0 - smoothstep(star - 0.06, star + 0.02, r);',
        '  float core = 1.0 - smoothstep(0.0, 0.2, r);',
        '  float tips = smoothstep(0.3, star, r) * shape;',
        '  vec3 col = mix(uPetal, uPetal2, tips);',
        '  col = mix(col, uCore, core);',
        '  float a = (shape * 0.44 + core * 0.14 + tips * 0.06) * (0.86 + 0.22 * uEnergy);',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(col * (0.85 + 0.25 * tips), min(a, 0.5));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    group.add(new T.Points(gFlo, floMat));

    // ---- falling leaves ----
    var NSL = coarse ? 4 : 8;
    var flP = [], flUv = [], flSt = [], flA = [], flTint = [];
    for (var fi = 0; fi < NSL; fi++) {
      var Lf = 0.95 + rand() * 0.4, Wf = Lf * (0.5 + rand() * 0.1);
      var NUf = 4, NVf = 3, gu, gv, tt, ss, prof, half, xx, yy, zz, grid = [];
      for (gu = 0; gu <= NUf; gu++) {
        tt = gu / NUf;
        prof = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(tt, 0.72))), 0.62);
        for (gv = 0; gv <= NVf; gv++) {
          ss = (gv / NVf) * 2 - 1;
          half = Wf * 0.5 * prof;
          xx = (tt - 0.5) * Lf; yy = ss * half;
          zz = -Math.abs(ss) * half * 0.24 - (tt - 0.5) * (tt - 0.5) * Lf * 0.2;
          grid.push(xx, yy, zz);
        }
      }
      var startNx = 0.02 + rand() * 0.92, startZ = -7.5 + rand() * 4.0;
      var fph = rand(), fsp = 0.032 + rand() * 0.026, fsc = 0.8 + rand() * 0.35, fsw = 0.7 + rand() * 0.5, ftint = rand();
      var pushF = function (idx, u, s) {
        flP.push(grid[idx * 3], grid[idx * 3 + 1], grid[idx * 3 + 2]);
        flUv.push(u, s);
        flSt.push(startNx, 0, startZ);
        flA.push(fph, fsp, fsc, fsw);
        flTint.push(ftint);
      };
      for (gu = 0; gu < NUf; gu++) {
        for (gv = 0; gv < NVf; gv++) {
          var fa = gu * (NVf + 1) + gv, fb = fa + 1, fc = fa + (NVf + 1), fd = fc + 1;
          pushF(fa, gu / NUf, (gv / NVf) * 2 - 1); pushF(fc, (gu + 1) / NUf, (gv / NVf) * 2 - 1); pushF(fb, gu / NUf, ((gv + 1) / NVf) * 2 - 1);
          pushF(fb, gu / NUf, ((gv + 1) / NVf) * 2 - 1); pushF(fc, (gu + 1) / NUf, (gv / NVf) * 2 - 1); pushF(fd, (gu + 1) / NUf, ((gv + 1) / NVf) * 2 - 1);
        }
      }
    }
    var gFall = new T.BufferGeometry();
    gFall.setAttribute('position', new T.Float32BufferAttribute(flP, 3));
    gFall.setAttribute('aLuv', new T.Float32BufferAttribute(flUv, 2));
    gFall.setAttribute('aStart', new T.Float32BufferAttribute(flSt, 3));
    gFall.setAttribute('aFall', new T.Float32BufferAttribute(flA, 4));
    gFall.setAttribute('aTint', new T.Float32BufferAttribute(flTint, 1));
    var fallMat = new T.ShaderMaterial({
      uniforms: leafUniforms(),
      vertexShader: [
        'attribute vec3 aStart; attribute vec4 aFall; attribute vec2 aLuv; attribute float aTint;',
        'uniform float uTime, uAspect, uPhone, uS, uEnergy;',
        'varying vec2 vLuv; varying float vTint, vFade;',
        GLSL_ROT,
        'void main(){',
        '  float kk = 0.41421356;',
        '  float hh = (12.0 - aStart.z) * kk;',
        '  float hw = hh * uAspect;',
        '  float fall = fract(uTime * aFall.y + aFall.x * 7.0);',
        '  float yy = mix(0.86, -0.88, fall);',
        '  yy = mix(yy, yy * 0.5 + 0.17, uPhone);',
        '  float xx = aStart.x * hw + (sin(uTime * 0.42 + aFall.x * 6.28) * 0.85 + sin(fall * 11.0 + aFall.x * 20.0) * 0.25) * aFall.w;',
        '  vec3 c = vec3(xx, yy * hh, aStart.z + cos(uTime * 0.33 + aFall.x * 4.0) * 0.5);',
        '  mat3 R = rotX(uTime * 0.55 + aFall.x * 9.0) * rotY(uTime * 0.8 + aFall.x * 4.0) * rotZ(uTime * 0.45 + aFall.x * 7.0);',
        '  vec3 wp = c + R * (position * aFall.z * (0.62 + 0.38 * uS));',
        '  vLuv = aLuv; vTint = aTint;',
        '  vFade = smoothstep(0.0, 0.1, fall) * (1.0 - smoothstep(0.86, 1.0, fall));',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: LEAF_FRAG,
      transparent: true, depthWrite: false, side: T.DoubleSide
    });
    group.add(new T.Mesh(gFall, fallMat));

    // ---- warm drifting dust ----
    var ND = coarse ? 60 : 140;
    var dPos = new Float32Array(ND * 3), dSize = new Float32Array(ND), dPh = new Float32Array(ND), dSd = new Float32Array(ND);
    for (var di = 0; di < ND; di++) {
      dPos[di * 3] = -0.02 + rand() * 1.02;
      dPos[di * 3 + 1] = -0.9 + rand() * 1.85;
      dPos[di * 3 + 2] = -13.0 + rand() * 9.5;
      dSize[di] = 1.6 + Math.pow(rand(), 1.6) * 4.2;
      dPh[di] = rand(); dSd[di] = rand();
    }
    var gD = new T.BufferGeometry();
    gD.setAttribute('position', new T.BufferAttribute(dPos, 3));
    gD.setAttribute('aSize', new T.BufferAttribute(dSize, 1));
    gD.setAttribute('aPhase', new T.BufferAttribute(dPh, 1));
    gD.setAttribute('aSeed', new T.BufferAttribute(dSd, 1));
    var dustMat = new T.ShaderMaterial({
      uniforms: { uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uPhone: U.uPhone, uCol: { value: cDust } },
      vertexShader: [
        'attribute float aSize, aPhase, aSeed;',
        'uniform float uTime, uAspect, uPhone, uEnergy; varying float vTw;',
        'void main(){',
        '  float hh = (12.0 - position.z) * 0.41421356;',
        '  float hw = hh * uAspect;',
        '  float xx = position.x * hw + sin(uTime * 0.11 + aPhase * 6.28) * 0.7 + sin(uTime * 0.05 + aSeed * 20.0) * 0.4;',
        '  float yy = (position.y + sin(uTime * 0.15 + aSeed * 6.28) * 0.07) * hh;',
        '  yy = mix(yy, yy * 0.55 + 0.18 * hh, uPhone);',
        '  vec4 mv = modelViewMatrix * vec4(xx, yy, position.z, 1.0);',
        '  vTw = 0.55 + 0.45 * sin(uTime * (0.5 + aSeed * 0.9) + aPhase * 20.0);',
        '  gl_PointSize = aSize * (0.85 + 0.3 * uEnergy) * (20.0 / max(8.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vTw; uniform vec3 uCol;',
        'void main(){',
        '  float r = length(gl_PointCoord - 0.5);',
        '  float a = 1.0 - smoothstep(0.0, 0.5, r); a *= a;',
        '  if (a * vTw < 0.01) discard;',
        '  gl_FragColor = vec4(uCol * (0.8 + 0.3 * vTw), a * vTw * 0.42);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    group.add(new T.Points(gD, dustMat));

    // ---- warm haze clouds ----
    var cloudDefs = [
      { nx: 0.48, ny: 0.55, nyP: 0.62, z: -12.6, w: 10.0, h: 6.6, seed: 0.41, a: 0.24, low: 0, c1: cHazeA, c2: cHazeB },
      { nx: 0.5, ny: -0.52, nyP: 0.2, z: -11.6, w: 9.0, h: 5.8, seed: 0.83, a: 0.22, low: 1, c1: cHazeB, c2: cHazeA }
    ];
    var clouds = [];
    for (var ci = 0; ci < cloudDefs.length; ci++) {
      var cd = cloudDefs[ci];
      var cm = makeCloud(T, cd.c1, cd.c2, cd.a, cd.seed, U.uTime, U.uEnergy);
      group.add(cm);
      clouds.push({ m: cm, nx: cd.nx, ny: cd.ny, nyP: cd.nyP, z: cd.z, w: cd.w, h: cd.h, a: cd.a, low: cd.low });
    }

    noCull(group);

    function update(t, dt, env) {
      U.uTime.value = t;
      var A = env.aspect; if (!(A > 0.05)) A = 1.6;
      var E = energyAmt(env.energy); U.uEnergy.value = E;
      var ph = phoneAmt(A);
      U.uAspect.value = A; U.uPhone.value = ph;
      U.uS.value = Math.max(0.36, Math.min(1.2, A / A0));
      var sx = Math.max(0.5, Math.min(1.15, A / 1.55));
      var sy = Math.max(0.6, Math.min(1.1, A / 1.25));
      for (var i = 0; i < clouds.length; i++) {
        var c = clouds[i], hz = (12 - c.z) * K;
        c.m.position.set(c.nx * hz * A, (c.ny + (c.nyP - c.ny) * ph) * hz, c.z);
        c.m.scale.set(c.w * sx, c.h * sy, 1);
        c.m.material.uniforms.uAlpha.value = c.a * (1 - 0.45 * ph * c.low);
      }
    }
    return { group: group, update: update };
  };

  // ======================================================================
  // 4. AURORA  -  rippling curtains over mountains
  // ======================================================================
  B.aurora = function (ctx) {
    var T = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new T.Group();
    var bg = new T.Color(th.bg), glow = new T.Color(th.glow), ink = new T.Color(th.ink), life = new T.Color(th.life);
    var U = { uTime: { value: 0 }, uEnergy: { value: 0.5 }, uAspect: { value: A0 }, uPhone: { value: 0 } };

    // ---- curtains ----
    var cols = coarse ? 16 : 30, rows = coarse ? 26 : 50;
    var curtainGeo = new T.PlaneGeometry(1, 1, cols, rows);
    var cdefs = [
      { nx: 0.42, z: -11.8, w: 12.5, h: 13.6, base: -5.0, ph: 0.0, bright: 0.9, colA: mixc(life, ink, 0.28), colB: mixc(glow, life, 0.58), colE: mixc(life, ink, 0.74) },
      { nx: 0.72, z: -10.4, w: 9.2, h: 13.0, base: -4.6, ph: 2.1, bright: 0.78, colA: mixc(life, ink, 0.16), colB: mixc(life, glow, 0.35), colE: mixc(ink, life, 0.82) },
      { nx: 0.2, z: -9.4, w: 8.6, h: 12.4, base: -4.2, ph: 4.2, bright: 0.58, colA: mixc(life, glow, 0.35), colB: mixc(glow, life, 0.55), colE: mixc(life, ink, 0.62) },
      { nx: 0.88, z: -8.2, w: 6.6, h: 11.6, base: -3.8, ph: 5.4, bright: 0.68, colA: mixc(life, ink, 0.2), colB: mixc(life, glow, 0.45), colE: mixc(ink, life, 0.85) }
    ];
    var curtains = [];
    var nCur = coarse ? 3 : 4;
    for (var i = 0; i < nCur; i++) {
      (function (cd) {
        var mat = new T.ShaderMaterial({
          uniforms: {
            uTime: U.uTime, uEnergy: U.uEnergy, uPhase: { value: cd.ph }, uBright: { value: cd.bright },
            uColA: { value: cd.colA }, uColB: { value: cd.colB }, uColE: { value: cd.colE }
          },
          vertexShader: [
            'uniform float uTime, uEnergy, uPhase; varying vec2 vUv;',
            'void main(){',
            '  vUv = uv;',
            '  vec3 p = position;',
            '  float fold = sin(uv.x * 6.0 + uTime * 0.42 + uPhase) * 0.5 + sin(uv.x * 11.0 - uTime * 0.31 + uPhase * 1.7) * 0.22;',
            '  p.z += fold * (0.35 + 0.5 * uv.y) * 1.05;',
            '  p.z += (1.0 - 4.0 * (uv.x - 0.5) * (uv.x - 0.5)) * 0.9;',
            '  p.x += (sin(uv.y * 4.2 + uTime * 0.55 + uPhase) * 0.055 + sin(uv.x * 3.0 + uTime * 0.3) * 0.03) * (1.0 - 0.4 * uv.y);',
            '  p.y += sin(uv.x * 4.0 + uTime * 0.35 + uPhase) * 0.018;',
            '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
            '}'
          ].join('\n'),
          fragmentShader: [
            'varying vec2 vUv;',
            'uniform float uTime, uEnergy, uPhase, uBright; uniform vec3 uColA, uColB, uColE;',
            GLSL_NOISE,
            'void main(){',
            '  float x = vUv.x, y = vUv.y, t = uTime;',
            '  vec2 q1 = vec2(x * 26.0 + sin(y * 2.6 + t * 0.22 + uPhase) * 0.55, y * 1.3 - t * 0.14 + uPhase * 1.7);',
            '  float n1 = fbm4(q1);',
            '  float rays = smoothstep(0.27, 0.64, n1);',
            '  float n2 = fbm2(vec2(x * 52.0 + t * 0.06 + uPhase * 2.0, y * 1.8 + 3.7));',
            '  rays *= 0.68 + 0.58 * n2;',
            '  float fine = fbm2(vec2(x * 90.0 - t * 0.05, y * 0.9 + 9.1 + uPhase));',
            '  rays *= 0.78 + 0.44 * fine;',
            '  float vEnv = smoothstep(0.0, 0.1, y) * (1.0 - smoothstep(0.42, 1.0, y));',
            '  float fringe = exp(-pow((y - 0.2) / 0.055, 2.0));',
            '  float hEnv = smoothstep(0.0, 0.18, x) * (1.0 - smoothstep(0.76, 1.0, x));',
            '  float inten = (rays * vEnv + fringe * (0.28 + 0.55 * rays) * 0.85) * hEnv * uBright;',
            '  vec3 col = mix(uColA, uColB, smoothstep(0.05, 0.8, y));',
            '  col = mix(col, uColE, clamp(fringe * (0.45 + 0.5 * rays) + pow(rays, 3.0) * 0.16, 0.0, 1.0));',
            '  float a = inten * 0.56 * (0.8 + 0.4 * uEnergy);',
            '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.5));',
            '}'
          ].join('\n'),
          transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending
        });
        var m = new T.Mesh(curtainGeo, mat);
        group.add(m);
        curtains.push({ m: m, d: cd });
      })(cdefs[i]);
    }

    // ---- low mountain silhouettes ----
    function makeMountain(zPos, seed, far) {
      var SEG = coarse ? 26 : 48, x, i;
      var pos = [], uv = [];
      function sstepJ(a, b, v) { var t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); }
      function ridge(xn) {
        if (far) {
          var right = sstepJ(-0.15, 0.55, xn);
          return -3.2 + 3.7 * right + 1.25 * Math.sin(xn * 3.1 + 0.8) * (0.25 + 0.75 * right) +
            0.65 * Math.sin(xn * 7.3 + 1.9) * (0.15 + 0.85 * right) + 0.3 * Math.sin(xn * 14.0 + seed) * (0.3 + 0.7 * right);
        }
        var r2 = sstepJ(-0.35, 0.45, xn);
        return -3.55 + 2.2 * r2 + 0.8 * Math.sin(xn * 2.5 + 2.2) * (0.35 + 0.65 * r2) +
          0.4 * Math.sin(xn * 6.1 + 0.4 + seed) + 0.22 * Math.sin(xn * 12.7 + seed * 2.0);
      }
      var X0 = -1.06, X1 = 1.06, bottom = -9.6;
      for (i = 0; i < SEG; i++) {
        var xa = X0 + (X1 - X0) * (i / SEG), xb = X0 + (X1 - X0) * ((i + 1) / SEG);
        var ya = ridge(xa), yb = ridge(xb);
        // triangle 1: (xa, ya) (xa, bottom) (xb, yb)
        pos.push(xa, ya, 0, xa, bottom, 0, xb, yb, 0);
        uv.push(xa * 0.5 + 0.5, 0, xa * 0.5 + 0.5, 1, xb * 0.5 + 0.5, 0);
        // triangle 2: (xb, yb) (xa, bottom) (xb, bottom)
        pos.push(xb, yb, 0, xa, bottom, 0, xb, bottom, 0);
        uv.push(xb * 0.5 + 0.5, 0, xa * 0.5 + 0.5, 1, xb * 0.5 + 0.5, 1);
      }
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      var mat = new T.ShaderMaterial({
        uniforms: {
          uDark: { value: far ? mixc(bg, glow, 0.75) : mixc(bg, glow, 0.18) }, uSnow: { value: far ? mixc(life, ink, 0.72) : mixc(life, ink, 0.5) },
          uLife: { value: life }, uEnergy: U.uEnergy, uSeed: { value: seed }
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv; uniform vec3 uDark, uSnow, uLife; uniform float uEnergy, uSeed;',
          GLSL_NOISE,
          'void main(){',
          '  float n = vnoise(vec2(vUv.x * 26.0 + uSeed, 3.0)) * 0.6 + 0.4 * vnoise(vec2(vUv.x * 60.0, 7.0 + uSeed));',
          '  float rimW = 0.025 + 0.05 * n;',
          '  float rim = 1.0 - smoothstep(0.0, rimW, vUv.y);',
          '  float body = smoothstep(0.0, 0.5, vUv.y);',
          '  vec3 col = uDark + uLife * 0.05 * (1.0 - body);',
          '  col = mix(col, uSnow, rim * rim * (0.30 + 0.25 * uEnergy));',
          '  gl_FragColor = vec4(col, 0.94);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, side: T.DoubleSide
      });
      var m = new T.Mesh(g, mat);
      m.position.z = zPos;
      return m;
    }
    var farM = makeMountain(-7.0, 1.3, true);
    var nearM = makeMountain(-5.0, 4.7, false);
    group.add(farM); group.add(nearM);

    // ---- sparse twinkling stars ----
    var NSt = coarse ? 70 : 145;
    var stP = new Float32Array(NSt * 3), stS = new Float32Array(NSt), stPh = new Float32Array(NSt);
    for (i = 0; i < NSt; i++) {
      stP[i * 3] = -0.12 + rand() * 1.14;
      stP[i * 3 + 1] = 0.02 + rand() * 0.96;
      stP[i * 3 + 2] = -13.5 + rand() * 4.0;
      stS[i] = 1.4 + Math.pow(rand(), 2.0) * 3.6;
      stPh[i] = rand();
    }
    var gSt = new T.BufferGeometry();
    gSt.setAttribute('position', new T.BufferAttribute(stP, 3));
    gSt.setAttribute('aSize', new T.BufferAttribute(stS, 1));
    gSt.setAttribute('aPhase', new T.BufferAttribute(stPh, 1));
    var stMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy, uAspect: U.uAspect, uPhone: U.uPhone,
        uCol: { value: mixc(ink, life, 0.3) }
      },
      vertexShader: [
        'attribute float aSize, aPhase;',
        'uniform float uTime, uEnergy, uAspect, uPhone; varying float vTw;',
        'void main(){',
        '  float hh = (12.0 - position.z) * 0.41421356;',
        '  float hw = hh * uAspect;',
        '  float ny = mix(position.y, position.y * 0.72 + 0.26, uPhone);',
        '  vec4 mv = modelViewMatrix * vec4(position.x * hw, ny * hh, position.z, 1.0);',
        '  vTw = 0.5 + 0.5 * sin(uTime * (0.5 + aPhase * 1.2) + aPhase * 31.0);',
        '  gl_PointSize = aSize * (0.85 + 0.35 * uEnergy) * (20.0 / max(8.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vTw; uniform vec3 uCol;',
        'void main(){',
        '  float r = length(gl_PointCoord - 0.5);',
        '  float a = 1.0 - smoothstep(0.0, 0.5, r); a = a * a * vTw;',
        '  if (a < 0.01) discard;',
        '  gl_FragColor = vec4(uCol * (0.85 + 0.3 * vTw), a * 0.5);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    group.add(new T.Points(gSt, stMat));

    // ---- horizon glow ----
    var hazeMat = new T.ShaderMaterial({
      uniforms: {
        uTime: U.uTime, uEnergy: U.uEnergy,
        uColA: { value: mixc(life, glow, 0.5) }, uColB: { value: mixc(life, ink, 0.35) }
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform float uTime, uEnergy; uniform vec3 uColA, uColB;',
        GLSL_NOISE,
        'void main(){',
        '  vec2 p = vUv * 2.0 - 1.0;',
        '  float band = exp(-pow((p.y + 0.05) * 2.4, 2.0));',
        '  float xfade = 1.0 - smoothstep(0.3, 1.0, abs(p.x + 0.05));',
        '  float n = fbm2(vec2(p.x * 3.5 + uTime * 0.03, p.y * 4.0));',
        '  float a = band * xfade * (0.55 + 0.5 * n) * 0.25 * (0.85 + 0.3 * uEnergy);',
        '  gl_FragColor = vec4(mix(uColA, uColB, n), clamp(a, 0.0, 0.25));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    var haze = new T.Mesh(new T.PlaneGeometry(1, 1), hazeMat);
    haze.position.z = -7.6;
    group.add(haze);

    noCull(group);

    function update(t, dt, env) {
      U.uTime.value = t;
      var A = env.aspect; if (!(A > 0.05)) A = 1.6;
      var E = energyAmt(env.energy); U.uEnergy.value = E;
      var ph = phoneAmt(A);
      U.uAspect.value = A; U.uPhone.value = ph;
      var sw = Math.max(0.48, Math.min(1.1, A / 1.55));
      for (var i = 0; i < curtains.length; i++) {
        var cu = curtains[i], d = cu.d, hh = (12 - d.z) * K, hw = hh * A;
        var topD = d.base + d.h, topP = hh * 0.95;
        var bot = d.base + ph * (-0.15 * hh - d.base);
        var top = topD + ph * (topP - topD);
        cu.m.position.set(d.nx * hw, (top + bot) * 0.5, d.z);
        cu.m.scale.set(d.w * sw, top - bot, 1);
      }
      // mountains
      var hzF = (12 + 7.0) * K * A;
      var ysF = 1 - 0.28 * ph;
      farM.scale.set(hzF * 1.03, ysF, 1);
      farM.position.y = -1.0 * ph;
      var hzN = (12 + 5.0) * K * A;
      var ysN = 1 - 0.32 * ph;
      nearM.scale.set(hzN * 1.03, ysN, 1);
      nearM.position.y = -0.8 * ph;
      // horizon haze
      var hzH = (12 + 7.6) * K;
      haze.position.set(0.3 * hzH * A, -2.4 + 2.0 * ph, -7.6);
      haze.scale.set(hzH * A * 1.3, 6.0, 1);
    }
    return { group: group, update: update };
  };
})();
