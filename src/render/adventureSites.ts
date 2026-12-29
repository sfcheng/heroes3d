import * as THREE from 'three';
import { bake, box, cyl, cone, oval, put, rock, mesh, gem, patch, BRASS, WOOD } from './models';
import type { MapObj } from '../game/types';
import { SPELLS } from '../data/spells';

const timber = { tex: 'wood' } as const,
  stone = { tex: 'stone' } as const,
  cloth = { tex: 'cloth', double: true } as const;
const tau = 2 * Math.PI;

function ring(
  g: THREE.Group,
  radius: number,
  thickness: number,
  color: number,
  x: number,
  y: number,
  z: number,
  flat = false,
) {
  const hoop = mesh(new THREE.TorusGeometry(radius, thickness, 6, 32), color, { tex: 'gold' });
  g.add(put(hoop, x, y, z, flat ? Math.PI / 2 : 0));
}

/** Open sanctuary with a levitating illuminated manuscript. */
export function shrineModel(id:string) {
  const spell=SPELLS[id];
  const color={fireMagic:0xff6831,airMagic:0xb999ff,waterMagic:0x42cfff,earthMagic:0x64df80}[spell.school];
  const root=new THREE.Group(), temple=new THREE.Group(), book=new THREE.Group();
  for(let i=0;i<3;i++) {
    const r=.61-i*.055;
    temple.add(put(cyl(r-.02,r,.095,i===1?0x403759:0xc6bda9,8,stone),0,.05+i*.09,0));
  }
  ring(temple,.42,.018,BRASS,0,.275,0,true);
  for(const sign of [-1,1]) {
    const x=sign*.37;
    temple.add(put(cyl(.059,.087,.84,0xe1d7b9,8,stone),x,.69,-.18));
    for(const y of [.32,.42,1.02,1.11]) temple.add(put(cyl(.11,.114,.063,BRASS,8),x,y,-.18));
    temple.add(put(cone(.15,.37,0x393264,8),x,1.32,-.18));
    temple.add(put(gem(.055,color,{emissive:color}),x,1.52,-.18));
    const leaf=new THREE.Group();
    leaf.add(put(box(.34,.044,.46,0x782f2e),sign*.17,0,0));
    leaf.add(put(box(.315,.056,.425,0xffe8af),sign*.163,.047,0));
    for(let i=0;i<5;i++) leaf.add(put(box(i===0?.13:.22,.009,.018,i===0?color:0x765437),sign*.16,.079,i*.062-.13));
    leaf.rotation.z=sign*.32;
    book.add(leaf);
  }
  ring(temple,.37,.036,BRASS,0,1.02,-.18);
  for(let i=0;i<spell.level;i++) {
    const a=(i-(spell.level-1)/2)*.42;
    temple.add(put(gem(.052,color,{emissive:color}),.37*Math.sin(a),1.02+.37*Math.cos(a),-.14));
  }
  temple.add(put(cyl(.11,.21,.32,0x504865,8,stone),0,.43,.11));
  temple.add(put(cyl(.28,.16,.095,BRASS,8),0,.63,.11));
  const pages=bake(book);
  pages.rotation.x=.52;
  pages.position.z=.13;
  root.add(bake(temple),pages);
  root.userData.anim=(t:number)=>{pages.position.y=.87+.045*Math.sin(t*2);};
  return root;
}

/** Three gilded buttresses support an orrery. The heart changes colour on capture. */
export function beaconModel(color: number) {
  const base = new THREE.Group(), root = new THREE.Group(), crown = new THREE.Group();
  const gold = {tex:'gold'} as const;
  const dark = 0x413951;
  for (let i=0;i<4;i++) {
    const r = .62-i*.066;
    base.add(put(cyl(r-.02,r,.11,i%2?dark:0xb3a597,12,stone),0,i*.1+.045,0));
    ring(base,r-.016,.016,BRASS,0,i*.1+.1,0,true);
  }
  base.add(put(cyl(.18,.32,.53,dark,12,stone),0,.64,0));
  for(let i=0;i<6;i++) {
    const a = i*tau/6;
    const rib = new THREE.Group();
    rib.rotation.y = a;
    const tall = i%2===0;
    rib.add(put(cyl(.064,.115,tall?.91:.49,0xd0be93,6,stone),0,tall?.82:.6,.33,-.13));
    rib.add(put(cone(.1,.31,BRASS,6,gold),0,tall?1.4:.98,.27));
    rib.add(put(gem(.06,color),0,.49,.45));
    base.add(rib);
  }
  ring(base,.34,.045,BRASS,0,.85,0,true);
  root.add(bake(base));
  for (const sign of [-1,1]) {
    const hoop = new THREE.Group();
    ring(hoop,.405,.018,0xf6c765,0,0,0);
    hoop.rotation.y = sign*.85;
    hoop.rotation.x = .47;
    for (const end of [-1,1]) hoop.add(put(gem(.055,0xffdc75),end*.405,0,0));
    crown.add(hoop);
  }
  const heart = gem(.255,color,{ emissive:color });
  heart.scale.y = 1.64;
  const orbits = bake(crown);
  root.add(heart,orbits);
  root.userData.anim = (t:number) => {
    heart.position.y = orbits.position.y = 1.64+.05*Math.sin(t*2);
    heart.rotation.y = t*.76;
    orbits.rotation.y = -t*.52;
  };
  root.userData.anim(0);
  return root;
}

