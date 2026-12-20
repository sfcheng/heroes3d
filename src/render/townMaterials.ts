import * as THREE from 'three';
import { ARCHITECTURE_MAP, surfaceIndex } from './textures';
import { BAKED_MATERIAL } from './models';

// Keep the baked meshes in a single draw. The existing UV cell identifies
// the material. Project masonry in local space so each course crosses seams
// between separate facade pieces and remains stationary when the camera turns.
export function townMaterial(exterior = false) {
  const material = BAKED_MATERIAL.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.townDetail = { value: ARCHITECTURE_MAP };
    shader.uniforms.townScale = { value: exterior ? 2.45 : 1 };
    const varyings = `
      varying vec3 facadePosition;
      varying vec3 facadeNormal;
      varying float surfaceKind;
    `;
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      facadePosition = position;
      facadeNormal = normal;
      surfaceKind = floor(uv.x*4.) + 4.*(3.-floor(uv.y*4.));`,
      );
    shader.fragmentShader =
      varyings +
      `
      uniform sampler2D townDetail;
      uniform float townScale;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec3 loc = facadePosition*townScale;
        vec3 face = abs(facadeNormal);
        float kind = floor(surfaceKind+.5);
        bool stone = kind == ${surfaceIndex('stone')}.;
        bool roof = kind == ${surfaceIndex('roof')}.;
        bool wood = kind == ${surfaceIndex('wood')}.;
        bool gilded = kind == ${surfaceIndex('gold')}.;
        float detail = (stone||roof||wood||gilded) ? 1. : 0.;
        vec2 quadrant = vec2((roof||gilded) ? .5 : 0., (stone||roof) ? .5 : 0.);
        vec2 plane = (face.x > face.z) ? loc.zy : loc.xy;
        if(face.y>.89) plane=loc.xz;
        vec2 coords = plane * (gilded ? 1.46 : wood ? .86 : .67);
        if (roof) {
          // Use circumference UVs for turrets and slope height for the rows.
          coords = vec2((vMapUv.x*4.-.02)*3.12,loc.y*.93);
          if(face.y>.96) coords=loc.xz*.9;
        }
        vec3 sampleRGB = textureGrad(townDetail, quadrant+.005+.49*fract(coords),
          .49*dFdx(coords),.49*dFdy(coords)).rgb;
        float grain=clamp(.97 + (sampleRGB.r-.5)*2.18,.19,1.45);
        diffuseColor.rgb *= mix(1.,grain,detail);
        // Cavity shade at ground level, under balconies and under the eaves.
        diffuseColor.rgb *= (.59+.41*smoothstep(-.13,.7,loc.y))*(1.-.31*max(0.,-facadeNormal.y));
        float glass = float(kind == ${surfaceIndex('plain')}. && max(vColor.r,max(vColor.g,vColor.b))>.78);
        totalEmissiveRadiance += glass * .58 * diffuseColor.rgb;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        vec2 slope = (sampleRGB.gb*2.-1.)*.81;
        mat3 architecturalFrame = getTangentFrame(-vViewPosition,normal,coords);
        normal = normalize(normal + detail*(architecturalFrame*vec3(slope,0.)));
      `,
        );
  };
  return material;
}

// Shared by adventure towns. Interior sites keep their own material for
// independent hover lighting and the construction animation.
export const exteriorMaterial = townMaterial(true);
