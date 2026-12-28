import * as THREE from 'three';
import { applyExploration } from './daylight';
import surfaceUrl from '../art/surfaces.webp';
import groundUrl from '../art/terrain.webp';
import basaltUrl from '../art/basalt.webp';
import caveUrl from '../art/cave-floor.webp';
import masonryUrl from '../art/masonry.webp';

async function loadSheet(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}
const [surfaces, terrain, basalt, masonry] = await Promise.all([surfaceUrl, groundUrl, basaltUrl, masonryUrl].map(loadSheet));

// Atlas order. The numbers specify albedo brightness, contrast, relief, roughness
// and metalness. Face and cloth detail need very different lighting responses.
const charts = {
  wood: [0.83, 0.96, 1.3, 0.83, 0],
  bark: [0.78, 1, 1.6, 0.93, 0],
  stone: [0.84, 1.1, 1.55, 0.9, 0],
  metal: [0.86, 1.44, 1.38, 0.31, 0.72],
  cloth: [0.85, 1.24, 1.2, 0.8, 0],
  leather: [0.8, 0.94, 1.12, 0.58, 0.01],
  skin: [0.956, 0.32, 0.33, 0.65, 0],
  crag: [0.86, 1.12, 1.65, 0.87, 0],
  roof: [0.84, 1.06, 1.2, 0.79, 0.03],
  gold: [0.88, 1.06, 1.18, 0.31, 0.69],
  plain: [0.935, 0.39, 0.5, 0.74, 0.02],
  feather: [0.9, 0.86, 0.74, 0.74, 0],
  fur: [0.865, 0.98, 1, 0.81, 0],
  scale: [0.812, 1.18, 1.65, 0.41, 0.19],
  membrane: [0.87, 1.42, 1.53, 0.59, 0],
  mail: [0.76, 1, 1.5, 0.49, 0.62],
};
export type TexKind = keyof typeof charts;
const kinds = Object.keys(charts) as TexKind[];
const tile = 320;
const gutter = 6;
const pixels = tile - gutter * 2;
const clamp = THREE.MathUtils.clamp;

export function atlasUV(kind: TexKind, u: number, v: number): [number, number] {
  const i = kinds.indexOf(kind);
  const x = (i % 4) * tile + gutter + 0.5 + clamp(u, 0, 1) * (pixels - 1);
  const y = (3 - Math.floor(i / 4)) * tile + gutter + 0.5 + clamp(v, 0, 1) * (pixels - 1);
  return [x / (4 * tile), y / (4 * tile)];
}

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
}

function texture(ctx: CanvasRenderingContext2D, color = false, repeat = false) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = repeat ? 8 : 4;
  return map;
}

function sample(image: HTMLImageElement, cols: number, i: number, size: number) {
  const w = image.naturalWidth / cols;
  const ctx = canvas(size);
  ctx.drawImage(image, (i % cols) * w + 4, Math.floor(i / cols) * w + 4, w - 8, w - 8, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size);
}

// Derive a tangent-space normal from the luminance of each isolated cell.
function relief(data: ImageData, gain: number) {
  const size = data.width,
    out = new ImageData(size, size);
  const src = data.data,
    dst = out.data;
  for (let y = 0; y < size; y++) {
    const above = ((y + size - 1) % size) * size,
      below = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const left = (x + size - 1) % size,
        right = (x + 1) % size;
      const dx = ((src[4 * (y * size + left) + 1] - src[4 * (y * size + right) + 1]) * gain) / 255;
      const dy = ((src[4 * (below + x) + 1] - src[4 * (above + x) + 1]) * gain) / 255;
      const k = 127 / Math.sqrt(1 + dx * dx + dy * dy),
        offset = (y * size + x) * 4;
      dst[offset] = 128 + k * dx;
      dst[offset + 1] = 128 + k * dy;
      dst[offset + 2] = 128 + k;
      dst[offset + 3] = 255;
    }
  }
  return out;
}