function booth(g: THREE.Group, width: number, color: number) {
  for (const side of [-1, 1]) {
    for (const z of [-0.29, 0.3]) g.add(put(cyl(0.021, 0.03, 0.78, WOOD, 7, timber), side * width * 0.46, 0.38, z));
    g.add(put(cone(0.05, 0.13, BRASS, 7), side * width * 0.46, 0.99, -0.06));
    g.add(put(box(0.05, 0.48, 0.055, WOOD, timber), side * width * 0.46, 0.734, -0.06));
  }
  g.add(put(box(width, 0.04, 0.06, BRASS), 0, 0.91, -0.06));
  for (let i = 0; i < 9; i++) {
    const shade = i % 2 ? 0xffe8b5 : color;
    const x = ((i - 4) * width) / 9;
    g.add(
      put(
        mesh(
          patch(3, 12, (u, v) => [
            ((u - 0.5) * width) / 9,
            0.94 - 0.29 * Math.abs(v * 2 - 1) ** 0.84 - 0.039 * Math.sin(u * Math.PI),
            v * 0.85 - 0.49,
          ]),
          shade,
          cloth,
        ),
        x,
        0,
        0,
      ),
    );
    g.add(
      put(
        mesh(
          patch(5, 2, (u, v) => [
            ((u - 0.5) * width) / 9,
            0.66 - v * (0.08 + 0.045 * Math.sin(Math.PI * u)),
            0.357 + 0.04 * v,
          ]),
          shade,
          cloth,
        ),
        x,
        0,
        0,
      ),
    );
  }
}
export function marketModel() {
  const g = new THREE.Group();
  g.add(put(cyl(0.62, 0.69, 0.12, 0x927658, 12, stone), 0, 0.007, 0));
  booth(g, 1.08, 0xb63235);
  for (let i = -3; i <= 3; i++)
    g.add(put(box(0.14, 0.27, 0.36, i % 2 ? WOOD : 0x91552d, timber), i * 0.144, 0.196, 0.17));
  g.add(put(box(1.06, 0.054, 0.4, 0x633113, timber), 0, 0.341, 0.17));
  for (let i = -2; i <= 2; i++) {
    const x = 0.199 * i;
    g.add(put(cyl(0.093, 0.069, 0.083, 0xb97c33, 10, timber), x, 0.401, 0.223));
    const pigment = [0x60a043, 0xd23d1d, 0xffc82e, 0x912d6c, 0xe57d22][i + 2];
    for (let j = 0; j < 8; j++)
      g.add(
        put(
          gem(0.033, pigment),
          x + 0.059 * Math.sin(j * 2.4),
          0.455 + 0.015 * (j % 3),
          0.228 + 0.059 * Math.cos(j * 2.4),
        ),
      );
  }
  for (const side of [-1, 1]) {
    const x = side * 0.54;
    g.add(put(cyl(0.119, 0.104, 0.29, 0x995521, 11, timber), x, 0.18, 0.38));
    for (const y of [0.09, 0.28]) g.add(put(cyl(0.124, 0.124, 0.026, 0x403b37, 11), x, y, 0.38));
    g.add(put(cone(0.108, 0.12, side > 0 ? 0xffbc38 : 0xc34324, 11), x, 0.37, 0.38));
  }
  // A brass balance is visible over the striped awning at map scale.
  g.add(put(cyl(0.025, 0.04, 0.46, BRASS, 8), 0, 1.12, -0.06), put(box(0.55, 0.039, 0.04, BRASS), 0, 1.305, -0.06));
  for (const side of [-1, 1]) {
    for (const j of [-1, 1])
      g.add(put(box(0.014, 0.184, 0.016, BRASS), side * 0.218 + 0.046 * j, 1.22, -0.06, 0, 0, 0.51 * j));
    g.add(put(cyl(0.117, 0.062, 0.06, BRASS, 12), side * 0.218, 1.127, -0.06));
  }
  return bake(g);
}

