/**
 * Mesin game 3D tanpa dependensi: WebGL, geometri prosedural, fisika, partikel, audio
 * prosedural, HUD, dan kontrol sentuh.
 *
 * Fungsi ini SENGAJA self-contained: tanpa import, tanpa async/await, tanpa spread. Sumbernya
 * disalin apa adanya ke berkas HTML ekspor lewat Function.prototype.toString(), jadi satu mesin
 * dipakai bersama oleh pratinjau di aplikasi dan berkas yang diunduh.
 */
export function createGame(canvas: any, specIn: any, hooksIn?: any): any {
  var spec = specIn || {};
  var hooks = hooksIn || {};
  var genre = String(spec.genre || 'arena');
  var duel = genre === 'duel';
  var platform = genre === 'platform';
  var fightSpec = spec.fight || {};
  var pfSpec = spec.platform || {};
  var worldSpec = spec.world || {};
  var playerSpec = spec.player || {};
  var enemySpec = spec.enemies || {};
  var pal = worldSpec.palette || {};

  var QUALITY: any = { rendah: { scale: 0.66, seg: 56, parts: 500, prop: 0.55 }, sedang: { scale: 0.85, seg: 84, parts: 1100, prop: 0.8 }, tinggi: { scale: 1, seg: 112, parts: 1900, prop: 1 } };
  var quality = QUALITY[spec.quality] ? spec.quality : 'sedang';

  function num(v: any, d: any, lo: number, hi: number) {
    var n = Number(v);
    if (!isFinite(n)) return d;
    return n < lo ? lo : n > hi ? hi : n;
  }
  function clamp(v: number, a: number, b: number) { return v < a ? a : v > b ? b : v; }
  function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
  function rnd(a: number, b: number) { return a + Math.random() * (b - a); }
  function hash2(x: number, y: number) { var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function smooth(t: number) { return t * t * (3 - 2 * t); }
  function noise2(x: number, y: number) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    var u = smooth(xf), v = smooth(yf);
    return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
  }
  function hex(h: any, d: number[]) {
    var s = String(h || '').replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (s.length !== 6) return d;
    return [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
  }

  // ---------------------------------------------------------------- matriks (column-major)
  function m4() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  function m4mul(o: Float32Array, a: Float32Array, b: Float32Array) {
    for (var c = 0; c < 4; c++) {
      var b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return o;
  }
  function m4persp(fovy: number, asp: number, near: number, far: number) {
    var f = 1 / Math.tan(fovy / 2), o = m4();
    o[0] = f / asp; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = (2 * far * near) / (near - far); o[15] = 0;
    return o;
  }
  function m4look(e: number[], t: number[]) {
    var zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    var zl = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    var xx = zz, xy = 0, xz = -zx; // up (0,1,0): sumbu-x = normalize(z × up)
    var xl = Math.sqrt(xx * xx + xz * xz) || 1; xx /= xl; xz /= xl;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    var o = m4();
    o[0] = xx; o[1] = yx; o[2] = zx; o[4] = xy; o[5] = yy; o[6] = zy; o[8] = xz; o[9] = yz; o[10] = zz;
    o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    return o;
  }
  function m4trs(x: number, y: number, z: number, ry: number, rx: number, sx: number, sy: number, sz: number) {
    var cy = Math.cos(ry), sy2 = Math.sin(ry), cx = Math.cos(rx), sx2 = Math.sin(rx);
    var o = m4();
    // R = Ry * Rx
    o[0] = cy * sx; o[1] = 0 * sx; o[2] = -sy2 * sx;
    o[4] = sy2 * sx2 * sz; o[5] = cx * sy; o[6] = cy * sx2 * sz;
    o[8] = sy2 * cx * sz; o[9] = -sx2 * sy; o[10] = cy * cx * sz;
    o[12] = x; o[13] = y; o[14] = z;
    return o;
  }

  // ---------------------------------------------------------------- gl
  var opts = { antialias: quality !== 'rendah', alpha: false, depth: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' };
  var gl: any = null;
  try { gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts); } catch (e) { gl = null; }
  if (!gl) {
    var fallback = document.createElement('div');
    fallback.style.cssText = 'padding:24px;color:#fff;font:600 15px system-ui;background:#111;height:100%;display:flex;align-items:center';
    fallback.textContent = 'Browser ini tidak mendukung WebGL, jadi game 3D tidak bisa jalan. Coba Chrome, Edge, atau Firefox terbaru.';
    (canvas.parentNode || document.body).appendChild(fallback);
    return { start: function () {}, stop: function () {}, restart: function () {}, pause: function () {}, resume: function () {}, setQuality: function () {}, state: function () { return { state: 'tanpa-webgl' }; }, capture: function () { return ''; } };
  }

  function sh(type: number, src: string) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs: string, fs: string) {
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.bindAttribLocation(p, 1, 'aNrm');
    gl.bindAttribLocation(p, 2, 'aCol');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program: ' + gl.getProgramInfoLog(p));
    var cache: any = {};
    p.u = function (n: string) { if (!(n in cache)) cache[n] = gl.getUniformLocation(p, n); return cache[n]; };
    return p;
  }

  var MESH_VS = [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aCol;',
    'uniform mat4 uProj, uView, uModel; uniform float uSpin;',
    'varying vec3 vCol, vNrm, vW;',
    'void main(){',
    '  vec4 w = uModel * vec4(aPos, 1.0);',
    '  vW = w.xyz;',
    '  vNrm = (uModel * vec4(aNrm, 0.0)).xyz;',
    '  vCol = aCol;',
    '  gl_Position = uProj * uView * w;',
    '}',
  ].join('\n');
  var MESH_FS = [
    'precision mediump float;',
    'varying vec3 vCol, vNrm, vW;',
    'uniform vec3 uCam, uSun, uSunCol, uFogCol, uTint, uAmb;',
    'uniform float uFog, uEmis, uTime;',
    'void main(){',
    '  vec3 n = normalize(vNrm) * (gl_FrontFacing ? 1.0 : -1.0);',
    '  float d = max(dot(n, normalize(uSun)), 0.0);',
    '  float hemi = 0.5 + 0.5 * n.y;',
    '  vec3 base = vCol * uTint;',
    '  vec3 lit = base * (uAmb * hemi + uSunCol * d) + base * uEmis;',
    '  vec3 vd = normalize(uCam - vW);',
    '  float rim = pow(1.0 - max(dot(n, vd), 0.0), 3.0);',
    '  vec3 spec = uSunCol * pow(max(dot(reflect(-normalize(uSun), n), vd), 0.0), 24.0) * 0.35;',
    '  lit += spec + rim * uFogCol * 0.45;',
    '  float dist = length(uCam - vW);',
    '  float f = 1.0 - exp(-uFog * dist);',
    '  gl_FragColor = vec4(mix(lit, uFogCol, clamp(f, 0.0, 1.0)), 1.0);',
    '}',
  ].join('\n');
  var PTS_VS = [
    'attribute vec3 aPos; attribute vec4 aNrm; attribute float aCol;',
    'uniform mat4 uProj, uView; uniform float uPx;',
    'varying vec4 vC;',
    'void main(){',
    '  vec4 mv = uView * vec4(aPos, 1.0);',
    '  gl_Position = uProj * mv;',
    '  gl_PointSize = clamp(aCol * uPx / max(1.0, -mv.z), 1.0, 90.0);',
    '  vC = aNrm;',
    '}',
  ].join('\n');
  var PTS_FS = [
    'precision mediump float;',
    'varying vec4 vC;',
    'void main(){',
    '  vec2 q = gl_PointCoord - vec2(0.5);',
    '  float r = dot(q, q);',
    '  if (r > 0.25) discard;',
    '  float a = (1.0 - r * 4.0) * vC.a;',
    '  gl_FragColor = vec4(vC.rgb * a, a);',
    '}',
  ].join('\n');
  var SKY_VS = ['attribute vec3 aPos;', 'varying vec2 vUv;', 'void main(){ vUv = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.999, 1.0); }'].join('\n');
  var SKY_FS = [
    'precision mediump float;',
    'varying vec2 vUv;',
    'uniform vec3 uTop, uBottom, uSun, uSunCol;',
    'uniform float uTime, uNight;',
    'void main(){',
    '  float t = pow(clamp(vUv.y, 0.0, 1.0), 0.75);',
    '  vec3 c = mix(uBottom, uTop, t);',
    '  vec3 dir = normalize(vec3((vUv - 0.5) * vec2(1.6, 1.0), -1.0));',
    '  float s = max(dot(dir, normalize(uSun)), 0.0);',
    '  c += uSunCol * pow(s, 120.0) * 2.2 + uSunCol * pow(s, 6.0) * 0.35;',
    '  float star = step(0.9985, fract(sin(dot(floor(dir * 350.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453));',
    '  c += vec3(star) * uNight * (0.6 + 0.4 * sin(uTime * 2.0 + dir.x * 40.0));',
    '  gl_FragColor = vec4(c, 1.0);',
    '}',
  ].join('\n');

  var meshProg = program(MESH_VS, MESH_FS);
  var ptsProg: any = (function () {
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, PTS_VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, PTS_FS));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.bindAttribLocation(p, 1, 'aNrm');
    gl.bindAttribLocation(p, 2, 'aCol');
    gl.linkProgram(p);
    var cache: any = {};
    p.u = function (n: string) { if (!(n in cache)) cache[n] = gl.getUniformLocation(p, n); return cache[n]; };
    return p;
  })();
  var skyProg: any = (function () {
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, SKY_VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, SKY_FS));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    var cache: any = {};
    p.u = function (n: string) { if (!(n in cache)) cache[n] = gl.getUniformLocation(p, n); return cache[n]; };
    return p;
  })();

  // ---------------------------------------------------------------- pembuat geometri
  function B() { return { p: [] as number[], n: [] as number[], c: [] as number[] }; }
  function tri(b: any, v: number[], col: number[]) {
    var ax = v[3] - v[0], ay = v[4] - v[1], az = v[5] - v[2];
    var bx = v[6] - v[0], by = v[7] - v[1], bz = v[8] - v[2];
    var nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (var i = 0; i < 3; i++) {
      b.p.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
      b.n.push(nx, ny, nz);
      b.c.push(col[0], col[1], col[2]);
    }
  }
  function quad(b: any, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number, x4: number, y4: number, z4: number, col: number[]) {
    tri(b, [x1, y1, z1, x2, y2, z2, x3, y3, z3], col);
    tri(b, [x1, y1, z1, x3, y3, z3, x4, y4, z4], col);
  }
  function rotY(x: number, z: number, a: number) { var c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, -x * s + z * c]; }
  function box(b: any, cx: number, cy: number, cz: number, w: number, h: number, d: number, col: number[], ry: number) {
    var x = w / 2, y = h / 2, z = d / 2, a = ry || 0;
    var P = function (px: number, py: number, pz: number) { var r = rotY(px, pz, a); return [cx + r[0], cy + py, cz + r[1]]; };
    var f = [
      [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]],
      [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]],
      [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]],
      [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]],
      [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]],
      [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]],
    ];
    for (var i = 0; i < 6; i++) {
      var q = f[i];
      var p1 = P(q[0][0], q[0][1], q[0][2]), p2 = P(q[1][0], q[1][1], q[1][2]), p3 = P(q[2][0], q[2][1], q[2][2]), p4 = P(q[3][0], q[3][1], q[3][2]);
      quad(b, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], p4[0], p4[1], p4[2], col);
    }
  }
  function cyl(b: any, cx: number, cy: number, cz: number, rTop: number, rBot: number, h: number, seg: number, col: number[]) {
    for (var i = 0; i < seg; i++) {
      var a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      var x0 = Math.cos(a0), z0 = Math.sin(a0), x1 = Math.cos(a1), z1 = Math.sin(a1);
      quad(b,
        cx + x0 * rBot, cy - h / 2, cz + z0 * rBot,
        cx + x1 * rBot, cy - h / 2, cz + z1 * rBot,
        cx + x1 * rTop, cy + h / 2, cz + z1 * rTop,
        cx + x0 * rTop, cy + h / 2, cz + z0 * rTop, col);
      if (rTop > 0.001) tri(b, [cx, cy + h / 2, cz, cx + x0 * rTop, cy + h / 2, cz + z0 * rTop, cx + x1 * rTop, cy + h / 2, cz + z1 * rTop], col);
      if (rBot > 0.001) tri(b, [cx, cy - h / 2, cz, cx + x1 * rBot, cy - h / 2, cz + z1 * rBot, cx + x0 * rBot, cy - h / 2, cz + z0 * rBot], col);
    }
  }
  function cone(b: any, cx: number, cy: number, cz: number, r: number, h: number, seg: number, col: number[]) {
    cyl(b, cx, cy + h / 2, cz, 0.001, r, h, seg, col);
  }
  function sphere(b: any, cx: number, cy: number, cz: number, r: number, seg: number, rings: number, col: number[], squash: number) {
    var sy = squash || 1;
    for (var i = 0; i < seg; i++) {
      for (var j = 0; j < rings; j++) {
        var t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
        var p0 = (j / rings) * Math.PI - Math.PI / 2, p1 = ((j + 1) / rings) * Math.PI - Math.PI / 2;
        var v = function (t: number, p: number) { return [cx + Math.cos(p) * Math.cos(t) * r, cy + Math.sin(p) * r * sy, cz + Math.cos(p) * Math.sin(t) * r]; };
        var a1 = v(t0, p0), b1 = v(t1, p0), c1 = v(t1, p1), d1 = v(t0, p1);
        quad(b, a1[0], a1[1], a1[2], b1[0], b1[1], b1[2], c1[0], c1[1], c1[2], d1[0], d1[1], d1[2], col);
      }
    }
  }
  function torus(b: any, cx: number, cy: number, cz: number, R: number, r: number, seg: number, tube: number, col: number[], rx: number) {
    var tilt = rx || 0;
    var at = function (i: number, j: number) {
      var u = (i / seg) * Math.PI * 2, v2 = (j / tube) * Math.PI * 2;
      var px = Math.cos(u) * (R + r * Math.cos(v2));
      var py = r * Math.sin(v2);
      var pz = Math.sin(u) * (R + r * Math.cos(v2));
      var y = py * Math.cos(tilt) - pz * Math.sin(tilt);
      var z = py * Math.sin(tilt) + pz * Math.cos(tilt);
      return [cx + px, cy + y, cz + z];
    };
    for (var i = 0; i < seg; i++) {
      for (var j = 0; j < tube; j++) {
        var p1 = at(i, j), p2 = at(i + 1, j), p3 = at(i + 1, j + 1), p4 = at(i, j + 1);
        quad(b, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], p4[0], p4[1], p4[2], col);
      }
    }
  }
  function upload(b: any) {
    var n = b.p.length / 3;
    var inter = new Float32Array(n * 9);
    for (var i = 0; i < n; i++) {
      inter[i * 9] = b.p[i * 3]; inter[i * 9 + 1] = b.p[i * 3 + 1]; inter[i * 9 + 2] = b.p[i * 3 + 2];
      inter[i * 9 + 3] = b.n[i * 3]; inter[i * 9 + 4] = b.n[i * 3 + 1]; inter[i * 9 + 5] = b.n[i * 3 + 2];
      inter[i * 9 + 6] = b.c[i * 3]; inter[i * 9 + 7] = b.c[i * 3 + 1]; inter[i * 9 + 8] = b.c[i * 3 + 2];
    }
    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
    return { vbo: vbo, n: n };
  }
  function drawMesh(mesh: any, model: Float32Array, tint: number[], emis: number) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
    gl.uniformMatrix4fv(meshProg.u('uModel'), false, model);
    gl.uniform3fv(meshProg.u('uTint'), tint);
    gl.uniform1f(meshProg.u('uEmis'), emis || 0);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
  }

  // ---------------------------------------------------------------- palet & waktu
  var theme = String(worldSpec.theme || 'neon');
  var THEMES: any = {
    forest: { ground: [0.22, 0.45, 0.24], rock: [0.42, 0.4, 0.36], sand: [0.66, 0.6, 0.42], prop: [[0.12, 0.4, 0.18], [0.2, 0.55, 0.25], [0.32, 0.22, 0.12]], road: [0.34, 0.3, 0.26] },
    city: { ground: [0.26, 0.27, 0.3], rock: [0.5, 0.52, 0.56], sand: [0.4, 0.4, 0.42], prop: [[0.32, 0.36, 0.44], [0.46, 0.48, 0.52], [0.2, 0.24, 0.3]], road: [0.14, 0.14, 0.17] },
    desert: { ground: [0.76, 0.64, 0.38], rock: [0.6, 0.45, 0.3], sand: [0.85, 0.75, 0.5], prop: [[0.55, 0.62, 0.35], [0.7, 0.55, 0.35], [0.8, 0.7, 0.45]], road: [0.5, 0.42, 0.3] },
    ice: { ground: [0.72, 0.82, 0.9], rock: [0.55, 0.62, 0.72], sand: [0.85, 0.9, 0.95], prop: [[0.6, 0.85, 0.95], [0.75, 0.9, 1.0], [0.45, 0.6, 0.8]], road: [0.55, 0.62, 0.72] },
    neon: { ground: [0.1, 0.11, 0.19], rock: [0.18, 0.16, 0.3], sand: [0.2, 0.1, 0.28], prop: [[0.9, 0.2, 0.6], [0.2, 0.9, 0.95], [0.55, 0.3, 1.0]], road: [0.08, 0.08, 0.13] },
    lava: { ground: [0.18, 0.1, 0.09], rock: [0.3, 0.14, 0.1], sand: [0.45, 0.16, 0.08], prop: [[1.0, 0.42, 0.1], [0.7, 0.2, 0.1], [0.35, 0.12, 0.08]], road: [0.12, 0.07, 0.07] },
  };
  var TH = THEMES[theme] || THEMES.neon;
  var skyTop = hex(pal.sky, [0.05, 0.08, 0.22]);
  var fogCol = hex(pal.fog, [0.16, 0.2, 0.38]);
  var accent = hex(pal.accent, [0.2, 0.9, 1.0]);
  var groundTint = hex(pal.ground, TH.ground);
  var tod = num(worldSpec.time, 0.32, 0, 1);
  var sunAng = (tod * 2 - 1) * Math.PI * 0.48;
  var sun = [Math.cos(sunAng) * 0.7, Math.max(0.06, Math.sin(sunAng) + 0.25), Math.cos(sunAng) * 0.5];
  var night = clamp(1 - sun[1] * 2.2, 0, 1);
  var sunCol = [lerp(0.15, 1.15, 1 - night), lerp(0.18, 1.02, 1 - night), lerp(0.35, 0.9, 1 - night)];
  var ambient = [lerp(0.55, 0.16, 1 - night), lerp(0.6, 0.18, 1 - night), lerp(0.8, 0.24, 1 - night)];
  var skyBottom = [fogCol[0], fogCol[1], fogCol[2]];
  var weather = String(worldSpec.weather || 'clear');
  var drawDist = num(worldSpec.viewDistance, 150, 60, 420);

  // ---------------------------------------------------------------- bentuk dunia
  var R = num(worldSpec.size, 200, 60, 400) / 2;
  var hills = num(worldSpec.hills, 0.55, 0, 1);
  // pelari lurus: dunia digulung ulang di dekat pemain, jadi bukit ditekan agar sambungannya tak terbaca
  var amp = (2 + hills * 16) * (genre === 'runner' ? 0.3 : platform ? 0.35 : 1);
  var trackR = R * 0.62;
  var roadHalf = genre === 'runner' ? 9 : genre === 'race' ? 7 : duel ? 8 : platform ? 10 : 14;
  // pelari: sejauh ini pemain melaju sebelum dunianya digulung kembali ke titik awal
  var runWrap = Math.max(70, R * 0.55);
  // kabut menutup tepi dunia: pada peta kecil, jarak lihat tidak boleh melewati radius cakram
  var fogK = 1 / Math.max(55, Math.min(drawDist, R * 2.4) * 0.85);

  function roadDist(x: number, z: number) {
    // Duel: panggungnya pita datar memanjang di sepanjang sumbu X — kamera menyamping, dua petarung
    // bergerak pada satu garis, jadi jarak ke "lintasan" cukup jarak ke sumbu Z.
    if (duel) return Math.abs(z);
    // platformer: koridor lurus memanjang ke +Z; dasar koridor dibiarkan datar supaya jurang terbaca
    if (platform) return Math.abs(x);
    if (genre === 'runner') return Math.abs(x);
    if (genre === 'race') return Math.abs(Math.sqrt(x * x + z * z) - trackR);
    return Math.sqrt(x * x + z * z) < roadHalf ? 0 : Math.sqrt(x * x + z * z);
  }
  function flatMask(x: number, z: number) { return clamp((roadDist(x, z) - roadHalf) / 12, 0, 1); }
  function groundY(x: number, z: number) {
    var h = noise2(x * 0.014, z * 0.014) * amp + noise2(x * 0.05, z * 0.05) * amp * 0.3 + noise2(x * 0.12, z * 0.12) * amp * 0.08;
    if (theme === 'lava') h += Math.max(0, noise2(x * 0.03 + 5, z * 0.03)) * amp * 0.5;
    var edge = clamp((R * 1.15 - Math.sqrt(x * x + z * z)) / (R * 0.45), 0, 1);
    return h * (0.1 + 0.9 * flatMask(x, z)) * (0.25 + 0.75 * edge) + (1 - edge) * 10;
  }
  function onRoad(x: number, z: number) { return roadDist(x, z) < roadHalf * 0.96; }

  var worldB = B();
  var seg = QUALITY[quality].seg;
  var ext = R * 1.15;
  var cell = (ext * 2) / seg;
  var gcol = [0, 0, 0];
  for (var gz = 0; gz < seg; gz++) {
    for (var gx = 0; gx < seg; gx++) {
      var x0 = -ext + gx * cell, z0 = -ext + gz * cell, x1 = x0 + cell, z1 = z0 + cell;
      var y00 = groundY(x0, z0), y10 = groundY(x1, z0), y11 = groundY(x1, z1), y01 = groundY(x0, z1);
      var mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y00 + y10 + y11 + y01) / 4;
      var slope = clamp(Math.abs(y10 - y00) + Math.abs(y01 - y00), 0, 6) / 6;
      var rn = onRoad(mx, mz);
      var jit = hash2(gx * 3.1, gz * 7.7) * 0.09;
      if (rn) {
        gcol[0] = TH.road[0] + jit * 0.4; gcol[1] = TH.road[1] + jit * 0.4; gcol[2] = TH.road[2] + jit * 0.4;
        var lane = Math.abs(roadDist(mx, mz));
        if (duel) {
          // garis tengah ring + garis batas panggung supaya jarak pukul terbaca dari lantai
          if (Math.abs(mx) < 0.45 || Math.abs(lane - roadHalf * 0.82) < 0.42) { gcol[0] = accent[0]; gcol[1] = accent[1]; gcol[2] = accent[2]; }
        } else if (genre === 'race' || genre === 'runner') {
          if (lane < roadHalf * 0.12) { gcol[0] = accent[0]; gcol[1] = accent[1]; gcol[2] = accent[2]; }
        }
      } else if (my < 1.2 && theme !== 'ice') {
        gcol[0] = TH.sand[0] + jit; gcol[1] = TH.sand[1] + jit; gcol[2] = TH.sand[2] + jit;
      } else if (slope > 0.55) {
        gcol[0] = TH.rock[0] + jit; gcol[1] = TH.rock[1] + jit; gcol[2] = TH.rock[2] + jit;
      } else {
        gcol[0] = groundTint[0] + jit; gcol[1] = groundTint[1] + jit * 0.6; gcol[2] = groundTint[2] + jit;
      }
      quad(worldB, x0, y00, z0, x1, y10, z0, x1, y11, z1, x0, y01, z1, [gcol[0], gcol[1], gcol[2]]);
    }
  }

  // properti: pohon/bangunan/kristal/pilar + pembatas arena
  var density = num(worldSpec.density, 0.7, 0, 1) * QUALITY[quality].prop;
  var propB = B();
  var propCount = 0;
  var maxProps = Math.floor(1400 * density);
  for (var pi = 0; pi < maxProps; pi++) {
    var ang = hash2(pi * 1.7, 3.3) * Math.PI * 2;
    var rad = Math.sqrt(hash2(pi * 5.1, 9.2)) * R * 1.1;
    var px = Math.cos(ang) * rad, pz = Math.sin(ang) * rad;
    if (roadDist(px, pz) < roadHalf + 2.5) continue;
    if (Math.sqrt(px * px + pz * pz) > R * 1.05) continue;
    var py = groundY(px, pz);
    var c = TH.prop[pi % TH.prop.length];
    var s = 0.7 + hash2(pi * 2.2, 5.5) * 1.5;
    if (theme === 'forest') {
      cyl(propB, px, py + s * 1.2, pz, s * 0.16, s * 0.22, s * 2.4, 6, [0.3, 0.2, 0.12]);
      cone(propB, px, py + s * 2.9, pz, s * 1.15, s * 2.2, 8, [c[0], c[1], c[2]]);
      cone(propB, px, py + s * 4.1, pz, s * 0.8, s * 1.7, 8, [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1]);
    } else if (theme === 'city') {
      var hh = 4 + hash2(pi * 8.8, 1.1) * 22 * s;
      box(propB, px, py + hh / 2, pz, s * 3.4, hh, s * 3.4, [c[0], c[1], c[2]], hash2(pi, 3) * 1.2);
      box(propB, px, py + hh + 0.6, pz, s * 1.2, 1.2, s * 1.2, [accent[0], accent[1], accent[2]], 0);
    } else if (theme === 'ice' || theme === 'neon') {
      cone(propB, px, py + s * 2.2, pz, s * 0.9, s * 4.4, 6, [c[0], c[1], c[2]]);
      cone(propB, px + s, py + s * 1.2, pz - s * 0.6, s * 0.5, s * 2.2, 6, [c[0], c[1], c[2]]);
    } else if (theme === 'lava') {
      cyl(propB, px, py + s * 2.6, pz, s * 0.35, s * 0.9, s * 5.2, 7, [c[0], c[1], c[2]]);
    } else {
      sphere(propB, px, py + s * 0.6, pz, s * 1.1, 7, 4, [c[0], c[1], c[2]], 0.7);
    }
    propCount++;
  }
  // tiang pembatas di sekeliling arena (kecuali lintasan terbuka)
  var posts = 44;
  for (var qi = 0; qi < posts; qi++) {
    var qa = (qi / posts) * Math.PI * 2;
    var qx = Math.cos(qa) * R * 1.02, qz = Math.sin(qa) * R * 1.02;
    cyl(propB, qx, groundY(qx, qz) + 3.2, qz, 0.45, 0.6, 6.4, 6, [TH.rock[0], TH.rock[1], TH.rock[2]]);
    sphere(propB, qx, groundY(qx, qz) + 6.8, qz, 0.55, 7, 5, [accent[0], accent[1], accent[2]], 1);
  }
  var worldMesh = upload(worldB);
  var propMesh = upload(propB);

  // mesh satuan untuk entitas
  function unit(build: (b: any) => void) { var b = B(); build(b); return upload(b); }
  var WHITE = [1, 1, 1], DARK = [0.12, 0.12, 0.15], MID = [0.6, 0.6, 0.65];
  var mBall = unit(function (b) { sphere(b, 0, 0, 0, 0.5, 10, 6, WHITE, 1); });
  var mCar = unit(function (b) {
    box(b, 0, 0, 0, 1.9, 0.55, 3.6, WHITE, 0);
    box(b, 0, 0.5, -0.2, 1.5, 0.5, 1.7, [0.85, 0.9, 1.0], 0);
    box(b, 0, 0.15, 1.5, 2.0, 0.18, 0.5, [1, 0.35, 0.2], 0);
    var wheels = [[-0.95, 1.15], [0.95, 1.15], [-0.95, -1.25], [0.95, -1.25]];
    for (var i = 0; i < 4; i++) cyl(b, wheels[i][0], -0.25, wheels[i][1], 0.42, 0.42, 0.34, 8, DARK);
  });
  var mShip = unit(function (b) {
    box(b, 0, 0, 0, 2.6, 0.4, 3.4, WHITE, 0);
    box(b, 0, 0.5, -0.4, 1.2, 0.7, 1.6, [0.8, 0.9, 1], 0);
    box(b, -1.5, 0.1, -0.6, 0.6, 0.9, 1.4, [1, 0.4, 0.2], 0);
    box(b, 1.5, 0.1, -0.6, 0.6, 0.9, 1.4, [1, 0.4, 0.2], 0);
    cone(b, 0, 0.1, 1.4, 0.6, 1.2, 6, [0.2, 1, 0.9]);
  });
  var mRunner = unit(function (b) {
    box(b, 0, 0.55, 0, 0.7, 1.1, 0.4, WHITE, 0);
    sphere(b, 0, 1.4, 0, 0.32, 8, 6, [0.9, 0.9, 0.95], 1);
    box(b, -0.5, 0.55, 0, 0.24, 0.9, 0.24, [0.8, 0.8, 0.9], 0);
    box(b, 0.5, 0.55, 0, 0.24, 0.9, 0.24, [0.8, 0.8, 0.9], 0);
    box(b, -0.2, -0.4, 0, 0.26, 1.0, 0.26, DARK, 0);
    box(b, 0.2, -0.4, 0, 0.26, 1.0, 0.26, DARK, 0);
  });
  var mDrone = unit(function (b) {
    sphere(b, 0, 0, 0, 0.75, 9, 6, WHITE, 0.7);
    box(b, 0, 0, 0.9, 0.5, 0.3, 0.9, [0.2, 0.2, 0.25], 0);
    cyl(b, -0.9, 0.35, 0, 0.5, 0.5, 0.12, 8, [0.25, 0.25, 0.3]);
    cyl(b, 0.9, 0.35, 0, 0.5, 0.5, 0.12, 8, [0.25, 0.25, 0.3]);
    sphere(b, 0, 0, 0.55, 0.24, 7, 5, [1, 0.25, 0.2], 1);
  });
  var mCrawler = unit(function (b) {
    box(b, 0, 0, 0, 1.6, 0.8, 1.6, WHITE, 0);
    cone(b, 0, 0.7, 0, 0.8, 1.0, 6, [0.9, 0.3, 0.3]);
    box(b, -0.9, -0.3, 0, 0.5, 0.4, 0.5, DARK, 0);
    box(b, 0.9, -0.3, 0, 0.5, 0.4, 0.5, DARK, 0);
  });
  var mGem = unit(function (b) {
    var w = 0.6, top = 0.95, bot = -1.05;
    var ring = [[-w, 0, w], [w, 0, w], [w, 0, -w], [-w, 0, -w]];
    for (var i = 0; i < 4; i++) {
      var p1 = ring[i], p2 = ring[(i + 1) % 4];
      tri(b, [p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0, top, 0], WHITE);
      tri(b, [p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], 0, bot, 0], WHITE);
    }
  });
  var mCrate = unit(function (b) { box(b, 0, 0, 0, 1.2, 1.2, 1.2, MID, 0); box(b, 0, 0.62, 0, 1.3, 0.12, 1.3, [0.9, 0.7, 0.3], 0); });
  /** Balok satuan 1×1×1 berpusat di titik_origin — dipakai mesin sebagai pijakan platformer yang diskalakan per kotak. */
  var mSlab = unit(function (b) { box(b, 0, 0, 0, 1, 1, 1, WHITE, 0); });
  var mRing = unit(function (b) { torus(b, 0, 0, 0, 5.2, 0.42, 22, 8, WHITE, Math.PI / 2); });
  var mPad = unit(function (b) { cyl(b, 0, 0, 0, 2.2, 2.6, 0.35, 12, WHITE); });
  var mHeart = unit(function (b) { box(b, 0, 0, 0, 1.1, 0.36, 0.36, WHITE, 0); box(b, 0, 0, 0, 0.36, 1.1, 0.36, WHITE, 0); });
  /**
   * Anggota badan petarung dibuat sebagai mesh lepas dengan sumbu panjang +Z: pose (pukul, tendang,
   * jaga, roboh) dihitung per bingkai lewat rotasi + panjang, bukan lewat tulang sejati.
   */
  var mLimb = unit(function (b) { box(b, 0, 0, 0.42, 0.19, 0.19, 0.84, WHITE, 0); sphere(b, 0, 0, 0.92, 0.17, 7, 5, WHITE, 1); });
  var mTorso = unit(function (b) { box(b, 0, 0, 0, 0.6, 1.0, 0.4, WHITE, 0); box(b, 0, 0.36, 0.02, 0.66, 0.16, 0.44, [0.9, 0.9, 0.95], 0); });
  var mHead = unit(function (b) { sphere(b, 0, 0, 0, 0.27, 9, 6, WHITE, 1); box(b, 0, 0.04, 0.22, 0.34, 0.12, 0.16, [0.14, 0.14, 0.2], 0); });
  var skyQuad = (function () {
    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
    return vbo;
  })();

  // partikel & cuaca di-upload tiap frame
  var MAXP = QUALITY[quality].parts;
  var ptsVbo = gl.createBuffer();
  var ptsData = new Float32Array(MAXP * 8);
  var parts: any[] = [];
  function spawnP(x: number, y: number, z: number, vx: number, vy: number, vz: number, ttl: number, size: number, col: number[], grav: number, fade: number) {
    if (parts.length >= MAXP) parts.shift();
    parts.push({ p: [x, y, z], v: [vx, vy, vz], t: ttl, k: ttl, s: size, c: col, g: grav === undefined ? -9 : grav, f: fade === undefined ? 1 : fade });
  }
  function burst(x: number, y: number, z: number, n: number, col: number[], power: number, size: number) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, e = Math.random() * 1.2;
      spawnP(x, y, z, Math.cos(a) * Math.cos(e) * power, Math.sin(e) * power * 1.2, Math.sin(a) * Math.cos(e) * power, 0.35 + Math.random() * 0.5, size || 0.5, col, -12, 1);
    }
  }

  // ---------------------------------------------------------------- audio prosedural
  var AC: any = null, master: any = null, engineOsc: any = null, engineGain: any = null, padGain: any = null;
  var muted = false;
  function audioInit() {
    if (AC || muted) return;
    var Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    try { AC = new Ctor(); } catch (e) { return; }
    master = AC.createGain();
    master.gain.value = 0.5;
    master.connect(AC.destination);
    engineGain = AC.createGain();
    engineGain.gain.value = 0;
    var ef = AC.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = 620;
    engineOsc = AC.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    engineOsc.connect(ef);
    ef.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    // pad latar: dua osilator detuned lewat filter rendah
    padGain = AC.createGain();
    padGain.gain.value = 0.05;
    padGain.connect(master);
    var pf = AC.createBiquadFilter();
    pf.type = 'lowpass';
    pf.frequency.value = 900;
    pf.connect(padGain);
    for (var i = 0; i < 2; i++) {
      var o = AC.createOscillator();
      o.type = 'triangle';
      o.frequency.value = i ? 110 : 110.7;
      o.detune.value = i ? 8 : -8;
      o.connect(pf);
      o.start();
    }
    var lfo = AC.createOscillator();
    lfo.frequency.value = 0.08;
    var lg = AC.createGain();
    lg.gain.value = 260;
    lfo.connect(lg);
    lg.connect(pf.frequency);
    lfo.start();
  }
  function blip(f0: number, f1: number, dur: number, type: string, vol: number) {
    if (!AC || muted) return;
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type === 'sine' ? 'sine' : type === 'saw' ? 'sawtooth' : 'square';
    o.frequency.setValueAtTime(f0, AC.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), AC.currentTime + dur);
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, AC.currentTime + dur);
    o.connect(g);
    g.connect(master);
    o.start();
    o.stop(AC.currentTime + dur + 0.02);
  }
  function noiseHit(dur: number, freq: number, vol: number) {
    if (!AC || muted) return;
    var len = Math.floor(AC.sampleRate * dur);
    var buf = AC.createBuffer(1, len, AC.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = AC.createBufferSource();
    src.buffer = buf;
    var f = AC.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    var g = AC.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start();
  }
  function engineSet(rpm: number) {
    if (!engineOsc) return;
    engineOsc.frequency.value = 45 + rpm * 210;
    engineGain.gain.value = 0.03 + rpm * 0.09;
  }

  // ---------------------------------------------------------------- state permainan
  var SPEED = num(playerSpec.speed, duel ? 9 : genre === 'race' ? 26 : genre === 'runner' ? 20 : 15, 4, 60);
  var maxHp = Math.round(num(playerSpec.hp, duel ? 100 : platform ? 4 : 3, duel ? 20 : 1, duel ? 200 : 9));
  var playerCol = hex(playerSpec.color, accent);
  var player = { p: [0, 0, 0], v: [0, 0, 0], yaw: 0, pitch: 0, speed: 0, vy: 0, hp: maxHp, ground: true, inv: 0, boost: 0, lean: 0, anim: 0 };
  var cam = { pos: [0, 6, -12], look: [0, 2, 0], shake: 0, dist: genre === 'race' ? 11 : platform ? 12.5 : 9, height: genre === 'race' ? 4.2 : platform ? 5.6 : 4.6, orbit: 0.35 };
  var actors: any[] = [];
  var bullets: any[] = [];
  var pads: any[] = [];
  var checkpoints: any[] = [];
  var game = { state: 'siap', score: 0, best: 0, wave: 0, kills: 0, coins: 0, laps: 0, cp: 0, time: 0, limit: num(spec.timeLimit, duel ? 60 : 0, 0, 900), goal: Math.round(num(spec.goal, duel ? 2 : platform ? 8 : genre === 'explore' ? 12 : genre === 'arena' ? 5 : genre === 'race' ? 3 : 1200, 1, 99999)), combo: 0, comboT: 0, mult: 1, msg: '', msgT: 0, over: '' };
  var DIFF = String(spec.difficulty || 'normal');
  var diffK = DIFF === 'santai' ? 0.7 : DIFF === 'gahar' ? 1.5 : 1;
  var enemyCount = Math.round(num(enemySpec.count, 12, 0, 60) * (DIFF === 'santai' ? 0.6 : DIFF === 'gahar' ? 1.6 : 1));
  var enemySpeed = num(enemySpec.speed, 9, 1, 40) * diffK;
  var enemyHp = Math.round(num(enemySpec.hp, 1, 1, 6));
  var powerups = spec.powerups !== false;

  /**
   * Platformer. Lintasan dibangun dari hash (bukan Math.random) supaya penguji otomatis dan pemain
   * melihat level yang sama persis di setiap percobaan. Semua angka di bawah dibaca dari spesifikasi.
   */
  var pfPetak = Math.round(num(pfSpec.petak, 18, 6, 40));
  var pfCelah = num(pfSpec.celah, 1, 0.6, 1.3);
  var pfLompat = num(pfSpec.lompat, 11, 8, 18);
  var pfGerak = pfSpec.gerak !== false;
  /**
   * Panjang lintasan lompatan yang benar-benar terjadi: kecepatan horizontal merosot ke separuh
   * saat di udara (konstanta lerp 0,0016/dtk), jadi lintasannya integral, bukan speed × waktu.
   * Kontrak UI di game.ts memakai rumus yang sama — jarak pijakan diturunkan dari angka ini.
   */
  var pfLembung = (function () {
    var t = (2 * pfLompat) / 26;
    var sas = SPEED * 0.5;
    var k = -Math.log(0.0016);
    return sas * t + (SPEED - sas) * ((1 - Math.exp(-k * t)) / k);
  })();
  var pfJarak = pfLembung * 0.85 * pfCelah;
  /** Ketinggian maksimum yang masih bisa dinaiki sekali lompat: v² / 2g dengan g = 26. */
  var pfNaikMaks = (pfLompat * pfLompat) / 52;
  var pijakan: any[] = [];
  var gerbang: any = null;
  var pijakAktif = 0;
  var pfJatuh = 0;
  var pfTurun = 0;
  var pfInjak = 0;
  var pfKunci = false;
  var pfRekor = 0;

  function bangunLintasan() {
    pijakan = [];
    gerbang = null;
    pijakAktif = 0;
    pfJatuh = 0;
    pfTurun = 0;
    pfInjak = 0;
    pfKunci = true;
    var mulaiZ = -((pfPetak - 1) * pfJarak) / 2;
    var x = 0;
    var y = 0;
    for (var i = 0; i < pfPetak; i++) {
      var z = mulaiZ + i * pfJarak;
      var dasar = groundY(x, z);
      if (i === 0) {
        y = dasar + 1.5;
      } else {
        // naik dibatasi daya lompat, turun boleh lebih jauh tetapi tetap sampai batas pijakan berikutnya
        var naik = (hash2(i * 3.7, 11.3) * 2 - 1) * Math.min(2.4, pfNaikMaks * 0.55);
        y = clamp(y + naik, dasar + 1.4, dasar + 7.5);
      }
      var ujung = i === 0 || i === pfPetak - 1;
      var hw = ujung ? 3 : 1.7 + hash2(i * 5.1, 2.2) * 0.9;
      // setengah kedalaman dibatasi proposional ke jarak papan: selalu ada jurang (>-0,6 m toleransi
      // tumpuan) yang memaksa pemain melompat, tetapi jendela pendaratannya tetap lega.
      var hd = ujung ? Math.min(2.2, pfJarak * 0.32) : Math.min(1.7 + hash2(i * 6.3, 4.4) * 0.6, pfJarak * 0.4);
      var gerak = pfGerak && !ujung && i > 1 && i % 3 === 0;
      var ampX = gerak ? Math.min(roadHalf - hw - 1.2, 1.5) : 0;
      pijakan.push({ i: i, x: x, ox: x, z: z, y: y, hw: hw, hd: hd, dx: 0, gerak: gerak, amp: ampX, laju: 0.5 + hash2(i * 2.9, 8.8) * 0.5, fase: hash2(i * 4.4, 1.6) * 6.28 });
      if (i === pfPetak - 1) gerbang = { p: [x, y + 2.1, z], buka: false, pesan: 0 };
      if (i === 0) continue;
      // jalur menyamping: random-walk dalam koridor, langkahnya dibatasi supaya jarak diagonal
      // antar-pijakan tetap masuk akal (≈1,04 × jarak lurus) terhadap daya jangkau lompatan
      x = clamp(x + (hash2(i * 7.3, 5.9) * 2 - 1) * Math.min(2.0, pfJarak * 0.28), -(roadHalf - 3.4), roadHalf - 3.4);
    }
  }

  /** Aturan sebar koin yang sama dipakai cleanGame untuk membatasi target, jadi goal tak pernah mustahil. */
  function pfJumlahKoin() {
    return Math.max(1, Math.round((Math.max(4, pfPetak) - 2) * 0.7));
  }

  function tebarPijakan() {
    var urutan: number[] = [];
    for (var i = 1; i < pfPetak - 1; i++) urutan.push(i);
    urutan.sort(function (a, b) { return hash2(b * 1.31, 3.7) - hash2(a * 1.31, 3.7); });
    var butuh = Math.min(urutan.length, pfJumlahKoin());
    for (var k = 0; k < butuh; k++) {
      var p = pijakan[urutan[k]];
      if (p) addActor('coin', [p.x, p.y, p.z], { r: 0.8 });
    }
    var slime = 0;
    // jumlah slime dibaca mentah dari spesifikasi (kesulitan sudah mengatur kecepatan patrolinya)
    var slimeMinta = Math.round(num(enemySpec.count, 6, 0, 40));
    for (var j = 2; j < pfPetak - 1 && slime < slimeMinta; j++) {
      if (j % 2 !== 1) continue;
      var q = pijakan[j];
      if (!q) continue;
      slime++;
      addActor('slime', [q.x, q.y, q.z], { r: 1, hw: Math.max(0.6, q.hw - 0.7), pijak: j, arah: hash2(j * 2.2, 6.6) > 0.5 ? 1 : -1 });
    }
    if (powerups) {
      for (var h = 5; h < pfPetak - 1; h += 6) {
        var r = pijakan[h];
        if (r) addActor('heart', [r.x, r.y, r.z], { r: 1 });
      }
    }
  }

  /** Pijakan tertinggi yang bisa menopang kaki di (x, z), dengan syarat pemain masih di atasnya. */
  function tumpuanPijakan(x: number, z: number, yKaki: number) {
    var pilih: any = null;
    for (var i = 0; i < pijakan.length; i++) {
      var p = pijakan[i];
      if (Math.abs(x - p.x) > p.hw + 0.3 || Math.abs(z - p.z) > p.hd + 0.3) continue;
      if (p.y > yKaki + 0.4) continue;
      if (!pilih || p.y > pilih.y) pilih = { y: p.y, i: i };
    }
    return pilih;
  }

  /**
   * Duel (1 lawan 1 gaya Takken). Kedua petarung hidup pada satu garis X: tidak ada aktor, peluru,
   * atau checkpoint — yang ada hanya jarak, timing serangan, dan bilah nyawa.
   */
  var SERANG: any = {
    pukul: { dmg: 6, jangkaun: 2.15, mulai: 0.1, aktif: 0.12, pulih: 0.2, meter: 8, stunned: 0.3 },
    tendang: { dmg: 11, jangkaun: 2.6, mulai: 0.17, aktif: 0.14, pulih: 0.34, meter: 12, stunned: 0.46 },
    khusus: { dmg: 24, jangkaun: 3.15, mulai: 0.26, aktif: 0.2, pulih: 0.44, meter: 0, stunned: 0.7 },
  };
  var batasPanggung = 8.4;
  var foeMaxHp = Math.round(num(enemySpec.hp, 100, 20, 200));
  var foeCol = hex(fightSpec.warna, [0.66, 0.33, 0.97]);
  var namaLawan = String(fightSpec.lawan || 'Rival Bayangan').slice(0, 18);
  var namaJurus = String(fightSpec.jurus || 'Hantam Badai').slice(0, 18);
  /** Lawan berjalan 22% lebih pelan: mundur bukan pelarian bebas, jadi pemain selalu bisa menutup jarak. */
  var kelajuanLawan = enemySpeed * 0.78;
  var pet: any = { x: -2.8, xlama: -2.8, y: 0, vy: 0, facing: 1, atk: '', atkT: 0, cd: 0, stun: 0, guard: false, flash: 0, meter: 0, combo: 0, comboT: 0, sudah: false, roboh: 0, jalan: 0 };
  var foe: any = { x: 2.8, y: 0, vy: 0, facing: -1, atk: '', atkT: 0, cd: 0, stun: 0, guard: false, flash: 0, hp: foeMaxHp, sudah: false, roboh: 0, jalan: 0, rencana: 'dekat', pikir: 0, serangBeruntun: 0, jeda: 0 };
  var ronde: any = { nomor: 1, menangP: 0, menangF: 0, beku: 0, jeda: 0, pesan: '' };

  var profileId = '';
  try { profileId = localStorage.getItem('superai.active-profile.v1') || 'utama'; } catch (e) { profileId = 'utama'; }
  var storeKey = 'superai.game.best.' + genre + (profileId === 'utama' ? '' : '@' + profileId);
  try { game.best = Number(localStorage.getItem(storeKey) || 0) || 0; } catch (e) { game.best = 0; }

  function scatter(minR: number, maxR: number) {
    for (var i = 0; i < 40; i++) {
      var a = Math.random() * Math.PI * 2, r = rnd(minR, maxR);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (genre === 'race' && roadDist(x, z) > roadHalf) continue;
      if (genre === 'runner' && Math.abs(x) > roadHalf) continue;
      return [x, groundY(x, z), z];
    }
    var a2 = Math.random() * Math.PI * 2;
    return [Math.cos(a2) * minR, groundY(Math.cos(a2) * minR, Math.sin(a2) * minR), Math.sin(a2) * minR];
  }

  function addActor(kind: string, pos: number[], extra: any) {
    var a: any = { kind: kind, p: [pos[0], pos[1], pos[2]], v: [0, 0, 0], r: 1.2, hp: 1, ttl: 0, phase: Math.random() * 6.28, spin: 0, hit: 0 };
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) a[k] = extra[k];
    actors.push(a);
    return a;
  }

  function reset() {
    actors = [];
    bullets = [];
    pads = [];
    checkpoints = [];
    parts = [];
    game.state = 'siap';
    game.score = 0; game.kills = 0; game.coins = 0; game.wave = 0; game.laps = 0; game.cp = 0;
    game.time = 0; game.combo = 0; game.mult = 1; game.over = ''; game.msg = ''; game.msgT = 0;
    player.p = [0, 0, 0]; player.v = [0, 0, 0]; player.yaw = 0; player.speed = genre === 'runner' ? SPEED : 0; player.vy = 0;
    player.hp = maxHp; player.inv = 0; player.boost = 0; player.ground = true; player.lean = 0;
    if (genre === 'race' || genre === 'runner') player.p = genre === 'race' ? [trackR, groundY(trackR, 0), 0] : [0, groundY(0, 0), 0];
    else player.p = [0, groundY(0, 0), 0];

    if (duel) {
      ronde.nomor = 1; ronde.menangP = 0; ronde.menangF = 0; ronde.jeda = 0; ronde.pesan = '';
      foe.maxHp = foeMaxHp;
      resetRonde();
    } else if (genre === 'arena') {
      spawnWave();
    } else if (genre === 'runner') {
      // jumlah rintangan dibaca dari enemies.count (sudah dikalikan pengali kesulitan)
      var total = Math.max(6, Math.min(48, enemyCount || 26));
      for (var i = 0; i < total; i++) {
        var ox = rnd(-roadHalf + 1.5, roadHalf - 1.5);
        var oz = 22 + (i * runWrap) / total + rnd(0, 3);
        var coin = Math.random() < 0.42;
        addActor(coin ? 'coin' : 'obs', [ox, groundY(ox, oz) + (coin ? 1.1 : 0), oz], coin ? { r: 0.8 } : { r: 1.5, w: rnd(1.6, 3.4), h: rnd(1.2, 2.6) });
      }
      if (powerups) for (var rp = 0; rp < 4; rp++) {
        var rz = 40 + (rp * runWrap) / 4 + rnd(0, 6);
        pads.push({ p: [rnd(-roadHalf + 2, roadHalf - 2), groundY(0, rz) + 0.2, rz], ttl: 0 });
      }
    } else if (platform) {
      bangunLintasan();
      tebarPijakan();
      var awal = pijakan[0];
      player.p = [awal.x, awal.y + 0.9, awal.z];
      player.yaw = 0;
    } else if (genre === 'race') {
      for (var c = 0; c < 10; c++) {
        var ca = (c / 10) * Math.PI * 2;
        var cx = Math.cos(ca) * trackR, cz = Math.sin(ca) * trackR;
        checkpoints.push({ p: [cx, groundY(cx, cz) + 3.2, cz], r: ca, done: false, i: c });
      }
      var rambu = Math.max(0, Math.min(48, enemyCount || 26));
      for (var o = 0; o < rambu; o++) {
        var oa = Math.random() * Math.PI * 2;
        var off = rnd(-roadHalf * 0.7, roadHalf * 0.7);
        var rad2 = trackR + off * 0.2;
        var ox2 = Math.cos(oa) * rad2 - Math.sin(oa) * off, oz2 = Math.sin(oa) * rad2 + Math.cos(oa) * off;
        addActor('cone', [ox2, groundY(ox2, oz2) + 0.6, oz2], { r: 0.9 });
      }
      if (powerups) for (var pd = 0; pd < 6; pd++) {
        var pa = (pd / 6) * Math.PI * 2 + 0.3;
        var px2 = Math.cos(pa) * trackR, pz2 = Math.sin(pa) * trackR;
        pads.push({ p: [px2, groundY(px2, pz2) + 0.2, pz2], ttl: 0 });
      }
    } else {
      for (var g = 0; g < game.goal; g++) {
        var gp = scatter(R * 0.2, R * 0.95);
        addActor('gem', gp, { r: 1.1 });
      }
      for (var e = 0; e < Math.min(enemyCount, 10); e++) {
        var ep = scatter(R * 0.3, R * 0.9);
        addActor('drone', ep, { r: 1.2, hp: enemyHp, fly: 2.6 + Math.random() * 2 });
      }
      if (powerups) for (var hh = 0; hh < 4; hh++) {
        var hp2 = scatter(R * 0.25, R * 0.9);
        addActor('heart', hp2, { r: 1 });
      }
    }
    syncHud();
  }

  function spawnWave() {
    game.wave++;
    var n = Math.min(18, 3 + game.wave * 2 + Math.floor(enemyCount / 6));
    for (var i = 0; i < n; i++) {
      var sp = scatter(R * 0.45, R * 0.92);
      var kind = Math.random() < 0.45 ? 'crawler' : 'drone';
      addActor(kind, sp, { r: kind === 'drone' ? 1.3 : 1.5, hp: enemyHp + Math.floor(game.wave / 3), fly: kind === 'drone' ? 2 + Math.random() * 3 : 0 });
    }
    if (powerups) {
      var hs = scatter(R * 0.3, R * 0.7);
      addActor('heart', hs, { r: 1 });
    }
    game.msg = 'Gelombang ' + game.wave;
    game.msgT = 2.2;
  }

  // ---------------------------------------------------------------- duel 1 lawan 1
  function tanahDuel(x: number) { return groundY(clamp(x, -batasPanggung, batasPanggung), 0); }

  /** Semua petarung dimulai pada jarak pukul: tidak ada yang dapat "gratis" satu pukulan di awal ronde. */
  function resetRonde() {
    var f: any = [pet, foe];
    for (var i = 0; i < 2; i++) {
      var b = f[i];
      b.x = i === 0 ? -2.8 : 2.8; b.y = 0; b.vy = 0; b.vx = 0; b.dorong = 0;
      b.atk = ''; b.atkT = 0; b.cd = 0; b.stun = 0; b.guard = false; b.flash = 0; b.sudah = false; b.roboh = 0; b.jalan = 0;
      b.facing = i === 0 ? 1 : -1;
    }
    pet.hp = maxHp; pet.maxHp = maxHp; pet.meter = 0; pet.combo = 0; pet.comboT = 0; pet.xlama = pet.x;
    foe.hp = foe.maxHp || foeMaxHp; foe.maxHp = foeMaxHp; foe.rencana = 'dekat'; foe.pikir = 0.4; foe.gerak = 0; foe.tahan = 0; foe.serangBeruntun = 0;
    player.hp = maxHp; player.p = [pet.x, tanahDuel(pet.x) + 0.9, 0]; player.yaw = 0; player.speed = 0;
    game.time = 0; game.combo = 0; game.mult = 1;
    ronde.beku = 1.15; ronde.jeda = 0;
    game.msg = 'RONDE ' + ronde.nomor; game.msgT = 1.15;
    syncHud();
  }

  function mulaiSerang(b: any, jenis: string) {
    if (b.atk || b.cd > 0 || b.stun > 0 || b.roboh > 0 || ronde.beku > 0 || ronde.jeda > 0) return false;
    var s = SERANG[jenis];
    if (jenis === 'khusus') { if (b.meter < 100) return false; b.meter = 0; }
    b.atk = jenis; b.atkT = 0; b.sudah = false;
    b.cd = s.mulai + s.aktif + s.pulih;
    if (jenis === 'pukul') blip(320, 190, 0.07, 'square', 0.05);
    else if (jenis === 'tendang') blip(230, 130, 0.11, 'square', 0.06);
    else { blip(170, 940, 0.4, 'saw', 0.13); cam.shake = Math.min(1.5, cam.shake + 0.7); }
    return true;
  }

  /** Ujung serangan terpanjang masih di depan dada lawan, dan tingginya sejajar. */
  function terjangkau(p: any, l: any, jangkaun: number) {
    var dx = (l.x - p.x) * p.facing;
    return dx > 0.3 && dx < jangkaun && Math.abs(l.y - p.y) < 1.6 && l.roboh <= 0;
  }

  function hantam(p: any, l: any, jenis: string) {
    var s = SERANG[jenis];
    var faceLawan = (p.x - l.x) * l.facing > 0;
    var bertahan = l.guard && l.stun <= 0 && l.roboh <= 0 && faceLawan;
    var luka = bertahan ? Math.max(1, Math.round(s.dmg * 0.22)) : s.dmg;
    l.hp = Math.max(0, l.hp - luka);
    l.flash = 0.16;
    l.dorong = p.facing * (bertahan ? 2.4 : jenis === 'khusus' ? 10 : jenis === 'tendang' ? 6 : 3.6);
    if (!bertahan) {
      l.stun = s.stunned;
      // Hanya serangan yang masih di startup yang buyar. Yang sudah melaju tetap mendarat (trade),
      // kalau tidak, setiap pukulan yang masuk menghapus pukulan balasan dan Duel jadi tak dimenangkan.
      if (l.atk && l.atkT < SERANG[l.atk].mulai) { l.atk = ''; l.atkT = 0; }
    }
    var olehPemain = p === pet;
    var titik = [(p.x + l.x) / 2 + p.facing * 0.35, tanahDuel(l.x) + l.y + 1.4, 0];
    burst(titik[0], titik[1], titik[2], bertahan ? 8 : jenis === 'khusus' ? 44 : 18, bertahan ? [0.55, 0.75, 1] : jenis === 'khusus' ? [1, 0.45, 0.85] : [1, 0.85, 0.35], bertahan ? 4 : 9, 0.5);
    noiseHit(bertahan ? 0.1 : 0.28, bertahan ? 620 : 900, bertahan ? 0.25 : 0.45);
    p.meter = clamp(p.meter + (bertahan ? 4 : s.meter), 0, 100);
    l.meter = clamp((l.meter || 0) + (bertahan ? 7 : 9), 0, 100);
    cam.shake = Math.min(1.6, cam.shake + (bertahan ? 0.2 : jenis === 'khusus' ? 1.1 : 0.55));
    if (olehPemain) {
      if (bertahan) { game.msg = 'DIBLOK'; game.msgT = 0.7; }
      else {
        pet.combo++; pet.comboT = 1.6; game.combo = pet.combo;
        game.mult = clamp(1 + Math.floor(pet.combo / 3), 1, 6);
        addScore(luka * 12);
        if (jenis === 'khusus') { game.msg = namaJurus.toUpperCase() + '!'; game.msgT = 1.2; }
        else if (pet.combo >= 3) { game.msg = 'KOMBO x' + pet.combo; game.msgT = 0.9; }
      }
    } else {
      pet.combo = 0; game.combo = 0; game.mult = 1;
      if (bertahan) { game.msg = 'DIBLOK!'; game.msgT = 0.7; blip(700, 500, 0.08, 'square', 0.06); }
    }
    if (l.hp <= 0) { l.roboh = 1; akhirRonde(olehPemain ? 'pemain' : 'lawan', jenis === 'khusus' ? 'KO JURUS!' : 'KO!'); }
    syncHud();
  }

  function akhirRonde(pemenang: string, label: string) {
    if (ronde.jeda > 0 || ronde.beku > 0 || game.state !== 'main') return;
    if (pemenang === 'pemain') ronde.menangP++; else if (pemenang === 'lawan') ronde.menangF++;
    game.msg = label; game.msgT = 1.7;
    blip(pemenang === 'pemain' ? 520 : 300, pemenang === 'pemain' ? 1000 : 110, 0.5, 'sine', 0.15);
    syncHud();
    if (ronde.menangP >= game.goal) { end(true, 'Menang ronde ' + ronde.menangP + '-' + ronde.menangF + ' · ' + label); return; }
    if (ronde.menangF >= game.goal) { end(false, 'Kalah ' + ronde.menangF + '-' + ronde.menangP + ' · ' + label + ' (ronde dimenangkan lawan)'); return; }
    ronde.jeda = 1.8;
  }

  /**
   * Lawan AI: mesin keputusan sederhana (dekat / serang / blok / mundur) dengan jeda pikir yang
   * dipotong diffK. Setelah tiga serangan beruntun ia mundur sendiri — celah itu yang membuat duel
   * bisa dimenangkan, bukan kalah oleh mesin yang sempurna membaca input.
   */
  function otakLawan(dt: number) {
    foe.gerak = 0;
    if (foe.roboh > 0 || pet.roboh > 0) { foe.guard = false; return; }
    var jarak = Math.abs(foe.x - pet.x);
    var kePemain = pet.x > foe.x ? 1 : -1;
    foe.pikir -= dt;
    foe.jeda = Math.max(0, foe.jeda - dt);
    if (foe.pikir <= 0) {
      foe.pikir = rnd(0.16, 0.44) / diffK;
      var r = Math.random();
      if (foe.serangBeruntun >= 3) { foe.rencana = 'mundur'; foe.serangBeruntun = 0; foe.tahan = rnd(0.45, 0.95) / diffK; }
      else if (pet.atk && jarak < 3.3 && r < 0.26 + 0.16 * diffK) foe.rencana = 'blok';
      else if (jarak > SERANG.tendang.jangkaun - 0.2) foe.rencana = r < 0.88 ? 'dekat' : 'mundur';
      else {
        var berani = 0.4 + 0.18 * diffK;
        foe.rencana = r < berani ? 'serang' : r < berani + 0.24 ? 'blok' : 'mundur';
      }
    }
    if (foe.rencana === 'blok') {
      foe.guard = true;
      foe.tahan -= dt;
      if (foe.tahan <= 0) { foe.rencana = 'serang'; foe.pikir = 0.05; }
      return;
    }
    foe.guard = false;
    if (foe.rencana === 'dekat') foe.gerak = kePemain;
    else if (foe.rencana === 'mundur') {
      foe.gerak = -kePemain;
      foe.tahan -= dt;
      if (foe.tahan <= 0) { foe.rencana = 'dekat'; foe.pikir = 0.05; }
    } else if (foe.rencana === 'serang') {
      // jeda setelah menyerang: tiap serangan membuka celah yang bisa dihukum pemain,
      // tanpa itu lawan membatalkan setiap pukulan yang baru dimulai.
      if (foe.jeda <= 0 && foe.cd <= 0 && !foe.atk && jarak <= SERANG.pukul.jangkaun) {
        mulaiSerang(foe, Math.random() < 0.55 ? 'pukul' : 'tendang');
        foe.serangBeruntun++;
        foe.jeda = rnd(0.62, 1.05) / diffK;
      } else if (foe.jeda <= 0 && foe.cd <= 0 && !foe.atk && jarak <= SERANG.tendang.jangkaun && Math.random() < 0.5) {
        mulaiSerang(foe, 'tendang');
        foe.serangBeruntun++;
        foe.jeda = rnd(0.62, 1.05) / diffK;
      } else foe.gerak = kePemain;
    }
  }

  function langkahPetarung(b: any, dt: number, gerak: number, cepat: number) {
    if (b.stun > 0) { b.stun -= dt; gerak = 0; }
    if (b.cd > 0) b.cd -= dt;
    if (b.flash > 0) b.flash -= dt;
    if (b.roboh > 0) { b.roboh += dt; gerak = 0; }
    var kelajuan = cepat * (b.atk ? 0.22 : b.guard ? 0.35 : 1);
    b.gerak = gerak;
    b.x += gerak * kelajuan * dt;
    b.x += b.dorong * dt;
    b.dorong *= Math.pow(0.0016, dt);
    b.x = clamp(b.x, -batasPanggung, batasPanggung);
    b.jalan += Math.abs(gerak) * dt * 2.4;
    b.vy -= 24 * dt;
    b.y += b.vy * dt;
    if (b.y <= 0) { b.y = 0; b.vy = 0; }
    if (b.atk) {
      var s = SERANG[b.atk];
      b.atkT += dt;
      if (!b.sudah && b.atkT >= s.mulai) {
        b.sudah = true;
        var lain = b === pet ? foe : pet;
        if (terjangkau(b, lain, s.jangkaun)) hantam(b, lain, b.atk);
      }
      if (b.atkT > s.mulai + s.aktif + s.pulih) { b.atk = ''; b.atkT = 0; }
    }
  }

  function stepDuel(dt: number) {
    // langkah umum (getaran kamera, pesan yang memudar) dikerjakan step() untuk genre lain
    cam.shake = Math.max(0, cam.shake - dt * 2.2);
    if (game.msgT > 0) game.msgT -= dt; else game.msg = '';
    if (ronde.jeda > 0) {
      ronde.jeda -= dt;
      langkahPetarung(pet, dt, 0, SPEED);
      langkahPetarung(foe, dt, 0, enemySpeed);
      if (ronde.jeda <= 0) { ronde.nomor++; resetRonde(); }
      sinkronPemain();
      return;
    }
    if (ronde.beku > 0) { ronde.beku -= dt; sinkronPemain(); return; }

    game.time += dt;
    if (pet.comboT > 0) { pet.comboT -= dt; if (pet.comboT <= 0) { pet.combo = 0; game.combo = 0; game.mult = 1; } }

    var ax = 0;
    if (keys.a || keys.arrowleft) ax -= 1;
    if (keys.d || keys.arrowright) ax += 1;
    if (stick.on) ax += stick.x;
    ax = clamp(ax, -1, 1);

    pet.facing = foe.x >= pet.x ? 1 : -1;
    foe.facing = -pet.facing;
    var mundur = ax * pet.facing < -0.3;
    pet.guard = !!(keys.s || keys.shift || mundur) && !pet.atk && pet.stun <= 0 && pet.roboh <= 0;
    var gerak = pet.guard ? 0 : ax;
    if ((keys.w || keys.arrowup) && pet.y <= 0 && !pet.atk) pet.vy = 8.4;
    if (keys.j) mulaiSerang(pet, 'pukul');
    if (keys.k) mulaiSerang(pet, 'tendang');
    if (keys[' '] || fireHeld) { if (pet.meter >= 100) mulaiSerang(pet, 'khusus'); else if (pet.y <= 0 && !pet.atk) pet.vy = 8.4; }

    otakLawan(dt);
    langkahPetarung(pet, dt, gerak, SPEED);
    langkahPetarung(foe, dt, foe.gerak, kelajuanLawan);

    // kedua badan tidak boleh saling menembus
    var jarak = foe.x - pet.x;
    if (Math.abs(jarak) < 1.15) {
      var geser = (1.15 - Math.abs(jarak)) / 2 * (jarak >= 0 ? 1 : -1);
      pet.x -= geser; foe.x += geser;
      pet.x = clamp(pet.x, -batasPanggung, batasPanggung);
      foe.x = clamp(foe.x, -batasPanggung, batasPanggung);
    }

    if (game.limit > 0 && game.time >= game.limit && pet.roboh <= 0 && foe.roboh <= 0) {
      akhirRonde(pet.hp > foe.hp ? 'pemain' : foe.hp > pet.hp ? 'lawan' : 'seri', 'Waktu ronde habis.');
    }
    if (Math.random() < 0.2) syncHud();
    sinkronPemain();
  }

  /** Mesin lain (kamera, partikel, HUD, state) membaca posisi dari `player`, jadi ditiru di sini. */
  function sinkronPemain() {
    player.speed = Math.abs(pet.x - pet.xlama) * 60;
    pet.xlama = pet.x;
    player.p[0] = pet.x;
    player.p[1] = tanahDuel(pet.x) + pet.y + 0.9;
    player.p[2] = 0;
    player.hp = pet.hp;
    player.yaw = pet.facing > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  // ---------------------------------------------------------------- input
  var keys: any = {}, stick = { x: 0, y: 0, on: false }, look = { x: 0, y: 0 }, fireHeld = false, touch = 'ontouchstart' in window;
  function key(e: KeyboardEvent, down: boolean) {
    var k = e.key.toLowerCase();
    keys[k] = down;
    if (down && (k === ' ' || k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright')) e.preventDefault();
    if (down && k === 'p') togglePause();
    if (down && k === 'r') { reset(); game.state = 'main'; }
    if (down && k === 'm') toggleMute();
    if (down && k === 'enter' && game.state !== 'main') startGame();
    if (down && k === ' ') fireHeld = true;
    if (!down && k === ' ') fireHeld = false;
  }
  window.addEventListener('keydown', function (e) { key(e, true); audioInit(); });
  window.addEventListener('keyup', function (e) { key(e, false); });
  var drag: any = { x: 0, y: 0, on: false, moved: 0 };
  canvas.addEventListener('mousedown', function (e: MouseEvent) { audioInit(); if (genre === 'arena') fireHeld = true; drag = { x: e.clientX, y: e.clientY, on: true, moved: 0 }; });
  window.addEventListener('mouseup', function () { fireHeld = false; drag.on = false; });
  window.addEventListener('mousemove', function (e: MouseEvent) {
    if (!drag.on) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    look.x += dx * 0.005;
    look.y = clamp(look.y + dy * 0.002, -0.5, 0.6);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  canvas.addEventListener('wheel', function (e: WheelEvent) { e.preventDefault(); cam.dist = clamp(cam.dist + (e.deltaY > 0 ? 1 : -1), 4, 26); }, { passive: false });

  function bindStick(el: any, cb: (x: number, y: number, active: boolean) => void) {
    var rect = { left: 0, top: 0, width: 1 };
    function move(cx: number, cy: number) {
      var dx = (cx - rect.left - rect.width / 2) / (rect.width / 2);
      var dy = (cy - rect.top - rect.width / 2) / (rect.width / 2);
      var l = Math.sqrt(dx * dx + dy * dy) || 1;
      if (l > 1) { dx /= l; dy /= l; }
      cb(clamp(dx, -1, 1), clamp(dy, -1, 1), true);
      el.knob.style.transform = 'translate(' + dx * 38 + 'px,' + dy * 38 + 'px)';
    }
    el.pad.addEventListener('touchstart', function (e: any) { rect = el.pad.getBoundingClientRect(); audioInit(); move(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); }, { passive: false });
    el.pad.addEventListener('touchmove', function (e: any) { move(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); }, { passive: false });
    el.pad.addEventListener('touchend', function () { el.knob.style.transform = 'translate(0,0)'; cb(0, 0, false); });
  }
  function bindBtn(el: any, down: () => void, up?: () => void) {
    el.addEventListener('touchstart', function (e: any) { audioInit(); down(); e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', function (e: any) { if (up) up(); e.preventDefault(); }, { passive: false });
    el.addEventListener('mousedown', function (e: any) { audioInit(); down(); setTimeout(function () { if (up) up(); }, 180); e.preventDefault(); });
  }

  // ---------------------------------------------------------------- HUD
  var host: any = canvas.parentNode || document.body;
  function div(css: string, html?: string) {
    var d = document.createElement('div');
    d.style.cssText = css;
    d.innerHTML = html || '';
    host.appendChild(d);
    return d;
  }
  var hudTop = div('position:absolute;left:0;top:0;right:0;display:flex;gap:10px;padding:10px 12px;align-items:flex-start;pointer-events:none;font:600 13px/1.35 system-ui;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.7)');
  var hudScore = div('position:absolute;right:12px;top:10px;text-align:right;font:800 26px/1 system-ui;color:#fff;text-shadow:0 2px 12px rgba(0,0,0,.8);pointer-events:none');
  var hudHp = div('position:absolute;left:12px;top:44px;display:flex;gap:4px;pointer-events:none');
  var hudMsg = div('position:absolute;left:0;right:0;top:32%;text-align:center;font:800 clamp(22px,5vw,46px)/1.1 system-ui;color:#fff;text-shadow:0 4px 24px rgba(0,0,0,.9);pointer-events:none');
  var hudHint = div('position:absolute;left:0;right:0;bottom:8px;text-align:center;font:600 11px/1.4 system-ui;color:rgba(255,255,255,.75);text-shadow:0 1px 6px #000;pointer-events:none;padding:0 12px');
  var hudStat = div('position:absolute;right:12px;top:46px;text-align:right;font:700 12px/1.5 system-ui;color:rgba(255,255,255,.85);pointer-events:none');
  // HUD duel: dua bilah nyawa berhadapan + nama + pip ronde + pewaktu + meter jurus khusus.
  var hudDuel = duel ? div('position:absolute;left:0;right:0;top:0;padding:34px 12px 0;display:none;pointer-events:none;font:700 10px/1.2 system-ui;color:#fff;text-shadow:0 1px 6px #000') : null;
  var db: any = {};
  if (duel && hudDuel) {
    var baris = div('display:flex;gap:8px;align-items:flex-start');
    var kolomP = div('flex:1;min-width:0');
    var etikP = div('display:flex;justify-content:space-between;margin-bottom:3px;letter-spacing:.04em');
    db.namaP = div('opacity:.95', String(spec.player && spec.player.name || 'Pemain'));
    db.pipP = div('opacity:.8', '');
    etikP.appendChild(db.namaP); etikP.appendChild(db.pipP);
    db.bilahP = div('height:12px;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.45);border-radius:3px;overflow:hidden');
    db.isiP = div('height:100%;width:100%;background:linear-gradient(90deg,#22d3ee,#a5f3fc);transition:width .08s linear');
    db.bilahP.appendChild(db.isiP);
    kolomP.appendChild(etikP); kolomP.appendChild(db.bilahP);
    var kolomF = div('flex:1;min-width:0');
    var etikF = div('display:flex;justify-content:space-between;margin-bottom:3px;letter-spacing:.04em');
    db.pipF = div('opacity:.8', '');
    db.namaF = div('opacity:.95', namaLawan);
    etikF.appendChild(db.pipF); etikF.appendChild(db.namaF);
    db.bilahF = div('height:12px;display:flex;justify-content:flex-end;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.45);border-radius:3px;overflow:hidden');
    db.isiF = div('height:100%;width:100%;background:linear-gradient(270deg,#a855f7,#f0abfc);transition:width .08s linear');
    db.bilahF.appendChild(db.isiF);
    kolomF.appendChild(etikF); kolomF.appendChild(db.bilahF);
    db.waktu = div('width:58px;text-align:center;font:800 20px/1.1 system-ui;flex:0 0 auto');
    baris.appendChild(kolomP); baris.appendChild(db.waktu); baris.appendChild(kolomF);
    hudDuel.appendChild(baris);
    var baris2 = div('display:flex;justify-content:space-between;align-items:center;margin-top:5px');
    var meterWrap = div('display:flex;align-items:center;gap:5px');
    meterWrap.appendChild(div('opacity:.7', 'KHUSUS'));
    var meterBg = div('width:110px;height:6px;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.3);border-radius:3px;overflow:hidden');
    db.meter = div('height:100%;width:0%;background:linear-gradient(90deg,#f59e0b,#fde047)');
    meterBg.appendChild(db.meter);
    meterWrap.appendChild(meterBg);
    db.kombo = div('opacity:.9;font-weight:800');
    baris2.appendChild(meterWrap); baris2.appendChild(db.kombo);
    hudDuel.appendChild(baris2);
  }
  // Kompas sasaran: tanpa penunjuk ini, kristal di dunia 120 m praktis tak ditemukan.
  var hudCompass = div('position:absolute;left:50%;top:10px;transform:translateX(-50%);width:56px;height:56px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(6,10,20,.4);color:#fff;text-align:center;pointer-events:none;display:none', '<i style="display:block;font-style:normal;font-size:17px;line-height:30px;color:#7dd3fc">▲</i><b style="display:block;font-size:9px;font-weight:700;opacity:.85;margin-top:-4px">—</b>');
  var cmpNeedle = hudCompass.firstChild as any;
  var cmpTxt = cmpNeedle ? (cmpNeedle.nextSibling as any) : null;
  var overlay = div('position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:radial-gradient(ellipse at center,rgba(6,8,16,.55),rgba(4,6,12,.92));color:#fff;font-family:system-ui;text-align:center;padding:20px');
  var bar = div('position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,#22d3ee,#f472b6);width:0%;pointer-events:none');

  function btnStyle(extra: string) {
    return 'pointer-events:auto;cursor:pointer;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.1);color:#fff;border-radius:12px;padding:10px 14px;font:700 13px system-ui;backdrop-filter:blur(6px);' + (extra || '');
  }
  var bigBtn = div(btnStyle('font-size:16px;padding:14px 26px;border-radius:16px;background:linear-gradient(135deg,#22d3ee,#6366f1);border:0'), '▶ MAIN');
  overlay.appendChild(div('font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:rgba(255,255,255,.6);font-weight:700', String(spec.title || 'SUPERAI 3D')));
  overlay.appendChild(div('font-size:clamp(20px,4.4vw,34px);font-weight:800;max-width:520px', String(spec.objective || 'Selesaikan target sebelum habis waktu')));
  var ctrlLine = genre === 'race'
    ? 'W/S gas-rem · A/D atau ←/→ kemudi · SPASI nitro · SHIFT selip · seret mouse untuk kamera'
    : genre === 'runner'
      ? 'A/D atau ←/→ geser lajur · SPASI lompat · SHIFT lari kencang'
      : genre === 'arena'
        ? 'WASD gerak · SPASI tembak · SHIFT dorong · seret mouse putar kamera'
        : duel
          ? 'A/D maju-mundur · J pukul · K tendang · S blok · W lompat · SPASI jurus khusus saat meter penuh'
          : platform
            ? 'WASD gerak · SPASI lompat antar papan · SHIFT dorong · papan putih = tujuan berikutnya · gerbang terbuka setelah koin cukup'
            : 'WASD gerak · SPASI lompat/deteksi · SHIFT lari · seret mouse putar kamera';
  overlay.appendChild(div('font-size:12px;color:rgba(255,255,255,.7);max-width:520px;line-height:1.6', ctrlLine + '<br>P jeda · R ulang · M bisukan'));
  overlay.appendChild(bigBtn);
  var overlaySub = div('font-size:12px;color:rgba(255,255,255,.65);max-width:460px', 'Tekan tombol di atas atau ENTER untuk mulai.');
  overlay.appendChild(overlaySub);

  var touchWrap = div('position:absolute;left:0;right:0;bottom:0;height:170px;pointer-events:none;display:' + (touch ? 'block' : 'none'));
  var padEl = document.createElement('div');
  padEl.style.cssText = 'position:absolute;left:16px;bottom:16px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);pointer-events:auto;touch-action:none';
  padEl.innerHTML = '<div style="position:absolute;left:50%;top:50%;margin:-26px 0 0 -26px;width:52px;height:52px;border-radius:50%;background:rgba(255,255,255,.35);transition:transform .05s"></div>';
  touchWrap.appendChild(padEl);
  var knob = padEl.firstChild as any;
  var btnA = document.createElement('div');
  btnA.style.cssText = btnStyle('position:absolute;right:20px;bottom:20px;width:78px;height:78px;border-radius:50%;font-size:15px;background:rgba(34,211,238,.35);display:flex;align-items:center;justify-content:center;touch-action:none');
  btnA.textContent = duel ? 'PUKUL' : genre === 'arena' ? 'TEMBAK' : genre === 'race' ? 'NITRO' : 'LOMPAT';
  touchWrap.appendChild(btnA);
  var btnB = document.createElement('div');
  btnB.style.cssText = btnStyle('position:absolute;right:110px;bottom:44px;width:60px;height:60px;border-radius:50%;font-size:12px;background:rgba(244,114,182,.3);display:flex;align-items:center;justify-content:center;touch-action:none');
  btnB.textContent = duel ? 'TENDANG' : genre === 'race' ? 'SELIP' : 'DORONG';
  touchWrap.appendChild(btnB);
  var btnC = document.createElement('div');
  btnC.style.cssText = btnStyle('position:absolute;right:118px;bottom:112px;width:54px;height:54px;border-radius:50%;font-size:11px;background:rgba(250,204,21,.32);display:none;align-items:center;justify-content:center;touch-action:none');
  btnC.textContent = 'JURUS';
  touchWrap.appendChild(btnC);
  if (duel) btnC.style.display = 'flex';
  bindStick({ pad: padEl, knob: knob }, function (x: number, y: number, on: boolean) { stick.x = x; stick.y = y; stick.on = on; if (on && duel && y < -0.55) keys.w = true; });
  bindBtn(btnA, function () { if (duel) { keys.j = true; } else fireHeld = true; }, function () { if (duel) { keys.j = false; } else fireHeld = false; });
  bindBtn(btnB, function () { if (duel) { keys.k = true; } else keys.shift = true; }, function () { if (duel) { keys.k = false; } else keys.shift = false; });
  bindBtn(btnC, function () { keys[' '] = true; fireHeld = true; }, function () { keys[' '] = false; fireHeld = false; });

  var ctlBar = div('position:absolute;right:12px;bottom:12px;display:flex;gap:6px;align-items:center;pointer-events:none');
  var btnPause = div(btnStyle('padding:7px 10px;font-size:12px'), 'Jeda');
  var btnRestart = div(btnStyle('padding:7px 10px;font-size:12px'), 'Ulang');
  var btnQ = div(btnStyle('padding:7px 10px;font-size:12px'), 'Mutu: Sedang');
  var btnSound = div(btnStyle('padding:7px 10px;font-size:12px'), 'Suara: ON');
  var btnFull = div(btnStyle('padding:7px 10px;font-size:12px'), 'Layar penuh');
  ctlBar.appendChild(btnPause); ctlBar.appendChild(btnRestart); ctlBar.appendChild(btnQ); ctlBar.appendChild(btnSound); ctlBar.appendChild(btnFull);

  function hideOverlay() { overlay.style.display = 'none'; }
  function showOverlay(title: string, sub: string) {
    overlay.style.display = 'flex';
    bigBtn.textContent = title;
    overlaySub.textContent = sub;
  }
  function startGame() {
    audioInit();
    if (AC && AC.state === 'suspended') AC.resume();
    if (game.state === 'siap' || game.state === 'menang' || game.state === 'kalah') reset();
    game.state = 'main';
    hideOverlay();
    blip(440, 880, 0.16, 'sine', 0.12);
    syncHud();
  }
  function togglePause() {
    if (game.state === 'main') { game.state = 'jeda'; showOverlay('Lanjut', 'Permainan dijeda.'); }
    else if (game.state === 'jeda') { game.state = 'main'; hideOverlay(); }
    syncHud();
  }
  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    btnSound.textContent = 'Suara: ' + (muted ? 'OFF' : 'ON');
  }
  bigBtn.addEventListener('click', startGame);
  btnPause.addEventListener('click', function () { if (game.state === 'siap' || game.state === 'menang' || game.state === 'kalah') startGame(); else togglePause(); });
  btnRestart.addEventListener('click', function () { reset(); startGame(); });
  btnSound.addEventListener('click', toggleMute);
  btnFull.addEventListener('click', function () {
    var el: any = host;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen();
  });
  var QL = ['rendah', 'sedang', 'tinggi'];
  btnQ.addEventListener('click', function () {
    var i = (QL.indexOf(quality) + 1) % 3;
    setQuality(QL[i]);
  });
  function setQuality(q: string) {
    quality = QUALITY[q] ? q : 'sedang';
    btnQ.textContent = 'Mutu: ' + quality.charAt(0).toUpperCase() + quality.slice(1);
    resize();
  }

  function syncHud() {
    hudTop.innerHTML = '<span style="opacity:.85">' + String(spec.title || 'GAME') + '</span>';
    if (duel) hudHp.style.display = 'none';
    if (!duel) {
      hudHp.innerHTML = '';
      for (var i = 0; i < maxHp; i++) {
        var on = i < Math.ceil(player.hp);
        hudHp.innerHTML += '<i style="display:block;width:16px;height:16px;border-radius:4px;transform:rotate(45deg);background:' + (on ? 'linear-gradient(135deg,#f43f5e,#fb923c)' : 'rgba(255,255,255,.14)') + ';border:1px solid rgba(255,255,255,.3)"></i>';
      }
    }
    var st = '';
    if (genre === 'arena') st = 'Gelombang ' + game.wave + ' · musuh ' + countKind('drone') + countKind('crawler') + '<br>Multiplikator x' + game.mult;
    else if (genre === 'runner') st = 'Jarak ' + Math.floor(game.score / 10) + ' m<br>Koin ' + game.coins;
    else if (genre === 'race') st = 'Putaran ' + (game.laps + 1) + '/' + game.goal + '<br>Checkpoint ' + game.cp + '/10' + (game.limit ? '<br>Sisa ' + Math.max(0, Math.ceil(game.limit - game.time)) + ' dtk' : '');
    else if (duel) st = 'Ronde ' + ronde.nomor + ' · menang ' + ronde.menangP + '-' + ronde.menangF + '<br>Target ' + game.goal + ' ronde';
    else if (platform) st = 'Pijakan ' + (pijakAktif + 1) + '/' + pfPetak + '<br>Koin ' + game.coins + '/' + game.goal + (pfKunci ? ' · gerbang terkunci' : ' · gerbang terbuka') + (game.limit ? '<br>Sisa ' + Math.max(0, Math.ceil(game.limit - game.time)) + ' dtk' : '');
    else st = 'Kristal ' + game.coins + '/' + game.goal + (game.limit ? '<br>Sisa ' + Math.max(0, Math.ceil(game.limit - game.time)) + ' dtk' : '');
    hudStat.innerHTML = st;
    hudScore.innerHTML = Math.floor(game.score) + (game.best ? '<br><span style="font-size:11px;opacity:.7">terbaik ' + Math.floor(game.best) + '</span>' : '');
    var speedPct = clamp(Math.abs(player.speed) / (SPEED * 1.6), 0, 1);
    if (duel && hudDuel) {
      hudDuel.style.display = 'block';
      var sisa = Math.max(0, Math.ceil(game.limit - game.time));
      db.waktu.textContent = String(sisa);
      db.waktu.style.color = game.limit > 0 && sisa <= 10 ? '#fca5a5' : '#fff';
      var hpP = clamp(pet.hp / Math.max(1, maxHp), 0, 1);
      var hpF = clamp(foe.hp / Math.max(1, foe.maxHp || foeMaxHp), 0, 1);
      db.isiP.style.width = (hpP * 100).toFixed(0) + '%';
      db.isiF.style.width = (hpF * 100).toFixed(0) + '%';
      db.isiP.style.background = hpP < 0.25 ? 'linear-gradient(90deg,#f59e0b,#fbbf24)' : 'linear-gradient(90deg,#22d3ee,#a5f3fc)';
      db.isiF.style.background = hpF < 0.25 ? 'linear-gradient(270deg,#f59e0b,#fbbf24)' : 'linear-gradient(270deg,#a855f7,#f0abfc)';
      db.pipP.textContent = pipRonde(ronde.menangP, game.goal);
      db.pipF.textContent = pipRonde(ronde.menangF, game.goal);
      db.meter.style.width = clamp(pet.meter, 0, 100).toFixed(0) + '%';
      db.meter.style.background = pet.meter >= 100 ? 'linear-gradient(90deg,#fde047,#fff7ae)' : 'linear-gradient(90deg,#f59e0b,#fde047)';
      db.kombo.textContent = game.combo > 1 ? 'KOMBO x' + game.combo : '';
      bar.style.width = clamp(pet.meter, 0, 100).toFixed(0) + '%';
    } else {
      bar.style.width = (speedPct * 100).toFixed(0) + '%';
    }
    if (hooks.onState) hooks.onState(publicState());
    if (window.parent && window.parent !== window) { try { window.parent.postMessage({ superaiGame: publicState() }, '*'); } catch (e) { /* iframe tanpa izin */ } }
  }
  /** Pip ronde: ● sudah dimenangkan, ○ masih kurang. */
  function pipRonde(menang: number, butuh: number) {
    var s = '';
    for (var i = 0; i < Math.max(1, Math.min(5, butuh)); i++) s += i < menang ? '●' : '○';
    return s;
  }
  /** Sasaran terdekat: kristal/heart (explore), checkpoint berikutnya (race), musuh (arena). */
  function targetPoint(): any {
    if (genre === 'race') return checkpoints.length ? checkpoints[game.cp % checkpoints.length] : null;
    if (platform) {
      if (game.coins >= game.goal) return gerbang;
      var bk: any = null, bd0 = 1e9;
      for (var ci = 0; ci < actors.length; ci++) {
        if (actors[ci].kind !== 'coin') continue;
        var dd = dist2(actors[ci].p, player.p);
        if (dd < bd0) { bd0 = dd; bk = actors[ci]; }
      }
      return bk;
    }
    var kinds = genre === 'explore' ? ['gem', 'heart'] : genre === 'arena' ? ['drone', 'crawler'] : [];
    var best: any = null, bd = 1e9;
    for (var i = 0; i < actors.length; i++) {
      var a = actors[i];
      if (kinds.indexOf(a.kind) < 0) continue;
      var d = dist2(a.p, player.p);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }
  /** Arah sasaran relatif hadap pemain: 0 = lurus ke depan, 90 = kanan. */
  function compass(): any {
    var t = targetPoint();
    if (!t || genre === 'runner') return null;
    var dx = t.p[0] - player.p[0], dz = t.p[2] - player.p[2];
    var deg = ((Math.atan2(dx, dz) - player.yaw) * 180 / Math.PI) % 360;
    return { deg: (deg + 360) % 360, dist: Math.sqrt(dx * dx + dz * dz) };
  }

  function publicState() {
    var cmp = compass();
    // sasaran = selisih dunia (dx, dz, jarak) menuju koin/gerbang berikutnya, dalam sumbu dunia supaya
    // penguji otomatis bisa menyetir tanpa menebak hadap pemain
    var arah: any = null;
    if (platform) {
      var tp = targetPoint();
      if (tp) arah = [Math.round((tp.p[0] - player.p[0]) * 10) / 10, Math.round((tp.p[2] - player.p[2]) * 10) / 10, Math.round(Math.sqrt(dist2(tp.p, player.p)) * 10) / 10];
    }
    return { genre: genre, state: game.state, score: Math.floor(game.score), best: Math.floor(game.best), kebal: Math.round(player.inv * 10) / 10, hp: Math.max(0, Math.ceil(player.hp)), maxHp: maxHp, wave: game.wave, lap: game.laps, cp: game.cp, coins: game.coins, goal: game.goal, time: Math.round(game.time * 10) / 10, fps: Math.round(fps), mult: game.mult, speed: Math.round(Math.abs(player.speed) * 3.6), obj: cmp ? [Math.round(cmp.deg), Math.round(cmp.dist)] : null, opp: duel ? Math.max(0, Math.ceil(foe.hp)) : null, oppMax: duel ? Math.round(foe.maxHp || foeMaxHp) : null, meter: duel ? Math.round(pet.meter) : null, round: duel ? ronde.nomor : null, wins: duel ? [ronde.menangP, ronde.menangF] : null, combo: duel ? game.combo : null, jarak: duel ? Math.round(Math.abs(foe.x - pet.x) * 100) / 100 : null, petak: platform ? pfPetak : null, pijak: platform ? pijakAktif + 1 : null, jatuh: platform ? pfJatuh : null, injak: platform ? pfInjak : null, kunci: platform ? pfKunci : null, tanah: platform ? !!player.ground : null, sasaran: arah };
  }

  // ---------------------------------------------------------------- langkah permainan
  function damage(n: number, why: string) {
    if (player.inv > 0 || game.state !== 'main') return;
    player.hp -= n;
    player.inv = 1.2;
    cam.shake = Math.min(1.4, cam.shake + 0.8);
    burst(player.p[0], player.p[1] + 1, player.p[2], 18, [1, 0.4, 0.25], 7, 0.6);
    noiseHit(0.35, 900, 0.5);
    game.mult = 1;
    game.combo = 0;
    game.msg = why;
    game.msgT = 1.4;
    if (player.hp <= 0) { player.hp = 0; end(false, 'PERMAINAN SELESAI'); }
    syncHud();
  }
  function addScore(n: number) {
    game.score += n * game.mult;
  }
  function end(win: boolean, label: string) {
    game.state = win ? 'menang' : 'kalah';
    game.over = label;
    if (game.score > game.best) {
      game.best = Math.floor(game.score);
      try { localStorage.setItem(storeKey, String(game.best)); } catch (e) { /* penyimpanan diblokir */ }
    }
    showOverlay(win ? 'MENANG — Main lagi' : 'Coba lagi', label + ' · skor ' + Math.floor(game.score) + ' · terbaik ' + Math.floor(game.best));
    blip(win ? 520 : 320, win ? 1040 : 90, 0.5, 'sine', 0.16);
    engineSet(0);
    syncHud();
  }
  function countKind(kind: string) {
    var n = 0;
    for (var i = 0; i < actors.length; i++) if (actors[i].kind === kind) n++;
    return n;
  }
  function shoot() {
    if (shootCd > 0 || game.state !== 'main') return;
    shootCd = genre === 'arena' ? 0.16 : 0.5;
    var f = [Math.sin(player.yaw), 0, Math.cos(player.yaw)];
    var mz = [player.p[0] + f[0] * 2.2, player.p[1] + 0.9, player.p[2] + f[2] * 2.2];
    bullets.push({ p: mz, v: [f[0] * 70, f[1] * 70 + (genre === 'arena' ? 2 : 0), f[2] * 70], ttl: 1.4, mine: true });
    burst(mz[0], mz[1], mz[2], 4, [1, 0.9, 0.4], 3, 0.35);
    blip(900, 240, 0.1, 'square', 0.07);
    player.v[0] -= f[0] * 1.5;
    player.v[2] -= f[2] * 1.5;
  }
  var shootCd = 0;

  function step(dt: number) {
    if (duel) { stepDuel(dt); return; }
    game.time += dt;
    shootCd = Math.max(0, shootCd - dt);
    player.inv = Math.max(0, player.inv - dt);
    cam.shake = Math.max(0, cam.shake - dt * 2.2);
    if (game.msgT > 0) game.msgT -= dt; else game.msg = '';
    if (game.comboT > 0) { game.comboT -= dt; if (game.comboT <= 0) game.mult = 1; }

    var ax = 0, az = 0;
    if (keys.a || keys.arrowleft) ax -= 1;
    if (keys.d || keys.arrowright) ax += 1;
    if (keys.w || keys.arrowup) az += 1;
    if (keys.s || keys.arrowdown) az -= 1;
    if (stick.on) { ax += stick.x; az -= stick.y; }
    ax = clamp(ax, -1, 1);
    az = clamp(az, -1, 1);
    // di arena, tombol tembak dan lompat dipisah: spasi/klik = menembak
    var wantJump = genre === 'arena' ? false : (keys[' '] || fireHeld);

    if (genre === 'arena') {
      var mv = SPEED * (keys.shift ? 1.5 : 1);
      player.v[0] = lerp(player.v[0], ax * mv, 1 - Math.pow(0.0015, dt));
      player.v[2] = lerp(player.v[2], az * mv, 1 - Math.pow(0.0015, dt));
      if (az !== 0 || ax !== 0) player.yaw = lerpAngle(player.yaw, Math.atan2(ax, az), 1 - Math.pow(0.0008, dt));
      if (keys[' '] || fireHeld) shoot();
      player.speed = Math.sqrt(player.v[0] * player.v[0] + player.v[2] * player.v[2]);
      if (player.speed > 4 && Math.random() < 0.4) spawnP(player.p[0] - Math.sin(player.yaw) * 1.4, player.p[1] + 0.4, player.p[2] - Math.cos(player.yaw) * 1.4, rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1), 0.4, 0.35, [accent[0], accent[1], accent[2]], -2, 1);
    } else if (genre === 'explore') {
      var mv2 = SPEED * (keys.shift ? 1.7 : 1);
      player.v[0] = lerp(player.v[0], ax * mv2, 1 - Math.pow(0.002, dt));
      player.v[2] = lerp(player.v[2], az * mv2, 1 - Math.pow(0.002, dt));
      if (ax || az) player.yaw = lerpAngle(player.yaw, Math.atan2(ax, az), 1 - Math.pow(0.001, dt));
      if (wantJump && player.ground) { player.vy = 10; player.ground = false; }
      player.speed = Math.sqrt(player.v[0] * player.v[0] + player.v[2] * player.v[2]);
      player.anim += player.speed * dt * 0.6;
      if (wantJump && player.ground) detectPulse();
    } else if (platform) {
      // kuasa kemudi di udara dipotong separuh: lompatan jadi lintasan yang harus diperhitungkan,
      // dan rumus pfLembung di atas (serta pfJangkau di kontrak) memakai angka yang sama
      var mvP = SPEED * (keys.shift ? 1.55 : 1) * (player.ground ? 1 : 0.5);
      player.v[0] = lerp(player.v[0], ax * mvP, 1 - Math.pow(0.0016, dt));
      player.v[2] = lerp(player.v[2], az * mvP, 1 - Math.pow(0.0016, dt));
      if (ax || az) player.yaw = lerpAngle(player.yaw, Math.atan2(ax, az), 1 - Math.pow(0.001, dt));
      if (wantJump && player.ground) {
        player.vy = pfLompat;
        player.ground = false;
        blip(430, 780, 0.12, 'sine', 0.06);
        burst(player.p[0], player.p[1] - 0.4, player.p[2], 9, [accent[0], accent[1], accent[2]], 3, 0.4);
      }
      player.speed = Math.sqrt(player.v[0] * player.v[0] + player.v[2] * player.v[2]);
      player.anim += player.speed * dt * 0.7;
    } else if (genre === 'runner') {
      var ramp = 1 + Math.min(1.4, game.score / 9000);
      var target = SPEED * ramp * (keys.shift ? 1.25 : 1) * (1 + player.boost * 0.6);
      player.speed = lerp(player.speed, target, 1 - Math.pow(0.02, dt));
      player.v[0] = lerp(player.v[0], ax * SPEED * 0.85, 1 - Math.pow(0.0025, dt));
      player.v[2] = player.speed;
      player.yaw = lerpAngle(player.yaw, clamp(ax, -1, 1) * 0.4, 1 - Math.pow(0.005, dt));
      if (wantJump && player.ground) { player.vy = 11.5; player.ground = false; blip(420, 780, 0.12, 'sine', 0.06); }
      player.anim += player.speed * dt * 0.75;
      for (var si = 0; si < 3; si++) spawnP(player.p[0] + rnd(-1, 1), player.p[1] + 0.1, player.p[2] - 2 - rnd(0, 3), 0, rnd(0.5, 1.5), -rnd(4, 9), 0.3, 0.3, [0.8, 0.85, 1], 0, 0.5);
    } else {
      // race
      var grip = onRoad(player.p[0], player.p[2]) ? 1 : 0.55;
      var top = SPEED * (1 + player.boost) * grip;
      if (az > 0) player.speed += 26 * dt * grip;
      else if (az < 0) player.speed -= 30 * dt;
      else player.speed *= Math.pow(0.55, dt);
      if (fireHeld && player.boost < 1) { player.boost = Math.min(1, player.boost + dt * 0.35); }
      player.boost = Math.max(0, player.boost - dt * 0.22);
      player.speed = clamp(player.speed, -SPEED * 0.35, top);
      var steerK = clamp(Math.abs(player.speed) / 12, 0, 1) * (keys.shift ? 1.7 : 1);
      player.yaw += ax * 1.9 * dt * steerK * (player.speed < 0 ? -1 : 1);
      player.lean = lerp(player.lean, -ax * 0.16 * steerK, 1 - Math.pow(0.004, dt));
      var dir = [Math.sin(player.yaw), 0, Math.cos(player.yaw)];
      player.v[0] = dir[0] * player.speed;
      player.v[2] = dir[2] * player.speed;
      if (Math.abs(ax) > 0.2 && Math.abs(player.speed) > 8 && (!onRoad(player.p[0], player.p[2]) || keys.shift)) {
        spawnP(player.p[0] - dir[0] * 1.6, player.p[1] + 0.15, player.p[2] - dir[2] * 1.6, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.5, 0.5, [0.75, 0.7, 0.62], -1, 0.6);
        noiseEngineSkid(dt);
      }
      if (player.boost > 0.05) {
        spawnP(player.p[0] - dir[0] * 2.2, player.p[1] + 0.4, player.p[2] - dir[2] * 2.2, -dir[0] * 8, rnd(0, 2), -dir[2] * 8, 0.35, 0.6, [1, 0.6, 0.2], -1, 1);
      }
      engineSet(clamp(Math.abs(player.speed) / (SPEED * 1.6), 0, 1));
    }

    // integrasi + tanah
    player.p[0] += player.v[0] * dt;
    player.p[2] += player.v[2] * dt;
    if (genre === 'runner' && player.p[2] > runWrap) {
      // gulung dunia ke belakang pemain: semua entitas digeser sama jauhnya, pemain kembali ke titik awal peta
      player.p[2] -= runWrap;
      for (var ai = 0; ai < actors.length; ai++) actors[ai].p[2] -= runWrap;
      for (var bi = 0; bi < bullets.length; bi++) bullets[bi].p[2] -= runWrap;
      for (var pi2 = 0; pi2 < parts.length; pi2++) parts[pi2].p[2] -= runWrap;
    }
    player.vy -= 26 * dt;
    var yKaki = player.p[1];
    player.p[1] += player.vy * dt;
    // Kaki yang sedang turun dibedakan dari kaki yang berjalan: tanpa ini slime di papan sempit
    // tidak bisa dihukum sama sekali, dan pemain hanya boleh kehilangan nyawa karena menabrak.
    if (platform) pfTurun = !player.ground && player.vy < -2 ? 1 : 0;
    // platformer: pijakan menggantikan permukaan tanah, dasar jurang memangsa nyawa
    var tumpu = platform ? tumpuanPijakan(player.p[0], player.p[2], yKaki) : null;
    if (platform) langkahPijakan(dt, tumpu ? tumpu.i : -1);
    var gy = tumpu ? tumpu.y + 0.9 : groundY(player.p[0], player.p[2]) + (genre === 'race' || genre === 'runner' ? 0.55 : 0.9);
    if (player.p[1] <= gy) {
      if (!player.ground && player.vy < -12) { burst(player.p[0], gy, player.p[2], 8, [0.7, 0.7, 0.8], 3, 0.4); noiseHit(0.12, 400, 0.25); }
      player.p[1] = gy;
      player.vy = 0;
      player.ground = true;
      if (tumpu) {
        if (tumpu.i > pfRekor) { pfRekor = tumpu.i; addScore(40); }
        pijakAktif = tumpu.i;
      }
    } else player.ground = false;
    if (platform) cekJatuh();

    // dinding lembut
    if (genre === 'runner') {
      var lim = roadHalf * 1.12;
      if (Math.abs(player.p[0]) > lim) {
        player.p[0] = player.p[0] > 0 ? lim : -lim;
        player.v[0] = 0;
      }
    } else {
      var pr = Math.sqrt(player.p[0] * player.p[0] + player.p[2] * player.p[2]);
      if (pr > R * 1.02) {
        var nx2 = player.p[0] / pr, nz2 = player.p[2] / pr;
        player.p[0] = nx2 * R * 1.02;
        player.p[2] = nz2 * R * 1.02;
        player.v[0] *= -0.3;
        player.v[2] *= -0.3;
        if (genre === 'race' && Math.abs(player.speed) > 6) { damage(0.34, 'Menabrak pembatas!'); player.speed *= 0.35; }
      }
    }

    if (game.limit > 0 && game.time >= game.limit) end(false, 'Waktu habis.');

    stepActors(dt);
    stepBullets(dt);
    stepPads(dt);
    stepCheckpoints(dt);
    stepWeather(dt);

    if (genre === 'arena' && countKind('drone') + countKind('crawler') === 0 && game.state === 'main') {
      addScore(500);
      if (game.wave >= game.goal) end(true, 'Semua ' + game.goal + ' gelombang dibersihkan.');
      else spawnWave();
    }
    if (genre === 'runner' && game.score / 10 >= game.goal) end(true, 'Jarak ' + game.goal + ' m tercapai.');
    if (genre === 'explore' && game.coins >= game.goal) end(true, 'Semua kristal terkumpul.');
    if (platform) cekGerbang(dt);
    if (Math.random() < 0.25) syncHud();
  }

  /** Pijakan bergerak menyeret pemain yang berdiri di atasnya, jadi naik platform tetap masuk akal. */
  function langkahPijakan(dt: number, pijakInjak: number) {
    for (var i = 0; i < pijakan.length; i++) {
      var p = pijakan[i];
      if (!p.gerak) continue;
      var baru = p.ox + Math.sin(game.time * p.laju + p.fase) * p.amp;
      p.dx = baru - p.x;
      p.x = baru;
      if (pijakInjak >= 0 && pijakInjak === i) player.p[0] += p.dx;
    }
  }

  function cekJatuh() {
    if (!gerbang || player.ground) return;
    var dasar = groundY(player.p[0], player.p[2]);
    if (player.p[1] > dasar + 1) return;
    pfJatuh++;
    damage(1, 'Jatuh ke dasar jurang!');
    if (game.state !== 'main') return;
    var p = pijakan[Math.min(pijakan.length - 1, Math.max(0, pijakAktif))];
    if (!p) return;
    player.p[0] = p.x;
    player.p[2] = p.z;
    player.p[1] = p.y + 1.1;
    player.v[0] = 0;
    player.v[2] = 0;
    player.vy = 0;
    game.msg = 'Bangkit di pijakan ' + (p.i + 1) + '/' + pfPetak;
    game.msgT = 1.6;
    syncHud();
  }

  /** Gerbang finis: terkunci selama koin kurang, terbuka setelah target tercapai. */
  function cekGerbang(dt: number) {
    if (!gerbang) return;
    if (gerbang.pesan > 0) gerbang.pesan -= dt;
    var dekat = Math.abs(player.p[0] - gerbang.p[0]) < 3.4 && Math.abs(player.p[2] - gerbang.p[2]) < 3.4;
    var kurang = game.goal - game.coins;
    if (kurang > 0) {
      if (dekat && !pfKunci) pfKunci = true;
      if (dekat && gerbang.pesan <= 0) {
        gerbang.pesan = 2.4;
        game.msg = 'Gerbang terkunci — kurang ' + kurang + ' koin';
        game.msgT = 2.2;
      }
      return;
    }
    if (pfKunci) {
      pfKunci = false;
      game.msg = 'GERBANG TERBUKA!';
      game.msgT = 1.8;
      blip(520, 1040, 0.3, 'sine', 0.12);
    }
    if (dekat && Math.abs(player.p[1] - (gerbang.p[1] - 2.1)) < 3.6) {
      addScore(600);
      end(true, 'Gerbang finis tercapai dengan ' + game.coins + ' koin dari ' + pfPetak + ' pijakan.');
    }
  }

  function detectPulse() {
    for (var i = 0; i < actors.length; i++) {
      var a = actors[i];
      var d = dist2(a.p, player.p);
      if (d < 900 && a.kind === 'gem') { a.pulse = 1; }
    }
    burst(player.p[0], player.p[1] + 0.6, player.p[2], 14, [accent[0], accent[1], accent[2]], 6, 0.4);
  }

  function lerpAngle(a: number, b: number, t: number) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }
  function dist2(a: number[], b: number[]) { var dx = a[0] - b[0], dy = (a[1] - b[1]) * 0.6, dz = a[2] - b[2]; return dx * dx + dy * dy + dz * dz; }
  var skidT = 0;
  function noiseEngineSkid(dt: number) {
    skidT -= dt;
    if (skidT <= 0) { skidT = 0.12; noiseHit(0.14, 1600, 0.12); }
  }

  function stepActors(dt: number) {
    for (var i = actors.length - 1; i >= 0; i--) {
      var a = actors[i];
      a.ttl += dt;
      a.phase += dt;
      if (a.pulse) a.pulse = Math.max(0, a.pulse - dt);
      if (a.hit > 0) a.hit -= dt;
      if (a.kind === 'drone' || a.kind === 'crawler') {
        var dx = player.p[0] - a.p[0], dz = player.p[2] - a.p[2];
        var dl = Math.sqrt(dx * dx + dz * dz) || 1;
        var sp = enemySpeed * (a.kind === 'drone' ? 1 : 0.75) * (genre === 'arena' ? 1 + game.wave * 0.05 : 1);
        a.p[0] += (dx / dl) * sp * dt;
        a.p[2] += (dz / dl) * sp * dt;
        a.yaw = Math.atan2(dx, dz);
        var base = groundY(a.p[0], a.p[2]) + (a.fly || 0) + 0.7;
        a.p[1] = lerp(a.p[1], base + (a.fly ? Math.sin(a.phase * 2) * 0.7 : 0), 1 - Math.pow(0.002, dt));
        if (a.kind === 'drone' && Math.random() < dt * 3 && dist2(a.p, player.p) < 1200) {
          a.shootT = (a.shootT || 0) - dt;
          if (a.shootT <= 0) {
            a.shootT = rnd(1.4, 3) / diffK;
            bullets.push({ p: [a.p[0], a.p[1], a.p[2]], v: [(dx / dl) * 34, 0.5, (dz / dl) * 34], ttl: 2.4, mine: false });
            blip(220, 120, 0.12, 'saw', 0.05);
          }
        }
        if (dist2(a.p, player.p) < (a.r + 1.4) * (a.r + 1.4) * 1.6) {
          damage(1, 'Kena serangan!');
          var push = 8;
          player.v[0] -= (dx / dl) * push;
          player.v[2] -= (dz / dl) * push;
          if (genre === 'race') player.speed *= 0.5;
        }
      } else if (a.kind === 'slime') {
        // patroli bolak-balik di atas satu pijakan; kecepatan dibaca dari enemies.speed
        var papan = pijakan[a.pijak];
        if (papan) {
          a.p[0] += a.arah * enemySpeed * 0.5 * dt;
          if (a.p[0] > papan.x + a.hw) { a.p[0] = papan.x + a.hw; a.arah = -1; }
          else if (a.p[0] < papan.x - a.hw) { a.p[0] = papan.x - a.hw; a.arah = 1; }
          a.p[1] = papan.y;
          a.spin = a.arah > 0 ? Math.PI / 2 : -Math.PI / 2;
        }
        if (dist2(a.p, player.p) < (a.r + 1.35) * (a.r + 1.35)) {
          var lari = player.p[0] - a.p[0];
          if (pfTurun) {
            // Dihukum dari atas: slime kempes, pemain memantul. Satu injakan cukup — slime tidak
            // punya bilah nyawa, jadi enemies.hp memang tidak dipakai di genre ini.
            pfTurun = 0;
            pfInjak++;
            actors.splice(i, 1);
            burst(a.p[0], a.p[1] + 0.6, a.p[2], 12, [0.42, 0.85, 0.3], 4.5, 0.45);
            addScore(80);
            player.vy = pfLompat * 0.74;
            player.ground = false;
            noiseHit(0.12, 260, 0.25);
            blip(520, 880, 0.1, 'square', 0.06);
            continue;
          }
          damage(1, 'Terinjak slime!');
          player.v[0] += (lari >= 0 ? 1 : -1) * 7;
          player.vy = 7.5;
          player.ground = false;
        }
      } else if (a.kind === 'coin' || a.kind === 'gem' || a.kind === 'heart') {
        a.p[1] += Math.sin(a.phase * 2.2) * dt * 0.6;
        a.spin += dt * (a.kind === 'heart' ? 1.2 : 2.4);
        if (dist2(a.p, player.p) < (a.r + 1.7) * (a.r + 1.7)) {
          if (a.kind === 'heart') {
            player.hp = Math.min(maxHp, player.hp + 1);
            blip(660, 990, 0.2, 'sine', 0.1);
          } else {
            game.coins++;
            game.combo++;
            game.comboT = 3;
            game.mult = clamp(1 + Math.floor(game.combo / 4), 1, 8);
            addScore(a.kind === 'gem' ? 300 : 60);
            blip(880, 1320, 0.12, 'sine', 0.09);
          }
          burst(a.p[0], a.p[1] + 0.4, a.p[2], 12, a.kind === 'gem' ? [1, 0.85, 0.25] : [accent[0], accent[1], accent[2]], 5, 0.45);
          actors.splice(i, 1);
          syncHud();
          continue;
        }
      } else if (a.kind === 'obs' || a.kind === 'cone') {
        if (genre === 'runner') {
          a.p[1] = groundY(a.p[0], a.p[2]) + (a.h || 1.2) / 2;
          if (a.p[2] < player.p[2] - 25) {
            a.p[2] = player.p[2] + rnd(runWrap * 0.55, runWrap * 0.95);
            a.p[0] = rnd(-roadHalf + 1.6, roadHalf - 1.6);
            a.kind = Math.random() < 0.4 ? 'coin' : 'obs';
            a.r = a.kind === 'coin' ? 0.8 : 1.5;
          }
        }
        if (dist2(a.p, player.p) < (a.r + 1.3) * (a.r + 1.3)) {
          if (genre === 'race') {
            if (!a.cool || a.cool < 0) { a.cool = 1.2; damage(0.34, 'Rambu hancur!'); player.speed *= 0.55; burst(a.p[0], a.p[1] + 0.5, a.p[2], 14, [1, 0.6, 0.1], 6, 0.5); }
          } else {
            damage(1, 'Terhantam rintangan!');
            a.p[2] = player.p[2] + rnd(runWrap * 0.6, runWrap * 0.95);
            a.p[0] = rnd(-roadHalf + 1.6, roadHalf - 1.6);
          }
          if (a.cool > 0) a.cool -= dt;
        }
      }
      if (a.cool > 0) a.cool -= dt;
      if (genre === 'runner' && a.kind !== 'obs' && a.kind !== 'cone') {
        if (a.p[2] < player.p[2] - 25) {
          a.p[2] = player.p[2] + rnd(runWrap * 0.5, runWrap * 0.95);
          a.p[0] = rnd(-roadHalf + 1.4, roadHalf - 1.4);
          a.p[1] = groundY(a.p[0], a.p[2]) + (a.kind === 'coin' ? 1.1 : 0.7);
        }
      }
    }
    if (genre === 'runner') addScore(player.speed * dt * 10);
  }

  function stepBullets(dt: number) {
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i];
      b.ttl -= dt;
      b.p[0] += b.v[0] * dt;
      b.p[1] += b.v[1] * dt;
      b.p[2] += b.v[2] * dt;
      if (Math.random() < 0.6) spawnP(b.p[0], b.p[1], b.p[2], 0, 0, 0, 0.18, 0.3, b.mine ? [1, 0.9, 0.35] : [1, 0.3, 0.3], 0, 1);
      var dead = b.ttl <= 0 || b.p[1] < groundY(b.p[0], b.p[2]) - 0.2;
      if (!dead && b.mine) {
        for (var k = 0; k < actors.length; k++) {
          var a = actors[k];
          if (a.kind !== 'drone' && a.kind !== 'crawler' && a.kind !== 'obs' && a.kind !== 'cone') continue;
          if (dist2(a.p, b.p) < (a.r + 1) * (a.r + 1)) {
            a.hp -= 1;
            a.hit = 0.12;
            burst(b.p[0], b.p[1], b.p[2], 8, [1, 0.7, 0.3], 5, 0.4);
            dead = true;
            if (a.hp <= 0) {
              game.kills++;
              game.combo++;
              game.comboT = 3;
              game.mult = clamp(1 + Math.floor(game.combo / 3), 1, 8);
              addScore(a.kind === 'crawler' ? 160 : 120);
              burst(a.p[0], a.p[1] + 0.6, a.p[2], 26, [1, 0.5, 0.2], 9, 0.7);
              noiseHit(0.3, 700, 0.4);
              if (powerups && Math.random() < 0.16) addActor(Math.random() < 0.5 ? 'heart' : 'coin', [a.p[0], a.p[1] + 1, a.p[2]], { r: 1 });
              actors.splice(k, 1);
            } else blip(500, 200, 0.06, 'square', 0.05);
            break;
          }
        }
      } else if (!dead && !b.mine && dist2(b.p, player.p) < 4) {
        damage(1, 'Kena tembakan!');
        dead = true;
      }
      if (dead) bullets.splice(i, 1);
    }
  }

  function stepPads(dt: number) {
    for (var i = 0; i < pads.length; i++) {
      var p = pads[i];
      if (p.ttl > 0) { p.ttl -= dt; continue; }
      if (dist2(p.p, player.p) < 12) {
        p.ttl = 6;
        player.boost = Math.min(1.6, player.boost + 0.7);
        player.speed = Math.max(player.speed, 0) + SPEED * 0.4;
        addScore(120);
        cam.shake = Math.min(1, cam.shake + 0.4);
        burst(p.p[0], p.p[1] + 0.6, p.p[2], 20, [1, 0.8, 0.2], 8, 0.6);
        blip(300, 1200, 0.3, 'saw', 0.1);
        game.msg = 'NITRO!';
        game.msgT = 1;
      }
    }
  }

  function stepCheckpoints(dt: number) {
    if (genre !== 'race') return;
    var next = checkpoints[game.cp % checkpoints.length];
    if (!next) return;
    next.glow = Math.max(0, (next.glow || 0) - dt);
    if (dist2(next.p, player.p) < 34) {
      next.glow = 1;
      game.cp++;
      addScore(260);
      blip(600, 1200, 0.16, 'sine', 0.1);
      burst(next.p[0], next.p[1], next.p[2], 16, [accent[0], accent[1], accent[2]], 6, 0.5);
      if (game.cp % checkpoints.length === 0) {
        game.laps++;
        game.msg = 'Putaran ' + (game.laps + 1) + ' — gas!';
        game.msgT = 2;
        addScore(1500);
        if (game.laps >= game.goal) { end(true, game.goal + ' putaran selesai dalam ' + Math.round(game.time) + ' detik.'); return; }
      }
      syncHud();
    }
  }

  function stepWeather(dt: number) {
    if (weather !== 'rain' && weather !== 'snow') return;
    var n = weather === 'rain' ? 6 : 3;
    for (var i = 0; i < n; i++) {
      var x = cam.pos[0] + rnd(-40, 40), z = cam.pos[2] + rnd(-40, 40);
      var y = groundY(x, z) + rnd(18, 34);
      if (weather === 'rain') spawnP(x, y, z, 0, -26, 0, 1.2, 0.18, [0.6, 0.75, 1], 0, 0.8);
      else spawnP(x, y, z, rnd(-1.5, 1.5), -5, rnd(-1.5, 1.5), 3, 0.28, [1, 1, 1], 0, 0.9);
    }
  }

  // ---------------------------------------------------------------- kamera
  function stepCamera(dt: number) {
    if (duel) {
      // kamera samping khas game berkelahi: kedua petarung selalu di dalam bidang, jaraknya mengikuti
      var tengah = (pet.x + foe.x) / 2;
      var rentang = Math.abs(pet.x - foe.x);
      var jauh = clamp(6.4 + rentang * 0.5 + cam.dist * 0.22, 6, 17);
      var dPeta = [tengah, 1.95 + (pet.y + foe.y) * 0.2, 0.6];
      var dMata = [tengah + look.x * 2, 2.15 + look.y * 2.2 + (pet.y + foe.y) * 0.1, -jauh];
      var kk = 1 - Math.pow(0.0006, dt);
      cam.pos[0] = lerp(cam.pos[0], dMata[0], kk);
      cam.pos[1] = lerp(cam.pos[1], dMata[1], kk);
      cam.pos[2] = lerp(cam.pos[2], dMata[2], kk);
      cam.look[0] = lerp(cam.look[0], dPeta[0], kk);
      cam.look[1] = lerp(cam.look[1], dPeta[1], kk);
      cam.look[2] = lerp(cam.look[2], dPeta[2], kk);
      if (cam.shake > 0.01) {
        cam.pos[0] += rnd(-1, 1) * cam.shake * 0.6;
        cam.pos[1] += rnd(-1, 1) * cam.shake * 0.45;
      }
      engineSet(0);
      return;
    }
    var focus = [player.p[0], player.p[1] + 1.6, player.p[2]];
    if (genre === 'runner') focus = [player.p[0], player.p[1] + 2.2, player.p[2] + 10];
    // platformer: kamera kunci ke arah lintasan (+Z) supaya jarak antar papan terbaca stabil
    if (platform) focus = [player.p[0] * 0.7, player.p[1] + 2.4, player.p[2] + 6];
    var yaw = player.yaw + look.x * (genre === 'race' ? 0.6 : 1);
    if (genre === 'runner' || platform) yaw = 0;
    var pit = look.y;
    var back = cam.dist * Math.cos(pit), up = cam.height + Math.sin(pit) * cam.dist;
    var eye = [focus[0] - Math.sin(yaw) * back, focus[1] + up, focus[2] - Math.cos(yaw) * back];
    var gEye = groundY(eye[0], eye[2]) + 1.4;
    if (eye[1] < gEye) eye[1] = gEye;
    var k = 1 - Math.pow(0.0009, dt);
    cam.pos[0] = lerp(cam.pos[0], eye[0], k);
    cam.pos[1] = lerp(cam.pos[1], eye[1], k);
    cam.pos[2] = lerp(cam.pos[2], eye[2], k);
    cam.look[0] = lerp(cam.look[0], focus[0], k);
    cam.look[1] = lerp(cam.look[1], focus[1], k);
    cam.look[2] = lerp(cam.look[2], focus[2], k);
    if (cam.shake > 0.01) {
      cam.pos[0] += rnd(-1, 1) * cam.shake;
      cam.pos[1] += rnd(-1, 1) * cam.shake * 0.7;
      cam.pos[2] += rnd(-1, 1) * cam.shake;
    }
    if (genre !== 'race') engineSet(clamp(Math.abs(player.speed) / (SPEED * 1.5), 0, 1) * 0.7);
    else if (game.state !== 'main') engineSet(0);
  }

  // ---------------------------------------------------------------- render
  /**
   * Pose petarung dibaca dari keadaan (fase serangan, jaga, roboh) dan tiap anggota badan
   * diletakkan sendiri — tanpa kerangka tulang, jadi mesin tetap satu fungsi utuh yang bisa
   * disalin ke berkas HTML ekspor.
   */
  function gambarPetarung(b: any, warna: number[]) {
    var tanah = tanahDuel(b.x);
    var roboh = b.roboh > 0;
    var hadap = b.facing;
    var ry = hadap * Math.PI / 2;
    var s = b.atk ? SERANG[b.atk] : null;
    var pulih = s ? clamp((b.atkT - (s.mulai + s.aktif)) / Math.max(0.001, s.pulih), 0, 1) : 0;
    var ulur = s ? clamp(b.atkT / Math.max(0.001, s.mulai + s.aktif), 0, 1) * (1 - pulih) : 0;
    var kilat = b.flash > 0 && Math.floor(b.flash * 40) % 2 === 0;
    var col = kilat ? [1.6, 1.6, 1.7] : warna;
    var emis = kilat ? 0.95 : b.guard ? 0.3 : 0.12;
    var ayun = Math.sin(b.jalan * 7) * ((Math.abs(b.gerak || 0) > 0.05 ? 1 : 0.15));

    if (roboh) {
      drawMesh(mTorso, m4trs(b.x, tanah + 0.34, 0, ry, 1.45, 1, 1, 1), col, emis);
      drawMesh(mHead, m4trs(b.x - hadap * 0.9, tanah + 0.36, 0, 0, 0, 1, 1, 1), [col[0] * 1.1, col[1] * 1.1, col[2] * 1.1], emis);
      for (var i = 0; i < 2; i++) {
        drawMesh(mLimb, m4trs(b.x + hadap * (0.55 + i * 0.45), tanah + 0.3, i ? 0.42 : -0.42, ry, -0.45 - i * 0.5, 0.85, 0.85, 1.05), col, 0.15);
        drawMesh(mLimb, m4trs(b.x - hadap * (0.25 + i * 0.35), tanah + 0.52, i ? 0.36 : -0.36, ry, 1.15 + i * 0.35, 0.8, 0.8, 1.1), [0.2, 0.2, 0.26], 0.12);
      }
    } else {
      var condong = ulur * hadap * 0.2;
      var pinggul = tanah + b.y + 0.92;
      var bahu = tanah + b.y + 1.5 - (b.guard ? 0.12 : 0);
      var tendang = b.atk === 'tendang';
      drawMesh(mLimb, m4trs(b.x + condong + hadap * (0.16 + (tendang ? ulur * 0.55 : 0)), pinggul - (tendang ? 0.08 : 0), 0.2, ry, tendang ? -0.02 : 1.42, 1, 1, tendang ? 1 + ulur * 0.9 : 1), [0.22, 0.22, 0.28], 0.08);
      drawMesh(mLimb, m4trs(b.x + condong - hadap * 0.22, pinggul, -0.2, ry, 1.42 + ayun * 0.3, 1, 1, 1), [0.22, 0.22, 0.28], 0.08);
      drawMesh(mTorso, m4trs(b.x + condong, bahu, 0, ry, b.guard ? 0.26 : 0.05 + ulur * 0.14, 1, 1, 1), col, emis);
      drawMesh(mHead, m4trs(b.x + condong + hadap * 0.05, bahu + 0.52, 0, ry, 0, 1, 1, 1), [col[0] * 1.12, col[1] * 1.12, col[2] * 1.12], emis);
      var pukul = b.atk === 'pukul' || b.atk === 'khusus';
      drawMesh(mLimb, m4trs(b.x + condong + hadap * (b.guard ? 0.36 : 0.14 + (pukul ? ulur * 0.66 : 0)), bahu + 0.04, 0.17, ry, b.guard ? 0.8 : pukul ? 0.04 : 0.55, 1, 1, b.guard ? 0.6 : 1 + (pukul ? ulur * 1.05 : 0)), col, emis + (b.atk ? 0.3 : 0));
      drawMesh(mLimb, m4trs(b.x + condong + hadap * (b.guard ? 0.2 : -0.12), bahu - 0.06, -0.17, ry, b.guard ? 0.92 : pukul ? 0.5 - ulur * 0.35 : 0.95, 1, 1, b.guard ? 0.58 : 1.1), col, emis);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    drawMesh(mPad, m4trs(b.x, tanah + 0.06, 0, 0, 0, 0.3, 0.3, 0.3), [0.05, 0.05, 0.08], 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function resize() {
    var q = QUALITY[quality];
    var w = Math.max(320, canvas.clientWidth || host.clientWidth || 960);
    var h = Math.max(240, canvas.clientHeight || host.clientHeight || 540);
    var dpr = Math.min(window.devicePixelRatio || 1, quality === 'tinggi' ? 2 : 1.35) * q.scale;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    if (canvas.style.width === '' || canvas.style.width === '0px') { canvas.style.width = '100%'; canvas.style.height = '100%'; }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  window.addEventListener('resize', resize);

  var proj = m4(), view = m4();
  function render(now: number) {
    var asp = canvas.width / Math.max(1, canvas.height);
    proj = m4persp((genre === 'race' ? 1.15 : 1.08) + clamp(Math.abs(player.speed) / (SPEED * 12), 0, 0.16), asp, 0.25, Math.max(320, drawDist * 3));
    view = m4look(cam.pos, cam.look);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearColor(fogCol[0], fogCol[1], fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // langit
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(skyProg);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(skyProg.u('uTop'), skyTop);
    gl.uniform3fv(skyProg.u('uBottom'), skyBottom);
    gl.uniform3fv(skyProg.u('uSun'), sun);
    gl.uniform3fv(skyProg.u('uSunCol'), sunCol);
    gl.uniform1f(skyProg.u('uTime'), now / 1000);
    gl.uniform1f(skyProg.u('uNight'), night);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(meshProg);
    gl.uniformMatrix4fv(meshProg.u('uProj'), false, proj);
    gl.uniformMatrix4fv(meshProg.u('uView'), false, view);
    gl.uniform3fv(meshProg.u('uCam'), cam.pos);
    gl.uniform3fv(meshProg.u('uSun'), sun);
    gl.uniform3fv(meshProg.u('uSunCol'), sunCol);
    gl.uniform3fv(meshProg.u('uAmb'), ambient);
    gl.uniform3fv(meshProg.u('uFogCol'), fogCol);
    gl.uniform1f(meshProg.u('uFog'), fogK);
    gl.uniform1f(meshProg.u('uTime'), now / 1000);

    var I = m4();
    drawMesh(worldMesh, I, [1, 1, 1], 0);
    drawMesh(propMesh, I, [1, 1, 1], night * 0.35);

    // pijakan platformer: papan berikutnya disorot supaya jarak lompat terbaca dari layar
    if (platform) {
      var sorotI = Math.min(pfPetak - 1, pijakAktif + 1);
      for (var pj = 0; pj < pijakan.length; pj++) {
        var pd = pijakan[pj];
        if (Math.abs(pd.z - player.p[2]) > drawDist) continue;
        var sorot = pj === sorotI;
        var warna = pj === pfPetak - 1 ? [accent[0] * 0.75 + 0.25, accent[1] * 0.75 + 0.25, accent[2] * 0.75 + 0.25]
          : sorot ? [1, 1, 1]
          : pj <= pijakAktif ? [0.36, 0.38, 0.45] : [0.52, 0.55, 0.62];
        drawMesh(mSlab, m4trs(pd.x, pd.y - 0.5, pd.z, 0, 0, pd.hw * 2, 1, pd.hd * 2), warna, sorot ? 0.6 : pd.gerak ? 0.25 : 0.06);
      }
      if (gerbang) {
        var buka = game.coins >= game.goal;
        drawMesh(mRing, m4trs(gerbang.p[0], gerbang.p[1], gerbang.p[2], 0, 0, 0.5, 0.5, 0.5), buka ? [1, 1, 1] : [0.42, 0.46, 0.58], buka ? 0.85 + Math.sin(now / 200) * 0.2 : 0.1);
      }
    }
    // checkpoint
    for (var ci = 0; ci < checkpoints.length; ci++) {
      var c = checkpoints[ci];
      var isNext = ci === game.cp % checkpoints.length;
      var ang = Math.atan2(c.p[0], c.p[2]) + Math.PI / 2;
      var mm = m4trs(c.p[0], c.p[1], c.p[2], ang, 0, 1, 1, 1);
      drawMesh(mRing, mm, isNext ? [1, 1, 1] : [0.35, 0.4, 0.5], isNext ? 0.75 + (c.glow || 0) : 0.05);
    }
    // pad nitro
    for (var pk = 0; pk < pads.length; pk++) {
      var pp = pads[pk];
      drawMesh(mPad, m4trs(pp.p[0], pp.p[1], pp.p[2], now / 900, 0, 1, 1, 1), pp.ttl > 0 ? [0.25, 0.28, 0.3] : [1, 0.8, 0.2], pp.ttl > 0 ? 0 : 0.7);
    }
    // entitas
    for (var ei = 0; ei < actors.length; ei++) {
      var a = actors[ei];
      if (dist2(a.p, cam.pos) > drawDist * drawDist) continue;
      var ry = a.yaw || a.spin || 0;
      var tint = [1, 1, 1];
      if (a.kind === 'drone') tint = a.hit > 0 ? [1, 1, 1] : [1, 0.32, 0.36];
      else if (a.kind === 'crawler') tint = a.hit > 0 ? [1, 1, 1] : [0.75, 0.3, 0.9];
      else if (a.kind === 'coin') tint = [1, 0.85, 0.25];
      else if (a.kind === 'gem') tint = [accent[0] * 1.4, accent[1] * 1.4, accent[2] * 1.4];
      else if (a.kind === 'heart') tint = [1, 0.35, 0.45];
      else if (a.kind === 'obs') tint = [0.9, 0.35, 0.2];
      else if (a.kind === 'cone') tint = [1, 0.55, 0.15];
      else if (a.kind === 'slime') tint = a.hit > 0 ? [1, 1, 1] : [0.42, 0.85, 0.3];
      var sc = a.kind === 'obs' ? [a.w || 2, a.h || 1.4, 1.4] : a.kind === 'cone' ? [1.1, 1.3, 1.1] : a.kind === 'slime' ? [1.5, 1.0, 1.5] : [a.r * 1.6, a.r * 1.6, a.r * 1.6];
      if (a.kind === 'coin' || a.kind === 'gem') sc = [1 + (a.pulse || 0) * 0.6, 1 + (a.pulse || 0) * 0.6, 1 + (a.pulse || 0) * 0.6];
      var mesh = a.kind === 'drone' ? mDrone : a.kind === 'crawler' ? mCrawler : a.kind === 'slime' ? mCrawler : a.kind === 'obs' ? mCrate : a.kind === 'cone' ? mGem : a.kind === 'gem' ? mGem : a.kind === 'heart' ? mHeart : mGem;
      var yOff = a.kind === 'obs' ? 0 : 0;
      drawMesh(mesh, m4trs(a.p[0], a.p[1] + (a.kind === 'coin' || a.kind === 'gem' ? 0.9 + Math.sin(a.phase * 2) * 0.2 : a.kind === 'obs' ? (a.h || 1.4) / 2 : 0.8 * a.r), a.p[2], ry, 0, sc[0], sc[1], sc[2]), tint, a.kind === 'coin' || a.kind === 'gem' || a.kind === 'heart' ? 0.55 : 0.08 + yOff);
    }
    // proyektil
    for (var bi = 0; bi < bullets.length; bi++) {
      var bl = bullets[bi];
      drawMesh(mBall, m4trs(bl.p[0], bl.p[1], bl.p[2], 0, 0, 0.45, 0.45, 1.6), bl.mine ? [1, 0.95, 0.5] : [1, 0.35, 0.3], 1.4);
    }
    // pemain
    if (duel) {
      // dua petarung digambar dari keadaan, bukan dari mesh jadi — yang di layar = yang dihitung mesin
      gambarPetarung(foe, foeCol);
      gambarPetarung(pet, [playerCol[0] + 0.25, playerCol[1] + 0.25, playerCol[2] + 0.25]);
    } else {
      var pMesh = genre === 'race' ? mCar : genre === 'runner' || platform ? mRunner : genre === 'arena' ? mShip : mShip;
      var bob = genre === 'arena' ? Math.sin(now / 320) * 0.12 : 0;
      var tiltRun = genre === 'runner' ? Math.sin(player.anim * 6) * 0.05 : platform ? Math.sin(player.anim * 7) * 0.06 : 0;
      var pScale = [1, 1, 1];
      drawMesh(pMesh, m4trs(player.p[0], player.p[1] + 0.7 + bob + (genre === 'race' ? 0.35 : 0), player.p[2], player.yaw, player.lean + tiltRun, pScale[0], pScale[1], pScale[2]), player.inv > 0 && Math.floor(now / 90) % 2 === 0 ? [1, 0.6, 0.6] : [playerCol[0] + 0.25, playerCol[1] + 0.25, playerCol[2] + 0.25], player.boost > 0.05 ? 0.5 : 0.12);
      // blob shadow
      // blob shadow — di platformer bayangannya jatuh di papan di bawah pemain, bukan di dasar jurang
      var yBayang = platform ? (function () { var tt = tumpuanPijakan(player.p[0], player.p[2], 1e9); return tt ? tt.y + 0.06 : null; })() : groundY(player.p[0], player.p[2]) + 0.06;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      if (yBayang !== null) drawMesh(mPad, m4trs(player.p[0], yBayang, player.p[2], 0, 0, 1.5, 1, 2.4), [0.05, 0.05, 0.08], 0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // partikel
    if (parts.length) {
      var n = Math.min(parts.length, MAXP);
      for (var q = 0; q < n; q++) {
        var p = parts[q];
        ptsData[q * 8] = p.p[0]; ptsData[q * 8 + 1] = p.p[1]; ptsData[q * 8 + 2] = p.p[2];
        var al = clamp(p.t / p.k, 0, 1) * p.f;
        ptsData[q * 8 + 3] = p.c[0]; ptsData[q * 8 + 4] = p.c[1]; ptsData[q * 8 + 5] = p.c[2]; ptsData[q * 8 + 6] = al;
        ptsData[q * 8 + 7] = p.s * (0.6 + al * 0.9);
      }
      gl.useProgram(ptsProg);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, ptsVbo);
      gl.bufferData(gl.ARRAY_BUFFER, ptsData.subarray(0, n * 8), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
      gl.uniformMatrix4fv(ptsProg.u('uProj'), false, proj);
      gl.uniformMatrix4fv(ptsProg.u('uView'), false, view);
      gl.uniform1f(ptsProg.u('uPx'), canvas.height * 0.9);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  function stepParts(dt: number) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.t -= dt;
      if (p.t <= 0) { parts.splice(i, 1); continue; }
      p.v[1] += p.g * dt;
      p.p[0] += p.v[0] * dt;
      p.p[1] += p.v[1] * dt;
      p.p[2] += p.v[2] * dt;
      var g = groundY(p.p[0], p.p[2]);
      if (p.p[1] < g + 0.05) { p.p[1] = g + 0.05; p.v[1] = Math.abs(p.v[1]) * 0.25; p.v[0] *= 0.6; p.v[2] *= 0.6; }
    }
  }

  // ---------------------------------------------------------------- loop
  var raf = 0, last = 0, fps = 60, acc = 0, running = true, visible = true;
  function advance(dt: number, now: number, skipRender?: boolean) {
    fps = lerp(fps, dt > 0 ? 1 / dt : 60, 0.08);
    hudHint.innerHTML = visible && game.state === 'main'
      ? (genre === 'race' ? 'WASD kemudi · SPASI nitro · SHIFT selip · P jeda' : genre === 'runner' ? '←/→ geser · SPASI lompat · SHIFT ngosek' : genre === 'arena' ? 'WASD gerak · SPASI tembak · SHIFT dorong · P jeda' : duel ? 'A/D gerak · J pukul · K tendang · S blok · W lompat · SPASI jurus' : platform ? 'WASD gerak · SPASI lompat · SHIFT dorong · P jeda' : 'WASD gerak · SPASI lompat · SHIFT lari · P jeda') + ' · ' + Math.round(fps) + ' fps'
      : '';
    if (dt > 0) {
      look.x *= Math.pow(0.35, dt);
      if (game.state === 'main') step(dt);
      stepParts(game.state === 'main' ? dt : 0);
      stepCamera(dt);
      // skipRender dipakai latihan otomatis: fisika dibuktikan tanpa membayar perender perangkat
      if (!skipRender) render(now);
    }
    if (game.state === 'main' && genre !== 'runner') {
      hudCompass.style.display = 'block';
      var cm = compass();
      if (cm) {
        cmpNeedle.style.opacity = '1';
        cmpNeedle.style.transform = 'rotate(' + Math.round(cm.deg) + 'deg)';
        if (cmpTxt) cmpTxt.textContent = Math.round(cm.dist) + ' m';
      } else {
        cmpNeedle.style.opacity = '0.25';
        if (cmpTxt) cmpTxt.textContent = '—';
      }
    } else {
      hudCompass.style.display = 'none';
    }
    hudMsg.textContent = game.msgT > 0 && game.state === 'main' ? game.msg : '';
    hudMsg.style.opacity = game.msgT > 0 ? String(clamp(game.msgT, 0, 1)) : '0';
    acc += dt;
    if (acc > 0.4) { acc = 0; syncHud(); }
  }
  function frame(now: number) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (!last) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    advance(dt, now);
  }
  document.addEventListener('visibilitychange', function () {
    visible = !document.hidden;
    if (document.hidden && game.state === 'main') { game.state = 'jeda'; showOverlay('Lanjut', 'Kembali saat tab aktif.'); }
    last = 0;
  });

  resize();
  reset();
  showOverlay('▶ MAIN', String(spec.objective || ''));
  raf = requestAnimationFrame(frame);
  if (hooks.onReady) hooks.onReady(publicState());

  return {
    start: startGame,
    stop: function () { running = false; cancelAnimationFrame(raf); },
    restart: function () { reset(); startGame(); },
    pause: togglePause,
    resume: function () { if (game.state === 'jeda') togglePause(); },
    setQuality: setQuality,
    tick: function (seconds: number, gambar?: boolean) {
      // Tab tersembunyi menghentikan requestAnimationFrame. Penguji memakai langkah manual
      // ini agar dunia tetap bisa dibuktikan berjalan tanpa jendela yang terlihat.
      // gambar = false: fisika saja, tanpa render — latihan panjang tidak butuh piksel, dan
      // bukti bahwa kanvas benar-benar digambar sudah diperiksa terpisah sebelum latihan ini.
      var total = clamp(Number(seconds) > 0 ? Number(seconds) : 1 / 60, 1 / 240, 2);
      var tanpa = gambar === false;
      var now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      for (var i = 0; i < Math.max(1, Math.round(total * 60)); i++) advance(1 / 60, now + i / 60, tanpa);
      syncHud();
      return publicState();
    },
    mute: function (v: boolean) { muted = !!v; if (master) master.gain.value = muted ? 0 : 0.5; btnSound.textContent = 'Suara: ' + (muted ? 'OFF' : 'ON'); },
    state: publicState,
    capture: function () { try { return canvas.toDataURL('image/jpeg', 0.72); } catch (e) { return ''; } },
  };
}
