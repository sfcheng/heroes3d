import * as THREE from 'three';

// A small linear radiance map gives curved metal an actual sky and a dark
// horizon to reflect. Shared by both scenes and prefiltered once by Three.
function daylight() {
  const width = 256,
    height = 128;
  const data = new Uint16Array(width * height * 4);
  const sun = new THREE.Vector3(14, 19, 9).normalize();
  const dir = new THREE.Vector3(),
    color = new THREE.Color();
  const high = new THREE.Color(0.38, 0.6, 1.08);
  const haze = new THREE.Color(1.43, 1.46, 1.49);
  const ground = new THREE.Color(0.18, 0.148, 0.081);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const lat = Math.PI * ((y + 0.5) / height - 0.5),
        az = Math.PI * ((2 * (x + 0.5)) / width - 1);
      dir.set(Math.cos(lat) * Math.cos(az), Math.sin(lat), Math.cos(lat) * Math.sin(az));
      const ridge = 0.028 + 0.043 * Math.sin(az * 7) + 0.029 * Math.cos(az * 13);
      const h = dir.y - ridge;
      if (h > 0) color.copy(haze).lerp(high, Math.sqrt(Math.min(1, h)));
      else color.copy(ground).multiplyScalar(0.6 + 0.48 * Math.abs(h) + 0.23 * Math.sin(az * 4));
      const lobe = Math.pow(Math.max(0, dir.dot(sun)), 80) * 4.4;
      const i = (y * width + x) * 4;
      data[i] = THREE.DataUtils.toHalfFloat(color.r + lobe);
      data[i + 1] = THREE.DataUtils.toHalfFloat(color.g + lobe * 0.84);
      data[i + 2] = THREE.DataUtils.toHalfFloat(color.b + lobe * 0.63);
      data[i + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}
export const sky = daylight();

/** Shade both surfaces after lighting so reflections don't reveal unseen tiles. */
export function applyExploration(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader =
    'attribute float exploration; varying float explored;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nexplored = exploration;');
  shader.fragmentShader =
    'varying float explored;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight = mix(vec3(.00212,.00335,.007),outgoingLight,smoothstep(.03,.98,explored));
    #include <opaque_fragment>`,
    );
}

// Displace two independent wave trains in the fragment shader. Depth is
// measured against the same triangles used by the map, including the shore.
export function seaMaterial(clock: { value: number }, caveStart = 1e4) {
  const material = new THREE.MeshStandardMaterial({
    transparent: true,
    vertexColors: true,
    roughness: 0.39,
    metalness: 0.09,
    depthWrite: false,
    envMapIntensity: 0.47,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tide = clock;
    shader.uniforms.caveStart = { value: caveStart };
    shader.vertexShader =
      `attribute float floorY;
      varying vec2 seaPosition;
      varying float bed;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        seaPosition=position.xz;
        bed=floorY;
      `,
      );
    shader.fragmentShader =
      `
      uniform float tide;
      uniform float caveStart;
      varying vec2 seaPosition;
      varying float bed;
      float wave(vec2 p){
        return sin(p.x*17.3+p.y*6.+tide*1.5+2.*sin(8.*p.y+p.x+tide*.83))*.46
          + sin(p.y*29.3+p.x*7.2-tide*1.21+sin(p.y*3.6+p.x*4.7))*.33
          + sin(p.x*10.1-p.y*31.+tide*1.31+sin(p.x*15.3-tide*.76))*.21;
      }
    ` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
        vec2 p=seaPosition;
        bool cave=p.y>=caveStart;
        if (cave) p+=.18*vec2(sin(p.x*2.8+.24*tide+p.y),sin(p.y*3.6-p.x*.8));
        float w=wave(p);
        vec2 slope=vec2(wave(p+vec2(.012,0.))-w,wave(p+vec2(0.,.012))-w);
        normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y)*(cave?.29:.67));
        float depth=max(0.,-.18+.015*sin(tide*.8)-bed);
        float foam=(1.-smoothstep(.003,.04,depth+.018*w+.013*sin(2.*tide+p.y*3.)));
        float crest=smoothstep(.78,.99,w);
        if (cave) {
          // Sheltered pools have small ripples and a luminous mineral rim.
          crest=0.;
          foam*=.39;
          float light = wave(p*.45+vec2(9.,-4.));
          float caustic = 1.-smoothstep(.015,.16,abs(w+.36*light));
          totalEmissiveRadiance += vec3(.004,.19,.20)*(.04+exp(-depth*11.))*(1.+.35*w);
          totalEmissiveRadiance += vec3(.002,.073,.094)*caustic*(.41+.47*light)*exp(-depth*4.);
        }
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.88,.84),foam*(.74+.25*w)+crest*.049);
        diffuseColor.a=.64+.33*smoothstep(0.,.25,depth);
      `,
      );
    applyExploration(shader);
  };
  return material;
}