export function habitatModel(id: string) {
  const g = new THREE.Group();
  g.add(put(cyl(0.53, 0.58, 0.1, 0x696447, 10, stone), 0, 0, 0));
  if (id === 'archer') {
    booth(g, 0.89, 0x21634a);
    for (const side of [-1, 1])
      g.add(put(box(0.045, 0.72, 0.05, WOOD, timber), 0.08 + side * 0.157, 0.333, 0.37, 0, 0, 0.33 * side));
    for (let j = 0; j < 5; j++)
      g.add(
        put(
          cyl(0.263 - 0.052 * j, 0.263 - 0.052 * j, 0.053, j % 2 ? 0xffe5ac : 0xb72426, 24, cloth),
          0.08,
          0.395,
          0.394 + j * 0.012,
          Math.PI / 2,
        ),
      );
    for (let i = 0; i < 4; i++)
      g.add(put(box(0.02, 0.56, 0.022, 0xe3b577, timber), -0.37 + i * 0.04, 0.32, 0.29, 0.13, 0, -0.14));
  } else if (id === 'golem') {
    for (let i = 0; i < 4; i++)
      g.add(
        put(
          box(0.92 - i * 0.07, 0.142, 0.87 - i * 0.09, i % 2 ? 0x917665 : 0xb29776, stone),
          0,
          0.095 + i * 0.13,
          -0.08,
        ),
      );
    for (const side of [-1, 1]) {
      const x = 0.32 * side;
      g.add(put(cyl(0.097, 0.124, 0.88, 0xc28d56, 8, stone), x, 0.477, -0.196));
      for (const y of [0.19, 0.84]) g.add(put(cyl(0.147, 0.147, 0.074, BRASS, 8), x, y, -0.196));
      g.add(put(cone(0.14, 0.27, 0x237b81, 8), x, 1.012, -0.196));
    }
    ring(g, 0.24, 0.04, BRASS, 0, 0.81, -0.114);
    g.add(put(gem(0.145, 0x29f0fe), 0, 0.81, -0.108));
    for (const side of [-1, 1]) g.add(put(box(0.18, 0.25, 0.21, 0x757782, stone), side * 0.104, 0.429, 0.304));
    g.add(put(box(0.36, 0.21, 0.24, 0x827682, stone), 0, 0.635, 0.304));
    for (const side of [-1, 1]) g.add(put(box(0.066, 0.036, 0.04, 0x69ffff), side * 0.089, 0.655, 0.427));
  } else if (id === 'sprite') {
    for (let j = 0; j < 3; j++) {
      const x = (j - 1) * 0.31,
        y = j === 1 ? 0.94 : 0.58,
        z = j === 1 ? -0.16 : 0.12;
      g.add(put(cyl(0.055, 0.112, y, 0x57733a, 8, timber), x, y / 2, z));
      for (let i = 0; i < 7; i++) {
        const a = (i * tau) / 7;
        const petal = oval(
          i % 2 ? 0xffbef0 : 0xea60ba,
          'cloth',
          x + 0.16 * Math.sin(a),
          y,
          z + 0.16 * Math.cos(a),
          0.104,
          0.06,
          0.208,
          -0.41,
        );
        petal.rotation.order = 'YXZ';
        petal.rotation.y = a;
        g.add(petal);
      }
      g.add(put(gem(0.113, 0xffd976), x, y + 0.072, z));
      for (let i = 0; i < 4; i++)
        g.add(
          oval(
            0x70aa54,
            'cloth',
            x + 0.124 * (i % 2 ? 1 : -1),
            0.16 + 0.082 * i,
            z,
            0.19,
            0.063,
            0.095,
            0,
            i % 2 ? 0.47 : -0.47,
          ),
        );
    }
  } else {
    const nest = id === 'griffin';
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      if (!nest && Math.cos(a) > 0.58) continue;
      g.add(
        put(
          rock(0.23 + 0.044 * Math.sin(i), i % 2 ? 0x746961 : 0x948575, i),
          0.364 * Math.sin(a),
          0.19,
          0.319 * Math.cos(a),
        ),
      );
      if (nest) g.add(put(rock(0.217, 0x716766, i), 0.26 * Math.sin(a), 0.421, 0.26 * Math.cos(a)));
    }
    if (nest) {
      for (let i = 0; i < 30; i++) {
        const a = (i * tau) / 30;
        g.add(
          put(
            box(0.31, 0.038, 0.048, i % 2 ? 0xcc9949 : WOOD, timber),
            0.348 * Math.sin(a),
            0.61 + 0.082 * (i % 3),
            0.35 * Math.cos(a),
            0,
            a,
            0.18,
          ),
        );
      }
      for (let i = -1; i <= 1; i++)
        g.add(
          oval(0xffedc0, 'plain', i * 0.175, 0.718, i === 0 ? -0.093 : 0.087, 0.112, 0.182, 0.123, 0, -0.3 * i),
        );
    } else {
      g.add(oval(0x15141c, 'plain', 0, 0.208, 0.09, 0.294, 0.24, 0.22));
      g.add(put(rock(0.41, 0x756c64), 0, 0.495, -0.02));
      for (const side of [-1, 1]) {
        g.add(put(gem(0.035, 0xffb22d), side * 0.067, 0.212, 0.315));
        g.add(
          put(cone(0.18, 0.55, 0x2d6542, 8), 0.377 * side, 0.62, -0.22),
          put(cone(0.141, 0.52, 0x408256, 8), 0.377 * side, 0.816, -0.22),
        );
      }
    }
  }
  return bake(g);
}

