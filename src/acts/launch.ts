/** Heavy lift. All flight, service-arm and exhaust positions are functions of scroll. */
import { cue, passes } from "@/stage/cues";
import * as THREE from "three";
import { COAST, REVEAL, SECOND, STAGING, coastTime, hullTime, liftTime, type ActFactory } from "@/stage/types";
import { assembly } from "./parts";
import { BELOW, altitude, beside, collar, cone, exhaust, flash, foot, lettering, onHull, stringers } from "./staging";
import { engines } from "./plume";
import { BELL } from "./separation";
import { ascent } from "./ascent";
import { CAST, DUCTS, GROUND, PLAIN, SHAFT, buried, silo } from "./silo";
import { AXLE, STERN, loadRanger } from "./ranger";
import { Grade, NOISE, STARS, Rail, lightFrom, makeRenderer, mapNoise, readyNoise, disposeAll, ramp, rng, window4 } from "./kit";
import { BLACKBODY, Ropes, SMOKE, coated, loadSmoke, punch, shake, sparks, weather } from "./effects";

const tone = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
const iron = 0x353a40, steel = 0x878b8b, chalk = 0xebe9df, dark = 0x171a22, red = 0x724735;

/** Three meshes that share one skin: the first stage with its collar, the second with its cone, and the third under the Ranger. */
function* vehicle() {
  const parts = assembly(), { tube, part, build } = parts;
  const angles=[0,1,2,3].map(i=>i*Math.PI/2);
  const wrap=(y:number,h:number,w:number)=>{ for(const a of angles) part(new THREE.CylinderGeometry(4.176,4.176,h,10,1,true,a-w*.5,w),dark,0,y+h*.5,0); };
  const raceway=(y:number,h:number)=>{ for(const a of angles) part(new THREE.BoxGeometry(.18,h,.13).translate(0,0,4.17).rotateY(a+.68),steel,0,y+h*.5,0); };
  // Continuous load path, flared thrust skirt and the adapter that carries the Ranger.
  tube(0,2,0,4.45,2.7,iron,4.15);
  tube(0,4.7,0,4.15,22.1,chalk);
  collar(parts,26.8,3.5);
  raceway(5.1,21.5); wrap(4.7,8.3,.58); wrap(23.7,3.1,.44);
  // Corrugated reinforcement around the stage coupling.
  for(let i=0;i<80;i++)
    part(new THREE.BoxGeometry(.086,3.28,.08).translate(0,0,4.155).rotateY(i*Math.PI/40),iron,0,28.54,0);
  for (const y of [4.7,5.1,13,24.2,26.64]) tube(0,y,0,4.21,.12,steel);
  for(const x of [-1.68,1.68])for(const z of [-1.68,1.68]){
    tube(x,0,z,1.47,1.81,dark,.6);
    tube(x,1.81,z,.6,.24,steel);
    for(let j=0;j<5;j++)tube(x,j*.29,z,1.5-j*.139,.065,steel);
  }
  yield;
  const lower=build();
  yield;
  tube(0,27.6,0,1.35,2.7,dark,.45); // the second engine, inside the collar
  stringers(parts);
  raceway(35.3,8.8);
  tube(0,30.3,0,4.15,14.7,0xf3f1ec);
  cone(parts);
  wrap(40.9,4.1,.74);
  for (const y of [30.3,30.66,40.8,44.83]) tube(0,y,0,4.21,.12,steel);
  yield;
  const middle=build();
  yield;
  foot(parts);
  tube(0,50.85,0,2.82,7.6,chalk);
  tube(0,58.45,0,2.82,2.6,0xcfcbc4,1.95);
  tube(0,61.05,0,1.95,.24,dark);
  for(const y of [50.85,56,58.32])tube(0,y,0,2.86,.10,steel);
  return { lower, middle, top: build() };
}

