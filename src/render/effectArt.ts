import * as THREE from 'three';

// Alpha masks are drawn once at high resolution. Only the lit portions are
// composited, so detail survives over a moving background at different zooms.
const masks = new Map<string, THREE.CanvasTexture>();
export function mask(id: string) {
  const found = masks.get(id);
  if (found) return found;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  c.translate(256, 256);
  c.strokeStyle = c.fillStyle = '#fff';
  c.lineJoin = c.lineCap = 'round';
  function path(d: string, width = 0) {
    const p = new Path2D(d);
    if (width) {
      c.lineWidth = width;
      c.stroke(p);
    } else c.fill(p);
  }
  function circle(r: number, width: number) {
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.lineWidth = width;
    c.stroke();
  }
  function radial(n: number, draw: (i: number) => void) {
    c.save();
    for (let i = 0; i < n; i++) {
      draw(i);
      c.rotate((2 * Math.PI) / n);
    }
    c.restore();
  }
  function glow(falloff: number[]) {
    const grad = c.createRadialGradient(0, 0, 0, 0, 0, 255);
    falloff.forEach((a, i) => grad.addColorStop(i / (falloff.length - 1), 'rgba(255,255,255,' + a + ')'));
    c.fillStyle = grad;
    c.fillRect(-256, -256, 512, 512);
    c.fillStyle = 'white';
  }
  if (id === 'glint' || id === 'spark' || id === 'aura') {
    glow(id === 'aura' ? [1, 0.84, 0.49, 0.23, 0.09, 0.025, 0] : [1, 0.47, 0.16, 0.048, 0.01, 0]);
    if (id !== 'aura') {
      radial(4, () => path('M-37 0 Q-11 -7 0 -245 Q11 -7 37 0Z'));
      if (id === 'glint') {
        c.rotate(0.24);
        radial(24, (i) => {
          c.globalAlpha = 0.25 + (i % 3) * 0.11;
          path('M-12 0 L0 -' + (65 + ((i * 43) % 144)) + ' L12 0Z');
        });
      }
    }
  } else if (id === 'seal') {
    c.shadowColor = 'white';
    c.shadowBlur = 6;
    for (const [r, w] of [
      [227, 3],
      [215, 6],
      [170, 4],
      [161, 2],
      [106, 3],
      [86, 2],
    ])
      circle(r, w);
    radial(72, (i) => path(i % 3 ? 'M0 -218 V-223' : 'M0 -214 V-233', 3));
    // Individual runes engraved between the two outer tracks.
    radial(24, (i) => {
      path('M-17 -195l3 -3 3 3 -3 3Z');
      c.save();
      c.translate(6, -193);
      if (i % 2) c.scale(-1, 1);
      path(
        [
          'M-8 10L0 -12L8 10M-5 3L7 -4',
          'M0 11V-12L10 -3L-7 4',
          'M-9 -10L0 2L9 -10M0 2V11',
          'M-6 12V-9L8 3V-12',
          'M-9 1L0 -10L9 1L0 11ZM0 -10V11',
          'M-8 -10L7 -3L-6 5L8 11',
        ][i % 6],
        4,
      );
      c.restore();
    });
    radial(8, () => {
      path('M-73 -72 Q-36 -98 0 -160 Q36 -98 73 -72 M-38 -96 L0 -136 L38 -96', 3);
      path('M0 -128L9 -111L0 -99L-9 -111Z');
      path('M-11 -226L0 -252L11 -226L0 -235Z');
      path('M0 -86L5 -70L0 -35L-5 -70Z');
    });
    c.rotate(Math.PI / 8);
    radial(4, () => path('M0 -142 L142 0', 3));
  } else if (id === 'wings') {
    for (let side = 0; side < 2; side++) {
      c.save();
      c.scale(side ? -1 : 1, 1);
      // Separate vanes with a bright spine and translucent trailing edge.
      for (let j = 0; j < 12; j++) {
        c.save();
        c.translate(19, 45);
        c.rotate(0.115 * j - 0.18);
        c.scale(1 - j * 0.049, 1 - j * 0.048);
        c.globalAlpha = 0.52;
        path('M12 -12 Q55 -86 130 -102 Q190 -121 230 -173 Q201 -111 130 -86 Q69 -72 12 -12Z');
        c.globalAlpha = 1;
        path('M18 -18 Q58 -86 130 -100 Q184 -111 227 -168', 4);
        c.globalAlpha = 0.69;
        for (let n = 0; n < 6; n++) {
          const x = 96 + n * 13,
            y = -82 - n * 4;
          path('M' + x + ' ' + y + ' l-10 11', 2.7);
        }
        c.restore();
      }
      path('M8 62 Q24 -89 168 -121 Q76 -73 54 -5 Q47 32 8 62Z');
      path('M15 19 Q42 -114 191 -138', 5);
      c.restore();
    }
  } else {
    // Distinct crests sit above the target, facing the camera.
    c.shadowColor = 'white';
    c.shadowBlur = 9;
    const crest: Record<string, string> = {
      haste: 'M-161 104L0 -40L161 104L0 35ZM-188 -4L0 -202L188 -4L0 -107Z',
      slow: 'M-130 -159H130M-130 159H130M-97 -158C-97 -34 98 -32 98 157M97 -158C97 -34 -98 -32 -98 157',
      bless:
        'M0 -220L27 -46L167 -18L27 13L0 211L-27 13L-167 -18L-27 -46ZM-154 -166L-52 -87L-62 -54ZM154 -166L52 -87L62 -54Z',
      stoneskin:
        'M0 -196Q82 -139 155 -149C152 31 120 122 0 203C-120 122 -152 31 -155 -149Q-82 -139 0 -196ZM0 -144V133M-98 -86L0 -27L98 -86',
      curse:
        'M-203 -185Q-183 -48 -92 -97L0 -141L92 -97Q183 -48 203 -185Q188 -16 121 -12L89 86L13 164L37 58L75 23L102 -54L0 -81L-102 -54L-75 23L-37 58L-13 164L-89 86L-121 -12Q-188 -16 -203 -185ZM-64 -33L-10 -14L-25 12ZM64 -33L10 -14L25 12Z',
      heal: 'M0 -198L55 -153L25 -36L148 -58L193 0L148 58L25 36L55 153L0 198L-55 153L-25 36L-148 58L-193 0L-148 -58L-25 -36L-55 -153Z',
      resurrect: 'M0 -206L34 -41L122 -7L34 21L0 198L-34 21L-122 -7L-34 -41Z',
    };
    if (id === 'slow') path('M-59 -85H59L0 -23ZM-67 124L0 59L67 124Z');
    if (id === 'heal')
      radial(4, () => {
        path('M68 -50Q117 -58 137 -137Q58 -117 50 -68Q82 -81 104 -104Z');
        path('M160 -67Q127 -140 67 -160', 7);
      });
    path(crest[id], id === 'slow' || id === 'stoneskin' ? 21 : 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  masks.set(id, tex);
  return tex;
}

// A single faceted, coloured mesh keeps the feather detail and polished
// highlights of each individual arrow legible from the tactical camera.
export function arrowArt(arcane: boolean) {
  const verts: number[] = [],
    colors: number[] = [];
  type P = [number, number, number];
  function face(c: number, ...points: P[]) {
    const rgb = new THREE.Color(c);
    for (let i = 2; i < points.length; i++)
      for (const p of [points[0], points[i - 1], points[i]]) {
        verts.push(...p);
        colors.push(rgb.r, rgb.g, rgb.b);
      }
  }
  const ink = arcane ? 0x56baff : 0x562c1a,
    trim = arcane ? 0xf4ffff : 0xffce63;
  for (let i = 0; i < 8; i++) {
    const p = (a: number, r: number, z: number): P => [r * Math.cos((a * Math.PI) / 4), r * Math.sin((a * Math.PI) / 4), z];
    for (const [z, end, r, col] of [
      [-0.71, -0.11, 0.018, i < 4 ? 0xc48442 : ink],
      [-0.76, -0.69, 0.022, trim],
      [-0.24, -0.195, 0.023, trim],
      [-0.61, -0.58, 0.025, trim],
    ]) {
      face(arcane ? trim : col, p(i, r, z), p(i + 1, r, z), p(i + 1, r, end), p(i, r, end));
    }
    if (i % 2) continue;
    face(i % 4 ? 0xfff7db : trim, p(i, 0, -0.705), p(i, 0.081, -0.77), p(i, 0.071, -0.624), p(i, 0, -0.505));
    face(arcane ? ink : 0x943823, p(i, 0.024, -0.687), p(i, 0.078, -0.716), p(i, 0.075, -0.679), p(i, 0.024, -0.653));
    const tip: P = [0, 0, 0.095],
      wing = p(i, 0.094, -0.197);
    face(arcane ? ink : 0x678297, tip, wing, p(i + 2, 0.025, -0.137));
    face(0xffffff, tip, wing, p(i - 2, 0.025, -0.137));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }));
}
// Turbulent fronts for smoke, rolling fire and the collapsing core of Implosion.
export function plumeMaterial(mode: 'fire' | 'ash' | 'vortex') {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { phase: { value: 0 }, seed: { value: Math.random() * 12 } },
    defines: { [mode.toUpperCase()]: 1 },
    vertexShader: `
      varying vec2 xy;
      void main(){
        xy=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      uniform float phase,seed;
      float hash(vec2 p){
        vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float noise(vec2 p){
        vec2 f=fract(p),i=floor(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
      }
      float clouds(vec2 p) {
        mat2 M=mat2(1.72,-1.21,1.21,1.72);
        float v=0.,a=.54;
        for(int i=0;i<5;i++){v+=noise(p)*a;p=M*p+3.4;a*=.48;}
        return v;
      }
      void main(){
        vec2 p=xy;
        float r=length(p);
        if(r>=1.)discard;
        #ifdef VORTEX
          float a=phase*9.+r*8.;
          vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
          float f=clouds(q*vec2(3.,8.)+seed);
          float rim=.405+.061*f;
          float hot=exp(-18.*abs(r-rim));
          float plasma=(1.-smoothstep(.4,1.,r))*(.16+1.4*f*f);
          vec3 rgb=vec3(.016,.002,.036)+vec3(.95,.026,.245)*plasma+vec3(2.,.71,1.)*hot;
          rgb*=smoothstep(rim-.06,rim,r);
          float alpha=clamp((1.-smoothstep(.39,.95,r))*(.62+f)+hot,0.,1.);
        #else
          vec2 v=p*2.9+vec2(seed,-2.4*phase);
          float f=clouds(v+1.65*clouds(v*.88+seed));
          float density=1.-r+1.22*(f-.54);
          #ifdef FIRE
            float heat=density-.27*phase;
            vec3 rgb=mix(vec3(.27,.008,.001),vec3(1.,.079,.002),smoothstep(.03,.32,heat));
            rgb=mix(rgb,vec3(1.45,.67,.024),smoothstep(.29,.6,heat));
            rgb=mix(rgb,vec3(1.7,1.4,.83),smoothstep(.55,.9,heat));
            float alpha=smoothstep(.025,.31,heat)*(1.-smoothstep(.74,1.,r));
          #else
            vec3 rgb=mix(vec3(.044,.023,.032),vec3(.31,.23,.184),f*f);
            float alpha=.73*smoothstep(.04,.55,density)*(1.-smoothstep(.6,1.,r));
          #endif
        #endif
        gl_FragColor=vec4(rgb,alpha*(1.-smoothstep(.57,1.,phase)));
        #include <colorspace_fragment>
      }`,
  });
}
