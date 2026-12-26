'use strict';
function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return null;
  const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');

  function program(frag) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    const loc = {};
    const total = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < total; i++) {
      const { name, type } = gl.getActiveUniform(p, i);
      loc[name.replace('[0]', '')] = [gl.getUniformLocation(p, name), type];
    }
    return { p, loc };
  }
  function use({ p, loc }, values) {
    gl.useProgram(p);
    for (const name in loc) {
      const [at, type] = loc[name], v = values[name];
      if (type === gl.FLOAT) gl.uniform1f(at, v);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v);
      else gl.uniform1i(at, v);
    }
  }
  function target() {
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    let w = 0, h = 0;
    return {
      tex, fbo,
      size(nw, nh) {
        if (nw === w && nh === h) return;
        w = nw; h = nh;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      },
    };
  }

  const scene = program(SCENE), finish = program(FINISH), main = target(), small = target();
  gl.bindVertexArray(gl.createVertexArray());

  // Draws into the lower-left w by h pixels of the canvas.
  // alpha below 1 blends over what is already there, for crossfades.
  function draw(u, w, h, { thumb = false, alpha = 1 } = {}) {
    const t = thumb ? small : main;
    t.size(w, h);
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    use(scene, { ...u, aspect: w / h });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    use(finish, { ...u, scene: 0, res: [w, h] });
    if (alpha < 1) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.blendColor(0, 0, 0, alpha);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }
  return { draw };
}
