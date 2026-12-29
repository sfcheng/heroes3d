import * as THREE from 'three';
import { bake, box, put, siegeSection } from './models';

/** Keep one draw call per standing section. Only detached pieces need their
 * own transforms, and only until they settle into the rubble. */
export function rampart(gate:boolean, tier:number, banner:number, tower:boolean, capacity:number) {
  const parts=siegeSection(gate,tier,banner,tower);
  const body=bake(parts);
  const timber=gate || !tier;
  const stages=new Map<THREE.Object3D,number>();
  const fractures=new THREE.Group();
  parts.add(fractures);
  parts.children.forEach((piece,i)=>{
    if(piece===fractures) return;
    const {y,z}=piece.position;
    // A notch spreads down from the parapet. Flanking pillars and the
    // load-bearing tower core survive until the actual breach.
    const core=tower && (Math.abs(z)<.001 || y>1.1);
    const support=core || y<.23 || Math.abs(z)>.76;
    const distance=Math.abs(z+.13)+Math.max(0,.96-y)*.64+.09*Math.sin(i*17);
    let stage=support ? capacity : Math.min(capacity,1+Math.floor(Math.max(0,distance)*capacity*.84));
    if(timber) {
      // Break the upper strap and its rivets together, leaving the lower
      // strap across the opening until the last shot.
      if(y===.65) stage=capacity-1;
      else if(y===.24 || Math.abs(z)>.59) stage=capacity;
      else stage=Math.abs(z+.08)<.24 ? 1 : capacity-1;
    }
    if(tower && y>2) stage=y>2.6?1:3;
    else if(tower && y>1.7) stage=piece.position.x<-.2?2:3;
    else if(!tower && !timber && piece.position.x!==0) stage=1;
    else if(!timber && z>.76 && y>.6) stage=capacity-1;
    stages.set(piece,stage);
  });
  function rebuild() {
    const old=body.geometry;
    body.geometry=bake(parts).geometry;
    old.dispose();
  }
  function strike(remaining:number) {
    const stage=capacity-remaining;
    const broken=remaining===0;
    const loose=new THREE.Group();
    body.add(loose);
    const falling=[...stages].filter(([,n])=>n===stage).map(([piece],i)=>{
      stages.delete(piece);
      loose.add(piece);
      const start=piece.position.clone(), rotation=piece.rotation.clone();
      const seed=i*13.23+stage*4.3;
      const delay=broken ? .045*start.y+.055*(1+Math.sin(seed)) : 0;
      const vx=(i%4 ? 1 : -1)*(.55+.45*Math.cos(seed)+.28*start.y);
      const vz=.68*Math.sin(seed*3);
      const vy=broken ? .6+.55*Math.sin(seed) : 1.45+.85*Math.cos(seed);
      const flight=(vy+Math.sqrt(vy*vy+32*start.y))/16;
      return (time:number)=>{
        const t=Math.max(0,time-delay);
        const bounce=Math.max(0,t-flight);
        const travel=Math.min(t,flight)+Math.min(.22,bounce)*.42;
        piece.position.set(start.x+vx*travel,.06+Math.max(0,start.y-.06+vy*t-8*t*t,1.38*bounce-8*bounce*bounce),start.z+vz*travel);
        piece.rotation.set(rotation.x+vz*travel*5,rotation.y+travel*Math.sin(seed),rotation.z-vx*travel*3);
        piece.visible=bounce<.18;
      };
    });
    // Permanent chips on both sides of the wall. Keep the centre of the
    // two-cell crossing low so units can walk through the ruins.
    const rubble=new THREE.Group();
    for(let i=0;i<(broken?34:7);i++) {
      const a=i*2.4+stage, edge=i%2?1:-1;
      const z=broken ? Math.sin(a)*.95 : Math.sin(a)*.46;
      const size=.048+.076*(1+Math.cos(a))*.5;
      const chip=timber ? box(size,.065,size*2.8,i%2?0x704024:0xaa7950,{tex:'wood'})
        : box(size*1.8,size,size*1.6,i%2?0x776959:0xb0a18d,{tex:'stone'});
      rubble.add(put(chip,edge*(.29+.26*Math.sin(a*3)),size*.37,z,.31,a,.36*Math.cos(a)));
    }
    if(!broken && tower) {
      // Fractures follow the curve of the exposed drum.
      for(const face of [-1,1]) {
        const crack=new THREE.Group();
        let y=1.46,z=.13*(stage-2);
        for(let j=0;j<4+stage;j++) {
          const dz=.095*Math.sin(j*4+stage*2);
          const r=.5-.04*y;
          const x=face*Math.sqrt(r*r-(z+dz/2)**2);
          crack.add(put(box(.045,.195,.018,0x4d3b30),x,y-.08,z+dz/2,-Math.atan2(dz,.16)));
          z+=dz;
          y-=.16;
        }
        fractures.add(crack);
      }
    }
    if(broken) {
      parts.remove(fractures);
      parts.add(rubble);
    }
    rebuild();
    return (k:number)=>{
      const time=k*(broken?1.12:.84);
      for(const animate of falling) animate(time);
      body.rotation.z=-.048*Math.sin(time*33)*Math.exp(-time*8);
      if(k>=1) {
        body.rotation.z=0;
        body.remove(loose);
        if(broken) body.raycast=()=>{};
        else {
          parts.add(rubble);
          rebuild();
        }
      }
    };
  }
  return {body,strike};
}