function makeAtlas() {
  const paint = canvas(4 * tile),
    normals = canvas(4 * tile),
    response = canvas(4 * tile);
  kinds.forEach((kind, i) => {
    const [light, contrast, gain, rough, metal] = charts[kind];
    const input = (kind === 'crag' ? sample(terrain, 2, 3, pixels) : sample(surfaces, 4, i, pixels)).data;
    let average = 0;
    for (let j = 0; j < input.length; j += 4) average += input[j];
    average /= pixels * pixels;
    const surface = new ImageData(tile, tile),
      orm = new ImageData(tile, tile);
    const rgb = surface.data,
      props = orm.data;
    // Extrude the texture into a gutter to keep mip levels from bleeding.
    for (let y = 0; y < tile; y++)
      for (let x = 0; x < tile; x++) {
        const u = clamp(x - gutter, 0, pixels - 1),
          v = clamp(y - gutter, 0, pixels - 1);
        const d = (input[(v * pixels + u) * 4] - average) * contrast;
        const j = (y * tile + x) * 4;
        rgb[j] = rgb[j + 1] = rgb[j + 2] = light * 255 + d;
        props[j] = 255;
        props[j + 1] = rough * 255 - 0.51 * d;
        props[j + 2] = metal * (255 + Math.min(d, 0));
        props[j + 3] = rgb[j + 3] = 255;
      }
    const x = (i % 4) * tile,
      y = Math.floor(i / 4) * tile;
    paint.putImageData(surface, x, y);
    response.putImageData(orm, x, y);
    normals.putImageData(relief(surface, gain), x, y);
  });
  return { color: texture(paint, true), normal: texture(normals), response: texture(response) };
}
const atlas = makeAtlas();
export const DETAIL_MAP = atlas.color;
export const DETAIL_NORMAL = atlas.normal;
export const DETAIL_ROUGH = atlas.response;
export const DETAIL_METAL = atlas.response;

// Store architectural pigment and relief together. The material repeats each
// quadrant at building scale, independent of the general-purpose prop atlas.
function architectureMap() {
  const size = 608;
  const atlas = canvas(size * 2);
  for (let i=0; i<4; i++) {
    const tile = sample(masonry,2,i,size);
    const rgba = tile.data;
    let mean = 0;
    for(let j=0;j<rgba.length;j+=4) {
      const l = .28*rgba[j]+.62*rgba[j+1]+.1*rgba[j+2];
      rgba[j+1]=l;
      mean+=l;
    }
    mean/=size*size;
    const slopes = relief(tile,[2.3,2,1.5,1.6][i]).data;
    for(let j=0;j<rgba.length;j+=4) {
      rgba[j] = 128+(rgba[j+1]-mean)*1.15;
      rgba[j+1] = slopes[j];
      rgba[j+2] = slopes[j+1];
    }
    atlas.putImageData(tile,(i%2)*size,Math.floor(i/2)*size);
  }
  return texture(atlas);
}
export const ARCHITECTURE_MAP = architectureMap();
export const surfaceIndex = (kind: TexKind) => kinds.indexOf(kind);

// Cross-fade opposing margins in the same phase so both height and colour
// stay continuous when tiles repeat. Use a narrow blend on paving stones.
function landscapeTile(i: number, sheet?: HTMLImageElement) {
  const size = i >= 4 ? 1024 : 560,
    blend = i >= 4 ? 110 : i === 2 ? 12 : 52;
  const data = i >= 4 ? sample(sheet ?? basalt, 1, 0, size + blend) : sample(terrain, 2, i, size + blend),
    stride = data.width;
  const albedo = new ImageData(size, size),
    src = data.data,
    dst = albedo.data;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const j = 4 * (y * size + x),
        p = 4 * (y * stride + x);
      const sx = THREE.MathUtils.smoothstep(x, 0, blend),
        sy = THREE.MathUtils.smoothstep(y, 0, blend);
      for (let k = 0; k < 3; k++) {
        const a = p + k,
          b = p + k + size * 4,
          c = p + k + size * stride * 4,
          d = c + size * 4;
        const top = sx === 1 ? src[a] : src[a] * sx + src[b] * (1 - sx);
        dst[j + k] = sy === 1 ? top : top * sy + (sx === 1 ? src[c] : src[c] * sx + src[d] * (1 - sx)) * (1 - sy);
      }
      dst[j + 3] = 255;
    }
  const paint = canvas(size),
    normals = canvas(size);
  paint.putImageData(albedo, 0, 0);
  normals.putImageData(relief(albedo, [1.5, 1.35, 2.45, 2.3, 2.7, 3.4][i]), 0, 0);
  return { color: texture(paint, true, true), normal: texture(normals, false, true) };
}
const [grass, soil, pavers, cliff, volcanic] = [0, 1, 2, 3, 4].map(i => landscapeTile(i));

