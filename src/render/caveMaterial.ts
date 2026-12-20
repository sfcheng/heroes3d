import * as THREE from 'three';
import { applyExploration } from './daylight';
import { caveTextures, strata } from './textures';

/** The same stone and sediments carry through from exploration to combat.
 * In the world mesh, cover holds wall, frost and lava coverage. Climate
 * stores spill light baked from the neighbouring tiles and formations. */
export function caveMaterial(clock: { value: number }, adventure = true) {
  const { soil, cliff, volcanic } = strata;
  const material = new THREE.MeshStandardMaterial({
    map: volcanic.color,
    normalMap: volcanic.normal,
    roughness: 0.87,
    vertexColors: adventure,
    envMapIntensity: 0.55,
  });
  void caveTextures().then(({ color, normal }) => {
    material.map = color;
    material.normalMap = normal;
  });
  material.customProgramCacheKey = () => (adventure ? 'cavern' : 'cavern-battle');
  material.onBeforeCompile = (shader) => {
    const maps = {
      silt: soil.color,
      siltN: soil.normal,
      shale: cliff.color,
      shaleN: cliff.normal,
      cinder: volcanic.color,
      cinderN: volcanic.normal,
    };
    for (const [key, value] of Object.entries(maps)) shader.uniforms[key] = { value };
    shader.uniforms.caveTime = clock;
    if (adventure) {
      shader.vertexShader =
        `
        attribute vec3 cover;
        attribute vec4 climate;
        varying vec3 banks;
        varying vec4 spill;
        varying float elevation;
      ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        banks = cover;
        spill = climate;
        elevation = position.y;
      `,
        );
      applyExploration(shader);
    }
    shader.fragmentShader =
      `
      uniform sampler2D silt, siltN, shale, shaleN, cinder, cinderN;
      uniform float caveTime;
      ${
        adventure
          ? 'varying vec3 banks; varying vec4 spill; varying float elevation;'
          : 'const vec3 banks = vec3(0.); const vec4 spill = vec4(0.); const float elevation = .1;'
      }
      float vein(vec2 p) {
        vec2 i=floor(p), t=fract(p);
        t=t*t*(3.-2.*t);
        // Evaluate shared corners identically, including far from the origin.
        vec4 q=(i.x+vec4(0.,1.,0.,1.))*127.1+(i.y+vec4(0.,0.,1.,1.))*311.7;
        vec4 n=fract(sin(q)*43758.5453);
        return mix(mix(n.x,n.y,t.x),mix(n.z,n.w,t.x),t.y);
      }
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        // Erode the slabs at two unrelated scales and directions. Change
        // the dominant exposure locally, preserving ridges instead of averaging.
        vec2 p = vMapUv * ${adventure ? '3.4' : '4.2'};
        vec2 bend = vec2(vein(p*.24),vein(p*.19+53.))-.5;
        vec2 q = p + bend*1.48;
        mat2 tilt = mat2(.6,-.8,.8,.6);
        vec2 a = q*.091;
        vec2 b = tilt*(p*.167-bend*.12)+.62;
        vec3 broad = texture2D(map,a).rgb;
        vec3 broken = texture2D(map,b).rgb;
        float chips = vein(q*1.32);
        float strataMix = vein(q*.37+47.) + (chips-.5)*.24;
        float cut = smoothstep(.39,.59,strataMix+.53*(broken.g-broad.g));
        vec3 layer = max(vec3(.016),mix(broad,broken,cut)*1.52-.078);
        vec3 na = texture2D(normalMap,a).xyz * 2.-1.;
        vec3 nb = texture2D(normalMap,b).xyz * 2.-1.;
        nb.xy = nb.xy*tilt;
        vec3 slope = mix(na,nb,cut);

        // Loose sediment banks, damp hollows and iron staining follow
        // contours many tiles across, independent of the stone's repeat.
        vec2 earthUv = q*.285;
        vec3 grit = texture2D(silt,earthUv).rgb;
        float fines = clamp((grit.g-.16)*1.7,-.25,.29);
        float bank = .7*vein(q*.145+7.)+.3*vein(p*.73);
        float earth = smoothstep(.55,.89,bank+fines*.43-.28*(layer.g-.15));
        float salt = smoothstep(.43,.77,bend.y+.5+.4*fines);
        vec3 bed = layer*mix(vec3(.62,.77,.93),vec3(1.22,1.02,.86),salt);
        bed = mix(bed,grit*vec3(.49,.55,.63),earth*.7);
        slope = mix(slope, texture2D(siltN,earthUv).rgb*2.-1.,earth*.65);
        float damp = smoothstep(.51,.75,vein(q*.32+93.)+.11*chips-.2*layer.g);
        float rim = smoothstep(.025,.76,spill.x+fines*.54);
        float humid = max(damp*.68,rim);
        bed *= mix(vec3(1.),vec3(.34,.65,.75),humid);
        float moss = smoothstep(.54,.81, .7*vein(p*.59)+.3*chips+fines*.6)*(1.-earth);
        bed = mix(bed,grit.g*vec3(.31,.69,.34),moss*min(1.,rim+.54*salt));

        // Cliff strata run across the slope. The lifted UVs prevent the
        // sheer cut banks from stretching a patch of the floor vertically.
        float wall = smoothstep(.13,.67,banks.x+.22*fines);
        vec2 ledge = vec2(q.x*.23+q.y*.12,q.y*.22-q.x*.18+elevation*.6);
        vec3 face = texture2D(shale,ledge).rgb;
        float band = vein(vec2(q.x*.18,elevation*4.+bend.x+.19*q.y));
        face=mix(face,broken,.69*smoothstep(1.08,1.9,elevation));
        face *= mix(vec3(.19,.23,.31),vec3(.59,.52,.47),band+.27*fines);
        bed = mix(bed,face,wall);
        slope=mix(slope,texture2D(shaleN,ledge).rgb*2.-1.,wall);
        float occlusion = 1.-.52*spill.z*(1.-wall*.67);
        bed *= occlusion * (.49+.59*vein(q*.09));
        // Frostfire's northern galleries gather frost in recesses. The
        // waterline remains darker where it undercuts the calcite shelf.
        float ice = banks.y*smoothstep(.22,.79,.46*bank+.38*salt+.36*chips+fines*.64);
        bed = mix(bed,vec3(.24,.45,.58)*(.54+layer.g*2.3)*(1.-.58*wall),ice);
        slope *= vec3(1.-.42*ice,1.-.42*ice,1.);
        float lava = smoothstep(.28,.67,banks.z+.4*fines+.2*(chips-.5));
        vec2 cracks = b*1.48 + bend*.091;
        vec3 crust = texture2D(cinder,cracks).rgb;
        float seam = 1.-smoothstep(.021,.128,crust.g+.054*(chips-.5));
        float heat = lava*(.89+.11*sin(caveTime*1.4+q.x+q.y*2.));
        slope = mix(slope,texture2D(cinderN,cracks).rgb*2.-1.,lava);
        bed = mix(bed,crust*.15,lava);
        diffuseColor.rgb *= bed;
        vec3 lit = (.22+bed*5.)*occlusion;
        totalEmissiveRadiance += heat*mix(vec3(.044,.005,.002),vec3(5.6,.91,.024),seam*seam);
        totalEmissiveRadiance += lit*(vec3(.37,.042,.002)*spill.y*spill.y*(1.-lava)
            + vec3(.004,.063,.085)*rim*rim + vec3(.02,.19,.29)*spill.w*spill.w);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(.9,.31,humid*(1.-wall));
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        slope.xy *= (1.06-.29*humid);
        normal = normalize(tbn*slope);
      `,
        );
  };
  return material;
}
