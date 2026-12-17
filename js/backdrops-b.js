/* Four worlds for Organon of Medicine: porcelain, manuscript, belladonna, dawn.
   Plain ES5 IIFE registering on window.ORGANON_BACKDROPS. No external assets. */
(function () {
  'use strict';

  var TAN_HALF_FOV = 0.41421356237309503; /* Math.tan(22.5 * Math.PI / 180) */

  function halfH(z) {
    return (12 - z) * TAN_HALF_FOV;
  }

  function mixHex(THREE, a, b, t) {
    return new THREE.Color(a).lerp(new THREE.Color(b), t);
  }

  /* Merge an array of indexed BufferGeometries with matching attributes. */
  function mergeGeos(THREE, list) {
    var i, j, g, attr, name, names = [], totalV = 0, totalI = 0;
    var first = list[0];
    if (!first) return new THREE.BufferGeometry();
    for (name in first.attributes) {
      if (Object.prototype.hasOwnProperty.call(first.attributes, name)) names.push(name);
    }
    for (i = 0; i < list.length; i++) {
      g = list[i];
      totalV += g.attributes.position.count;
      totalI += g.index ? g.index.count : g.attributes.position.count;
    }
    var out = new THREE.BufferGeometry();
    for (j = 0; j < names.length; j++) {
      name = names[j];
      var itemSize = first.attributes[name].itemSize;
      var arr = new Float32Array(totalV * itemSize);
      var vOff = 0;
      for (i = 0; i < list.length; i++) {
        attr = list[i].attributes[name];
        arr.set(attr.array, vOff * itemSize);
        vOff += attr.count;
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
    }
    var idx = new (totalV > 65535 ? Uint32Array : Uint16Array)(totalI);
    var vBase = 0, iOff = 0;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      if (g.index) {
        var src = g.index.array;
        for (j = 0; j < src.length; j++) idx[iOff + j] = src[j] + vBase;
        iOff += src.length;
      } else {
        var vc = g.attributes.position.count;
        for (j = 0; j < vc; j++) idx[iOff + j] = vBase + j;
        iOff += vc;
      }
      vBase += g.attributes.position.count;
    }
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  /* Add constant per-vertex float attribute to a BufferGeometry. */
  function tagAttr(THREE, geo, name, val) {
    var n = geo.attributes.position.count;
    var arr = new Float32Array(n);
    for (var i = 0; i < n; i++) arr[i] = val;
    geo.setAttribute(name, new THREE.BufferAttribute(arr, 1));
    return geo;
  }

  /* Build a tapered ribbon stroke along 2D/3D points {x,y,z?} with widths[i]. */
  function makeRibbon(THREE, pts, widths, progStart, progEnd, swayScale) {
    var n = pts.length;
    var pos = new Float32Array(n * 2 * 3);
    var uvs = new Float32Array(n * 2 * 2);
    var prog = new Float32Array(n * 2);
    var sway = new Float32Array(n * 2);
    var idx = new Uint16Array((n - 1) * 6);
    var i, dx, dy, len, nx, ny, u, w, p, sw;

    for (i = 0; i < n; i++) {
      if (i === 0) {
        dx = pts[1].x - pts[0].x;
        dy = pts[1].y - pts[0].y;
      } else if (i === n - 1) {
        dx = pts[n - 1].x - pts[n - 2].x;
        dy = pts[n - 1].y - pts[n - 2].y;
      } else {
        dx = pts[i + 1].x - pts[i - 1].x;
        dy = pts[i + 1].y - pts[i - 1].y;
      }
      len = Math.sqrt(dx * dx + dy * dy) || 1;
      nx = -dy / len;
      ny = dx / len;
      u = i / (n - 1);
      w = widths[i] * 0.5;
      p = progStart + (progEnd - progStart) * u;
      sw = u * (swayScale || 0);
      var pz = pts[i].z || 0;

      pos[i * 6 + 0] = pts[i].x - nx * w;
      pos[i * 6 + 1] = pts[i].y - ny * w;
      pos[i * 6 + 2] = pz;
      pos[i * 6 + 3] = pts[i].x + nx * w;
      pos[i * 6 + 4] = pts[i].y + ny * w;
      pos[i * 6 + 5] = pz;

      uvs[i * 4 + 0] = 0;
      uvs[i * 4 + 1] = u;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = u;

      prog[i * 2 + 0] = p;
      prog[i * 2 + 1] = p;
      sway[i * 2 + 0] = sw;
      sway[i * 2 + 1] = sw;

      if (i < n - 1) {
        var b = i * 2, o = i * 6;
        idx[o + 0] = b;     idx[o + 1] = b + 1; idx[o + 2] = b + 2;
        idx[o + 3] = b + 1; idx[o + 4] = b + 3; idx[o + 5] = b + 2;
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('aProg', new THREE.BufferAttribute(prog, 1));
    g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  /* Create gentle dust/pollen Points layer (sizePx in screen pixels at z=0). */
  function makeMotes(THREE, count, rand, disc, colorHex, sizePx, opacity, additive, zMin, zMax) {
    var pos = new Float32Array(count * 3);
    var phase = new Float32Array(count);
    for (var i = 0; i < count; i++) {
      /* Bias motes away from left third (-0.35..1.0) so text stays clear */
      pos[i * 3 + 0] = -0.35 + rand() * 1.35;
      pos[i * 3 + 1] = (rand() * 2 - 1);
      pos[i * 3 + 2] = zMin + rand() * (zMax - zMin);
      phase[i] = rand() * Math.PI * 2;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: disc },
        uCol: { value: new THREE.Color(colorHex) },
        uTime: { value: 0 },
        uAspect: { value: 1.6 },
        uSize: { value: sizePx },
        uAlpha: { value: opacity },
        uEnergy: { value: 0 }
      },
      vertexShader: [
        'attribute float aPhase;',
        'uniform float uTime, uAspect, uSize, uEnergy;',
        'varying float vTwinkle;',
        'void main() {',
        '  float halfH = (12.0 - position.z) * 0.41421356;',
        '  float x = position.x * halfH * uAspect;',
        '  float y = position.y * halfH;',
        '  float driftX = sin(uTime * 0.24 + aPhase * 1.7) * 0.38;',
        '  float driftY = mod(y + uTime * 0.16 + aPhase * 2.0 + halfH, halfH * 2.0) - halfH;',
        '  vec4 mv = modelViewMatrix * vec4(x + driftX, driftY, position.z, 1.0);',
        '  vTwinkle = (0.45 + 0.55 * sin(uTime * 1.0 + aPhase * 3.1)) * (0.85 + 0.25 * uEnergy);',
        '  gl_PointSize = uSize * (12.0 / max(1.0, -mv.z)) * (0.75 + 0.4 * fract(aPhase));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap;',
        'uniform vec3 uCol;',
        'uniform float uAlpha;',
        'varying float vTwinkle;',
        'void main() {',
        '  float d = texture2D(uMap, gl_PointCoord).a;',
        '  gl_FragColor = vec4(uCol, d * uAlpha * vTwinkle);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  /* =========================================================================
     1. PORCELAIN (light) — Meissen blue-and-white "blue onion" & plate rims
     ========================================================================= */
  window.ORGANON_BACKDROPS.porcelain = function (ctx) {
    var THREE = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new THREE.Group();
    var cobaltDeep = new THREE.Color(th.ink);
    var cobaltMid = new THREE.Color(th.life);
    var cobaltWash = mixHex(THREE, th.glow, th.life, 0.50);

    var uTime = { value: 0 };
    var uDraw = { value: 1 };
    var uEnergy = { value: 0 };

    /* --- Plate rims behind the figure --- */
    var plateGroup = new THREE.Group();
    plateGroup.position.set(2.4, 0.2, -10.2);
    group.add(plateGroup);

    var outerRimMat = new THREE.ShaderMaterial({
      uniforms: { uDeep: { value: cobaltDeep }, uMid: { value: cobaltMid }, uTime: uTime, uEnergy: uEnergy },
      vertexShader: 'varying vec2 vPos; void main(){ vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vPos;',
        'uniform vec3 uDeep, uMid; uniform float uTime, uEnergy;',
        'void main(){',
        '  float r = length(vPos);',
        '  float ang = atan(vPos.y, vPos.x);',
        '  float ringOuter = smoothstep(5.04, 4.98, r) * smoothstep(4.32, 4.38, r);',
        '  float innerEdge = smoothstep(4.38, 4.35, r) * smoothstep(4.28, 4.31, r);',
        '  float outerEdge = smoothstep(5.06, 5.02, r) * smoothstep(4.96, 4.99, r);',
        '  float repeatN = 36.0;',
        '  float sector = fract(ang / 6.2831853 * repeatN);',
        '  float arch = abs(sector - 0.5) * 2.0;',
        '  float rNorm = clamp((r - 4.36) / 0.62, 0.0, 1.0);',
        '  float scallop = smoothstep(0.055, 0.0, abs(rNorm - (0.34 + 0.34 * sin(arch * 3.14159))));',
        '  float scallop2 = smoothstep(0.045, 0.0, abs(rNorm - (0.20 + 0.22 * sin(arch * 3.14159))));',
        '  float bead = smoothstep(0.16, 0.06, length(vec2((sector - 0.5) * 1.4, (rNorm - 0.80) * 1.15)));',
        '  float leafTick = smoothstep(0.13, 0.03, abs(sector - 0.5)) * smoothstep(0.0, 0.45, rNorm) * smoothstep(0.75, 0.35, rNorm);',
        '  float pat = clamp(scallop * 0.65 + scallop2 * 0.40 + bead * 0.9 + leafTick * 0.55 + innerEdge * 0.75 + outerEdge * 0.85, 0.0, 1.0);',
        '  float glaze = ringOuter * 0.075;',
        '  float leftCalm = smoothstep(-5.2, 0.8, vPos.x);',
        '  float alpha = (pat * 0.24 + glaze) * (0.32 + 0.68 * leftCalm) * (0.94 + uEnergy * 0.10);',
        '  vec3 col = mix(uMid, uDeep, pat * 0.65);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });
    var outerPlate = new THREE.Mesh(new THREE.RingGeometry(4.22, 5.12, coarse ? 64 : 96, 1), outerRimMat);
    outerPlate.renderOrder = 1;
    plateGroup.add(outerPlate);

    var innerRimMat = new THREE.ShaderMaterial({
      uniforms: { uDeep: { value: cobaltDeep }, uMid: { value: cobaltMid }, uEnergy: uEnergy },
      vertexShader: 'varying vec2 vPos; void main(){ vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vPos;',
        'uniform vec3 uDeep, uMid; uniform float uEnergy;',
        'void main(){',
        '  float r = length(vPos);',
        '  float ang = atan(vPos.y, vPos.x);',
        '  float lineA = smoothstep(3.26, 3.22, r) * smoothstep(3.16, 3.20, r);',
        '  float lineB = smoothstep(3.04, 3.01, r) * smoothstep(2.97, 3.00, r);',
        '  float dots = smoothstep(0.35, 0.85, cos(ang * 48.0)) * smoothstep(3.16, 3.12, r) * smoothstep(3.06, 3.10, r);',
        '  float leftCalm = smoothstep(-4.0, 0.5, vPos.x);',
        '  float alpha = (lineA * 0.16 + lineB * 0.11 + dots * 0.18) * (0.3 + 0.7 * leftCalm) * (0.95 + uEnergy * 0.08);',
        '  gl_FragColor = vec4(mix(uMid, uDeep, 0.4), alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });
    var innerPlate = new THREE.Mesh(new THREE.RingGeometry(2.92, 3.30, coarse ? 56 : 84, 1), innerRimMat);
    innerPlate.position.z = 0.3;
    innerPlate.renderOrder = 2;
    plateGroup.add(innerPlate);

    /* --- Shared Porcelain Brush & Wash Materials --- */
    var strokeMat = new THREE.ShaderMaterial({
      uniforms: { uDeep: { value: cobaltDeep }, uMid: { value: cobaltMid }, uTime: uTime, uDraw: uDraw, uEnergy: uEnergy },
      vertexShader: [
        'attribute float aProg, aSway;',
        'uniform float uTime, uEnergy;',
        'varying vec2 vUv; varying float vProg;',
        'void main(){',
        '  vUv = uv; vProg = aProg;',
        '  vec3 p = position;',
        '  float swayAmt = aSway * (0.04 + 0.015 * uEnergy);',
        '  p.x += sin(uTime * 0.55 + position.y * 0.7 + position.x * 0.4) * swayAmt;',
        '  p.y += cos(uTime * 0.48 + position.x * 0.6) * swayAmt * 0.7;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uDeep, uMid; uniform float uDraw, uEnergy;',
        'varying vec2 vUv; varying float vProg;',
        'void main(){',
        '  float reveal = smoothstep(vProg, vProg + 0.06, uDraw + 0.06);',
        '  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);',
        '  float brush = smoothstep(0.0, 0.38, edge);',
        '  float pigmentEdge = smoothstep(0.25, 0.75, abs(vUv.x * 2.0 - 1.0));',
        '  vec3 col = mix(uMid, uDeep, 0.55 + 0.35 * pigmentEdge);',
        '  float alpha = brush * reveal * (0.45 + 0.06 * uEnergy);',
        '  if (alpha < 0.004) discard;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });

    var washMat = new THREE.ShaderMaterial({
      uniforms: { uMid: { value: cobaltWash }, uDeep: { value: cobaltMid }, uTime: uTime, uDraw: uDraw, uEnergy: uEnergy },
      vertexShader: [
        'attribute float aProg, aSway;',
        'uniform float uTime, uEnergy;',
        'varying vec2 vUv; varying float vProg;',
        'void main(){',
        '  vUv = uv; vProg = aProg;',
        '  vec3 p = position;',
        '  float swayAmt = aSway * (0.04 + 0.015 * uEnergy);',
        '  p.x += sin(uTime * 0.55 + position.y * 0.7 + position.x * 0.4) * swayAmt;',
        '  p.y += cos(uTime * 0.48 + position.x * 0.6) * swayAmt * 0.7;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uMid, uDeep; uniform float uDraw, uEnergy;',
        'varying vec2 vUv; varying float vProg;',
        'void main(){',
        '  float reveal = smoothstep(vProg, vProg + 0.14, uDraw + 0.08);',
        '  float grad = smoothstep(0.0, 0.85, vUv.y);',
        '  float edgeSoft = smoothstep(0.0, 0.22, 1.0 - abs(vUv.x * 2.0 - 1.0));',
        '  vec3 col = mix(uMid, uDeep, grad * 0.45);',
        '  float alpha = (0.13 + 0.13 * (1.0 - grad * 0.4)) * edgeSoft * reveal * (0.95 + 0.08 * uEnergy);',
        '  if (alpha < 0.003) discard;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });

    function addCurl(strokeList, cx, cy, z, startAngle, radius, turns, dir, pStart, pEnd, sway) {
      var segs = coarse ? 18 : 26;
      var pts = [], ws = [];
      for (var i = 0; i <= segs; i++) {
        var u = i / segs;
        var a = startAngle + dir * u * turns * Math.PI * 2;
        var r = radius * (1 - u * 0.82);
        pts.push({
          x: cx + Math.cos(a) * r - Math.cos(startAngle) * radius,
          y: cy + Math.sin(a) * r - Math.sin(startAngle) * radius,
          z: z
        });
        ws.push(0.062 * (1 - u * 0.72) * Math.sin(u * Math.PI * 0.88 + 0.15));
      }
      strokeList.push(makeRibbon(THREE, pts, ws, pStart, pEnd, sway));
    }

    function addDot(strokeList, cx, cy, z, r, pStart, sway) {
      var pts = [], ws = [], segs = 8;
      for (var i = 0; i <= segs; i++) {
        var u = i / segs, a = u * Math.PI;
        pts.push({ x: cx + Math.cos(a) * r * 0.5, y: cy, z: z });
        ws.push(r * 1.45 * Math.sin(a + 0.1));
      }
      strokeList.push(makeRibbon(THREE, pts, ws, pStart, pStart + 0.08, sway));
    }

    /* Rounded scalloped petal or curved leaf */
    function addPetal(washList, strokeList, cx, cy, z, angle, len, wid, isRound, curveAmt, pStart, sway) {
      var segs = 10;
      var pos = new Float32Array((segs + 1) * 2 * 3);
      var uvs = new Float32Array((segs + 1) * 2 * 2);
      var idx = new Uint16Array(segs * 6);
      var ca = Math.cos(angle), sa = Math.sin(angle);
      var nx = -sa, ny = ca;
      var outlineL = [], outlineR = [], wL = [], wR = [], midPts = [], wMid = [];
      for (var i = 0; i <= segs; i++) {
        var v = i / segs;
        var profile = isRound
          ? Math.sin(Math.pow(v, 0.52) * Math.PI) * (0.75 + 0.35 * Math.sin(v * Math.PI))
          : Math.sin(Math.pow(v, 0.74) * Math.PI);
        var hw = wid * profile * 0.5;
        var dist = v * len;
        var bend = Math.sin(v * Math.PI) * curveAmt;
        var px = cx + ca * dist + nx * bend;
        var py = cy + sa * dist + ny * bend;
        pos[i * 6 + 0] = px - nx * hw; pos[i * 6 + 1] = py - ny * hw; pos[i * 6 + 2] = z;
        pos[i * 6 + 3] = px + nx * hw; pos[i * 6 + 4] = py + ny * hw; pos[i * 6 + 5] = z;
        uvs[i * 4 + 0] = 0; uvs[i * 4 + 1] = v;
        uvs[i * 4 + 2] = 1; uvs[i * 4 + 3] = v;
        outlineL.push({ x: px - nx * hw, y: py - ny * hw, z: z + 0.02 });
        outlineR.push({ x: px + nx * hw, y: py + ny * hw, z: z + 0.02 });
        var bW = 0.036 * (0.45 + 0.55 * Math.sin(v * Math.PI));
        wL.push(bW);
        wR.push(bW);
        if (i <= segs - 1) {
          midPts.push({ x: px, y: py, z: z + 0.02 });
          wMid.push(0.026 * (1 - v * 0.55));
          var b = i * 2, o = i * 6;
          idx[o + 0] = b; idx[o + 1] = b + 1; idx[o + 2] = b + 2;
          idx[o + 3] = b + 1; idx[o + 4] = b + 3; idx[o + 5] = b + 2;
        }
      }
      var wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      wg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      wg.setIndex(new THREE.BufferAttribute(idx, 1));
      tagAttr(THREE, wg, 'aProg', pStart);
      tagAttr(THREE, wg, 'aSway', sway);
      washList.push(wg);

      strokeList.push(makeRibbon(THREE, outlineL, wL, pStart, pStart + 0.22, sway));
      strokeList.push(makeRibbon(THREE, outlineR, wR, pStart, pStart + 0.22, sway));
      strokeList.push(makeRibbon(THREE, midPts, wMid, pStart + 0.06, pStart + 0.24, sway));
    }

    function addFlower(washList, strokeList, cx, cy, z, radius, petals, rot, pStart, sway) {
      var i;
      var coreR = radius * 0.17;
      for (i = 0; i < petals; i++) {
        var a = rot + (i / petals) * Math.PI * 2;
        var pLen = radius * (0.76 + 0.12 * Math.sin(i * 2.1));
        var pWid = radius * (0.48 + 0.05 * Math.cos(i * 1.7));
        addPetal(washList, strokeList, cx + Math.cos(a) * coreR, cy + Math.sin(a) * coreR, z, a, pLen, pWid, true, 0.0, pStart + (i / petals) * 0.12, sway);
      }
      /* Clean cobalt center ring + stamen beads */
      var ringPts = [], ringW = [], segs = 16;
      for (i = 0; i <= segs; i++) {
        var u = i / segs, ang = u * Math.PI * 2;
        ringPts.push({ x: cx + Math.cos(ang) * coreR, y: cy + Math.sin(ang) * coreR, z: z + 0.04 });
        ringW.push(0.042);
      }
      strokeList.push(makeRibbon(THREE, ringPts, ringW, pStart + 0.04, pStart + 0.18, sway));
      addDot(strokeList, cx, cy, z + 0.05, coreR * 0.72, pStart + 0.08, sway);
    }

    function buildBranchCluster(curvePts, flowersSpec, leavesSpec, curlsSpec, zBase) {
      var wList = [], sList = [];
      var curve = new THREE.CatmullRomCurve3(curvePts);
      var segs = coarse ? 28 : 44;
      var pts = [], ws = [];
      for (var i = 0; i <= segs; i++) {
        var u = i / segs;
        var p = curve.getPoint(u);
        pts.push({ x: p.x, y: p.y, z: zBase + p.z });
        ws.push(0.115 * (1 - u * 0.72) * (0.85 + 0.15 * Math.sin(u * 12)));
      }
      sList.push(makeRibbon(THREE, pts, ws, 0.0, 0.55, 0.8));

      for (i = 0; i < curlsSpec.length; i++) {
        var c = curlsSpec[i];
        var cp = curve.getPoint(c.u);
        addCurl(sList, cp.x, cp.y, zBase + cp.z + 0.01, c.ang, c.r, c.turns, c.dir, 0.25 + c.u * 0.4, 0.55 + c.u * 0.4, 0.6 + c.u * 0.9);
        addDot(sList, cp.x + Math.cos(c.ang) * c.r * 0.35, cp.y + Math.sin(c.ang) * c.r * 0.35, zBase + cp.z + 0.02, 0.08, 0.35 + c.u * 0.4, 0.7 + c.u);
      }
      for (i = 0; i < leavesSpec.length; i++) {
        var l = leavesSpec[i];
        var lp = curve.getPoint(l.u);
        addPetal(wList, sList, lp.x, lp.y, zBase + lp.z + 0.02, l.ang, l.len, l.wid, false, l.curve || 0.12, 0.2 + l.u * 0.45, 0.5 + l.u * 0.9);
      }
      for (i = 0; i < flowersSpec.length; i++) {
        var f = flowersSpec[i];
        var fp = curve.getPoint(f.u);
        var ox = fp.x + (f.ox || 0), oy = fp.y + (f.oy || 0);
        /* Short pedicel from main vine to blossom center */
        if (f.ox || f.oy) {
          sList.push(makeRibbon(THREE, [{ x: fp.x, y: fp.y, z: zBase + fp.z }, { x: ox, y: oy, z: zBase + fp.z + 0.02 }], [0.06, 0.04], 0.22 + f.u * 0.4, 0.34 + f.u * 0.4, 0.6 + f.u));
        }
        addFlower(wList, sList, ox, oy, zBase + fp.z + 0.05, f.r, coarse ? Math.max(6, f.n - 2) : f.n, f.rot, 0.3 + f.u * 0.42, 0.7 + f.u);
      }

      var grp = new THREE.Group();
      var wMesh = new THREE.Mesh(mergeGeos(THREE, wList), washMat);
      var sMesh = new THREE.Mesh(mergeGeos(THREE, sList), strokeMat);
      wMesh.renderOrder = 3;
      sMesh.renderOrder = 4;
      grp.add(wMesh);
      grp.add(sMesh);
      return grp;
    }

    var topBranch = buildBranchCluster(
      [
        new THREE.Vector3(0.4, 0.2, 0),
        new THREE.Vector3(-1.3, -0.25, 0.1),
        new THREE.Vector3(-3.3, -0.10, 0.05),
        new THREE.Vector3(-5.2, -0.45, -0.1),
        new THREE.Vector3(-6.9, -0.20, -0.15)
      ],
      [
        { u: 0.14, r: 0.96, n: 8, rot: 0.2, ox: -0.15, oy: -0.45 },
        { u: 0.52, r: 0.78, n: 7, rot: 0.8, ox: 0.08, oy: -0.38 },
        { u: 0.88, r: 0.56, n: 6, rot: 1.4, ox: -0.05, oy: -0.28 }
      ],
      [
        { u: 0.26, ang: -2.1, len: 1.05, wid: 0.46, curve: 0.14 },
        { u: 0.36, ang: 2.3, len: 0.92, wid: 0.40, curve: -0.12 },
        { u: 0.66, ang: -2.4, len: 0.88, wid: 0.38, curve: 0.10 },
        { u: 0.74, ang: 2.0, len: 0.76, wid: 0.34, curve: -0.10 }
      ],
      [
        { u: 0.08, ang: -1.4, r: 0.58, turns: 1.25, dir: -1 },
        { u: 0.42, ang: -1.8, r: 0.52, turns: 1.3, dir: 1 },
        { u: 0.82, ang: 2.2, r: 0.46, turns: 1.35, dir: -1 },
        { u: 0.98, ang: 3.0, r: 0.42, turns: 1.4, dir: 1 }
      ],
      -3.8
    );
    group.add(topBranch);

    var rightBranch = buildBranchCluster(
      [
        new THREE.Vector3(0.3, 3.1, 0),
        new THREE.Vector3(-0.35, 1.4, 0.15),
        new THREE.Vector3(-0.10, -0.4, 0.05),
        new THREE.Vector3(-0.50, -2.0, -0.05),
        new THREE.Vector3(-0.15, -3.5, -0.1)
      ],
      [
        { u: 0.18, r: 0.85, n: 8, rot: 0.5, ox: -0.42, oy: 0.06 },
        { u: 0.56, r: 0.98, n: 9, rot: 1.1, ox: -0.46, oy: -0.05 },
        { u: 0.90, r: 0.72, n: 7, rot: 0.3, ox: -0.35, oy: 0.08 }
      ],
      [
        { u: 0.30, ang: 2.7, len: 1.05, wid: 0.46, curve: 0.14 },
        { u: 0.40, ang: -0.9, len: 0.95, wid: 0.42, curve: -0.12 },
        { u: 0.72, ang: 2.5, len: 0.95, wid: 0.40, curve: 0.12 },
        { u: 0.82, ang: -1.3, len: 0.82, wid: 0.36, curve: -0.10 }
      ],
      [
        { u: 0.10, ang: 2.8, r: 0.55, turns: 1.3, dir: 1 },
        { u: 0.46, ang: 2.4, r: 0.62, turns: 1.35, dir: -1 },
        { u: 0.68, ang: -2.2, r: 0.48, turns: 1.2, dir: 1 },
        { u: 0.98, ang: -1.6, r: 0.45, turns: 1.4, dir: -1 }
      ],
      -3.5
    );
    group.add(rightBranch);

    var bottomBranch = buildBranchCluster(
      [
        new THREE.Vector3(0.4, -0.2, 0),
        new THREE.Vector3(-1.5, 0.28, 0.1),
        new THREE.Vector3(-3.4, 0.10, 0.05),
        new THREE.Vector3(-5.2, 0.42, -0.05),
        new THREE.Vector3(-6.9, 0.18, -0.1)
      ],
      [
        { u: 0.20, r: 0.92, n: 8, rot: 0.7, ox: -0.12, oy: 0.44 },
        { u: 0.58, r: 0.74, n: 7, rot: 0.1, ox: 0.06, oy: 0.36 },
        { u: 0.92, r: 0.54, n: 6, rot: 1.2, ox: -0.05, oy: 0.26 }
      ],
      [
        { u: 0.32, ang: 2.1, len: 1.0, wid: 0.44, curve: -0.14 },
        { u: 0.42, ang: -2.4, len: 0.86, wid: 0.38, curve: 0.12 },
        { u: 0.74, ang: 2.4, len: 0.82, wid: 0.36, curve: -0.10 }
      ],
      [
        { u: 0.12, ang: 1.7, r: 0.54, turns: 1.25, dir: 1 },
        { u: 0.48, ang: 2.0, r: 0.50, turns: 1.3, dir: -1 },
        { u: 0.84, ang: 2.7, r: 0.44, turns: 1.35, dir: 1 }
      ],
      -3.9
    );
    group.add(bottomBranch);

    var motes = makeMotes(THREE, coarse ? 45 : 90, rand, ctx.disc, th.life, 10.0, 0.22, false, -6.5, -2.5);
    motes.renderOrder = 6;
    group.add(motes);

    var smoothE = 0;

    return {
      group: group,
      update: function (t, dt, env) {
        smoothE += (env.energy - smoothE) * Math.min(1, dt * 2.5);
        uTime.value = t;
        uEnergy.value = smoothE;
        uDraw.value = Math.min(1, t / 3.8);
        motes.material.uniforms.uTime.value = t;
        motes.material.uniforms.uAspect.value = env.aspect;
        motes.material.uniforms.uEnergy.value = smoothE;

        var isPhone = env.aspect < 0.6;
        var hPlate = halfH(-10.2), wPlate = hPlate * env.aspect;
        var hEdge = halfH(-3.7), wEdge = hEdge * env.aspect;

        if (isPhone) {
          plateGroup.position.set(0.1 * wPlate, 0.22 * hPlate, -10.2);
          plateGroup.scale.setScalar(Math.min(1.0, (wPlate * 1.45) / 5.0));
          topBranch.position.set(0.88 * wEdge, 0.88 * hEdge, 0);
          topBranch.scale.setScalar(0.62);
          rightBranch.position.set(0.92 * wEdge, 0.24 * hEdge, 0);
          rightBranch.scale.setScalar(0.55);
          bottomBranch.position.set(0.92 * wEdge, -0.89 * hEdge, 0);
          bottomBranch.scale.setScalar(0.45);
        } else {
          plateGroup.position.set(0.30 * wPlate, 0.04 * hPlate, -10.2);
          plateGroup.scale.setScalar(Math.min(1.15, hPlate / 7.8));
          topBranch.position.set(0.92 * wEdge, 0.86 * hEdge, 0);
          topBranch.scale.setScalar(Math.min(1.05, Math.max(0.75, env.aspect * 0.62)));
          rightBranch.position.set(0.92 * wEdge, -0.02 * hEdge, 0);
          rightBranch.scale.setScalar(Math.min(1.05, Math.max(0.72, hEdge / 6.3)));
          bottomBranch.position.set(0.92 * wEdge, -0.86 * hEdge, 0);
          bottomBranch.scale.setScalar(Math.min(1.05, Math.max(0.75, env.aspect * 0.62)));
        }
        plateGroup.rotation.z = t * 0.022;
      }
    };
  };

  /* =========================================================================
     2. MANUSCRIPT (light) — 1810 writing desk, loose sheets, quill, ink
     ========================================================================= */
  window.ORGANON_BACKDROPS.manuscript = function (ctx) {
    var THREE = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new THREE.Group();
    var inkCol = new THREE.Color(th.ink);
    var lifeCol = new THREE.Color(th.life);
    var paperBase = new THREE.Color('#fffaec');
    var paperEdge = mixHex(THREE, th.bg, th.ink, 0.14);

    var uTime = { value: 0 };
    var uDraw = { value: 1 };
    var uEnergy = { value: 0 };

    function makeSheet(w, h, z, isBg, seed) {
      var holder = new THREE.Group();
      holder.position.z = z;

      var shadowMat = new THREE.ShaderMaterial({
        uniforms: { uInk: { value: inkCol }, uAlpha: { value: isBg ? 0.08 : 0.16 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv; uniform vec3 uInk; uniform float uAlpha;',
          'void main(){',
          '  vec2 d = abs(vUv - 0.5) * 2.0;',
          '  float sx = smoothstep(1.0, 0.70, d.x);',
          '  float sy = smoothstep(1.0, 0.70, d.y);',
          '  gl_FragColor = vec4(uInk, sx * sy * uAlpha);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, blending: THREE.NormalBlending
      });
      var shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.13, h * 1.11), shadowMat);
      shadowMesh.position.set(0.17, -0.19, -0.14);
      shadowMesh.renderOrder = 1;
      holder.add(shadowMesh);

      var paperGeo = new THREE.PlaneGeometry(w, h, 8, 10);
      var pArr = paperGeo.attributes.position.array;
      for (var i = 0; i < pArr.length; i += 3) {
        var nx = pArr[i] / (w * 0.5), ny = pArr[i + 1] / (h * 0.5);
        pArr[i + 2] = Math.sin(nx * 1.7 + seed) * 0.08 + Math.cos(ny * 2.1 + seed) * 0.06;
      }
      paperGeo.computeVertexNormals();

      var paperMat = new THREE.ShaderMaterial({
        uniforms: {
          uPaper: { value: paperBase },
          uEdge: { value: paperEdge },
          uInk: { value: inkCol },
          uLife: { value: lifeCol },
          uSeed: { value: seed },
          uAlpha: { value: isBg ? 0.55 : 0.80 }
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform vec3 uPaper, uEdge, uInk, uLife;',
          'uniform float uSeed, uAlpha;',
          'void main(){',
          '  vec2 d = abs(vUv - 0.5) * 2.0;',
          '  float edgeFade = smoothstep(1.0, 0.992, d.x) * smoothstep(1.0, 0.992, d.y);',
          '  float rimTone = max(smoothstep(0.65, 1.0, d.x), smoothstep(0.65, 1.0, d.y));',
          '  float laid = 0.5 + 0.5 * sin(vUv.y * 140.0);',
          '  float chain = smoothstep(0.96, 1.0, cos(vUv.x * 26.0 + uSeed));',
          '  vec3 col = mix(uPaper, uEdge, rimTone * 0.22 + laid * 0.03 + chain * 0.08);',
          '  /* Organic ink blots */',
          '  vec2 bPos = vUv - vec2(0.75, 0.20 + 0.18 * fract(uSeed));',
          '  float ang = atan(bPos.y, bPos.x);',
          '  float bRad = 0.032 + 0.0025 * sin(ang * 5.0 + uSeed) + 0.002 * cos(ang * 3.0);',
          '  float blot = smoothstep(bRad, bRad * 0.62, length(bPos));',
          '  vec2 bSat = vUv - vec2(0.81, 0.24 + 0.18 * fract(uSeed));',
          '  blot += smoothstep(0.013, 0.007, length(bSat)) * 0.85;',
          '  vec2 bPos2 = vUv - vec2(0.22, 0.78 - 0.12 * fract(uSeed * 2.3));',
          '  float blot2 = smoothstep(0.018, 0.009, length(bPos2));',
          '  vec3 blotCol = mix(uInk, uLife, step(3.5, uSeed) * 0.35);',
          '  col = mix(col, blotCol, clamp(blot + blot2, 0.0, 1.0) * 0.52);',
          '  float a = edgeFade * (uAlpha + clamp(blot + blot2, 0.0, 1.0) * 0.19);',
          '  gl_FragColor = vec4(col, a);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
      });
      var paperMesh = new THREE.Mesh(paperGeo, paperMat);
      paperMesh.renderOrder = 2;
      holder.add(paperMesh);

      /* Flowing smooth cursive handwriting loops */
      var linesCount = isBg ? 6 : (coarse ? 7 : 10);
      var strokeGeos = [];
      for (var l = 0; l < linesCount; l++) {
        var lineY = (0.36 - (l / (linesCount - 1)) * 0.72) * h;
        var lineLen = w * (0.58 + 0.18 * rand());
        var startX = -w * 0.36;
        var pts = [], ws = [];
        var segs = coarse ? 52 : 84;
        var phase = rand() * 20;
        for (var s = 0; s <= segs; s++) {
          var u = s / segs;
          var wordBreak = Math.sin(u * 18.0 + phase);
          var tall = Math.pow(Math.max(0, Math.sin(u * 29.0 + phase * 1.4)), 4.0) * 0.065;
          var loopAmp = (0.042 + tall) * (wordBreak > -0.62 ? 1.0 : 0.12);
          /* Smooth forward slant + circular cursive loop feel */
          var lx = startX + u * lineLen + Math.cos(u * 44 + phase) * 0.036;
          var ly = lineY + Math.sin(u * 44 + phase) * loopAmp + Math.sin(u * 21 + phase) * 0.018;
          var lz = Math.sin((lx / (w * 0.5)) * 1.7 + seed) * 0.08 + Math.cos((ly / (h * 0.5)) * 2.1 + seed) * 0.06 + 0.015;
          pts.push({ x: lx, y: ly, z: lz });
          ws.push(0.019 * (0.38 + 0.62 * Math.abs(Math.cos(u * 44 + phase))));
        }
        strokeGeos.push(makeRibbon(THREE, pts, ws, l * 0.05, 0.3 + l * 0.06, 0.0));
      }

      var lineMat = new THREE.ShaderMaterial({
        uniforms: {
          uInk: { value: (seed > 4.0) ? mixHex(THREE, th.ink, th.life, 0.32) : inkCol },
          uDraw: uDraw,
          uAlpha: { value: isBg ? 0.28 : 0.50 }
        },
        vertexShader: 'attribute float aProg; varying vec2 vUv; varying float vProg; void main(){ vUv = uv; vProg = aProg; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv; varying float vProg;',
          'uniform vec3 uInk; uniform float uDraw, uAlpha;',
          'void main(){',
          '  float rev = smoothstep(vProg, vProg + 0.08, uDraw + 0.08);',
          '  float edge = smoothstep(0.0, 0.42, 1.0 - abs(vUv.x * 2.0 - 1.0));',
          '  gl_FragColor = vec4(uInk, edge * rev * uAlpha);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
      });
      var linesMesh = new THREE.Mesh(mergeGeos(THREE, strokeGeos), lineMat);
      linesMesh.renderOrder = 3;
      holder.add(linesMesh);

      return holder;
    }

    var sheetSpecs = coarse ? [
      { w: 4.8, h: 6.2, z: -10.8, bg: true,  ax: 0.25, ay: 0.05, rx: 0.08, ry: -0.14, rz: 0.12, seed: 1.1 },
      { w: 3.6, h: 4.7, z: -6.4,  bg: false, ax: 0.72, ay: 0.42, rx: 0.12, ry: -0.22, rz: -0.18, seed: 2.7 },
      { w: 3.5, h: 4.5, z: -4.8,  bg: false, ax: 0.74, ay: -0.48, rx: -0.10, ry: -0.18, rz: 0.22, seed: 4.3 }
    ] : [
      { w: 5.2, h: 6.6, z: -11.4, bg: true,  ax: 0.26, ay: 0.02, rx: 0.08, ry: -0.12, rz: 0.10, seed: 1.1 },
      { w: 3.6, h: 4.8, z: -8.2,  bg: false, ax: 0.48, ay: 0.62, rx: 0.14, ry: -0.18, rz: -0.24, seed: 2.3 },
      { w: 3.8, h: 4.9, z: -6.2,  bg: false, ax: 0.80, ay: 0.18, rx: 0.09, ry: -0.26, rz: 0.14, seed: 3.7 },
      { w: 3.5, h: 4.5, z: -5.0,  bg: false, ax: 0.72, ay: -0.56, rx: -0.12, ry: -0.20, rz: -0.16, seed: 5.1 },
      { w: 3.3, h: 4.2, z: -7.0,  bg: false, ax: 0.12, ay: -0.68, rx: -0.15, ry: 0.10, rz: 0.28, seed: 6.4 }
    ];

    var sheets = [];
    for (var s = 0; s < sheetSpecs.length; s++) {
      var sp = sheetSpecs[s];
      var sh = makeSheet(sp.w, sp.h, sp.z, sp.bg, sp.seed);
      group.add(sh);
      sheets.push({ mesh: sh, spec: sp });
    }

    /* --- Smooth Copperplate Calligraphic Flourishes --- */
    var flourishGeos = [];
    function addSpiralFlourish(cx, cy, r0, turns, dir, pStart, pEnd) {
      var pts = [], ws = [], segs = coarse ? 38 : 60;
      for (var i = 0; i <= segs; i++) {
        var u = i / segs;
        var a = u * turns * Math.PI * 2 * dir;
        var r = r0 * (1 - u * 0.78);
        var px = cx + Math.cos(a) * r * 1.45;
        var py = cy + Math.sin(a) * r * 0.82;
        var dy = Math.cos(a) * dir;
        pts.push({ x: px, y: py, z: u * 0.08 });
        ws.push((0.022 + 0.066 * Math.pow(Math.max(0, -dy), 1.4)) * Math.sin(u * Math.PI * 0.90 + 0.10));
      }
      flourishGeos.push(makeRibbon(THREE, pts, ws, pStart, pEnd, 0.1));
    }
    addSpiralFlourish(-1.1, 1.1, 1.35, 1.35, 1, 0.05, 0.55);
    addSpiralFlourish(-0.6, -0.9, 1.25, 1.45, -1, 0.20, 0.75);
    /* Sweeping horizontal S-flourish connecting toward quill nib */
    var sCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.4, 0.15, 0),
      new THREE.Vector3(-2.1, -0.35, 0.05),
      new THREE.Vector3(-0.9, 0.45, 0.1),
      new THREE.Vector3(0.0, 0.0, 0.08)
    ]);
    var sPts = [], sWs = [], sSegs = coarse ? 34 : 52;
    for (var si2 = 0; si2 <= sSegs; si2++) {
      var su = si2 / sSegs, sp2 = sCurve.getPoint(su), st2 = sCurve.getTangent(su);
      sPts.push({ x: sp2.x, y: sp2.y, z: sp2.z });
      sWs.push((0.022 + 0.062 * Math.abs(st2.y)) * Math.sin(su * Math.PI * 0.9 + 0.1));
    }
    flourishGeos.push(makeRibbon(THREE, sPts, sWs, 0.15, 0.80, 0.1));

    var flourishMat = new THREE.ShaderMaterial({
      uniforms: { uInk: { value: inkCol }, uLife: { value: lifeCol }, uDraw: uDraw, uEnergy: uEnergy },
      vertexShader: 'attribute float aProg; varying vec2 vUv; varying float vProg; void main(){ vUv = uv; vProg = aProg; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; varying float vProg;',
        'uniform vec3 uInk, uLife; uniform float uDraw, uEnergy;',
        'void main(){',
        '  float rev = smoothstep(vProg, vProg + 0.05, uDraw + 0.05);',
        '  float edge = smoothstep(0.0, 0.35, 1.0 - abs(vUv.x * 2.0 - 1.0));',
        '  vec3 col = mix(uInk, uLife, smoothstep(0.5, 1.0, vUv.y) * 0.32);',
        '  gl_FragColor = vec4(col, edge * rev * (0.45 + 0.05 * uEnergy));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });
    var flourishGroup = new THREE.Mesh(mergeGeos(THREE, flourishGeos), flourishMat);
    flourishGroup.renderOrder = 10;
    group.add(flourishGroup);

    /* --- 1810 Goose Quill Pen --- */
    var quillGroup = new THREE.Group();
    var quillCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.18, 0.75, -0.05),
      new THREE.Vector3(0.52, 1.65, -0.14),
      new THREE.Vector3(0.95, 2.55, -0.22)
    ]);
    var shaftGeo = new THREE.TubeGeometry(quillCurve, 20, 0.044, 7, false);
    var sPos = shaftGeo.attributes.position.array;
    for (var si = 0; si < sPos.length; si += 3) {
      var tApprox = Math.max(0, Math.min(1, sPos[si + 1] / 2.55));
      var ctr = quillCurve.getPoint(tApprox);
      var scale = tApprox < 0.12 ? (0.20 + tApprox * 6.5) : (1.0 - tApprox * 0.65);
      sPos[si] = ctr.x + (sPos[si] - ctr.x) * scale;
      sPos[si + 2] = ctr.z + (sPos[si + 2] - ctr.z) * scale;
    }
    shaftGeo.computeVertexNormals();
    var shaftMat = new THREE.MeshBasicMaterial({
      color: mixHex(THREE, th.glow, th.ink, 0.55),
      transparent: true, opacity: 0.48, depthWrite: false
    });
    var shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
    shaftMesh.renderOrder = 11;
    quillGroup.add(shaftMesh);

    var vaneSegs = 26;
    var vPos = new Float32Array((vaneSegs + 1) * 2 * 3);
    var vUv = new Float32Array((vaneSegs + 1) * 2 * 2);
    var vIdx = new Uint16Array(vaneSegs * 6);
    for (var vi = 0; vi <= vaneSegs; vi++) {
      var vu = vi / vaneSegs;
      var qU = 0.24 + vu * 0.76;
      var qp = quillCurve.getPoint(qU);
      var qt = quillCurve.getTangent(qU);
      var nx = -qt.y, ny = qt.x;
      var nLen = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= nLen; ny /= nLen;
      var envW = Math.sin(Math.pow(vu, 0.62) * Math.PI);
      var notch = (vi === 16) ? 0.65 : 1.0;
      var wL = 0.24 * envW * notch, wR = 0.48 * envW;
      vPos[vi * 6 + 0] = qp.x - nx * wL; vPos[vi * 6 + 1] = qp.y - ny * wL; vPos[vi * 6 + 2] = qp.z;
      vPos[vi * 6 + 3] = qp.x + nx * wR; vPos[vi * 6 + 4] = qp.y + ny * wR; vPos[vi * 6 + 5] = qp.z;
      vUv[vi * 4 + 0] = 0; vUv[vi * 4 + 1] = vu;
      vUv[vi * 4 + 2] = 1; vUv[vi * 4 + 3] = vu;
      if (vi < vaneSegs) {
        var vb = vi * 2, vo = vi * 6;
        vIdx[vo + 0] = vb; vIdx[vo + 1] = vb + 1; vIdx[vo + 2] = vb + 2;
        vIdx[vo + 3] = vb + 1; vIdx[vo + 4] = vb + 3; vIdx[vo + 5] = vb + 2;
      }
    }
    var vaneGeo = new THREE.BufferGeometry();
    vaneGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
    vaneGeo.setAttribute('uv', new THREE.BufferAttribute(vUv, 2));
    vaneGeo.setIndex(new THREE.BufferAttribute(vIdx, 1));
    var vaneMat = new THREE.ShaderMaterial({
      uniforms: { uCream: { value: new THREE.Color(th.glow) }, uInk: { value: inkCol }, uEnergy: uEnergy },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform vec3 uCream, uInk; uniform float uEnergy;',
        'void main(){',
        '  float barb = 0.5 + 0.5 * sin((vUv.y * 58.0 - abs(vUv.x - 0.32) * 14.0));',
        '  float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.85, vUv.x);',
        '  vec3 col = mix(uCream, uInk, 0.24 + barb * 0.18);',
        '  gl_FragColor = vec4(col, edge * (0.45 + 0.04 * uEnergy));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });
    var vaneMesh = new THREE.Mesh(vaneGeo, vaneMat);
    vaneMesh.renderOrder = 11;
    quillGroup.add(vaneMesh);
    group.add(quillGroup);

    var motes = makeMotes(THREE, coarse ? 40 : 80, rand, ctx.disc, th.ink, 9.0, 0.16, false, -7.0, -2.5);
    motes.renderOrder = 12;
    group.add(motes);

    var smoothE = 0;

    return {
      group: group,
      update: function (t, dt, env) {
        smoothE += (env.energy - smoothE) * Math.min(1, dt * 2.5);
        uTime.value = t;
        uEnergy.value = smoothE;
        uDraw.value = Math.min(1, t / 4.0);
        motes.material.uniforms.uTime.value = t;
        motes.material.uniforms.uAspect.value = env.aspect;
        motes.material.uniforms.uEnergy.value = smoothE;

        var isPhone = env.aspect < 0.6;
        for (var i = 0; i < sheets.length; i++) {
          var item = sheets[i], sp = item.spec;
          var hh = halfH(sp.z), hw = hh * env.aspect;
          var ax = isPhone ? (sp.bg ? 0.05 : (sp.ax > 0.5 ? 0.55 : -0.45)) : sp.ax;
          var ay = isPhone ? (sp.bg ? 0.22 : (sp.ay > 0 ? 0.58 : -0.15)) : sp.ay;
          var sc = isPhone ? (sp.bg ? 0.65 : 0.52) : 1.0;
          item.mesh.position.x = ax * hw + Math.sin(t * 0.22 + sp.seed) * 0.18;
          item.mesh.position.y = ay * hh + Math.cos(t * 0.18 + sp.seed) * 0.15;
          item.mesh.rotation.x = sp.rx + Math.sin(t * 0.24 + sp.seed) * 0.05;
          item.mesh.rotation.y = sp.ry + Math.cos(t * 0.20 + sp.seed) * 0.07;
          item.mesh.rotation.z = sp.rz + Math.sin(t * 0.14 + sp.seed) * 0.04;
          item.mesh.scale.setScalar(sc);
        }

        var hFl = halfH(-3.2), wFl = hFl * env.aspect;
        flourishGroup.position.set(isPhone ? 0.68 * wFl : 0.72 * wFl, isPhone ? 0.36 * hFl : 0.06 * hFl, -3.2);
        flourishGroup.scale.setScalar(isPhone ? 0.56 : Math.min(1.05, Math.max(0.75, hFl / 6.2)));

        var hQ = halfH(-2.8), wQ = hQ * env.aspect;
        var qx = (isPhone ? 0.56 : 0.70) * wQ + Math.sin(t * 0.85) * 0.16;
        var qy = (isPhone ? 0.38 : 0.06) * hQ + Math.sin(t * 1.7) * 0.07 - smoothE * 0.08;
        quillGroup.position.set(qx, qy, -2.8);
        quillGroup.rotation.set(0.18, -0.28, -0.34 + Math.sin(t * 0.85) * 0.05);
        quillGroup.scale.setScalar(isPhone ? 0.62 : 0.94);
      }
    };
  };

  /* =========================================================================
     3. BELLADONNA (DARK, additive allowed) — Nightshade bells, berries, motes
     ========================================================================= */
  window.ORGANON_BACKDROPS.belladonna = function (ctx) {
    var THREE = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new THREE.Group();
    var glowCol = new THREE.Color(th.glow);
    var lifeCol = new THREE.Color(th.life);
    var inkCol = new THREE.Color(th.ink);

    var uTime = { value: 0 };
    var uEnergy = { value: 0 };

    /* --- 5-Lobed Bell Flower Geometry via LatheGeometry --- */
    var lathePts = [];
    var lSteps = 16;
    for (var li = 0; li <= lSteps; li++) {
      var u = li / lSteps;
      var r = 0.08 + 0.36 * Math.pow(u, 0.58) + 0.17 * Math.pow(Math.max(0, u - 0.65) / 0.35, 1.8);
      var y = -u * 1.05;
      lathePts.push(new THREE.Vector2(r, y));
    }
    var bellGeo = new THREE.LatheGeometry(lathePts, coarse ? 25 : 35);
    var bPos = bellGeo.attributes.position.array;
    var bUvs = bellGeo.attributes.uv.array;
    for (var bi = 0; bi < bPos.length; bi += 3) {
      var bx = bPos[bi], by = bPos[bi + 1], bz = bPos[bi + 2];
      var ang = Math.atan2(bz, bx);
      var vNorm = Math.min(1, Math.max(0, -by / 1.05));
      var lobe5 = Math.cos(ang * 5.0);
      var mouthFactor = Math.pow(vNorm, 2.2);
      var radialBoost = 1.0 + 0.21 * lobe5 * mouthFactor;
      bPos[bi] = bx * radialBoost;
      bPos[bi + 2] = bz * radialBoost;
      bPos[bi + 1] = by - 0.15 * Math.max(0, lobe5) * mouthFactor;
      bUvs[(bi / 3) * 2 + 1] = vNorm;
    }
    bellGeo.computeVertexNormals();

    var bellMat = new THREE.ShaderMaterial({
      uniforms: {
        uDeep: { value: mixHex(THREE, th.bg, th.glow, 0.55) },
        uRim: { value: lifeCol },
        uMoon: { value: inkCol },
        uEnergy: uEnergy
      },
      vertexShader: [
        'varying vec3 vNormalV, vViewDir; varying vec2 vUv; varying float vAng;',
        'void main(){',
        '  vUv = uv; vAng = atan(position.z, position.x);',
        '  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
        '  vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);',
        '  vViewDir = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uDeep, uRim, uMoon; uniform float uEnergy;',
        'varying vec3 vNormalV, vViewDir; varying vec2 vUv; varying float vAng;',
        'void main(){',
        '  float ndv = abs(dot(normalize(vNormalV), normalize(vViewDir)));',
        '  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.0);',
        '  float vein = 0.5 + 0.5 * cos(vAng * 5.0);',
        '  float rimGlow = smoothstep(0.60, 1.0, vUv.y) * 0.45 + fresnel * 0.85;',
        '  vec3 col = mix(uDeep, uRim, clamp(rimGlow * 0.72 + vein * 0.14, 0.0, 1.0));',
        '  col = mix(col, uMoon, fresnel * 0.38 * (1.0 + uEnergy * 0.3));',
        '  float alpha = clamp(0.28 + fresnel * 0.24 + smoothstep(0.7, 1.0, vUv.y) * 0.10, 0.0, 0.52);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });

    /* --- Dark Glossy Berries --- */
    var berryGeo = new THREE.SphereGeometry(0.25, coarse ? 14 : 18, coarse ? 10 : 14);
    var berryMat = new THREE.ShaderMaterial({
      uniforms: {
        uBody: { value: mixHex(THREE, '#06010d', th.bg, 0.42) },
        uRim: { value: glowCol },
        uSpec: { value: inkCol },
        uEnergy: uEnergy
      },
      vertexShader: [
        'varying vec3 vNormalV, vViewDir;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
        '  vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);',
        '  vViewDir = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uBody, uRim, uSpec; uniform float uEnergy;',
        'varying vec3 vNormalV, vViewDir;',
        'void main(){',
        '  vec3 N = normalize(vNormalV), V = normalize(vViewDir);',
        '  vec3 L = normalize(vec3(-0.35, 0.75, 0.55));',
        '  vec3 H = normalize(L + V);',
        '  float fres = pow(1.0 - max(0.0, dot(N, V)), 2.8);',
        '  float spec = pow(max(0.0, dot(N, H)), 44.0);',
        '  vec3 col = mix(uBody, uRim, fres * 0.55) + uSpec * spec * (0.9 + 0.25 * uEnergy);',
        '  float alpha = clamp(0.48 + spec * 0.14, 0.0, 0.56);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });

    /* --- Cupped 5-Pointed Star-Shaped Calyx --- */
    var cVerts = [0, 0.08, 0], cUvs = [0.5, 0.5], cIdx = [];
    for (var ci = 0; ci < 10; ci++) {
      var ca = (ci / 10) * Math.PI * 2;
      var cr = (ci % 2 === 0) ? 0.52 : 0.20;
      var cy = (ci % 2 === 0) ? -0.14 : 0.01;
      cVerts.push(Math.cos(ca) * cr, cy, Math.sin(ca) * cr);
      cUvs.push(0.5 + 0.5 * Math.cos(ca) * (cr / 0.52), 0.5 + 0.5 * Math.sin(ca) * (cr / 0.52));
      cIdx.push(0, ci + 1, ((ci + 1) % 10) + 1);
    }
    var calyxGeo = new THREE.BufferGeometry();
    calyxGeo.setAttribute('position', new THREE.Float32BufferAttribute(cVerts, 3));
    calyxGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUvs, 2));
    calyxGeo.setIndex(cIdx);
    calyxGeo.computeVertexNormals();

    var calyxMat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: mixHex(THREE, th.glow, th.life, 0.32) }, uTip: { value: lifeCol } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform vec3 uCol, uTip;',
        'void main(){',
        '  float r = length(vUv - 0.5) * 2.0;',
        '  gl_FragColor = vec4(mix(uCol, uTip, r * 0.45), 0.48);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });

    /* --- Broad Ovate Belladonna Leaves --- */
    var leafSegs = 10;
    var lPos = new Float32Array((leafSegs + 1) * 3 * 3);
    var lUv = new Float32Array((leafSegs + 1) * 3 * 2);
    var lIdx = [];
    for (var lvi = 0; lvi <= leafSegs; lvi++) {
      var lu = lvi / leafSegs;
      var lWid = 0.56 * Math.sin(Math.pow(lu, 0.68) * Math.PI);
      var ly = lu * 1.50;
      var arch = Math.sin(lu * Math.PI) * 0.14;
      lPos[lvi * 9 + 0] = -lWid; lPos[lvi * 9 + 1] = ly; lPos[lvi * 9 + 2] = arch;
      lPos[lvi * 9 + 3] = 0;     lPos[lvi * 9 + 4] = ly; lPos[lvi * 9 + 5] = arch - 0.05;
      lPos[lvi * 9 + 6] = lWid;  lPos[lvi * 9 + 7] = ly; lPos[lvi * 9 + 8] = arch;
      lUv[lvi * 6 + 0] = 0;   lUv[lvi * 6 + 1] = lu;
      lUv[lvi * 6 + 2] = 0.5; lUv[lvi * 6 + 3] = lu;
      lUv[lvi * 6 + 4] = 1;   lUv[lvi * 6 + 5] = lu;
      if (lvi < leafSegs) {
        var lb = lvi * 3;
        lIdx.push(lb, lb + 1, lb + 3, lb + 1, lb + 4, lb + 3);
        lIdx.push(lb + 1, lb + 2, lb + 4, lb + 2, lb + 5, lb + 4);
      }
    }
    var leafGeo = new THREE.BufferGeometry();
    leafGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
    leafGeo.setAttribute('uv', new THREE.BufferAttribute(lUv, 2));
    leafGeo.setIndex(lIdx);
    leafGeo.computeVertexNormals();

    var leafMat = new THREE.ShaderMaterial({
      uniforms: { uLeaf: { value: mixHex(THREE, th.bg, th.glow, 0.72) }, uVein: { value: lifeCol } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform vec3 uLeaf, uVein;',
        'void main(){',
        '  float mid = smoothstep(0.08, 0.0, abs(vUv.x - 0.5));',
        '  float edge = smoothstep(0.0, 0.12, abs(vUv.x - 0.5));',
        '  float rim = smoothstep(0.35, 0.5, abs(vUv.x - 0.5));',
        '  vec3 col = mix(uLeaf, uVein, mid * 0.35 + rim * 0.28);',
        '  gl_FragColor = vec4(col, (0.36 + rim * 0.08) * (0.4 + 0.6 * edge));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });

    var stemMat = new THREE.ShaderMaterial({
      uniforms: { uStem: { value: mixHex(THREE, th.glow, th.life, 0.32) } },
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uStem; void main(){ gl_FragColor = vec4(uStem, 0.45); }',
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });

    var branchDefs = [
      {
        anchor: 'top', z: -3.2,
        pts: [new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-1.4, -0.5, 0.1), new THREE.Vector3(-3.4, -0.8, 0.0), new THREE.Vector3(-5.6, -1.3, -0.2)],
        flowers: [0.22, 0.52, 0.80],
        berries: [0.36, 0.68],
        leaves: [{ u: 0.18, rz: -2.2 }, { u: 0.42, rz: 2.3 }, { u: 0.64, rz: -2.4 }, { u: 0.88, rz: 2.1 }]
      },
      {
        anchor: 'rightTop', z: -2.8,
        pts: [new THREE.Vector3(0.6, 1.6, 0), new THREE.Vector3(-0.7, 0.5, 0.15), new THREE.Vector3(-1.5, -0.8, 0.1), new THREE.Vector3(-1.9, -2.2, -0.1)],
        flowers: [0.25, 0.60, 0.90],
        berries: [0.42, 0.76],
        leaves: [{ u: 0.16, rz: 2.6 }, { u: 0.48, rz: -1.6 }, { u: 0.72, rz: 2.2 }, { u: 0.92, rz: -1.8 }]
      },
      {
        anchor: 'rightBot', z: -3.5,
        pts: [new THREE.Vector3(0.6, -0.8, 0), new THREE.Vector3(-1.0, 0.2, 0.1), new THREE.Vector3(-2.6, 0.5, 0.05), new THREE.Vector3(-4.2, 0.1, -0.15)],
        flowers: [0.28, 0.64],
        berries: [0.46, 0.84],
        leaves: [{ u: 0.20, rz: 1.9 }, { u: 0.52, rz: -2.1 }, { u: 0.78, rz: 2.4 }]
      }
    ];
    if (coarse) branchDefs[0].flowers.pop();

    var stemMeshes = [], flowerItems = [], berryItems = [], leafItems = [];
    for (var bd = 0; bd < branchDefs.length; bd++) {
      var def = branchDefs[bd];
      var crv = new THREE.CatmullRomCurve3(def.pts);
      var sGeo = new THREE.TubeGeometry(crv, coarse ? 20 : 28, 0.05, 6, false);
      var stemMesh = new THREE.Mesh(sGeo, stemMat);
      stemMesh.renderOrder = 4;
      group.add(stemMesh);
      stemMeshes.push({ mesh: stemMesh, def: def });

      for (var fi = 0; fi < def.flowers.length; fi++) {
        var fu = def.flowers[fi], fp = crv.getPoint(fu);
        flowerItems.push({ branchIdx: bd, lx: fp.x, ly: fp.y - 0.14, lz: fp.z + 0.05, scale: 0.84 + 0.28 * rand(), phase: rand() * 6.28 });
      }
      for (var bri = 0; bri < def.berries.length; bri++) {
        var bu = def.berries[bri], bp = crv.getPoint(bu);
        berryItems.push({ branchIdx: bd, lx: bp.x, ly: bp.y - 0.22, lz: bp.z + 0.10, scale: 0.90 + 0.30 * rand(), phase: rand() * 6.28 });
      }
      for (var lfi = 0; lfi < def.leaves.length; lfi++) {
        var lf = def.leaves[lfi], lp = crv.getPoint(lf.u);
        leafItems.push({ branchIdx: bd, lx: lp.x, ly: lp.y, lz: lp.z - 0.05, rz: lf.rz, scale: 0.85 + 0.30 * rand(), phase: rand() * 6.28 });
      }
    }

    var flowerInst = new THREE.InstancedMesh(bellGeo, bellMat, flowerItems.length);
    var berryInst = new THREE.InstancedMesh(berryGeo, berryMat, berryItems.length);
    var calyxInst = new THREE.InstancedMesh(calyxGeo, calyxMat, berryItems.length + flowerItems.length);
    var leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafItems.length);
    flowerInst.renderOrder = 6;
    berryInst.renderOrder = 7;
    calyxInst.renderOrder = 8;
    leafInst.renderOrder = 3;
    flowerInst.frustumCulled = berryInst.frustumCulled = calyxInst.frustumCulled = leafInst.frustumCulled = false;
    group.add(leafInst);
    group.add(flowerInst);
    group.add(berryInst);
    group.add(calyxInst);

    /* Slow luminous pollen motes (additive allowed on dark theme) */
    var pollen = makeMotes(THREE, coarse ? 75 : 155, rand, ctx.disc, th.life, 20.0, 0.36, true, -7.5, -2.0);
    pollen.renderOrder = 9;
    group.add(pollen);

    var dummy = new THREE.Object3D();
    var smoothE = 0;

    return {
      group: group,
      update: function (t, dt, env) {
        smoothE += (env.energy - smoothE) * Math.min(1, dt * 2.5);
        uTime.value = t;
        uEnergy.value = smoothE;
        pollen.material.uniforms.uTime.value = t;
        pollen.material.uniforms.uAspect.value = env.aspect;
        pollen.material.uniforms.uEnergy.value = smoothE;

        var isPhone = env.aspect < 0.6;
        var i, sm, bx, by, bs;

        for (i = 0; i < stemMeshes.length; i++) {
          sm = stemMeshes[i];
          var hh = halfH(sm.def.z), hw = hh * env.aspect;
          if (sm.def.anchor === 'top') {
            bx = 0.86 * hw;
            by = 0.88 * hh;
            bs = isPhone ? 0.62 : Math.min(1.05, Math.max(0.75, env.aspect * 0.62));
          } else if (sm.def.anchor === 'rightTop') {
            bx = 0.90 * hw;
            by = isPhone ? 0.34 * hh : 0.30 * hh;
            bs = isPhone ? 0.56 : 0.95;
          } else {
            bx = 0.90 * hw;
            by = isPhone ? -0.92 * hh : -0.84 * hh;
            bs = isPhone ? 0.48 : Math.min(1.05, Math.max(0.75, env.aspect * 0.62));
          }
          sm.mesh.position.set(bx, by, sm.def.z);
          sm.mesh.scale.setScalar(bs);
        }

        var cIdxOut = 0;
        for (i = 0; i < flowerItems.length; i++) {
          var fl = flowerItems[i], parent = stemMeshes[fl.branchIdx].mesh;
          var pSc = parent.scale.x;
          var sway = Math.sin(t * 0.65 + fl.phase) * (0.07 + smoothE * 0.03);
          dummy.position.set(parent.position.x + fl.lx * pSc, parent.position.y + fl.ly * pSc, parent.position.z + fl.lz * pSc);
          dummy.rotation.set(0.08 * Math.cos(t * 0.5 + fl.phase), 0, sway);
          dummy.scale.setScalar(fl.scale * pSc);
          dummy.updateMatrix();
          flowerInst.setMatrixAt(i, dummy.matrix);

          dummy.position.y += 0.04 * fl.scale * pSc;
          dummy.rotation.set(0.28, fl.phase, sway);
          dummy.scale.setScalar(fl.scale * pSc * 0.88);
          dummy.updateMatrix();
          calyxInst.setMatrixAt(cIdxOut++, dummy.matrix);
        }

        for (i = 0; i < berryItems.length; i++) {
          var br = berryItems[i], bPar = stemMeshes[br.branchIdx].mesh;
          var bpSc = bPar.scale.x;
          var bSway = Math.sin(t * 0.55 + br.phase) * 0.04;
          dummy.position.set(bPar.position.x + br.lx * bpSc + bSway, bPar.position.y + br.ly * bpSc, bPar.position.z + br.lz * bpSc);
          dummy.rotation.set(0, 0, bSway);
          dummy.scale.setScalar(br.scale * bpSc);
          dummy.updateMatrix();
          berryInst.setMatrixAt(i, dummy.matrix);

          /* Tilt calyx slightly forward so 5 star points clearly crown the berry */
          dummy.position.y += 0.22 * br.scale * bpSc;
          dummy.rotation.set(0.45, br.phase, bSway);
          dummy.scale.setScalar(br.scale * bpSc * 1.15);
          dummy.updateMatrix();
          calyxInst.setMatrixAt(cIdxOut++, dummy.matrix);
        }

        for (i = 0; i < leafItems.length; i++) {
          var lf = leafItems[i], lPar = stemMeshes[lf.branchIdx].mesh;
          var lpSc = lPar.scale.x;
          dummy.position.set(lPar.position.x + lf.lx * lpSc, lPar.position.y + lf.ly * lpSc, lPar.position.z + lf.lz * lpSc);
          dummy.rotation.set(0.22, 0.15 * Math.sin(lf.phase), lf.rz + Math.sin(t * 0.45 + lf.phase) * 0.04);
          dummy.scale.setScalar(lf.scale * lpSc);
          dummy.updateMatrix();
          leafInst.setMatrixAt(i, dummy.matrix);
        }

        flowerInst.instanceMatrix.needsUpdate = true;
        berryInst.instanceMatrix.needsUpdate = true;
        calyxInst.instanceMatrix.needsUpdate = true;
        leafInst.instanceMatrix.needsUpdate = true;
      }
    };
  };

  /* =========================================================================
     4. DAWN (light) — Sunrise over layered hills, mist, clouds, small birds
     ========================================================================= */
  window.ORGANON_BACKDROPS.dawn = function (ctx) {
    var THREE = ctx.THREE, th = ctx.theme, rand = ctx.rand, coarse = ctx.coarse;
    var group = new THREE.Group();
    var glowCol = new THREE.Color(th.glow);
    var bgCol = new THREE.Color(th.bg);
    var inkCol = new THREE.Color(th.ink);

    var uTime = { value: 0 };
    var uEnergy = { value: 0 };

    /* --- 1. Large Soft Sun Disc low behind the figure --- */
    var sunMat = new THREE.ShaderMaterial({
      uniforms: {
        uCore: { value: new THREE.Color('#fffdf6') },
        uGlow: { value: glowCol },
        uPeach: { value: bgCol },
        uEnergy: uEnergy
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv;',
        'uniform vec3 uCore, uGlow, uPeach; uniform float uEnergy;',
        'void main(){',
        '  float d = length(vUv - 0.5) * 2.0;',
        '  float disc = smoothstep(0.42, 0.34, d);',
        '  float halo = smoothstep(1.0, 0.12, d);',
        '  vec3 col = mix(uPeach, mix(uGlow, uCore, disc), halo);',
        '  float alpha = (disc * 0.72 + halo * 0.34) * (0.94 + uEnergy * 0.12);',
        '  if (alpha < 0.003) discard;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });
    var sunMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), sunMat);
    sunMesh.position.z = -13.2;
    sunMesh.renderOrder = 1;
    group.add(sunMesh);

    /* --- 2. Six Overlapping Rolling Hill Silhouettes with Valley Mist --- */
    function buildHillStrip(layerIdx, total) {
      var k = layerIdx / (total - 1);
      var cols = coarse ? 48 : 72;
      var pos = new Float32Array((cols + 1) * 2 * 3);
      var uvs = new Float32Array((cols + 1) * 2 * 2);
      var idx = new Uint16Array(cols * 6);
      var seed = layerIdx * 2.37 + 0.5;
      for (var c = 0; c <= cols; c++) {
        var u = c / cols;
        var x = u * 2 - 1;
        var rightSlope = (0.35 + 0.65 * k) * 0.28 * Math.max(0, Math.min(1, (x + 0.3) / 1.15));
        var wave = Math.sin(x * (2.6 + k * 1.4) + seed) * 0.11 + Math.cos(x * 5.2 - seed * 1.7) * 0.045;
        var ridgeY = 0.48 + rightSlope + wave;
        pos[c * 6 + 0] = x * 0.5; pos[c * 6 + 1] = -0.5;          pos[c * 6 + 2] = 0;
        pos[c * 6 + 3] = x * 0.5; pos[c * 6 + 4] = ridgeY - 0.5;  pos[c * 6 + 5] = 0;
        uvs[c * 4 + 0] = u; uvs[c * 4 + 1] = 0;
        uvs[c * 4 + 2] = u; uvs[c * 4 + 3] = 1;
        if (c < cols) {
          var b = c * 2, o = c * 6;
          idx[o + 0] = b; idx[o + 1] = b + 2; idx[o + 2] = b + 1;
          idx[o + 3] = b + 1; idx[o + 4] = b + 2; idx[o + 5] = b + 3;
        }
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      return g;
    }

    var hillCount = coarse ? 5 : 6;
    var hillLayers = [];
    for (var hi = 0; hi < hillCount; hi++) {
      var k = hi / (hillCount - 1);
      var hz = -12.2 + k * 8.4;
      var farCol = mixHex(THREE, th.glow, th.ink, 0.13);
      var midCol = mixHex(THREE, th.bg, '#c2406a', 0.62);
      var nearCol = mixHex(THREE, th.ink, '#a02c60', 0.45);
      var ridgeCol = hi < 2 ? farCol.clone().lerp(midCol, k * 1.4) : midCol.clone().lerp(nearCol, (k - 0.3) / 0.7);

      var hillMat = new THREE.ShaderMaterial({
        uniforms: {
          uCol: { value: ridgeCol },
          uMist: { value: glowCol },
          uTime: uTime,
          uLayer: { value: k },
          uSeed: { value: hi * 2.37 + 0.5 },
          uAlpha: { value: 0.24 + k * 0.28 },
          uPhone: { value: 0 }
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform vec3 uCol, uMist; uniform float uTime, uLayer, uSeed, uAlpha, uPhone;',
          'void main(){',
          '  float x = vUv.x * 2.0 - 1.0;',
          '  float mistBand = smoothstep(0.0, 0.46, vUv.y);',
          '  float mistDrift = 0.5 + 0.5 * sin(x * 5.0 - uTime * (0.08 + uLayer * 0.04) + uSeed);',
          '  float ridgeRim = smoothstep(0.76, 1.0, vUv.y);',
          '  float ridgeAA = smoothstep(1.0, 0.96, vUv.y);',
          '  vec3 col = mix(uMist, uCol, clamp(0.35 + ridgeRim * 0.65 - (1.0 - mistBand) * 0.35, 0.0, 1.0));',
          '  float leftSoft = mix(0.55, 1.0, smoothstep(-0.85, 0.25, x));',
          '  float phoneSoft = mix(1.0, smoothstep(0.0, 0.40, vUv.y), uPhone * uLayer);',
          '  float alpha = ridgeAA * uAlpha * (0.55 + 0.45 * mistBand + 0.12 * mistDrift * (1.0 - ridgeRim)) * leftSoft * phoneSoft;',
          '  gl_FragColor = vec4(col, alpha);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, blending: THREE.NormalBlending
      });

      var hillMesh = new THREE.Mesh(buildHillStrip(hi, hillCount), hillMat);
      hillMesh.position.z = hz;
      hillMesh.renderOrder = 2 + hi * 2;
      group.add(hillMesh);
      hillLayers.push({ mesh: hillMesh, z: hz, k: k, mat: hillMat });
    }

    /* --- 3. Thin Drifting Cloud Bands --- */
    var cloudCount = coarse ? 4 : 6;
    var cloudGeo = new THREE.PlaneGeometry(1, 1);
    var cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uCream: { value: new THREE.Color('#fff7eb') },
        uTint: { value: mixHex(THREE, th.bg, th.ink, 0.32) },
        uEnergy: uEnergy
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform vec3 uCream, uTint; uniform float uEnergy;',
        'void main(){',
        '  vec2 p = vUv - 0.5;',
        '  float lobe = sin(vUv.x * 9.42) * 0.06 + cos(vUv.x * 15.7) * 0.03;',
        '  float d = length(vec2(p.x * 1.05, (p.y - lobe) * 2.35));',
        '  float wisp = smoothstep(0.50, 0.08, d) * smoothstep(0.50, 0.30, abs(p.y));',
        '  vec3 col = mix(uTint, uCream, smoothstep(-0.22, 0.25, p.y));',
        '  gl_FragColor = vec4(col, wisp * (0.24 + uEnergy * 0.04));',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });
    var clouds = [];
    for (var ci = 0; ci < cloudCount; ci++) {
      var cm = new THREE.Mesh(cloudGeo, cloudMat);
      cm.renderOrder = 3 + ci;
      group.add(cm);
      clouds.push({
        mesh: cm,
        z: -10.5 + ci * 0.72,
        yFrac: 0.36 + (ci % 3) * 0.17,
        wScale: 5.2 + rand() * 4.2,
        hScale: 0.52 + rand() * 0.40,
        speed: 0.14 + rand() * 0.12,
        offset: rand() * 20
      });
    }

    /* --- 4. Small Birds Crossing Slowly --- */
    var birdCount = coarse ? 4 : 7;
    var bVerts = new Float32Array([
      0.0,  0.0,  0.04,
      0.0,  0.0, -0.05,
     -0.24, 0.05, 0.0,
     -0.48,-0.02,-0.03,
      0.24, 0.05, 0.0,
      0.48,-0.02,-0.03
    ]);
    var bWing = new Float32Array([0, 0, 0.5, 1.0, 0.5, 1.0]);
    var bIdx = [0, 2, 1, 2, 3, 1, 0, 1, 4, 4, 1, 5];
    var birdGeo = new THREE.BufferGeometry();
    birdGeo.setAttribute('position', new THREE.BufferAttribute(bVerts, 3));
    birdGeo.setAttribute('aWing', new THREE.BufferAttribute(bWing, 1));
    birdGeo.setIndex(bIdx);

    var birdPhaseArr = new Float32Array(birdCount);
    for (var bpi = 0; bpi < birdCount; bpi++) birdPhaseArr[bpi] = rand() * 6.28;
    birdGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(birdPhaseArr, 1));

    var birdMat = new THREE.ShaderMaterial({
      uniforms: { uInk: { value: inkCol }, uTime: uTime },
      vertexShader: [
        'attribute float aWing, aPhase;',
        'uniform float uTime;',
        'void main(){',
        '  vec3 p = position;',
        '  p.y += sin(uTime * 3.2 + aPhase) * 0.15 * aWing;',
        '  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: 'uniform vec3 uInk; void main(){ gl_FragColor = vec4(uInk, 0.48); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending
    });
    var birdInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
    birdInst.renderOrder = 15;
    birdInst.frustumCulled = false;
    group.add(birdInst);

    var birdSpecs = [];
    for (var bsi = 0; bsi < birdCount; bsi++) {
      birdSpecs.push({
        baseU: 0.25 + (bsi / birdCount) * 0.55,
        yFrac: 0.30 + (bsi % 3) * 0.12 + (rand() - 0.5) * 0.06,
        z: -4.8 - (bsi % 3) * 0.75,
        scale: 0.65 + rand() * 0.30,
        speed: 0.022 + rand() * 0.008
      });
    }

    var dummy = new THREE.Object3D();
    var smoothE = 0;

    return {
      group: group,
      update: function (t, dt, env) {
        smoothE += (env.energy - smoothE) * Math.min(1, dt * 2.5);
        uTime.value = t;
        uEnergy.value = smoothE;

        var isPhone = env.aspect < 0.6;
        var hSun = halfH(-13.2), wSun = hSun * env.aspect;
        if (isPhone) {
          sunMesh.position.set(0.06 * wSun, 0.18 * hSun, -13.2);
          sunMesh.scale.setScalar(0.68);
        } else {
          sunMesh.position.set(0.28 * wSun, -0.02 * hSun, -13.2);
          sunMesh.scale.setScalar(1.0);
        }

        var i;
        for (i = 0; i < hillLayers.length; i++) {
          var hl = hillLayers[i];
          var hh = halfH(hl.z), hw = hh * env.aspect;
          var layerH = hh * (1.28 - hl.k * 0.42);
          hl.mesh.scale.set(hw * 2.25, layerH, 1);
          var yCenter = isPhone ? (-hh * 0.28 - hl.k * hh * 0.35) : (-hh + layerH * 0.46 - hl.k * hh * 0.05);
          hl.mesh.position.set(0, yCenter, hl.z);
          hl.mat.uniforms.uPhone.value = isPhone ? 1.0 : 0.0;
        }

        for (i = 0; i < clouds.length; i++) {
          var cl = clouds[i];
          var ch = halfH(cl.z), cw = ch * env.aspect;
          var span = cw * 2.4;
          var cx = ((cl.offset + t * cl.speed) % span) - span * 0.5;
          if (cx < -cw * 0.22) cx += cw * 0.38;
          cl.mesh.position.set(cx, cl.yFrac * ch, cl.z);
          cl.mesh.scale.set(cl.wScale * (isPhone ? 0.55 : 1.0), cl.hScale, 1);
        }

        for (i = 0; i < birdSpecs.length; i++) {
          var bs = birdSpecs[i];
          var bh = halfH(bs.z), bw = bh * env.aspect;
          var uPos = (bs.baseU + t * bs.speed) % 1.15;
          var bx = (-0.25 + uPos * 1.35) * bw;
          var by = bs.yFrac * bh + Math.sin(t * 0.7 + i) * 0.12;
          dummy.position.set(bx, by, bs.z);
          dummy.rotation.set(0.28, -0.35, -0.08);
          dummy.scale.setScalar(bs.scale * (isPhone ? 0.72 : 1.0));
          dummy.updateMatrix();
          birdInst.setMatrixAt(i, dummy.matrix);
        }
        birdInst.instanceMatrix.needsUpdate = true;
      }
    };
  };
})();