export function dimensionDoor(mode: NonNullable<MapObj['doorMode']>) {
  const group = new THREE.Group(),
    frame = new THREE.Group();
  const twin = mode === 'both',
    exit = mode === 'exit';
  const hue = twin ? 0x30e9ff : 0xffa127;
  const glow = { emissive: hue };
  frame.add(put(cyl(0.565, 0.63, 0.172, 0x56435e, 12, stone), 0, -0.025, 0));
  ring(frame, 0.505, 0.026, BRASS, 0, 0.069, 0, true);
  for (const s of [-1, 1]) {
    frame.add(put(cyl(0.087, 0.156, 0.81, 0x484356, 8, stone), s * 0.507, 0.476, -0.237));
    for (const y of [0.166, 0.732, 0.83]) frame.add(put(cyl(0.142, 0.142, 0.068, BRASS, 8), s * 0.507, y, -0.237));
    const jewel = gem(0.105, hue, glow);
    jewel.scale.y = 1.7;
    group.add(put(jewel, s * 0.507, 1.032, -0.237));
  }
  for (let i = 0; i < 22; i++) {
    const a = (i * tau) / 22;
    frame.add(
      put(
        box(0.153, 0.126, 0.14, i % 2 ? 0x826f6e : 0x494454, stone),
        0.466 * Math.sin(a),
        0.71 + 0.594 * Math.cos(a),
        -0.27,
        0,
        0,
        -a,
      ),
    );
  }
  for (const r of [0.428, 0.524]) {
    const trim = mesh(new THREE.TorusGeometry(r, 0.023, 6, 40), BRASS, { tex: 'gold' });
    trim.scale.y = 1.266;
    frame.add(put(trim, 0, 0.71, -0.193));
  }
  // Opposed chevrons for return trips. A barred aperture marks arrival only.
  const arrow = exit ? 0xebb681 : hue;
  group.add(put(box(0.44, 0.045, 0.044, arrow, glow), 0, 1.515, -0.246));
  for (const side of twin ? [-1, 1] : [1])
    for (const j of [-1, 1])
      group.add(
        put(box(0.149, 0.047, 0.046, arrow, glow), side * 0.171, 1.515 + j * 0.05, -0.245, 0, 0, -side * j * 0.76),
      );
  if (exit) group.add(put(box(0.048, 0.251, 0.052, arrow, glow), 0.27, 1.515, -0.246));
  group.add(bake(frame));
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, tint: { value: new THREE.Color(hue) }, energy: { value: exit ? 0.34 : 1 } },
    vertexShader: `varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;uniform float t,energy; uniform vec3 tint;
      void main(){
        float r=length(p);
        float theta=atan(p.y,p.x)+5.*r+t*.86;
        float ripple=.16*sin(7.*theta+3.*t)+.23*sin(14.*p.y+t)+.2*sin(11.*p.x-t);
        float trail=pow(.5+.5*cos(3.*theta+ripple*4.-4.*r),3.);
        float light=.024+energy*(.7*pow(r,5.)+.39*trail*r+.75*exp(-r*r*33.));
        gl_FragColor=vec4(vec3(.014,.004,.027)+light*tint,1.);
        #include <colorspace_fragment>
      }`,
  });
  const portal = new THREE.Mesh(new THREE.CircleGeometry(0.447, 52), material);
  portal.scale.y = 1.27;
  group.add(put(portal, 0, 0.71, -0.239));
  group.rotation.y = 0.26;
  group.userData.vortex = material;
  group.userData.anim = (time: number) => {
    material.uniforms.t.value = time * (exit ? -0.47 : 1);
  };
  return group;
}