function* facility() {
  const { box, part, tube, build } = assembly();
  // Slotted deck, clear underneath the engines.
  for(const s of [-1,1]) {
    box(0,6,s*5,40,2,4,iron);
    box(0,6.9,s*5,40,.28,4,steel);
    for(let i=-18;i<=18;i+=4) box(i,2.5,s*5,1,5,2,iron);
    box(s*12,3.5,0,10,7,6,iron);
    box(s*5.9,7,0,2.6,3,2,iron);
    box(s*4.45,8.7,0,1.25,3.6,2,dark);
  }
  for(const x of [-17,-11]) for(const z of [-5,1])box(x,35,z,.44,70,.44,red);
  for(let i=0;i<11;i++){
    const y=7+i*5.6;
    box(-14,y,-2,7.2,.46,7.2,iron);
    box(-14,y+1.18,1.5,7.2,.083,.1,steel);
    for(let x=-17;x<=-11;x+=2) box(x,y+.6,1.5,.1,1.2,.1,steel);
    for(const a of [-1,1]){
      box(-14,y+2.8,1,.22,8.13,.22,red,.82*a);
      part(new THREE.BoxGeometry(.22,8.13,.22).rotateX(.82*a),iron,-17,y+2.8,-2);
    }
    if(i%3===1)box(-14,y+1.8,-2,5.8,3.5,5,steel);
  }
  for (let i=0;i<4;i++) tube(-17.6+i*.5,0,1.9,.17,65,i%2?iron:steel);
  tube(-14,63,-2,.32,14,chalk,.09);
  box(-11,69,-2,14,.54,.64,red);
  box(-16,68.6,-2,3,1.3,1.5,iron);
  yield;
  const pad=build();
  yield;

  // Swing arms pivot back away from the stack before ignition.
  for(const y of [20,34,48,57]){
    const l=y<57?6.32:7.54;
    box(l/2,y,0,l,1,1.7,iron);
    box(l/2,y+.65,0,l,.22,2,chalk);
    box(l*.45,y-1,0,l,.34,.65,red,.33);
    box(l-.3,y+.45,0,1,1.6,2,steel);
  }
  const arms=build();
  arms.position.set(-10.75,0,-1);
  yield;
  const random=rng(81);
  for (let i=0;i<48;i++) {
    const h=1+random()**3*5;
    const x=(random()-.5)*520,z=-150-random()*130;
    tube(x,0,z,3.5,h,steel);
    tube(x,h,z,3.5,1.25,chalk,.34);
  }
  for(const x of [-77,49,86]){
    part(new THREE.SphereGeometry(8,24,16),chalk,x,10,-48);
    for(const j of [-5,5])box(x+j,3,-46,.8,6,.8,iron);
    tube(x,18,-48,.36,2,steel);
    box(x,2,-41,28,.4,.4,steel);
  }
  for(const x of [-45,34]){
    for(const j of [-1,1])box(x,23,-30,.32,46,.32,steel,j*.045);
    for(let i=0;i<11;i++)box(x,2+i*4,-30,.16,5,.18,steel,(i%2?1:-1)*(.84-i*.073));
    tube(x,46,-30,.23,12,chalk,.06);
  }
  yield;
  const distance=build();
  yield;
  distance.castShadow=false;
  distance.position.y=GROUND;
  for(const x of [-45,34])tube(x,GROUND+58,-30,.25,.5,chalk);
  tube(-14,77,-2,.22,.38,chalk);
  for(let y=10;y<62;y+=11.2)box(-11,y,1,.38,.38,.38,chalk);
  const lamps=build();
  lamps.material.emissive.setRGB(8,.78,.22);
  lamps.castShadow=false;
  return {pad,arms,distance,lamps};
}

/** Every solid thing in the chapter. Each yield is a place to stop and let a frame through. */
function* shapes(high: boolean) {
  const stack=yield* vehicle(); yield;
  const ground=yield* facility(); yield;
  return { stack, ground, bunker: yield* silo(high) };
}
type Shapes = ReturnType<typeof shapes> extends Generator<unknown, infer R> ? R : never;
let made: Shapes | undefined;
const allAtOnce = (high: boolean): Shapes => { const work=shapes(high); for(;;){ const step=work.next(); if(step.done) return step.value; } };

