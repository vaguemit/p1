import { coated, weather } from "./effects";
import * as THREE from "three";
import { eachMesh, lerp, ramp } from "./kit";

// A sphere and its inclined ring plane share one depth test. The bands texture
// is radial, so the same narrow strip shades the foreground and far side.
export const saturn = /* glsl */ `
  uniform sampler2D globe, bands;
  uniform float approach;
  vec3 saturnView(vec2 uv) {
    vec3 rd = normalize(vec3(uv,-1.));
    vec3 center = vec3(-.09+.38*approach,.06-.24*approach,-4.7+1.85*approach);
    vec3 axis = normalize(vec3(-.31,.94,.23));
    vec3 sun = normalize(vec3(-.77,.56,.18));
    vec3 col = night(uv+vec2(.06*progress,0.));
    float along = dot(center,rd);
    float disc = 1. - dot(center,center) + along*along;
    float depth = 100.;
    if (disc > 0.) {
      depth = along - sqrt(disc);
      vec3 n = rd*depth-center;
      float lat = asin(clamp(dot(n,axis),-1.,1.));
      vec3 belt = texture2D(globe,vec2(.5+atan(n.x,n.z)/6.28318+.07*progress,.5-lat/3.14159)).rgb;
      float shadow = -dot(n,axis)/dot(sun,axis);
      float ring = length(n+sun*shadow);
      float shade = step(0.,shadow)*smoothstep(1.18,1.31,ring)*(1.-smoothstep(2.12,2.31,ring));
      col = belt*(.024+1.28*max(0.,dot(n,sun))*(1.-.64*shade));
      col += vec3(.41,.33,.19)*pow(1.-sqrt(disc),3.)*smoothstep(-.2,.65,dot(n,sun));
    }
    float t = dot(center,axis)/min(-.0001,dot(rd,axis));
    vec3 at = t*rd-center;
    float r = (length(at)-1.15)/1.25;
    if (t>0. && t<depth && r>0. && r<1.) {
      vec3 dust = texture2D(bands,vec2(.5,r)).rgb;
      float density = smoothstep(.002,.15,dust.r)*(1.-smoothstep(.60,.615,r)*(1.-smoothstep(.63,.65,r)));
      float shadow = smoothstep(.93,1.04,length(at-sun*min(0.,dot(at,sun))));
      col = mix(col,dust*(.045+1.1*shadow),density*.93);
    }
    return col;
  }
`;

/** The supplied Petal_RimAction has identical translation keys. Preserve the
 * clip on the model and drive the two collars from reversible scroll time. */
export function docking(scene: THREE.Scene, port: THREE.Group, suit?: THREE.Group) {
  const rig = new THREE.Group();
  const left = port, right = port.clone();
  left.rotation.z = -Math.PI/2;
  right.rotation.z = Math.PI/2;
  const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/3);
  const rims = [left,right].map(side => side.getObjectByName("Petal_Rim"));
  eachMesh(port, (mesh, mat) => {
    mat.metalness = .38;
    mat.roughness = .54;
  });
  const shell = new THREE.MeshStandardMaterial({color:0x9aa4af,metalness:.56,roughness:.48});
  weather(shell, "collar", {}, `
    vec2 hull = vec2(atan(vAt.z,vAt.x)*3.81972,vAt.y*3.);
    vec2 seam = abs(fract(hull+.5)-.5);
    float joint = 1.-smoothstep(.006,.012+fwidth(hull.y),min(seam.x,seam.y));
    float dust = grime(vAt*6.,face);
    diffuseColor.rgb *= (.76+.21*dust+.14*h21(floor(hull+.5)))*(1.-.55*joint);
    roughnessFactor += .27*dust;
    normal = rough3(normal,-.001*joint-.0007*dust);`);
  const seal = new THREE.MeshStandardMaterial({color:0x232a34,metalness:.65,roughness:.37});
  const beacon = new THREE.MeshStandardMaterial({emissive:0xff761b,emissiveIntensity:2});
  for (const side of [left,right]) {
    for (const [radius,y,h,mat] of [[.78,-.61,.12,seal],[1.02,-.96,.61,shell],[1.035,-1.22,.055,seal],[1.03,-1.13,.014,beacon],[1.04,-2.78,3.04,shell]] as const) {
      const part = new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,h,64),mat);
      part.position.y = y;
      side.add(part);
    }
    const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(.021,.021,.035,6), seal, 36);
    for (let i=0;i<36;i++) {
      const angle = i*Math.PI/18;
      bolts.setMatrixAt(i,new THREE.Matrix4().makeTranslation(.724*Math.cos(angle),-.545,.724*Math.sin(angle)));
    }
    side.add(bolts);
    rig.add(side);
  }
  const joint = (name:string) => suit?.getObjectByName(name);
  const limbs = [-1,1].map(side => ({
    side, shoulder:joint("Shoulder"+side), elbow:joint("Elbow"+side),
    hip:joint("Hip"+side), knee:joint("Knee"+side),
  }));
  const helmet = joint("Helmet");
  if (suit) {
    suit.scale.setScalar(1.72);
    suit.rotation.set(.12,-.86,-.23,"YXZ");
    eachMesh(suit, (mesh,mat) => {
      mesh.frustumCulled = false;
      const surface = coated(mat,{clearcoat:.12,clearcoatRoughness:.2,anisotropy:.14});
      mesh.material = surface;
      mat.dispose();
      weather(surface,"pressureSuit",{},`
        float seam = grime(vAt*32.,face);
        float fabric = smoothstep(.025,.24,diffuseColor.r-diffuseColor.b);
        diffuseColor.rgb *= .92+.14*seam;
        roughnessFactor = mix(.27,.79,fabric);
        metalnessFactor = .35*(1.-fabric);
        normal = rough3(normal,.00065*seam*fabric);`);
    });
    rig.add(suit);
  }
  scene.add(rig);
  return (p:number, aspect:number, time:number) => {
    const align = ramp(p,.57,.76), contact = ramp(p,.71,.89), lock = ramp(p,.89,.975);
    rig.visible = p >= .6;
    const distance = lerp(10,3.65,ramp(p,.56,.98))/Math.min(1,aspect*1.28);
    rig.position.set(0,-.13*distance+.12,-distance);
    rig.rotation.set(.06,lerp(-.64,-.24,align),lerp(.26,.09,align),"ZYX");
    const gap = lerp(1.94,.107,contact)-.093*lock;
    left.position.x = -gap;
    right.position.set(gap,.47*(1-align),.36*(1-align));
    right.rotation.set(0,0,Math.PI/2+.14*(1-align));
    right.quaternion.multiply(roll);
    for (const rim of rims) if (rim) rim.position.y = -.094*lock;
    beacon.emissive.setHex(lock>.96?0x52eac1:0xff761b);
    if (suit) {
      suit.rotation.y = -.86-.42*align+.048*Math.sin(time*.43);
      suit.position.set(-1.3+.55*align,.47+.06*Math.sin(time*.46),-2.7-1.1*contact);
      if (helmet) helmet.rotation.y = .23+.26*contact;
      for (const {side,shoulder,elbow,hip,knee} of limbs) {
        const drift = .06*Math.sin(time*.75+side);
        if (shoulder) shoulder.rotation.x = side*(.87+drift-.32*align);
        if (elbow) elbow.rotation.y = side*(.81+drift+.3*contact);
        if (hip) hip.rotation.z = .32+side*.19+drift;
        if (knee) knee.rotation.z = -.61+side*.16-drift;
      }
    }
  };
}
