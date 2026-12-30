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
  // A service gantry is bolted to the back of the left collar. Keep
  // it outside the contact plane for the entire closing manoeuvre.
  const deck = new THREE.Group();
  const walk = suit?.animations.find(clip => clip.name === "MagneticWalk");
  const mixer = suit && walk ? new THREE.AnimationMixer(suit) : undefined;
  const visor = suit?.getObjectByName("Helmet");
  const headPose = new THREE.Quaternion();
  const bootShade = new THREE.Group();
  const scale = 1.72;
  const cycles = 4, stride = .4, travel = cycles * stride * scale;
  if (suit && mixer && walk) {
    mixer.clipAction(walk).play();
    rig.add(deck);
    deck.rotation.y = -.34;
    type XYZ = [number,number,number];
    const part = (size:XYZ, at:XYZ, mat:THREE.Material) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(...size),mat);
      beam.position.set(...at);
      deck.add(beam);
    };
    const mid = travel/2, length = travel+1.14;
    part([length,.12,.86],[mid,-.06,0],shell);
    for (const side of [-1,1]) {
      part([length,.055,.06],[mid,-.024,side*.43],seal);
      part([length,.012,.018],[mid,-.017,side*.463],beacon);
    }
    const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(.012,.004,.79),seal,28);
    for (let i=0; i<slats.count; i++)
      slats.setMatrixAt(i,new THREE.Matrix4().makeTranslation(mid+length*((i+.5)/slats.count-.5),0,0));
    deck.add(slats);
    // Brace the inner end back to the cylindrical hull.
    for (const x of [.68,travel-.18]) {
      const support = new THREE.Mesh(new THREE.BoxGeometry(.2,.26,4.2),seal);
      support.position.set(x,-.23,2);
      support.rotation.y = .34;
      deck.add(support);
    }
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(.94,.72),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:"varying vec2 v; void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:"varying vec2 v; void main(){gl_FragColor=vec4(0.,0.,0.,.62*pow(max(0.,1.-dot(v,v)),2.));}",
    }));
    shade.rotation.x = -Math.PI/2;
    bootShade.add(shade);
    deck.add(bootShade);
    suit.scale.setScalar(scale);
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
    deck.add(suit);
  } else if (suit) {
    suit.visible = false;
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
    if (rig.visible && suit && walk && mixer) {
      const step = ramp(p,.613,.956);
      deck.position.set(left.position.x-3.26,.79,-4.19);
      // Match the baked stance velocity in both scroll directions. Sampling
      // absolute time keeps jumps, reverse scrubs and re-entry deterministic.
      if (visor) visor.quaternion.copy(headPose);
      mixer.setTime((cycles*step+.03)*walk.duration);
      suit.position.x = travel*step;
      bootShade.position.set(suit.position.x+.11,.004,0);
      if (visor) {
        headPose.copy(visor.quaternion);
        visor.rotateY(.18*align+.16*lock+.045*Math.sin(time*.86));
      }
    }
  };
}