export const createLaunch: ActFactory = (canvas,tier) => {
  const { stack, ground: site, bunker }=made ?? allAtOnce(tier.name==="high");
  made=undefined;
  const renderer=makeRenderer(canvas,tier), grade=new Grade(renderer,tier);
  const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(40,1,.5,1800);
  const {lower,middle,top}=stack, rocket=new THREE.Group(), {pad,arms,distance,lamps}=site;
  const word=lettering("ENDURANCE");
  word.position.y=16.8; lower.add(word);
  rocket.add(lower,middle,top);
  scene.add(rocket,pad,arms,distance,lamps,bunker.group);
  scene.fog=new THREE.Fog(0xd5c6b5,86,310);
  lower.material.fog=word.material.fog=false;
  const key=new THREE.DirectionalLight(0xffe6cb,4.1);
  // over the plain; almost none of it reaches down the shaft
  const SUNWARD=new THREE.Vector3(78,31,-21), HOLD=new THREE.Vector3(0,GROUND+10,0);
  key.target.position.copy(HOLD);
  key.position.copy(HOLD).add(SUNWARD);
  const light=new THREE.PointLight(0xff882b,0,54);
  light.position.set(0,-2,1);
  lower.add(light);
  scene.add(key,key.target,new THREE.HemisphereLight(0xcbdfff,0x947358,.62));
  renderer.shadowMap.enabled=key.castShadow=tier.name==="high";
  renderer.shadowMap.type=THREE.PCFShadowMap;
  Object.assign(key.shadow.camera,{left:-44,right:44,top:44,bottom:-44,near:1,far:170});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias=.06;
  const u={uOut:{value:0},uUp:{value:new THREE.Vector3(0,1,0)},uSunAt:{value:new THREE.Vector3(.35,.62,.70).normalize()},uHeight:{value:.02},uDrift:{value:0},uBlue:{value:0},time:{value:0},fire:{value:0},space:{value:0},lift:{value:0},tSmoke:{value:null as THREE.Texture|null}};
  const frost={value:1}, heat={value:0}, uGo={value:0};
  // Fuel at minus 180 freezes the damp air onto the tanks; ignition sheds it and blackens the skirt.
  const skin=(m:THREE.MeshStandardMaterial,name:string,body:string)=>weather(m,name,{frost,heat,time:u.time},body);
  lower.material=middle.material=top.material=skin(tier.name==="low"?lower.material:coated(lower.material,{clearcoat:.35,clearcoatRoughness:.4,anisotropy:.55}),"rocket",`
    float metal=smoothstep(.12,.2,vColor.r)*(1.-smoothstep(.45,.6,vColor.r));
    metalnessFactor=mix(.02,.88,metal); roughnessFactor=mix(.5,.36,metal);
    float ring=atan(vAt.x,vAt.z), streak=wide(vec2(ring*17.,vAt.y*.22)), fleck=stain(vAt*1.9,face);
    // panel seams, and paint worn back to metal along them
    vec2 seam=abs(fract(vec2(ring*3.8197,vAt.y*.27))-.5); float line=smoothstep(.485,.496,max(seam.x,seam.y))*step(4.7,vAt.y)*step(vAt.y,61.);
    float chip=smoothstep(.60,.72,fleck+line*.16);
    diffuseColor.rgb*=1.-.34*line; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.37,.38),chip*.55*(1.-metal)); metalnessFactor=mix(metalnessFactor,.8,chip*.5);
    // rain and fuel stains running down the skin
    diffuseColor.rgb*=1.-.20*smoothstep(.45,.8,streak);
    // frost over the cold tanks, thinning in patches as it lets go
    float cold=max(smoothstep(5.,7.,vAt.y)*smoothstep(24.6,23.,vAt.y),smoothstep(31.,33.,vAt.y)*smoothstep(44.6,42.,vAt.y));
    float ice=cold*frost>.001?cold*smoothstep(.0,.16,frost*1.05-(.25+.75*wide(vec2(ring*5.,vAt.y*.55-time*.004)))):0.;
    float grain=ice>0.?vn(vec2(ring*90.,vAt.y*21.)):0.;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,.96)*(.80+.14*grain),ice*.8); roughnessFactor=mix(roughnessFactor,.78,ice); metalnessFactor*=1.-ice;
    normal=rough3(normal,ice*(.004*grain+.03*streak));
    // soot licking up from the engines, and bells glowing at the temperature of the metal
    float soot=heat*smoothstep(17.,1.5,vAt.y+streak*9.-3.);
    diffuseColor.rgb*=1.-.86*soot; roughnessFactor=mix(roughnessFactor,.94,soot); metalnessFactor*=1.-soot;
    totalEmissiveRadiance+=blackbody(mix(300.,1650.,heat*smoothstep(1.9,.0,vAt.y)*(.86+.2*fleck)));
  `) as typeof lower.material;
  const lit={value:1}, toSun=SUNWARD.clone().normalize();
  buried(lower.material as THREE.MeshStandardMaterial,toSun,lit);
  for(const m of [bunker.shaft,bunker.yard,...bunker.leaves]) buried(skin(m.material as THREE.MeshStandardMaterial,"bunker",CAST),toSun,lit);
  buried(skin(bunker.ground.material as THREE.MeshStandardMaterial,"plain",PLAIN),toSun,lit);
  const steelwork="float rust=smoothstep(.52,.80,grime(vAt*.42,face)+.2*fbm(vAt.xy*vec2(3.,.35))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.082,.035)*(.6+.8*vn(vAt.xy*9.+vAt.z)),rust*.42); metalnessFactor=mix(.45,.04,rust); roughnessFactor=mix(.48,.92,rust);";
  buried(skin(pad.material,"pad",steelwork),toSun,lit);
  buried(skin(arms.material,"arms",steelwork),toSun,lit);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1,32,16),new THREE.ShaderMaterial({
    uniforms:u,side:THREE.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;vec4 c=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=c.xyww;}`,
    fragmentShader:`#define OCT ${tier.name==="low"?3:5}
      ${NOISE}${STARS}
      uniform float time,space,uOut;varying vec3 dir;
      ${BELOW}
      void main(){
        vec3 d=normalize(dir);
        if(uOut>.5){ gl_FragColor=vec4(below(d,vec3(.001,.003,.012)+vec3(.72,.85,1.)*.4*star(d,95.)),1.); ${tone} return; }
        float h=max(0.,d.y);
        vec2 q=d.xz/(h+.14);
        float n=fbm(q*vec2(1.3,2.2)+time*.007);
        float m=fbm(q*2.1+n*.77-time*.004);
        float glow=max(dot(d,normalize(vec3(.18,.093,-1.))),0.);
        vec3 c=mix(vec3(.045,.113,.184),vec3(.78,.66,.54),exp(-h*5.));
        vec3 cloud=mix(vec3(.18,.19,.24),vec3(1.04,.91,.77),smoothstep(.24,.77,m));
        c=mix(c,cloud,.86*smoothstep(.33,.69,n+.24*(m-.5))*smoothstep(0.,.12,h)*(1.-smoothstep(.02,.42,space)));
        c+=vec3(1.,.64,.33)*(pow(glow,46.)*.66+pow(glow,290.)*.95+smoothstep(.99989,.99994,glow)*8.)*(1.-smoothstep(.44,.74,n));
        vec3 azure=mix(vec3(.052,.168,.360),vec3(.34,.50,.66),exp(-h*4.2)), deep=mix(vec3(.006,.024,.082),vec3(.045,.150,.36),exp(-h*4.6));
        c=mix(c,azure,smoothstep(.0,.40,space)); c=mix(c,deep,smoothstep(.30,.80,space)); c=mix(c,vec3(.001,.003,.012)+deep*.22,smoothstep(.70,1.,space));
        gl_FragColor=vec4(c+vec3(.72,.85,1.)*star(d,95.)*smoothstep(.72,1.,space),1.);
        ${tone}
      }`,
  }));
  sky.frustumCulled=false;
  // Drawn after the solid things, so it is only shaded where it shows.
  sky.renderOrder=10;
  scene.add(sky);

  // Continuous turbulent streams. No sprite recycling in the nozzle region.
  const fireL={value:0}, fireR={value:0};
  const jets = new THREE.Group();
  lower.add(jets);
  for(const x of [-1.68,1.68]){
    const width=1.72;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({
      uniforms:{...u,fire:x<0?fireL:fireR,width:{value:width},phase:{value:x}},
      transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
      vertexShader:`uniform float fire,width,lift;
        varying vec2 q; varying float thin;
        void main(){
          thin=smoothstep(60.,430.,lift);
          float v=1.-uv.y;
          q=vec2(position.x*2.,v);
          vec3 pos=vec3(position.x*width*9.*(1.+1.9*thin*smoothstep(0.,.35,v)),-v*fire*min(77.,lift+8.5),0.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
        }`,
      fragmentShader:`#define OCT 3
        ${NOISE}
        uniform float time,fire,phase,lift;varying vec2 q; varying float thin;
        void main(){
          float y=q.y;
          float flow=y*min(1.,(lift+8.5)/77.);
          float n=fbm(vec2(q.x*4.+phase,flow*8.-time*2.3));
          float x=abs(q.x+(n-.5)*(.03+flow*.66));
          float w=.22+flow*.46+.036*sin(flow*48.)*exp(-flow*6.);
          float hot=exp(-x*x/(w*w)*1.7);
          float fade=(1.-smoothstep(.23,.98,flow+.18*(n-.5)))*fire;
          // standing shocks: the jet pinches and flares, brightest where it pinches
          float cell=y*min(77.,lift+8.5)/4.6, knot=pow(.5+.5*cos(cell*6.283),5.)*exp(-cell*.42)*exp(-x*x*34.)*(1.-.85*thin);
          vec3 c=mix(vec3(2.8,.6,.08),vec3(10.,6.9,4.5),hot*exp(-flow*4.))+vec3(7.,8.,10.)*knot;
          c=mix(c,vec3(1.5,.86,.62)+vec3(7.,6.,5.)*exp(-flow*9.)*hot,thin*.6);
          gl_FragColor=vec4(c,fade*(1.-.45*thin*smoothstep(.02,.4,flow))*(hot+.26*exp(-x*x*4.))*(.58+.66*n));
          ${tone}
        }`,
    }));
    mesh.position.set(x,0,1.68);
    mesh.frustumCulled=false;
    mesh.renderOrder=2;
    mesh.material.forceSinglePass=true;
    jets.add(mesh);
  }

  // Instanced steam billows: some roll about the foot of the shaft, most of it comes up out of the mouth,
  // and the rest is thrown out of the two flame ducts beside it.
  const count=tier.name==="low"?72:146, random=rng(932);
  const geo=new THREE.PlaneGeometry(1,1);
  geo.setAttribute("seed",new THREE.InstancedBufferAttribute(Float32Array.from({length:count*4},random),4));
  const steam=new THREE.InstancedMesh(geo,new THREE.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,fire,lift;
      attribute vec4 seed; varying vec2 coord; varying vec4 state; varying float near;
      void main(){
        float a=seed.y*6.283185;
        float age=fract(seed.x+time*.078);
        float spread=(1.-pow(1.-age,2.))*fire;
        float part=fract(seed.z*7.31+seed.w*3.7), late=smoothstep(.45,1.,fire), out_=step(.26,part);
        vec3 center; float size;
        if(part<.26){ center=vec3(cos(a)*spread*19.,1.5+age*(9.+34.*seed.w)*fire,sin(a)*spread*19.); size=(6.+age*12.)*fire; }
        else if(part<.74){ float r=(.66+.34*seed.z)*${SHAFT}.+age*age*(26.+56.*seed.w); center=vec3(cos(a)*r+age*8.,${GROUND}.-4.+age*(5.+15.*seed.z)*late,sin(a)*r); size=(7.+age*20.)*late; }
        else { vec2 duct=part<.87?vec2(${DUCTS[0].join(".,")}.):vec2(${DUCTS[1].join(".,")}.); center=vec3(duct.x+cos(a)*(6.+age*20.)+age*10.,${GROUND}.+2.+pow(age,.6)*(30.+26.*seed.w)*late,duct.y+sin(a)*(4.+age*16.)); size=(8.+age*25.)*late; }
        vec4 eye=modelViewMatrix*vec4(center,1.);
        eye.xy+=position.xy*size;
        coord=uv*2.-1.;
        state=vec4(age,seed.w,seed.z,out_); near=smoothstep(7.,34.,-eye.z);
        gl_Position=near>.02?projectionMatrix*eye:vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`#define OCT 3
      ${NOISE}${SMOKE}${BLACKBODY}
      varying vec2 coord; varying vec4 state; varying float near; uniform float time,fire,lift;
      void main(){
        float r=dot(coord,coord), age=state.x;
        if(r>=1.) discard;
        // Each cloud plays the simulated plume from its own moment on, turned its own way, frayed by finer noise.
        float turn=(state.y-.5)*1.5; vec2 q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*coord;
        float n=fbm(coord*3.1+state.yz*41.+time*.17);
        q+=(n-.5)*.24*smoothstep(1.,.3,r); if(state.z>.5) q.x=-q.x;
        vec3 s=smoke(q*.5+.5,.16+.84*fract(age*.9+state.y*.12));
        float mask=smoothstep(.04,.62,s.g*(.62+.8*n))*smoothstep(1.,.55,r)*smoothstep(0.,.06,age)*(1.-smoothstep(.61,1.,age));
        float light=smoothstep(.22,1.05,s.r*.8+(n-.5)*.75+.12+coord.y*.26+coord.x*.16), rim=(1.-s.g)*max(0.,coord.x+.64*coord.y);
        vec3 c=mix(vec3(.105,.118,.145),vec3(.86,.78,.69),light)+vec3(.88,.62,.4)*rim*.55;
        // down in the shaft there is no daylight on it, only the engines
        c*=mix(.16,1.,state.w);
        // the fire inside shows while a cloud is young and close
        c+=blackbody(1500.+700.*s.b)*(.38+s.b)*mix(1.25,.62,state.w)*exp(-age*mix(2.6,5.2,state.w)-lift*.022);
        gl_FragColor=vec4(c,mask*.86*fire*near);
        ${tone}
      }`,
  }),count);
  steam.frustumCulled=false;
  steam.renderOrder=1;
  scene.add(steam);
  // ---------- boil-off: cold vapour rolling off the vents until the engines light ----------
  const vents=new THREE.InstancedMesh(geo.clone(),new THREE.ShaderMaterial({
    uniforms:{...u,frost},transparent:true,depthWrite:false,
    vertexShader:`uniform float time,frost; attribute vec4 seed; varying vec2 coord; varying vec3 state;
      void main(){ float age=fract(seed.x+time*.11), level=seed.y<.5?41.:22.5; vec3 c=vec3(3.6+age*13.*(.6+seed.z*.6),level-age*age*13.+(seed.w-.5)*1.2,2.6+age*3.5*(seed.z-.3));
        vec4 e=modelViewMatrix*vec4(c,1.); e.xy+=position.xy*(1.6+age*8.); coord=uv*2.-1.; state=vec3(age,seed.w,frost); gl_Position=frost>.01?projectionMatrix*e:vec4(2.,2.,2.,1.); }`,
    fragmentShader:`#define OCT 3
      ${NOISE}${SMOKE} varying vec2 coord; varying vec3 state;
      void main(){ vec3 s=smoke(coord*.5+.5,.45+.5*state.x); float a=s.g*smoothstep(1.,.4,dot(coord,coord))*smoothstep(0.,.08,state.x)*pow(1.-state.x,1.5)*state.z; gl_FragColor=vec4(mix(vec3(.42,.48,.57),vec3(1.1,1.04,.96),s.r),a*.55); ${tone} }`,
  }),tier.name==="low"?14:30);
  vents.frustumCulled=false; vents.renderOrder=1; rocket.add(vents);

  // ---------- sheets of frost breaking off the tanks and tumbling down the skin ----------
  const flakes=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({
    uniforms:{...u,uShed:{value:0}},side:THREE.DoubleSide,
    vertexShader:`uniform float time,uShed; attribute vec4 seed; varying float glint; varying vec3 chip;
      void main(){ chip=vec3(position.xy*2.,seed.x*40.); float age=fract(seed.x+time*(.42+.2*seed.w)), a=seed.y*6.283, top=seed.z<.4?24.:44.; float y=top-seed.w*12.-age*age*30., out_=4.3+age*(1.+3.*seed.w);
        float s=(.16+.62*seed.w*seed.w)*step(seed.z*.98,uShed)*smoothstep(1.,.75,age); vec3 q=position*s; float r=time*(3.+6.*seed.y)+seed.x*20.;
        q.xz=mat2(cos(r),sin(r),-sin(r),cos(r))*q.xz; q.yz=mat2(cos(r*.7),sin(r*.7),-sin(r*.7),cos(r*.7))*q.yz; glint=.55+.45*sin(r*1.7);
        gl_Position=uShed>0.?projectionMatrix*modelViewMatrix*vec4(q+vec3(cos(a)*out_,y,sin(a)*out_),1.):vec4(2.,2.,2.,1.); }`,
    fragmentShader:`varying float glint; varying vec3 chip; void main(){ float a=atan(chip.y,chip.x); if(length(chip.xy)>.62+.22*sin(a*2.+chip.z)+.16*sin(a*5.+chip.z*3.)) discard; gl_FragColor=vec4(mix(vec3(.42,.50,.60),vec3(1.25,1.2,1.12),glint),1.); ${tone} }`,
  }),Math.round(320*tier.density));
  flakes.geometry.setAttribute("seed",new THREE.InstancedBufferAttribute(Float32Array.from({length:flakes.count*4},random),4));
  flakes.frustumCulled=false; rocket.add(flakes);
  const shed=(flakes.material as THREE.ShaderMaterial).uniforms.uShed!;

  const burn=exhaust(u);
  burn.fire.position.set(0,-7,1); burn.veil.position.set(0,-9,1); burn.gas.position.set(0,30.2,1.6);
  lower.add(burn.fire,burn.veil); middle.add(burn.gas);
  // the second engine: it lights in the open, once the empty stage is clear of it
  const next=exhaust(u,.34,1), nextLight=new THREE.PointLight(0xffb070,0,90);
  next.fire.position.set(0,24.4,.5); next.veil.position.set(0,21,.5); nextLight.position.set(0,24,1);
  middle.add(next.fire,next.veil); rocket.add(nextLight);
  // from beside the ship the same engines are seen from the side; these fire along -Z, the rocket stands along +Y
  const along=new THREE.Group(), second=engines({...BELL,at:[[0,0,27.4]]},u.time), third=engines({...BELL,at:[[0,0,47.4]]},u.time), parted=exhaust(u);
  const behind=new THREE.Group(); behind.rotation.x=along.rotation.x=-Math.PI/2;
  behind.add(second.root); along.add(third.root); parted.gas.position.set(0,49.6,0);
  middle.add(behind); rocket.add(along,parted.gas);
  const wake=ascent(tier,u);
  scene.add(wake.column,wake.deck); rocket.add(wake.cone);
  // ---------- igniters: showers of sparks across the bells, then debris thrown out by the blast ----------
  const burst=sparks(Math.round(520*tier.density),{uT:u.time,uGo},{life:1.6,size:.16,floor:.15,
    from:"vec3((s.x<.5?-7.5:7.5),9.2+s.y,3.2+s.z*1.5)",push:"vec3((s.x<.5?1.:-1.)*(7.+13.*s.w),2.+7.*s.y,3.+(s.z-.3)*12.)"});
  burst.renderOrder=3; scene.add(burst);

  // ---------- umbilicals: they let go one after another and swing back against the tower ----------
  const lines=new Ropes(4,15,.11,new THREE.MeshStandardMaterial({color:0x24262a,roughness:.7}));
  scene.add(lines.mesh);
  const from=new THREE.Vector3(), plug=new THREE.Vector3();
  const heights=[21,35,49,58];
  const ends=(i:number)=>{
    const a=arms.rotation.y, l=i<3?5.4:6.6, c=Math.cos(a), s=Math.sin(a);
    from.set(-10.75+l*c,heights[i]!+.4,-1-l*s);
    plug.set(i<3?-4.1:-2.9,rocket.position.y+heights[i]!-9.6,.6);
  };
  const wind=(at:THREE.Vector3,out:THREE.Vector3)=>{
    const k=1.2+u.fire.value*46*Math.exp(-at.y*.03);
    out.set(-k*(.6+.4*Math.sin(u.time.value*3.1+at.y*.2)),u.fire.value*7*Math.sin(u.time.value*11+at.y),k*.5*Math.sin(u.time.value*4.3+at.y*.31));
  };
  const nozzle=new THREE.Vector3(), trail=new THREE.Vector3(), sunAt=new THREE.Vector3(.18,.093,-1).normalize();

  // An arm's length from the skin; among the engines as they light; up the shaft after it; from the plain as the
  // nose comes out of the ground; down its side as the bunker drops away; then alongside to the edge of space.
  const CUTS=[.062,.118,.212,.315,.415,.525];
  let view=-1;
  const rail=new Rail([
    // an arm's length from the frozen skin
    {p:.062,pos:[-1.2,34.2,13.2],at:[-1.9,35.6,0],fov:40,roll:-.03},
    {p:.1179,pos:[-.2,36.6,12.4],at:[-2.1,36.4,0],fov:40,roll:.02},
    {p:.118,pos:[13.4,12.5,18.2],at:[-.6,10.4,0],fov:46},
    {p:.2119,pos:[11.6,10.4,16.6],at:[-.2,9.4,0],fov:49,roll:.012},
    {p:.212,pos:[14.6,27,14.6],at:[-3.4,60,-3],fov:66,roll:.03},
    {p:.3149,pos:[14.2,30,14.0],at:[-3.0,69,-3],fov:70,roll:-.01},
    {p:.315,pos:[62,GROUND+11,88],at:[-2,GROUND+15,0],fov:43},
    {p:.4149,pos:[53,GROUND+9,92],at:[0,GROUND+27,0],fov:45},
    {p:.415,pos:[7.6,66,10.5],at:[-1.5,8,-3],fov:57,roll:-.06},
    {p:.5249,pos:[9.6,69,8.4],at:[-3,10,-5],fov:62,roll:.05},
    {p:.525,pos:[-13,-27,95],at:[0,27,0],fov:51},
    {p:.76,pos:[-29,-60,117],at:[1,21,0],fov:44,roll:.025},
    {p:1,pos:[-52,-152,223],at:[5,17,0],fov:33,roll:.11},
  ]);
  // Out of the sky, over the plain as the doors part, over the edge and down beside the ship. In screen heights of scroll.
  const LANDED=110+.062*270, entry=new Rail([
    {p:0,pos:[52,GROUND+15,104],at:[8,GROUND+82,22],fov:52},
    {p:34,pos:[47,GROUND+19,92],at:[2,GROUND+4,0],fov:46},
    {p:62,pos:[25,GROUND+39,50],at:[0,GROUND-8,0],fov:47},
    {p:86,pos:[10,GROUND+27,25],at:[-1.6,GROUND-22,-1],fov:54},
    {p:106,pos:[13,GROUND-3,16.5],at:[-3,56,-1],fov:60},
    {p:LANDED,pos:[14.6,55,14.8],at:[-3,43,-1],fov:62},
  ]);
  grade.movers=[{body:rocket,r:90}];
  grade.reach=2.6;
  grade.sun=key.position.clone().sub(key.target.position).normalize();
  // Seen along the skin from a hand's breadth away, the lacquer would mirror nothing but glare.
  const gloss=(coat:number,around:number)=>{ const m=lower.material as THREE.MeshPhysicalMaterial; if("clearcoat" in m) m.clearcoat=coat; scene.environmentIntensity=around; };
  let p=0, heard=0, far=0, reveal=1, hullHeard=0;
  const daylight=key.position.clone(), daycolor=key.color.clone();
  return {
    async load(report){
      const smoke = loadSmoke(), crew = loadRanger(tier);
      grade.preparePost(cam);
      // Light from the sky and the sunlit apron, for the metal to reflect.
      const around=new THREE.Scene(), ball=new THREE.Mesh(new THREE.SphereGeometry(20,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,toneMapped:false,
        vertexShader:"varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader:"varying vec3 d; void main(){ vec3 n=normalize(d); vec3 c=n.y>0.?mix(vec3(.80,.67,.54),vec3(.16,.24,.36),pow(n.y,.5)):vec3(.27,.22,.18); c+=vec3(5.,3.7,2.4)*pow(max(dot(n,normalize(vec3(78.,30.,-21.))),0.),60.); gl_FragColor=vec4(c,1.); }"}));
      around.add(ball);
      [u.tSmoke.value] = await Promise.all([smoke, lightFrom(renderer,scene,around,.02), readyNoise(renderer)]);
      // The supplied Ranger rides on the nose, belly to the tower, standing on its stern.
      const { model } = await crew;
      model.rotation.set(-Math.PI/2,0,Math.PI);
      model.position.set(0,61.29+STERN,-AXLE);
      model.traverse(o=>{o.castShadow=o.receiveShadow=tier.name==="high";});
      rocket.add(model);
      report(.4);
      ball.geometry.dispose();
      heights.forEach((_,i)=>{ends(i);lines.add(from,plug,1.22);});
      lines.settle(wind);
      rail.apply(cam,0);
      mapNoise(scene);
      second.warm(); third.warm();
      await grade.warm(scene,cam);
      report(1);
    },
    setProgress(x){p=liftTime(x);far=hullTime(x);reveal=Math.min(1,x/REVEAL);},
    resize(w,h){
      renderer.setSize(w,h,false);
      grade.resize(w,h);
      cam.aspect=w/h;
      cam.updateProjectionMatrix();
    },
    frame(dt,t){
      const out=far>0, shot=far<STAGING.part?10:far<STAGING.away?11:far<1?12:13, coast=coastTime(far);
      if(out){
        if(shot!==view){ if(view===10&&shot===11) cue("clunk",1); grade.cut(); view=shot; }
        if(passes(hullHeard,far,STAGING.relight)) cue("ignite",.5);
        if(passes(hullHeard,far,1+COAST*SECOND.part)) cue("clunk",1,-.1);
        if(passes(hullHeard,far,1+COAST*SECOND.relight)) cue("ignite",.6,.1);
        hullHeard=far;
        u.time.value=t; u.uOut.value=1; u.lift.value=400; u.uDrift.value=far*.05;
        const high=altitude(far,u.uUp.value); u.uBlue.value=high.blue; u.uHeight.value=high.height;
        for(const o of [bunker.group,pad,arms,distance,lamps,steam,burst,lines.mesh,flakes,vents,wake.column,wake.deck,wake.cone,jets]) o.visible=false;
        rocket.position.set(0,0,0); rocket.rotation.z=0; gloss(.04,.34);
        const burning=1-ramp(far,STAGING.cutoff-.012,STAGING.cutoff+.018), push=ramp(far,STAGING.relight,STAGING.relight+.05)*(1-ramp(coast,SECOND.cutoff-.02,SECOND.cutoff+.015)), last=ramp(coast,SECOND.relight,SECOND.relight+.05), aside=shot===13;
        // out of range, not hidden: it carries a light, and one light fewer would rebuild every shader
        if(aside){ lower.position.set(0,-6000,0); beside(coast,t,cam,middle,Math.max(push,.7*last)); } else { middle.position.set(0,0,0); middle.rotation.set(0,0,0); onHull(far,t,cam,lower,Math.max(burning,.6*push)); }
        second.set(aside?push:0,aside?Math.max(push,.6*(1-ramp(coast,SECOND.cutoff,SECOND.cutoff+.2))):0); third.set(last);
        parted.uPuff.value=Math.min(1,Math.max(0,(coast-SECOND.part)/.24)); parted.gas.visible=aside&&parted.uPuff.value>0&&parted.uPuff.value<1;
        key.target.position.set(0,30,0); key.position.set(48,64,56); key.color.setRGB(1,.93,.83); key.intensity=4.2;
        heat.value=.4; frost.value=0;
        burn.uGo.value=burning*(.92+.08*Math.sin(t*37)); burn.fire.visible=burn.veil.visible=burning>.01;
        burn.uPuff.value=Math.min(1,Math.max(0,(far-STAGING.part)/.16)); burn.gas.visible=shot===11&&burn.uPuff.value>0&&burn.uPuff.value<1;
        light.intensity=burning*900;
        const flare=1+1.6*window4(far,STAGING.relight,STAGING.relight+.012,STAGING.relight+.02,STAGING.relight+.06);
        next.uGo.value=push*(.62+.05*Math.sin(t*41)); next.fire.visible=next.veil.visible=!aside&&push>.01; next.gas.visible=false;
        nextLight.position.y=last>0?45:24; nextLight.intensity=(last>0?last*(1+1.4*window4(coast,SECOND.relight,SECOND.relight+.015,SECOND.relight+.03,SECOND.relight+.09)):push*flare)*520*(1+.05*Math.sin(t*41));
        cam.updateMatrixWorld();
        grade.haze(0,cam,nozzle.set(0,-9,0),[9,0]); grade.haze(1,cam,trail.set(0,-27,0),[17,0]);
        grade.shine(cam,sunAt,0,0);
        // warm, a little washed, as film exposed for the cloud tops
        const warm=.6*(1-ramp(far,.1,.95));
        (grade.u.uGain!.value as THREE.Color).setRGB(1+.05*warm,1-.01*warm,1-.10*warm);
        grade.u.uExposure!.value=.86+.9*flash(far)+.35*window4(coast,SECOND.part-.004,SECOND.part,SECOND.part+.004,SECOND.part+.05); grade.u.uBloom!.value=.2;
        grade.u.uAperture!.value=0; grade.u.uGrain!.value=.012; grade.u.uHalation!.value=.09;
        grade.render(scene,cam,t);
        heard=p;
        return;
      }
      if(u.uOut.value){ u.uOut.value=0; gloss(.35,1); lower.position.set(0,0,0); lower.rotation.set(0,0,0); cam.up.set(0,1,0); key.target.position.copy(HOLD); key.position.copy(daylight); key.color.copy(daycolor); key.intensity=4.1; (grade.u.uGain!.value as THREE.Color).setRGB(1,1,1); }
      middle.position.set(0,0,0); middle.rotation.set(0,0,0); second.set(0); third.set(0); parted.gas.visible=false;
      burn.fire.visible=burn.veil.visible=burn.gas.visible=next.fire.visible=next.veil.visible=false; nextLight.intensity=0;
      if(passes(heard,p,.119)) cue("ignite",.7,-.2);
      if(passes(heard,p,.143)) cue("ignite",1,.2);
      if(passes(heard,p,.215)) cue("clunk",.9);
      heard=p;
      const lift=760*Math.max(0,p-.215)**2, fire=ramp(p,.12,.226);
      const seen=CUTS.filter(c=>p>=c).length;
      if(seen!==view) grade.cut();
      view=seen;
      fireL.value=ramp(p,.118,.165)*(1+.05*Math.sin(t*47)); fireR.value=ramp(p,.142,.188)*(1+.05*Math.sin(t*53+1));
      u.time.value=t;
      u.lift.value=lift;
      u.fire.value=fire;
      u.space.value=.84*ramp(p,.40,1);
      arms.rotation.y=1.48*ramp(p,.015,.195);
      rocket.position.y=8.5+lift;
      rocket.rotation.z=-.32*ramp(p,.65,1);
      light.intensity=Math.max(fire,.6*fireL.value)*2120*(1+.10*Math.sin(t*41)*Math.sin(t*17));
      wake.column.visible=lift>1&&lift<262;
      wake.deck.visible=lift>24&&lift<330;
      wake.uCone.value=window4(p,.555,.585,.60,.655)*(.75+.25*Math.sin(t*9)*Math.sin(t*23));
      wake.cone.visible=wake.uCone.value>.01;
      jets.visible=fire>0;
      steam.visible=fire>0 && lift<185;
      // close to the engines each billow covers most of the picture, so fewer are enough
      steam.count=view===2&&tier.name!=="high"?Math.round(count*.34):count;
      bunker.group.visible=pad.visible=distance.visible=lamps.visible=arms.visible=lift<205;
      // The skirt stays black and hot; the frost is gone before the tower clears.
      heat.value=ramp(p,.09,.24)*(1-.55*ramp(p,.7,1));
      frost.value=1-ramp(p,.10,.30);
      shed.value=window4(p,.03,.07,.24,.36);
      flakes.visible=shed.value>.01;
      vents.visible=frost.value>.01;
      uGo.value=window4(p,.05,.09,.16,.24);
      burst.visible=uGo.value>.001;
      lines.mesh.visible=lift<205;
      lines.list.forEach((r,i)=>{ends(i);r.a.copy(from);r.b.copy(plug);r.held=1-ramp(p,.03+i*.012,.04+i*.012);});
      if(lines.mesh.visible) lines.step(dt,wind);
      const load=fire*(1-.8*ramp(p,.3,.62)), s=shake(t,load*(view===2?1.5:1),.0075);
      const vh=reveal*110+p*270;
      if(p<CUTS[0]!) entry.apply(cam,vh,s); else rail.apply(cam,p,s);
      bunker.open(ramp(vh,20,58));
      punch(cam,3.2*window4(p,.14,.18,.24,.38),s.roll);
      // once it is out of the ground we go up with it, but never from under the plain
      if(p>=.415) cam.position.y+=lift;
      if(p>=.525&&cam.position.y<GROUND+7){
        const off=Math.hypot(cam.position.x-rail.at.x,cam.position.z-rail.at.z), to=rail.at.y+lift;
        cam.rotateX(Math.atan2(to-GROUND-7,off)-Math.atan2(to-cam.position.y,off));
        cam.position.y=GROUND+7;
      }
      cam.updateMatrixWorld();
      grade.haze(0,cam,nozzle.set(0,rocket.position.y-9,0),[9,fire*2.2]);
      grade.haze(1,cam,trail.set(0,Math.max(4,rocket.position.y-27),0),[17,fire*2]);
      grade.shine(cam,sunAt,.03*(1-u.space.value),.03);
      // the plates flash over as each engine lights
      grade.u.uExposure!.value=.84+.20*window4(p,.118,.127,.132,.15)+.22*window4(p,.142,.151,.157,.18)-.22*window4(p,.165,.185,.21,.2119);
      grade.u.uBloom!.value=.165;
      grade.u.uFocus!.value=cam.position.distanceTo(rocket.position);
      grade.u.uAperture!.value=.16;
      grade.u.uGrain!.value=.006;
      grade.u.uHalation!.value=.09;
      grade.render(scene,cam,t);
    },
    dispose(){grade.dispose();disposeAll(renderer,scene);},
  };
};

createLaunch.ahead = async (tier,rest) => {
  if(made) return;
  const work=shapes(tier.name==="high");
  for(let since=performance.now();;) {
    const step=work.next();
    if(step.done) { made=step.value; return; }
    if(performance.now()-since<3) continue;
    await rest();
    since=performance.now();
  }
};