// Single-level campaigns never request cave art. Both cave views share the
// same decoded pair, including across saved-game loads.
export const strata = { soil, cliff, volcanic };
let bedrock: Promise<ReturnType<typeof landscapeTile>> | undefined;
export function caveTextures() {
  return bedrock ??= loadSheet(caveUrl).then(image => landscapeTile(5, image)).catch(() => volcanic);
}

export function groundMaterial(color?: number, meadow = false, road = false, ash = false, climate?: 'snow' | 'marsh') {
  const adventure = color === undefined;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: adventure,
    color: color ?? 0xffffff,
    map: soil.color,
    roughness: 0.93,
    normalMap: soil.normal,
    normalScale: new THREE.Vector2(0.84, 0.84),
  });
  material.onBeforeCompile = (shader) => {
    const layers = {
      turfMap: grass.color,
      turfNormal: grass.normal,
      roadMap: pavers.color,
      roadNormal: pavers.normal,
      rockMap: cliff.color,
      rockNormal: cliff.normal,
      basaltMap: volcanic.color,
      basaltNormal: volcanic.normal,
    };
    for (const [k, v] of Object.entries(layers)) shader.uniforms[k] = { value: v };
    shader.uniforms.cover = { value: new THREE.Vector3(+meadow, +road, 0) };
    if (!adventure) shader.uniforms.region = {
      value: new THREE.Vector4(climate === 'snow' ? .94 : 0, 0, climate === 'marsh' ? .92 : 0, +ash),
    };
    shader.vertexShader =
      'varying vec3 weights;\n' +
      (adventure ? 'attribute' : 'uniform') +
      ' vec3 cover;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nweights = cover;');
    shader.fragmentShader =
      `
      varying vec3 weights;
      ${adventure ? 'varying' : 'uniform'} vec4 region;
      uniform sampler2D turfMap, turfNormal, roadMap, roadNormal, rockMap, rockNormal;
      uniform sampler2D basaltMap, basaltNormal;
      float terrainNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        vec4 x = i.x + vec4(0.,1.,0.,1.);
        vec4 y = i.y + vec4(0.,0.,1.,1.);
        vec4 n = fract(sin(x*127.1 + y*311.7)*43758.5453);
        return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
      }
      vec3 blendLand(vec3 dirt, vec3 turf, vec3 stone, vec3 rock, vec3 w) {
        return mix(mix(mix(dirt,turf,w.x),stone,w.y),rock,w.z);
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 st=vMapUv;
        vec2 warp=vec2(terrainNoise(st*.87),terrainNoise(st*.93+41.))-.5;
        vec2 rocky=st*1.18 + warp*.44;
        vec2 field=st*1.74 + warp*.35;
        vec2 route=st*1.38 + warp*.17;
        vec3 soilColor=texture2D(map,st).rgb;
        vec3 lawn=texture2D(turfMap,field).rgb;
        vec2 second=mat2(.74,-.673,.673,.74)*field*.8;
        lawn=mix(lawn,texture2D(turfMap,second).rgb,.36);
        vec3 stone=texture2D(roadMap,route).rgb;
        vec3 rock=texture2D(rockMap,rocky).rgb;
        float seam=terrainNoise(st*3.4 + 16.);
        stone*=.74+.32*seam;
        float patchTone=texture2D(turfMap,st*.231).g;
        float mottling=clamp((patchTone-.14)*1.7,-.2,.22);
        float noiseEdge=clamp((soilColor.r-.36)*.61+(lawn.g-.18)*.45,-.17,.17);
        vec3 w=vec3(
          smoothstep(.21,.75,weights.x+noiseEdge+mottling*.25),
          smoothstep(.36,.66,weights.y+.58*noiseEdge+.15*(seam-.5)),
          smoothstep(.15,.69,weights.z+noiseEdge));
        lawn=mix(lawn,vec3(dot(lawn,vec3(.3,.55,.15))),.14)*vec3(.9,1.1,1.36);
        vec3 land=blendLand(soilColor,lawn,stone,rock,w);
        land *= mix(vec3(.72,.90,.91),vec3(1.14,1.03,.8),.5+2.*mottling)*(.99+mottling*.6);
        vec3 landNormal=blendLand(texture2D(normalMap,st).rgb,texture2D(turfNormal,field).rgb,
          texture2D(roadNormal,route).rgb,texture2D(rockNormal,rocky).rgb,w);
        // Two independent strata. Choose one locally so cracks stay sharp.
        // Rotate the second normal back into the tangent frame of the first.
        mat2 turn=mat2(.8,-.6,.6,.8);
        vec2 base=st*.43 + warp*.095;
        vec2 fault=turn*st*.64 + warp*.14 + .37;
        vec2 bx=dFdx(base), by=dFdy(base), fx=dFdx(fault), fy=dFdy(fault);
        vec3 depositColor=land, depositNormal=landNormal;
        if (region.w+region.y > 0.) {
          float deposit=terrainNoise(st*1.37 + warp*.75);
          vec3 slab=textureGrad(basaltMap,base,bx,by).rgb;
          vec3 rubble=textureGrad(basaltMap,fault,fx,fy).rgb;
          float layer=smoothstep(.32,.61,deposit+.28*(seam-.5)+.53*(rubble.g-slab.g));
          depositColor=mix(slab,rubble,layer);
          vec3 n2=textureGrad(basaltNormal,fault,fx,fy).rgb;
          n2.xy=(n2.xy-.5)*turn+.5;
          depositNormal=mix(textureGrad(basaltNormal,base,bx,by).rgb,n2,layer);
          float dust=smoothstep(.46,.86,.69*terrainNoise(st*.76+23.)+.31*seam);
          float iron=smoothstep(.45,.83,warp.y+.5+noiseEdge*.65);
          depositColor*=mix(vec3(.72,.83,1.03),vec3(1.27,.75,.56),iron);
          depositColor=mix(depositColor,vec3(.27,.208,.151)*(.5+soilColor.g),dust*.74);
          float ashCover=smoothstep(.08,.72,region.w+.42*noiseEdge)*(1.-w.y);
          land=mix(land,depositColor,ashCover);
          landNormal=mix(landNormal,depositNormal,ashCover);
        }
        diffuseColor.rgb *= land;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 bump=landNormal*2.-1.;
        bump.xy *= normalScale;
        normal=normalize(tbn*bump);
      `,
        );
    if (adventure) {
      shader.vertexShader = 'attribute vec4 climate; varying vec4 region;\n' +
        shader.vertexShader.replace('weights = cover;', 'weights = cover; region = climate;');
    }
    if (adventure || climate) {
      shader.fragmentShader = shader.fragmentShader
        .replace('diffuseColor.rgb *= land;', `
          float drift = smoothstep(.18,.85,region.x + noiseEdge);
          float marsh = smoothstep(.18,.85,region.z + noiseEdge);
          float pool = marsh * smoothstep(.23,.31,patchTone + .24*noiseEdge + .085*sin(st.x*4.+sin(st.y*6.)));
          float magma = smoothstep(.2,.73,region.y + noiseEdge);
          float crust = 1.-smoothstep(.019,.134,depositColor.g + .056*(seam-.5));
          land = mix(land,vec3(.65,.78,.94)*(.7+soilColor.g*.86),drift);
          land = mix(land,mix(lawn*vec3(.81,.92,.63),vec3(.09,.39,.51),pool),marsh);
          land = mix(land,depositColor*.24,magma);
          landNormal=mix(landNormal,depositNormal,magma);
          diffuseColor.rgb *= land;
          totalEmissiveRadiance += magma*mix(vec3(.05,.004,.001),vec3(3.9,.58,.014),crust*crust);
          totalEmissiveRadiance += vec3(.5,.061,.002)*region.y*(1.-magma);
        `).replace('bump.xy *= normalScale;', 'bump.xy *= normalScale * (1.-drift*.6-pool*.8);');
      if (adventure) applyExploration(shader);
    }
  };
  material.customProgramCacheKey = () => (adventure ? 'adventure' : climate ? 'climate' : 'combat');
  return material;
}

export function repeatUVs(geo: THREE.BufferGeometry, su: number, sv: number) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
}
